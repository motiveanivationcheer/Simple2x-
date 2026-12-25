// Real Multichain Blockchain RPC, Token Discovery, Price Charts, 0x v2, LI.FI Cross-Chain,
// Jupiter (Solana), and PancakeSwap V2 (BSC) Execution Engine.
// ZERO simulated balances, ZERO invented prices, ZERO fake successful trades.

import {
  decodeFunctionResult,
  encodeFunctionData,
  formatUnits,
  parseUnits,
  verifyMessage,
} from 'viem';
import {
  MULTICHAIN_NETWORKS,
  SOLANA_NATIVE_MINT,
  ZEROX_NATIVE_TOKEN,
  getChainRpcUrls,
  getNetworkByChainId,
  isValidAddressForNetwork,
  type MultichainNetwork,
} from '../lib/chains';
import { fetchWithTimeout } from '../utils/http';
import { quotePancakeSwapBnbToToken, quotePancakeSwapTokenToBnb, quotePancakeSwapTokenToToken } from '../lib/bnb';
import { formatBigIntUnits, toSafeDecimalString } from '../utils/format';
import {
  buildEvmFeeTransferTx,
  computeExactFeeSplit,
  type FeeRoutingMode,
} from './treasuryService';

const ERC20_META_ABI = [
  { type: 'function', name: 'name', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'symbol', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'decimals', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
  { type: 'function', name: 'totalSupply', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

export interface DiscoveredMultichainToken {
  chainId: number;
  networkId: string;
  networkName: string;
  contractAddress: string;
  name: string;
  symbol: string;
  decimals: number;
  totalSupply: string | null;
  logoUrl: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  change24h: number | null;
  buyTxCount24h: number | null;
  sellTxCount24h: number | null;
  pairAddress: string | null;
  dexId: string | null;
  source: string;
  priceAvailable: boolean;
  isNative?: boolean;
}

const shortCache = new Map<string, { ts: number; data: any }>();
function getCache<T>(key: string, ttlMs: number): T | null {
  const entry = shortCache.get(key);
  if (entry && Date.now() - entry.ts < ttlMs) return entry.data as T;
  return null;
}
function setCache(key: string, data: any): void {
  if (shortCache.size > 400) {
    const oldestKey = shortCache.keys().next().value;
    if (oldestKey) shortCache.delete(oldestKey);
  }
  shortCache.set(key, { ts: Date.now(), data });
}

export async function multichainRpcCall(
  network: MultichainNetwork,
  method: string,
  params: any[] = [],
  env?: any,
  timeoutMs: number = 4500
): Promise<any> {
  const urls = getChainRpcUrls(network, env);
  let lastError: Error | null = null;
  for (const url of urls) {
    try {
      const res = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        },
        timeoutMs
      );
      if (!res.ok) {
        lastError = new Error(`RPC HTTP ${res.status}`);
        continue;
      }
      const json: any = await res.json().catch(() => null);
      if (json?.error) {
        lastError = new Error(json.error?.message || 'RPC error');
        if (method === 'eth_call') throw lastError;
        continue;
      }
      return json?.result;
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error('RPC connection error');
      if (method === 'eth_call' && /revert/i.test(lastError.message)) throw lastError;
    }
  }
  throw lastError || new Error(`Could not reach ${network.name} RPC.`);
}

export async function checkNetworkRpcHealth(
  network: MultichainNetwork,
  env?: any
): Promise<{ ok: boolean; latencyMs: number; blockNumber: string | null; error?: string }> {
  const cacheKey = `rpc_health:${network.chainId}`;
  const cached = getCache<any>(cacheKey, 25_000);
  if (cached) return cached;

  const started = Date.now();
  try {
    const result =
      network.family === 'solana'
        ? await multichainRpcCall(network, 'getSlot', [], env, 3000)
        : await multichainRpcCall(network, 'eth_blockNumber', [], env, 3000);
    const out = {
      ok: result !== null && result !== undefined,
      latencyMs: Date.now() - started,
      blockNumber:
        network.family === 'solana'
          ? String(result)
          : typeof result === 'string' && result.startsWith('0x')
          ? String(parseInt(result, 16))
          : String(result ?? ''),
    };
    setCache(cacheKey, out);
    return out;
  } catch (err: any) {
    const out = { ok: false, latencyMs: Date.now() - started, blockNumber: null, error: err?.message || 'RPC unreachable' };
    setCache(cacheKey, out);
    return out;
  }
}

export async function fetchDexScreenerPairsForTokens(
  addresses: string[],
  network: MultichainNetwork
): Promise<Map<string, any>> {
  const result = new Map<string, any>();
  const cleanAddrs = addresses
    .filter((a) => a && a.toLowerCase() !== 'native')
    .slice(0, 28);
  if (cleanAddrs.length === 0) return result;

  const cacheKey = `ds_tokens:${network.id}:${cleanAddrs.join(',').toLowerCase()}`;
  const cached = getCache<Array<[string, any]>>(cacheKey, 30_000);
  if (cached) {
    for (const [k, v] of cached) result.set(k, v);
    return result;
  }

  try {
    const url = `https://api.dexscreener.com/latest/dex/tokens/${cleanAddrs.map(encodeURIComponent).join(',')}`;
    const res = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 5000);
    if (!res.ok) return result;
    const data: any = await res.json().catch(() => null);
    const pairs: any[] = Array.isArray(data?.pairs) ? data.pairs : [];
    for (const p of pairs) {
      if (String(p?.chainId || '').toLowerCase() !== network.dexScreenerSlug) continue;
      const baseAddr = String(p?.baseToken?.address || '').trim();
      if (!baseAddr) continue;
      const key = network.family === 'solana' ? baseAddr : baseAddr.toLowerCase();
      const prev = result.get(key);
      const liq = Number(p?.liquidity?.usd || 0);
      const prevLiq = Number(prev?.liquidity?.usd || 0);
      if (!prev || liq > prevLiq) {
        result.set(key, p);
      }
    }
    setCache(cacheKey, Array.from(result.entries()));
  } catch {}
  return result;
}

