import { verifyFirebaseToken } from './auth';
import { resolveServerEnv } from '../lib/database';
import { ensureMultichainSchema } from '../lib/multichainSchema';
import {
  ALL_SUPPORTED_NETWORKS,
  MULTICHAIN_NETWORKS,
  TESTNET_NETWORKS,
  getExplorerTxUrl,
  getNetworkByChainId,
  isValidAddressForNetwork,
  isValidTxHashForNetwork,
} from '../lib/chains';
import { checkRateLimit, getClientIp } from './rateLimit';
import {
  checkNetworkRpcHealth,
  discoverTokenOnChain,
  fetchMultichainWalletBalances,
  fetchTokenChartOhlcv,
  fetchTokensForNetwork,
  getPublicProviderCapabilities,
  getUnifiedMultichainQuote,
  multichainRpcCall,
  verifyEvmWalletSignature,
  verifyLifiCrossChainStatus,
  verifyOnChainTransactionReceipt,
} from './multichainService';
import {
  getTreasuryConfigForNetwork,
  recordPendingFeeEarning,
  safeParseWei,
  verifyFeeTransferOnChain,
} from './treasuryService';

export const MULTICHAIN_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...MULTICHAIN_CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function getOptionalUser(request: Request, env: any) {
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  if (!authHeader) return null;
  const resolved = resolveServerEnv(env);
  const res = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
    allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
  });
  return res.success && res.user ? res.user : null;
}

