import { requireAdmin } from './auth';
import { resolveServerEnv } from '../lib/database';
import { ensureMultichainSchema, logAdminActivity } from '../lib/multichainSchema';
import { getClientIp } from './rateLimit';
import { getPublicProviderCapabilities } from './multichainService';
import { isValidSafeRpcUrl } from '../lib/bnb';

export const ADMIN_MC_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...ADMIN_MC_CORS, 'Content-Type': 'application/json' },
  });
}

function privateAdminJsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function guardAdmin(request: Request, env: any) {
  const resolved = resolveServerEnv(env);
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  return requireAdmin(authHeader, resolved, {
    allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    env: resolved,
  });
}

export async function handleAdminMultichainOverview(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const admin = await guardAdmin(request, env);
    if (!admin.success || !admin.user) {
      return jsonRes({ success: false, error: admin.error || 'Admin access required.' }, admin.status);
    }

    await ensureMultichainSchema(db);
    const [wallets, devTokens, networks, trades, failedTrades, apiKeys, apiLogs, activityLogs] = await Promise.all([
      db.prepare('SELECT * FROM connected_wallets ORDER BY last_seen_at DESC LIMIT 100').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM developer_token_registry ORDER BY updated_at DESC LIMIT 100').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM multichain_network_configs ORDER BY is_testnet ASC, is_default DESC, name ASC').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM trade_transactions ORDER BY created_at DESC LIMIT 100').all().catch(() => ({ results: [] })),
      db.prepare("SELECT * FROM trade_transactions WHERE status = 'failed' ORDER BY created_at DESC LIMIT 50").all().catch(() => ({ results: [] })),
      db
        .prepare('SELECT id, user_id, name, key_prefix, scopes, rate_limit_per_minute, status, request_count, last_used_at, created_at FROM developer_api_keys ORDER BY created_at DESC LIMIT 100')
        .all()
        .catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM api_usage ORDER BY created_at DESC LIMIT 80').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM admin_activity_logs ORDER BY created_at DESC LIMIT 80').all().catch(() => ({ results: [] })),
    ]);

    return jsonRes({
      success: true,
      providers: getPublicProviderCapabilities(resolved),
      connectedWallets: wallets?.results || [],
      registeredTokens: devTokens?.results || [],
      networks: networks?.results || [],
      trades: trades?.results || [],
      failedTrades: failedTrades?.results || [],
      apiKeys: apiKeys?.results || [],
      apiLogs: apiLogs?.results || [],
      activityLogs: activityLogs?.results || [],
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Admin multichain overview failed.' }, 500);
  }
}

export async function handleAdminMultichainNetworkUpdate(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const admin = await guardAdmin(request, env);
    if (!admin.success || !admin.user) {
      return jsonRes({ success: false, error: admin.error || 'Admin access required.' }, admin.status);
    }

    await ensureMultichainSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const chainId = String(body.chainId || '').trim();
    const isActive = body.isActive === undefined ? undefined : body.isActive ? 1 : 0;
    const rpcOverride = body.rpcUrlOverride ? String(body.rpcUrlOverride).trim() : null;

    if (!chainId) return jsonRes({ success: false, error: 'chainId is required.' }, 400);
    if (rpcOverride && !isValidSafeRpcUrl(rpcOverride)) {
      return jsonRes({ success: false, error: 'RPC override must be a valid public HTTPS URL.' }, 400);
    }

    const nowIso = new Date().toISOString();
    if (isActive !== undefined && body.rpcUrlOverride !== undefined) {
      await db
        .prepare('UPDATE multichain_network_configs SET is_active = ?, rpc_url_override = ?, updated_at = ? WHERE chain_id = ?')
        .bind(isActive, rpcOverride, nowIso, chainId)
        .run();
    } else if (isActive !== undefined) {
      await db
        .prepare('UPDATE multichain_network_configs SET is_active = ?, updated_at = ? WHERE chain_id = ?')
        .bind(isActive, nowIso, chainId)
        .run();
    } else if (body.rpcUrlOverride !== undefined) {
      await db
        .prepare('UPDATE multichain_network_configs SET rpc_url_override = ?, updated_at = ? WHERE chain_id = ?')
        .bind(rpcOverride, nowIso, chainId)
        .run();
    }

    await logAdminActivity(db, {
      adminUserId: admin.user.uid,
      adminEmail: admin.user.email,
      action: 'network_config_updated',
      entityType: 'network',
      entityId: chainId,
      details: { isActive, hasRpcOverride: Boolean(rpcOverride) },
      ipAddress: getClientIp(request),
    });

    return jsonRes({ success: true, chainId });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to update network config.' }, 500);
  }
}

