import { verifyFirebaseToken } from './auth';
import { resolveServerEnv } from '../lib/database';
import { ensureMultichainSchema, sha256Hex } from '../lib/multichainSchema';
import {
  MULTICHAIN_NETWORKS,
  getNetworkByChainId,
  isValidAddressForNetwork,
} from '../lib/chains';
import { checkRateLimit, getClientIp } from './rateLimit';
import {
  discoverTokenOnChain,
  fetchTokensForNetwork,
  getUnifiedMultichainQuote,
} from './multichainService';

export const DEV_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...DEV_CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function requireUser(request: Request, env: any) {
  const resolved = resolveServerEnv(env);
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  return verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
    allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
  });
}

async function ensureDeveloperAccount(db: any, userId: string, email: string) {
  await ensureMultichainSchema(db);
  const existing: any = await db
    .prepare('SELECT * FROM developer_accounts WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first()
    .catch(() => null);
  if (existing) return existing;

  const nowIso = new Date().toISOString();
  const id = `dev_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  const org = email.split('@')[0] || 'Developer';
  await db
    .prepare(
      `INSERT INTO developer_accounts (id, user_id, organization_name, tier, daily_rate_limit, status, created_at, updated_at)
       VALUES (?, ?, ?, 'standard', 1000, 'active', ?, ?)`
    )
    .bind(id, userId, org, nowIso, nowIso)
    .run();
  return { id, user_id: userId, organization_name: org, tier: 'standard', daily_rate_limit: 1000, status: 'active', created_at: nowIso };
}

export async function handleDeveloperOverview(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await requireUser(request, env);
    if (!auth.success || !auth.user) return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);

    const devAccount = await ensureDeveloperAccount(db, auth.user.uid, auth.user.email);
    const [keysRes, tokensRes, usageRes, statsRes] = await Promise.all([
      db
        .prepare(
          `SELECT id, name, key_prefix, scopes, rate_limit_per_minute, status, request_count, last_used_at, created_at, revoked_at
           FROM developer_api_keys WHERE user_id = ? ORDER BY created_at DESC`
        )
        .bind(auth.user.uid)
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT * FROM developer_token_registry WHERE developer_user_id = ? ORDER BY updated_at DESC LIMIT 100`
        )
        .bind(auth.user.uid)
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT id, api_key_id, endpoint, method, chain_id, status_code, latency_ms, error_message, created_at
           FROM api_usage WHERE developer_account_id = ? ORDER BY created_at DESC LIMIT 50`
        )
        .bind(devAccount.id)
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT COUNT(*) AS total_requests,
                  SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) AS error_requests
           FROM api_usage WHERE developer_account_id = ?`
        )
        .bind(devAccount.id)
        .first()
        .catch(() => ({ total_requests: 0, error_requests: 0 })),
    ]);

    return jsonRes({
      success: true,
      account: devAccount,
      apiKeys: keysRes?.results || [],
      registeredTokens: tokensRes?.results || [],
      recentLogs: usageRes?.results || [],
      usageStats: {
        totalRequests: Number(statsRes?.total_requests || 0),
        errorRequests: Number(statsRes?.error_requests || 0),
      },
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load developer dashboard.' }, 500);
  }
}