export async function handleMultichainNetworks(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const url = new URL(request.url);
    const includeTestnets = url.searchParams.get('includeTestnets') === '1';
    const checkHealth = url.searchParams.get('health') === '1';
    const list = includeTestnets ? ALL_SUPPORTED_NETWORKS : MULTICHAIN_NETWORKS;

    // Merge admin network overrides from D1 when bound
    const overrides = new Map<string, any>();
    if (resolved.DB) {
      await ensureMultichainSchema(resolved.DB);
      const rows = await resolved.DB.prepare('SELECT chain_id, is_active, rpc_url_override FROM multichain_network_configs')
        .all()
        .catch(() => ({ results: [] }));
      for (const r of rows?.results || []) {
        overrides.set(String(r.chain_id), r);
      }
    }

    const networks = await Promise.all(
      list.map(async (n) => {
        const ov = overrides.get(String(n.chainId));
        const health = checkHealth ? await checkNetworkRpcHealth(n, resolved) : null;
        return {
          id: n.id,
          chainId: n.chainId,
          chainIdHex: n.chainIdHex,
          name: n.name,
          shortName: n.shortName,
          family: n.family,
          isTestnet: n.isTestnet,
          isActive: ov ? Number(ov.is_active) === 1 : true,
          nativeCurrency: n.nativeCurrency,
          explorerUrl: n.explorerUrl,
          explorerName: n.explorerName,
          tokenStandard: n.tokenStandard,
          zeroXSupported: n.zeroXSupported,
          lifiSupported: n.lifiSupported,
          jupiterSupported: n.jupiterSupported,
          pancakeV2Supported: n.pancakeV2Supported,
          colorHex: n.colorHex,
          badgeText: n.badgeText,
          status: health ? (health.ok ? 'operational' : 'degraded') : 'operational',
          latencyMs: health?.latencyMs ?? null,
          latestBlock: health?.blockNumber ?? null,
        };
      })
    );

    return jsonRes({
      success: true,
      networks,
      testnetsCount: TESTNET_NETWORKS.length,
      providers: getPublicProviderCapabilities(resolved),
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load networks.' }, 500);
  }
}

export async function handleMultichainTokens(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const rl = checkRateLimit(`mc_tokens:${getClientIp(request)}`, 60, 60_000);
    if (!rl.allowed) return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);

    const url = new URL(request.url);
    const chainIdParam = url.searchParams.get('chainId') || '56';
    const search = String(url.searchParams.get('search') || '').trim();
    const network = getNetworkByChainId(chainIdParam);
    if (!network) return jsonRes({ success: false, error: 'Unsupported network chainId.' }, 400);

    const { tokens, marketDataUnavailable } = await fetchTokensForNetwork(network, search, resolved);

    // Include any developer-registered tokens strictly matching this network
    let registeredTokens: any[] = [];
    if (resolved.DB && !search) {
      await ensureMultichainSchema(resolved.DB);
      const regRes = await resolved.DB.prepare(
        `SELECT contract_address, name, symbol, decimals, logo_url, price_usd, liquidity_usd, volume_24h_usd,
                buy_tx_count, sell_tx_count, total_supply
         FROM developer_token_registry
         WHERE chain_id = ? AND listing_status IN ('listed', 'verified')
         ORDER BY updated_at DESC LIMIT 30`
      )
        .bind(String(network.chainId))
        .all()
        .catch(() => ({ results: [] }));
      registeredTokens = (regRes?.results || []).map((r: any) => ({
        chainId: network.chainId,
        networkId: network.id,
        networkName: network.name,
        contractAddress: r.contract_address,
        name: r.name,
        symbol: r.symbol,
        decimals: Number(r.decimals || 18),
        totalSupply: r.total_supply || null,
        logoUrl: r.logo_url || null,
        priceUsd: r.price_usd ? Number(r.price_usd) : null,
        liquidityUsd: r.liquidity_usd ? Number(r.liquidity_usd) : null,
        volume24hUsd: r.volume_24h_usd ? Number(r.volume_24h_usd) : null,
        marketCapUsd: null,
        change24h: null,
        buyTxCount24h: r.buy_tx_count ?? null,
        sellTxCount24h: r.sell_tx_count ?? null,
        pairAddress: null,
        dexId: null,
        source: 'developer_registry',
        priceAvailable: Boolean(r.price_usd && Number(r.price_usd) > 0),
      }));
    }

    const seen = new Set(tokens.map((t) => t.contractAddress.toLowerCase()));
    const merged = [...tokens, ...registeredTokens.filter((r) => !seen.has(String(r.contractAddress).toLowerCase()))];

    // Cache fresh real price snapshots into token_prices asynchronously
    if (resolved.DB && merged.length > 0) {
      const nowIso = new Date().toISOString();
      for (const tok of merged.slice(0, 10)) {
        if (tok.priceUsd && tok.priceUsd > 0) {
          resolved.DB.prepare(
            `INSERT INTO token_prices
             (id, chain_id, contract_address, symbol, price_usd, price_native, liquidity_usd, volume_24h_usd, market_cap_usd, change_24h, source, fetched_at)
             VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              `tp_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
              String(network.chainId),
              tok.contractAddress,
              tok.symbol,
              tok.priceUsd,
              tok.liquidityUsd || 0,
              tok.volume24hUsd || 0,
              tok.marketCapUsd || 0,
              tok.change24h || 0,
              tok.source,
              nowIso
            )
            .run()
            .catch(() => {});
        }
      }
    }

    return jsonRes({
      success: true,
      network: {
        id: network.id,
        chainId: network.chainId,
        name: network.name,
        shortName: network.shortName,
        tokenStandard: network.tokenStandard,
        family: network.family,
      },
      tokens: merged,
      marketDataUnavailable,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load tokens.' }, 500);
  }
}

export async function handleMultichainDiscover(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const rl = checkRateLimit(`mc_disc:${getClientIp(request)}`, 30, 60_000);
    if (!rl.allowed) return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);

    const body: any = await request.json().catch(() => ({}));
    const network = getNetworkByChainId(body.chainId);
    const contractAddress = String(body.contractAddress || '').trim();
    if (!network) return jsonRes({ success: false, error: 'Unsupported network selected.' }, 400);
    if (!isValidAddressForNetwork(contractAddress, network)) {
      return jsonRes({ success: false, error: `Invalid ${network.tokenStandard} contract address for ${network.name}.` }, 400);
    }

    const res = await discoverTokenOnChain(network, contractAddress, resolved);
    if (!res.ok || !res.token) {
      return jsonRes({ success: false, error: res.error || 'Token contract not found on this network.' }, 404);
    }

    if (resolved.DB && res.token.priceUsd && res.token.priceUsd > 0) {
      await ensureMultichainSchema(resolved.DB);
      await resolved.DB.prepare(
        `INSERT INTO token_prices
         (id, chain_id, contract_address, symbol, price_usd, price_native, liquidity_usd, volume_24h_usd, market_cap_usd, change_24h, source, fetched_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          `tp_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
          String(network.chainId),
          res.token.contractAddress,
          res.token.symbol,
          res.token.priceUsd,
          res.token.liquidityUsd || 0,
          res.token.volume24hUsd || 0,
          res.token.marketCapUsd || 0,
          res.token.change24h || 0,
          res.token.source,
          new Date().toISOString()
        )
        .run()
        .catch(() => {});
    }

    return jsonRes({ success: true, token: res.token });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Token discovery failed.' }, 500);
  }
}

