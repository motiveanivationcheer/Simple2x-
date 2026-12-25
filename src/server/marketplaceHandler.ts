import { verifyFirebaseToken } from './auth';
import {
  resolveServerEnv,
  ensureDatabaseSchema,
  getPlatformConfig,
  ensureUserRecord,
  syncUserWallet,
  recordSecurityLog,
  createNotification,
} from '../lib/database';
import {
  PANCAKESWAP_V2_ROUTER,
  PANCAKESWAP_V2_FACTORY,
  WBNB_ADDRESS,
  USDT_BSC_ADDRESS,
  NATIVE_BNB_CONTRACT,
  isValidEvmAddress,
  isValidTxHash,
  normalizeAddress,
  verifyBnbTransaction,
  introspectBep20Contract,
  checkErc20TransferInLogs,
  checkWbnbDepositInLogs,
  checkWbnbWithdrawalInLogs,
  quotePancakeSwapBnbToToken,
  quotePancakeSwapTokenToBnb,
  quotePancakeSwapTokenToToken,
  discoverBep20ContractFull,
  fetchWalletBalancesBatch,
  fetchPancakePairLiquidity,
  estimateGasPriceGwei,
  fetchLiveMarketPrices,
  weiToBnb,
  roundBnb,
} from '../lib/bnb';
import { calculateFeeBreakdown } from './fees';
import { checkRateLimit, getClientIp } from './rateLimit';
import {
  recordDeveloperCommission,
  calculateMarketplaceCommission,
  createPaymentReceipt,
} from './commissionService';

const TRANSFER_EVENT_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

export const MARKETPLACE_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...MARKETPLACE_CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function optionalAuth(request: Request, env: any) {
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  if (!authHeader) return null;
  const resolved = resolveServerEnv(env);
  const res = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
    allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
  });
  return res.success && res.user ? res.user : null;
}

async function resolveTradeActor(
  request: Request,
  env: any,
  body: any,
  allowWalletOnlyOnChain: boolean = false
): Promise<
  | { ok: true; uid: string; email: string; name: string; isWalletOnly: boolean; walletAddress: string | null }
  | { ok: false; error: string; status: number }
> {
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  const resolved = resolveServerEnv(env);
  if (authHeader) {
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (auth.success && auth.user) {
      const w = isValidEvmAddress(body?.walletAddress) ? normalizeAddress(body.walletAddress) : null;
      return {
        ok: true,
        uid: auth.user.uid,
        email: auth.user.email,
        name: auth.user.name || '',
        isWalletOnly: false,
        walletAddress: w,
      };
    }
    if (!allowWalletOnlyOnChain) {
      return { ok: false, error: auth.error || 'Authentication required.', status: 401 };
    }
  }

  const walletAddrRaw = String(body?.walletAddress || body?.fromAddress || '').trim();
  if (allowWalletOnlyOnChain && isValidEvmAddress(walletAddrRaw)) {
    const normalized = normalizeAddress(walletAddrRaw);
    return {
      ok: true,
      uid: `wlt_${normalized.slice(2, 22)}`,
      email: `${normalized}@bsc.wallet`,
      name: `BSC Trader ${normalized.slice(0, 6)}...${normalized.slice(-4)}`,
      isWalletOnly: true,
      walletAddress: normalized,
    };
  }

  return { ok: false, error: 'Sign in or connect a BSC Web3 wallet first.', status: 401 };
}

async function resolveMarketplaceAsset(db: any, keyOrAddr: string) {
  const clean = String(keyOrAddr || '').trim();
  const lower = clean.toLowerCase();
  if (
    !clean ||
    lower === NATIVE_BNB_CONTRACT ||
    lower === 'bnb' ||
    lower === 'tok_bnb_native_coin' ||
    lower === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
  ) {
    return {
      id: 'tok_bnb_native_coin',
      contract_address: NATIVE_BNB_CONTRACT,
      name: 'BNB (Native BSC)',
      symbol: 'BNB',
      decimals: 18,
      category: 'Layer 1',
      is_verified: 1,
      tradable: 1,
      sellable: 1,
      price_bnb: 1,
      price_usd: 0,
      isNativeBnb: true,
    };
  }
  const row: any = await db
    .prepare('SELECT * FROM tokens WHERE id = ? OR LOWER(contract_address) = ? OR UPPER(symbol) = ? LIMIT 1')
    .bind(clean, lower, clean.toUpperCase())
    .first()
    .catch(() => null);
  return row ? { ...row, isNativeBnb: false } : null;
}

function checkErc20TransferFromInLogs(
  logs: any[],
  tokenAddress: string,
  expectedFrom: string
): bigint {
  const normToken = normalizeAddress(tokenAddress);
  const normFromTopic = '0x' + normalizeAddress(expectedFrom).slice(2).padStart(64, '0');
  let total = 0n;
  for (const log of logs || []) {
    if (normalizeAddress(log.address) !== normToken) continue;
    const topics: string[] = Array.isArray(log.topics) ? log.topics : [];
    if (topics.length >= 3 && String(topics[0]).toLowerCase() === TRANSFER_EVENT_TOPIC) {
      if (String(topics[1]).toLowerCase() === normFromTopic) {
        try {
          total += BigInt(log.data || '0x0');
        } catch {}
      }
    }
  }
  return total;
}

function normalizeTradeStatus(rawStatus?: string | null): 'pending' | 'successful' | 'failed' {
  const s = String(rawStatus || '').toLowerCase();
  if (s === 'completed' || s === 'successful' || s === 'verified' || s === 'settled') return 'successful';
  if (s === 'failed' || s === 'reverted' || s === 'rejected') return 'failed';
  return 'pending';
}

function formatNormalizedOrder(row: any) {
  const normStatus = normalizeTradeStatus(row?.trade_status || row?.status);
  const side = String(row?.order_side || row?.side || 'buy').toLowerCase() === 'sell' ? 'sell' : 'buy';
  const sym = String(row?.token_symbol || 'TOKEN').toUpperCase();
  return {
    ...row,
    order_side: side,
    status: normStatus,
    status_label:
      normStatus === 'successful' ? 'Successful' : normStatus === 'failed' ? 'Failed' : 'Pending',
    failure_reason: row?.failure_reason || null,
    pair_symbol: row?.pair_symbol || `${sym}/BNB`,
    token_sold: row?.token_sold || (side === 'sell' ? sym : 'BNB'),
    token_purchased: row?.token_purchased || (side === 'sell' ? 'BNB' : sym),
  };
}

function classifyOnChainFailure(ver: Awaited<ReturnType<typeof verifyBnbTransaction>>): {
  kind: 'pending' | 'failed' | 'rpc_error';
  reason: string;
} {
  const errMsg = String(ver.error || 'On-chain verification failed.');
  const lower = errMsg.toLowerCase();

  // If the transaction was broadcast (tx exists on chain -> ver.from is set), and is either unmined or awaiting confirmations -> pending
  if (ver.from && (ver.blockNumber === 0 || lower.includes('pending') || lower.includes('confirmation(s)'))) {
    return { kind: 'pending', reason: errMsg };
  }

  // Deterministic failures on-chain or validation errors
  if (
    lower.includes('reverted') ||
    lower.includes('status 0x0') ||
    lower.includes('not found') ||
    lower.includes('mismatch') ||
    lower.includes('lower than required') ||
    lower.includes('chain id') ||
    lower.includes('invalid')
  ) {
    return { kind: 'failed', reason: errMsg };
  }

  return { kind: 'rpc_error', reason: errMsg };
}

interface TradeRecordParams {
  orderId?: string;
  reference?: string;
  txHash: string | null;
  userId: string;
  email: string;
  side: 'buy' | 'sell' | 'swap';
  token: any;
  tokenSoldOverride?: string;
  tokenPurchasedOverride?: string;
  pairSymbolOverride?: string;
  tokenAmount: number;
  bnbAmount: number;
  feeBnb: number;
  netBnb: number;
  priceBnb: number;
  slippagePct: number;
  priceImpactPct: number;
  gasFeeBnb: number;
  executionMode: string;
  developerWallet?: string | null;
  feeBasis?: string | null;
  swapRoute?: string | null;
  dexProvider?: string | null;
  lifecycleStatus: 'pending' | 'successful' | 'failed';
  failureReason?: string | null;
  nowIso: string;
}

