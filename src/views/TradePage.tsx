import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ArrowDownUp,
  ArrowRightLeft,
  RefreshCw,
  Search,
  Plus,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Wallet,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import {
  ALL_SUPPORTED_NETWORKS,
  MULTICHAIN_NETWORKS,
  getExplorerTxUrl,
  getNetworkByChainId,
  type MultichainNetwork,
} from '../lib/chains';
import {
  executeExactErc20ApprovalForChain,
  executePancakeSwapBnbToToken,
  executePancakeSwapTokenToBnb,
  executePancakeSwapTokenToToken,
  executePreparedEvmTx,
  executeSolanaSwapTx,
  waitForTransactionConfirmation,
} from '../utils/web3Wallet';
import {
  shortAddress,
  formatUsd as formatUsdSafe,
  formatCompactUsd,
  formatTokenQty,
  formatNumberSafe,
} from '../utils/format';
import { fetchWithTimeout } from '../utils/http';

interface DiscoveredToken {
  chainId: number;
  networkId: string;
  networkName: string;
  contractAddress: string;
  name: string;
  symbol: string;
  decimals: number;
  totalSupply?: string | null;
  logoUrl?: string | null;
  priceUsd?: number | null;
  liquidityUsd?: number | null;
  volume24hUsd?: number | null;
  marketCapUsd?: number | null;
  change24h?: number | null;
  buyTxCount24h?: number | null;
  sellTxCount24h?: number | null;
  source?: string;
  priceAvailable?: boolean;
}

interface ChartCandle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

function formatUsd(val?: number | null): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val)) || Number(val) <= 0) return 'N/A';
  return formatUsdSafe(val);
}