export async function handleAdminMultichainTokenAction(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const admin = await guardAdmin(request, env);
    if (!admin.success || !admin.user) {
      return jsonRes({ success: false, error: admin.error || 'Admin access required.' }, admin.status);
    }

    await ensureMultichainSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const tokenId = String(body.tokenId || '').trim();
    const action = String(body.action || '').trim().toLowerCase();
    if (!tokenId || !['verify', 'list', 'delist', 'suspend'].includes(action)) {
      return jsonRes({ success: false, error: 'Invalid tokenId or action.' }, 400);
    }

    const nowIso = new Date().toISOString();
    const listingStatus = action === 'verify' ? 'verified' : action === 'list' ? 'listed' : action === 'delist' ? 'delisted' : 'suspended';
    const verificationStatus = action === 'verify' ? 'verified' : action === 'suspend' ? 'flagged' : 'onchain_checked';

    await db
      .prepare('UPDATE developer_token_registry SET listing_status = ?, verification_status = ?, updated_at = ? WHERE id = ?')
      .bind(listingStatus, verificationStatus, nowIso, tokenId)
      .run();

    await logAdminActivity(db, {
      adminUserId: admin.user.uid,
      adminEmail: admin.user.email,
      action: `token_${action}`,
      entityType: 'developer_token',
      entityId: tokenId,
      details: { listingStatus, verificationStatus },
      ipAddress: getClientIp(request),
    });

    return jsonRes({ success: true, tokenId, listingStatus, verificationStatus });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to update token status.' }, 500);
  }
}

export async function handleAdminTreasuryGet(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return privateAdminJsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const admin = await guardAdmin(request, env);
    if (!admin.success || !admin.user) {
      return privateAdminJsonRes({ success: false, error: admin.error || 'Admin access required.' }, admin.status);
    }

    const { listAllTreasuryConfigs, getDeveloperFeeEarningsSummary } = await import('./treasuryService');
    const [config, earnings] = await Promise.all([
      listAllTreasuryConfigs(db, resolved),
      getDeveloperFeeEarningsSummary(db),
    ]);

    return privateAdminJsonRes({
      success: true,
      globalFeePercent: config.globalFeePercent,
      wallets: config.wallets,
      earnings,
    });
  } catch (err: any) {
    return privateAdminJsonRes({ success: false, error: err?.message || 'Failed to load treasury settings.' }, 500);
  }
}