async function upsertTradeRecords(
  db: any,
  params: TradeRecordParams
): Promise<{ conflictCompleted: boolean; orderId: string; reference: string }> {
  const {
    txHash,
    userId,
    email,
    side,
    token,
    tokenAmount,
    bnbAmount,
    feeBnb,
    netBnb,
    priceBnb,
    slippagePct,
    priceImpactPct,
    gasFeeBnb,
    executionMode,
    developerWallet = null,
    feeBasis = null,
    swapRoute = null,
    dexProvider = null,
    lifecycleStatus,
    failureReason = null,
    nowIso,
  } = params;

  const contractAddr = String(token.contract_address || '').toLowerCase();
  const sym = String(token.symbol || 'TOKEN').toUpperCase();
  const pairSymbol = params.pairSymbolOverride || `${sym}/BNB`;
  const tokenSold = params.tokenSoldOverride || (side === 'sell' ? sym : 'BNB');
  const tokenPurchased = params.tokenPurchasedOverride || (side === 'sell' ? 'BNB' : sym);
  const legacyStatus =
    lifecycleStatus === 'successful' ? 'completed' : lifecycleStatus === 'failed' ? 'failed' : 'pending';
  const verifiedAt = lifecycleStatus === 'pending' ? null : nowIso;
  const deliveryUnlocked = lifecycleStatus === 'successful' ? 1 : 0;

  let existingOrder: any = null;
  if (txHash) {
    existingOrder = await db
      .prepare('SELECT id, reference, status, user_id FROM marketplace_orders WHERE LOWER(tx_hash) = ? LIMIT 1')
      .bind(txHash.toLowerCase())
      .first()
      .catch(() => null);
  }

  if (existingOrder) {
    const existingNorm = normalizeTradeStatus(existingOrder.status);
    if (existingNorm === 'successful') {
      return {
        conflictCompleted: true,
        orderId: existingOrder.id,
        reference: existingOrder.reference,
      };
    }

    const orderId = String(existingOrder.id);
    const reference = String(existingOrder.reference);
    await db.batch([
      db
        .prepare(
          `UPDATE marketplace_orders
           SET order_side = ?, token_id = ?, contract_address = ?, token_symbol = ?,
               token_amount = ?, bnb_amount = ?, fee_bnb = ?, net_bnb = ?, price_bnb = ?,
               gas_fee_bnb = ?, execution_mode = ?, amount = ?, platform_fee = ?, vendor_amount = ?,
               status = ?, delivery_unlocked = ?, verified_at = ?
           WHERE id = ?`
        )
        .bind(
          side,
          token.id,
          contractAddr,
          sym,
          tokenAmount,
          bnbAmount,
          feeBnb,
          netBnb,
          priceBnb,
          gasFeeBnb,
          executionMode,
          bnbAmount,
          feeBnb,
          netBnb,
          legacyStatus,
          deliveryUnlocked,
          verifiedAt,
          orderId
        ),
      db
        .prepare(
          `INSERT INTO crypto_transactions
           (id, reference, tx_hash, user_id, email, side, token_id, contract_address, token_symbol, token_amount, bnb_amount, fee_bnb, net_bnb, price_bnb, slippage_pct, price_impact_pct, gas_fee_bnb, execution_mode, status, failure_reason, created_at, verified_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(reference) DO UPDATE SET
             side = excluded.side,
             token_amount = excluded.token_amount,
             bnb_amount = excluded.bnb_amount,
             fee_bnb = excluded.fee_bnb,
             net_bnb = excluded.net_bnb,
             price_bnb = excluded.price_bnb,
             slippage_pct = excluded.slippage_pct,
             price_impact_pct = excluded.price_impact_pct,
             gas_fee_bnb = excluded.gas_fee_bnb,
             execution_mode = excluded.execution_mode,
             status = excluded.status,
             failure_reason = excluded.failure_reason,
             verified_at = excluded.verified_at`
        )
        .bind(
          'ctx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
          reference,
          txHash,
          userId,
          email,
          side,
          token.id,
          contractAddr,
          sym,
          tokenAmount,
          bnbAmount,
          feeBnb,
          netBnb,
          priceBnb,
          slippagePct,
          priceImpactPct,
          gasFeeBnb,
          executionMode,
          legacyStatus,
          failureReason,
          nowIso,
          verifiedAt
        ),
      db
        .prepare(
          `INSERT INTO trade_orders
           (id, reference, tx_hash, user_id, email, order_side, pair_symbol, token_id, contract_address, token_sold, token_purchased, token_amount, bnb_amount, fee_bnb, commission_bnb, net_bnb, price_bnb, slippage_pct, price_impact_pct, gas_fee_bnb, execution_mode, developer_wallet, fee_basis, swap_route, dex_provider, status, failure_reason, created_at, verified_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(reference) DO UPDATE SET
             order_side = excluded.order_side,
             token_amount = excluded.token_amount,
             bnb_amount = excluded.bnb_amount,
             fee_bnb = excluded.fee_bnb,
             commission_bnb = excluded.commission_bnb,
             net_bnb = excluded.net_bnb,
             price_bnb = excluded.price_bnb,
             slippage_pct = excluded.slippage_pct,
             price_impact_pct = excluded.price_impact_pct,
             gas_fee_bnb = excluded.gas_fee_bnb,
             execution_mode = excluded.execution_mode,
             developer_wallet = excluded.developer_wallet,
             fee_basis = excluded.fee_basis,
             swap_route = excluded.swap_route,
             dex_provider = excluded.dex_provider,
             status = excluded.status,
             failure_reason = excluded.failure_reason,
             verified_at = excluded.verified_at,
             updated_at = excluded.updated_at`
        )
        .bind(
          orderId,
          reference,
          txHash,
          userId,
          email,
          side,
          pairSymbol,
          token.id,
          contractAddr,
          tokenSold,
          tokenPurchased,
          tokenAmount,
          bnbAmount,
          feeBnb,
          feeBnb,
          netBnb,
          priceBnb,
          slippagePct,
          priceImpactPct,
          gasFeeBnb,
          executionMode,
          developerWallet,
          feeBasis,
          swapRoute,
          dexProvider,
          lifecycleStatus,
          failureReason,
          nowIso,
          verifiedAt,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO trade_history
           (id, order_id, reference, tx_hash, user_id, email, side, pair_symbol, token_id, contract_address, token_symbol, token_sold, token_purchased, token_amount, bnb_amount, fee_bnb, commission_bnb, net_bnb, price_bnb, slippage_pct, price_impact_pct, gas_fee_bnb, execution_mode, developer_wallet, fee_basis, swap_route, dex_provider, status, failure_reason, created_at, settled_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(reference) DO UPDATE SET
             side = excluded.side,
             token_amount = excluded.token_amount,
             bnb_amount = excluded.bnb_amount,
             fee_bnb = excluded.fee_bnb,
             commission_bnb = excluded.commission_bnb,
             net_bnb = excluded.net_bnb,
             price_bnb = excluded.price_bnb,
             slippage_pct = excluded.slippage_pct,
             price_impact_pct = excluded.price_impact_pct,
             gas_fee_bnb = excluded.gas_fee_bnb,
             execution_mode = excluded.execution_mode,
             developer_wallet = excluded.developer_wallet,
             fee_basis = excluded.fee_basis,
             swap_route = excluded.swap_route,
             dex_provider = excluded.dex_provider,
             status = excluded.status,
             failure_reason = excluded.failure_reason,
             settled_at = excluded.settled_at`
        )
        .bind(
          'hist_' + orderId.slice(0, 20),
          orderId,
          reference,
          txHash,
          userId,
          email,
          side,
          pairSymbol,
          token.id,
          contractAddr,
          sym,
          tokenSold,
          tokenPurchased,
          tokenAmount,
          bnbAmount,
          feeBnb,
          feeBnb,
          netBnb,
          priceBnb,
          slippagePct,
          priceImpactPct,
          gasFeeBnb,
          executionMode,
          developerWallet,
          feeBasis,
          swapRoute,
          dexProvider,
          lifecycleStatus,
          failureReason,
          nowIso,
          verifiedAt
        ),
    ]);
    return { conflictCompleted: false, orderId, reference };
  }

  const orderId = params.orderId || 'ord_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const reference =
    params.reference || `${side.toUpperCase()}-${sym}-${Date.now()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;

  await db.batch([
    db
      .prepare(
        `INSERT INTO marketplace_orders
         (id, reference, tx_hash, user_id, email, order_side, token_id, contract_address, token_symbol, token_amount, bnb_amount, fee_bnb, net_bnb, price_bnb, gas_fee_bnb, execution_mode, product_id, product_title, category, amount, platform_fee, vendor_amount, status, delivery_unlocked, created_at, verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        orderId,
        reference,
        txHash,
        userId,
        email,
        side,
        token.id,
        contractAddr,
        sym,
        tokenAmount,
        bnbAmount,
        feeBnb,
        netBnb,
        priceBnb,
        gasFeeBnb,
        executionMode,
        token.id,
        `${token.name} (${sym})`,
        token.category || 'BEP-20',
        bnbAmount,
        feeBnb,
        netBnb,
        legacyStatus,
        deliveryUnlocked,
        nowIso,
        verifiedAt
      ),
    db
      .prepare(
        `INSERT INTO crypto_transactions
         (id, reference, tx_hash, user_id, email, side, token_id, contract_address, token_symbol, token_amount, bnb_amount, fee_bnb, net_bnb, price_bnb, slippage_pct, price_impact_pct, gas_fee_bnb, execution_mode, status, failure_reason, created_at, verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        'ctx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
        reference,
        txHash,
        userId,
        email,
        side,
        token.id,
        contractAddr,
        sym,
        tokenAmount,
        bnbAmount,
        feeBnb,
        netBnb,
        priceBnb,
        slippagePct,
        priceImpactPct,
        gasFeeBnb,
        executionMode,
        legacyStatus,
        failureReason,
        nowIso,
        verifiedAt
      ),
    db
      .prepare(
        `INSERT INTO trade_orders
         (id, reference, tx_hash, user_id, email, order_side, pair_symbol, token_id, contract_address, token_sold, token_purchased, token_amount, bnb_amount, fee_bnb, commission_bnb, net_bnb, price_bnb, slippage_pct, price_impact_pct, gas_fee_bnb, execution_mode, developer_wallet, fee_basis, swap_route, dex_provider, status, failure_reason, created_at, verified_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        orderId,
        reference,
        txHash,
        userId,
        email,
        side,
        pairSymbol,
        token.id,
        contractAddr,
        tokenSold,
        tokenPurchased,
        tokenAmount,
        bnbAmount,
        feeBnb,
        feeBnb,
        netBnb,
        priceBnb,
        slippagePct,
        priceImpactPct,
        gasFeeBnb,
        executionMode,
        developerWallet,
        feeBasis,
        swapRoute,
        dexProvider,
        lifecycleStatus,
        failureReason,
        nowIso,
        verifiedAt,
        nowIso
      ),
    db
      .prepare(
        `INSERT INTO trade_history
         (id, order_id, reference, tx_hash, user_id, email, side, pair_symbol, token_id, contract_address, token_symbol, token_sold, token_purchased, token_amount, bnb_amount, fee_bnb, commission_bnb, net_bnb, price_bnb, slippage_pct, price_impact_pct, gas_fee_bnb, execution_mode, developer_wallet, fee_basis, swap_route, dex_provider, status, failure_reason, created_at, settled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        'hist_' + orderId.slice(0, 20),
        orderId,
        reference,
        txHash,
        userId,
        email,
        side,
        pairSymbol,
        token.id,
        contractAddr,
        sym,
        tokenSold,
        tokenPurchased,
        tokenAmount,
        bnbAmount,
        feeBnb,
        feeBnb,
        netBnb,
        priceBnb,
        slippagePct,
        priceImpactPct,
        gasFeeBnb,
        executionMode,
        developerWallet,
        feeBasis,
        swapRoute,
        dexProvider,
        lifecycleStatus,
        failureReason,
        nowIso,
        verifiedAt
      ),
  ]);

  return { conflictCompleted: false, orderId, reference };
}

export async function handleListTokens(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    await ensureDatabaseSchema(db);
    const [config, prices, gas, tokenRows, pairRows, authUser] = await Promise.all([
      getPlatformConfig(db, resolved),
      fetchLiveMarketPrices(),
      estimateGasPriceGwei(resolved.BNB_RPC_URL),
      db
        .prepare('SELECT * FROM tokens ORDER BY is_verified DESC, market_cap_usd DESC, created_at DESC')
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare('SELECT * FROM trading_pairs WHERE is_active = 1 ORDER BY pair_symbol ASC')
        .all()
        .catch(() => ({ results: [] })),
      optionalAuth(request, env),
    ]);

    const rawTokens: any[] = tokenRows?.results || [];
    const rawPairs: any[] = pairRows?.results || [];
    const marketDataUnavailable = prices.source === 'unavailable' || Boolean(prices.marketDataUnavailable);
    const bnbUsd = marketDataUnavailable ? 0 : prices.bnbUsd || 0;

    const pairsByToken = new Map<string, any[]>();
    for (const p of rawPairs) {
      const baseId = String(p.base_token_id || '');
      if (!pairsByToken.has(baseId)) pairsByToken.set(baseId, []);
      pairsByToken.get(baseId)!.push(p);
    }

    const tokens = rawTokens.map((t) => {
      const sym = String(t.symbol || '').toUpperCase();
      const live = prices.bySymbol[sym];
      const priceUsd = marketDataUnavailable ? 0 : live?.usd && live.usd > 0 ? live.usd : Number(t.price_usd || 0);
      const priceBnb = marketDataUnavailable
        ? 0
        : sym === 'WBNB' || sym === 'BNB'
        ? 1
        : priceUsd > 0 && bnbUsd > 0
        ? Math.round((priceUsd / bnbUsd) * 1e8) / 1e8
        : Number(t.price_bnb || 0);

      return {
        ...t,
        price_usd: priceUsd,
        price_bnb: priceBnb,
        price_available: !marketDataUnavailable && priceUsd > 0,
        change_24h: marketDataUnavailable ? 0 : live ? Number(live.change24h.toFixed(2)) : Number(t.change_24h || 0),
        volume_24h_usd: marketDataUnavailable ? 0 : live?.volume24h ? live.volume24h : Number(t.volume_24h_usd || 0),
        market_cap_usd: marketDataUnavailable ? 0 : live?.marketCap ? live.marketCap : Number(t.market_cap_usd || 0),
        is_verified: Number(t.is_verified) === 1,
        tradable: Number(t.tradable) === 1,
        sellable: Number(t.sellable) === 1,
        tradingPairs: pairsByToken.get(String(t.id)) || [],
      };
    });

    const reqUrl = new URL(request.url);
    const queryWalletRaw = String(reqUrl.searchParams.get('walletAddress') || '').trim();
    const queryWallet = isValidEvmAddress(queryWalletRaw) ? normalizeAddress(queryWalletRaw) : null;
    const includeBalances = reqUrl.searchParams.get('includeBalances') === '1';

    let watchlistIds: string[] = [];
    let holdings: any[] = [];
    let orders: any[] = [];
    let walletBalances: any[] = [];

    if (authUser) {
      const [wRes, hRes, oRes] = await Promise.all([
        db.prepare('SELECT token_id FROM watchlists WHERE user_id = ?').bind(authUser.uid).all().catch(() => ({ results: [] })),
        db.prepare('SELECT * FROM token_holdings WHERE user_id = ? AND balance > 0 ORDER BY updated_at DESC').bind(authUser.uid).all().catch(() => ({ results: [] })),
        db
          .prepare(
            `SELECT mo.*, tro.status AS trade_status, tro.failure_reason, tro.pair_symbol, tro.token_sold, tro.token_purchased, tro.slippage_pct, tro.price_impact_pct, tro.developer_wallet, tro.fee_basis, tro.swap_route, tro.dex_provider
             FROM marketplace_orders mo
             LEFT JOIN trade_orders tro ON tro.reference = mo.reference
             WHERE mo.user_id = ?
             ORDER BY mo.created_at DESC
             LIMIT 50`
          )
          .bind(authUser.uid)
          .all()
          .catch(() => ({ results: [] })),
      ]);
      watchlistIds = (wRes?.results || []).map((r: any) => String(r.token_id));
      holdings = hRes?.results || [];
      orders = (oRes?.results || []).map(formatNormalizedOrder);
    } else if (queryWallet) {
      const walletUid = `wlt_${queryWallet.slice(2, 22)}`;
      const oRes = await db
        .prepare(
          `SELECT mo.*, tro.status AS trade_status, tro.failure_reason, tro.pair_symbol, tro.token_sold, tro.token_purchased, tro.slippage_pct, tro.price_impact_pct, tro.developer_wallet, tro.fee_basis, tro.swap_route, tro.dex_provider
           FROM marketplace_orders mo
           LEFT JOIN trade_orders tro ON tro.reference = mo.reference
           WHERE mo.user_id = ?
           ORDER BY mo.created_at DESC
           LIMIT 50`
        )
        .bind(walletUid)
        .all()
        .catch(() => ({ results: [] }));
      orders = (oRes?.results || []).map(formatNormalizedOrder);
    }

    if (queryWallet && includeBalances) {
      walletBalances = await fetchWalletBalancesBatch(config.rpcUrl, queryWallet, tokens).catch(() => []);
    }

    return jsonRes({
      success: true,
      tokens,
      nativeBnb: {
        id: 'tok_bnb_native_coin',
        contract_address: NATIVE_BNB_CONTRACT,
        name: 'BNB (Native BSC)',
        symbol: 'BNB',
        decimals: 18,
        price_usd: bnbUsd,
        price_bnb: 1,
      },
      tradingPairs: rawPairs,
      watchlistIds,
      holdings,
      orders,
      walletBalances,
      bnbUsd,
      priceSource: prices.source,
      marketDataUnavailable,
      marketError: prices.error || null,
      platformFeePercent: config.platformFeePercent,
      receivingWallet: config.receivingWallet,
      developerWallet: config.receivingWallet,
      pancakeRouter: PANCAKESWAP_V2_ROUTER,
      pancakeFactory: PANCAKESWAP_V2_FACTORY,
      gasEstimate: gas,
    });
  } catch (err: any) {
    console.error('[handleListTokens Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Failed to load token marketplace.' }, 500);
  }
}

export async function handleTokenDetail(request: Request, env: any, tokenIdOrSymbol: string): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    await ensureDatabaseSchema(db);
    const key = decodeURIComponent(String(tokenIdOrSymbol || '').trim());
    if (!key) return jsonRes({ success: false, error: 'Token identifier is required.' }, 400);

    const token: any = await db
      .prepare('SELECT * FROM tokens WHERE id = ? OR LOWER(contract_address) = ? OR UPPER(symbol) = ? LIMIT 1')
      .bind(key, key.toLowerCase(), key.toUpperCase())
      .first();

    if (!token) {
      return jsonRes({ success: false, error: 'BEP-20 token not found.' }, 404);
    }

    const [config, prices, gas, authUser] = await Promise.all([
      getPlatformConfig(db, resolved),
      fetchLiveMarketPrices(),
      estimateGasPriceGwei(resolved.BNB_RPC_URL),
      optionalAuth(request, env),
    ]);

    const marketDataUnavailable = prices.source === 'unavailable' || Boolean(prices.marketDataUnavailable);
    const bnbUsd = marketDataUnavailable ? 0 : prices.bnbUsd || 0;
    const sym = String(token.symbol || '').toUpperCase();
    const live = prices.bySymbol[sym];
    const priceUsd = marketDataUnavailable ? 0 : live?.usd && live.usd > 0 ? live.usd : Number(token.price_usd || 0);
    const priceBnb = marketDataUnavailable
      ? 0
      : sym === 'WBNB' || sym === 'BNB'
      ? 1
      : priceUsd > 0 && bnbUsd > 0
      ? Math.round((priceUsd / bnbUsd) * 1e8) / 1e8
      : Number(token.price_bnb || 0);

    const [contractInfo, liquidity, pairRows] = await Promise.all([
      introspectBep20Contract(config.rpcUrl, token.contract_address).catch(() => ({
        exists: false,
        isContract: false,
        error: 'RPC verification temporarily unavailable.',
      })),
      fetchPancakePairLiquidity(config.rpcUrl, token.contract_address, Number(token.decimals || 18), bnbUsd).catch(() => ({
        hasPool: false,
        pairAddress: null,
        reserveBnb: 0,
        reserveTokens: 0,
        liquidityUsd: 0,
      })),
      db
        .prepare('SELECT * FROM trading_pairs WHERE base_token_id = ? OR LOWER(base_contract) = ? ORDER BY quote_symbol ASC')
        .bind(token.id, String(token.contract_address || '').toLowerCase())
        .all()
        .catch(() => ({ results: [] })),
    ]);

    if (liquidity.hasPool && liquidity.pairAddress) {
      const nowIso = new Date().toISOString();
      await db
        .prepare(
          `UPDATE trading_pairs
           SET pair_address = ?, liquidity_bnb = ?, liquidity_usd = ?, last_price_bnb = ?, last_price_usd = ?, updated_at = ?
           WHERE base_token_id = ? AND quote_symbol = 'BNB'`
        )
        .bind(
          liquidity.pairAddress,
          liquidity.reserveBnb,
          liquidity.liquidityUsd,
          priceBnb,
          priceUsd,
          nowIso,
          token.id
        )
        .run()
        .catch(() => {});
    }

    let holding: any = null;
    let watched = false;
    let tokenOrders: any[] = [];
    if (authUser) {
      const [hRow, wRow, oRes] = await Promise.all([
        db
          .prepare('SELECT * FROM token_holdings WHERE user_id = ? AND contract_address = ?')
          .bind(authUser.uid, String(token.contract_address).toLowerCase())
          .first()
          .catch(() => null),
        db
          .prepare('SELECT id FROM watchlists WHERE user_id = ? AND token_id = ?')
          .bind(authUser.uid, token.id)
          .first()
          .catch(() => null),
        db
          .prepare(
            `SELECT mo.*, tro.status AS trade_status, tro.failure_reason, tro.pair_symbol, tro.token_sold, tro.token_purchased, tro.slippage_pct, tro.price_impact_pct
             FROM marketplace_orders mo
             LEFT JOIN trade_orders tro ON tro.reference = mo.reference
             WHERE mo.user_id = ? AND mo.token_id = ?
             ORDER BY mo.created_at DESC
             LIMIT 25`
          )
          .bind(authUser.uid, token.id)
          .all()
          .catch(() => ({ results: [] })),
      ]);
      holding = hRow || null;
      watched = Boolean(wRow);
      tokenOrders = (oRes?.results || []).map(formatNormalizedOrder);
    }

    return jsonRes({
      success: true,
      token: {
        ...token,
        price_usd: priceUsd,
        price_bnb: priceBnb,
        price_available: !marketDataUnavailable && priceUsd > 0,
        change_24h: marketDataUnavailable ? 0 : live ? Number(live.change24h.toFixed(2)) : Number(token.change_24h || 0),
        volume_24h_usd: marketDataUnavailable ? 0 : live?.volume24h ? live.volume24h : Number(token.volume_24h_usd || 0),
        market_cap_usd: marketDataUnavailable ? 0 : live?.marketCap ? live.marketCap : Number(token.market_cap_usd || 0),
        is_verified: Number(token.is_verified) === 1,
        tradable: Number(token.tradable) === 1,
        sellable: Number(token.sellable) === 1,
        contract_verified: contractInfo.exists,
        total_supply_formatted: (contractInfo as any).totalSupplyFormatted || null,
      },
      onChainContract: contractInfo,
      liquidity,
      tradingPairs: pairRows?.results || [],
      holding,
      watched,
      orders: tokenOrders,
      bnbUsd,
      priceSource: prices.source,
      marketDataUnavailable,
      marketError: prices.error || null,
      platformFeePercent: config.platformFeePercent,
      receivingWallet: config.receivingWallet,
      pancakeRouter: PANCAKESWAP_V2_ROUTER,
      pancakeFactory: PANCAKESWAP_V2_FACTORY,
      gasEstimate: gas,
    });
  } catch (err: any) {
    console.error('[handleTokenDetail Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Could not load token details.' }, 500);
  }
}

export async function handleQuoteToken(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const slippagePct = Math.min(15, Math.max(0.1, Number(body.slippagePct ?? 2) || 2));
    const executionMode: 'pancakeswap_v2' | 'platform_balance' =
      body.executionMode === 'platform_balance' ? 'platform_balance' : 'pancakeswap_v2';

    const fromTokenKey = String(body.fromToken || body.fromContract || '').trim();
    const toTokenKey = String(body.toToken || body.toContract || '').trim();
    const tokenId = String(body.tokenId || '').trim();
    const side = body.side === 'sell' ? 'sell' : body.side === 'swap' ? 'swap' : 'buy';

    // General Token-to-Token / Swap quote path (supports BNB <-> Token and TokenA <-> TokenB)
    if (fromTokenKey && toTokenKey) {
      const amountIn = Number(body.amountIn ?? body.bnbAmount ?? body.tokenAmount ?? 0);
      if (!Number.isFinite(amountIn) || amountIn <= 0) {
        return jsonRes({ success: false, error: 'Valid amountIn > 0 is required for swap quote.' }, 400);
      }

      const [fromAsset, toAsset, config, prices, gas] = await Promise.all([
        resolveMarketplaceAsset(db, fromTokenKey),
        resolveMarketplaceAsset(db, toTokenKey),
        getPlatformConfig(db, resolved),
        fetchLiveMarketPrices(resolved.BNB_RPC_URL),
        estimateGasPriceGwei(resolved.BNB_RPC_URL),
      ]);

      if (!fromAsset || !toAsset) {
        return jsonRes(
          { success: false, error: 'One or both selected tokens could not be resolved on BSC.' },
          404
        );
      }
      if (
        normalizeAddress(fromAsset.contract_address) === normalizeAddress(toAsset.contract_address) &&
        fromAsset.isNativeBnb === toAsset.isNativeBnb
      ) {
        return jsonRes({ success: false, error: 'Select two different assets to swap.' }, 400);
      }

      const marketDataUnavailable = prices.source === 'unavailable' || Boolean(prices.marketDataUnavailable);
      const bnbUsd = marketDataUnavailable ? 0 : prices.bnbUsd || 0;

      const resolvePriceBnb = (asset: any) => {
        if (asset.isNativeBnb || String(asset.symbol).toUpperCase() === 'WBNB') return 1;
        const sym = String(asset.symbol || '').toUpperCase();
        const live = prices.bySymbol[sym];
        const pUsd = !marketDataUnavailable && live?.usd && live.usd > 0 ? live.usd : Number(asset.price_usd || 0);
        if (!marketDataUnavailable && pUsd > 0 && bnbUsd > 0) return pUsd / bnbUsd;
        return Number(asset.price_bnb || 0);
      };

      const fromPriceBnb = resolvePriceBnb(fromAsset);
      const toPriceBnb = resolvePriceBnb(toAsset);
      const fromDec = Number(fromAsset.decimals || 18);
      const toDec = Number(toAsset.decimals || 18);

      const dexQuote = await quotePancakeSwapTokenToToken(
        config.rpcUrl,
        fromAsset.contract_address,
        toAsset.contract_address,
        amountIn,
        fromDec,
        toDec,
        slippagePct
      );

      const fallbackRate = fromPriceBnb > 0 && toPriceBnb > 0 ? fromPriceBnb / toPriceBnb : 0;
      const estimatedOutRaw =
        dexQuote.ok && dexQuote.estimatedOut > 0
          ? dexQuote.estimatedOut
          : executionMode === 'platform_balance' && fallbackRate > 0
          ? Math.round(amountIn * fallbackRate * 1e6) / 1e6
          : 0;

      const grossBnbEq = fromAsset.isNativeBnb
        ? roundBnb(amountIn)
        : fromPriceBnb > 0
        ? roundBnb(amountIn * fromPriceBnb)
        : toAsset.isNativeBnb && estimatedOutRaw > 0
        ? roundBnb(estimatedOutRaw)
        : toPriceBnb > 0 && estimatedOutRaw > 0
        ? roundBnb(estimatedOutRaw * toPriceBnb)
        : 0;

      const commission = calculateMarketplaceCommission({
        grossBnb: grossBnbEq,
        executionMode,
        paidToTreasury: false,
        platformFeePercent: config.platformFeePercent,
        developerWallet: config.receivingWallet,
        bnbUsd,
      });

      const finalEstimatedOut =
        commission.chargesCommission && grossBnbEq > 0
          ? Math.round(estimatedOutRaw * (1 - commission.commissionPercent / 100) * 1e6) / 1e6
          : estimatedOutRaw;
      const minOut =
        dexQuote.ok && !commission.chargesCommission
          ? dexQuote.minOut
          : finalEstimatedOut > 0
          ? Math.round(finalEstimatedOut * (1 - slippagePct / 100) * 1e6) / 1e6
          : 0;

      const exchangeRate = amountIn > 0 && finalEstimatedOut > 0 ? Math.round((finalEstimatedOut / amountIn) * 1e6) / 1e6 : 0;

      return jsonRes({
        success: true,
        side: 'swap',
        pairSymbol: `${fromAsset.symbol}/${toAsset.symbol}`,
        tokenSold: fromAsset.symbol,
        tokenPurchased: toAsset.symbol,
        fromToken: {
          id: fromAsset.id,
          symbol: fromAsset.symbol,
          name: fromAsset.name,
          contract_address: fromAsset.contract_address,
          decimals: fromDec,
          isNativeBnb: Boolean(fromAsset.isNativeBnb),
        },
        toToken: {
          id: toAsset.id,
          symbol: toAsset.symbol,
          name: toAsset.name,
          contract_address: toAsset.contract_address,
          decimals: toDec,
          isNativeBnb: Boolean(toAsset.isNativeBnb),
        },
        amountIn,
        estimatedOut: finalEstimatedOut,
        minOut,
        exchangeRate,
        estimatedTokens: toAsset.isNativeBnb ? amountIn : finalEstimatedOut,
        minTokensOut: minOut,
        estimatedBnb: toAsset.isNativeBnb ? finalEstimatedOut : grossBnbEq,
        minBnbOut: minOut,
        slippagePct,
        priceImpactPct: dexQuote.ok ? dexQuote.priceImpactPct : 0.15,
        dexRoutingAvailable: dexQuote.ok,
        routePath: dexQuote.path,
        routeLabel: dexQuote.routeLabel,
        quoteError: dexQuote.ok ? null : dexQuote.error || 'No PancakeSwap V2 liquidity pool found for this swap.',
        pancakePath: dexQuote.path,
        grossBnb: commission.grossBnb,
        platformFeeBnb: commission.commissionBnb,
        platformFeePercent: commission.commissionPercent,
        configuredCommissionPercent: commission.configuredCommissionPercent,
        netBnb: commission.netBnb,
        commission,
        bnbUsd,
        priceSource: prices.source,
        marketDataUnavailable,
        gasEstimate: gas,
      });
    }

    // Legacy single-token Buy / Sell Quote against BNB
    const bnbAmount = Number(body.bnbAmount || 0);
    const tokenAmount = Number(body.tokenAmount || 0);
    if (!tokenId) {
      return jsonRes({ success: false, error: 'tokenId (or fromToken + toToken) is required.' }, 400);
    }
    if (side === 'buy' && (!Number.isFinite(bnbAmount) || bnbAmount <= 0)) {
      return jsonRes({ success: false, error: 'Valid bnbAmount is required for buy quote.' }, 400);
    }
    if (side === 'sell' && (!Number.isFinite(tokenAmount) || tokenAmount <= 0)) {
      return jsonRes({ success: false, error: 'Valid tokenAmount is required for sell quote.' }, 400);
    }

    const token: any = await db.prepare('SELECT * FROM tokens WHERE id = ?').bind(tokenId).first();
    if (!token) return jsonRes({ success: false, error: 'Token not found.' }, 404);

    const [config, prices, gas, contractCheck] = await Promise.all([
      getPlatformConfig(db, resolved),
      fetchLiveMarketPrices(),
      estimateGasPriceGwei(resolved.BNB_RPC_URL),
      introspectBep20Contract(configOrFallbackRpc(resolved.BNB_RPC_URL), token.contract_address).catch(() => ({
        exists: false,
        isContract: false,
      })),
    ]);

    const marketDataUnavailable = prices.source === 'unavailable' || Boolean(prices.marketDataUnavailable);
    const sym = String(token.symbol || '').toUpperCase();
    const live = prices.bySymbol[sym];
    const bnbUsd = marketDataUnavailable ? 0 : prices.bnbUsd || 0;
    const priceUsd = marketDataUnavailable ? 0 : live?.usd && live.usd > 0 ? live.usd : Number(token.price_usd || 0);
    const unitPriceBnb =
      sym === 'WBNB' || sym === 'BNB'
        ? 1
        : !marketDataUnavailable && priceUsd > 0 && bnbUsd > 0
        ? priceUsd / bnbUsd
        : Number(token.price_bnb || 0);

    const decimals = Number(token.decimals || 18);
    const liquidity = await fetchPancakePairLiquidity(config.rpcUrl, token.contract_address, decimals, bnbUsd).catch(() => ({
      hasPool: false,
      pairAddress: null,
      reserveBnb: 0,
      reserveTokens: 0,
      liquidityUsd: 0,
    }));

    if (side === 'buy') {
      const dexQuote = await quotePancakeSwapBnbToToken(
        config.rpcUrl,
        token.contract_address,
        bnbAmount,
        decimals,
        slippagePct
      );
      const chargesCommission = executionMode === 'platform_balance' || !dexQuote.ok;
      const commission = calculateMarketplaceCommission({
        grossBnb: bnbAmount,
        executionMode,
        paidToTreasury: !dexQuote.ok && executionMode === 'pancakeswap_v2',
        platformFeePercent: config.platformFeePercent,
        developerWallet: config.receivingWallet,
        bnbUsd,
      });

      const liveMarketAvailable = !marketDataUnavailable && unitPriceBnb > 0;
      const platformTokenQty = liveMarketAvailable
        ? Math.round((commission.netBnb / unitPriceBnb) * 1e6) / 1e6
        : 0;
      const estimatedTokens = dexQuote.ok && dexQuote.estimatedTokens > 0 ? dexQuote.estimatedTokens : platformTokenQty;
      const minTokensOut = dexQuote.ok
        ? dexQuote.minTokensOut
        : estimatedTokens > 0
        ? Math.round(estimatedTokens * (1 - slippagePct / 100) * 1e6) / 1e6
        : 0;
      const priceImpactPct = dexQuote.ok ? dexQuote.priceImpactPct : 0.05;

      return jsonRes({
        success: true,
        side: 'buy',
        pairSymbol: `${sym}/BNB`,
        tokenSold: 'BNB',
        tokenPurchased: sym,
        token: {
          id: token.id,
          symbol: sym,
          name: token.name,
          contract_address: token.contract_address,
          decimals,
          is_verified: Number(token.is_verified) === 1,
          contractVerifiedOnChain: contractCheck.exists,
        },
        liquidity,
        bnbUsd,
        priceSource: prices.source,
        marketDataUnavailable,
        unitPriceBnb: Math.round(unitPriceBnb * 1e8) / 1e8,
        unitPriceUsd: priceUsd,
        grossBnb: commission.grossBnb,
        platformFeeBnb: chargesCommission ? commission.commissionBnb : 0,
        platformFeePercent: commission.commissionPercent,
        configuredCommissionPercent: commission.configuredCommissionPercent,
        netBnb: commission.netBnb,
        commission,
        estimatedTokens,
        minTokensOut,
        slippagePct,
        priceImpactPct,
        dexRoutingAvailable: dexQuote.ok,
        pancakePath: dexQuote.path.length > 0 ? dexQuote.path : [WBNB_ADDRESS, token.contract_address],
        gasEstimate: gas,
      });
    }

    // SELL QUOTE
    const dexSellQuote = await quotePancakeSwapTokenToBnb(
      config.rpcUrl,
      token.contract_address,
      tokenAmount,
      decimals,
      slippagePct
    );
    const liveGrossBnb = !marketDataUnavailable && unitPriceBnb > 0 ? roundBnb(tokenAmount * unitPriceBnb) : 0;
    const grossBnb = dexSellQuote.ok && dexSellQuote.estimatedBnb > 0 ? dexSellQuote.estimatedBnb : liveGrossBnb;
    const minBnbOut = dexSellQuote.ok
      ? dexSellQuote.minBnbOut
      : grossBnb > 0
      ? roundBnb(grossBnb * (1 - slippagePct / 100))
      : 0;
    const commission = calculateMarketplaceCommission({
      grossBnb,
      executionMode,
      paidToTreasury: false,
      platformFeePercent: config.platformFeePercent,
      developerWallet: config.receivingWallet,
      bnbUsd,
    });

    return jsonRes({
      success: true,
      side: 'sell',
      pairSymbol: `${sym}/BNB`,
      tokenSold: sym,
      tokenPurchased: 'BNB',
      token: {
        id: token.id,
        symbol: sym,
        name: token.name,
        contract_address: token.contract_address,
        decimals,
        is_verified: Number(token.is_verified) === 1,
        contractVerifiedOnChain: contractCheck.exists,
      },
      liquidity,
      bnbUsd,
      priceSource: prices.source,
      marketDataUnavailable,
      unitPriceBnb: Math.round(unitPriceBnb * 1e8) / 1e8,
      unitPriceUsd: priceUsd,
      tokenAmount,
      estimatedBnb: grossBnb,
      minBnbOut,
      grossBnb: commission.grossBnb,
      platformFeeBnb: commission.commissionBnb,
      platformFeePercent: commission.commissionPercent,
      configuredCommissionPercent: commission.configuredCommissionPercent,
      netBnb: commission.netBnb,
      commission,
      slippagePct,
      priceImpactPct: dexSellQuote.ok ? dexSellQuote.priceImpactPct : 0.05,
      dexRoutingAvailable: dexSellQuote.ok,
      routeLabel: dexSellQuote.routeLabel || 'PancakeSwap V2',
      quoteError: dexSellQuote.ok ? null : dexSellQuote.error || 'No PancakeSwap V2 liquidity route found to convert this token into BNB.',
      pancakePath: dexSellQuote.path.length > 0 ? dexSellQuote.path : [token.contract_address, WBNB_ADDRESS],
      gasEstimate: gas,
    });
  } catch (err: any) {
    console.error('[handleQuoteToken Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Could not compute swap quote.' }, 500);
  }
}

function configOrFallbackRpc(rpcUrl?: string): string {
  return rpcUrl && rpcUrl.startsWith('https://') ? rpcUrl : 'https://bsc-dataseed.binance.org/';
}

export async function handlePendingTrade(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const body: any = await request.json().catch(() => ({}));
    const actor = await resolveTradeActor(request, env, body, true);
    if (!actor.ok) {
      const authErr = actor as { error?: string; status?: number };
      return jsonRes({ success: false, error: authErr.error || 'Authentication required.' }, authErr.status || 401);
    }

    const rl = checkRateLimit(`tok_pending:${actor.uid}:${getClientIp(request)}`, 30, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, actor.uid, actor.email, actor.name || '', actor.walletAddress || undefined);

    const tokenId = String(body.tokenId || '').trim();
    const txHash = String(body.txHash || '').trim();
    const side: 'buy' | 'sell' | 'swap' = body.side === 'sell' ? 'sell' : body.side === 'swap' ? 'swap' : 'buy';
    const bnbAmount = roundBnb(Number(body.bnbAmount || 0));
    const tokenAmount = Math.max(0, Number(body.tokenAmount || 0));
    const slippagePct = Math.min(15, Math.max(0.1, Number(body.slippagePct ?? 2) || 2));

    if (!tokenId || !isValidTxHash(txHash)) {
      return jsonRes({ success: false, error: 'Valid tokenId and 0x transaction hash are required.' }, 400);
    }

    const token: any = await resolveMarketplaceAsset(db, tokenId);
    if (!token) return jsonRes({ success: false, error: 'Token not found in marketplace.' }, 404);

    const cleanHash = txHash.toLowerCase();
    const nowIso = new Date().toISOString();
    const unitPriceBnb = tokenAmount > 0 && bnbAmount > 0 ? roundBnb(bnbAmount / tokenAmount) : Number(token.price_bnb || 0);

    const upsertRes = await upsertTradeRecords(db, {
      txHash: cleanHash,
      userId: actor.uid,
      email: actor.email,
      side,
      token,
      tokenSoldOverride: body.tokenSold ? String(body.tokenSold).toUpperCase() : undefined,
      tokenPurchasedOverride: body.tokenPurchased ? String(body.tokenPurchased).toUpperCase() : undefined,
      pairSymbolOverride: body.pairSymbol ? String(body.pairSymbol).toUpperCase() : undefined,
      tokenAmount,
      bnbAmount,
      feeBnb: 0,
      netBnb: bnbAmount,
      priceBnb: unitPriceBnb,
      slippagePct,
      priceImpactPct: Number(body.priceImpactPct || 0),
      gasFeeBnb: 0,
      executionMode: 'pancakeswap_v2',
      dexProvider: body.dexProvider ? String(body.dexProvider) : 'PancakeSwap V2',
      swapRoute: Array.isArray(body.routePath) ? body.routePath.join(' -> ') : null,
      lifecycleStatus: 'pending',
      failureReason: null,
      nowIso,
    });

    if (upsertRes.conflictCompleted) {
      return jsonRes({ success: false, error: 'This transaction hash has already been settled.' }, 409);
    }

    return jsonRes({
      success: true,
      pending: true,
      order: {
        id: upsertRes.orderId,
        reference: upsertRes.reference,
        tx_hash: cleanHash,
        order_side: side,
        token_symbol: token.symbol,
        pair_symbol: body.pairSymbol || `${token.symbol}/BNB`,
        token_sold: body.tokenSold || (side === 'sell' ? token.symbol : 'BNB'),
        token_purchased: body.tokenPurchased || (side === 'sell' ? 'BNB' : token.symbol),
        token_amount: tokenAmount,
        bnb_amount: bnbAmount,
        status: 'pending',
        status_label: 'Pending',
        created_at: nowIso,
      },
    });
  } catch (err: any) {
    console.error('[handlePendingTrade Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Could not record pending swap.' }, 500);
  }
}

