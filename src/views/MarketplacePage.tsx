import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Search,
  Star,
  ArrowUpRight,
  ArrowDownRight,
  ArrowUpDown,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  RefreshCw,
  X,
  Wallet,
  ShieldAlert,
  Video,
  CheckCircle2,
  Clock,
  XCircle,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CommunityActionStrip } from '../components/CommunityLinks';
import { useAuth } from '../context/AuthContext';
import type { TokenMarketItem, TokenHolding, DiscoveredTokenResult } from '../types';
import { formatBnb, formatUsd, formatCompactUsd, formatTokenQty, shortAddress } from '../utils/format';
import {
  NATIVE_BNB_CONTRACT,
  executePancakeSwapBnbToToken,
  executePancakeSwapTokenToBnb,
  executePancakeSwapTokenToToken,
  formatWalletProviderName,
  getErc20Balance,
  sendBnbTransfer,
  waitForTransactionConfirmation,
} from '../utils/web3Wallet';
import { fetchWithTimeout } from '../utils/http';

const CATEGORIES = [
  'All',
  'Layer 1',
  'Stablecoin',
  'DeFi / DEX',
  'Wrapped Assets',
  'Infrastructure',
  'Payments',
  'Community',
  'Community BEP-20',
];

const SLIPPAGE_PRESETS = [0.5, 1, 2, 5];