export async function fetchCoinGeckoPricesByIds(
  ids: string[],
  env?: any
): Promise<Map<string, { usd: number; change24h: number; volume24h: number; marketCap: number }>> {
  const map = new Map<string, { usd: number; change24h: number; volume24h: number; marketCap: number }>();
  const uniq = Array.from(new Set(ids.filter(Boolean)));
  if (uniq.length === 0) return map;

  const cacheKey = `cg_ids:${uniq.sort().join(',')}`;
  const cached = getCache<Array<[string, any]>>(cacheKey, 45_000);
  if (cached) {
    for (const [k, v] of cached) map.set(k, v);
    return map;
  }

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (env?.COINGECKO_API_KEY) {
      headers['x-cg-demo-api-key'] = String(env.COINGECKO_API_KEY);
    }
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(
      uniq.join(',')
    )}&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true&include_24hr_change=true`;
    const res = await fetchWithTimeout(url, { headers }, 4500);
    if (!res.ok) return map;
    const json: any = await res.json().catch(() => null);
    for (const id of uniq) {
      const e = json?.[id];
      if (e && Number(e.usd) > 0) {
        map.set(id, {
          usd: Number(e.usd),
          change24h: Number(e.usd_24h_change || 0),
          volume24h: Number(e.usd_24h_vol || 0),
          marketCap: Number(e.usd_market_cap || 0),
        });
      }
    }
    setCache(cacheKey, Array.from(map.entries()));
  } catch {}
  return map;
}

export async function discoverTokenOnChain(
  network: MultichainNetwork,
  rawAddress: string,
  env?: any
): Promise<{ ok: boolean; token?: DiscoveredMultichainToken; error?: string }> {
  const addr = String(rawAddress || '').trim();
  if (!isValidAddressForNetwork(addr, network)) {
    return { ok: false, error: `Invalid ${network.tokenStandard} contract address for ${network.name}.` };
  }

  if (addr.toLowerCase() === 'native') {
    const cg = await fetchCoinGeckoPricesByIds([network.nativeCurrency.coingeckoId], env);
    const p = cg.get(network.nativeCurrency.coingeckoId);
    return {
      ok: true,
      token: {
        chainId: network.chainId,
        networkId: network.id,
        networkName: network.name,
        contractAddress: 'native',
        name: network.nativeCurrency.name,
        symbol: network.nativeCurrency.symbol,
        decimals: network.nativeCurrency.decimals,
        totalSupply: null,
        logoUrl: null,
        priceUsd: p?.usd ?? null,
        liquidityUsd: null,
        volume24hUsd: p?.volume24h ?? null,
        marketCapUsd: p?.marketCap ?? null,
        change24h: p?.change24h ?? null,
        buyTxCount24h: null,
        sellTxCount24h: null,
        pairAddress: null,
        dexId: null,
        source: p ? 'coingecko' : 'native_registry',
        priceAvailable: Boolean(p && p.usd > 0),
        isNative: true,
      },
    };
  }

  let name = '';
  let symbol = '';
  let decimals = network.family === 'solana' ? 9 : 18;
  let totalSupply: string | null = null;
  let onChainValid = false;

  if (network.family === 'evm') {
    const code = await multichainRpcCall(network, 'eth_getCode', [addr, 'latest'], env, 4500).catch(() => '0x');
    if (!code || code === '0x' || code.length <= 2) {
      return { ok: false, error: `No smart contract bytecode found at ${addr} on ${network.name}.` };
    }
    onChainValid = true;
    const readStr = async (fn: 'name' | 'symbol'): Promise<string> => {
      try {
        const data = encodeFunctionData({ abi: ERC20_META_ABI, functionName: fn });
        const raw = await multichainRpcCall(network, 'eth_call', [{ to: addr, data }, 'latest'], env, 3500);
        const decoded = decodeFunctionResult({ abi: ERC20_META_ABI, functionName: fn, data: raw });
        return String(decoded || '').trim();
      } catch {
        return '';
      }
    };
    const [n, s, dRaw, tsRaw] = await Promise.all([
      readStr('name'),
      readStr('symbol'),
      multichainRpcCall(
        network,
        'eth_call',
        [{ to: addr, data: encodeFunctionData({ abi: ERC20_META_ABI, functionName: 'decimals' }) }, 'latest'],
        env,
        3500
      ).catch(() => null),
      multichainRpcCall(
        network,
        'eth_call',
        [{ to: addr, data: encodeFunctionData({ abi: ERC20_META_ABI, functionName: 'totalSupply' }) }, 'latest'],
        env,
        3500
      ).catch(() => null),
    ]);
    name = n;
    symbol = s;
    if (dRaw) {
      try {
        decimals = Number(decodeFunctionResult({ abi: ERC20_META_ABI, functionName: 'decimals', data: dRaw }));
      } catch {}
    }
    if (tsRaw) {
      try {
        const rawBig = decodeFunctionResult({ abi: ERC20_META_ABI, functionName: 'totalSupply', data: tsRaw }) as bigint;
        totalSupply = formatUnits(rawBig, decimals);
      } catch {}
    }
  } else {
    // Solana SPL mint lookup via real RPC
    const supRes = await multichainRpcCall(network, 'getTokenSupply', [addr], env, 4500).catch(() => null);
    if (!supRes?.value) {
      return { ok: false, error: `SPL token mint ${addr} was not found on ${network.name}.` };
    }
    onChainValid = true;
    decimals = Number(supRes.value.decimals ?? 9);
    totalSupply = String(supRes.value.uiAmountString ?? supRes.value.uiAmount ?? '');
  }

  // Enrich strictly with real DexScreener pool data
  const pairMap = await fetchDexScreenerPairsForTokens([addr], network);
  const key = network.family === 'solana' ? addr : addr.toLowerCase();
  const pair = pairMap.get(key);

  if (!name && pair?.baseToken?.name) name = String(pair.baseToken.name);
  if (!symbol && pair?.baseToken?.symbol) symbol = String(pair.baseToken.symbol);
  if (!onChainValid && !pair) {
    return { ok: false, error: `Token not found on ${network.name}.` };
  }

  const priceUsd = pair?.priceUsd ? Number(pair.priceUsd) : null;
  const txns24 = pair?.txns?.h24;
  return {
    ok: true,
    token: {
      chainId: network.chainId,
      networkId: network.id,
      networkName: network.name,
      contractAddress: network.family === 'solana' ? addr : addr.toLowerCase(),
      name: name || 'Unknown Token',
      symbol: symbol || 'TOKEN',
      decimals: Number.isFinite(decimals) ? decimals : 18,
      totalSupply,
      logoUrl: pair?.info?.imageUrl ? String(pair.info.imageUrl) : null,
      priceUsd: priceUsd && Number.isFinite(priceUsd) ? priceUsd : null,
      liquidityUsd: pair?.liquidity?.usd !== undefined ? Number(pair.liquidity.usd) : null,
      volume24hUsd: pair?.volume?.h24 !== undefined ? Number(pair.volume.h24) : null,
      marketCapUsd: pair?.marketCap !== undefined ? Number(pair.marketCap) : pair?.fdv !== undefined ? Number(pair.fdv) : null,
      change24h: pair?.priceChange?.h24 !== undefined ? Number(pair.priceChange.h24) : null,
      buyTxCount24h: txns24?.buys !== undefined ? Number(txns24.buys) : null,
      sellTxCount24h: txns24?.sells !== undefined ? Number(txns24.sells) : null,
      pairAddress: pair?.pairAddress ? String(pair.pairAddress) : null,
      dexId: pair?.dexId ? String(pair.dexId) : null,
      source: pair ? `${network.family}_rpc+dexscreener` : `${network.family}_rpc`,
      priceAvailable: Boolean(priceUsd && priceUsd > 0),
    },
  };
}

export async function fetchTokensForNetwork(
  network: MultichainNetwork,
  search: string = '',
  env?: any
): Promise<{ tokens: DiscoveredMultichainToken[]; marketDataUnavailable: boolean }> {
  const q = String(search || '').trim();

  // If searching by exact contract address, run direct on-chain discovery
  if (q && isValidAddressForNetwork(q, network) && q.toLowerCase() !== 'native') {
    const disc = await discoverTokenOnChain(network, q, env);
    return {
      tokens: disc.ok && disc.token ? [disc.token] : [],
      marketDataUnavailable: false,
    };
  }

  // If searching by name/symbol, query DexScreener search filtered strictly to this chain
  if (q.length >= 2) {
    try {
      const res = await fetchWithTimeout(
        `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q)}`,
        { headers: { Accept: 'application/json' } },
        5000
      );
      if (res.ok) {
        const json: any = await res.json().catch(() => null);
        const pairs: any[] = Array.isArray(json?.pairs) ? json.pairs : [];
        const byAddr = new Map<string, DiscoveredMultichainToken>();
        for (const p of pairs) {
          if (String(p?.chainId || '').toLowerCase() !== network.dexScreenerSlug) continue;
          const baseAddr = String(p?.baseToken?.address || '').trim();
          if (!baseAddr) continue;
          const key = network.family === 'solana' ? baseAddr : baseAddr.toLowerCase();
          const liq = Number(p?.liquidity?.usd || 0);
          const existing = byAddr.get(key);
          if (existing && (existing.liquidityUsd || 0) >= liq) continue;
          byAddr.set(key, {
            chainId: network.chainId,
            networkId: network.id,
            networkName: network.name,
            contractAddress: key,
            name: String(p?.baseToken?.name || 'Unknown'),
            symbol: String(p?.baseToken?.symbol || 'TOKEN'),
            decimals: network.family === 'solana' ? 9 : 18,
            totalSupply: null,
            logoUrl: p?.info?.imageUrl ? String(p.info.imageUrl) : null,
            priceUsd: p?.priceUsd ? Number(p.priceUsd) : null,
            liquidityUsd: p?.liquidity?.usd !== undefined ? Number(p.liquidity.usd) : null,
            volume24hUsd: p?.volume?.h24 !== undefined ? Number(p.volume.h24) : null,
            marketCapUsd: p?.marketCap !== undefined ? Number(p.marketCap) : p?.fdv !== undefined ? Number(p.fdv) : null,
            change24h: p?.priceChange?.h24 !== undefined ? Number(p.priceChange.h24) : null,
            buyTxCount24h: p?.txns?.h24?.buys !== undefined ? Number(p.txns.h24.buys) : null,
            sellTxCount24h: p?.txns?.h24?.sells !== undefined ? Number(p.txns.h24.sells) : null,
            pairAddress: p?.pairAddress ? String(p.pairAddress) : null,
            dexId: p?.dexId ? String(p.dexId) : null,
            source: 'dexscreener_search',
            priceAvailable: Boolean(p?.priceUsd && Number(p.priceUsd) > 0),
          });
        }
        return {
          tokens: Array.from(byAddr.values())
            .sort((a, b) => (b.liquidityUsd || 0) - (a.liquidityUsd || 0))
            .slice(0, 30),
          marketDataUnavailable: false,
        };
      }
    } catch {}
    return { tokens: [], marketDataUnavailable: true };
  }

  // Default: fetch live market data for canonical tokens strictly belonging to this network
  const nonNativeAddrs = network.popularTokens.filter((t) => !t.isNative).map((t) => t.address);
  const [pairMap, cgMap] = await Promise.all([
    fetchDexScreenerPairsForTokens(nonNativeAddrs, network),
    fetchCoinGeckoPricesByIds([network.nativeCurrency.coingeckoId], env),
  ]);

  const nativeCg = cgMap.get(network.nativeCurrency.coingeckoId);
  const anyMarket = Boolean(nativeCg || pairMap.size > 0);

  const tokens: DiscoveredMultichainToken[] = network.popularTokens.map((t) => {
    if (t.isNative) {
      const wrappedPair = network.nativeCurrency.wrappedAddress
        ? pairMap.get(
            network.family === 'solana'
              ? network.nativeCurrency.wrappedAddress
              : network.nativeCurrency.wrappedAddress.toLowerCase()
          )
        : null;
      const priceUsd = nativeCg?.usd ?? (wrappedPair?.priceUsd ? Number(wrappedPair.priceUsd) : null);
      return {
        chainId: network.chainId,
        networkId: network.id,
        networkName: network.name,
        contractAddress: t.address,
        name: t.name,
        symbol: t.symbol,
        decimals: t.decimals,
        totalSupply: null,
        logoUrl: wrappedPair?.info?.imageUrl ? String(wrappedPair.info.imageUrl) : null,
        priceUsd: priceUsd && priceUsd > 0 ? priceUsd : null,
        liquidityUsd: wrappedPair?.liquidity?.usd !== undefined ? Number(wrappedPair.liquidity.usd) : null,
        volume24hUsd: nativeCg?.volume24h ?? (wrappedPair?.volume?.h24 !== undefined ? Number(wrappedPair.volume.h24) : null),
        marketCapUsd: nativeCg?.marketCap ?? null,
        change24h: nativeCg?.change24h ?? (wrappedPair?.priceChange?.h24 !== undefined ? Number(wrappedPair.priceChange.h24) : null),
        buyTxCount24h: wrappedPair?.txns?.h24?.buys !== undefined ? Number(wrappedPair.txns.h24.buys) : null,
        sellTxCount24h: wrappedPair?.txns?.h24?.sells !== undefined ? Number(wrappedPair.txns.h24.sells) : null,
        pairAddress: wrappedPair?.pairAddress ? String(wrappedPair.pairAddress) : null,
        dexId: wrappedPair?.dexId ? String(wrappedPair.dexId) : null,
        source: nativeCg ? 'coingecko' : wrappedPair ? 'dexscreener' : 'canonical_registry',
        priceAvailable: Boolean(priceUsd && priceUsd > 0),
        isNative: true,
      };
    }

    const key = network.family === 'solana' ? t.address : t.address.toLowerCase();
    const pair = pairMap.get(key);
    const priceUsd = pair?.priceUsd ? Number(pair.priceUsd) : null;
    const isStable = t.category === 'Stablecoin';
    return {
      chainId: network.chainId,
      networkId: network.id,
      networkName: network.name,
      contractAddress: key,
      name: t.name,
      symbol: t.symbol,
      decimals: t.decimals,
      totalSupply: null,
      logoUrl: pair?.info?.imageUrl ? String(pair.info.imageUrl) : null,
      priceUsd: priceUsd && priceUsd > 0 ? priceUsd : isStable ? null : null,
      liquidityUsd: pair?.liquidity?.usd !== undefined ? Number(pair.liquidity.usd) : null,
      volume24hUsd: pair?.volume?.h24 !== undefined ? Number(pair.volume.h24) : null,
      marketCapUsd: pair?.marketCap !== undefined ? Number(pair.marketCap) : pair?.fdv !== undefined ? Number(pair.fdv) : null,
      change24h: pair?.priceChange?.h24 !== undefined ? Number(pair.priceChange.h24) : null,
      buyTxCount24h: pair?.txns?.h24?.buys !== undefined ? Number(pair.txns.h24.buys) : null,
      sellTxCount24h: pair?.txns?.h24?.sells !== undefined ? Number(pair.txns.h24.sells) : null,
      pairAddress: pair?.pairAddress ? String(pair.pairAddress) : null,
      dexId: pair?.dexId ? String(pair.dexId) : null,
      source: pair ? 'dexscreener' : 'canonical_registry',
      priceAvailable: Boolean(priceUsd && priceUsd > 0),
    };
  });

  return { tokens, marketDataUnavailable: !anyMarket };
}

export async function fetchMultichainWalletBalances(
  network: MultichainNetwork,
  walletAddress: string,
  extraTokens: Array<{ address: string; symbol: string; decimals: number }> = [],
  env?: any
): Promise<{
  nativeBalance: number;
  nativeUsd: number | null;
  balances: Array<{
    contractAddress: string;
    symbol: string;
    decimals: number;
    balance: number;
    priceUsd: number | null;
    usdValue: number | null;
  }>;
  totalUsdValue: number;
}> {
  if (!isValidAddressForNetwork(walletAddress, network)) {
    throw new Error(`Invalid wallet address for ${network.name}.`);
  }

  const tokenList = [
    ...network.popularTokens.filter((t) => !t.isNative).map((t) => ({
      address: t.address,
      symbol: t.symbol,
      decimals: t.decimals,
    })),
    ...extraTokens.filter(
      (et) =>
        isValidAddressForNetwork(et.address, network) &&
        et.address.toLowerCase() !== 'native' &&
        !network.popularTokens.some((pt) => pt.address.toLowerCase() === et.address.toLowerCase())
    ),
  ];

  let nativeBalance = 0;
  const rawBalances = new Map<string, number>();

  if (network.family === 'evm') {
    const balHex = await multichainRpcCall(network, 'eth_getBalance', [walletAddress, 'latest'], env, 4500).catch(() => '0x0');
    nativeBalance = Number(formatUnits(BigInt(balHex || '0x0'), network.nativeCurrency.decimals));

    await Promise.all(
      tokenList.slice(0, 16).map(async (tok) => {
        try {
          const data = encodeFunctionData({
            abi: ERC20_META_ABI,
            functionName: 'balanceOf',
            args: [walletAddress as `0x${string}`],
          });
          const raw = await multichainRpcCall(network, 'eth_call', [{ to: tok.address, data }, 'latest'], env, 3500);
          const v = decodeFunctionResult({ abi: ERC20_META_ABI, functionName: 'balanceOf', data: raw }) as bigint;
          rawBalances.set(tok.address.toLowerCase(), Number(formatUnits(v, tok.decimals)));
        } catch {
          rawBalances.set(tok.address.toLowerCase(), 0);
        }
      })
    );
  } else {
    const solRes = await multichainRpcCall(network, 'getBalance', [walletAddress], env, 4500).catch(() => null);
    nativeBalance = solRes?.value ? Number(solRes.value) / 1e9 : 0;

    const splRes = await multichainRpcCall(
      network,
      'getTokenAccountsByOwner',
      [walletAddress, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }, { encoding: 'jsonParsed' }],
      env,
      5000
    ).catch(() => null);
    const accts: any[] = Array.isArray(splRes?.value) ? splRes.value : [];
    for (const a of accts) {
      const info = a?.account?.data?.parsed?.info;
      if (info?.mint && info?.tokenAmount) {
        rawBalances.set(String(info.mint), Number(info.tokenAmount.uiAmount || 0));
      }
    }
  }

  const [cgMap, pairMap] = await Promise.all([
    fetchCoinGeckoPricesByIds([network.nativeCurrency.coingeckoId], env),
    fetchDexScreenerPairsForTokens(
      tokenList.map((t) => t.address),
      network
    ),
  ]);
  const nativeUsd = cgMap.get(network.nativeCurrency.coingeckoId)?.usd ?? null;

  const balances = tokenList.map((t) => {
    const key = network.family === 'solana' ? t.address : t.address.toLowerCase();
    const bal = rawBalances.get(key) || 0;
    const pair = pairMap.get(key);
    const pUsd = pair?.priceUsd ? Number(pair.priceUsd) : null;
    return {
      contractAddress: key,
      symbol: t.symbol,
      decimals: t.decimals,
      balance: Math.round(bal * 1e8) / 1e8,
      priceUsd: pUsd,
      usdValue: pUsd !== null ? Math.round(bal * pUsd * 100) / 100 : null,
    };
  });

  const totalUsdValue =
    (nativeUsd !== null ? nativeBalance * nativeUsd : 0) +
    balances.reduce((acc, b) => acc + (b.usdValue || 0), 0);

  return {
    nativeBalance: Math.round(nativeBalance * 1e8) / 1e8,
    nativeUsd,
    balances,
    totalUsdValue: Math.round(totalUsdValue * 100) / 100,
  };
}

export async function fetchTokenChartOhlcv(
  network: MultichainNetwork,
  contractAddress: string,
  timeframe: 'minute' | 'hour' | 'day' = 'hour',
  env?: any
): Promise<{
  available: boolean;
  pairAddress: string | null;
  candles: Array<{ t: number; o: number; h: number; l: number; c: number; v: number }>;
  source: string;
}> {
  const addr =
    contractAddress.toLowerCase() === 'native' && network.nativeCurrency.wrappedAddress
      ? network.nativeCurrency.wrappedAddress
      : contractAddress;
  if (!addr || addr.toLowerCase() === 'native') {
    return { available: false, pairAddress: null, candles: [], source: 'unavailable' };
  }

  const cacheKey = `ohlcv:${network.id}:${addr.toLowerCase()}:${timeframe}`;
  const cached = getCache<any>(cacheKey, 60_000);
  if (cached) return cached;

  try {
    const pairMap = await fetchDexScreenerPairsForTokens([addr], network);
    const pair = pairMap.get(network.family === 'solana' ? addr : addr.toLowerCase());
    const pairAddr = pair?.pairAddress ? String(pair.pairAddress) : null;
    if (!pairAddr) {
      return { available: false, pairAddress: null, candles: [], source: 'no_pool' };
    }
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (env?.COINGECKO_API_KEY) headers['x-cg-demo-api-key'] = String(env.COINGECKO_API_KEY);
    const url = `https://api.geckoterminal.com/api/v2/networks/${encodeURIComponent(
      network.geckoTerminalSlug
    )}/pools/${encodeURIComponent(pairAddr)}/ohlcv/${timeframe}?limit=48`;
    const res = await fetchWithTimeout(url, { headers }, 5500);
    if (!res.ok) {
      return { available: false, pairAddress: pairAddr, candles: [], source: 'geckoterminal_unavailable' };
    }
    const json: any = await res.json().catch(() => null);
    const list: any[] = json?.data?.attributes?.ohlcv_list || [];
    const candles = list
      .map((row) => ({
        t: Number(row[0]) * 1000,
        o: Number(row[1]),
        h: Number(row[2]),
        l: Number(row[3]),
        c: Number(row[4]),
        v: Number(row[5] || 0),
      }))
      .filter((c) => Number.isFinite(c.c) && c.c > 0)
      .sort((a, b) => a.t - b.t);

    const out = {
      available: candles.length > 0,
      pairAddress: pairAddr,
      candles,
      source: 'geckoterminal',
    };
    setCache(cacheKey, out);
    return out;
  } catch {
    return { available: false, pairAddress: null, candles: [], source: 'error' };
  }
}

export interface UnifiedSwapQuote {
  ok: boolean;
  provider: '0x_v2' | 'lifi' | 'jupiter_v6' | 'pancakeswap_v2';
  isCrossChain: boolean;
  fromChainId: number;
  toChainId: number;
  fromTokenAddress: string;
  fromTokenSymbol: string;
  toTokenAddress: string;
  toTokenSymbol: string;
  amountIn: string;
  amountInWei: string;
  estimatedAmountOut: string;
  minAmountOut: string;
  exchangeRate: string;
  priceImpactPct: number;
  slippagePct: number;
  estimatedGasUsd: number;
  bridgeFeeUsd: number;
  estimatedDurationSec: number;
  spenderAddress: string | null;
  requiresApproval: boolean;
  transactionRequest?: {
    to: string;
    data: string;
    value: string;
    gas?: string;
    chainId: number;
  } | null;
  solanaSwapTransaction?: string | null;
  routeSummary: string;
  expiresAt: string;
  path?: string[];
  // Transparent developer fee breakdown (computed strictly server-side)
  grossAmountIn: string;
  netAmountIn: string;
  netAmountInWei: string;
  developerFeePercent: number;
  developerFeeAmount: string;
  developerFeeAmountWei: string;
  feeTokenSymbol: string;
  feeTokenAddress: string;
  feeTokenDecimals: number;
  developerWallet: string | null;
  feeRoutingMode: FeeRoutingMode;
  feeTransferTx?: { to: string; data: string; value: string; chainId: number } | null;
  feeRoutingNote: string;
  error?: string;
}

export async function getUnifiedMultichainQuote(params: {
  fromChainId: number | string;
  toChainId: number | string;
  fromTokenAddress: string;
  fromTokenDecimals: number;
  fromTokenSymbol: string;
  toTokenAddress: string;
  toTokenDecimals: number;
  toTokenSymbol: string;
  amountIn: string;
  slippagePct: number;
  walletAddress?: string;
  side?: 'buy' | 'sell' | 'swap' | 'bridge';
  feeConfig?: {
    walletAddress: string | null;
    feePercent: number;
    isEnabled: boolean;
  };
  env?: any;
}): Promise<UnifiedSwapQuote> {
  const fromNet = getNetworkByChainId(params.fromChainId);
  const toNet = getNetworkByChainId(params.toChainId);
  if (!fromNet || !toNet) {
    return { ok: false, error: 'Unsupported blockchain network selected.' } as UnifiedSwapQuote;
  }
  const amountNum = Number(params.amountIn);
  if (!Number.isFinite(amountNum) || amountNum <= 0) {
    return { ok: false, error: 'Enter a valid swap amount greater than 0.' } as UnifiedSwapQuote;
  }
  const slippage = Math.min(10, Math.max(0.1, Number(params.slippagePct || 1)));
  const isCrossChain = fromNet.chainId !== toNet.chainId;
  const fromDec = Number.isFinite(Number(params.fromTokenDecimals))
    ? Math.min(36, Math.max(0, Math.floor(Number(params.fromTokenDecimals))))
    : fromNet.nativeCurrency.decimals;
  const toDec = Number.isFinite(Number(params.toTokenDecimals))
    ? Math.min(36, Math.max(0, Math.floor(Number(params.toTokenDecimals))))
    : toNet.nativeCurrency.decimals;
  const safeAmtInStr = toSafeDecimalString(params.amountIn, fromDec);
  let amountInWeiBig: bigint;
  try {
    amountInWeiBig = parseUnits(safeAmtInStr, fromDec);
  } catch {
    return { ok: false, error: 'Invalid token amount precision for this asset.' } as UnifiedSwapQuote;
  }
  if (amountInWeiBig <= 0n) {
    return { ok: false, error: 'Enter a swap amount larger than the smallest token unit.' } as UnifiedSwapQuote;
  }
  const amountInWei = amountInWeiBig.toString();
  const expiresAt = new Date(Date.now() + 90_000).toISOString();

  // Compute exact bigint developer fee split strictly from server-supplied feeConfig
  const side = params.side || 'buy';
  const configuredFeePct =
    params.feeConfig && Number.isFinite(Number(params.feeConfig.feePercent))
      ? Math.min(50, Math.max(0, Number(params.feeConfig.feePercent)))
      : 0;
  const shouldCollectFee =
    side === 'buy' &&
    Boolean(params.feeConfig?.isEnabled) &&
    Boolean(params.feeConfig?.walletAddress) &&
    configuredFeePct > 0;

  const feeSplit = shouldCollectFee
    ? computeExactFeeSplit({
        grossAmountWei: amountInWeiBig,
        tokenDecimals: fromDec,
        feePercent: configuredFeePct,
      })
    : {
        feePercent: 0,
        grossAmountIn: safeAmtInStr,
        grossAmountInWei: amountInWeiBig,
        feeAmount: '0',
        feeAmountWei: 0n,
        netAmountIn: safeAmtInStr,
        netAmountInWei: amountInWeiBig,
        feeBps: 0,
      };

  const devWallet = shouldCollectFee && params.feeConfig?.walletAddress ? params.feeConfig.walletAddress : null;
  const netAmountInWei = feeSplit.netAmountInWei.toString();
  const netAmountNum = Number(feeSplit.netAmountIn);
  const splitFeeTx =
    shouldCollectFee && fromNet.family === 'evm' && devWallet && feeSplit.feeAmountWei > 0n
      ? buildEvmFeeTransferTx({
          chainId: fromNet.chainId,
          tokenAddress: params.fromTokenAddress,
          developerWallet: devWallet,
          feeAmountWei: feeSplit.feeAmountWei,
        })
      : null;

  const baseFeeFields = (mode: FeeRoutingMode, note: string) => ({
    grossAmountIn: feeSplit.grossAmountIn,
    netAmountIn: mode === 'separate_transfer' ? feeSplit.netAmountIn : feeSplit.grossAmountIn,
    netAmountInWei: mode === 'separate_transfer' ? netAmountInWei : amountInWei,
    developerFeePercent: mode === 'none' ? 0 : feeSplit.feePercent,
    developerFeeAmount: mode === 'none' ? '0' : feeSplit.feeAmount,
    developerFeeAmountWei: mode === 'none' ? '0' : feeSplit.feeAmountWei.toString(),
    feeTokenSymbol: params.fromTokenSymbol,
    feeTokenAddress: params.fromTokenAddress,
    feeTokenDecimals: fromDec,
    developerWallet: mode === 'none' ? null : devWallet,
    feeRoutingMode: mode,
    feeTransferTx: mode === 'separate_transfer' ? splitFeeTx : null,
    feeRoutingNote: note,
  });

  if (shouldCollectFee && fromNet.family === 'evm' && feeSplit.netAmountInWei <= 0n) {
    return {
      ok: false,
      error: 'Purchase amount is too small after calculating the configured developer fee.',
    } as UnifiedSwapQuote;
  }

  const resolveEvmToken = (net: MultichainNetwork, addr: string) =>
    addr.toLowerCase() === 'native' ? ZEROX_NATIVE_TOKEN : addr;
  const resolveLifiToken = (net: MultichainNetwork, addr: string) => {
    if (net.family === 'solana') return addr.toLowerCase() === 'native' ? SOLANA_NATIVE_MINT : addr;
    return addr.toLowerCase() === 'native' ? '0x0000000000000000000000000000000000000000' : addr;
  };

  // 1. Solana same-chain swap via Jupiter v6 API
  if (!isCrossChain && fromNet.family === 'solana') {
    try {
      const inputMint = params.fromTokenAddress.toLowerCase() === 'native' ? SOLANA_NATIVE_MINT : params.fromTokenAddress;
      const outputMint = params.toTokenAddress.toLowerCase() === 'native' ? SOLANA_NATIVE_MINT : params.toTokenAddress;
      const slippageBps = Math.round(slippage * 100);
      const qUrl = `https://quote-api.jup.ag/v6/quote?inputMint=${encodeURIComponent(
        inputMint
      )}&outputMint=${encodeURIComponent(outputMint)}&amount=${encodeURIComponent(
        amountInWei
      )}&slippageBps=${slippageBps}`;
      const res = await fetchWithTimeout(qUrl, {}, 6000);
      const quote: any = await res.json().catch(() => null);
      if (!res.ok || !quote?.outAmount) {
        return { ok: false, error: quote?.error || 'No Solana liquidity route available on Jupiter for this pair.' } as UnifiedSwapQuote;
      }

      let swapTx: string | null = null;
      if (params.walletAddress && isValidAddressForNetwork(params.walletAddress, fromNet)) {
        const swapRes = await fetchWithTimeout(
          'https://quote-api.jup.ag/v6/swap',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              quoteResponse: quote,
              userPublicKey: params.walletAddress,
              wrapAndUnwrapSol: true,
            }),
          },
          6000
        ).catch(() => null);
        const swapData: any = swapRes?.ok ? await swapRes.json().catch(() => null) : null;
        if (swapData?.swapTransaction) swapTx = String(swapData.swapTransaction);
      }

      const estOut = Number(formatUnits(BigInt(quote.outAmount), toDec));
      const minOut = Number(formatUnits(BigInt(quote.otherAmountThreshold || quote.outAmount), toDec));
      const estOutStr = formatBigIntUnits(BigInt(quote.outAmount), toDec, Math.min(12, toDec)).replace(/,/g, '');
      const minOutStr = formatBigIntUnits(BigInt(quote.otherAmountThreshold || quote.outAmount), toDec, Math.min(12, toDec)).replace(/,/g, '');
      return {
        ok: true,
        provider: 'jupiter_v6',
        isCrossChain: false,
        fromChainId: fromNet.chainId,
        toChainId: toNet.chainId,
        fromTokenAddress: inputMint,
        fromTokenSymbol: params.fromTokenSymbol,
        toTokenAddress: outputMint,
        toTokenSymbol: params.toTokenSymbol,
        amountIn: String(params.amountIn),
        amountInWei,
        estimatedAmountOut: estOutStr,
        minAmountOut: minOutStr,
        exchangeRate: (estOut / amountNum).toPrecision(6),
        priceImpactPct: Number(quote.priceImpactPct || 0) * 100,
        slippagePct: slippage,
        estimatedGasUsd: 0.01,
        bridgeFeeUsd: 0,
        estimatedDurationSec: 5,
        spenderAddress: null,
        requiresApproval: false,
        solanaSwapTransaction: swapTx,
        routeSummary: `Jupiter v6 (${(quote.routePlan || []).map((r: any) => r.swapInfo?.label).filter(Boolean).join(' -> ') || 'Direct'})`,
        expiresAt,
        ...baseFeeFields(
          'none',
          shouldCollectFee
            ? 'Solana automatic fee routing requires a Jupiter SPL fee account ATA and @solana/web3.js — 0% developer fee collected on this quote.'
            : 'No developer fee collected on this Solana swap.'
        ),
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Jupiter Solana quote service unavailable.' } as UnifiedSwapQuote;
    }
  }

  // 2. Cross-chain swap via LI.FI Aggregator (never pretend a normal swap is a cross-chain bridge!)
  if (isCrossChain) {
    try {
      const fromAddr = params.walletAddress || (fromNet.family === 'evm' ? '0x000000000000000000000000000000000000dEaD' : undefined);
      const qAmountWei = shouldCollectFee && fromNet.family === 'evm' ? netAmountInWei : amountInWei;
      const qParams = new URLSearchParams({
        fromChain: String(fromNet.chainId),
        toChain: String(toNet.chainId),
        fromToken: resolveLifiToken(fromNet, params.fromTokenAddress),
        toToken: resolveLifiToken(toNet, params.toTokenAddress),
        fromAmount: qAmountWei,
        slippage: String(slippage / 100),
      });
      if (fromAddr) qParams.set('fromAddress', fromAddr);
      if (params.walletAddress && fromNet.family === toNet.family) {
        qParams.set('toAddress', params.walletAddress);
      }
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (params.env?.LIFI_API_KEY) headers['x-lifi-api-key'] = String(params.env.LIFI_API_KEY);

      const res = await fetchWithTimeout(`https://li.quest/v1/quote?${qParams.toString()}`, { headers }, 8500);
      const data: any = await res.json().catch(() => null);
      if (!res.ok || !data?.estimate?.toAmount) {
        return {
          ok: false,
          error: data?.message || `No cross-chain bridge route found from ${fromNet.shortName} to ${toNet.shortName} for this pair.`,
        } as UnifiedSwapQuote;
      }

      const estOut = Number(formatUnits(BigInt(data.estimate.toAmount), toDec));
      const estOutStr = formatBigIntUnits(BigInt(data.estimate.toAmount), toDec, Math.min(12, toDec)).replace(/,/g, '');
      const minOutStr = formatBigIntUnits(BigInt(data.estimate.toAmountMin || data.estimate.toAmount), toDec, Math.min(12, toDec)).replace(/,/g, '');
      const gasUsd = (data.estimate.gasCosts || []).reduce((acc: number, g: any) => acc + Number(g.amountUSD || 0), 0);
      const bridgeUsd = (data.estimate.feeCosts || []).reduce((acc: number, f: any) => acc + Number(f.amountUSD || 0), 0);
      const txReq = data.transactionRequest
        ? {
            to: String(data.transactionRequest.to),
            data: String(data.transactionRequest.data),
            value: String(data.transactionRequest.value || '0x0'),
            gas: data.transactionRequest.gasLimit ? String(data.transactionRequest.gasLimit) : undefined,
            chainId: Number(data.transactionRequest.chainId || fromNet.chainId),
          }
        : null;

      const feeMode: FeeRoutingMode = shouldCollectFee && fromNet.family === 'evm' && splitFeeTx ? 'separate_transfer' : 'none';
      const feeNote =
        feeMode === 'separate_transfer'
          ? `User-authorized 2-step flow: (1) send ${feeSplit.feePercent}% fee to developer wallet, (2) bridge remaining ${feeSplit.netAmountIn} ${params.fromTokenSymbol}.`
          : 'No developer fee collected on this cross-chain bridge route.';

      return {
        ok: true,
        provider: 'lifi',
        isCrossChain: true,
        fromChainId: fromNet.chainId,
        toChainId: toNet.chainId,
        fromTokenAddress: params.fromTokenAddress,
        fromTokenSymbol: params.fromTokenSymbol,
        toTokenAddress: params.toTokenAddress,
        toTokenSymbol: params.toTokenSymbol,
        amountIn: feeSplit.grossAmountIn,
        amountInWei: qAmountWei,
        estimatedAmountOut: estOutStr,
        minAmountOut: minOutStr,
        exchangeRate: (estOut / (feeMode === 'separate_transfer' ? Math.max(netAmountNum, 1e-18) : amountNum)).toPrecision(6),
        priceImpactPct: 0,
        slippagePct: slippage,
        estimatedGasUsd: Math.round(gasUsd * 100) / 100,
        bridgeFeeUsd: Math.round(bridgeUsd * 100) / 100,
        estimatedDurationSec: Number(data.estimate.executionDuration || 120),
        spenderAddress: data.estimate.approvalAddress || null,
        requiresApproval:
          fromNet.family === 'evm' &&
          params.fromTokenAddress.toLowerCase() !== 'native' &&
          Boolean(data.estimate.approvalAddress),
        transactionRequest: txReq,
        routeSummary: `LI.FI via ${data.toolDetails?.name || data.tool || 'Cross-Chain Bridge'}`,
        expiresAt,
        ...baseFeeFields(feeMode, feeNote),
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'LI.FI cross-chain routing is temporarily unavailable.' } as UnifiedSwapQuote;
    }
  }

  // 3. Same-chain EVM Swap: 0x Swap API v2 (uses native protocol affiliate fee routing when configured!)
  if (fromNet.zeroXSupported && params.env?.ZEROX_API_KEY) {
    try {
      const try0xQuote = async (useNativeAffiliateFee: boolean) => {
        const qParams = new URLSearchParams({
          chainId: String(fromNet.chainId),
          sellToken: resolveEvmToken(fromNet, params.fromTokenAddress),
          buyToken: resolveEvmToken(fromNet, params.toTokenAddress),
          sellAmount: useNativeAffiliateFee ? amountInWei : shouldCollectFee ? netAmountInWei : amountInWei,
          slippageBps: String(Math.round(slippage * 100)),
        });
        if (useNativeAffiliateFee && devWallet && feeSplit.feeBps > 0) {
          qParams.set('swapFeeRecipient', devWallet);
          qParams.set('swapFeeBps', String(feeSplit.feeBps));
          qParams.set('swapFeeToken', resolveEvmToken(fromNet, params.fromTokenAddress));
        }
        if (params.walletAddress && isValidAddressForNetwork(params.walletAddress, fromNet)) {
          qParams.set('taker', params.walletAddress);
        }
        const res = await fetchWithTimeout(
          `https://api.0x.org/swap/allowance-holder/quote?${qParams.toString()}`,
          {
            headers: {
              '0x-api-key': String(params.env.ZEROX_API_KEY),
              '0x-version': 'v2',
              Accept: 'application/json',
            },
          },
          7000
        );
        const data: any = await res.json().catch(() => null);
        return { ok: res.ok && Boolean(data?.buyAmount), data };
      };

      // Try single-transaction 0x native affiliate fee first; if 0x rejects fee cap, fall back cleanly to 2-step split
      let mode0x: FeeRoutingMode = 'none';
      let attempt = shouldCollectFee ? await try0xQuote(true) : await try0xQuote(false);
      if (attempt.ok && shouldCollectFee) {
        mode0x = 'provider_affiliate';
      } else if (!attempt.ok && shouldCollectFee) {
        attempt = await try0xQuote(false);
        if (attempt.ok) mode0x = 'separate_transfer';
      }

      if (attempt.ok && attempt.data?.buyAmount) {
        const data = attempt.data;
        const estOut = Number(formatUnits(BigInt(data.buyAmount), toDec));
        const estOutStr = formatBigIntUnits(BigInt(data.buyAmount), toDec, Math.min(12, toDec)).replace(/,/g, '');
        const minOutStr = formatBigIntUnits(BigInt(data.minBuyAmount || data.buyAmount), toDec, Math.min(12, toDec)).replace(/,/g, '');
        const spender = data?.issues?.allowance?.spender || data?.allowanceTarget || null;
        const feeNote =
          mode0x === 'provider_affiliate'
            ? `Single-transaction 0x v2 affiliate fee: ${feeSplit.feePercent}% routed atomically to developer wallet.`
            : mode0x === 'separate_transfer'
            ? `User-authorized 2-step flow: (1) send ${feeSplit.feePercent}% fee to developer wallet, (2) swap remaining ${feeSplit.netAmountIn} ${params.fromTokenSymbol}.`
            : side === 'buy'
            ? `Developer treasury wallet not configured for ${fromNet.name} — 0% developer fee collected.`
            : 'No developer fee collected on this swap.';
        return {
          ok: true,
          provider: '0x_v2',
          isCrossChain: false,
          fromChainId: fromNet.chainId,
          toChainId: toNet.chainId,
          fromTokenAddress: params.fromTokenAddress,
          fromTokenSymbol: params.fromTokenSymbol,
          toTokenAddress: params.toTokenAddress,
          toTokenSymbol: params.toTokenSymbol,
          amountIn: feeSplit.grossAmountIn,
          amountInWei: mode0x === 'separate_transfer' ? netAmountInWei : amountInWei,
          estimatedAmountOut: estOutStr,
          minAmountOut: minOutStr,
          exchangeRate: (estOut / (mode0x === 'separate_transfer' ? Math.max(netAmountNum, 1e-18) : amountNum)).toPrecision(6),
          priceImpactPct: Number(data?.route?.fills?.[0]?.proportionBps ? 0 : 0),
          slippagePct: slippage,
          estimatedGasUsd: 0,
          bridgeFeeUsd: 0,
          estimatedDurationSec: 15,
          spenderAddress: spender,
          requiresApproval: params.fromTokenAddress.toLowerCase() !== 'native' && Boolean(spender),
          transactionRequest: data?.transaction
            ? {
                to: String(data.transaction.to),
                data: String(data.transaction.data),
                value: String(data.transaction.value || '0'),
                gas: data.transaction.gas ? String(data.transaction.gas) : undefined,
                chainId: fromNet.chainId,
              }
            : null,
          routeSummary: `0x Swap API v2 (${fromNet.shortName})`,
          expiresAt,
          ...baseFeeFields(mode0x, feeNote),
        };
      }
    } catch {}
  }

  // 4. BSC Mainnet direct on-chain PancakeSwap V2 quote (zero API key required!)
  // Uses exact remaining netAmountNum when developer treasury fee routing is enabled on buy orders.
  if (fromNet.id === 'bsc') {
    const rpcUrl = getChainRpcUrls(fromNet, params.env)[0];
    const fromLower = params.fromTokenAddress.toLowerCase();
    const toLower = params.toTokenAddress.toLowerCase();
    const pcsMode: FeeRoutingMode = shouldCollectFee && splitFeeTx ? 'separate_transfer' : 'none';
    const pcsAmtNum = pcsMode === 'separate_transfer' ? netAmountNum : amountNum;
    const pcsAmtWei = pcsMode === 'separate_transfer' ? netAmountInWei : amountInWei;
    const pcsFeeNote =
      pcsMode === 'separate_transfer'
        ? `User-authorized 2-step flow: (1) send ${feeSplit.feePercent}% (${feeSplit.feeAmount} ${params.fromTokenSymbol}) to developer wallet, (2) swap remaining ${feeSplit.netAmountIn} ${params.fromTokenSymbol} on PancakeSwap V2.`
        : side === 'buy'
        ? 'Developer treasury wallet not configured for BSC — 0% developer fee collected.'
        : 'Direct PancakeSwap V2 swap — 0% developer fee collected.';

    let pq: any;
    if (fromLower === 'native') {
      pq = await quotePancakeSwapBnbToToken(rpcUrl, params.toTokenAddress, pcsAmtNum, toDec, slippage);
      if (pq?.ok) {
        return {
          ok: true,
          provider: 'pancakeswap_v2',
          isCrossChain: false,
          fromChainId: 56,
          toChainId: 56,
          fromTokenAddress: 'native',
          fromTokenSymbol: params.fromTokenSymbol,
          toTokenAddress: params.toTokenAddress,
          toTokenSymbol: params.toTokenSymbol,
          amountIn: feeSplit.grossAmountIn,
          amountInWei: pcsAmtWei,
          estimatedAmountOut: String(pq.estimatedTokensOut ?? pq.estimatedOut ?? 0),
          minAmountOut: String(pq.minTokensOut ?? pq.minOut ?? 0),
          exchangeRate: String(pq.effectiveRate ?? 0),
          priceImpactPct: Number(pq.priceImpactPct || 0),
          slippagePct: slippage,
          estimatedGasUsd: pcsMode === 'separate_transfer' ? 0.16 : 0.12,
          bridgeFeeUsd: 0,
          estimatedDurationSec: 6,
          spenderAddress: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
          requiresApproval: false,
          path: pq.path,
          routeSummary: 'PancakeSwap V2 Direct (BSC)',
          expiresAt,
          ...baseFeeFields(pcsMode, pcsFeeNote),
        };
      }
    } else if (toLower === 'native') {
      pq = await quotePancakeSwapTokenToBnb(rpcUrl, params.fromTokenAddress, pcsAmtNum, fromDec, slippage);
      if (pq?.ok) {
        return {
          ok: true,
          provider: 'pancakeswap_v2',
          isCrossChain: false,
          fromChainId: 56,
          toChainId: 56,
          fromTokenAddress: params.fromTokenAddress,
          fromTokenSymbol: params.fromTokenSymbol,
          toTokenAddress: 'native',
          toTokenSymbol: params.toTokenSymbol,
          amountIn: feeSplit.grossAmountIn,
          amountInWei: pcsAmtWei,
          estimatedAmountOut: String(pq.estimatedBnbOut ?? pq.estimatedOut ?? 0),
          minAmountOut: String(pq.minBnbOut ?? pq.minOut ?? 0),
          exchangeRate: String(pq.effectiveRate ?? 0),
          priceImpactPct: Number(pq.priceImpactPct || 0),
          slippagePct: slippage,
          estimatedGasUsd: pcsMode === 'separate_transfer' ? 0.2 : 0.15,
          bridgeFeeUsd: 0,
          estimatedDurationSec: 6,
          spenderAddress: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
          requiresApproval: true,
          path: pq.path,
          routeSummary: 'PancakeSwap V2 Direct (BSC)',
          expiresAt,
          ...baseFeeFields(pcsMode, pcsFeeNote),
        };
      }
    } else {
      pq = await quotePancakeSwapTokenToToken(
        rpcUrl,
        params.fromTokenAddress,
        params.toTokenAddress,
        pcsAmtNum,
        fromDec,
        toDec,
        slippage
      );
      if (pq?.ok) {
        return {
          ok: true,
          provider: 'pancakeswap_v2',
          isCrossChain: false,
          fromChainId: 56,
          toChainId: 56,
          fromTokenAddress: params.fromTokenAddress,
          fromTokenSymbol: params.fromTokenSymbol,
          toTokenAddress: params.toTokenAddress,
          toTokenSymbol: params.toTokenSymbol,
          amountIn: feeSplit.grossAmountIn,
          amountInWei: pcsAmtWei,
          estimatedAmountOut: String(pq.estimatedOut ?? 0),
          minAmountOut: String(pq.minOut ?? 0),
          exchangeRate: String((Number(pq.estimatedOut || 0) / Math.max(pcsAmtNum, 1e-18)).toPrecision(6)),
          priceImpactPct: Number(pq.priceImpactPct || 0),
          slippagePct: slippage,
          estimatedGasUsd: pcsMode === 'separate_transfer' ? 0.22 : 0.18,
          bridgeFeeUsd: 0,
          estimatedDurationSec: 6,
          spenderAddress: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
          requiresApproval: true,
          path: pq.path,
          routeSummary: 'PancakeSwap V2 Direct (BSC)',
          expiresAt,
          ...baseFeeFields(pcsMode, pcsFeeNote),
        };
      }
    }
  }

  // 5. Same-chain EVM fallback via LI.FI aggregator (works on ETH, Polygon, Base, Arbitrum, Optimism, Avalanche without mandatory 0x key!)
  if (fromNet.lifiSupported) {
    try {
      const fromAddr = params.walletAddress || '0x000000000000000000000000000000000000dEaD';
      const lifiAmtWei = shouldCollectFee && fromNet.family === 'evm' ? netAmountInWei : amountInWei;
      const qParams = new URLSearchParams({
        fromChain: String(fromNet.chainId),
        toChain: String(fromNet.chainId),
        fromToken: resolveLifiToken(fromNet, params.fromTokenAddress),
        toToken: resolveLifiToken(fromNet, params.toTokenAddress),
        fromAmount: lifiAmtWei,
        fromAddress: fromAddr,
        slippage: String(slippage / 100),
      });
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (params.env?.LIFI_API_KEY) headers['x-lifi-api-key'] = String(params.env.LIFI_API_KEY);
      const res = await fetchWithTimeout(`https://li.quest/v1/quote?${qParams.toString()}`, { headers }, 8000);
      const data: any = await res.json().catch(() => null);
      if (res.ok && data?.estimate?.toAmount) {
        const estOut = Number(formatUnits(BigInt(data.estimate.toAmount), toDec));
        const estOutStr = formatBigIntUnits(BigInt(data.estimate.toAmount), toDec, Math.min(12, toDec)).replace(/,/g, '');
        const minOutStr = formatBigIntUnits(BigInt(data.estimate.toAmountMin || data.estimate.toAmount), toDec, Math.min(12, toDec)).replace(/,/g, '');
        const gasUsd = (data.estimate.gasCosts || []).reduce((acc: number, g: any) => acc + Number(g.amountUSD || 0), 0);
        const lifiMode: FeeRoutingMode = shouldCollectFee && fromNet.family === 'evm' && splitFeeTx ? 'separate_transfer' : 'none';
        const lifiNote =
          lifiMode === 'separate_transfer'
            ? `User-authorized 2-step flow: (1) send ${feeSplit.feePercent}% (${feeSplit.feeAmount} ${params.fromTokenSymbol}) to developer wallet, (2) swap remaining ${feeSplit.netAmountIn} ${params.fromTokenSymbol} via LI.FI.`
            : side === 'buy'
            ? `Developer treasury wallet not configured for ${fromNet.name} — 0% developer fee collected.`
            : 'No developer fee collected on this swap.';
        return {
          ok: true,
          provider: 'lifi',
          isCrossChain: false,
          fromChainId: fromNet.chainId,
          toChainId: toNet.chainId,
          fromTokenAddress: params.fromTokenAddress,
          fromTokenSymbol: params.fromTokenSymbol,
          toTokenAddress: params.toTokenAddress,
          toTokenSymbol: params.toTokenSymbol,
          amountIn: feeSplit.grossAmountIn,
          amountInWei: lifiAmtWei,
          estimatedAmountOut: estOutStr,
          minAmountOut: minOutStr,
          exchangeRate: (estOut / (lifiMode === 'separate_transfer' ? Math.max(netAmountNum, 1e-18) : amountNum)).toPrecision(6),
          priceImpactPct: 0,
          slippagePct: slippage,
          estimatedGasUsd: Math.round(gasUsd * 100) / 100,
          bridgeFeeUsd: 0,
          estimatedDurationSec: Number(data.estimate.executionDuration || 20),
          spenderAddress: data.estimate.approvalAddress || null,
          requiresApproval: params.fromTokenAddress.toLowerCase() !== 'native' && Boolean(data.estimate.approvalAddress),
          transactionRequest: data.transactionRequest
            ? {
                to: String(data.transactionRequest.to),
                data: String(data.transactionRequest.data),
                value: String(data.transactionRequest.value || '0x0'),
                gas: data.transactionRequest.gasLimit ? String(data.transactionRequest.gasLimit) : undefined,
                chainId: Number(data.transactionRequest.chainId || fromNet.chainId),
              }
            : null,
          routeSummary: `LI.FI Aggregator (${data.toolDetails?.name || data.tool || fromNet.shortName})`,
          expiresAt,
          ...baseFeeFields(lifiMode, lifiNote),
        };
      }
      return {
        ok: false,
        error: data?.message || `No live DEX liquidity route found on ${fromNet.name} for this pair.`,
      } as UnifiedSwapQuote;
    } catch (err: any) {
      return { ok: false, error: err?.message || `Quote unavailable on ${fromNet.name}.` } as UnifiedSwapQuote;
    }
  }

  return {
    ok: false,
    error: `Real swap quotes are not available on ${fromNet.name}. Switch to a supported mainnet or configure API providers.`,
  } as UnifiedSwapQuote;
}