export async function handleBuyToken(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const body: any = await request.json().catch(() => ({}));
    const tokenId = String(body.tokenId || '').trim();
    const executionMode = body.executionMode === 'platform_balance' ? 'platform_balance' : 'pancakeswap_v2';

    const actor = await resolveTradeActor(request, env, body, executionMode === 'pancakeswap_v2');
    if (!actor.ok) {
      const authErr = actor as { error?: string; status?: number };
      return jsonRes({ success: false, error: authErr.error || 'Authentication required.' }, authErr.status || 401);
    }

    const rl = checkRateLimit(`tok_buy:${actor.uid}:${getClientIp(request)}`, 20, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, actor.uid, actor.email, actor.name || '', actor.walletAddress || undefined);

    const txHash = body.txHash ? String(body.txHash).trim() : '';
    const requestedBnb = Number(body.bnbAmount || 0);
    const slippagePct = Math.min(15, Math.max(0.1, Number(body.slippagePct ?? 2) || 2));

    const token: any = await resolveMarketplaceAsset(db, tokenId);
    if (!token) return jsonRes({ success: false, error: 'Token not found in marketplace.' }, 404);
    if (Number(token.tradable) !== 1) {
      return jsonRes({ success: false, error: 'This token is currently paused or awaiting Admin approval.' }, 403);
    }

    const [config, prices] = await Promise.all([
      getPlatformConfig(db, resolved),
      fetchLiveMarketPrices(),
    ]);

    const marketDataUnavailable = prices.source === 'unavailable' || Boolean(prices.marketDataUnavailable);
    const sym = String(token.symbol || '').toUpperCase();
    const live = prices.bySymbol[sym];
    const bnbUsd = marketDataUnavailable ? 0 : prices.bnbUsd || 0;
    const priceUsd = marketDataUnavailable ? 0 : live?.usd && live.usd > 0 ? live.usd : Number(token.price_usd || 0);
    const unitPriceBnb =
      sym === 'WBNB' || sym === 'BNB'
        ? 1
        : !marketDataUnavailable && priceUsd > 0 && bnbUsd > 0
        ? priceUsd / bnbUsd
        : Number(token.price_bnb || 0);

    const nowIso = new Date().toISOString();
    let grossBnb = roundBnb(requestedBnb);
    let gasFeeBnb = 0;
    let verifiedTxHash: string | null = null;
    let paidToTreasury = false;
    let tokenQty = 0;

    if (executionMode === 'platform_balance') {
      if (!Number.isFinite(grossBnb) || grossBnb <= 0) {
        return jsonRes({ success: false, error: 'Valid BNB purchase amount is required.' }, 400);
      }
      if (marketDataUnavailable || unitPriceBnb <= 0) {
        return jsonRes(
          {
            success: false,
            error: 'Live BNB market price is unavailable. Cannot price platform balance purchase right now.',
          },
          503
        );
      }

      const userRow: any = await db
        .prepare('SELECT bnb_balance, balance, account_status FROM users WHERE id = ?')
        .bind(actor.uid)
        .first();
      if (userRow?.account_status === 'suspended') {
        return jsonRes({ success: false, error: 'Account is suspended.' }, 403);
      }
      const avail = roundBnb(Number(userRow?.bnb_balance ?? userRow?.balance ?? 0));
      if (grossBnb > avail) {
        return jsonRes(
          {
            success: false,
            error: 'Insufficient platform BNB balance. Fund your wallet first or pay directly via MetaMask/WalletConnect.',
          },
          400
        );
      }

      const breakdown = calculateFeeBreakdown(grossBnb, config.platformFeePercent);
      tokenQty = Math.round((breakdown.netAmount / unitPriceBnb) * 1e6) / 1e6;
      if (tokenQty <= 0) {
        return jsonRes({ success: false, error: 'Calculated token output is 0. Increase BNB amount.' }, 400);
      }

      const debitRes = await db
        .prepare(
          `UPDATE users
           SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
               balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
               total_fees_paid = ROUND(COALESCE(total_fees_paid, 0) + ?, 8),
               updated_at = ?
           WHERE id = ? AND COALESCE(bnb_balance, balance, 0) >= ?`
        )
        .bind(breakdown.grossAmount, breakdown.grossAmount, breakdown.platformFee, nowIso, actor.uid, breakdown.grossAmount)
        .run();
      if (Number(debitRes?.meta?.changes ?? 0) !== 1) {
        return jsonRes({ success: false, error: 'Insufficient platform BNB balance.' }, 400);
      }
    } else {
      // On-chain verification via BNB Smart Chain Mainnet
      if (!isValidTxHash(txHash)) {
        return jsonRes(
          {
            success: false,
            error: 'Valid BSC transaction hash (0x + 64 hex) is required for on-chain swap verification.',
          },
          400
        );
      }
      verifiedTxHash = txHash.toLowerCase();

      const existingOrder: any = await db
        .prepare('SELECT id, status FROM marketplace_orders WHERE LOWER(tx_hash) = ? LIMIT 1')
        .bind(verifiedTxHash)
        .first()
        .catch(() => null);
      if (existingOrder && normalizeTradeStatus(existingOrder.status) === 'successful') {
        return jsonRes({ success: false, error: 'This transaction hash has already been settled.' }, 409);
      }

      const allowedTargets = [PANCAKESWAP_V2_ROUTER];
      if (normalizeAddress(token.contract_address) === normalizeAddress(WBNB_ADDRESS)) {
        allowedTargets.push(WBNB_ADDRESS);
      }
      if (isValidEvmAddress(config.receivingWallet)) allowedTargets.push(config.receivingWallet);

      const ver = await verifyBnbTransaction({
        rpcUrl: config.rpcUrl,
        txHash: verifiedTxHash,
        expectedChainId: config.chainId,
        allowedRecipients: allowedTargets,
        requiredConfirmations: config.requiredConfirmations,
      });

      if (!ver.valid) {
        const classified = classifyOnChainFailure(ver);
        if (classified.kind === 'pending') {
          const pendingRec = await upsertTradeRecords(db, {
            txHash: verifiedTxHash,
            userId: actor.uid,
            email: actor.email,
            side: 'buy',
            token,
            tokenAmount: 0,
            bnbAmount: ver.valueBnb || grossBnb,
            feeBnb: 0,
            netBnb: ver.valueBnb || grossBnb,
            priceBnb: unitPriceBnb,
            slippagePct,
            priceImpactPct: 0,
            gasFeeBnb: ver.gasFeeBnb || 0,
            executionMode: 'pancakeswap_v2',
            developerWallet: config.receivingWallet || null,
            feeBasis: 'Awaiting BSC block confirmation',
            dexProvider: 'PancakeSwap V2',
            lifecycleStatus: 'pending',
            failureReason: null,
            nowIso,
          });
          return jsonRes(
            {
              success: false,
              pending: true,
              status: 'pending',
              error: classified.reason,
              order: {
                id: pendingRec.orderId,
                reference: pendingRec.reference,
                tx_hash: verifiedTxHash,
                status: 'pending',
              },
            },
            202
          );
        }

        if (classified.kind === 'failed') {
          await upsertTradeRecords(db, {
            txHash: verifiedTxHash,
            userId: actor.uid,
            email: actor.email,
            side: 'buy',
            token,
            tokenAmount: 0,
            bnbAmount: ver.valueBnb || grossBnb,
            feeBnb: 0,
            netBnb: 0,
            priceBnb: unitPriceBnb,
            slippagePct,
            priceImpactPct: 0,
            gasFeeBnb: ver.gasFeeBnb || 0,
            executionMode: 'pancakeswap_v2',
            lifecycleStatus: 'failed',
            failureReason: classified.reason,
            nowIso,
          });
          return jsonRes(
            { success: false, status: 'failed', failureReason: classified.reason, error: classified.reason },
            400
          );
        }

        return jsonRes({ success: false, error: classified.reason }, 503);
      }

      if (actor.isWalletOnly && actor.walletAddress && normalizeAddress(ver.from) !== actor.walletAddress) {
        return jsonRes(
          { success: false, error: 'Connected wallet address does not match the on-chain transaction sender.' },
          403
        );
      }

      grossBnb = ver.valueBnb;
      gasFeeBnb = ver.gasFeeBnb;

      if (ver.to === PANCAKESWAP_V2_ROUTER.toLowerCase() || ver.to === WBNB_ADDRESS.toLowerCase()) {
        const transferredRaw = checkErc20TransferInLogs(ver.logs, token.contract_address, ver.from);
        const wbnbDeposited =
          sym === 'WBNB' || sym === 'BNB' ? checkWbnbDepositInLogs(ver.logs) : 0n;
        const dec = Number(token.decimals || 18);
        const onChainTokens = Number(transferredRaw) / Math.pow(10, dec);
        const onChainWbnbDeposit = weiToBnb(wbnbDeposited);
        if (onChainTokens > 0) {
          tokenQty = Math.round(onChainTokens * 1e6) / 1e6;
        } else if (onChainWbnbDeposit > 0 && (sym === 'WBNB' || sym === 'BNB')) {
          tokenQty = onChainWbnbDeposit;
        } else if (sym !== 'WBNB' && sym !== 'BNB') {
          const reason = `Transaction did not transfer ${sym} (${token.contract_address}) to buyer wallet ${ver.from}.`;
          await upsertTradeRecords(db, {
            txHash: verifiedTxHash,
            userId: actor.uid,
            email: actor.email,
            side: 'buy',
            token,
            tokenAmount: 0,
            bnbAmount: grossBnb,
            feeBnb: 0,
            netBnb: 0,
            priceBnb: unitPriceBnb,
            slippagePct,
            priceImpactPct: 0,
            gasFeeBnb,
            executionMode: 'pancakeswap_v2',
            lifecycleStatus: 'failed',
            failureReason: reason,
            nowIso,
          });
          return jsonRes({ success: false, status: 'failed', failureReason: reason, error: reason }, 400);
        } else {
          tokenQty = grossBnb;
        }
      } else {
        paidToTreasury = true;
        if (unitPriceBnb <= 0) {
          const reason = 'Live token market price unavailable for treasury settlement.';
          await upsertTradeRecords(db, {
            txHash: verifiedTxHash,
            userId: actor.uid,
            email: actor.email,
            side: 'buy',
            token,
            tokenAmount: 0,
            bnbAmount: grossBnb,
            feeBnb: 0,
            netBnb: 0,
            priceBnb: 0,
            slippagePct,
            priceImpactPct: 0,
            gasFeeBnb,
            executionMode: 'pancakeswap_v2',
            lifecycleStatus: 'failed',
            failureReason: reason,
            nowIso,
          });
          return jsonRes({ success: false, status: 'failed', error: reason }, 503);
        }
        const breakdown = calculateFeeBreakdown(grossBnb, config.platformFeePercent);
        tokenQty = Math.round((breakdown.netAmount / unitPriceBnb) * 1e6) / 1e6;
      }
    }

    const commission = calculateMarketplaceCommission({
      grossBnb,
      executionMode,
      paidToTreasury,
      platformFeePercent: config.platformFeePercent,
      developerWallet: config.receivingWallet,
      bnbUsd,
    });
    const feeBnb = commission.commissionBnb;
    const netBnb = commission.netBnb;
    const effectiveUnitPrice = tokenQty > 0 && netBnb > 0 ? roundBnb(netBnb / tokenQty) : unitPriceBnb;

    const tradeRecord = await upsertTradeRecords(db, {
      txHash: verifiedTxHash,
      userId: actor.uid,
      email: actor.email,
      side: 'buy',
      token,
      tokenAmount: tokenQty,
      bnbAmount: grossBnb,
      feeBnb,
      netBnb,
      priceBnb: effectiveUnitPrice,
      slippagePct,
      priceImpactPct: Number(body.priceImpactPct || 0),
      gasFeeBnb,
      executionMode,
      developerWallet: commission.developerWallet,
      feeBasis: commission.feeBasis,
      swapRoute: `BNB -> ${sym}`,
      dexProvider: executionMode === 'platform_balance' ? 'Platform Ledger' : paidToTreasury ? 'Treasury Settlement' : 'PancakeSwap V2',
      lifecycleStatus: 'successful',
      failureReason: null,
      nowIso,
    });

    if (tradeRecord.conflictCompleted) {
      return jsonRes({ success: false, error: 'This transaction hash has already been settled.' }, 409);
    }

    const { orderId, reference } = tradeRecord;

    const postStatements: any[] = [
      db
        .prepare(
          `INSERT INTO wallet_transactions (id, user_id, reference, tx_hash, amount, gross_amount, fee_amount, platform_fee, net_amount, type, transaction_type, description, status, created_at, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'token_buy', 'token_buy', ?, 'Completed', ?, ?)`
        )
        .bind(
          'wtx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
          actor.uid,
          reference,
          verifiedTxHash,
          grossBnb,
          grossBnb,
          feeBnb,
          feeBnb,
          netBnb,
          `Bought ${tokenQty.toLocaleString()} ${sym} for ${grossBnb} BNB (${executionMode})`,
          nowIso,
          nowIso
        ),
    ];

    if (executionMode === 'platform_balance' || paidToTreasury) {
      postStatements.push(
        db
          .prepare(
            `INSERT INTO token_holdings (id, user_id, token_id, contract_address, symbol, balance, avg_buy_price_bnb, total_cost_bnb, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id, contract_address) DO UPDATE SET
               balance = ROUND(COALESCE(token_holdings.balance, 0) + excluded.balance, 8),
               total_cost_bnb = ROUND(COALESCE(token_holdings.total_cost_bnb, 0) + excluded.total_cost_bnb, 8),
               avg_buy_price_bnb = CASE
                 WHEN (COALESCE(token_holdings.balance, 0) + excluded.balance) > 0
                 THEN ROUND((COALESCE(token_holdings.total_cost_bnb, 0) + excluded.total_cost_bnb) / (COALESCE(token_holdings.balance, 0) + excluded.balance), 8)
                 ELSE excluded.avg_buy_price_bnb
               END,
               updated_at = excluded.updated_at`
          )
          .bind(
            'hld_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
            actor.uid,
            token.id,
            String(token.contract_address).toLowerCase(),
            sym,
            tokenQty,
            effectiveUnitPrice,
            netBnb,
            nowIso
          )
      );
    }

    await db.batch(postStatements);
    await syncUserWallet(db, actor.uid);
    const updatedUser: any = await db.prepare('SELECT bnb_balance, balance FROM users WHERE id = ?').bind(actor.uid).first();

    if (feeBnb > 0) {
      await recordDeveloperCommission(db, {
        sourceType: 'marketplace_order',
        sourceId: orderId,
        orderId,
        sourceReference: reference,
        payerUserId: actor.uid,
        payerEmail: actor.email,
        developerWallet: commission.developerWallet,
        feeBasis: commission.feeBasis,
        grossBnb,
        commissionPercent: commission.commissionPercent,
        commissionBnb: feeBnb,
        netBnb,
        grossUsd: commission.grossUsd,
        commissionUsd: commission.commissionUsd,
        txHash: verifiedTxHash,
        description: `30% Developer Commission on ${sym} marketplace buy`,
        env: resolved,
      });
    }

    await createPaymentReceipt(db, {
      userId: actor.uid,
      userEmail: actor.email,
      transactionType: 'token_buy',
      reference,
      txHash: verifiedTxHash,
      paymentMethod: executionMode,
      grossAmount: grossBnb,
      commissionAmount: feeBnb,
      netAmount: netBnb,
      description: `Bought ${tokenQty.toLocaleString()} ${sym}`,
    });

    await recordSecurityLog(db, {
      userId: actor.uid,
      userEmail: actor.email,
      eventType: 'token_bought',
      severity: 'info',
      ipAddress: getClientIp(request),
      txHash: verifiedTxHash,
      details: `Bought ${tokenQty} ${sym} for ${grossBnb} BNB via ${executionMode}`,
    });

    await createNotification(
      db,
      actor.uid,
      `${sym} Purchase Confirmed`,
      `Acquired ${tokenQty.toLocaleString()} ${sym} (${grossBnb} BNB).`,
      'marketplace'
    );

    return jsonRes({
      success: true,
      order: {
        id: orderId,
        reference,
        tx_hash: verifiedTxHash,
        order_side: 'buy',
        pair_symbol: `${sym}/BNB`,
        token_sold: 'BNB',
        token_purchased: sym,
        token_symbol: sym,
        token_amount: tokenQty,
        bnb_amount: grossBnb,
        fee_bnb: feeBnb,
        commission_bnb: feeBnb,
        net_bnb: netBnb,
        developer_wallet: commission.developerWallet,
        fee_basis: commission.feeBasis,
        execution_mode: executionMode,
        status: 'successful',
        status_label: 'Successful',
      },
      balance: roundBnb(Number(updatedUser?.bnb_balance ?? updatedUser?.balance ?? 0)),
    });
  } catch (err: any) {
    console.error('[handleBuyToken Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Token purchase failed.' }, 500);
  }
}