const RealOhlcvChart: React.FC<{ candles: ChartCandle[]; symbol: string; unavailable?: boolean }> = ({
  candles,
  symbol,
  unavailable,
}) => {
  if (unavailable || !candles || candles.length < 2) {
    return (
      <div className="h-56 rounded-lg border border-slate-800 bg-[#070B14] flex flex-col items-center justify-center text-center px-4 gap-1.5">
        <TrendingUp className="w-5 h-5 text-slate-600" />
        <p className="text-xs font-semibold text-slate-300">Live chart data unavailable for {symbol}</p>
        <p className="text-[11px] text-slate-500">
          No indexed liquidity pool OHLCV candles were returned by GeckoTerminal.
        </p>
      </div>
    );
  }

  const closes = candles.map((c) => c.c);
  const minP = Math.min(...closes);
  const maxP = Math.max(...closes);
  const range = Math.max(maxP - minP, maxP * 0.001, 1e-12);
  const w = 640;
  const h = 190;
  const padY = 14;
  const isUp = closes[closes.length - 1] >= closes[0];
  const color = isUp ? '#10B981' : '#F43F5E';

  const pts = closes.map((val, i) => {
    const x = (i / (closes.length - 1)) * w;
    const y = h - padY - ((val - minP) / range) * (h - padY * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const areaPath = `M0,${h} L${pts.join(' L')} L${w},${h} Z`;
  const linePath = `M${pts.join(' L')}`;

  return (
    <div className="rounded-lg border border-slate-800 bg-[#070B14] p-3 space-y-2">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>High: {formatUsd(maxP)}</span>
        <span className={isUp ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
          Latest: {formatUsd(closes[closes.length - 1])}
        </span>
        <span>Low: {formatUsd(minP)}</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-44 overflow-visible" preserveAspectRatio="none">
        <defs>
          <linearGradient id="s2xChartGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0.01" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#s2xChartGrad)" />
        <path d={linePath} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" />
      </svg>
    </div>
  );
};

const TradePageInner: React.FC = () => {
  const {
    walletAddress,
    solanaWalletAddress,
    selectedChainId,
    setSelectedChainId,
    switchWalletNetwork,
    connectWallet,
    authFetch,
    firebaseUser,
    publicConfig,
  } = useAuth();
  const configuredFeePct = Number.isFinite(Number(publicConfig?.platformFeePercent))
    ? Number(publicConfig.platformFeePercent)
    : 30;

  const [showTestnets, setShowTestnets] = useState(false);
  const availableNetworks = showTestnets ? ALL_SUPPORTED_NETWORKS : MULTICHAIN_NETWORKS;
  const activeNet: MultichainNetwork = getNetworkByChainId(selectedChainId) || MULTICHAIN_NETWORKS[1];

  const [tradeMode, setTradeMode] = useState<'buy' | 'sell' | 'swap' | 'bridge'>('buy');
  const [destChainId, setDestChainId] = useState<number>(8453);
  const [tokens, setTokens] = useState<DiscoveredToken[]>([]);
  const [loadingTokens, setLoadingTokens] = useState(false);
  const [marketUnavailable, setMarketUnavailable] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [importAddr, setImportAddr] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [selectedToken, setSelectedToken] = useState<DiscoveredToken | null>(null);
  const [fromToken, setFromToken] = useState<DiscoveredToken | null>(null);
  const [toToken, setToToken] = useState<DiscoveredToken | null>(null);

  const [timeframe, setTimeframe] = useState<'15m' | '1h' | '4h' | '1d'>('1h');
  const [candles, setCandles] = useState<ChartCandle[]>([]);
  const [chartUnavailable, setChartUnavailable] = useState(false);

  const [amountIn, setAmountIn] = useState('0.05');
  const [slippagePct, setSlippagePct] = useState<number>(1);
  const [quoteData, setQuoteData] = useState<any | null>(null);
  const [quoteId, setQuoteId] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [executing, setExecuting] = useState(false);
  const [feeAuthorized, setFeeAuthorized] = useState(false);
  const [txStage, setTxStage] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [txResult, setTxResult] = useState<{
    hash: string;
    feeTxHash?: string | null;
    feeStatus?: string | null;
    status: string;
    explorerUrl?: string | null;
    feeExplorerUrl?: string | null;
  } | null>(null);

  const [balances, setBalances] = useState<{ nativeBalance: number; tokens: any[]; unavailable?: boolean } | null>(
    null
  );
  const [history, setHistory] = useState<any[]>([]);
  const activeWallet = activeNet.family === 'solana' ? solanaWalletAddress : walletAddress;
  const quoteReqSeq = useRef(0);

  const nativeTokenObj = useMemo<DiscoveredToken>(
    () => ({
      chainId: activeNet.chainId,
      networkId: activeNet.id,
      networkName: activeNet.name,
      contractAddress: 'native',
      name: activeNet.nativeCurrency.name,
      symbol: activeNet.nativeCurrency.symbol,
      decimals: activeNet.nativeCurrency.decimals,
      source: 'native',
      priceAvailable: false,
    }),
    [activeNet]
  );

  const destNet = getNetworkByChainId(destChainId) || MULTICHAIN_NETWORKS[3];
  const destNativeObj = useMemo<DiscoveredToken>(
    () => ({
      chainId: destNet.chainId,
      networkId: destNet.id,
      networkName: destNet.name,
      contractAddress: 'native',
      name: destNet.nativeCurrency.name,
      symbol: destNet.nativeCurrency.symbol,
      decimals: destNet.nativeCurrency.decimals,
      source: 'native',
      priceAvailable: false,
    }),
    [destNet]
  );

  const loadTokens = useCallback(
    async (chainId: number, query: string = '') => {
      setLoadingTokens(true);
      setImportError(null);
      try {
        const url = `/api/multichain/tokens?chainId=${encodeURIComponent(String(chainId))}${
          query ? `&search=${encodeURIComponent(query)}` : ''
        }`;
        const res = await fetchWithTimeout(url, { cache: 'no-store' }, 10000);
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success) {
          const list: DiscoveredToken[] = Array.isArray(data.tokens) ? data.tokens : [];
          setTokens(list);
          setMarketUnavailable(Boolean(data.marketDataUnavailable));
          if (!query && list.length > 0) {
            const firstNonNative = list.find((t) => t.contractAddress !== 'native') || list[0];
            setSelectedToken(firstNonNative);
            setToToken((prev) =>
              prev && prev.chainId === chainId ? prev : firstNonNative
            );
          }
        }
      } catch {
        setMarketUnavailable(true);
      } finally {
        setLoadingTokens(false);
      }
    },
    []
  );

  const loadBalances = useCallback(async () => {
    if (!activeWallet) {
      setBalances(null);
      return;
    }
    try {
      const contracts = selectedToken && selectedToken.contractAddress !== 'native' ? selectedToken.contractAddress : '';
      const url = `/api/multichain/balances?chainId=${activeNet.chainId}&walletAddress=${encodeURIComponent(
        activeWallet
      )}${contracts ? `&contracts=${encodeURIComponent(contracts)}` : ''}`;
      const res = await fetchWithTimeout(url, { cache: 'no-store' }, 10000);
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setBalances({
          nativeBalance: Number(data.nativeBalance || 0),
          tokens: Array.isArray(data.tokens) ? data.tokens : [],
          unavailable: Boolean(data.unavailable),
        });
      }
    } catch {
      setBalances(null);
    }
  }, [activeWallet, activeNet.chainId, selectedToken]);

  const loadHistory = useCallback(async () => {
    const qWallet = walletAddress || solanaWalletAddress || '';
    if (!qWallet && !firebaseUser) {
      setHistory([]);
      return;
    }
    try {
      const url = `/api/multichain/tx/history${qWallet ? `?walletAddress=${encodeURIComponent(qWallet)}` : ''}`;
      const res = firebaseUser
        ? await authFetch(url, { cache: 'no-store' })
        : await fetchWithTimeout(url, { cache: 'no-store' }, 8000);
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && Array.isArray(data.transactions)) {
        setHistory(data.transactions);
      }
    } catch {}
  }, [walletAddress, solanaWalletAddress, firebaseUser, authFetch]);

  const loadChart = useCallback(async () => {
    if (!selectedToken) return;
    try {
      const tf = timeframe === '15m' ? 'minute' : timeframe === '1d' ? 'day' : 'hour';
      const url = `/api/multichain/chart?chainId=${activeNet.chainId}&contractAddress=${encodeURIComponent(
        selectedToken.contractAddress
      )}&timeframe=${tf}`;
      const res = await fetchWithTimeout(url, { cache: 'no-store' }, 9000);
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && !data.unavailable && Array.isArray(data.candles)) {
        setCandles(data.candles);
        setChartUnavailable(false);
      } else {
        setCandles([]);
        setChartUnavailable(true);
      }
    } catch {
      setCandles([]);
      setChartUnavailable(true);
    }
  }, [selectedToken, activeNet.chainId, timeframe]);

  useEffect(() => {
    setTokens([]);
    setSelectedToken(null);
    setFromToken(nativeTokenObj);
    setToToken(null);
    setQuoteData(null);
    setQuoteError(null);
    setTxResult(null);
    setTxError(null);
    loadTokens(activeNet.chainId);
  }, [activeNet.chainId, nativeTokenObj, loadTokens]);

  useEffect(() => {
    if (tradeMode === 'buy') {
      setFromToken(nativeTokenObj);
      if (selectedToken) setToToken(selectedToken);
    } else if (tradeMode === 'sell') {
      if (selectedToken) setFromToken(selectedToken);
      setToToken(nativeTokenObj);
    } else if (tradeMode === 'bridge') {
      setFromToken(nativeTokenObj);
      setToToken(destNativeObj);
    }
    setQuoteData(null);
    setQuoteError(null);
  }, [tradeMode, selectedToken, nativeTokenObj, destNativeObj]);

  useEffect(() => {
    loadBalances();
  }, [loadBalances]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    loadChart();
  }, [loadChart]);

  const handleImportContract = async () => {
    const addr = importAddr.trim();
    if (!addr) return;
    setImporting(true);
    setImportError(null);
    try {
      const res = await fetchWithTimeout(
        '/api/multichain/discover',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chainId: activeNet.chainId, contractAddress: addr }),
        },
        12000
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.token) {
        setImportError(data?.error || 'Contract not recognized on this network.');
      } else {
        const tok: DiscoveredToken = data.token;
        setTokens((prev) => [tok, ...prev.filter((p) => p.contractAddress.toLowerCase() !== tok.contractAddress.toLowerCase())]);
        setSelectedToken(tok);
        if (tradeMode === 'buy') setToToken(tok);
        if (tradeMode === 'sell') setFromToken(tok);
        setImportAddr('');
      }
    } catch (err: any) {
      setImportError(err?.message || 'Token import failed.');
    } finally {
      setImporting(false);
    }
  };

  const fetchQuote = useCallback(async () => {
    const amt = Number(amountIn);
    if (!fromToken || !toToken || !Number.isFinite(amt) || amt <= 0) {
      setQuoteData(null);
      setQuoteError(null);
      return;
    }
    const seq = ++quoteReqSeq.current;
    setQuoting(true);
    setQuoteError(null);
    try {
      const endpoint = tradeMode === 'bridge' ? '/api/multichain/cross-chain/quote' : '/api/multichain/quote';
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fromChainId: activeNet.chainId,
            toChainId: tradeMode === 'bridge' ? destNet.chainId : activeNet.chainId,
            fromTokenAddress: fromToken.contractAddress,
            fromTokenDecimals: fromToken.decimals,
            fromTokenSymbol: fromToken.symbol,
            toTokenAddress: toToken.contractAddress,
            toTokenDecimals: toToken.decimals,
            toTokenSymbol: toToken.symbol,
            amountIn: String(amt),
            slippagePct,
            walletAddress: activeWallet || undefined,
            side: tradeMode,
          }),
        },
        15000
      );
      if (seq !== quoteReqSeq.current) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.quote) {
        setQuoteData(null);
        setQuoteId(null);
        setFeeAuthorized(false);
        setQuoteError(data?.error || 'No liquidity or supported route available for this trade.');
      } else {
        setQuoteData(data.quote);
        setQuoteId(data.quoteId || null);
        setFeeAuthorized(false);
      }
    } catch (err: any) {
      if (seq !== quoteReqSeq.current) return;
      setQuoteData(null);
      setQuoteError(err?.message || 'Quote request timed out.');
    } finally {
      if (seq === quoteReqSeq.current) setQuoting(false);
    }
  }, [amountIn, fromToken, toToken, tradeMode, activeNet.chainId, destNet.chainId, slippagePct, activeWallet]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      fetchQuote();
    }, 550);
    return () => window.clearTimeout(t);
  }, [fetchQuote]);

  const handleExecuteTrade = async () => {
    setTxError(null);
    setTxResult(null);

    if (!activeWallet) {
      await connectWallet(activeNet.family === 'solana' ? 'solana' : 'injected');
      return;
    }
    if (!quoteData || !fromToken || !toToken) {
      setTxError('Get a live quote before executing this trade.');
      return;
    }

    const requiresSeparateFee =
      quoteData.feeRoutingMode === 'separate_transfer' &&
      Boolean(quoteData.feeTransferTx) &&
      Number(quoteData.developerFeeAmount || 0) > 0;
    if (requiresSeparateFee && !feeAuthorized) {
      setTxError('Please confirm the developer fee authorization checkbox before signing.');
      return;
    }

    setExecuting(true);
    let approvalTxHash: string | undefined;
    let feeTxHash: string | undefined;
    try {
      let txHash = '';
      const swapAmountInNum =
        requiresSeparateFee && Number(quoteData.netAmountIn || 0) > 0
          ? Number(quoteData.netAmountIn)
          : Number(amountIn);

      // Step 1 (ONLY when protocol doesn't support native affiliate fee): user-authorized fee transfer
      if (requiresSeparateFee && quoteData.feeTransferTx && activeNet.family === 'evm') {
        setTxStage(
          `Step 1/2: Confirm ${quoteData.developerFeePercent}% developer fee (${formatTokenQty(
            quoteData.developerFeeAmount,
            quoteData.feeTokenSymbol,
            6
          )}) in wallet...`
        );
        feeTxHash = await executePreparedEvmTx({
          from: activeWallet,
          chainId: activeNet.chainId,
          transaction: quoteData.feeTransferTx,
        });
        setTxStage('Step 1/2: Waiting for fee transfer confirmation...');
        await waitForTransactionConfirmation(feeTxHash, undefined, 90_000);
      }

      if (activeNet.family === 'solana') {
        const solTx = quoteData.solanaSwapTransaction || quoteData.solanaTransaction;
        if (!solTx) {
          throw new Error('Refresh the quote while your Solana wallet is connected to prepare the Jupiter transaction.');
        }
        setTxStage('Waiting for Solana wallet signature...');
        txHash = await executeSolanaSwapTx(solTx);
      } else if (quoteData.provider === 'pancakeswap_v2') {
        setTxStage(requiresSeparateFee ? 'Step 2/2: Confirming remaining swap in your wallet...' : 'Confirming swap in your wallet...');
        const safePath = quoteData.path || quoteData.routePath;
        if (fromToken.contractAddress === 'native') {
          txHash = await executePancakeSwapBnbToToken({
            from: activeWallet,
            tokenAddress: toToken.contractAddress,
            amountBnb: swapAmountInNum,
            minTokensOut: Number(quoteData.minAmountOut || 0),
            tokenDecimals: toToken.decimals,
            path: safePath,
            onStatus: (stage) => setTxStage(`PancakeSwap: ${stage.replace(/_/g, ' ')}...`),
          });
        } else if (toToken.contractAddress === 'native') {
          txHash = await executePancakeSwapTokenToBnb({
            from: activeWallet,
            tokenAddress: fromToken.contractAddress,
            amountTokens: swapAmountInNum,
            minBnbOut: Number(quoteData.minAmountOut || 0),
            tokenDecimals: fromToken.decimals,
            path: safePath,
            onStatus: (stage) => setTxStage(`PancakeSwap: ${stage.replace(/_/g, ' ')}...`),
          });
        } else {
          txHash = await executePancakeSwapTokenToToken({
            from: activeWallet,
            fromTokenAddress: fromToken.contractAddress,
            toTokenAddress: toToken.contractAddress,
            amountIn: swapAmountInNum,
            minOut: Number(quoteData.minAmountOut || 0),
            fromDecimals: fromToken.decimals,
            toDecimals: toToken.decimals,
            path: safePath,
            onStatus: (stage) => setTxStage(`PancakeSwap: ${stage.replace(/_/g, ' ')}...`),
          });
        }
      } else {
        const txReq = quoteData.transactionRequest || quoteData.transaction;
        if (!txReq) {
          throw new Error('Connect your wallet and refresh quote to build an executable swap transaction.');
        }
        if (fromToken.contractAddress !== 'native' && quoteData.spenderAddress) {
          setTxStage('Checking exact ERC-20 allowance...');
          const appHash = await executeExactErc20ApprovalForChain({
            from: activeWallet,
            chainId: activeNet.chainId,
            tokenAddress: fromToken.contractAddress,
            spenderAddress: quoteData.spenderAddress,
            amountTokens: swapAmountInNum,
            decimals: fromToken.decimals,
          });
          if (appHash) {
            approvalTxHash = appHash;
            setTxStage('Waiting for approval confirmation...');
            await waitForTransactionConfirmation(appHash, undefined, 90_000);
          }
        }

        // Pre-flight eth_call simulation before prompting final signature
        setTxStage('Simulating transaction on-chain...');
        const simRes = await fetchWithTimeout(
          '/api/multichain/simulate',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chainId: activeNet.chainId,
              transaction: { ...txReq, from: activeWallet },
            }),
          },
          7000
        ).catch(() => null);
        const simJson = simRes ? await simRes.json().catch(() => null) : null;
        if (simJson?.supported && simJson?.willSucceed === false) {
          throw new Error(`Pre-flight simulation failed: ${simJson.reason || 'Insufficient balance or slippage.'}`);
        }

        setTxStage(requiresSeparateFee ? 'Step 2/2: Confirm remaining swap in your wallet...' : 'Confirm swap in your wallet...');
        txHash = await executePreparedEvmTx({
          from: activeWallet,
          chainId: activeNet.chainId,
          transaction: txReq,
        });
      }

      setTxStage('Recording transaction...');
      const submitRes = await fetchWithTimeout(
        '/api/multichain/tx/submit',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            quoteId,
            walletAddress: activeWallet,
            provider: quoteData.provider,
            side: tradeMode,
            fromChainId: activeNet.chainId,
            toChainId: tradeMode === 'bridge' ? destNet.chainId : activeNet.chainId,
            fromTokenAddress: fromToken.contractAddress,
            fromTokenSymbol: fromToken.symbol,
            toTokenAddress: toToken.contractAddress,
            toTokenSymbol: toToken.symbol,
            amountIn,
            expectedAmountOut: quoteData.estimatedAmountOut,
            slippagePct,
            approvalTxHash,
            feeTxHash,
            txHash,
            feeUsd: (quoteData.estimatedGasUsd || 0) + (quoteData.bridgeFeeUsd || 0),
          }),
        },
        10000
      );
      const submitJson = await submitRes.json().catch(() => ({}));
      const explorerUrl = submitJson?.explorerUrl || getExplorerTxUrl(activeNet, txHash);
      const feeExplorerUrl = feeTxHash ? getExplorerTxUrl(activeNet, feeTxHash) : null;

      setTxResult({
        hash: txHash,
        feeTxHash: feeTxHash || null,
        feeStatus: submitJson?.feeStatus || null,
        status: 'pending',
        explorerUrl,
        feeExplorerUrl,
      });
      setTxStage('Verifying on-chain confirmation...');

      // Poll verification once after brief pause
      window.setTimeout(async () => {
        try {
          const verRes = await fetchWithTimeout(
            '/api/multichain/tx/verify',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ txHash, chainId: activeNet.chainId }),
            },
            10000
          );
          const verJson = await verRes.json().catch(() => null);
          if (verJson?.success) {
            setTxResult({
              hash: txHash,
              feeTxHash: feeTxHash || null,
              feeStatus: verJson.feeStatus || submitJson?.feeStatus || null,
              status: verJson.status,
              explorerUrl: verJson.explorerUrl || explorerUrl,
              feeExplorerUrl,
            });
          }
          loadHistory();
          loadBalances();
        } catch {}
      }, 4500);
    } catch (err: any) {
      const baseMsg = err?.message || 'Transaction failed or was rejected.';
      if (feeTxHash) {
        setTxResult({
          hash: feeTxHash,
          feeTxHash,
          feeStatus: 'pending',
          status: 'swap_incomplete',
          explorerUrl: null,
          feeExplorerUrl: getExplorerTxUrl(activeNet, feeTxHash),
        });
        setTxError(`Step 1 fee transfer was broadcast (${shortAddress(feeTxHash)}), but Step 2 swap did not complete: ${baseMsg}`);
      } else {
        setTxError(baseMsg);
      }
    } finally {
      setExecuting(false);
      setTxStage(null);
    }
  };

  const handleVerifyRow = async (txHash: string, chainId: number | string) => {
    try {
      await fetchWithTimeout(
        '/api/multichain/tx/verify',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ txHash, chainId }),
        },
        10000
      );
      loadHistory();
    } catch {}
  };

  return (
    <div className="space-y-6">
      {/* Header & Network Selector */}
      <section className="rounded-xl border border-slate-800 bg-[#0D1424] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Multichain Trading Terminal
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Direct non-custodial swaps &amp; cross-chain bridging via 0x, PancakeSwap V2, LI.FI &amp; Jupiter.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={showTestnets}
                onChange={(e) => setShowTestnets(e.target.checked)}
                className="rounded border-slate-700 bg-[#070B14]"
              />
              Show Testnets
            </label>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {availableNetworks.map((net) => {
            const isActive = net.chainId === activeNet.chainId;
            return (
              <button
                key={net.id}
                type="button"
                onClick={() => {
                  setSelectedChainId(net.chainId);
                  if (net.family === 'evm' && walletAddress) {
                    switchWalletNetwork(net.chainId).catch(() => {});
                  }
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#FDE68A]'
                    : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: net.colorHex }} />
                {net.shortName}
                {net.isTestnet && <span className="text-[10px] text-amber-400">TEST</span>}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-slate-300">
            <span>
              Network: <strong className="text-white">{activeNet.name}</strong> ({activeNet.tokenStandard})
            </span>
            {activeWallet && balances && (
              <span>
                Wallet Balance:{' '}
                <strong className="font-mono text-[#FDE68A]">
                  {balances.unavailable
                    ? 'RPC unavailable'
                    : `${formatNumberSafe(balances.nativeBalance, { maxDigits: 6 })} ${activeNet.nativeCurrency.symbol}`}
                </strong>
              </span>
            )}
          </div>
          {!activeWallet && (
            <button
              type="button"
              onClick={() => connectWallet(activeNet.family === 'solana' ? 'solana' : 'injected')}
              className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold flex items-center gap-1.5"
            >
              <Wallet className="w-3.5 h-3.5" />
              Connect {activeNet.family === 'solana' ? 'Solana' : 'EVM'} Wallet
            </button>
          )}
        </div>
      </section>

      {/* Main 3-Column Trading Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Column 1: Token Discovery List */}
        <aside className="lg:col-span-3 rounded-xl border border-slate-800 bg-[#0D1424] p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">{activeNet.shortName} Tokens</h2>
            <button
              type="button"
              onClick={() => loadTokens(activeNet.chainId, searchQuery)}
              className="p-1 text-slate-400 hover:text-white"
              title="Refresh tokens"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTokens ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') loadTokens(activeNet.chainId, searchQuery);
                }}
                placeholder="Search symbol or name..."
                className="w-full pl-8 pr-2 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => loadTokens(activeNet.chainId, searchQuery)}
              className="px-2.5 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Go
            </button>
          </div>

          {/* Import by Contract */}
          <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
            <p className="text-[11px] text-slate-400">Import {activeNet.tokenStandard} Contract</p>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={importAddr}
                onChange={(e) => setImportAddr(e.target.value)}
                placeholder={activeNet.family === 'solana' ? 'Mint address...' : '0x... contract'}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#070B14] border border-slate-800 text-[11px] font-mono text-white focus:border-[#38BDF8] focus:outline-none"
              />
              <button
                type="button"
                disabled={importing || !importAddr.trim()}
                onClick={handleImportContract}
                className="px-2.5 py-1.5 rounded-lg bg-[#38BDF8]/20 border border-[#38BDF8]/50 text-[#38BDF8] text-xs font-semibold hover:bg-[#38BDF8]/30 disabled:opacity-50 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
            {importError && <p className="text-[11px] text-rose-400">{importError}</p>}
          </div>

          {marketUnavailable && (
            <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2">
              Live market feed temporarily unavailable. You can still import any contract address above.
            </p>
          )}

          <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
            {loadingTokens && tokens.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">Loading real tokens...</p>
            ) : tokens.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No tokens matched on {activeNet.name}.</p>
            ) : (
              tokens.map((tok) => {
                const isSel = selectedToken?.contractAddress.toLowerCase() === tok.contractAddress.toLowerCase();
                return (
                  <button
                    key={`${tok.chainId}-${tok.contractAddress}`}
                    type="button"
                    onClick={() => {
                      setSelectedToken(tok);
                      if (tradeMode === 'buy') setToToken(tok);
                      if (tradeMode === 'sell') setFromToken(tok);
                    }}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                      isSel
                        ? 'bg-[#111A2E] border-[#D4AF37]/70'
                        : 'bg-[#070B14] border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{tok.symbol}</p>
                      <p className="text-[10px] text-slate-400 truncate">{tok.name}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-mono text-slate-200">{formatUsd(tok.priceUsd)}</p>
                      {typeof tok.change24h === 'number' && Number.isFinite(tok.change24h) && (
                        <p className={`text-[10px] font-mono ${tok.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {tok.change24h >= 0 ? '+' : ''}
                          {formatNumberSafe(tok.change24h, { minDigits: 2, maxDigits: 2 })}%
                        </p>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Column 2: Market Chart & Token Metrics */}
        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0D1424] p-4 sm:p-5 space-y-4">
          {selectedToken ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-extrabold text-white">{selectedToken.symbol}</h2>
                    <span className="text-xs text-slate-400">{selectedToken.name}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-slate-300">
                      {activeNet.tokenStandard}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 mt-1">
                    {selectedToken.contractAddress === 'native'
                      ? 'Native Chain Asset'
                      : shortAddress(selectedToken.contractAddress)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xl font-extrabold font-mono text-white">
                    {formatUsd(selectedToken.priceUsd)}
                  </p>
                  {typeof selectedToken.change24h === 'number' && (
                    <p
                      className={`text-xs font-mono flex items-center justify-end gap-1 ${
                        selectedToken.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {selectedToken.change24h >= 0 ? (
                        <TrendingUp className="w-3.5 h-3.5" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5" />
                      )}
                      {selectedToken.change24h >= 0 ? '+' : ''}
                      {formatNumberSafe(selectedToken.change24h, { minDigits: 2, maxDigits: 2 })}% (24h)
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {(['15m', '1h', '4h', '1d'] as const).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                      timeframe === tf
                        ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#FDE68A]'
                        : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>

              <RealOhlcvChart
                candles={candles}
                symbol={selectedToken.symbol}
                unavailable={chartUnavailable}
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <p className="text-slate-400 text-[11px]">Liquidity</p>
                  <p className="font-mono font-bold text-white mt-0.5">{formatCompactUsd(selectedToken.liquidityUsd)}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <p className="text-slate-400 text-[11px]">24h Volume</p>
                  <p className="font-mono font-bold text-white mt-0.5">{formatCompactUsd(selectedToken.volume24hUsd)}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <p className="text-slate-400 text-[11px]">Market Cap / FDV</p>
                  <p className="font-mono font-bold text-white mt-0.5">{formatCompactUsd(selectedToken.marketCapUsd)}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <p className="text-slate-400 text-[11px]">Decimals</p>
                  <p className="font-mono font-bold text-white mt-0.5">{selectedToken.decimals}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <p className="text-slate-400 text-[11px]">24h Buys / Sells</p>
                  <p className="font-mono font-bold text-white mt-0.5">
                    {selectedToken.buyTxCount24h ?? '—'} / {selectedToken.sellTxCount24h ?? '—'}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <p className="text-slate-400 text-[11px]">Source</p>
                  <p className="font-mono font-bold text-[#38BDF8] mt-0.5">{selectedToken.source || 'onchain'}</p>
                </div>
              </div>
            </>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-400">
              Select or import a token on {activeNet.name} to inspect live market data.
            </div>
          )}
        </section>

        {/* Column 3: Buy / Sell / Swap / Cross-Chain Ticket */}
        <section className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#0D1424] p-4 sm:p-5 space-y-4 h-fit">
          <div className="grid grid-cols-4 gap-1 bg-[#070B14] p-1 rounded-lg border border-slate-800">
            {(
              [
                { id: 'buy', label: 'Buy' },
                { id: 'sell', label: 'Sell' },
                { id: 'swap', label: 'Swap' },
                { id: 'bridge', label: 'Bridge' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTradeMode(tab.id)}
                className={`py-2 rounded-md text-xs font-bold transition-colors ${
                  tradeMode === tab.id
                    ? tab.id === 'sell'
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      : 'bg-[#D4AF37]/20 text-[#FDE68A] border border-[#D4AF37]/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {tradeMode === 'bridge' && (
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Destination Chain (LI.FI Cross-Chain)</label>
              <select
                value={destChainId}
                onChange={(e) => setDestChainId(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              >
                {MULTICHAIN_NETWORKS.filter((n) => n.chainId !== activeNet.chainId && n.lifiSupported).map((n) => (
                  <option key={n.id} value={n.chainId}>
                    {n.name} ({n.nativeCurrency.symbol})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Pay Input */}
          <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>You Pay ({activeNet.shortName})</span>
              <span className="font-mono">{fromToken?.symbol || '—'}</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                step="any"
                value={amountIn}
                onChange={(e) => setAmountIn(e.target.value)}
                placeholder="0.00"
                className="flex-1 min-w-0 bg-transparent text-xl font-bold font-mono text-white focus:outline-none"
              />
              {tradeMode === 'swap' ? (
                <select
                  value={fromToken?.contractAddress || 'native'}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFromToken(val === 'native' ? nativeTokenObj : tokens.find((t) => t.contractAddress === val) || nativeTokenObj);
                  }}
                  className="px-2 py-1.5 rounded bg-[#0D1424] border border-slate-700 text-xs font-semibold text-white max-w-[110px]"
                >
                  <option value="native">{activeNet.nativeCurrency.symbol}</option>
                  {tokens.map((t) => (
                    <option key={t.contractAddress} value={t.contractAddress}>
                      {t.symbol}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="px-2.5 py-1 rounded bg-[#0D1424] border border-slate-700 text-xs font-bold text-white">
                  {fromToken?.symbol || activeNet.nativeCurrency.symbol}
                </span>
              )}
            </div>
          </div>

          <div className="flex justify-center -my-2">
            <button
              type="button"
              onClick={() => {
                if (tradeMode === 'buy') setTradeMode('sell');
                else if (tradeMode === 'sell') setTradeMode('buy');
                else {
                  const prevFrom = fromToken;
                  setFromToken(toToken);
                  setToToken(prevFrom);
                }
              }}
              className="p-1.5 rounded-full bg-[#0D1424] border border-slate-700 text-slate-300 hover:text-[#FDE68A] hover:border-[#D4AF37]"
              title="Reverse direction"
            >
              {tradeMode === 'bridge' ? <ArrowRightLeft className="w-3.5 h-3.5" /> : <ArrowDownUp className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Receive Output */}
          <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>You Receive ({tradeMode === 'bridge' ? destNet.shortName : activeNet.shortName})</span>
              <span className="font-mono">{toToken?.symbol || '—'}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 text-xl font-bold font-mono text-emerald-300 truncate">
                {quoting ? '...' : quoteData ? formatTokenQty(quoteData.estimatedAmountOut, undefined, 8) : '0'}
              </div>
              {tradeMode === 'swap' ? (
                <select
                  value={toToken?.contractAddress || 'native'}
                  onChange={(e) => {
                    const val = e.target.value;
                    setToToken(val === 'native' ? nativeTokenObj : tokens.find((t) => t.contractAddress === val) || nativeTokenObj);
                  }}
                  className="px-2 py-1.5 rounded bg-[#0D1424] border border-slate-700 text-xs font-semibold text-white max-w-[110px]"
                >
                  <option value="native">{activeNet.nativeCurrency.symbol}</option>
                  {tokens.map((t) => (
                    <option key={t.contractAddress} value={t.contractAddress}>
                      {t.symbol}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="px-2.5 py-1 rounded bg-[#0D1424] border border-slate-700 text-xs font-bold text-white">
                  {toToken?.symbol || 'Select Token'}
                </span>
              )}
            </div>
          </div>

          {/* Slippage */}
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Slippage Tolerance</span>
            <div className="flex items-center gap-1">
              {[0.5, 1, 2, 5].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setSlippagePct(pct)}
                  className={`px-2 py-1 rounded text-[11px] font-mono font-semibold border ${
                    slippagePct === pct
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#FDE68A]'
                      : 'bg-[#070B14] border-slate-800 text-slate-400'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          {/* Live Quote & Transparent Pre-Confirmation Fee Breakdown */}
          {quoteData && (
            <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 space-y-1.5 text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Purchase Amount</span>
                <span className="font-mono text-white">
                  {formatTokenQty(quoteData.grossAmountIn || amountIn, quoteData.fromTokenSymbol, 8)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Token Being Purchased</span>
                <span className="font-semibold text-white">{quoteData.toTokenSymbol}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Route Provider</span>
                <span className="font-semibold text-[#38BDF8] text-right">
                  {quoteData.routeSummary || quoteData.providerLabel || quoteData.provider}
                </span>
              </div>
              {quoteData.estimatedGasUsd !== null && quoteData.estimatedGasUsd !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Est. Network Fee</span>
                  <span className="font-mono text-slate-200">{formatUsdSafe(quoteData.estimatedGasUsd, 4)}</span>
                </div>
              )}
              {quoteData.isCrossChain && quoteData.bridgeFeeUsd !== null && quoteData.bridgeFeeUsd !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Bridge Fee</span>
                  <span className="font-mono text-slate-200">{formatUsdSafe(quoteData.bridgeFeeUsd, 4)}</span>
                </div>
              )}
              <div className="pt-1 border-t border-slate-800/80 space-y-1">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Developer Fee (%)</span>
                  <span className={`font-mono font-semibold ${Number(quoteData.developerFeePercent || 0) > 0 ? 'text-[#FDE68A]' : 'text-emerald-300'}`}>
                    {Number(quoteData.developerFeePercent || 0)}%
                  </span>
                </div>
                {Number(quoteData.developerFeeAmount || 0) > 0 && (
                  <>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Developer Fee Amount</span>
                      <span className="font-mono text-[#FDE68A]">
                        {formatTokenQty(quoteData.developerFeeAmount, quoteData.feeTokenSymbol, 8)}
                      </span>
                    </div>
                    {quoteData.developerWallet && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Developer Treasury</span>
                        <span className="font-mono text-slate-300">{shortAddress(quoteData.developerWallet)}</span>
                      </div>
                    )}
                    {quoteData.feeRoutingMode === 'separate_transfer' && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Swapped After Fee</span>
                        <span className="font-mono text-white">
                          {formatTokenQty(quoteData.netAmountIn, quoteData.feeTokenSymbol, 8)}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-800/80">
                <span className="text-slate-400">Expected Received</span>
                <span className="font-mono font-semibold text-emerald-300">
                  {formatTokenQty(quoteData.estimatedAmountOut || 0, quoteData.toTokenSymbol, 8)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Min Received</span>
                <span className="font-mono text-white">
                  {formatTokenQty(quoteData.minAmountOut || 0, quoteData.toTokenSymbol, 8)}
                </span>
              </div>
              {quoteData.priceImpactPct !== null && quoteData.priceImpactPct !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Price Impact</span>
                  <span className={`font-mono ${Number(quoteData.priceImpactPct) > 5 ? 'text-rose-400' : 'text-slate-200'}`}>
                    {formatNumberSafe(quoteData.priceImpactPct, { minDigits: 2, maxDigits: 2 })}%
                  </span>
                </div>
              )}
              {quoteData.estimatedDurationSec ? (
                <div className="flex justify-between">
                  <span className="text-slate-400">Est. Time</span>
                  <span className="font-mono text-slate-200">~{quoteData.estimatedDurationSec}s</span>
                </div>
              ) : null}
              {quoteData.feeRoutingNote && (
                <p className="text-[10px] text-slate-400 leading-relaxed pt-1">{quoteData.feeRoutingNote}</p>
              )}
              {quoteData.feeRoutingMode === 'separate_transfer' && Number(quoteData.developerFeeAmount || 0) > 0 && (
                <label className="flex items-start gap-2 pt-2 border-t border-slate-800/80 text-[10px] text-[#FDE68A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={feeAuthorized}
                    onChange={(e) => setFeeAuthorized(e.target.checked)}
                    className="mt-0.5 rounded border-slate-600 bg-[#0D1424]"
                  />
                  <span>
                    I authorize Step 1 sending {formatTokenQty(quoteData.developerFeeAmount, quoteData.feeTokenSymbol, 6)} ({quoteData.developerFeePercent}%) to the developer wallet and Step 2 swapping the remaining {formatTokenQty(quoteData.netAmountIn, quoteData.feeTokenSymbol, 6)}.
                  </span>
                </label>
              )}
              {!quoteData.developerFeePercent && (
                <div className="flex justify-between gap-2 text-[10px] text-slate-500">
                  <span>Configured Treasury Fee Rate</span>
                  <span className="font-mono">{configuredFeePct}%</span>
                </div>
              )}
              <div className="flex items-center gap-1 pt-1 text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                Exact-amount approval &amp; pre-flight simulation enabled
              </div>
            </div>
          )}

          {quoteError && (
            <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>{quoteError}</span>
            </div>
          )}

          {txError && (
            <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-200 text-xs">
              {txError}
            </div>
          )}

          {txResult && (
            <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-200 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                {txResult.status === 'confirmed' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Clock className="w-4 h-4 text-amber-300" />
                )}
                Status: {txResult.status.toUpperCase()}
              </div>
              {txResult.feeStatus && txResult.feeStatus !== 'none' && (
                <p className="text-[11px] text-slate-200">
                  Developer Fee Status:{' '}
                  <strong className={txResult.feeStatus === 'paid' ? 'text-emerald-300' : txResult.feeStatus === 'failed' ? 'text-rose-300' : 'text-amber-300'}>
                    {txResult.feeStatus.toUpperCase()}
                  </strong>
                </p>
              )}
              <div className="flex flex-wrap gap-3">
                {txResult.explorerUrl && (
                  <a
                    href={txResult.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline font-mono"
                  >
                    Swap Tx ({shortAddress(txResult.hash)}) <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {txResult.feeExplorerUrl && txResult.feeTxHash && (
                  <a
                    href={txResult.feeExplorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#FDE68A] hover:underline font-mono"
                  >
                    Fee Tx ({shortAddress(txResult.feeTxHash)}) <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={
              executing ||
              (Boolean(activeWallet) &&
                (!quoteData ||
                  quoting ||
                  (quoteData.feeRoutingMode === 'separate_transfer' &&
                    Number(quoteData.developerFeeAmount || 0) > 0 &&
                    !feeAuthorized)))
            }
            onClick={handleExecuteTrade}
            className={`w-full py-3 rounded-lg text-sm font-extrabold transition-colors disabled:opacity-50 ${
              tradeMode === 'sell'
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14]'
            }`}
          >
            {executing
              ? txStage || 'Processing...'
              : !activeWallet
              ? 'Connect Wallet to Trade'
              : tradeMode === 'bridge'
              ? `Bridge to ${destNet.shortName}`
              : tradeMode === 'buy'
              ? `Buy ${toToken?.symbol || 'Token'}`
              : tradeMode === 'sell'
              ? `Sell ${fromToken?.symbol || 'Token'}`
              : `Swap ${fromToken?.symbol || ''} → ${toToken?.symbol || ''}`}
          </button>
        </section>
      </div>

      {/* Trade Transaction History */}
      <section className="rounded-xl border border-slate-800 bg-[#0D1424] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">Recent Multichain Trade History</h2>
          <button
            type="button"
            onClick={loadHistory}
            className="text-xs text-[#38BDF8] hover:underline flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No recorded trades yet for this wallet. Completed on-chain swaps appear here with live verification.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Side</th>
                  <th className="py-2 pr-3">Pair</th>
                  <th className="py-2 pr-3">Amount In</th>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Explorer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {history.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2 pr-3 uppercase font-bold text-slate-200">{tx.side}</td>
                    <td className="py-2 pr-3 font-mono text-white">
                      {tx.from_token_symbol} → {tx.to_token_symbol}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-300">{formatTokenQty(tx.amount_in, undefined, 8)}</td>
                    <td className="py-2 pr-3 text-slate-400">{tx.provider}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`font-semibold ${
                          tx.status === 'confirmed'
                            ? 'text-emerald-400'
                            : tx.status === 'failed'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {tx.status}
                      </span>
                      {tx.status !== 'confirmed' && tx.status !== 'failed' && (
                        <button
                          type="button"
                          onClick={() => handleVerifyRow(tx.tx_hash, tx.from_chain_id)}
                          className="ml-2 text-[10px] text-[#38BDF8] hover:underline"
                        >
                          Verify
                        </button>
                      )}
                    </td>
                    <td className="py-2">
                      {tx.explorerUrl && (
                        <a
                          href={tx.explorerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#38BDF8] hover:underline font-mono inline-flex items-center gap-1"
                        >
                          {shortAddress(tx.tx_hash)} <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export const TradePage: React.FC = () => (
  <AppShell activePath="/trade">
    <TradePageInner />
  </AppShell>
);