export async function handleMultichainBalances(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const rl = checkRateLimit(`mc_bal:${getClientIp(request)}`, 40, 60_000);
    if (!rl.allowed) return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);

    const url = new URL(request.url);
    const chainId = url.searchParams.get('chainId') || '56';
    const walletAddress = String(url.searchParams.get('walletAddress') || '').trim();
    const extraRaw = String(url.searchParams.get('contracts') || '').trim();

    const network = getNetworkByChainId(chainId);
    if (!network) return jsonRes({ success: false, error: 'Unsupported network.' }, 400);
    if (!isValidAddressForNetwork(walletAddress, network)) {
      return jsonRes({ success: false, error: `Invalid wallet address for ${network.name}.` }, 400);
    }

    const extraTokens = extraRaw
      ? extraRaw
          .split(',')
          .map((s) => s.trim())
          .filter((a) => isValidAddressForNetwork(a, network))
          .slice(0, 8)
          .map((address) => ({ address, symbol: 'TOKEN', decimals: network.family === 'solana' ? 9 : 18 }))
      : [];

    const balances = await fetchMultichainWalletBalances(network, walletAddress, extraTokens, resolved);
    return jsonRes({
      success: true,
      chainId: network.chainId,
      networkName: network.name,
      nativeSymbol: network.nativeCurrency.symbol,
      walletAddress,
      ...balances,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Could not read on-chain wallet balances.' }, 500);
  }
}

export async function handleMultichainChart(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const url = new URL(request.url);
    const chainId = url.searchParams.get('chainId') || '56';
    const contractAddress = String(url.searchParams.get('contractAddress') || 'native').trim();
    const tfParam = String(url.searchParams.get('timeframe') || 'hour').toLowerCase();
    const timeframe: 'minute' | 'hour' | 'day' =
      tfParam === 'minute' || tfParam === '15m' ? 'minute' : tfParam === 'day' || tfParam === '1d' ? 'day' : 'hour';

    const network = getNetworkByChainId(chainId);
    if (!network) return jsonRes({ success: false, error: 'Unsupported network.' }, 400);

    const chart = await fetchTokenChartOhlcv(network, contractAddress, timeframe, resolved);
    return jsonRes({ success: true, chainId: network.chainId, timeframe, ...chart });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Chart unavailable.' }, 500);
  }
}