export async function handleSellToken(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const body: any = await request.json().catch(() => ({}));
    const tokenId = String(body.tokenId || '').trim();
    const tokenAmount = Number(body.tokenAmount || 0);
    const txHash = body.txHash ? String(body.txHash).trim() : '';
    const slippagePct = Math.min(15, Math.max(0.1, Number(body.slippagePct ?? 2) || 2));
    const executionMode =
      body.executionMode === 'pancakeswap_v2' || Boolean(txHash) ? 'pancakeswap_v2' : 'platform_balance';

    const actor = await resolveTradeActor(request, env, body, executionMode === 'pancakeswap_v2');
    if (!actor.ok) {
      const authErr = actor as { error?: string; status?: number };
      return jsonRes({ success: false, error: authErr.error || 'Authentication required.' }, authErr.status || 401);
    }

    const rl = checkRateLimit(`tok_sell:${actor.uid}:${getClientIp(request)}`, 20, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, actor.uid, actor.email, actor.name || '', actor.walletAddress || undefined);

    if (!tokenId) {
      return jsonRes({ success: false, error: 'Valid tokenId is required.' }, 400);
    }
    if (executionMode === 'platform_balance' && (!Number.isFinite(tokenAmount) || tokenAmount <= 0)) {
      return jsonRes({ success: false, error: 'Valid token quantity is required.' }, 400);
    }

    const token: any = await resolveMarketplaceAsset(db, tokenId);
    if (!token) return jsonRes({ success: false, error: 'Token not found.' }, 404);
    if (Number(token.sellable) !== 1) {
      return jsonRes({ success: false, error: 'Selling is currently disabled for this token.' }, 403);
    }

    const [config, prices] = await Promise.all([
      getPlatformConfig(db, resolved),
      fetchLiveMarketPrices(),
    ]);

    const marketDataUnavailable = prices.source === 'unavailable' || Boolean(prices.marketDataUnavailable);
    const sym = String(token.symbol || '').toUpperCase();
    const live = prices.bySymbol[sym];
    const bnbUsd = marketDataUnavailable ? 0 : prices.bnbUsd || 0;
    const priceUsd = marketDataUnavailable ? 0 : live?.usd && live.usd > 0 ? live.usd : Number(token.price_usd || 0);
    const unitPriceBnb =
      sym === 'WBNB' || sym === 'BNB'
        ? 1
        : !marketDataUnavailable && priceUsd > 0 && bnbUsd > 0
        ? priceUsd / bnbUsd
        : Number(token.price_bnb || 0);

    const nowIso = new Date().toISOString();

    if (executionMode === 'pancakeswap_v2') {
      if (!isValidTxHash(txHash)) {
        return jsonRes(
          { success: false, error: 'Valid BSC transaction hash is required for on-chain DEX sell verification.' },
          400
        );
      }
      const verifiedTxHash = txHash.toLowerCase();

      const existingOrder: any = await db
        .prepare('SELECT id, status FROM marketplace_orders WHERE LOWER(tx_hash) = ? LIMIT 1')
        .bind(verifiedTxHash)
        .first()
        .catch(() => null);
      if (existingOrder && normalizeTradeStatus(existingOrder.status) === 'successful') {
        return jsonRes({ success: false, error: 'Transaction hash already settled.' }, 409);
      }

      const allowedSellTargets = [PANCAKESWAP_V2_ROUTER];
      if (sym === 'WBNB') allowedSellTargets.push(WBNB_ADDRESS);

      const ver = await verifyBnbTransaction({
        rpcUrl: config.rpcUrl,
        txHash: verifiedTxHash,
        expectedChainId: config.chainId,
        allowedRecipients: allowedSellTargets,
        requiredConfirmations: config.requiredConfirmations,
      });

      if (!ver.valid) {
        const classified = classifyOnChainFailure(ver);
        if (classified.kind === 'pending') {
          const pendingRec = await upsertTradeRecords(db, {
            txHash: verifiedTxHash,
            userId: actor.uid,
            email: actor.email,
            side: 'sell',
            token,
            tokenAmount: Math.max(0, tokenAmount),
            bnbAmount: roundBnb(Math.max(0, Number(body.bnbAmount || 0))),
            feeBnb: 0,
            netBnb: roundBnb(Math.max(0, Number(body.bnbAmount || 0))),
            priceBnb: unitPriceBnb,
            slippagePct,
            priceImpactPct: 0,
            gasFeeBnb: ver.gasFeeBnb || 0,
            executionMode: 'pancakeswap_v2',
            developerWallet: config.receivingWallet || null,
            feeBasis: 'Awaiting BSC block confirmation',
            dexProvider: 'PancakeSwap V2',
            lifecycleStatus: 'pending',
            failureReason: null,
            nowIso,
          });
          return jsonRes(
            {
              success: false,
              pending: true,
              status: 'pending',
              error: classified.reason,
              order: {
                id: pendingRec.orderId,
                reference: pendingRec.reference,
                tx_hash: verifiedTxHash,
                status: 'pending',
              },
            },
            202
          );
        }

        if (classified.kind === 'failed') {
          await upsertTradeRecords(db, {
            txHash: verifiedTxHash,
            userId: actor.uid,
            email: actor.email,
            side: 'sell',
            token,
            tokenAmount: Math.max(0, tokenAmount),
            bnbAmount: 0,
            feeBnb: 0,
            netBnb: 0,
            priceBnb: unitPriceBnb,
            slippagePct,
            priceImpactPct: 0,
            gasFeeBnb: ver.gasFeeBnb || 0,
            executionMode: 'pancakeswap_v2',
            lifecycleStatus: 'failed',
            failureReason: classified.reason,
            nowIso,
          });
          return jsonRes(
            { success: false, status: 'failed', failureReason: classified.reason, error: classified.reason },
            400
          );
        }

        return jsonRes({ success: false, error: classified.reason }, 503);
      }

      if (actor.isWalletOnly && actor.walletAddress && normalizeAddress(ver.from) !== actor.walletAddress) {
        return jsonRes(
          { success: false, error: 'Connected wallet address does not match the on-chain transaction sender.' },
          403
        );
      }

      const soldRaw = checkErc20TransferFromInLogs(ver.logs, token.contract_address, ver.from);
      const dec = Number(token.decimals || 18);
      const onChainSold = Number(soldRaw) / Math.pow(10, dec);
      if (onChainSold <= 0 && sym !== 'WBNB' && sym !== 'BNB') {
        const reason = `Transaction logs do not verify ${sym} transfer from seller ${ver.from}.`;
        await upsertTradeRecords(db, {
          txHash: verifiedTxHash,
          userId: actor.uid,
          email: actor.email,
          side: 'sell',
          token,
          tokenAmount: Math.max(0, tokenAmount),
          bnbAmount: 0,
          feeBnb: 0,
          netBnb: 0,
          priceBnb: unitPriceBnb,
          slippagePct,
          priceImpactPct: 0,
          gasFeeBnb: ver.gasFeeBnb,
          executionMode: 'pancakeswap_v2',
          lifecycleStatus: 'failed',
          failureReason: reason,
          nowIso,
        });
        return jsonRes({ success: false, status: 'failed', failureReason: reason, error: reason }, 400);
      }

      const finalSoldQty = onChainSold > 0 ? Math.round(onChainSold * 1e6) / 1e6 : tokenAmount;
      const wbnbWithdrawnWei = checkWbnbWithdrawalInLogs(ver.logs);
      const onChainBnbOut = weiToBnb(wbnbWithdrawnWei);
      const grossBnb =
        onChainBnbOut > 0
          ? onChainBnbOut
          : unitPriceBnb > 0
          ? roundBnb(finalSoldQty * unitPriceBnb)
          : roundBnb(Math.max(0, Number(body.bnbAmount || 0)));
      const effectivePrice = finalSoldQty > 0 && grossBnb > 0 ? roundBnb(grossBnb / finalSoldQty) : unitPriceBnb;

      const commission = calculateMarketplaceCommission({
        grossBnb,
        executionMode: 'pancakeswap_v2',
        paidToTreasury: false,
        platformFeePercent: config.platformFeePercent,
        developerWallet: config.receivingWallet,
        bnbUsd,
      });

      const tradeRec = await upsertTradeRecords(db, {
        txHash: verifiedTxHash,
        userId: actor.uid,
        email: actor.email,
        side: 'sell',
        token,
        tokenAmount: finalSoldQty,
        bnbAmount: grossBnb,
        feeBnb: 0,
        netBnb: grossBnb,
        priceBnb: effectivePrice,
        slippagePct,
        priceImpactPct: Number(body.priceImpactPct || 0),
        gasFeeBnb: ver.gasFeeBnb,
        executionMode: 'pancakeswap_v2',
        developerWallet: commission.developerWallet,
        feeBasis: commission.feeBasis,
        swapRoute: `${sym} -> BNB`,
        dexProvider: 'PancakeSwap V2',
        lifecycleStatus: 'successful',
        failureReason: null,
        nowIso,
      });

      if (tradeRec.conflictCompleted) {
        return jsonRes({ success: false, error: 'Transaction hash already settled.' }, 409);
      }

      await db
        .prepare(
          `INSERT INTO wallet_transactions (id, user_id, reference, tx_hash, amount, gross_amount, fee_amount, platform_fee, net_amount, type, transaction_type, description, status, created_at, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, 'token_sell', 'token_sell', ?, 'Completed', ?, ?)`
        )
        .bind(
          'wtx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
          actor.uid,
          tradeRec.reference,
          verifiedTxHash,
          grossBnb,
          grossBnb,
          grossBnb,
          `Swapped ${finalSoldQty.toLocaleString()} ${sym} for ${grossBnb} BNB via PancakeSwap V2`,
          nowIso,
          nowIso
        )
        .run();

      await createPaymentReceipt(db, {
        userId: actor.uid,
        userEmail: actor.email,
        transactionType: 'token_sell',
        reference: tradeRec.reference,
        txHash: verifiedTxHash,
        paymentMethod: 'pancakeswap_v2',
        grossAmount: grossBnb,
        commissionAmount: 0,
        netAmount: grossBnb,
        description: `Sold ${finalSoldQty.toLocaleString()} ${sym} via PancakeSwap V2`,
      });

      await recordSecurityLog(db, {
        userId: actor.uid,
        userEmail: actor.email,
        eventType: 'token_sold_dex',
        severity: 'info',
        ipAddress: getClientIp(request),
        txHash: verifiedTxHash,
        details: `Sold ${finalSoldQty} ${sym} for ${grossBnb} BNB on PancakeSwap V2`,
      });

      await createNotification(
        db,
        actor.uid,
        `${sym} DEX Swap Verified`,
        `Sold ${finalSoldQty.toLocaleString()} ${sym} for ${grossBnb} BNB on PancakeSwap V2.`,
        'marketplace'
      );

      const userBalRow: any = await db.prepare('SELECT bnb_balance, balance FROM users WHERE id = ?').bind(actor.uid).first();
      return jsonRes({
        success: true,
        order: {
          id: tradeRec.orderId,
          reference: tradeRec.reference,
          tx_hash: verifiedTxHash,
          order_side: 'sell',
          pair_symbol: `${sym}/BNB`,
          token_sold: sym,
          token_purchased: 'BNB',
          token_symbol: sym,
          token_amount: finalSoldQty,
          bnb_amount: grossBnb,
          fee_bnb: 0,
          commission_bnb: 0,
          net_bnb: grossBnb,
          developer_wallet: commission.developerWallet,
          fee_basis: commission.feeBasis,
          execution_mode: 'pancakeswap_v2',
          status: 'successful',
          status_label: 'Successful',
        },
        balance: roundBnb(Number(userBalRow?.bnb_balance ?? userBalRow?.balance ?? 0)),
      });
    }

    // Platform Holding Balance Sell
    if (marketDataUnavailable || unitPriceBnb <= 0) {
      return jsonRes(
        {
          success: false,
          error: 'Live market price is unavailable. Cannot value platform holding sale without live pricing.',
        },
        503
      );
    }

    const contractLower = String(token.contract_address).toLowerCase();
    const holding: any = await db
      .prepare('SELECT * FROM token_holdings WHERE user_id = ? AND contract_address = ?')
      .bind(actor.uid, contractLower)
      .first();

    if (!holding || Number(holding.balance || 0) < tokenAmount) {
      return jsonRes(
        {
          success: false,
          error: `Insufficient ${sym} holding balance (available: ${Number(holding?.balance || 0)}).`,
        },
        400
      );
    }

    const grossProceedsBnb = roundBnb(tokenAmount * unitPriceBnb);
    if (grossProceedsBnb <= 0) {
      return jsonRes({ success: false, error: 'Sale proceeds too small to settle.' }, 400);
    }
    const commission = calculateMarketplaceCommission({
      grossBnb: grossProceedsBnb,
      executionMode: 'platform_balance',
      platformFeePercent: config.platformFeePercent,
      developerWallet: config.receivingWallet,
      bnbUsd,
    });

    const deductRes = await db
      .prepare(
        `UPDATE token_holdings
         SET balance = ROUND(COALESCE(balance, 0) - ?, 8),
             updated_at = ?
         WHERE user_id = ? AND contract_address = ? AND COALESCE(balance, 0) >= ?`
      )
      .bind(tokenAmount, nowIso, actor.uid, contractLower, tokenAmount)
      .run();

    if (Number(deductRes?.meta?.changes ?? 0) !== 1) {
      return jsonRes({ success: false, error: `Insufficient ${sym} holding balance.` }, 400);
    }

    try {
      const creditRes = await db
        .prepare(
          `UPDATE users
           SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
               balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
               total_earned = ROUND(COALESCE(total_earned, 0) + ?, 8),
               total_fees_paid = ROUND(COALESCE(total_fees_paid, 0) + ?, 8),
               updated_at = ?
           WHERE id = ?`
        )
        .bind(commission.netBnb, commission.netBnb, commission.netBnb, commission.commissionBnb, nowIso, actor.uid)
        .run();

      if (Number(creditRes?.meta?.changes ?? 0) !== 1) {
        throw new Error('Failed to credit user BNB balance.');
      }
    } catch (creditErr) {
      await db
        .prepare(
          `UPDATE token_holdings SET balance = ROUND(COALESCE(balance, 0) + ?, 8), updated_at = ? WHERE user_id = ? AND contract_address = ?`
        )
        .bind(tokenAmount, nowIso, actor.uid, contractLower)
        .run()
        .catch(() => {});
      throw creditErr;
    }

    const tradeRec = await upsertTradeRecords(db, {
      txHash: null,
      userId: actor.uid,
      email: actor.email,
      side: 'sell',
      token,
      tokenAmount,
      bnbAmount: commission.grossBnb,
      feeBnb: commission.commissionBnb,
      netBnb: commission.netBnb,
      priceBnb: unitPriceBnb,
      slippagePct,
      priceImpactPct: 0,
      gasFeeBnb: 0,
      executionMode: 'platform_balance',
      developerWallet: commission.developerWallet,
      feeBasis: commission.feeBasis,
      swapRoute: `${sym} -> BNB`,
      dexProvider: 'Platform Ledger',
      lifecycleStatus: 'successful',
      failureReason: null,
      nowIso,
    });

    await db
      .prepare(
        `INSERT INTO wallet_transactions (id, user_id, reference, tx_hash, amount, gross_amount, fee_amount, platform_fee, net_amount, type, transaction_type, description, status, created_at, completed_at)
         VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 'token_sell', 'token_sell', ?, 'Completed', ?, ?)`
      )
      .bind(
        'wtx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
        actor.uid,
        tradeRec.reference,
        commission.grossBnb,
        commission.grossBnb,
        commission.commissionBnb,
        commission.commissionBnb,
        commission.netBnb,
        `Sold ${tokenAmount.toLocaleString()} ${sym} — Credited ${commission.netBnb} BNB`,
        nowIso,
        nowIso
      )
      .run();

    const updatedUser: any = await db.prepare('SELECT bnb_balance, balance FROM users WHERE id = ?').bind(actor.uid).first();
    const nextBalance = roundBnb(Number(updatedUser?.bnb_balance ?? updatedUser?.balance ?? 0));
    await syncUserWallet(db, actor.uid, nextBalance);

    if (commission.commissionBnb > 0) {
      await recordDeveloperCommission(db, {
        sourceType: 'marketplace_order',
        sourceId: tradeRec.orderId,
        orderId: tradeRec.orderId,
        sourceReference: tradeRec.reference,
        payerUserId: actor.uid,
        payerEmail: actor.email,
        developerWallet: commission.developerWallet,
        feeBasis: commission.feeBasis,
        grossBnb: commission.grossBnb,
        commissionPercent: commission.commissionPercent,
        commissionBnb: commission.commissionBnb,
        netBnb: commission.netBnb,
        grossUsd: commission.grossUsd,
        commissionUsd: commission.commissionUsd,
        txHash: null,
        description: `30% Developer Commission on ${sym} marketplace sell`,
        env: resolved,
      });
    }

    await createPaymentReceipt(db, {
      userId: actor.uid,
      userEmail: actor.email,
      transactionType: 'token_sell',
      reference: tradeRec.reference,
      txHash: null,
      paymentMethod: 'platform_balance',
      grossAmount: commission.grossBnb,
      commissionAmount: commission.commissionBnb,
      netAmount: commission.netBnb,
      description: `Sold ${tokenAmount.toLocaleString()} ${sym}`,
    });

    await createNotification(
      db,
      actor.uid,
      `${sym} Sale Settled`,
      `Sold ${tokenAmount.toLocaleString()} ${sym} for ${commission.netBnb} BNB net proceeds.`,
      'marketplace'
    );

    return jsonRes({
      success: true,
      order: {
        id: tradeRec.orderId,
        reference: tradeRec.reference,
        order_side: 'sell',
        pair_symbol: `${sym}/BNB`,
        token_sold: sym,
        token_purchased: 'BNB',
        token_symbol: sym,
        token_amount: tokenAmount,
        bnb_amount: commission.grossBnb,
        fee_bnb: commission.commissionBnb,
        commission_bnb: commission.commissionBnb,
        net_bnb: commission.netBnb,
        developer_wallet: commission.developerWallet,
        fee_basis: commission.feeBasis,
        execution_mode: 'platform_balance',
        status: 'successful',
        status_label: 'Successful',
      },
      balance: nextBalance,
    });
  } catch (err: any) {
    console.error('[handleSellToken Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Token sale failed.' }, 500);
  }
}