export async function handleDeveloperKeys(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await requireUser(request, env);
    if (!auth.success || !auth.user) return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);

    const devAccount = await ensureDeveloperAccount(db, auth.user.uid, auth.user.email);
    const body: any = await request.json().catch(() => ({}));
    const action = String(body.action || 'create').toLowerCase();

    if (action === 'revoke') {
      const keyId = String(body.keyId || '').trim();
      if (!keyId) return jsonRes({ success: false, error: 'keyId is required.' }, 400);
      await db
        .prepare(`UPDATE developer_api_keys SET status = 'revoked', revoked_at = ? WHERE id = ? AND user_id = ?`)
        .bind(new Date().toISOString(), keyId, auth.user.uid)
        .run();
      return jsonRes({ success: true, status: 'revoked' });
    }

    if (action === 'update_limit') {
      const keyId = String(body.keyId || '').trim();
      const limit = Math.min(300, Math.max(5, Number(body.rateLimitPerMinute || 60)));
      await db
        .prepare(`UPDATE developer_api_keys SET rate_limit_per_minute = ? WHERE id = ? AND user_id = ?`)
        .bind(limit, keyId, auth.user.uid)
        .run();
      return jsonRes({ success: true, rateLimitPerMinute: limit });
    }

    // Create new API key — plaintext returned ONCE only, SHA-256 hash stored in D1
    const name = String(body.name || 'Production Key').trim().slice(0, 80);
    const scopesRaw = Array.isArray(body.scopes)
      ? body.scopes.join(',')
      : String(body.scopes || 'read:networks,read:tokens,write:quotes');
    const rateLimit = Math.min(300, Math.max(5, Number(body.rateLimitPerMinute || 60)));

    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const rawSecret = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const plaintextKey = `s2x_live_${rawSecret}`;
    const keyPrefix = plaintextKey.slice(0, 15) + '...';
    const keyHash = await sha256Hex(plaintextKey);
    const id = `key_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const nowIso = new Date().toISOString();

    await db
      .prepare(
        `INSERT INTO developer_api_keys
         (id, developer_account_id, user_id, name, key_prefix, key_hash, scopes, rate_limit_per_minute, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
      )
      .bind(id, devAccount.id, auth.user.uid, name, keyPrefix, keyHash, scopesRaw, rateLimit, nowIso)
      .run();

    return jsonRes({
      success: true,
      apiKey: plaintextKey, // Show once to user!
      record: {
        id,
        name,
        key_prefix: keyPrefix,
        scopes: scopesRaw,
        rate_limit_per_minute: rateLimit,
        status: 'active',
        request_count: 0,
        created_at: nowIso,
      },
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'API key operation failed.' }, 500);
  }
}

export async function handleDeveloperRegisterToken(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await requireUser(request, env);
    if (!auth.success || !auth.user) return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);

    await ensureMultichainSchema(db);
    if (request.method === 'GET') {
      const r = await db
        .prepare('SELECT * FROM developer_token_registry WHERE developer_user_id = ? ORDER BY updated_at DESC')
        .bind(auth.user.uid)
        .all()
        .catch(() => ({ results: [] }));
      return jsonRes({ success: true, tokens: r?.results || [] });
    }

    const body: any = await request.json().catch(() => ({}));
    const network = getNetworkByChainId(body.chainId);
    const contractAddress = String(body.contractAddress || '').trim();
    if (!network) return jsonRes({ success: false, error: 'Select a valid blockchain network.' }, 400);
    if (!isValidAddressForNetwork(contractAddress, network) || contractAddress.toLowerCase() === 'native') {
      return jsonRes({ success: false, error: `Enter a valid ${network.tokenStandard} token contract address.` }, 400);
    }

    // Automatically introspect real on-chain token metadata + live market data
    const disc = await discoverTokenOnChain(network, contractAddress, resolved);
    if (!disc.ok || !disc.token) {
      return jsonRes({ success: false, error: disc.error || 'Could not verify token contract on-chain.' }, 404);
    }

    const t = disc.token;
    const nowIso = new Date().toISOString();
    const id = `dtr_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const creatorWallet = body.creatorWallet ? String(body.creatorWallet).trim() : null;
    const creationTxHash = body.creationTxHash ? String(body.creationTxHash).trim() : null;

    const existing: any = await db
      .prepare('SELECT id FROM developer_token_registry WHERE chain_id = ? AND LOWER(contract_address) = LOWER(?) LIMIT 1')
      .bind(String(network.chainId), t.contractAddress)
      .first()
      .catch(() => null);

    if (existing) {
      await db
        .prepare(
          `UPDATE developer_token_registry
           SET name = ?, symbol = ?, decimals = ?, total_supply = ?, logo_url = ?,
               price_usd = ?, liquidity_usd = ?, volume_24h_usd = ?, buy_tx_count = ?, sell_tx_count = ?,
               creator_wallet = COALESCE(?, creator_wallet), creation_tx_hash = COALESCE(?, creation_tx_hash),
               last_indexed_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .bind(
          t.name,
          t.symbol,
          t.decimals,
          t.totalSupply,
          t.logoUrl,
          t.priceUsd || 0,
          t.liquidityUsd || 0,
          t.volume24hUsd || 0,
          t.buyTxCount24h || 0,
          t.sellTxCount24h || 0,
          creatorWallet,
          creationTxHash,
          nowIso,
          nowIso,
          existing.id
        )
        .run();
      return jsonRes({ success: true, id: existing.id, refreshed: true, token: t });
    }

    await db
      .prepare(
        `INSERT INTO developer_token_registry
         (id, developer_user_id, chain_id, contract_address, name, symbol, decimals, total_supply,
          creator_wallet, creation_tx_hash, logo_url, price_usd, liquidity_usd, volume_24h_usd,
          buy_tx_count, sell_tx_count, verification_status, listing_status, last_indexed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'onchain_checked', 'registered', ?, ?, ?)`
      )
      .bind(
        id,
        auth.user.uid,
        String(network.chainId),
        t.contractAddress,
        t.name,
        t.symbol,
        t.decimals,
        t.totalSupply,
        creatorWallet,
        creationTxHash,
        t.logoUrl,
        t.priceUsd || 0,
        t.liquidityUsd || 0,
        t.volume24hUsd || 0,
        t.buyTxCount24h || 0,
        t.sellTxCount24h || 0,
        nowIso,
        nowIso,
        nowIso
      )
      .run();

    return jsonRes({ success: true, id, refreshed: false, token: t });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to register token.' }, 500);
  }
}