export async function handleMultichainQuote(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const rl = checkRateLimit(`mc_quote:${getClientIp(request)}`, 45, 60_000);
    if (!rl.allowed) return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);

    const body: any = await request.json().catch(() => ({}));
    const fromChainId = body.fromChainId ?? body.chainId ?? 56;
    const toChainId = body.toChainId ?? fromChainId;
    const fromNet = getNetworkByChainId(fromChainId);
    const toNet = getNetworkByChainId(toChainId);
    if (!fromNet || !toNet) {
      return jsonRes({ success: false, error: 'Unsupported source or destination network.' }, 400);
    }

    const fromTokenAddress = String(body.fromTokenAddress || 'native').trim();
    const toTokenAddress = String(body.toTokenAddress || '').trim();
    if (!isValidAddressForNetwork(fromTokenAddress, fromNet) || !isValidAddressForNetwork(toTokenAddress, toNet)) {
      return jsonRes({ success: false, error: 'Invalid token contract address for the selected network.' }, 400);
    }

    const side: 'buy' | 'sell' | 'swap' | 'bridge' =
      body.side === 'sell' ? 'sell' : body.side === 'bridge' ? 'bridge' : body.side === 'swap' ? 'swap' : fromNet.chainId !== toNet.chainId ? 'bridge' : 'buy';

    // Always resolve developer treasury wallet & fee percentage strictly server-side
    const treasuryCfg = await getTreasuryConfigForNetwork(resolved.DB, fromNet, resolved);

    const quote = await getUnifiedMultichainQuote({
      fromChainId: fromNet.chainId,
      toChainId: toNet.chainId,
      fromTokenAddress,
      fromTokenDecimals: Number(body.fromTokenDecimals ?? fromNet.nativeCurrency.decimals),
      fromTokenSymbol: String(body.fromTokenSymbol || fromNet.nativeCurrency.symbol).toUpperCase().slice(0, 20),
      toTokenAddress,
      toTokenDecimals: Number(body.toTokenDecimals ?? toNet.nativeCurrency.decimals),
      toTokenSymbol: String(body.toTokenSymbol || 'TOKEN').toUpperCase().slice(0, 20),
      amountIn: String(body.amountIn || ''),
      slippagePct: Number(body.slippagePct ?? 1),
      walletAddress: body.walletAddress ? String(body.walletAddress).trim() : undefined,
      side,
      feeConfig: {
        walletAddress: treasuryCfg.walletAddress,
        feePercent: treasuryCfg.feePercent,
        isEnabled: treasuryCfg.isEnabled,
      },
      env: resolved,
    });

    if (!quote.ok) {
      return jsonRes({ success: false, error: quote.error || 'No liquidity route available for this trade.' }, 400);
    }

    const user = await getOptionalUser(request, env);
    const quoteId = `qt_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    if (resolved.DB) {
      await ensureMultichainSchema(resolved.DB);
      await resolved.DB.prepare(
        `INSERT INTO swap_quotes
         (id, user_id, wallet_address, provider, is_cross_chain, from_chain_id, to_chain_id,
          from_token_address, from_token_symbol, to_token_address, to_token_symbol,
          amount_in, estimated_amount_out, min_amount_out, exchange_rate, price_impact_pct,
          slippage_pct, estimated_gas_usd, bridge_fee_usd, estimated_duration_sec, spender_address, expires_at,
          gross_amount_in, developer_fee_percent, developer_fee_amount, developer_fee_amount_wei,
          net_amount_in, net_amount_in_wei, developer_wallet, fee_routing_mode,
          fee_token_symbol, fee_token_address, fee_token_decimals, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          quoteId,
          user?.uid || null,
          body.walletAddress ? String(body.walletAddress).trim() : null,
          quote.provider,
          quote.isCrossChain ? 1 : 0,
          String(fromNet.chainId),
          String(toNet.chainId),
          quote.fromTokenAddress,
          quote.fromTokenSymbol,
          quote.toTokenAddress,
          quote.toTokenSymbol,
          quote.grossAmountIn,
          quote.estimatedAmountOut,
          quote.minAmountOut,
          quote.exchangeRate,
          quote.priceImpactPct,
          quote.slippagePct,
          quote.estimatedGasUsd,
          quote.bridgeFeeUsd,
          quote.estimatedDurationSec,
          quote.spenderAddress,
          quote.expiresAt,
          quote.grossAmountIn,
          quote.developerFeePercent,
          quote.developerFeeAmount,
          quote.developerFeeAmountWei,
          quote.netAmountIn,
          quote.netAmountInWei,
          quote.developerWallet,
          quote.feeRoutingMode,
          quote.feeTokenSymbol,
          quote.feeTokenAddress,
          quote.feeTokenDecimals,
          new Date().toISOString()
        )
        .run()
        .catch(() => {});
    }

    return jsonRes({ success: true, quoteId, quote });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Swap quote failed.' }, 500);
  }
}

export async function handleMultichainSimulate(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const body: any = await request.json().catch(() => ({}));
    const network = getNetworkByChainId(body.chainId);
    if (!network || network.family !== 'evm') {
      return jsonRes({ success: true, supported: false, message: 'Simulation skipped for non-EVM chain.' });
    }
    const tx = body.transaction;
    if (!tx?.to || !tx?.data || !isValidAddressForNetwork(tx.to, network)) {
      return jsonRes({ success: false, error: 'Invalid transaction payload for simulation.' }, 400);
    }

    try {
      await multichainRpcCall(
        network,
        'eth_call',
        [
          {
            from: tx.from || undefined,
            to: tx.to,
            data: tx.data,
            value: tx.value || '0x0',
          },
          'latest',
        ],
        resolved,
        4500
      );
      return jsonRes({ success: true, supported: true, willSucceed: true });
    } catch (simErr: any) {
      return jsonRes({
        success: true,
        supported: true,
        willSucceed: false,
        reason: simErr?.message || 'Transaction simulation reverted. Check balance, allowance, or slippage.',
      });
    }
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Simulation failed.' }, 500);
  }
}