export async function handleToggleWatchlist(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');
    const body: any = await request.json().catch(() => ({}));
    const tokenId = String(body.tokenId || '').trim();
    if (!tokenId) return jsonRes({ success: false, error: 'tokenId is required.' }, 400);

    const existing = await db
      .prepare('SELECT id FROM watchlists WHERE user_id = ? AND token_id = ?')
      .bind(auth.user.uid, tokenId)
      .first()
      .catch(() => null);

    let watched = false;
    if (existing) {
      await db.prepare('DELETE FROM watchlists WHERE id = ?').bind(existing.id).run();
      watched = false;
    } else {
      await db
        .prepare('INSERT INTO watchlists (id, user_id, token_id, created_at) VALUES (?, ?, ?, ?)')
        .bind('wlt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12), auth.user.uid, tokenId, new Date().toISOString())
        .run();
      watched = true;
    }

    return jsonRes({ success: true, tokenId, watched });
  } catch (err: any) {
    console.error('[handleToggleWatchlist Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Failed to update watchlist.' }, 500);
  }
}

export async function handleDiscoverToken(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const contractAddress = String(body.contractAddress || body.address || '').trim();
    const chainId = Number(body.chainId || 56);

    if (chainId !== 56) {
      return jsonRes(
        { success: false, error: 'Only BNB Smart Chain Mainnet (Chain ID 56) BEP-20 contracts are supported.' },
        400
      );
    }
    if (!isValidEvmAddress(contractAddress)) {
      return jsonRes(
        { success: false, error: 'Enter a valid BNB Smart Chain contract address (0x followed by 40 hex characters).' },
        400
      );
    }

    const normContract = normalizeAddress(contractAddress);
    const [config, prices] = await Promise.all([
      getPlatformConfig(db, resolved),
      fetchLiveMarketPrices(resolved.BNB_RPC_URL),
    ]);
    const bnbUsd = prices.source !== 'unavailable' ? prices.bnbUsd || 0 : 0;

    const discovered = await discoverBep20ContractFull(config.rpcUrl, normContract, bnbUsd);

    if (!discovered.valid) {
      return jsonRes(
        {
          success: false,
          discovered,
          error: discovered.error || 'Address is not a valid BEP-20 smart contract on BNB Smart Chain.',
        },
        400
      );
    }

    const existingToken: any = await db
      .prepare('SELECT * FROM tokens WHERE LOWER(contract_address) = ? LIMIT 1')
      .bind(normContract)
      .first()
      .catch(() => null);

    const nowIso = new Date().toISOString();
    const tokenId = existingToken?.id || `tok_bsc_${normContract.slice(2, 14)}`;
    const isVerified = existingToken ? Number(existingToken.is_verified || 0) : 0;
    const category = existingToken?.category || 'Community BEP-20';
    const logoUrl = discovered.logoUrl || existingToken?.logo_url || null;
    const priceUsd = discovered.derivedPriceUsd > 0 ? discovered.derivedPriceUsd : Number(existingToken?.price_usd || 0);
    const priceBnb = discovered.derivedPriceBnb > 0 ? discovered.derivedPriceBnb : Number(existingToken?.price_bnb || 0);

    const stmts: any[] = [
      db
        .prepare(
          `INSERT INTO token_metadata
           (id, contract_address, token_id, name, symbol, decimals, total_supply, has_bytecode, is_verified_source, pair_address, quote_token_symbol, liquidity_bnb, liquidity_usd, derived_price_bnb, derived_price_usd, has_liquidity, routing_path, risk_flags, metadata_source, last_checked_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(contract_address) DO UPDATE SET
             token_id = excluded.token_id,
             name = excluded.name,
             symbol = excluded.symbol,
             decimals = excluded.decimals,
             total_supply = excluded.total_supply,
             has_bytecode = excluded.has_bytecode,
             has_liquidity = excluded.has_liquidity,
             pair_address = excluded.pair_address,
             quote_token_symbol = excluded.quote_token_symbol,
             liquidity_bnb = excluded.liquidity_bnb,
             liquidity_usd = excluded.liquidity_usd,
             derived_price_bnb = excluded.derived_price_bnb,
             derived_price_usd = excluded.derived_price_usd,
             routing_path = excluded.routing_path,
             metadata_source = excluded.metadata_source,
             risk_flags = excluded.risk_flags,
             last_checked_at = excluded.last_checked_at,
             updated_at = excluded.updated_at`
        )
        .bind(
          'tmd_' + normContract.slice(2, 16),
          normContract,
          tokenId,
          discovered.name,
          discovered.symbol,
          discovered.decimals,
          discovered.totalSupplyFormatted,
          isVerified,
          discovered.pairAddress,
          discovered.quoteTokenSymbol,
          discovered.liquidityBnb,
          discovered.liquidityUsd,
          priceBnb,
          priceUsd,
          discovered.hasLiquidity ? 1 : 0,
          JSON.stringify(discovered.routingPath || []),
          JSON.stringify(discovered.riskFlags || []),
          discovered.metadataSource,
          nowIso,
          nowIso,
          nowIso
        ),
    ];

    if (existingToken) {
      stmts.push(
        db
          .prepare(
            `UPDATE tokens
             SET name = ?, symbol = ?, decimals = ?, logo_url = COALESCE(?, logo_url),
                 price_usd = CASE WHEN ? > 0 THEN ? ELSE price_usd END,
                 price_bnb = CASE WHEN ? > 0 THEN ? ELSE price_bnb END
             WHERE id = ?`
          )
          .bind(
            discovered.name,
            discovered.symbol,
            discovered.decimals,
            logoUrl,
            priceUsd,
            priceUsd,
            priceBnb,
            priceBnb,
            tokenId
          )
      );
    } else {
      const desc = discovered.hasLiquidity
        ? `Auto-discovered BSC BEP-20 token (${discovered.quoteTokenSymbol} pool detected).`
        : 'Auto-discovered BSC BEP-20 contract (no active PancakeSwap V2 pool liquidity detected yet).';
      stmts.push(
        db
          .prepare(
            `INSERT INTO tokens (id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, 1, 1, 'auto_discovered', ?)`
          )
          .bind(
            tokenId,
            normContract,
            discovered.name,
            discovered.symbol,
            discovered.decimals,
            logoUrl,
            desc,
            category,
            priceUsd,
            priceBnb,
            discovered.liquidityUsd,
            nowIso
          ),
        db
          .prepare(
            `INSERT OR IGNORE INTO marketplace_tokens (id, contract_address, name, symbol, decimals, logo_url, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, 1, 1, 'auto_discovered', ?)`
          )
          .bind(
            'mtk_' + normContract.slice(2, 14),
            normContract,
            discovered.name,
            discovered.symbol,
            discovered.decimals,
            logoUrl,
            category,
            priceUsd,
            priceBnb,
            discovered.liquidityUsd,
            nowIso
          ),
        db
          .prepare(
            `INSERT OR IGNORE INTO crypto_tokens (id, contract_address, name, symbol, decimals, logo_url, category, price_usd, price_bnb, is_verified, tradable, sellable, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 1, ?)`
          )
          .bind(
            'ctk_' + normContract.slice(2, 14),
            normContract,
            discovered.name,
            discovered.symbol,
            discovered.decimals,
            logoUrl,
            category,
            priceUsd,
            priceBnb,
            nowIso
          )
      );
    }

    if (discovered.hasLiquidity && discovered.pairAddress) {
      const quoteContract =
        discovered.quoteTokenSymbol === 'USDT' ? USDT_BSC_ADDRESS.toLowerCase() : WBNB_ADDRESS.toLowerCase();
      const quoteLabel = discovered.quoteTokenSymbol === 'WBNB' ? 'BNB' : discovered.quoteTokenSymbol;
      stmts.push(
        db
          .prepare(
            `INSERT INTO trading_pairs (id, pair_symbol, base_symbol, quote_symbol, base_token_id, base_contract, quote_contract, dex_name, pair_address, liquidity_bnb, liquidity_usd, last_price_bnb, last_price_usd, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'PancakeSwap V2', ?, ?, ?, ?, ?, 1, ?, ?)
             ON CONFLICT(pair_symbol) DO UPDATE SET
               pair_address = excluded.pair_address,
               liquidity_bnb = excluded.liquidity_bnb,
               liquidity_usd = excluded.liquidity_usd,
               last_price_bnb = excluded.last_price_bnb,
               last_price_usd = excluded.last_price_usd,
               updated_at = excluded.updated_at`
          )
          .bind(
            `pair_${discovered.symbol.toLowerCase()}_${quoteLabel.toLowerCase()}`,
            `${discovered.symbol}/${quoteLabel}`,
            discovered.symbol,
            quoteLabel,
            tokenId,
            normContract,
            quoteContract,
            discovered.pairAddress,
            discovered.liquidityBnb,
            discovered.liquidityUsd,
            priceBnb,
            priceUsd,
            nowIso,
            nowIso
          )
      );
    }

    await db.batch(stmts);
    const savedRow: any = await db.prepare('SELECT * FROM tokens WHERE id = ?').bind(tokenId).first();

    return jsonRes({
      success: true,
      alreadyListed: Boolean(existingToken),
      discovered,
      token: savedRow
        ? {
            ...savedRow,
            is_verified: Number(savedRow.is_verified || isVerified) === 1,
            tradable: Number(savedRow.tradable) === 1,
            sellable: Number(savedRow.sellable) === 1,
            price_available: priceUsd > 0 || priceBnb > 0,
            contract_verified: true,
            total_supply_formatted: discovered.totalSupplyFormatted,
          }
        : null,
    });
  } catch (err: any) {
    console.error('[handleDiscoverToken Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Could not discover BEP-20 contract.' }, 500);
  }
}