// =====================================================================
// Authenticated Public Developer REST API (/api/v1/*) guarded by X-API-Key
// =====================================================================
async function authenticateApiKey(
  request: Request,
  env: any,
  requiredScope: string
): Promise<{ ok: boolean; keyRecord?: any; db?: any; response?: Response }> {
  const resolved = resolveServerEnv(env);
  const db = resolved.DB;
  if (!db) {
    return { ok: false, response: jsonRes({ success: false, error: 'Database unavailable.' }, 503) };
  }
  await ensureMultichainSchema(db);

  const apiKey =
    request.headers.get('X-API-Key') ||
    request.headers.get('x-api-key') ||
    (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();

  if (!apiKey || !apiKey.startsWith('s2x_live_')) {
    return {
      ok: false,
      response: jsonRes({ success: false, error: 'Missing or invalid X-API-Key header.' }, 401),
    };
  }

  const keyHash = await sha256Hex(apiKey);
  const keyRecord: any = await db
    .prepare(`SELECT * FROM developer_api_keys WHERE key_hash = ? LIMIT 1`)
    .bind(keyHash)
    .first()
    .catch(() => null);

  if (!keyRecord || keyRecord.status !== 'active') {
    return {
      ok: false,
      response: jsonRes({ success: false, error: 'API key is invalid or revoked.' }, 401),
    };
  }

  const scopes = String(keyRecord.scopes || '')
    .split(',')
    .map((s) => s.trim());
  if (requiredScope && !scopes.includes(requiredScope)) {
    return {
      ok: false,
      response: jsonRes({ success: false, error: `API key missing required scope: ${requiredScope}` }, 403),
    };
  }

  const rl = checkRateLimit(
    `apikey:${keyRecord.id}`,
    Math.max(5, Number(keyRecord.rate_limit_per_minute || 60)),
    60_000
  );
  if (!rl.allowed) {
    return {
      ok: false,
      response: jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429),
    };
  }

  return { ok: true, keyRecord, db };
}

async function logApiUsage(
  db: any,
  keyRecord: any,
  request: Request,
  endpoint: string,
  statusCode: number,
  startedAt: number,
  chainId?: string,
  errorMessage?: string
) {
  const nowIso = new Date().toISOString();
  await Promise.all([
    db
      .prepare(
        `INSERT INTO api_usage
         (id, api_key_id, developer_account_id, endpoint, method, chain_id, status_code, latency_ms, ip_address, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `use_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        keyRecord.id,
        keyRecord.developer_account_id,
        endpoint,
        request.method,
        chainId || null,
        statusCode,
        Date.now() - startedAt,
        getClientIp(request),
        errorMessage || null,
        nowIso
      )
      .run()
      .catch(() => {}),
    db
      .prepare(`UPDATE developer_api_keys SET request_count = request_count + 1, last_used_at = ? WHERE id = ?`)
      .bind(nowIso, keyRecord.id)
      .run()
      .catch(() => {}),
  ]);
}