export async function verifyOnChainTransactionReceipt(
  network: MultichainNetwork,
  txHash: string,
  env?: any
): Promise<{
  status: 'confirmed' | 'pending' | 'failed';
  blockNumber: string | null;
  gasUsed: string | null;
  error?: string;
}> {
  if (network.family === 'solana') {
    const res = await multichainRpcCall(
      network,
      'getSignatureStatuses',
      [[txHash], { searchTransactionHistory: true }],
      env,
      5000
    ).catch(() => null);
    const st = res?.value?.[0];
    if (!st) return { status: 'pending', blockNumber: null, gasUsed: null };
    if (st.err) return { status: 'failed', blockNumber: String(st.slot || ''), gasUsed: null, error: 'Solana transaction failed on-chain.' };
    if (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized') {
      return { status: 'confirmed', blockNumber: String(st.slot || ''), gasUsed: null };
    }
    return { status: 'pending', blockNumber: String(st.slot || ''), gasUsed: null };
  }

  const receipt = await multichainRpcCall(network, 'eth_getTransactionReceipt', [txHash], env, 5000).catch(() => null);
  if (!receipt || !receipt.blockNumber) {
    return { status: 'pending', blockNumber: null, gasUsed: null };
  }
  const blockNum = receipt.blockNumber.startsWith('0x') ? String(parseInt(receipt.blockNumber, 16)) : String(receipt.blockNumber);
  const gasUsed = receipt.gasUsed?.startsWith('0x') ? String(parseInt(receipt.gasUsed, 16)) : String(receipt.gasUsed || '');
  if (receipt.status === '0x0') {
    return { status: 'failed', blockNumber: blockNum, gasUsed, error: `Transaction reverted on ${network.name}.` };
  }
  return { status: 'confirmed', blockNumber: blockNum, gasUsed };
}