export async function handleMultichainSubmitTx(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const rl = checkRateLimit(`mc_tx_sub:${getClientIp(request)}`, 30, 60_000);
    if (!rl.allowed) return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);

    await ensureMultichainSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const fromNet = getNetworkByChainId(body.fromChainId ?? body.chainId);
    const toNet = getNetworkByChainId(body.toChainId ?? body.fromChainId ?? body.chainId);
    if (!fromNet || !toNet) return jsonRes({ success: false, error: 'Unsupported network.' }, 400);

    const txHash = String(body.txHash || '').trim();
    const feeTxHashRaw = body.feeTxHash ? String(body.feeTxHash).trim() : '';
    const walletAddress = String(body.walletAddress || '').trim();
    if (!isValidTxHashForNetwork(txHash, fromNet)) {
      return jsonRes({ success: false, error: 'Invalid transaction hash format for this network.' }, 400);
    }
    if (feeTxHashRaw && !isValidTxHashForNetwork(feeTxHashRaw, fromNet)) {
      return jsonRes({ success: false, error: 'Invalid fee transaction hash format for this network.' }, 400);
    }
    if (!isValidAddressForNetwork(walletAddress, fromNet)) {
      return jsonRes({ success: false, error: 'Invalid wallet address.' }, 400);
    }

    const normHash = fromNet.family === 'evm' ? txHash.toLowerCase() : txHash;
    const normFeeHash = feeTxHashRaw ? (fromNet.family === 'evm' ? feeTxHashRaw.toLowerCase() : feeTxHashRaw) : null;
    const normWallet = fromNet.family === 'evm' ? walletAddress.toLowerCase() : walletAddress;

    // Duplicate transaction protection on BOTH main txHash and feeTxHash
    const dup = await db
      .prepare('SELECT id, status FROM trade_transactions WHERE tx_hash = ? LIMIT 1')
      .bind(normHash)
      .first()
      .catch(() => null);
    if (dup) {
      return jsonRes({ success: false, error: 'Transaction hash has already been recorded.', existingId: dup.id, status: dup.status }, 409);
    }
    if (normFeeHash) {
      const feeDup = await db
        .prepare('SELECT id FROM developer_fee_earnings WHERE fee_tx_hash = ? LIMIT 1')
        .bind(normFeeHash)
        .first()
        .catch(() => null);
      if (feeDup) {
        return jsonRes({ success: false, error: 'Fee transaction hash has already been recorded.' }, 409);
      }
    }

    // Derive developer fee metadata STRICTLY from server-side swap_quotes row (never trust client amounts/status!)
    const storedQuote: any = body.quoteId
      ? await db
          .prepare('SELECT * FROM swap_quotes WHERE id = ? LIMIT 1')
          .bind(String(body.quoteId).trim())
          .first()
          .catch(() => null)
      : null;

    const feeRoutingMode = (storedQuote?.fee_routing_mode as 'provider_affiliate' | 'separate_transfer' | 'none') || 'none';
    const devFeePercent = Number(storedQuote?.developer_fee_percent || 0);
    const devFeeAmount = String(storedQuote?.developer_fee_amount || '0');
    const devFeeAmountWei = String(storedQuote?.developer_fee_amount_wei || '0');
    const devWallet = storedQuote?.developer_wallet ? String(storedQuote.developer_wallet) : null;
    const grossAmountIn = String(storedQuote?.gross_amount_in || body.amountIn || '0');
    const netAmountIn = String(storedQuote?.net_amount_in || grossAmountIn);
    const feeTokenSymbol = String(storedQuote?.fee_token_symbol || body.fromTokenSymbol || fromNet.nativeCurrency.symbol).slice(0, 20);
    const feeTokenAddress = String(storedQuote?.fee_token_address || body.fromTokenAddress || 'native');
    const hasFee = feeRoutingMode !== 'none' && Boolean(devWallet) && Number(devFeeAmount) > 0;

    const user = await getOptionalUser(request, env);
    const nowIso = new Date().toISOString();
    const id = `trd_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const isCrossChain = fromNet.chainId !== toNet.chainId;
    const side = body.side === 'sell' ? 'sell' : body.side === 'bridge' ? 'bridge' : body.side === 'swap' ? 'swap' : 'buy';

    await db.batch([
      db
        .prepare(
          `INSERT INTO trade_transactions
           (id, quote_id, user_id, wallet_address, provider, is_cross_chain, side, from_chain_id, to_chain_id,
            from_token_address, from_token_symbol, to_token_address, to_token_symbol, amount_in, expected_amount_out,
            slippage_pct, approval_tx_hash, tx_hash, fee_tx_hash, developer_fee_percent, developer_fee_amount,
            developer_wallet, fee_routing_mode, fee_status, status, bridge_status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
        )
        .bind(
          id,
          storedQuote?.id || null,
          user?.uid || null,
          normWallet,
          String(storedQuote?.provider || body.provider || 'dex'),
          isCrossChain ? 1 : 0,
          side,
          String(fromNet.chainId),
          String(toNet.chainId),
          String(storedQuote?.from_token_address || body.fromTokenAddress || 'native'),
          String(storedQuote?.from_token_symbol || body.fromTokenSymbol || fromNet.nativeCurrency.symbol).slice(0, 20),
          String(storedQuote?.to_token_address || body.toTokenAddress || ''),
          String(storedQuote?.to_token_symbol || body.toTokenSymbol || 'TOKEN').slice(0, 20),
          grossAmountIn,
          storedQuote?.estimated_amount_out ? String(storedQuote.estimated_amount_out) : body.expectedAmountOut ? String(body.expectedAmountOut) : null,
          Number(storedQuote?.slippage_pct || body.slippagePct || 1),
          body.approvalTxHash ? String(body.approvalTxHash) : null,
          normHash,
          normFeeHash,
          hasFee ? devFeePercent : 0,
          hasFee ? devFeeAmount : '0',
          hasFee ? devWallet : null,
          feeRoutingMode,
          hasFee ? 'pending' : 'none',
          isCrossChain ? 'PENDING' : null,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO transaction_history
           (id, user_id, wallet_address, chain_id, tx_type, tx_hash, token_symbol, amount, usd_value, fee_usd, status, provider, explorer_url, metadata_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
        )
        .bind(
          `th_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
          user?.uid || null,
          normWallet,
          String(fromNet.chainId),
          isCrossChain ? 'cross_chain_swap' : side,
          normHash,
          `${String(storedQuote?.from_token_symbol || body.fromTokenSymbol || '').slice(0, 12)}->${String(storedQuote?.to_token_symbol || body.toTokenSymbol || '').slice(0, 12)}`,
          grossAmountIn,
          Number(body.usdValue || 0),
          Number(body.feeUsd || 0),
          String(storedQuote?.provider || body.provider || 'dex'),
          getExplorerTxUrl(fromNet, normHash),
          JSON.stringify({ toChainId: toNet.chainId, tradeId: id, feeTxHash: normFeeHash, feeRoutingMode }),
          nowIso
        ),
    ]);

    let earningsRecorded = false;
    if (hasFee && devWallet) {
      const feeRes = await recordPendingFeeEarning(db, {
        tradeId: id,
        quoteId: storedQuote?.id || null,
        txHash: normHash,
        feeTxHash: normFeeHash,
        userId: user?.uid || null,
        userWalletAddress: normWallet,
        chainId: fromNet.chainId,
        networkName: fromNet.name,
        tokenInAddress: feeTokenAddress,
        tokenInSymbol: feeTokenSymbol,
        tokenPurchasedAddress: String(storedQuote?.to_token_address || body.toTokenAddress || ''),
        tokenPurchasedSymbol: String(storedQuote?.to_token_symbol || body.toTokenSymbol || 'TOKEN').slice(0, 20),
        grossAmountIn,
        developerFeePercent: devFeePercent,
        feeAmount: devFeeAmount,
        feeAmountWei: devFeeAmountWei,
        feeTokenSymbol,
        feeTokenAddress,
        netAmountIn,
        feeUsd: Number(body.feeUsd || 0),
        developerReceivingAddress: devWallet,
        feeRoutingMode,
        provider: String(storedQuote?.provider || body.provider || 'dex'),
      });
      earningsRecorded = feeRes.recorded;
    }

    return jsonRes({
      success: true,
      tradeId: id,
      txHash: normHash,
      feeTxHash: normFeeHash,
      feeStatus: hasFee ? 'pending' : 'none',
      earningsRecorded,
      status: 'pending',
      explorerUrl: getExplorerTxUrl(fromNet, normHash),
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Could not record transaction.' }, 500);
  }
}

export async function handleMultichainVerifyTx(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    await ensureMultichainSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const rawHash = String(body.txHash || '').trim();
    const chainIdParam = body.chainId;

    const existing: any = await db
      .prepare('SELECT * FROM trade_transactions WHERE tx_hash = ? OR tx_hash = ? LIMIT 1')
      .bind(rawHash, rawHash.toLowerCase())
      .first()
      .catch(() => null);

    const fromNet = getNetworkByChainId(existing?.from_chain_id ?? chainIdParam);
    if (!fromNet || !isValidTxHashForNetwork(rawHash, fromNet)) {
      return jsonRes({ success: false, error: 'Valid transaction hash and network required.' }, 400);
    }

    const receipt = await verifyOnChainTransactionReceipt(fromNet, rawHash, resolved);
    let bridgeStatus: string | null = existing?.bridge_status || null;
    let destTxHash: string | null = existing?.destination_tx_hash || null;

    if (existing && Number(existing.is_cross_chain) === 1 && receipt.status === 'confirmed') {
      const bridgeRes = await verifyLifiCrossChainStatus(
        rawHash,
        Number(existing.from_chain_id),
        Number(existing.to_chain_id),
        resolved
      );
      bridgeStatus = bridgeRes.status;
      destTxHash = bridgeRes.destinationTxHash;
    }

    const nowIso = new Date().toISOString();
    const finalStatus =
      existing && Number(existing.is_cross_chain) === 1 && receipt.status === 'confirmed'
        ? bridgeStatus === 'DONE'
          ? 'confirmed'
          : bridgeStatus === 'FAILED'
          ? 'failed'
          : 'bridging'
        : receipt.status;

    let feeStatus: string = existing?.fee_status || 'none';
    let feeVerificationNote: string | null = null;

    if (existing) {
      await db.batch([
        db
          .prepare(
            `UPDATE trade_transactions
             SET status = ?, bridge_status = ?, destination_tx_hash = ?, block_number = ?, gas_used = ?,
                 error_message = ?, confirmed_at = CASE WHEN ? = 'confirmed' THEN ? ELSE confirmed_at END, updated_at = ?
             WHERE id = ?`
          )
          .bind(
            finalStatus,
            bridgeStatus,
            destTxHash,
            receipt.blockNumber,
            receipt.gasUsed,
            receipt.error || null,
            finalStatus,
            nowIso,
            nowIso,
            existing.id
          ),
        db
          .prepare(`UPDATE transaction_history SET status = ? WHERE tx_hash = ?`)
          .bind(finalStatus, existing.tx_hash),
      ]);

      // Verify & reconcile developer_fee_earnings strictly from blockchain receipts
      const earning: any = await db
        .prepare('SELECT * FROM developer_fee_earnings WHERE tx_hash = ? OR trade_id = ? LIMIT 1')
        .bind(existing.tx_hash, existing.id)
        .first()
        .catch(() => null);

      if (earning && earning.payment_status !== 'paid') {
        let nextPaymentStatus = 'pending';
        let nextFeeTxStatus = earning.fee_tx_status || 'pending';
        let verBlock = receipt.blockNumber;

        if (finalStatus === 'failed') {
          nextPaymentStatus = 'failed';
          nextFeeTxStatus = earning.fee_routing_mode === 'provider_affiliate' ? 'failed' : nextFeeTxStatus;
          feeVerificationNote = 'Main swap transaction failed on-chain; developer earnings NOT marked as paid.';
        } else if (earning.fee_routing_mode === 'provider_affiliate') {
          if (finalStatus === 'confirmed') {
            nextPaymentStatus = 'paid';
            nextFeeTxStatus = 'confirmed';
            feeVerificationNote = 'Bundled protocol affiliate fee confirmed with swap receipt on-chain.';
          } else {
            feeVerificationNote = 'Awaiting swap confirmation for bundled affiliate fee.';
          }
        } else if (earning.fee_routing_mode === 'separate_transfer') {
          if (!earning.fee_tx_hash) {
            nextPaymentStatus = 'unverified_mismatch';
            nextFeeTxStatus = 'missing';
            feeVerificationNote = 'No fee transfer hash attached to this trade.';
          } else {
            const expectedWei = earning.fee_amount_wei
              ? BigInt(earning.fee_amount_wei)
              : safeParseWei(String(earning.fee_amount || '0'), 18);
            const feeVer = await verifyFeeTransferOnChain({
              network: fromNet,
              feeTxHash: String(earning.fee_tx_hash),
              expectedRecipient: String(earning.developer_receiving_address),
              expectedTokenAddress: String(earning.fee_token_address || 'native'),
              expectedFeeWei: expectedWei,
              rpcCall: multichainRpcCall,
              env: resolved,
            });
            feeVerificationNote = feeVer.note;
            nextFeeTxStatus = feeVer.status;
            if (feeVer.blockNumber) verBlock = feeVer.blockNumber;

            if (feeVer.status === 'failed') {
              nextPaymentStatus = 'failed';
            } else if (feeVer.status === 'mismatch') {
              nextPaymentStatus = 'unverified_mismatch';
            } else if (feeVer.status === 'confirmed' && finalStatus === 'confirmed') {
              nextPaymentStatus = 'paid';
            } else {
              nextPaymentStatus = 'pending';
            }
          }
        }

        feeStatus = nextPaymentStatus;
        await db.batch([
          db
            .prepare(
              `UPDATE developer_fee_earnings
               SET payment_status = ?, swap_status = ?, fee_tx_status = ?,
                   verification_note = ?, block_number = COALESCE(?, block_number),
                   confirmed_at = CASE WHEN ? = 'paid' THEN ? ELSE confirmed_at END,
                   updated_at = ?
               WHERE id = ? AND payment_status != 'paid'`
            )
            .bind(
              nextPaymentStatus,
              finalStatus,
              nextFeeTxStatus,
              feeVerificationNote,
              verBlock,
              nextPaymentStatus,
              nowIso,
              nowIso,
              earning.id
            ),
          db
            .prepare('UPDATE trade_transactions SET fee_status = ?, updated_at = ? WHERE id = ?')
            .bind(nextPaymentStatus, nowIso, existing.id),
        ]);
      } else if (earning && earning.payment_status === 'paid') {
        feeStatus = 'paid';
        feeVerificationNote = earning.verification_note || 'Already verified and paid.';
      }
    }

    return jsonRes({
      success: true,
      txHash: rawHash,
      status: finalStatus,
      onChainStatus: receipt.status,
      feeStatus,
      feeVerificationNote,
      bridgeStatus,
      destinationTxHash: destTxHash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed,
      error: receipt.error || null,
      explorerUrl: getExplorerTxUrl(fromNet, rawHash),
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Transaction verification failed.' }, 500);
  }
}

export async function handleMultichainTxHistory(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: true, transactions: [] });
    await ensureMultichainSchema(db);

    const url = new URL(request.url);
    const walletParam = String(url.searchParams.get('walletAddress') || '').trim();
    const user = await getOptionalUser(request, env);

    if (!user && !walletParam) {
      return jsonRes({ success: true, transactions: [] });
    }

    let rows: any[] = [];
    if (user && walletParam) {
      const r = await db
        .prepare(
          `SELECT * FROM trade_transactions
           WHERE user_id = ? OR LOWER(wallet_address) = LOWER(?)
           ORDER BY created_at DESC LIMIT 60`
        )
        .bind(user.uid, walletParam)
        .all()
        .catch(() => ({ results: [] }));
      rows = r?.results || [];
    } else if (user) {
      const r = await db
        .prepare(`SELECT * FROM trade_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`)
        .bind(user.uid)
        .all()
        .catch(() => ({ results: [] }));
      rows = r?.results || [];
    } else {
      const r = await db
        .prepare(`SELECT * FROM trade_transactions WHERE LOWER(wallet_address) = LOWER(?) ORDER BY created_at DESC LIMIT 60`)
        .bind(walletParam)
        .all()
        .catch(() => ({ results: [] }));
      rows = r?.results || [];
    }

    return jsonRes({
      success: true,
      transactions: rows.map((t: any) => {
        const net = getNetworkByChainId(t.from_chain_id);
        return {
          ...t,
          explorerUrl: net ? getExplorerTxUrl(net, t.tx_hash) : null,
        };
      }),
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Could not load transaction history.' }, 500);
  }
}

export async function handleVerifyWalletOwnership(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    await ensureMultichainSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const address = String(body.walletAddress || '').trim();
    const message = String(body.message || '').trim();
    const signature = String(body.signature || '').trim();
    const chainId = String(body.chainId || '56');
    const provider = String(body.provider || 'evm').slice(0, 40);

    if (!address || !message || !signature) {
      return jsonRes({ success: false, error: 'walletAddress, message, and signature are required.' }, 400);
    }

    const valid = await verifyEvmWalletSignature(address, message, signature);
    if (!valid) {
      return jsonRes({ success: false, error: 'Wallet signature verification failed.' }, 401);
    }

    const user = await getOptionalUser(request, env);
    const nowIso = new Date().toISOString();
    const normAddr = address.toLowerCase();
    const existing: any = await db
      .prepare('SELECT id FROM connected_wallets WHERE wallet_address = ? AND chain_id = ? LIMIT 1')
      .bind(normAddr, chainId)
      .first()
      .catch(() => null);

    if (existing) {
      await db
        .prepare(
          `UPDATE connected_wallets
           SET user_id = COALESCE(?, user_id), provider = ?, signature_verified = 1,
               verified_message = ?, verified_at = ?, is_active = 1, last_seen_at = ?
           WHERE id = ?`
        )
        .bind(user?.uid || null, provider, message.slice(0, 500), nowIso, nowIso, existing.id)
        .run();
    } else {
      await db
        .prepare(
          `INSERT INTO connected_wallets
           (id, user_id, wallet_address, chain_id, chain_family, provider, signature_verified, verified_message, verified_at, is_active, last_seen_at, created_at)
           VALUES (?, ?, ?, ?, 'evm', ?, 1, ?, ?, 1, ?, ?)`
        )
        .bind(
          `cw_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
          user?.uid || null,
          normAddr,
          chainId,
          provider,
          message.slice(0, 500),
          nowIso,
          nowIso,
          nowIso
        )
        .run();
    }

    return jsonRes({ success: true, verified: true, walletAddress: normAddr, chainId });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Signature verification error.' }, 500);
  }
}