export async function handleWalletTokenBalances(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    await ensureDatabaseSchema(db);
    const url = new URL(request.url);
    const body: any = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    let walletAddress = String(body.walletAddress || url.searchParams.get('walletAddress') || '').trim();
    const authUser = await optionalAuth(request, env);

    if (!walletAddress && authUser) {
      const userRow: any = await db.prepare('SELECT wallet_address FROM users WHERE id = ?').bind(authUser.uid).first().catch(() => null);
      walletAddress = String(userRow?.wallet_address || '').trim();
    }

    if (!isValidEvmAddress(walletAddress)) {
      return jsonRes({ success: false, error: 'Valid BSC wallet address (0x + 40 hex) is required.' }, 400);
    }

    const normAddr = normalizeAddress(walletAddress);
    const [config, prices, tokenRows] = await Promise.all([
      getPlatformConfig(db, resolved),
      fetchLiveMarketPrices(),
      db.prepare('SELECT * FROM tokens ORDER BY is_verified DESC, market_cap_usd DESC LIMIT 40').all().catch(() => ({ results: [] })),
    ]);

    const bnbUsd = prices.source !== 'unavailable' ? prices.bnbUsd || 0 : 0;
    const enrichedTokens = (tokenRows?.results || []).map((t: any) => {
      const sym = String(t.symbol || '').toUpperCase();
      const live = prices.bySymbol[sym];
      const priceUsd = live?.usd && live.usd > 0 ? live.usd : Number(t.price_usd || 0);
      const priceBnb = sym === 'WBNB' || sym === 'BNB' ? 1 : priceUsd > 0 && bnbUsd > 0 ? priceUsd / bnbUsd : Number(t.price_bnb || 0);
      return {
        id: String(t.id),
        contract_address: String(t.contract_address),
        symbol: sym,
        decimals: Number(t.decimals ?? 18),
        price_bnb: priceBnb,
        price_usd: priceUsd,
      };
    });

    const balances = await fetchWalletBalancesBatch(config.rpcUrl, normAddr, enrichedTokens);
    const nativeItem = balances.find((b) => b.contractAddress === NATIVE_BNB_CONTRACT);
    const nowIso = new Date().toISOString();
    const uid = authUser?.uid || `wlt_${normAddr.slice(2, 22)}`;

    await ensureUserRecord(db, uid, authUser?.email || `${normAddr}@bsc.wallet`, authUser?.name || '', normAddr).catch(() => {});

    const nonZeroOrNative = balances.filter((b) => b.contractAddress === NATIVE_BNB_CONTRACT || b.balance > 0).slice(0, 15);
    if (nonZeroOrNative.length > 0) {
      await db
        .batch(
          nonZeroOrNative.map((b) =>
            db
              .prepare(
                `INSERT INTO wallet_balances (id, user_id, wallet_address, chain_id, token_id, contract_address, symbol, decimals, balance, usd_value, bnb_value, source, updated_at)
                 VALUES (?, ?, ?, 56, ?, ?, ?, ?, ?, ?, ?, 'bsc_rpc', ?)
                 ON CONFLICT(wallet_address, contract_address) DO UPDATE SET
                   user_id = COALESCE(excluded.user_id, wallet_balances.user_id),
                   balance = excluded.balance,
                   usd_value = excluded.usd_value,
                   bnb_value = excluded.bnb_value,
                   updated_at = excluded.updated_at`
              )
              .bind(
                `wb_${normAddr.slice(2, 10)}_${b.symbol.toLowerCase()}`,
                uid,
                normAddr,
                b.tokenId,
                b.contractAddress.toLowerCase(),
                b.symbol,
                b.decimals,
                b.balance,
                b.usdValue,
                b.bnbValue,
                nowIso
              )
          )
        )
        .catch(() => {});
    }

    return jsonRes({
      success: true,
      walletAddress: normAddr,
      chainId: config.chainId,
      nativeBnb: nativeItem?.balance ?? 0,
      bnbUsd,
      balances,
    });
  } catch (err: any) {
    console.error('[handleWalletTokenBalances Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Failed to read wallet token balances.' }, 500);
  }
}