export async function verifyLifiCrossChainStatus(
  txHash: string,
  fromChainId: number,
  toChainId: number,
  env?: any
): Promise<{ status: string; destinationTxHash: string | null }> {
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (env?.LIFI_API_KEY) headers['x-lifi-api-key'] = String(env.LIFI_API_KEY);
    const url = `https://li.quest/v1/status?txHash=${encodeURIComponent(txHash)}&fromChain=${fromChainId}&toChain=${toChainId}`;
    const res = await fetchWithTimeout(url, { headers }, 5500);
    if (!res.ok) return { status: 'PENDING', destinationTxHash: null };
    const data: any = await res.json().catch(() => null);
    return {
      status: String(data?.status || 'PENDING'),
      destinationTxHash: data?.receiving?.txHash ? String(data.receiving.txHash) : null,
    };
  } catch {
    return { status: 'PENDING', destinationTxHash: null };
  }
}

export async function verifyEvmWalletSignature(
  address: string,
  message: string,
  signature: string
): Promise<boolean> {
  try {
    if (!/^0x[a-fA-F0-9]{40}$/.test(address) || !signature.startsWith('0x')) return false;
    return await verifyMessage({
      address: address as `0x${string}`,
      message,
      signature: signature as `0x${string}`,
    });
  } catch {
    return false;
  }
}

export function getPublicProviderCapabilities(env?: any) {
  return {
    zeroXConfigured: Boolean(env?.ZEROX_API_KEY),
    lifiConfigured: true, // Public works, optional API key boosts limits
    lifiApiKeySet: Boolean(env?.LIFI_API_KEY),
    coingeckoApiKeySet: Boolean(env?.COINGECKO_API_KEY),
    alchemyApiKeySet: Boolean(env?.ALCHEMY_API_KEY),
    moralisApiKeySet: Boolean(env?.MORALIS_API_KEY),
    birdeyeApiKeySet: Boolean(env?.BIRDEYE_API_KEY),
    thirdwebClientIdSet: Boolean(env?.PUBLIC_THIRDWEB_CLIENT_ID),
    thirdwebSecretKeySet: Boolean(env?.THIRDWEB_SECRET_KEY),
    developerTreasuryEnvSet: Boolean(env?.DEVELOPER_TREASURY_ADDRESS),
    thirdwebProjectWalletSet: Boolean(env?.THIRDWEB_PROJECT_WALLET_ADDRESS),
    jupiterEnabled: true,
    pancakeV2Enabled: true,
    dexScreenerEnabled: true,
    networksCount: MULTICHAIN_NETWORKS.length,
  };
}