export async function handlePublicV1Networks(request: Request, env: any): Promise<Response> {
  const started = Date.now();
  const auth = await authenticateApiKey(request, env, 'read:networks');
  if (!auth.ok) return auth.response;
  const data = MULTICHAIN_NETWORKS.map((n) => ({
    id: n.id,
    chainId: n.chainId,
    name: n.name,
    family: n.family,
    nativeSymbol: n.nativeCurrency.symbol,
    tokenStandard: n.tokenStandard,
    explorerUrl: n.explorerUrl,
  }));
  await logApiUsage(auth.db, auth.keyRecord, request, '/api/v1/networks', 200, started);
  return jsonRes({ success: true, networks: data });
}

export async function handlePublicV1Tokens(request: Request, env: any): Promise<Response> {
  const started = Date.now();
  const auth = await authenticateApiKey(request, env, 'read:tokens');
  if (!auth.ok) return auth.response;
  const url = new URL(request.url);
  const chainId = url.searchParams.get('chainId') || '56';
  const search = String(url.searchParams.get('search') || '').trim();
  const network = getNetworkByChainId(chainId);
  if (!network) {
    await logApiUsage(auth.db, auth.keyRecord, request, '/api/v1/tokens', 400, started, chainId, 'Invalid chainId');
    return jsonRes({ success: false, error: 'Unsupported chainId.' }, 400);
  }
  const res = await fetchTokensForNetwork(network, search, resolveServerEnv(env));
  await logApiUsage(auth.db, auth.keyRecord, request, '/api/v1/tokens', 200, started, String(network.chainId));
  return jsonRes({ success: true, chainId: network.chainId, tokens: res.tokens });
}

export async function handlePublicV1TokenDetail(
  request: Request,
  env: any,
  chainIdParam: string,
  addressParam: string
): Promise<Response> {
  const started = Date.now();
  const auth = await authenticateApiKey(request, env, 'read:tokens');
  if (!auth.ok) return auth.response;
  const network = getNetworkByChainId(chainIdParam);
  if (!network) {
    await logApiUsage(auth.db, auth.keyRecord, request, '/api/v1/tokens/:chain/:addr', 400, started, chainIdParam, 'Invalid chain');
    return jsonRes({ success: false, error: 'Unsupported chainId.' }, 400);
  }
  const res = await discoverTokenOnChain(network, addressParam, resolveServerEnv(env));
  const status = res.ok ? 200 : 404;
  await logApiUsage(auth.db, auth.keyRecord, request, '/api/v1/tokens/:chain/:addr', status, started, String(network.chainId), res.error);
  return jsonRes(res.ok ? { success: true, token: res.token } : { success: false, error: res.error }, status);
}

export async function handlePublicV1Quote(request: Request, env: any): Promise<Response> {
  const started = Date.now();
  const auth = await authenticateApiKey(request, env, 'write:quotes');
  if (!auth.ok) return auth.response;
  const body: any = await request.json().catch(() => ({}));
  const q = await getUnifiedMultichainQuote({
    fromChainId: body.fromChainId ?? 56,
    toChainId: body.toChainId ?? body.fromChainId ?? 56,
    fromTokenAddress: String(body.fromTokenAddress || 'native'),
    fromTokenDecimals: Number(body.fromTokenDecimals ?? 18),
    fromTokenSymbol: String(body.fromTokenSymbol || ''),
    toTokenAddress: String(body.toTokenAddress || ''),
    toTokenDecimals: Number(body.toTokenDecimals ?? 18),
    toTokenSymbol: String(body.toTokenSymbol || ''),
    amountIn: String(body.amountIn || ''),
    slippagePct: Number(body.slippagePct ?? 1),
    walletAddress: body.walletAddress ? String(body.walletAddress) : undefined,
    env: resolveServerEnv(env),
  });
  const status = q.ok ? 200 : 400;
  await logApiUsage(
    auth.db,
    auth.keyRecord,
    request,
    '/api/v1/quote',
    status,
    started,
    String(body.fromChainId || ''),
    q.ok ? undefined : q.error
  );
  return jsonRes(q.ok ? { success: true, quote: q } : { success: false, error: q.error }, status);
}