export async function handleSwapTokens(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const body: any = await request.json().catch(() => ({}));
    const fromTokenKey = String(body.fromToken || body.fromContract || '').trim();
    const toTokenKey = String(body.toToken || body.toContract || '').trim();
    const amountIn = Number(body.amountIn || 0);
    const txHash = body.txHash ? String(body.txHash).trim() : '';
    const slippagePct = Math.min(15, Math.max(0.1, Number(body.slippagePct ?? 2) || 2));
    const executionMode: 'pancakeswap_v2' | 'platform_balance' =
      body.executionMode === 'platform_balance' && !txHash ? 'platform_balance' : 'pancakeswap_v2';

    const actor = await resolveTradeActor(request, env, body, executionMode === 'pancakeswap_v2');
    if (!actor.ok) {
      const authErr = actor as { error?: string; status?: number };
      return jsonRes({ success: false, error: authErr.error || 'Authentication required.' }, authErr.status || 401);
    }

    const rl = checkRateLimit(`tok_swap:${actor.uid}:${getClientIp(request)}`, 20, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    if (!fromTokenKey || !toTokenKey) {
      return jsonRes({ success: false, error: 'fromToken and toToken are required.' }, 400);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, actor.uid, actor.email, actor.name || '', actor.walletAddress || undefined);

    const [fromAsset, toAsset, config, prices] = await Promise.all([
      resolveMarketplaceAsset(db, fromTokenKey),
      resolveMarketplaceAsset(db, toTokenKey),
      getPlatformConfig(db, resolved),
      fetchLiveMarketPrices(),
    ]);

    if (!fromAsset || !toAsset) {
      return jsonRes({ success: false, error: 'One or both swap assets were not found.' }, 404);
    }
    if (
      normalizeAddress(fromAsset.contract_address) === normalizeAddress(toAsset.contract_address) &&
      fromAsset.isNativeBnb === toAsset.isNativeBnb
    ) {
      return jsonRes({ success: false, error: 'Payment token and receiving token must be different.' }, 400);
    }
    if (Number(fromAsset.tradable) !== 1 || Number(toAsset.tradable) !== 1) {
      return jsonRes({ success: false, error: 'One of the selected tokens is currently paused from trading.' }, 403);
    }

    // Route direct BNB <-> Token trades cleanly while also supporting arbitrary TokenA <-> TokenB
    const marketDataUnavailable = prices.source === 'unavailable' || Boolean(prices.marketDataUnavailable);
    const bnbUsd = marketDataUnavailable ? 0 : prices.bnbUsd || 0;
    const priceBnbOf = (asset: any) => {
      if (asset.isNativeBnb || String(asset.symbol).toUpperCase() === 'WBNB') return 1;
      const sym = String(asset.symbol || '').toUpperCase();
      const live = prices.bySymbol[sym];
      const pUsd = !marketDataUnavailable && live?.usd && live.usd > 0 ? live.usd : Number(asset.price_usd || 0);
      if (!marketDataUnavailable && pUsd > 0 && bnbUsd > 0) return pUsd / bnbUsd;
      return Number(asset.price_bnb || 0);
    };

    const nowIso = new Date().toISOString();
    const pairSymbol = `${fromAsset.symbol}/${toAsset.symbol}`;
    const anchorToken = toAsset.isNativeBnb ? fromAsset : toAsset;
    const side: 'buy' | 'sell' | 'swap' = fromAsset.isNativeBnb
      ? 'buy'
      : toAsset.isNativeBnb
      ? 'sell'
      : 'swap';

    if (executionMode === 'pancakeswap_v2') {
      if (!isValidTxHash(txHash)) {
        return jsonRes(
          { success: false, error: 'Valid BSC transaction hash (0x + 64 hex) is required for on-chain swap verification.' },
          400
        );
      }
      const verifiedTxHash = txHash.toLowerCase();

      const existingOrder: any = await db
        .prepare('SELECT id, status FROM marketplace_orders WHERE LOWER(tx_hash) = ? LIMIT 1')
        .bind(verifiedTxHash)
        .first()
        .catch(() => null);
      if (existingOrder && normalizeTradeStatus(existingOrder.status) === 'successful') {
        return jsonRes({ success: false, error: 'This transaction hash has already been settled.' }, 409);
      }

      const allowedTargets = [PANCAKESWAP_V2_ROUTER];
      if (
        normalizeAddress(fromAsset.contract_address) === normalizeAddress(WBNB_ADDRESS) ||
        normalizeAddress(toAsset.contract_address) === normalizeAddress(WBNB_ADDRESS)
      ) {
        allowedTargets.push(WBNB_ADDRESS);
      }
      if (isValidEvmAddress(config.receivingWallet)) allowedTargets.push(config.receivingWallet);

      const ver = await verifyBnbTransaction({
        rpcUrl: config.rpcUrl,
        txHash: verifiedTxHash,
        expectedChainId: config.chainId,
        allowedRecipients: allowedTargets,
        requiredConfirmations: config.requiredConfirmations,
      });

      if (!ver.valid) {
        const classified = classifyOnChainFailure(ver);
        if (classified.kind === 'pending') {
          const pendingRec = await upsertTradeRecords(db, {
            txHash: verifiedTxHash,
            userId: actor.uid,
            email: actor.email,
            side,
            token: anchorToken,
            tokenSoldOverride: fromAsset.symbol,
            tokenPurchasedOverride: toAsset.symbol,
            pairSymbolOverride: pairSymbol,
            tokenAmount: Math.max(0, Number(body.expectedOut || amountIn)),
            bnbAmount: roundBnb(ver.valueBnb || Number(body.bnbAmount || 0)),
            feeBnb: 0,
            netBnb: roundBnb(ver.valueBnb || Number(body.bnbAmount || 0)),
            priceBnb: priceBnbOf(anchorToken),
            slippagePct,
            priceImpactPct: Number(body.priceImpactPct || 0),
            gasFeeBnb: ver.gasFeeBnb || 0,
            executionMode: 'pancakeswap_v2',
            developerWallet: config.receivingWallet || null,
            feeBasis: 'Awaiting BSC block confirmation',
            swapRoute: Array.isArray(body.routePath) ? body.routePath.join(' -> ') : `${fromAsset.symbol} -> ${toAsset.symbol}`,
            dexProvider: String(body.dexProvider || 'PancakeSwap V2'),
            lifecycleStatus: 'pending',
            failureReason: null,
            nowIso,
          });
          return jsonRes(
            {
              success: false,
              pending: true,
              status: 'pending',
              error: classified.reason,
              order: {
                id: pendingRec.orderId,
                reference: pendingRec.reference,
                tx_hash: verifiedTxHash,
                status: 'pending',
              },
            },
            202
          );
        }

        if (classified.kind === 'failed') {
          await upsertTradeRecords(db, {
            txHash: verifiedTxHash,
            userId: actor.uid,
            email: actor.email,
            side,
            token: anchorToken,
            tokenSoldOverride: fromAsset.symbol,
            tokenPurchasedOverride: toAsset.symbol,
            pairSymbolOverride: pairSymbol,
            tokenAmount: 0,
            bnbAmount: 0,
            feeBnb: 0,
            netBnb: 0,
            priceBnb: priceBnbOf(anchorToken),
            slippagePct,
            priceImpactPct: 0,
            gasFeeBnb: ver.gasFeeBnb || 0,
            executionMode: 'pancakeswap_v2',
            lifecycleStatus: 'failed',
            failureReason: classified.reason,
            nowIso,
          });
          return jsonRes({ success: false, status: 'failed', failureReason: classified.reason, error: classified.reason }, 400);
        }

        return jsonRes({ success: false, error: classified.reason }, 503);
      }

      if (actor.isWalletOnly && actor.walletAddress && normalizeAddress(ver.from) !== actor.walletAddress) {
        return jsonRes(
          { success: false, error: 'Connected wallet address does not match the on-chain transaction sender.' },
          403
        );
      }

      const fromDec = Number(fromAsset.decimals || 18);
      const toDec = Number(toAsset.decimals || 18);
      const isWbnbUnwrap =
        normalizeAddress(fromAsset.contract_address) === normalizeAddress(WBNB_ADDRESS) &&
        toAsset.isNativeBnb;
      const isWbnbWrap =
        fromAsset.isNativeBnb &&
        normalizeAddress(toAsset.contract_address) === normalizeAddress(WBNB_ADDRESS);

      const wbnbWithdrawnOnChain = weiToBnb(checkWbnbWithdrawalInLogs(ver.logs));
      const wbnbDepositedOnChain = weiToBnb(checkWbnbDepositInLogs(ver.logs));

      const soldOnChain = fromAsset.isNativeBnb
        ? ver.valueBnb
        : isWbnbUnwrap && wbnbWithdrawnOnChain > 0
        ? wbnbWithdrawnOnChain
        : Number(checkErc20TransferFromInLogs(ver.logs, fromAsset.contract_address, ver.from)) / Math.pow(10, fromDec);

      const receivedOnChain = toAsset.isNativeBnb
        ? wbnbWithdrawnOnChain
        : isWbnbWrap && wbnbDepositedOnChain > 0
        ? wbnbDepositedOnChain
        : Number(checkErc20TransferInLogs(ver.logs, toAsset.contract_address, ver.from)) / Math.pow(10, toDec);

      if (toAsset.isNativeBnb && receivedOnChain <= 0) {
        const reason = `Transaction did not deliver native BNB to wallet ${ver.from}.`;
        await upsertTradeRecords(db, {
          txHash: verifiedTxHash,
          userId: actor.uid,
          email: actor.email,
          side,
          token: anchorToken,
          tokenSoldOverride: fromAsset.symbol,
          tokenPurchasedOverride: toAsset.symbol,
          pairSymbolOverride: pairSymbol,
          tokenAmount: 0,
          bnbAmount: 0,
          feeBnb: 0,
          netBnb: 0,
          priceBnb: priceBnbOf(anchorToken),
          slippagePct,
          priceImpactPct: 0,
          gasFeeBnb: ver.gasFeeBnb,
          executionMode: 'pancakeswap_v2',
          lifecycleStatus: 'failed',
          failureReason: reason,
          nowIso,
        });
        return jsonRes({ success: false, status: 'failed', failureReason: reason, error: reason }, 400);
      }

      if (!toAsset.isNativeBnb && receivedOnChain <= 0) {
        const reason = `Transaction did not transfer ${toAsset.symbol} (${toAsset.contract_address}) to wallet ${ver.from}.`;
        await upsertTradeRecords(db, {
          txHash: verifiedTxHash,
          userId: actor.uid,
          email: actor.email,
          side,
          token: anchorToken,
          tokenSoldOverride: fromAsset.symbol,
          tokenPurchasedOverride: toAsset.symbol,
          pairSymbolOverride: pairSymbol,
          tokenAmount: 0,
          bnbAmount: roundBnb(ver.valueBnb || 0),
          feeBnb: 0,
          netBnb: 0,
          priceBnb: priceBnbOf(anchorToken),
          slippagePct,
          priceImpactPct: 0,
          gasFeeBnb: ver.gasFeeBnb,
          executionMode: 'pancakeswap_v2',
          lifecycleStatus: 'failed',
          failureReason: reason,
          nowIso,
        });
        return jsonRes({ success: false, status: 'failed', failureReason: reason, error: reason }, 400);
      }

      if (!fromAsset.isNativeBnb && soldOnChain <= 0) {
        const reason = `Transaction logs do not verify ${fromAsset.symbol} transfer from sender ${ver.from}.`;
        await upsertTradeRecords(db, {
          txHash: verifiedTxHash,
          userId: actor.uid,
          email: actor.email,
          side,
          token: anchorToken,
          tokenSoldOverride: fromAsset.symbol,
          tokenPurchasedOverride: toAsset.symbol,
          pairSymbolOverride: pairSymbol,
          tokenAmount: 0,
          bnbAmount: 0,
          feeBnb: 0,
          netBnb: 0,
          priceBnb: priceBnbOf(anchorToken),
          slippagePct,
          priceImpactPct: 0,
          gasFeeBnb: ver.gasFeeBnb,
          executionMode: 'pancakeswap_v2',
          lifecycleStatus: 'failed',
          failureReason: reason,
          nowIso,
        });
        return jsonRes({ success: false, status: 'failed', failureReason: reason, error: reason }, 400);
      }

      const finalSold = Math.round((soldOnChain > 0 ? soldOnChain : amountIn) * 1e6) / 1e6;
      const finalReceived = Math.round((receivedOnChain > 0 ? receivedOnChain : Number(body.expectedOut || 0)) * 1e6) / 1e6;
      const fromPriceBnb = priceBnbOf(fromAsset);
      const toPriceBnb = priceBnbOf(toAsset);
      const bnbEquivalent = fromAsset.isNativeBnb
        ? roundBnb(finalSold)
        : toAsset.isNativeBnb
        ? roundBnb(finalReceived)
        : fromPriceBnb > 0
        ? roundBnb(finalSold * fromPriceBnb)
        : toPriceBnb > 0
        ? roundBnb(finalReceived * toPriceBnb)
        : 0;

      const commission = calculateMarketplaceCommission({
        grossBnb: bnbEquivalent,
        executionMode: 'pancakeswap_v2',
        paidToTreasury: false,
        platformFeePercent: config.platformFeePercent,
        developerWallet: config.receivingWallet,
        bnbUsd,
      });

      const tradeRec = await upsertTradeRecords(db, {
        txHash: verifiedTxHash,
        userId: actor.uid,
        email: actor.email,
        side,
        token: anchorToken,
        tokenSoldOverride: fromAsset.symbol,
        tokenPurchasedOverride: toAsset.symbol,
        pairSymbolOverride: pairSymbol,
        tokenAmount: toAsset.isNativeBnb ? finalSold : finalReceived,
        bnbAmount: bnbEquivalent,
        feeBnb: 0,
        netBnb: bnbEquivalent,
        priceBnb: priceBnbOf(anchorToken),
        slippagePct,
        priceImpactPct: Number(body.priceImpactPct || 0),
        gasFeeBnb: ver.gasFeeBnb,
        executionMode: 'pancakeswap_v2',
        developerWallet: commission.developerWallet,
        feeBasis: commission.feeBasis,
        swapRoute: Array.isArray(body.routePath) ? body.routePath.join(' -> ') : `${fromAsset.symbol} -> ${toAsset.symbol}`,
        dexProvider: String(body.dexProvider || 'PancakeSwap V2'),
        lifecycleStatus: 'successful',
        failureReason: null,
        nowIso,
      });

      if (tradeRec.conflictCompleted) {
        return jsonRes({ success: false, error: 'This transaction hash has already been settled.' }, 409);
      }

      await db
        .prepare(
          `INSERT INTO wallet_transactions (id, user_id, reference, tx_hash, amount, gross_amount, fee_amount, platform_fee, net_amount, type, transaction_type, description, status, created_at, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, 'token_buy', 'token_swap', ?, 'Completed', ?, ?)`
        )
        .bind(
          'wtx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
          actor.uid,
          tradeRec.reference,
          verifiedTxHash,
          bnbEquivalent,
          bnbEquivalent,
          bnbEquivalent,
          `Swapped ${finalSold} ${fromAsset.symbol} -> ${finalReceived} ${toAsset.symbol} on PancakeSwap V2`,
          nowIso,
          nowIso
        )
        .run();

      await createPaymentReceipt(db, {
        userId: actor.uid,
        userEmail: actor.email,
        transactionType: 'token_swap',
        reference: tradeRec.reference,
        txHash: verifiedTxHash,
        paymentMethod: 'pancakeswap_v2',
        grossAmount: bnbEquivalent,
        commissionAmount: 0,
        netAmount: bnbEquivalent,
        description: `Swapped ${finalSold} ${fromAsset.symbol} -> ${finalReceived} ${toAsset.symbol}`,
      });

      return jsonRes({
        success: true,
        order: {
          id: tradeRec.orderId,
          reference: tradeRec.reference,
          tx_hash: verifiedTxHash,
          order_side: side,
          pair_symbol: pairSymbol,
          token_sold: fromAsset.symbol,
          token_purchased: toAsset.symbol,
          token_symbol: anchorToken.symbol,
          sold_amount: finalSold,
          received_amount: finalReceived,
          token_amount: toAsset.isNativeBnb ? finalSold : finalReceived,
          bnb_amount: bnbEquivalent,
          fee_bnb: 0,
          commission_bnb: 0,
          net_bnb: bnbEquivalent,
          developer_wallet: commission.developerWallet,
          fee_basis: commission.feeBasis,
          execution_mode: 'pancakeswap_v2',
          status: 'successful',
          status_label: 'Successful',
        },
      });
    }

    // Platform Balance Swap
    if (fromAsset.isNativeBnb) {
      return handleBuyToken(
        new Request(request.url, {
          method: 'POST',
          headers: request.headers,
          body: JSON.stringify({
            tokenId: toAsset.id,
            bnbAmount: amountIn,
            slippagePct,
            executionMode: 'platform_balance',
          }),
        }),
        env
      );
    }
    if (toAsset.isNativeBnb) {
      return handleSellToken(
        new Request(request.url, {
          method: 'POST',
          headers: request.headers,
          body: JSON.stringify({
            tokenId: fromAsset.id,
            tokenAmount: amountIn,
            slippagePct,
            executionMode: 'platform_balance',
          }),
        }),
        env
      );
    }

    if (!Number.isFinite(amountIn) || amountIn <= 0) {
      return jsonRes({ success: false, error: 'Valid swap amountIn > 0 is required.' }, 400);
    }
    const fromPriceBnb = priceBnbOf(fromAsset);
    const toPriceBnb = priceBnbOf(toAsset);
    if (marketDataUnavailable || fromPriceBnb <= 0 || toPriceBnb <= 0) {
      return jsonRes(
        { success: false, error: 'Live pricing unavailable for one or both tokens in platform ledger swap.' },
        503
      );
    }

    const fromContract = String(fromAsset.contract_address).toLowerCase();
    const toContract = String(toAsset.contract_address).toLowerCase();
    const fromHolding: any = await db
      .prepare('SELECT * FROM token_holdings WHERE user_id = ? AND contract_address = ?')
      .bind(actor.uid, fromContract)
      .first();
    if (!fromHolding || Number(fromHolding.balance || 0) < amountIn) {
      return jsonRes(
        { success: false, error: `Insufficient ${fromAsset.symbol} holding balance (available: ${Number(fromHolding?.balance || 0)}).` },
        400
      );
    }

    const grossBnb = roundBnb(amountIn * fromPriceBnb);
    const commission = calculateMarketplaceCommission({
      grossBnb,
      executionMode: 'platform_balance',
      platformFeePercent: config.platformFeePercent,
      developerWallet: config.receivingWallet,
      bnbUsd,
    });
    const outQty = Math.round((commission.netBnb / toPriceBnb) * 1e6) / 1e6;
    if (outQty <= 0) {
      return jsonRes({ success: false, error: 'Swap output too small to settle.' }, 400);
    }

    const deductRes = await db
      .prepare(
        `UPDATE token_holdings
         SET balance = ROUND(COALESCE(balance, 0) - ?, 8), updated_at = ?
         WHERE user_id = ? AND contract_address = ? AND COALESCE(balance, 0) >= ?`
      )
      .bind(amountIn, nowIso, actor.uid, fromContract, amountIn)
      .run();
    if (Number(deductRes?.meta?.changes ?? 0) !== 1) {
      return jsonRes({ success: false, error: `Insufficient ${fromAsset.symbol} holding balance.` }, 400);
    }

    await db
      .prepare(
        `INSERT INTO token_holdings (id, user_id, token_id, contract_address, symbol, balance, avg_buy_price_bnb, total_cost_bnb, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, contract_address) DO UPDATE SET
           balance = ROUND(COALESCE(token_holdings.balance, 0) + excluded.balance, 8),
           total_cost_bnb = ROUND(COALESCE(token_holdings.total_cost_bnb, 0) + excluded.total_cost_bnb, 8),
           updated_at = excluded.updated_at`
      )
      .bind(
        'hld_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
        actor.uid,
        toAsset.id,
        toContract,
        toAsset.symbol,
        outQty,
        toPriceBnb,
        commission.netBnb,
        nowIso
      )
      .run();

    const tradeRec = await upsertTradeRecords(db, {
      txHash: null,
      userId: actor.uid,
      email: actor.email,
      side: 'swap',
      token: toAsset,
      tokenSoldOverride: fromAsset.symbol,
      tokenPurchasedOverride: toAsset.symbol,
      pairSymbolOverride: pairSymbol,
      tokenAmount: outQty,
      bnbAmount: commission.grossBnb,
      feeBnb: commission.commissionBnb,
      netBnb: commission.netBnb,
      priceBnb: toPriceBnb,
      slippagePct,
      priceImpactPct: 0,
      gasFeeBnb: 0,
      executionMode: 'platform_balance',
      developerWallet: commission.developerWallet,
      feeBasis: commission.feeBasis,
      swapRoute: `${fromAsset.symbol} -> ${toAsset.symbol}`,
      dexProvider: 'Platform Ledger',
      lifecycleStatus: 'successful',
      failureReason: null,
      nowIso,
    });

    if (commission.commissionBnb > 0) {
      await recordDeveloperCommission(db, {
        sourceType: 'marketplace_swap',
        sourceId: tradeRec.orderId,
        orderId: tradeRec.orderId,
        sourceReference: tradeRec.reference,
        payerUserId: actor.uid,
        payerEmail: actor.email,
        developerWallet: commission.developerWallet,
        feeBasis: commission.feeBasis,
        grossBnb: commission.grossBnb,
        commissionPercent: commission.commissionPercent,
        commissionBnb: commission.commissionBnb,
        netBnb: commission.netBnb,
        grossUsd: commission.grossUsd,
        commissionUsd: commission.commissionUsd,
        txHash: null,
        description: `30% Developer Commission on ${pairSymbol} ledger swap`,
        env: resolved,
      });
    }

    await createPaymentReceipt(db, {
      userId: actor.uid,
      userEmail: actor.email,
      transactionType: 'token_swap',
      reference: tradeRec.reference,
      txHash: null,
      paymentMethod: 'platform_balance',
      grossAmount: commission.grossBnb,
      commissionAmount: commission.commissionBnb,
      netAmount: commission.netBnb,
      description: `Swapped ${amountIn} ${fromAsset.symbol} -> ${outQty} ${toAsset.symbol}`,
    });

    return jsonRes({
      success: true,
      order: {
        id: tradeRec.orderId,
        reference: tradeRec.reference,
        order_side: 'swap',
        pair_symbol: pairSymbol,
        token_sold: fromAsset.symbol,
        token_purchased: toAsset.symbol,
        sold_amount: amountIn,
        received_amount: outQty,
        token_amount: outQty,
        bnb_amount: commission.grossBnb,
        fee_bnb: commission.commissionBnb,
        commission_bnb: commission.commissionBnb,
        net_bnb: commission.netBnb,
        developer_wallet: commission.developerWallet,
        fee_basis: commission.feeBasis,
        execution_mode: 'platform_balance',
        status: 'successful',
        status_label: 'Successful',
      },
    });
  } catch (err: any) {
    console.error('[handleSwapTokens Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Token swap failed.' }, 500);
  }
}