const MarketplaceInner: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    publicConfig,
    authFetch,
    walletAddress,
    walletChainId,
    walletProviderType,
    onChainBnb,
    walletTokenBalances,
    web3Env,
    connectingWallet,
    connectWallet,
    switchWalletToBsc,
    fetchWalletBalance,
    refreshWalletTokenBalances,
  } = useAuth();

  const [tokens, setTokens] = useState<TokenMarketItem[]>([]);
  const [watchlistIds, setWatchlistIds] = useState<string[]>([]);
  const [holdings, setHoldings] = useState<TokenHolding[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [bnbUsd, setBnbUsd] = useState<number>(615);
  const [marketUnavailable, setMarketUnavailable] = useState<boolean>(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [gasSwapBnb, setGasSwapBnb] = useState<number>(0.000165);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [category, setCategory] = useState<string>('All');
  const [watchlistOnly, setWatchlistOnly] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'markets' | 'history'>('markets');
  const [retryingOrderId, setRetryingOrderId] = useState<string | null>(null);

  // Automatic BEP-20 Token Discovery State
  const [discoverInput, setDiscoverInput] = useState<string>('');
  const [discovering, setDiscovering] = useState<boolean>(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoveredResult, setDiscoveredResult] = useState<{
    discovered: DiscoveredTokenResult;
    token: TokenMarketItem | null;
  } | null>(null);

  // Universal Swap Studio State (BNB <-> Token, TokenA <-> TokenB)
  const [swapOpen, setSwapOpen] = useState<boolean>(true);
  const [fromAssetKey, setSwapFromKey] = useState<string>(NATIVE_BNB_CONTRACT);
  const [toAssetKey, setSwapToKey] = useState<string>('');
  const [swapAmountIn, setSwapAmountIn] = useState<string>('0.05');
  const [swapSlippage, setSwapSlippage] = useState<number>(2);
  const [swapMode, setSwapMode] = useState<'pancakeswap_v2' | 'platform_balance'>('pancakeswap_v2');
  const [swapQuote, setSwapQuote] = useState<any>(null);
  const [swapQuoting, setSwapQuoting] = useState<boolean>(false);
  const [swapStageText, setSwapStageText] = useState<string | null>(null);
  const [swapSubmitting, setSwapSubmitting] = useState<boolean>(false);
  const [swapConfirmOpen, setSwapConfirmOpen] = useState<boolean>(false);
  const [swapFeedback, setSwapFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Per-row Buy/Sell Modal State
  const [tradeToken, setTradeToken] = useState<TokenMarketItem | null>(null);
  const [tradeSide, setTradeSide] = useState<'buy' | 'sell'>('buy');
  const [executionMode, setExecutionMode] = useState<'pancakeswap_v2' | 'platform_balance'>('pancakeswap_v2');
  const [bnbInput, setBnbInput] = useState<string>('0.05');
  const [sellTokenQty, setSellTokenQty] = useState<string>('1');
  const [walletTokenBalance, setWalletTokenBalance] = useState<number>(0);
  const [slippagePct, setSlippagePct] = useState<number>(2);
  const [confirmStep, setConfirmStep] = useState<boolean>(false);
  const [quoteData, setQuoteData] = useState<any>(null);
  const [quoting, setQuoting] = useState<boolean>(false);
  const [submittingTrade, setSubmittingTrade] = useState<boolean>(false);
  const [tradeMessage, setTradeMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const tradeFetch = useCallback(
    (url: string, init?: RequestInit) =>
      firebaseUser ? authFetch(url, init) : fetchWithTimeout(url, init, 15000),
    [firebaseUser, authFetch]
  );

  const walletAddrRef = React.useRef<string | null>(walletAddress);
  walletAddrRef.current = walletAddress;

  const activateBuyBnbPreset = useCallback(
    (preferredSymbolOrAddr?: string, customTokens?: TokenMarketItem[]) => {
      const list = customTokens || tokens;
      if (list.length === 0) return;

      let chosenFrom: TokenMarketItem | undefined;
      if (preferredSymbolOrAddr) {
        const key = preferredSymbolOrAddr.trim().toLowerCase();
        chosenFrom = list.find(
          (t) =>
            t.contract_address.toLowerCase() === key ||
            t.symbol.toLowerCase() === key
        );
      }
      if (!chosenFrom) {
        const funded = walletTokenBalances.find(
          (b) => b.contractAddress !== NATIVE_BNB_CONTRACT && b.balance > 0
        );
        if (funded) {
          chosenFrom = list.find(
            (t) => t.contract_address.toLowerCase() === funded.contractAddress.toLowerCase()
          );
        }
      }
      if (!chosenFrom) {
        chosenFrom =
          list.find((t) => t.symbol.toUpperCase() === 'USDT') ||
          list.find((t) => t.symbol.toUpperCase() === 'USDC') ||
          list.find((t) => t.symbol.toUpperCase() === 'WBNB') ||
          list[0];
      }

      if (chosenFrom) {
        setSwapOpen(true);
        setSwapFromKey(chosenFrom.contract_address);
        setSwapToKey(NATIVE_BNB_CONTRACT);
        const symUp = chosenFrom.symbol.toUpperCase();
        if (['USDT', 'USDC', 'FDUSD', 'BUSD'].includes(symUp)) {
          setSwapAmountIn('25');
        } else if (symUp === 'WBNB' || symUp === 'ETH' || symUp === 'BTCB') {
          setSwapAmountIn('0.05');
        } else {
          setSwapAmountIn('1');
        }
        setSwapConfirmOpen(false);
        setSwapFeedback(null);
      }
    },
    [tokens, walletTokenBalances]
  );

  const loadMarkets = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ _: String(Date.now()) });
      if (walletAddrRef.current) qs.set('walletAddress', walletAddrRef.current);
      const url = `/api/tokens?${qs.toString()}`;
      const res = await (firebaseUser
        ? authFetch(url, { cache: 'no-store' })
        : fetchWithTimeout(url, { cache: 'no-store' }, 12000));
      const data = await res.json().catch(() => null);
      if (data?.success) {
        const loadedTokens: TokenMarketItem[] = data.tokens || [];
        setTokens(loadedTokens);
        setWatchlistIds(data.watchlistIds || []);
        setHoldings(data.holdings || []);
        setOrders(data.orders || []);
        setBnbUsd(Number(data.bnbUsd || 0));
        setMarketUnavailable(Boolean(data.marketDataUnavailable || data.priceSource === 'unavailable'));
        setMarketError(data.marketError || null);
        if (data.gasEstimate?.swapEstimateBnb) setGasSwapBnb(Number(data.gasEstimate.swapEstimateBnb));

        const params =
          typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const actionParam = params?.get('action') || '';
        const buyParam = (params?.get('buy') || '').toUpperCase();
        const fromParam = params?.get('from') || '';

        if (actionParam === 'buy-bnb' || buyParam === 'BNB') {
          const payTok =
            loadedTokens.find(
              (t) =>
                fromParam &&
                (t.symbol.toUpperCase() === fromParam.toUpperCase() ||
                  t.contract_address.toLowerCase() === fromParam.toLowerCase())
            ) ||
            loadedTokens.find((t) => t.symbol.toUpperCase() === 'USDT') ||
            loadedTokens.find((t) => t.symbol.toUpperCase() === 'USDC') ||
            loadedTokens[0];
          if (payTok) {
            setSwapFromKey(payTok.contract_address);
            setSwapToKey(NATIVE_BNB_CONTRACT);
            setSwapAmountIn(
              ['USDT', 'USDC', 'FDUSD', 'BUSD'].includes(payTok.symbol.toUpperCase()) ? '25' : '0.05'
            );
          }
        } else if (loadedTokens.length > 0) {
          setSwapToKey((prev) => {
            if (prev) return prev;
            const defaultTarget =
              loadedTokens.find((t) => t.symbol.toUpperCase() === 'CAKE') ||
              loadedTokens.find((t) => t.symbol.toUpperCase() === 'USDT') ||
              loadedTokens[0];
            return defaultTarget ? defaultTarget.contract_address : prev;
          });
        }
      } else {
        setMarketError(data?.error || 'Could not load BEP-20 markets.');
      }
    } catch {
      setMarketError('Network timeout loading marketplace tokens. Please refresh.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, authFetch]);

  useEffect(() => {
    loadMarkets();
  }, [loadMarkets]);

  // Swap Mode auto-selection based on wallet or login state
  useEffect(() => {
    if (walletAddress) {
      setSwapMode('pancakeswap_v2');
    } else if (firebaseUser) {
      setSwapMode('platform_balance');
    }
  }, [walletAddress, firebaseUser]);

  // Helper to resolve wallet/platform balance for any asset key ('native' or contract address)
  const getAssetBalance = useCallback(
    (assetKey: string, mode: 'pancakeswap_v2' | 'platform_balance'): number => {
      const clean = String(assetKey || '').toLowerCase();
      if (!clean) return 0;
      if (clean === NATIVE_BNB_CONTRACT || clean === 'bnb') {
        return mode === 'platform_balance' ? Number(userProfile?.bnb_balance ?? 0) : Number(onChainBnb || 0);
      }
      if (mode === 'platform_balance') {
        const h = holdings.find((item) => item.contract_address.toLowerCase() === clean);
        return Number(h?.balance || 0);
      }
      const wb = walletTokenBalances.find((item) => item.contractAddress.toLowerCase() === clean);
      return Number(wb?.balance || 0);
    },
    [onChainBnb, userProfile?.bnb_balance, holdings, walletTokenBalances]
  );

  const swapAssets = useMemo(() => {
    const base = [
      {
        key: NATIVE_BNB_CONTRACT,
        id: 'tok_bnb_native_coin',
        symbol: 'BNB',
        name: 'BNB (Native BSC)',
        contract_address: NATIVE_BNB_CONTRACT,
        decimals: 18,
      },
      ...tokens.map((t) => ({
        key: t.contract_address,
        id: t.id,
        symbol: t.symbol,
        name: t.name,
        contract_address: t.contract_address,
        decimals: t.decimals,
      })),
    ];
    return base;
  }, [tokens]);

  const fromAsset = useMemo(
    () =>
      swapAssets.find((a) => a.key.toLowerCase() === fromAssetKey.toLowerCase()) ||
      swapAssets[0],
    [swapAssets, fromAssetKey]
  );
  const toAsset = useMemo(
    () =>
      swapAssets.find((a) => a.key.toLowerCase() === toAssetKey.toLowerCase()) ||
      swapAssets[1] ||
      swapAssets[0],
    [swapAssets, toAssetKey]
  );

  // Live two-token Swap Quote
  useEffect(() => {
    if (!fromAsset || !toAsset) return;
    if (fromAsset.key.toLowerCase() === toAsset.key.toLowerCase()) {
      setSwapQuote(null);
      return;
    }
    const amt = Number(swapAmountIn);
    if (!Number.isFinite(amt) || amt <= 0) {
      setSwapQuote(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSwapQuoting(true);
      try {
        const res = await fetchWithTimeout(
          '/api/tokens/quote',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              fromToken: fromAsset.key,
              toToken: toAsset.key,
              amountIn: amt,
              slippagePct: swapSlippage,
              executionMode: swapMode,
              walletAddress: walletAddress || undefined,
            }),
          },
          10000
        );
        if (controller.signal.aborted) return;
        const data = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (data?.success) {
          setSwapQuote(data);
        } else {
          setSwapQuote(data ? { dexRoutingAvailable: false, quoteError: data.error || 'Unable to compute swap quote.' } : null);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSwapQuote({ dexRoutingAvailable: false, quoteError: 'Quote request timed out. Try again.' });
        }
      } finally {
        if (!controller.signal.aborted) {
          setSwapQuoting(false);
        }
      }
    }, 260);
    return () => {
      clearTimeout(timer);
      controller.abort();
      setSwapQuoting(false);
    };
  }, [fromAsset, toAsset, swapAmountIn, swapSlippage, swapMode, walletAddress]);

  const handleDiscoverContract = async (explicitAddress?: string) => {
    const raw = (explicitAddress ?? discoverInput).trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(raw)) {
      setDiscoverError('Enter a valid BSC BEP-20 contract address (0x followed by 40 hex characters).');
      return;
    }
    setDiscoverError(null);
    setDiscoveredResult(null);
    setDiscovering(true);
    try {
      const res = await fetchWithTimeout(
        '/api/tokens/discover',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contractAddress: raw }),
        },
        15000
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setDiscoverError(data?.error || 'Could not verify BEP-20 smart contract on BNB Smart Chain.');
        return;
      }
      setDiscoveredResult({
        discovered: data.discovered,
        token: data.token || null,
      });
      setDiscoverInput(data.discovered.contractAddress);
      await loadMarkets();
      if (walletAddress) {
        await refreshWalletTokenBalances(walletAddress);
      }
    } catch {
      setDiscoverError('Network error while inspecting BEP-20 smart contract.');
    } finally {
      setDiscovering(false);
    }
  };

  const handleFlipSwapDirection = () => {
    const prevFrom = fromAssetKey;
    const prevTo = toAssetKey;
    if (!prevFrom || !prevTo) return;
    setSwapFromKey(prevTo);
    setSwapToKey(prevFrom);
    setSwapConfirmOpen(false);
    setSwapFeedback(null);
  };

  const handleExecuteUniversalSwap = async () => {
    if (!fromAsset || !toAsset) return;
    const amt = Number(swapAmountIn);
    if (!Number.isFinite(amt) || amt <= 0) {
      setSwapFeedback({ ok: false, text: 'Enter a valid swap amount greater than 0.' });
      return;
    }
    if (fromAsset.key.toLowerCase() === toAsset.key.toLowerCase()) {
      setSwapFeedback({ ok: false, text: 'Select two different tokens to swap.' });
      return;
    }
    if (swapMode === 'platform_balance' && !firebaseUser) {
      window.location.href = '/login';
      return;
    }

    setSwapFeedback(null);
    setSwapStageText(null);
    setSwapSubmitting(true);

    try {
      if (swapMode === 'platform_balance') {
        const res = await authFetch('/api/tokens/swap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fromToken: fromAsset.key,
            toToken: toAsset.key,
            amountIn: amt,
            slippagePct: swapSlippage,
            executionMode: 'platform_balance',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || 'Could not settle platform ledger swap.');
        }
        setSwapFeedback({
          ok: true,
          text: `Swapped ${amt} ${fromAsset.symbol} -> ${formatTokenQty(
            data.order.received_amount ?? data.order.token_amount,
            toAsset.symbol
          )} (${data.order.reference}).`,
        });
        setSwapConfirmOpen(false);
        await Promise.all([loadMarkets(), fetchWalletBalance()]);
      } else {
        let activeFrom = walletAddress;
        if (!activeFrom) {
          const connected = await connectWallet('injected').catch(() => null);
          if (!connected) {
            throw new Error(
              'Connect MetaMask, Trust Wallet, Binance Web3 Wallet, OKX, or WalletConnect first to swap on PancakeSwap V2.'
            );
          }
          activeFrom = connected;
        }
        if (walletChainId && walletChainId !== 56) {
          await switchWalletToBsc();
        }
        if (!swapQuote?.dexRoutingAvailable) {
          throw new Error(
            'No active PancakeSwap V2 liquidity route was found for this pair. Verify pair liquidity or trade via BNB.'
          );
        }

        const txHash = await executePancakeSwapTokenToToken({
          from: activeFrom,
          fromTokenAddress: fromAsset.contract_address,
          toTokenAddress: toAsset.contract_address,
          amountIn: amt,
          minOut: Number(swapQuote.minOut || 0),
          fromDecimals: fromAsset.decimals,
          toDecimals: toAsset.decimals,
          path: Array.isArray(swapQuote.routePath) ? swapQuote.routePath : undefined,
          onStatus: (stage) => {
            if (stage === 'checking_allowance') setSwapStageText(`Checking ${fromAsset.symbol} router allowance...`);
            else if (stage === 'approving') setSwapStageText(`Approve ${fromAsset.symbol} spending in your wallet...`);
            else if (stage === 'confirming_approve') setSwapStageText('Waiting for ERC-20 approval confirmation on BSC...');
            else if (stage === 'swapping') setSwapStageText('Confirm PancakeSwap V2 swap transaction in your wallet...');
            else if (stage === 'submitted') setSwapStageText('Swap broadcast to BNB Smart Chain. Verifying receipt...');
          },
        });

        setSwapStageText(`Transaction ${shortAddress(txHash)} broadcast. Waiting for BSC confirmation...`);
        await waitForTransactionConfirmation(txHash);

        const verifyRes = await tradeFetch('/api/tokens/swap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fromToken: fromAsset.key,
            toToken: toAsset.key,
            amountIn: amt,
            expectedOut: Number(swapQuote.estimatedOut || 0),
            txHash,
            slippagePct: swapSlippage,
            priceImpactPct: Number(swapQuote.priceImpactPct || 0),
            routePath: swapQuote.routePath,
            executionMode: 'pancakeswap_v2',
            walletAddress: activeFrom,
          }),
        });
        const verifyJson = await verifyRes.json().catch(() => ({}));
        if (verifyRes.status === 202 || verifyJson?.pending) {
          setSwapFeedback({
            ok: true,
            text: `Swap broadcast (${shortAddress(txHash)}) and awaiting BSC block confirmations. Check Order History to retry verification.`,
          });
          setSwapConfirmOpen(false);
          await loadMarkets();
        } else if (!verifyRes.ok || !verifyJson?.success) {
          await loadMarkets();
          throw new Error(verifyJson?.error || 'On-chain swap verification failed.');
        } else {
          setSwapFeedback({
            ok: true,
            text: `Verified on-chain! Swapped ${formatTokenQty(
              verifyJson.order.sold_amount,
              fromAsset.symbol
            )} -> ${formatTokenQty(verifyJson.order.received_amount, toAsset.symbol)} (${verifyJson.order.reference}).`,
          });
          setSwapConfirmOpen(false);
          await Promise.all([
            loadMarkets(),
            fetchWalletBalance(),
            refreshWalletTokenBalances(activeFrom),
          ]);
        }
      }
    } catch (err: any) {
      setSwapFeedback({ ok: false, text: err?.message || 'Swap transaction cancelled or failed.' });
    } finally {
      setSwapStageText(null);
      setSwapSubmitting(false);
    }
  };

  const filteredTokens = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tokens.filter((t) => {
      if (watchlistOnly && !watchlistIds.includes(t.id)) return false;
      if (category !== 'All' && t.category !== category) return false;
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !t.symbol.toLowerCase().includes(q) &&
        !t.contract_address.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tokens, search, category, watchlistOnly, watchlistIds]);

  const searchLooksLikeContract = /^0x[a-fA-F0-9]{40}$/.test(search.trim());

  const openTradeModal = (token: TokenMarketItem, side: 'buy' | 'sell') => {
    setTradeToken(token);
    setTradeSide(side);
    setTradeMessage(null);
    setQuoteData(null);
    setConfirmStep(false);
    setWalletTokenBalance(0);
    setExecutionMode(walletAddress ? 'pancakeswap_v2' : 'platform_balance');
    if (side === 'buy') {
      setBnbInput('0.05');
    } else {
      const held = holdings.find((h) => h.contract_address.toLowerCase() === token.contract_address.toLowerCase());
      const walletHeld = walletTokenBalances.find(
        (b) => b.contractAddress.toLowerCase() === token.contract_address.toLowerCase()
      );
      const qtyVal = walletAddress ? walletHeld?.balance ?? held?.balance ?? 0 : held?.balance ?? 0;
      setSellTokenQty(String(qtyVal));
    }
  };

  useEffect(() => {
    if (!tradeToken || !walletAddress) {
      setWalletTokenBalance(0);
      return;
    }
    let cancelled = false;
    getErc20Balance(tradeToken.contract_address, walletAddress, tradeToken.decimals)
      .then((bal) => {
        if (!cancelled) setWalletTokenBalance(bal);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tradeToken, walletAddress]);

  useEffect(() => {
    if (!tradeToken) return;
    const controller = new AbortController();
    if (tradeSide === 'buy') {
      const amt = Number(bnbInput);
      if (!Number.isFinite(amt) || amt <= 0) {
        setQuoteData(null);
        return;
      }
      const timer = setTimeout(async () => {
        setQuoting(true);
        try {
          const res = await fetchWithTimeout(
            '/api/tokens/quote',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                tokenId: tradeToken.id,
                bnbAmount: amt,
                side: 'buy',
                slippagePct,
                executionMode,
              }),
            },
            10000
          );
          if (controller.signal.aborted) return;
          const data = await res.json().catch(() => null);
          if (!controller.signal.aborted && data?.success) setQuoteData(data);
        } catch {
          // Ignore aborted/timed-out preview quote
        } finally {
          if (!controller.signal.aborted) setQuoting(false);
        }
      }, 240);
      return () => {
        clearTimeout(timer);
        controller.abort();
        setQuoting(false);
      };
    } else {
      const qty = Number(sellTokenQty);
      if (!Number.isFinite(qty) || qty <= 0) {
        setQuoteData(null);
        return;
      }
      const timer = setTimeout(async () => {
        setQuoting(true);
        try {
          const res = await fetchWithTimeout(
            '/api/tokens/quote',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                tokenId: tradeToken.id,
                tokenAmount: qty,
                side: 'sell',
                slippagePct,
                executionMode,
              }),
            },
            10000
          );
          if (controller.signal.aborted) return;
          const data = await res.json().catch(() => null);
          if (!controller.signal.aborted && data?.success) setQuoteData(data);
        } catch {
          // Ignore aborted/timed-out preview quote
        } finally {
          if (!controller.signal.aborted) setQuoting(false);
        }
      }, 240);
      return () => {
        clearTimeout(timer);
        controller.abort();
        setQuoting(false);
      };
    }
  }, [tradeToken, tradeSide, bnbInput, sellTokenQty, slippagePct, executionMode]);

  const handleToggleWatchlist = async (tokenId: string) => {
    if (!firebaseUser) {
      window.location.href = '/login';
      return;
    }
    try {
      const res = await authFetch('/api/tokens/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tokenId }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setWatchlistIds((prev) =>
          data.watched ? Array.from(new Set([...prev, tokenId])) : prev.filter((id) => id !== tokenId)
        );
      }
    } catch {}
  };

  const recordPendingOnChain = async (params: {
    tokenId: string;
    side: 'buy' | 'sell';
    txHash: string;
    bnbAmount: number;
    tokenAmount: number;
  }) => {
    await tradeFetch('/api/tokens/pending', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tokenId: params.tokenId,
        side: params.side,
        txHash: params.txHash,
        bnbAmount: params.bnbAmount,
        tokenAmount: params.tokenAmount,
        slippagePct,
        walletAddress: walletAddress || undefined,
      }),
    }).catch(() => null);
  };

  const handleRetryVerifyOrder = async (order: any) => {
    if (!order?.tx_hash || !order?.token_id) return;
    setRetryingOrderId(order.id);
    try {
      const endpoint =
        order.order_side === 'swap'
          ? '/api/tokens/swap'
          : order.order_side === 'sell'
          ? '/api/tokens/sell'
          : '/api/tokens/buy';
      await tradeFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tokenId: order.token_id,
          fromToken: order.token_sold || 'BNB',
          toToken: order.token_purchased || order.token_symbol,
          amountIn: Number(order.bnb_amount || order.token_amount || 0),
          txHash: order.tx_hash,
          bnbAmount: Number(order.bnb_amount || 0),
          tokenAmount: Number(order.token_amount || 0),
          slippagePct: Number(order.slippage_pct || 2),
          executionMode: 'pancakeswap_v2',
          walletAddress: walletAddress || undefined,
        }),
      });
      await Promise.all([loadMarkets(), fetchWalletBalance(), refreshWalletTokenBalances()]);
    } catch {
      // Keep UI responsive
    } finally {
      setRetryingOrderId(null);
    }
  };

  const handleExecuteTrade = async () => {
    if (!tradeToken) return;
    if (executionMode === 'platform_balance' && !firebaseUser) {
      window.location.href = '/login';
      return;
    }

    setTradeMessage(null);
    setSubmittingTrade(true);

    try {
      if (tradeSide === 'buy') {
        const bnbAmt = Number(bnbInput);
        if (!Number.isFinite(bnbAmt) || bnbAmt <= 0) {
          setTradeMessage({ ok: false, text: 'Enter a valid BNB purchase amount.' });
          setSubmittingTrade(false);
          return;
        }

        if (executionMode === 'platform_balance') {
          const res = await authFetch('/api/tokens/buy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tokenId: tradeToken.id,
              bnbAmount: bnbAmt,
              slippagePct,
              executionMode: 'platform_balance',
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.success) {
            setTradeMessage({ ok: false, text: data?.error || 'Could not settle purchase.' });
          } else {
            setTradeMessage({
              ok: true,
              text: `Acquired ${formatTokenQty(data.order.token_amount, tradeToken.symbol)} (${data.order.reference}).`,
            });
            setConfirmStep(false);
            await Promise.all([loadMarkets(), fetchWalletBalance()]);
          }
        } else {
          let activeFrom = walletAddress;
          if (!activeFrom) {
            const connectedAddr = await connectWallet('injected');
            if (!connectedAddr) {
              setTradeMessage({
                ok: false,
                text: 'Connect MetaMask, Trust Wallet, Binance Web3, OKX, or WalletConnect first to execute on-chain.',
              });
              setSubmittingTrade(false);
              return;
            }
            activeFrom = connectedAddr;
          }

          let txHash = '';
          if (quoteData?.dexRoutingAvailable) {
            txHash = await executePancakeSwapBnbToToken({
              from: activeFrom,
              tokenAddress: tradeToken.contract_address,
              amountBnb: bnbAmt,
              minTokensOut: Number(quoteData?.minTokensOut || 0),
              tokenDecimals: tradeToken.decimals,
              path: Array.isArray(quoteData?.pancakePath) ? quoteData.pancakePath : undefined,
              onStatus: (stage) => {
                if (stage === 'swapping') {
                  setTradeMessage({ ok: true, text: 'Confirm BNB swap transaction in your wallet...' });
                }
              },
            });
          } else if (publicConfig.receivingWallet) {
            txHash = await sendBnbTransfer({
              from: activeFrom,
              to: publicConfig.receivingWallet,
              amountBnb: bnbAmt,
            });
          } else {
            throw new Error(
              'No PancakeSwap liquidity pool is active for this token and treasury wallet is unset. Use Platform BNB Balance mode instead.'
            );
          }

          setTradeMessage({
            ok: true,
            text: `Transaction broadcast (${shortAddress(txHash)}). Waiting for BSC confirmation...`,
          });

          await recordPendingOnChain({
            tokenId: tradeToken.id,
            side: 'buy',
            txHash,
            bnbAmount: bnbAmt,
            tokenAmount: Number(quoteData?.estimatedTokens || 0),
          });

          await waitForTransactionConfirmation(txHash);
          const verifyRes = await tradeFetch('/api/tokens/buy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tokenId: tradeToken.id,
              txHash,
              bnbAmount: bnbAmt,
              slippagePct,
              executionMode: 'pancakeswap_v2',
              walletAddress: activeFrom,
            }),
          });
          const verifyJson = await verifyRes.json().catch(() => ({}));
          if (verifyRes.status === 202 || verifyJson?.pending) {
            setTradeMessage({
              ok: true,
              text: 'Transaction submitted and awaiting required BSC confirmations. Check Order History to retry verification.',
            });
            setConfirmStep(false);
            await loadMarkets();
          } else if (!verifyRes.ok || !verifyJson?.success) {
            setTradeMessage({ ok: false, text: verifyJson?.error || 'On-chain buy verification failed.' });
            await loadMarkets();
          } else {
            setTradeMessage({
              ok: true,
              text: `On-chain purchase verified! Received ${formatTokenQty(verifyJson.order.token_amount, tradeToken.symbol)}.`,
            });
            setConfirmStep(false);
            await Promise.all([loadMarkets(), fetchWalletBalance(), refreshWalletTokenBalances(activeFrom)]);
          }
        }
      } else {
        const qty = Number(sellTokenQty);
        if (!Number.isFinite(qty) || qty <= 0) {
          setTradeMessage({ ok: false, text: 'Enter a valid token quantity to sell.' });
          setSubmittingTrade(false);
          return;
        }

        if (executionMode === 'platform_balance') {
          const res = await authFetch('/api/tokens/sell', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tokenId: tradeToken.id,
              tokenAmount: qty,
              slippagePct,
              executionMode: 'platform_balance',
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.success) {
            setTradeMessage({ ok: false, text: data?.error || 'Could not settle token sale.' });
          } else {
            setTradeMessage({
              ok: true,
              text: `Sold ${formatTokenQty(qty, tradeToken.symbol)} for ${formatBnb(data.order.net_bnb)} net proceeds.`,
            });
            setConfirmStep(false);
            await Promise.all([loadMarkets(), fetchWalletBalance()]);
          }
        } else {
          let activeFrom = walletAddress;
          if (!activeFrom) {
            const connectedAddr = await connectWallet('injected');
            if (!connectedAddr) {
              setTradeMessage({
                ok: false,
                text: 'Connect MetaMask, Trust Wallet, Binance Web3, OKX, or WalletConnect first to swap on PancakeSwap V2.',
              });
              setSubmittingTrade(false);
              return;
            }
            activeFrom = connectedAddr;
          }
          if (!quoteData?.dexRoutingAvailable) {
            throw new Error(
              'Direct PancakeSwap V2 sell pool is unavailable for this token. Use Platform Balance mode if you hold tokens in your account ledger.'
            );
          }

          setTradeMessage({
            ok: true,
            text: `Approve ${tradeToken.symbol} allowance if prompted, then confirm swap in your wallet...`,
          });

          const txHash = await executePancakeSwapTokenToBnb({
            from: activeFrom,
            tokenAddress: tradeToken.contract_address,
            amountTokens: qty,
            minBnbOut: Number(quoteData?.minBnbOut || 0),
            tokenDecimals: tradeToken.decimals,
            path: Array.isArray(quoteData?.pancakePath) ? quoteData.pancakePath : undefined,
            onStatus: (stage) => {
              if (stage === 'approving') {
                setTradeMessage({ ok: true, text: `Approve ${tradeToken.symbol} allowance in your wallet...` });
              } else if (stage === 'confirming_approve') {
                setTradeMessage({ ok: true, text: 'Waiting for ERC-20 approval confirmation on BSC...' });
              } else if (stage === 'swapping') {
                setTradeMessage({ ok: true, text: `Confirm ${tradeToken.symbol} → BNB swap in your wallet...` });
              }
            },
          });

          setTradeMessage({
            ok: true,
            text: `DEX sell broadcast (${shortAddress(txHash)}). Verifying on BNB Smart Chain...`,
          });

          await recordPendingOnChain({
            tokenId: tradeToken.id,
            side: 'sell',
            txHash,
            bnbAmount: Number(quoteData?.estimatedBnb || 0),
            tokenAmount: qty,
          });

          await waitForTransactionConfirmation(txHash);
          const verifyRes = await tradeFetch('/api/tokens/sell', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tokenId: tradeToken.id,
              tokenAmount: qty,
              bnbAmount: Number(quoteData?.estimatedBnb || 0),
              txHash,
              slippagePct,
              executionMode: 'pancakeswap_v2',
              walletAddress: activeFrom,
            }),
          });
          const verifyJson = await verifyRes.json().catch(() => ({}));
          if (verifyRes.status === 202 || verifyJson?.pending) {
            setTradeMessage({
              ok: true,
              text: 'Sell swap broadcast and awaiting BSC confirmations. You can retry verification in Order History.',
            });
            setConfirmStep(false);
            await loadMarkets();
          } else if (!verifyRes.ok || !verifyJson?.success) {
            setTradeMessage({ ok: false, text: verifyJson?.error || 'On-chain DEX sell verification failed.' });
            await loadMarkets();
          } else {
            setTradeMessage({
              ok: true,
              text: `DEX sell verified! Swapped ${formatTokenQty(verifyJson.order.token_amount, tradeToken.symbol)} for ${formatBnb(verifyJson.order.bnb_amount)}.`,
            });
            setConfirmStep(false);
            await Promise.all([loadMarkets(), fetchWalletBalance(), refreshWalletTokenBalances(activeFrom)]);
          }
        }
      }
    } catch (err: any) {
      setTradeMessage({ ok: false, text: err?.message || 'Transaction cancelled or failed.' });
    } finally {
      setSubmittingTrade(false);
    }
  };

  const fromBal = getAssetBalance(fromAssetKey, swapMode);
  const toBal = getAssetBalance(toAssetKey, swapMode);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            BEP-20 Decentralized Marketplace &amp; Swap
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            BNB Smart Chain Mainnet (56) ·{' '}
            {marketUnavailable || bnbUsd <= 0 ? 'Market feed unavailable' : `${formatUsd(bnbUsd)} / BNB`} · Est. swap gas{' '}
            {formatBnb(gasSwapBnb)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => activateBuyBnbPreset()}
            className="px-3.5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold transition-colors"
          >
            Buy BNB
          </button>
          <button
            type="button"
            onClick={() => setSwapOpen((v) => !v)}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors ${
              swapOpen
                ? 'bg-[#2563EB] border-[#2563EB] text-white'
                : 'bg-[#0D1424] border-slate-800 text-slate-200 hover:border-slate-700'
            }`}
          >
            {swapOpen ? 'Hide Swap Studio' : 'Open Swap Studio'}
          </button>
          <div className="flex items-center gap-1 p-1 bg-[#0D1424] border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('markets')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'markets' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-slate-300 hover:text-white'
              }`}
            >
              Token Markets
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'history' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-slate-300 hover:text-white'
              }`}
            >
              Order History ({orders.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              loadMarkets();
              if (walletAddress) refreshWalletTokenBalances(walletAddress);
            }}
            className="p-2 rounded-lg border border-slate-800 bg-[#0D1424] text-slate-300 hover:text-white"
            aria-label="Refresh market prices"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {marketUnavailable && (
        <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200">
          <span>
            {marketError ||
              'Live public market feeds and BSC price oracles are temporarily unavailable. No fabricated prices are shown.'}
          </span>
          <button
            type="button"
            onClick={() => loadMarkets()}
            className="px-3.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#070B14] font-bold shrink-0 self-start sm:self-auto"
          >
            Retry Market Feed
          </button>
        </div>
      )}

      {/* BEP-20 Swap Studio + Automatic Token Discovery Grid */}
      {swapOpen && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Two-Token Swap Desk */}
          <div className="lg:col-span-7 w-full min-w-0 bg-[#0D1424] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">BEP-20 Buy, Sell &amp; Swap Engine</h2>
                <p className="text-xs text-slate-400">
                  Swap BNB ⇄ Token or Token A ⇄ Token B directly on PancakeSwap V2 or via your Platform Ledger.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#070B14] border border-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setSwapMode('pancakeswap_v2');
                    setSwapConfirmOpen(false);
                  }}
                  className={`px-2.5 py-1 rounded font-semibold ${
                    swapMode === 'pancakeswap_v2' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Wallet DEX
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSwapMode('platform_balance');
                    setSwapConfirmOpen(false);
                  }}
                  className={`px-2.5 py-1 rounded font-semibold ${
                    swapMode === 'platform_balance' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Platform Ledger
                </button>
              </div>
            </div>

            {/* Quick Buy BNB & Popular Swap Presets */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-400 font-semibold mr-1">Quick Presets:</span>
              <button
                type="button"
                onClick={() => activateBuyBnbPreset('0x55d398326f99059fF775485246999027B3197955')}
                className="px-2.5 py-1 rounded-md bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[#FDE68A] font-semibold transition-colors"
              >
                Buy BNB with USDT
              </button>
              <button
                type="button"
                onClick={() => activateBuyBnbPreset('0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d')}
                className="px-2.5 py-1 rounded-md bg-[#2563EB]/15 hover:bg-[#2563EB]/25 border border-[#2563EB]/40 text-[#93C5FD] font-semibold transition-colors"
              >
                Buy BNB with USDC
              </button>
              <button
                type="button"
                onClick={() => activateBuyBnbPreset('0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c')}
                className="px-2.5 py-1 rounded-md bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold transition-colors"
              >
                Unwrap WBNB → BNB
              </button>
              <button
                type="button"
                onClick={() => {
                  setSwapOpen(true);
                  setSwapFromKey(NATIVE_BNB_CONTRACT);
                  setSwapToKey('0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82');
                  setSwapAmountIn('0.05');
                  setSwapConfirmOpen(false);
                  setSwapFeedback(null);
                }}
                className="px-2.5 py-1 rounded-md bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold transition-colors"
              >
                BNB → CAKE
              </button>
            </div>

            {/* Inline Web3 Wallet Strip */}
            {swapMode === 'pancakeswap_v2' && (
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-400">
                    {walletAddress ? (
                      <>
                        Connected ({formatWalletProviderName(walletProviderType)}):{' '}
                        <span className="font-mono text-emerald-400">{shortAddress(walletAddress)}</span>
                      </>
                    ) : (
                      'Connect MetaMask, Trust Wallet, Binance Web3, OKX, or WalletConnect to swap on-chain'
                    )}
                  </span>
                  {walletAddress && walletChainId !== 56 && (
                    <button
                      type="button"
                      onClick={() => switchWalletToBsc()}
                      className="px-2.5 py-1 rounded bg-amber-500/20 border border-amber-500/50 text-amber-200 font-semibold"
                    >
                      Switch to BSC (56)
                    </button>
                  )}
                </div>

                {!walletAddress && (
                  <div className="flex flex-wrap gap-1.5">
                    {web3Env.hasAnyInjected && (
                      <button
                        type="button"
                        disabled={connectingWallet}
                        onClick={() => connectWallet('injected')}
                        className="px-2.5 py-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Sparkles className="w-3 h-3" />
                        {web3Env.activeDAppName || 'Auto-Detect'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={connectingWallet}
                      onClick={() => connectWallet('metamask')}
                      className="px-2.5 py-1.5 rounded bg-[#D4AF37] text-[#070B14] text-[11px] font-bold"
                    >
                      MetaMask
                    </button>
                    <button
                      type="button"
                      disabled={connectingWallet}
                      onClick={() => connectWallet('trustwallet')}
                      className="px-2.5 py-1.5 rounded bg-[#111A2E] border border-[#38BDF8]/40 text-[#38BDF8] text-[11px] font-semibold"
                    >
                      Trust Wallet
                    </button>
                    <button
                      type="button"
                      disabled={connectingWallet}
                      onClick={() => connectWallet('binance')}
                      className="px-2.5 py-1.5 rounded bg-[#111A2E] border border-[#F3BA2F]/40 text-[#FDE68A] text-[11px] font-semibold"
                    >
                      Binance Web3
                    </button>
                    <button
                      type="button"
                      disabled={connectingWallet}
                      onClick={() => connectWallet('okx')}
                      className="px-2.5 py-1.5 rounded bg-[#111A2E] border border-slate-700 text-white text-[11px] font-semibold"
                    >
                      OKX Wallet
                    </button>
                    <button
                      type="button"
                      disabled={connectingWallet}
                      onClick={() => connectWallet('walletconnect')}
                      className="px-2.5 py-1.5 rounded bg-[#2563EB] text-white text-[11px] font-semibold"
                    >
                      WalletConnect
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Payment & Receiving Token Selectors */}
            <div className="space-y-2.5">
              <div className="p-3.5 rounded-xl bg-[#070B14] border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 font-semibold">From (Pay With)</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-slate-400">
                      Balance: {formatTokenQty(fromBal, fromAsset?.symbol || '')}
                    </span>
                    {fromBal > 0 && (
                      <div className="flex items-center gap-1">
                        {[0.25, 0.5, 1].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => {
                              const usable =
                                fromAssetKey === NATIVE_BNB_CONTRACT && pct === 1
                                  ? Math.max(0, fromBal - gasSwapBnb * 2)
                                  : fromBal * pct;
                              setSwapAmountIn(String(Math.floor(usable * 1e6) / 1e6));
                              setSwapConfirmOpen(false);
                            }}
                            className="px-1.5 py-0.5 rounded bg-[#111A2E] hover:bg-slate-800 text-[10px] font-mono text-[#FDE68A]"
                          >
                            {pct === 1 ? 'MAX' : `${pct * 100}%`}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <select
                    value={fromAssetKey}
                    onChange={(e) => {
                      setSwapFromKey(e.target.value);
                      setSwapConfirmOpen(false);
                    }}
                    className="w-32 sm:w-44 shrink-0 px-2.5 sm:px-3 py-2.5 rounded-lg bg-[#111A2E] border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-[#D4AF37]"
                  >
                    {swapAssets.map((a) => (
                      <option key={`from_${a.key}`} value={a.key}>
                        {a.symbol} — {a.name.slice(0, 18)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.0001"
                    value={swapAmountIn}
                    onChange={(e) => {
                      setSwapAmountIn(e.target.value);
                      setSwapConfirmOpen(false);
                    }}
                    placeholder="0.00"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0D1424] border border-slate-800 text-right font-mono tabular-nums text-base font-bold text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>

              <div className="flex justify-center -my-1.5 relative z-10">
                <button
                  type="button"
                  onClick={handleFlipSwapDirection}
                  aria-label="Flip swap direction"
                  className="p-2 rounded-full bg-[#111A2E] border border-slate-700 text-[#FDE68A] hover:border-[#D4AF37] transition-colors"
                >
                  <ArrowUpDown className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#070B14] border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 font-semibold">To (Receive Estimated)</span>
                  <span className="font-mono text-slate-400">
                    Balance: {formatTokenQty(toBal, toAsset?.symbol || '')}
                  </span>
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <select
                    value={toAssetKey}
                    onChange={(e) => {
                      setSwapToKey(e.target.value);
                      setSwapConfirmOpen(false);
                    }}
                    className="w-32 sm:w-44 shrink-0 px-2.5 sm:px-3 py-2.5 rounded-lg bg-[#111A2E] border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-[#2563EB]"
                  >
                    {swapAssets.map((a) => (
                      <option key={`to_${a.key}`} value={a.key}>
                        {a.symbol} — {a.name.slice(0, 18)}
                      </option>
                    ))}
                  </select>
                  <div className="flex-1 min-w-0 truncate px-3 py-2 rounded-lg bg-[#0D1424] border border-slate-800 text-right font-mono tabular-nums text-base font-bold text-[#FDE68A]">
                    {swapQuoting
                      ? 'Quoting...'
                      : swapQuote?.estimatedOut > 0
                      ? formatTokenQty(swapQuote.estimatedOut, toAsset?.symbol || '')
                      : '0'}
                  </div>
                </div>
              </div>
            </div>

            {/* Slippage Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-400 font-semibold">Slippage Tolerance</span>
              <div className="flex items-center gap-1.5">
                {SLIPPAGE_PRESETS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      setSwapSlippage(pct);
                      setSwapConfirmOpen(false);
                    }}
                    className={`px-2.5 py-1 rounded font-mono font-semibold border ${
                      swapSlippage === pct
                        ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#FDE68A]'
                        : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
                <input
                  type="number"
                  min="0.1"
                  max="15"
                  step="0.1"
                  value={swapSlippage}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 0.1 && v <= 15) setSwapSlippage(v);
                  }}
                  aria-label="Custom slippage percent"
                  className="w-16 px-2 py-1 rounded bg-[#070B14] border border-slate-800 font-mono text-right text-white"
                />
              </div>
            </div>

            {/* Swap Quote & Transparent Commission Disclosure */}
            <div className="p-3.5 rounded-xl bg-[#070B14] border border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Live Exchange Rate</span>
                <span className="font-mono text-white">
                  {swapQuote?.exchangeRate > 0 && fromAsset && toAsset
                    ? `1 ${fromAsset.symbol} = ${swapQuote.exchangeRate} ${toAsset.symbol}`
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Minimum Received ({swapSlippage}% slippage)</span>
                <span className="font-mono text-slate-200">
                  {swapQuote?.minOut > 0 ? formatTokenQty(swapQuote.minOut, toAsset?.symbol || '') : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Route &amp; Price Impact</span>
                <span className="font-mono text-emerald-400">
                  {swapQuote?.routeLabel || (swapMode === 'platform_balance' ? 'Platform Ledger' : 'PancakeSwap V2')}{' '}
                  {swapQuote ? `(${Number(swapQuote.priceImpactPct || 0).toFixed(2)}%)` : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">
                  {swapQuote?.commission?.chargesCommission
                    ? `Developer Commission (${swapQuote.commission.commissionPercent}%)`
                    : 'Developer Commission'}
                </span>
                <span className="font-mono text-[#FDE68A]">
                  {swapQuote?.commission?.chargesCommission
                    ? `${formatBnb(swapQuote.commission.commissionBnb)} (${formatUsd(swapQuote.commission.commissionUsd)})`
                    : '0.000000 BNB (DEX Direct)'}
                </span>
              </div>
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-500">Fee Basis &amp; Developer Wallet</span>
                <span className="font-mono text-slate-400 truncate max-w-[260px]" title={swapQuote?.commission?.feeBasis || ''}>
                  {swapQuote?.commission?.developerWallet
                    ? `${shortAddress(swapQuote.commission.developerWallet)} · ${swapQuote.commission.feeBasis}`
                    : publicConfig.receivingWallet
                    ? shortAddress(publicConfig.receivingWallet)
                    : 'Platform Treasury'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Estimated BSC Gas</span>
                <span className="font-mono text-slate-300">
                  {swapMode === 'pancakeswap_v2' ? formatBnb(gasSwapBnb) : '0.000000 BNB'}
                </span>
              </div>
            </div>

            {swapQuote && swapMode === 'pancakeswap_v2' && !swapQuote.dexRoutingAvailable && (
              <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  {swapQuote.quoteError ||
                    `No active PancakeSwap V2 liquidity route was found for ${fromAsset?.symbol || 'this token'} → ${toAsset?.symbol || 'target'}. Try another supported payment token like USDT, USDC, or WBNB.`}
                </span>
              </div>
            )}

            {swapStageText && (
              <div className="p-3 rounded-lg border border-[#38BDF8]/40 bg-[#2563EB]/10 text-[#38BDF8] text-xs font-medium flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>{swapStageText}</span>
              </div>
            )}

            {swapFeedback && (
              <div
                className={`p-3 rounded-lg border text-xs ${
                  swapFeedback.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                }`}
              >
                {swapFeedback.text}
              </div>
            )}

            {!swapConfirmOpen ? (
              <button
                type="button"
                disabled={
                  swapSubmitting ||
                  swapQuoting ||
                  !fromAsset ||
                  !toAsset ||
                  fromAsset.key.toLowerCase() === toAsset.key.toLowerCase() ||
                  Number(swapAmountIn) <= 0
                }
                onClick={() => {
                  if (swapMode === 'platform_balance' && !firebaseUser) {
                    window.location.href = '/login';
                    return;
                  }
                  setSwapConfirmOpen(true);
                }}
                className="w-full py-3 px-4 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-50 text-[#070B14] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <Wallet className="w-4 h-4" />
                <span>
                  Review Swap ({swapAmountIn || 0} {fromAsset?.symbol} → {toAsset?.symbol})
                </span>
              </button>
            ) : (
              <div className="p-3.5 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 space-y-2.5">
                <p className="text-xs font-bold text-[#FDE68A]">
                  Confirm {swapMode === 'platform_balance' ? 'Platform Ledger' : 'PancakeSwap V2'} Swap:{' '}
                  {swapAmountIn} {fromAsset?.symbol} →{' '}
                  {swapQuote?.estimatedOut > 0 ? formatTokenQty(swapQuote.estimatedOut, toAsset?.symbol || '') : toAsset?.symbol}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={swapSubmitting}
                    onClick={() => setSwapConfirmOpen(false)}
                    className="flex-1 py-2.5 rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={swapSubmitting}
                    onClick={handleExecuteUniversalSwap}
                    className="flex-1 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-60 text-[#070B14] text-xs font-bold"
                  >
                    {swapSubmitting ? 'Executing...' : 'Confirm & Swap Now'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Automatic BEP-20 Contract Discovery Card */}
          <div className="lg:col-span-5 w-full min-w-0 bg-[#0D1424] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white">Auto-Detect BEP-20 Smart Contract</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Paste any BNB Smart Chain token address (0x...) to read live bytecode metadata, decimals, PancakeSwap V2
                liquidity, and add it to the marketplace.
              </p>
            </div>

            <div className="flex gap-2 min-w-0">
              <input
                type="text"
                value={discoverInput}
                onChange={(e) => setDiscoverInput(e.target.value)}
                placeholder="0x... BEP-20 contract address"
                className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
              />
              <button
                type="button"
                disabled={discovering}
                onClick={() => handleDiscoverContract()}
                className="px-3.5 sm:px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap shrink-0"
              >
                {discovering ? 'Scanning...' : 'Detect Token'}
              </button>
            </div>

            {discoverError && (
              <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-200">
                {discoverError}
              </div>
            )}

            {discoveredResult && (
              <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-white">
                      {discoveredResult.discovered.name}{' '}
                      <span className="text-[#FDE68A]">({discoveredResult.discovered.symbol})</span>
                    </p>
                    <p className="font-mono text-[11px] text-slate-400 break-all">
                      {discoveredResult.discovered.contractAddress}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                      discoveredResult.discovered.hasLiquidity
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {discoveredResult.discovered.hasLiquidity ? 'DEX Pool Active' : 'No Active Pool'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2 rounded bg-[#0D1424] border border-slate-800">
                    <span className="text-slate-400 block">Decimals / Supply</span>
                    <span className="font-mono text-white">
                      {discoveredResult.discovered.decimals} · {discoveredResult.discovered.totalSupplyFormatted}
                    </span>
                  </div>
                  <div className="p-2 rounded bg-[#0D1424] border border-slate-800">
                    <span className="text-slate-400 block">Spot Price / Liquidity</span>
                    <span className="font-mono text-[#FDE68A]">
                      {discoveredResult.discovered.derivedPriceUsd > 0
                        ? formatUsd(discoveredResult.discovered.derivedPriceUsd)
                        : 'No quote'}{' '}
                      ·{' '}
                      {discoveredResult.discovered.liquidityUsd > 0
                        ? formatCompactUsd(discoveredResult.discovered.liquidityUsd)
                        : '$0'}
                    </span>
                  </div>
                </div>

                {discoveredResult.discovered.riskFlags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {discoveredResult.discovered.riskFlags.map((flag) => (
                      <span
                        key={flag}
                        className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-semibold text-amber-200"
                      >
                        {flag.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSwapFromKey(NATIVE_BNB_CONTRACT);
                      setSwapToKey(discoveredResult.discovered.contractAddress);
                      setSwapConfirmOpen(false);
                    }}
                    className="flex-1 py-2 px-3 rounded-lg bg-[#D4AF37] text-[#070B14] font-bold text-xs"
                  >
                    Load in Swap Studio
                  </button>
                  {discoveredResult.token && (
                    <a
                      href={`/token/${encodeURIComponent(discoveredResult.token.id)}`}
                      className="py-2 px-3 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 font-semibold text-xs"
                    >
                      View Token Page
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Quick Connected Wallet BEP-20 Balances Snapshot */}
            {walletAddress && walletTokenBalances.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[#070B14] border border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-300">Connected Wallet Assets</span>
                  <span className="font-mono text-[11px] text-emerald-400">{shortAddress(walletAddress)}</span>
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {walletTokenBalances
                    .filter((b) => b.contractAddress === NATIVE_BNB_CONTRACT || b.balance > 0)
                    .slice(0, 8)
                    .map((b) => (
                      <div key={b.contractAddress} className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-200">{b.symbol}</span>
                        <span className="font-mono tabular-nums text-[#FDE68A]">
                          {formatTokenQty(b.balance, b.symbol)}{' '}
                          {b.usdValue > 0 ? <span className="text-slate-400">({formatUsd(b.usdValue)})</span> : null}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 18+ Verified Adult Video Marketplace Strip */}
      <section className="bg-[#0D1424] border border-[#D4AF37]/40 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#FDE68A] flex items-center justify-center shrink-0">
            <Video className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono uppercase tracking-wider text-[#FDE68A]">18+ Age-Gated Platform</span>
              <ShieldAlert className="w-3.5 h-3.5 text-[#FDE68A]" />
            </div>
            <h2 className="text-base font-bold text-white">I LOVE SEXXX — Verified Adult Video Marketplace</h2>
            <p className="text-xs text-slate-400">
              Consent-verified, privately streamed 18+ videos. Default NGN 10,000 listing price with live local FX conversion,
              30% developer commission, and 70% seller allocation.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="/i-love-sexxx"
            className="px-4 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold whitespace-nowrap transition-colors"
          >
            Enter I LOVE SEXXX (18+)
          </a>
          <a
            href="/video-seller"
            className="px-4 py-2.5 rounded-lg bg-[#111A2E] hover:bg-slate-800 border border-slate-700 text-slate-100 text-xs font-semibold whitespace-nowrap transition-colors"
          >
            Verified Seller Portal
          </a>
        </div>
      </section>

      {activeTab === 'markets' ? (
        <>
          {/* Filter Controls */}
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between min-w-0">
            <div className="relative flex-1 min-w-0 max-w-md">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by symbol, token name, or 0x contract..."
                className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-1 lg:pb-0">
              <button
                type="button"
                onClick={() => setWatchlistOnly((v) => !v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                  watchlistOnly
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#FDE68A]'
                    : 'bg-[#0D1424] border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <Star className="w-3.5 h-3.5" />
                Watchlist
              </button>
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 transition-colors ${
                    category === cat
                      ? 'bg-[#2563EB] border-[#2563EB] text-white'
                      : 'bg-[#0D1424] border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Market Data Table */}
          <div className="w-full min-w-0 bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-w-full">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400">
                    <th className="py-3.5 px-4">Asset</th>
                    <th className="py-3.5 px-4 text-right">Price (USD)</th>
                    <th className="py-3.5 px-4 text-right">Price (BNB)</th>
                    <th className="py-3.5 px-4 text-right">24h Change</th>
                    <th className="py-3.5 px-4 text-right">Market Cap</th>
                    <th className="py-3.5 px-4 text-right">24h Volume</th>
                    <th className="py-3.5 px-4 text-right">Your Balance</th>
                    <th className="py-3.5 px-4 text-right">Trade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {loading ? (
                    Array.from({ length: 6 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="py-4 px-4" colSpan={8}>
                          <div className="h-5 bg-slate-800/60 rounded w-full" />
                        </td>
                      </tr>
                    ))
                  ) : filteredTokens.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400 space-y-3">
                        <p>No BEP-20 tokens match your current filter.</p>
                        {searchLooksLikeContract && (
                          <button
                            type="button"
                            disabled={discovering}
                            onClick={() => handleDiscoverContract(search.trim())}
                            className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold"
                          >
                            {discovering
                              ? 'Detecting Contract...'
                              : `Auto-Detect & Import ${shortAddress(search.trim())}`}
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredTokens.map((t) => {
                      const watched = watchlistIds.includes(t.id);
                      const holding = holdings.find(
                        (h) => h.contract_address.toLowerCase() === t.contract_address.toLowerCase()
                      );
                      const walletBal = walletTokenBalances.find(
                        (b) => b.contractAddress.toLowerCase() === t.contract_address.toLowerCase()
                      );
                      const displayBal =
                        walletAddress && walletBal && walletBal.balance > 0
                          ? walletBal.balance
                          : holding?.balance || 0;
                      const pos = t.change_24h >= 0;
                      return (
                        <tr key={t.id} className="hover:bg-[#111A2E]/70 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => handleToggleWatchlist(t.id)}
                                aria-label={`Watchlist ${t.symbol}`}
                                className={`text-slate-500 hover:text-[#D4AF37] ${watched ? 'text-[#D4AF37]' : ''}`}
                              >
                                <Star className={`w-4 h-4 ${watched ? 'fill-[#D4AF37]' : ''}`} />
                              </button>

                              {t.logo_url ? (
                                <img
                                  src={t.logo_url}
                                  alt={t.symbol}
                                  referrerPolicy="no-referrer"
                                  className="w-8 h-8 rounded-full object-cover bg-slate-800 shrink-0"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                                  }}
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-[#111A2E] border border-slate-700 flex items-center justify-center text-xs font-bold text-[#FDE68A] shrink-0">
                                  {t.symbol.slice(0, 2)}
                                </div>
                              )}

                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <a
                                    href={`/token/${encodeURIComponent(t.id)}`}
                                    className="font-bold text-white hover:text-[#FDE68A] transition-colors"
                                  >
                                    {t.symbol}
                                  </a>
                                  <a
                                    href={`/token/${encodeURIComponent(t.id)}`}
                                    className="text-xs text-slate-400 hover:text-slate-200 truncate max-w-[140px]"
                                  >
                                    {t.name}
                                  </a>
                                </div>
                                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                                  {t.is_verified ? (
                                    <span className="text-emerald-400 inline-flex items-center gap-1">
                                      <ShieldCheck className="w-3 h-3" />
                                      Verified
                                    </span>
                                  ) : (
                                    <span className="text-amber-400 inline-flex items-center gap-1">
                                      <AlertTriangle className="w-3 h-3" />
                                      Unverified
                                    </span>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span>{t.category}</span>
                                  <span aria-hidden="true">·</span>
                                  <a
                                    href={`${publicConfig.explorerUrl}/token/${t.contract_address}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-mono hover:text-[#38BDF8] inline-flex items-center gap-0.5"
                                  >
                                    {shortAddress(t.contract_address)}
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-white font-semibold">
                            {!marketUnavailable && t.price_usd > 0 ? formatUsd(t.price_usd) : 'Unavailable'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                            {!marketUnavailable && t.price_bnb > 0 ? `${t.price_bnb.toFixed(6)}` : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                            {marketUnavailable ? (
                              <span className="text-slate-500">—</span>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-0.5 font-semibold ${
                                  pos ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {pos ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                                {pos ? '+' : ''}
                                {t.change_24h.toFixed(2)}%
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                            {!marketUnavailable && t.market_cap_usd > 0 ? formatCompactUsd(t.market_cap_usd) : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                            {!marketUnavailable && t.volume_24h_usd > 0 ? formatCompactUsd(t.volume_24h_usd) : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#FDE68A]">
                            {formatTokenQty(displayBal, t.symbol)}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  activateBuyBnbPreset(t.contract_address);
                                  window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                title={`Buy Native BNB using ${t.symbol}`}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-700 hover:border-[#38BDF8] text-xs font-semibold text-slate-200 whitespace-nowrap"
                              >
                                → BNB
                              </button>
                              <button
                                type="button"
                                disabled={!t.tradable}
                                onClick={() => openTradeModal(t, 'buy')}
                                className="px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-40 text-[#070B14] text-xs font-bold whitespace-nowrap"
                              >
                                Buy {t.symbol}
                              </button>
                              {(displayBal > 0 || (walletAddress && t.sellable)) && (
                                <button
                                  type="button"
                                  disabled={!t.sellable}
                                  onClick={() => openTradeModal(t, 'sell')}
                                  className="px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 disabled:opacity-40 text-xs font-semibold text-white whitespace-nowrap"
                                >
                                  Sell
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Order History */
        <div className="w-full min-w-0 bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto max-w-full">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400">
                  <th className="py-3.5 px-4">Reference</th>
                  <th className="py-3.5 px-4">Pair / Side</th>
                  <th className="py-3.5 px-4">Swap</th>
                  <th className="py-3.5 px-4 text-right">Token Qty</th>
                  <th className="py-3.5 px-4 text-right">BNB Value</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Tx Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      {firebaseUser || walletAddress
                        ? 'No BEP-20 market orders recorded yet.'
                        : 'Connect a Web3 wallet or sign in to view your token order history.'}
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => {
                    const statusNorm = String(o.status || 'pending').toLowerCase();
                    return (
                      <tr key={o.id} className="hover:bg-[#111A2E]/60">
                        <td className="py-3 px-4 font-mono text-slate-200">{o.reference}</td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-white">{o.pair_symbol || `${o.token_symbol}/BNB`}</div>
                          <span
                            className={`text-[11px] font-semibold uppercase ${
                              o.order_side === 'sell' ? 'text-amber-400' : 'text-emerald-400'
                            }`}
                          >
                            {o.order_side} · {o.execution_mode === 'pancakeswap_v2' ? 'DEX' : 'Ledger'}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300">
                          {o.token_sold || 'BNB'} → {o.token_purchased || o.token_symbol}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                          {formatTokenQty(o.token_amount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#FDE68A]">
                          {formatBnb(o.bnb_amount)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            {statusNorm === 'successful' || statusNorm === 'completed' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold">
                                <CheckCircle2 className="w-3 h-3" /> Successful
                              </span>
                            ) : statusNorm === 'failed' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 font-semibold">
                                <XCircle className="w-3 h-3" /> Failed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-semibold">
                                <Clock className="w-3 h-3" /> Pending
                              </span>
                            )}
                            {statusNorm === 'pending' && o.tx_hash && (
                              <button
                                type="button"
                                disabled={retryingOrderId === o.id}
                                onClick={() => handleRetryVerifyOrder(o)}
                                className="px-2 py-0.5 rounded bg-[#2563EB] hover:bg-blue-500 text-white text-[11px] font-semibold"
                              >
                                {retryingOrderId === o.id ? '...' : 'Retry Verify'}
                              </button>
                            )}
                          </div>
                          {o.failure_reason && (
                            <p className="text-[11px] text-rose-300 mt-1 max-w-[220px] truncate" title={o.failure_reason}>
                              {o.failure_reason}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono">
                          {o.tx_hash ? (
                            <a
                              href={`${publicConfig.explorerUrl}/tx/${o.tx_hash}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#38BDF8] hover:underline"
                            >
                              {shortAddress(o.tx_hash)}
                            </a>
                          ) : (
                            <span className="text-slate-500">Ledger</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Buy / Sell Modal */}
      {tradeToken && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setTradeToken(null)}
        >
          <div
            className="w-full max-w-md bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-4 animate-fade-in max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white">
                  {tradeSide === 'buy' ? `Buy ${tradeToken.symbol} with BNB` : `Sell ${tradeToken.symbol} for BNB`}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {tradeToken.name} · {shortAddress(tradeToken.contract_address)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTradeToken(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Side Switcher */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#070B14] border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setTradeSide('buy');
                  setConfirmStep(false);
                  setTradeMessage(null);
                }}
                className={`py-1.5 rounded-md text-xs font-bold transition-colors ${
                  tradeSide === 'buy' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-slate-400 hover:text-white'
                }`}
              >
                Buy {tradeToken.symbol}
              </button>
              <button
                type="button"
                disabled={!tradeToken.sellable}
                onClick={() => {
                  setTradeSide('sell');
                  setConfirmStep(false);
                  setTradeMessage(null);
                }}
                className={`py-1.5 rounded-md text-xs font-bold transition-colors ${
                  tradeSide === 'sell' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Sell {tradeToken.symbol}
              </button>
            </div>

            {/* Settlement Mode Selector */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#070B14] border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setExecutionMode('pancakeswap_v2');
                  setConfirmStep(false);
                }}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                  executionMode === 'pancakeswap_v2' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Connected Wallet (DEX)
              </button>
              <button
                type="button"
                onClick={() => {
                  setExecutionMode('platform_balance');
                  setConfirmStep(false);
                }}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                  executionMode === 'platform_balance'
                    ? 'bg-[#D4AF37] text-[#070B14]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Platform Balance
              </button>
            </div>

            {/* Inline Web3 Wallet Connector when DEX mode selected */}
            {executionMode === 'pancakeswap_v2' && (
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">
                    {walletAddress ? formatWalletProviderName(walletProviderType) : 'BSC Wallet Status'}
                  </span>
                  {walletAddress ? (
                    walletChainId === 56 ? (
                      <span className="font-mono text-emerald-400">{shortAddress(walletAddress)} · BSC (56)</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => switchWalletToBsc()}
                        className="font-mono text-amber-300 hover:underline font-semibold"
                      >
                        {shortAddress(walletAddress)} · Switch to BSC (56)
                      </button>
                    )
                  ) : (
                    <span className="text-amber-300">Not connected</span>
                  )}
                </div>
                {walletAddress && (
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Wallet Balances</span>
                    <span className="font-mono text-slate-200">
                      {formatBnb(onChainBnb)} · {formatTokenQty(walletTokenBalance, tradeToken.symbol)}
                    </span>
                  </div>
                )}
                {!walletAddress && (
                  <div className="space-y-1.5 pt-1">
                    {web3Env.hasAnyInjected && (
                      <button
                        type="button"
                        disabled={connectingWallet}
                        onClick={() => connectWallet('injected')}
                        className="w-full py-1.5 px-2 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-[11px] font-bold text-emerald-200"
                      >
                        Auto-Connect {web3Env.activeDAppName || 'Detected Wallet'}
                      </button>
                    )}
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={connectingWallet}
                        onClick={() => connectWallet('metamask')}
                        className="py-1.5 px-2 rounded bg-[#111A2E] hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-white"
                      >
                        MetaMask
                      </button>
                      <button
                        type="button"
                        disabled={connectingWallet}
                        onClick={() => connectWallet('trustwallet')}
                        className="py-1.5 px-2 rounded bg-[#111A2E] hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-white"
                      >
                        Trust Wallet
                      </button>
                      <button
                        type="button"
                        disabled={connectingWallet}
                        onClick={() => connectWallet('binance')}
                        className="py-1.5 px-2 rounded bg-[#111A2E] hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-[#FDE68A]"
                      >
                        Binance Web3
                      </button>
                      <button
                        type="button"
                        disabled={connectingWallet}
                        onClick={() => connectWallet('okx')}
                        className="py-1.5 px-2 rounded bg-[#111A2E] hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-white"
                      >
                        OKX Wallet
                      </button>
                      <button
                        type="button"
                        disabled={connectingWallet}
                        onClick={() => connectWallet('walletconnect')}
                        className="col-span-2 py-1.5 px-2 rounded bg-[#2563EB]/20 hover:bg-[#2563EB]/30 border border-[#2563EB]/50 text-[11px] font-semibold text-[#38BDF8]"
                      >
                        WalletConnect (QR / Mobile)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tradeSide === 'buy' ? (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <label className="font-semibold text-slate-300">Amount to Spend (BNB)</label>
                  <span className="font-mono tabular-nums text-slate-400">
                    {executionMode === 'platform_balance'
                      ? `Ledger: ${formatBnb(userProfile?.bnb_balance ?? 0)}`
                      : `On-chain: ${formatBnb(onChainBnb)}`}
                  </span>
                </div>
                <input
                  type="number"
                  step="0.001"
                  min="0.0001"
                  value={bnbInput}
                  onChange={(e) => {
                    setBnbInput(e.target.value);
                    setConfirmStep(false);
                  }}
                  className="w-full px-4 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono tabular-nums text-white text-sm focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <label className="font-semibold text-slate-300">Quantity of {tradeToken.symbol} to Sell</label>
                  <span className="font-mono tabular-nums text-slate-400">
                    {executionMode === 'platform_balance'
                      ? `Holding: ${formatTokenQty(
                          holdings.find((h) => h.contract_address.toLowerCase() === tradeToken.contract_address.toLowerCase())
                            ?.balance || 0
                        )}`
                      : `Wallet: ${formatTokenQty(walletTokenBalance)}`}
                  </span>
                </div>
                <input
                  type="number"
                  step="0.0001"
                  min="0.000001"
                  value={sellTokenQty}
                  onChange={(e) => {
                    setSellTokenQty(e.target.value);
                    setConfirmStep(false);
                  }}
                  className="w-full px-4 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono tabular-nums text-white text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Slippage Tolerance</label>
              <div className="grid grid-cols-4 gap-2">
                {SLIPPAGE_PRESETS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      setSlippagePct(pct);
                      setConfirmStep(false);
                    }}
                    className={`py-1.5 rounded-lg text-xs font-mono font-semibold border ${
                      slippagePct === pct
                        ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#FDE68A]'
                        : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#070B14] border border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Token Sold → Purchased</span>
                <span className="font-mono font-semibold text-white">
                  {tradeSide === 'buy'
                    ? `${bnbInput || 0} BNB → ${tradeToken.symbol}`
                    : `${sellTokenQty || 0} ${tradeToken.symbol} → BNB`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Estimated Output</span>
                <span className="font-mono tabular-nums font-bold text-[#FDE68A]">
                  {quoting
                    ? 'Quoting...'
                    : tradeSide === 'buy'
                    ? quoteData?.estimatedTokens > 0
                      ? formatTokenQty(quoteData.estimatedTokens, tradeToken.symbol)
                      : 'Unavailable'
                    : quoteData?.estimatedBnb > 0
                    ? formatBnb(executionMode === 'platform_balance' ? quoteData.netBnb : quoteData.estimatedBnb)
                    : 'Unavailable'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Minimum Received ({slippagePct}% slippage)</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {tradeSide === 'buy'
                    ? quoteData?.minTokensOut > 0
                      ? formatTokenQty(quoteData.minTokensOut, tradeToken.symbol)
                      : '—'
                    : quoteData?.minBnbOut > 0
                    ? formatBnb(quoteData.minBnbOut)
                    : '—'}
                </span>
              </div>
              {quoteData?.liquidity?.hasPool && (
                <div className="flex justify-between">
                  <span className="text-slate-400">PancakeSwap V2 Pool</span>
                  <span className="font-mono tabular-nums text-emerald-400">
                    {formatBnb(quoteData.liquidity.reserveBnb, 2)} ({formatCompactUsd(quoteData.liquidity.liquidityUsd)})
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-400">
                  {executionMode === 'pancakeswap_v2' && quoteData?.dexRoutingAvailable
                    ? 'Developer Commission'
                    : `Developer Commission (${publicConfig.platformFeePercent}%)`}
                </span>
                <span className="font-mono tabular-nums text-slate-200">
                  {executionMode === 'pancakeswap_v2' && quoteData?.dexRoutingAvailable
                    ? '0.000000 BNB (DEX Direct)'
                    : quoteData
                    ? formatBnb(quoteData.platformFeeBnb)
                    : '—'}
                </span>
              </div>
              {(quoteData?.commission?.developerWallet || publicConfig.receivingWallet) && (
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-500">Fee Basis / Dev Wallet</span>
                  <span className="font-mono text-slate-400">
                    {shortAddress(quoteData?.commission?.developerWallet || publicConfig.receivingWallet)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-400">Estimated BSC Gas</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {executionMode === 'pancakeswap_v2' ? formatBnb(gasSwapBnb) : '0.000000 BNB'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Routing Path</span>
                <span className="text-slate-300">
                  {executionMode === 'platform_balance'
                    ? 'Verified Platform Ledger'
                    : quoteData?.dexRoutingAvailable
                    ? 'PancakeSwap V2 (WBNB Pool)'
                    : 'Treasury Settlement'}
                </span>
              </div>
            </div>

            {tradeMessage && (
              <div
                className={`p-3 rounded-lg border text-xs ${
                  tradeMessage.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                }`}
              >
                {tradeMessage.text}
              </div>
            )}

            {!confirmStep ? (
              <button
                type="button"
                disabled={submittingTrade || quoting}
                onClick={() => {
                  if (executionMode === 'platform_balance' && !firebaseUser) {
                    window.location.href = '/login';
                    return;
                  }
                  setConfirmStep(true);
                }}
                className="w-full py-3 px-4 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-60 text-[#070B14] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <Wallet className="w-4 h-4" />
                <span>{tradeSide === 'buy' ? `Review Buy ${tradeToken.symbol}` : `Review Sell ${tradeToken.symbol}`}</span>
              </button>
            ) : (
              <div className="p-3.5 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 space-y-3">
                <p className="text-xs font-bold text-[#FDE68A]">
                  Final Swap Confirmation —{' '}
                  {tradeSide === 'buy' ? `${bnbInput} BNB → ${tradeToken.symbol}` : `${sellTokenQty} ${tradeToken.symbol} → BNB`}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={submittingTrade}
                    onClick={() => setConfirmStep(false)}
                    className="flex-1 py-2.5 px-3 rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={submittingTrade}
                    onClick={handleExecuteTrade}
                    className="flex-1 py-2.5 px-3 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-60 text-[#070B14] text-xs font-bold"
                  >
                    {submittingTrade ? 'Confirming...' : 'Confirm & Execute'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <CommunityActionStrip
        title="Marketplace & Token Community"
        subtitle="Stay informed on verified BEP-20 listings, PancakeSwap V2 liquidity, and community announcements."
      />
    </div>
  );
};

export const MarketplacePage: React.FC = () => (
  <AppShell activePath="/marketplace">
    <MarketplaceInner />
  </AppShell>
);