export async function handleAdminTreasuryUpdate(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return privateAdminJsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const admin = await guardAdmin(request, env);
    if (!admin.success || !admin.user) {
      return privateAdminJsonRes({ success: false, error: admin.error || 'Admin access required.' }, admin.status);
    }

    await ensureMultichainSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const { getNetworkByChainId } = await import('../lib/chains');
    const { validatePublicTreasuryAddress, getTreasuryConfigForNetwork } = await import('./treasuryService');

    const network = getNetworkByChainId(body.chainId);
    if (!network) {
      return privateAdminJsonRes({ success: false, error: 'Unsupported network chainId.' }, 400);
    }

    const addrCheck = validatePublicTreasuryAddress(body.walletAddress, network);
    if (!addrCheck.ok) {
      return privateAdminJsonRes({ success: false, error: addrCheck.error || 'Invalid public wallet address.' }, 400);
    }

    let feeOverride: number | null = null;
    if (body.feePercentOverride !== undefined && body.feePercentOverride !== null && String(body.feePercentOverride).trim() !== '') {
      const parsed = Number(body.feePercentOverride);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 50) {
        return privateAdminJsonRes({ success: false, error: 'Fee percent override must be between 0 and 50.' }, 400);
      }
      feeOverride = Math.round(parsed * 100) / 100;
    }

    const isEnabled = body.isEnabled ? 1 : 0;
    if (isEnabled === 1 && !addrCheck.normalized) {
      const current = await getTreasuryConfigForNetwork(db, network, resolved);
      if (!current.walletAddress) {
        return privateAdminJsonRes({ success: false, error: `Enter a valid public receiving wallet address before enabling ${network.name}.` }, 400);
      }
    }

    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO developer_treasury_wallets
         (chain_id, network_key, network_name, family, is_testnet, wallet_address, is_enabled, fee_percent_override, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(chain_id) DO UPDATE SET
           wallet_address = excluded.wallet_address,
           is_enabled = excluded.is_enabled,
           fee_percent_override = excluded.fee_percent_override,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`
      )
      .bind(
        String(network.chainId),
        network.id,
        network.name,
        network.family,
        network.isTestnet ? 1 : 0,
        addrCheck.normalized,
        isEnabled,
        feeOverride,
        admin.user.email || admin.user.uid,
        nowIso
      )
      .run();

    await logAdminActivity(db, {
      adminUserId: admin.user.uid,
      adminEmail: admin.user.email,
      action: 'treasury_wallet_updated',
      entityType: 'treasury_wallet',
      entityId: String(network.chainId),
      details: {
        network: network.name,
        isEnabled: Boolean(isEnabled),
        walletConfigured: Boolean(addrCheck.normalized),
        feePercentOverride: feeOverride,
      },
      ipAddress: getClientIp(request),
    });

    const updated = await getTreasuryConfigForNetwork(db, network, resolved);
    return privateAdminJsonRes({ success: true, wallet: updated });
  } catch (err: any) {
    return privateAdminJsonRes({ success: false, error: err?.message || 'Failed to save treasury wallet.' }, 500);
  }
}

export async function handleAdminThirdwebStatus(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const admin = await guardAdmin(request, env);
    if (!admin.success || !admin.user) {
      return privateAdminJsonRes({ success: false, error: admin.error || 'Admin access required.' }, admin.status);
    }

    const url = new URL(request.url);
    const shouldVerify = url.searchParams.get('verify') === '1' || url.searchParams.get('verify') === 'true';

    const { getThirdwebConfigStatus, verifyThirdwebAuthAndWallets } = await import('./thirdwebService');
    const config = getThirdwebConfigStatus(resolved);
    const verification = shouldVerify ? await verifyThirdwebAuthAndWallets(resolved) : null;

    return privateAdminJsonRes({
      success: true,
      config,
      verification,
    });
  } catch (err: any) {
    return privateAdminJsonRes({ success: false, error: err?.message || 'Failed to check thirdweb status.' }, 500);
  }
}

export async function handleAdminThirdwebSubmitTx(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    const admin = await guardAdmin(request, env);
    if (!admin.success || !admin.user) {
      return privateAdminJsonRes({ success: false, error: admin.error || 'Admin access required.' }, admin.status);
    }

    const body: any = await request.json().catch(() => ({}));
    const { submitThirdwebServerTransaction } = await import('./thirdwebService');

    const result = await submitThirdwebServerTransaction(
      {
        chainId: body.chainId,
        from: String(body.from || '').trim(),
        transactions: Array.isArray(body.transactions) ? body.transactions : [],
        authorized: body.authorized === true,
        idempotencyKey: body.idempotencyKey ? String(body.idempotencyKey).trim() : undefined,
      },
      resolved
    );

    if (db) {
      await ensureMultichainSchema(db).catch(() => {});
      await logAdminActivity(db, {
        adminUserId: admin.user.uid,
        adminEmail: admin.user.email,
        action: result.ok ? 'thirdweb_server_tx_submitted' : 'thirdweb_server_tx_rejected',
        entityType: 'thirdweb_transaction',
        entityId: result.transactionIds[0] || String(body.chainId || 'unknown'),
        details: {
          chainId: body.chainId,
          from: String(body.from || '').trim(),
          txCount: Array.isArray(body.transactions) ? body.transactions.length : 0,
          ok: result.ok,
          httpStatus: result.httpStatus,
          error: result.error,
        },
        ipAddress: getClientIp(request),
      }).catch(() => {});
    }

    return privateAdminJsonRes(
      {
        success: result.ok,
        httpStatus: result.httpStatus,
        transactionIds: result.transactionIds,
        result: result.rawResult,
        error: result.error,
      },
      result.ok ? 200 : result.httpStatus && result.httpStatus >= 400 && result.httpStatus < 600 ? result.httpStatus : 400
    );
  } catch (err: any) {
    return privateAdminJsonRes({ success: false, error: err?.message || 'Failed to submit thirdweb transaction.' }, 500);
  }
}

export async function handleAdminThirdwebTxStatus(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const admin = await guardAdmin(request, env);
    if (!admin.success || !admin.user) {
      return privateAdminJsonRes({ success: false, error: admin.error || 'Admin access required.' }, admin.status);
    }

    const url = new URL(request.url);
    const txId = String(url.searchParams.get('id') || '').trim();
    const { getThirdwebTransactionStatus } = await import('./thirdwebService');
    const result = await getThirdwebTransactionStatus(txId, resolved);

    return privateAdminJsonRes(
      {
        success: result.ok,
        transactionId: result.transactionId,
        status: result.status,
        transactionHash: result.transactionHash,
        chainId: result.chainId,
        httpStatus: result.httpStatus,
        error: result.error,
      },
      result.ok ? 200 : result.httpStatus && result.httpStatus >= 400 && result.httpStatus < 600 ? result.httpStatus : 400
    );
  } catch (err: any) {
    return privateAdminJsonRes({ success: false, error: err?.message || 'Failed to check thirdweb transaction status.' }, 500);
  }
}

