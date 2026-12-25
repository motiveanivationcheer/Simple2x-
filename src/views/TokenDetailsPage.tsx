import React, { useEffect, useState, useCallback } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  Star,
  Wallet,
  CheckCircle2,
  AlertCircle,
  Clock,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import type { TokenMarketItem, TokenHolding, TradingPairItem, PancakeLiquidityInfo } from '../types';
import { formatBnb, formatUsd, formatCompactUsd, formatTokenQty, shortAddress, formatReceiptDate } from '../utils/format';
import {
  executePancakeSwapBnbToToken,
  executePancakeSwapTokenToBnb,
  formatWalletProviderName,
  getErc20Balance,
  sendBnbTransfer,
  waitForTransactionConfirmation,
} from '../utils/web3Wallet';
import { fetchWithTimeout } from '../utils/http';

interface TokenDetailsInnerProps {
  tokenId: string;
}

const SLIPPAGE_PRESETS = [0.5, 1, 2, 5];

const TokenDetailsInner: React.FC<TokenDetailsInnerProps> = ({ tokenId }) => {
  const {
    firebaseUser,
    userProfile,
    publicConfig,
    authFetch,
    walletAddress,
    walletChainId,
    walletProviderType,
    onChainBnb,
    web3Env,
    connectingWallet,
    connectWallet,
    switchWalletToBsc,
    fetchWalletBalance,
    refreshWalletTokenBalances,
  } = useAuth();

  const [token, setToken] = useState<TokenMarketItem | null>(null);
  const [onChainContract, setOnChainContract] = useState<any>(null);
  const [liquidity, setLiquidity] = useState<PancakeLiquidityInfo | null>(null);
  const [tradingPairs, setTradingPairs] = useState<TradingPairItem[]>([]);
  const [holding, setHolding] = useState<TokenHolding | null>(null);
  const [walletTokenBalance, setWalletTokenBalance] = useState<number>(0);
  const [watched, setWatched] = useState(false);
  const [orders, setOrders] = useState<any[]>([]);
  const [bnbUsd, setBnbUsd] = useState(0);
  const [gasSwapBnb, setGasSwapBnb] = useState(0.000165);
  const [marketUnavailable, setMarketUnavailable] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedContract, setCopiedContract] = useState(false);
  const [retryingOrderId, setRetryingOrderId] = useState<string | null>(null);

  // Swap Panel State
  const [tradeSide, setTradeSide] = useState<'buy' | 'sell'>('buy');
  const [executionMode, setExecutionMode] = useState<'pancakeswap_v2' | 'platform_balance'>('platform_balance');
  const [bnbInput, setBnbInput] = useState('0.05');
  const [sellQty, setSellQty] = useState('0');
  const [slippagePct, setSlippagePct] = useState<number>(2);
  const [quoteData, setQuoteData] = useState<any>(null);
  const [quoting, setQuoting] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [tradeFeedback, setTradeFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadToken = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await authFetch(`/api/tokens/${encodeURIComponent(tokenId)}?_=${Date.now()}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data?.token) {
        setLoadError(data?.error || 'Could not load BEP-20 token details.');
        return;
      }
      setToken(data.token);
      setOnChainContract(data.onChainContract || null);
      setLiquidity(data.liquidity || null);
      setTradingPairs(data.tradingPairs || []);
      setHolding(data.holding || null);
      setWatched(Boolean(data.watched));
      setOrders(data.orders || []);
      setBnbUsd(Number(data.bnbUsd || 0));
      setMarketUnavailable(Boolean(data.marketDataUnavailable || data.priceSource === 'unavailable'));
      setMarketError(data.marketError || null);
      if (data.gasEstimate?.swapEstimateBnb) setGasSwapBnb(Number(data.gasEstimate.swapEstimateBnb));
      if (data.holding?.balance) setSellQty(String(data.holding.balance));
    } catch {
      setLoadError('Network error while loading token details.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, tokenId]);

  useEffect(() => {
    loadToken();
  }, [loadToken, firebaseUser]);

  useEffect(() => {
    if (walletAddress) {
      setExecutionMode('pancakeswap_v2');
    }
  }, [walletAddress]);

  useEffect(() => {
    if (!token || !walletAddress) {
      setWalletTokenBalance(0);
      return;
    }
    let cancelled = false;
    getErc20Balance(token.contract_address, walletAddress, token.decimals)
      .then((bal) => {
        if (!cancelled) setWalletTokenBalance(bal);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, walletAddress]);

  useEffect(() => {
    if (!token) return;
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
                tokenId: token.id,
                bnbAmount: amt,
                side: 'buy',
                slippagePct,
              }),
            },
            10000
          );
          if (controller.signal.aborted) return;
          const data = await res.json().catch(() => null);
          if (!controller.signal.aborted && data?.success) setQuoteData(data);
        } catch {
          // Ignore aborted/timed-out quote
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
      const qty = Number(sellQty);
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
                tokenId: token.id,
                tokenAmount: qty,
                side: 'sell',
                slippagePct,
              }),
            },
            10000
          );
          if (controller.signal.aborted) return;
          const data = await res.json().catch(() => null);
          if (!controller.signal.aborted && data?.success) setQuoteData(data);
        } catch {
          // Ignore aborted/timed-out quote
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
  }, [token, tradeSide, bnbInput, sellQty, slippagePct]);

  const handleToggleWatchlist = async () => {
    if (!token) return;
    if (!firebaseUser) {
      window.location.href = '/login';
      return;
    }
    try {
      const res = await authFetch('/api/tokens/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tokenId: token.id }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) setWatched(Boolean(data.watched));
    } catch {}
  };

  const handleCopyContract = () => {
    if (!token?.contract_address) return;
    navigator.clipboard?.writeText(token.contract_address);
    setCopiedContract(true);
    setTimeout(() => setCopiedContract(false), 1600);
  };

  const tradeFetch = useCallback(
    (url: string, init?: RequestInit) =>
      firebaseUser ? authFetch(url, init) : fetchWithTimeout(url, init, 15000),
    [firebaseUser, authFetch]
  );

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
    if (!order?.tx_hash || !token) return;
    setRetryingOrderId(order.id);
    try {
      const endpoint = order.order_side === 'sell' ? '/api/tokens/sell' : '/api/tokens/buy';
      await tradeFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tokenId: token.id,
          txHash: order.tx_hash,
          bnbAmount: Number(order.bnb_amount || 0),
          tokenAmount: Number(order.token_amount || 0),
          slippagePct: Number(order.slippage_pct || 2),
          executionMode: 'pancakeswap_v2',
          walletAddress: walletAddress || undefined,
        }),
      });
      await Promise.all([loadToken(), fetchWalletBalance(), refreshWalletTokenBalances()]);
    } catch {
      // Keep UI responsive
    } finally {
      setRetryingOrderId(null);
    }
  };

  const handleConfirmTrade = async () => {
    if (!token) return;
    if (executionMode === 'platform_balance' && !firebaseUser) {
      window.location.href = '/login';
      return;
    }
    if (executionMode === 'pancakeswap_v2' && !firebaseUser && !walletAddress) {
      setTradeFeedback({
        ok: false,
        text: 'Connect MetaMask, Trust Wallet, Binance Web3, OKX, or WalletConnect to trade on-chain.',
      });
      return;
    }

    setTradeFeedback(null);
    setSubmitting(true);
    try {
      if (tradeSide === 'buy') {
        const bnbAmt = Number(bnbInput);
        if (!Number.isFinite(bnbAmt) || bnbAmt <= 0) {
          throw new Error('Enter a valid BNB spend amount.');
        }

        if (executionMode === 'platform_balance') {
          const res = await authFetch('/api/tokens/buy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tokenId: token.id,
              bnbAmount: bnbAmt,
              slippagePct,
              executionMode: 'platform_balance',
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.success) {
            throw new Error(data?.error || 'Could not settle purchase.');
          }
          setTradeFeedback({
            ok: true,
            text: `Acquired ${formatTokenQty(data.order.token_amount, token.symbol)} (${data.order.reference}).`,
          });
          setConfirmStep(false);
          await Promise.all([loadToken(), fetchWalletBalance()]);
        } else {
          let activeFrom = walletAddress;
          if (!activeFrom) {
            const connectedAddr = await connectWallet('metamask');
            if (!connectedAddr) {
              throw new Error('Connect MetaMask, Trust Wallet, or WalletConnect to execute on-chain.');
            }
            activeFrom = connectedAddr;
          }
          let txHash = '';
          if (quoteData?.dexRoutingAvailable) {
            txHash = await executePancakeSwapBnbToToken({
              from: activeFrom,
              tokenAddress: token.contract_address,
              amountBnb: bnbAmt,
              minTokensOut: Number(quoteData?.minTokensOut || 0),
              tokenDecimals: token.decimals,
              path: Array.isArray(quoteData?.routePath) ? quoteData.routePath : undefined,
              onStatus: (stage) => {
                if (stage === 'swapping') setTradeFeedback({ ok: true, text: 'Confirm BNB swap in your wallet...' });
                else if (stage === 'submitted') setTradeFeedback({ ok: true, text: 'Swap broadcast. Confirming on BSC...' });
              },
            });
          } else if (publicConfig.receivingWallet) {
            txHash = await sendBnbTransfer({
              from: activeFrom,
              to: publicConfig.receivingWallet,
              amountBnb: bnbAmt,
            });
          } else {
            throw new Error('Treasury wallet is not configured and no direct PancakeSwap V2 pool is active.');
          }

          setTradeFeedback({
            ok: true,
            text: `Swap broadcast (${shortAddress(txHash)}). Verifying on BNB Smart Chain...`,
          });

          await recordPendingOnChain({
            tokenId: token.id,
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
              tokenId: token.id,
              txHash,
              bnbAmount: bnbAmt,
              slippagePct,
              executionMode: 'pancakeswap_v2',
              walletAddress: activeFrom,
            }),
          });
          const verifyJson = await verifyRes.json().catch(() => ({}));
          if (verifyRes.status === 202 || verifyJson?.pending) {
            setTradeFeedback({
              ok: true,
              text: 'Transaction submitted and awaiting required BSC confirmations. Retry verification in the history table below.',
            });
            setConfirmStep(false);
            await loadToken();
          } else if (!verifyRes.ok || !verifyJson?.success) {
            await loadToken();
            throw new Error(verifyJson?.error || 'On-chain swap verification failed.');
          } else {
            setTradeFeedback({
              ok: true,
              text: `On-chain purchase verified! Received ${formatTokenQty(verifyJson.order.token_amount, token.symbol)}.`,
            });
            setConfirmStep(false);
            await Promise.all([loadToken(), fetchWalletBalance(), refreshWalletTokenBalances()]);
          }
        }
      } else {
        const qty = Number(sellQty);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new Error('Enter a valid token quantity to sell.');
        }

        if (executionMode === 'platform_balance') {
          const res = await authFetch('/api/tokens/sell', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tokenId: token.id,
              tokenAmount: qty,
              slippagePct,
              executionMode: 'platform_balance',
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.success) {
            throw new Error(data?.error || 'Could not settle token sale.');
          }
          setTradeFeedback({
            ok: true,
            text: `Sold ${formatTokenQty(qty, token.symbol)} for ${formatBnb(data.order.net_bnb)} net proceeds.`,
          });
          setConfirmStep(false);
          await Promise.all([loadToken(), fetchWalletBalance()]);
        } else {
          let activeFrom = walletAddress;
          if (!activeFrom) {
            const connectedAddr = await connectWallet('metamask');
            if (!connectedAddr) {
              throw new Error('Connect MetaMask, Trust Wallet, or WalletConnect first.');
            }
            activeFrom = connectedAddr;
          }
          if (!quoteData?.dexRoutingAvailable) {
            throw new Error(
              'Direct PancakeSwap V2 sell pool unavailable for this token. Use Platform Balance mode if held on-platform.'
            );
          }

          setTradeFeedback({
            ok: true,
            text: `Approve ${token.symbol} allowance if prompted, then confirm DEX sell in your wallet...`,
          });

          const txHash = await executePancakeSwapTokenToBnb({
            from: activeFrom,
            tokenAddress: token.contract_address,
            amountTokens: qty,
            minBnbOut: Number(quoteData?.minBnbOut || 0),
            tokenDecimals: token.decimals,
            path: Array.isArray(quoteData?.routePath) ? quoteData.routePath : undefined,
            onStatus: (stage) => {
              if (stage === 'approving') setTradeFeedback({ ok: true, text: `Approve ${token.symbol} in your wallet...` });
              else if (stage === 'swapping') setTradeFeedback({ ok: true, text: 'Confirm PancakeSwap sell in your wallet...' });
              else if (stage === 'submitted') setTradeFeedback({ ok: true, text: 'DEX sell broadcast. Verifying on BSC...' });
            },
          });

          setTradeFeedback({
            ok: true,
            text: `DEX sell broadcast (${shortAddress(txHash)}). Verifying on BNB Smart Chain...`,
          });

          await recordPendingOnChain({
            tokenId: token.id,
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
              tokenId: token.id,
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
            setTradeFeedback({
              ok: true,
              text: 'DEX sell awaiting BSC block confirmations. Retry verification below.',
            });
            setConfirmStep(false);
            await loadToken();
          } else if (!verifyRes.ok || !verifyJson?.success) {
            await loadToken();
            throw new Error(verifyJson?.error || 'On-chain DEX sell verification failed.');
          } else {
            setTradeFeedback({
              ok: true,
              text: `DEX sell verified! Swapped ${formatTokenQty(verifyJson.order.token_amount, token.symbol)} for ${formatBnb(verifyJson.order.bnb_amount)}.`,
            });
            setConfirmStep(false);
            await Promise.all([loadToken(), fetchWalletBalance(), refreshWalletTokenBalances()]);
          }
        }
      }
    } catch (err: any) {
      setTradeFeedback({ ok: false, text: err?.message || 'Transaction cancelled or failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-48 bg-slate-800 rounded" />
        <div className="h-44 bg-[#0D1424] border border-slate-800 rounded-xl" />
        <div className="h-64 bg-[#0D1424] border border-slate-800 rounded-xl" />
      </div>
    );
  }

  if (loadError || !token) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-rose-400 mx-auto" />
        <h1 className="text-xl font-bold text-white">Token Unavailable</h1>
        <p className="text-sm text-slate-400">{loadError || 'BEP-20 token not found.'}</p>
        <div className="flex justify-center gap-3">
          <button
            type="button"
            onClick={loadToken}
            className="px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-bold"
          >
            Retry
          </button>
          <a href="/marketplace" className="px-4 py-2 rounded-lg border border-slate-700 text-slate-200 text-xs font-semibold">
            Back to Marketplace
          </a>
        </div>
      </div>
    );
  }

  const pos = Number(token.change_24h || 0) >= 0;
  const sellGrossBnb = Number(quoteData?.estimatedBnb || 0);
  const feePct = publicConfig.platformFeePercent || 30;
  const sellFeeBnb = executionMode === 'platform_balance' ? Number(quoteData?.platformFeeBnb || 0) : 0;
  const sellNetBnb = executionMode === 'platform_balance' ? Number(quoteData?.netBnb || 0) : sellGrossBnb;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a href="/marketplace" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300 hover:text-white">
          <ArrowLeft className="w-4 h-4" />
          Back to Marketplace
        </a>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleWatchlist}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 ${
              watched ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#FDE68A]' : 'bg-[#0D1424] border-slate-800 text-slate-300'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${watched ? 'fill-[#D4AF37]' : ''}`} />
            {watched ? 'In Watchlist' : 'Add Watchlist'}
          </button>
          <button
            type="button"
            onClick={loadToken}
            className="p-2 rounded-lg border border-slate-800 bg-[#0D1424] text-slate-300 hover:text-white"
            aria-label="Refresh token metrics"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {marketUnavailable && (
        <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200">
          <span>
            {marketError || 'Live public market feeds and BSC price oracles are temporarily unreachable. Prices are hidden rather than estimated.'}
          </span>
          <button
            type="button"
            onClick={loadToken}
            className="px-3.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#070B14] font-bold shrink-0 self-start sm:self-auto"
          >
            Retry Market Feed
          </button>
        </div>
      )}

      {/* Token Header Summary */}
      <div className="bg-[#0D1424] border border-slate-800 rounded-2xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-start gap-3 sm:gap-4 min-w-0">
          {token.logo_url ? (
            <img
              src={token.logo_url}
              alt={token.symbol}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-[#111A2E] border border-slate-700 flex items-center justify-center text-sm font-bold text-[#FDE68A] shrink-0">
              {token.symbol.slice(0, 3)}
            </div>
          )}
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-white break-words">
                {token.name} <span className="text-[#FDE68A]">({token.symbol})</span>
              </h1>
              {token.is_verified ? (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-400 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> Verified Asset
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-300 inline-flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" /> Community Asset
                </span>
              )}
              {onChainContract?.exists && (
                <span className="px-2 py-0.5 rounded bg-[#2563EB]/15 border border-[#2563EB]/40 text-[11px] font-semibold text-[#38BDF8]">
                  BSC Bytecode Verified
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 min-w-0">
              <span>{token.category}</span>
              <span>·</span>
              <span className="font-mono break-all">{token.contract_address}</span>
              <button type="button" onClick={handleCopyContract} className="text-slate-300 hover:text-white shrink-0">
                {copiedContract ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              <a
                href={`${publicConfig.explorerUrl}/token/${token.contract_address}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#38BDF8] hover:underline inline-flex items-center gap-1 shrink-0"
              >
                BscScan <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            {token.description && <p className="text-xs text-slate-300 max-w-2xl pt-1">{token.description}</p>}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 lg:text-right shrink-0">
          <div>
            <p className="text-[11px] text-slate-400">Live Price</p>
            <p className="text-lg font-bold font-mono tabular-nums text-white">
              {marketUnavailable || token.price_usd <= 0 ? 'Unavailable' : formatUsd(token.price_usd)}
            </p>
            <p className="text-[11px] font-mono text-slate-400">
              {marketUnavailable || token.price_bnb <= 0 ? '—' : formatBnb(token.price_bnb, 6)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">24h Change</p>
            <p className={`text-lg font-bold font-mono tabular-nums inline-flex items-center gap-0.5 ${pos ? 'text-emerald-400' : 'text-rose-400'}`}>
              {marketUnavailable ? (
                '—'
              ) : (
                <>
                  {pos ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                  {pos ? '+' : ''}
                  {Number(token.change_24h || 0).toFixed(2)}%
                </>
              )}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Market Cap</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-200">
              {marketUnavailable || token.market_cap_usd <= 0 ? '—' : formatCompactUsd(token.market_cap_usd)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Pool Liquidity</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-200">
              {liquidity?.hasPool && liquidity.liquidityUsd > 0 ? formatCompactUsd(liquidity.liquidityUsd) : !marketUnavailable && token.volume_24h_usd > 0 ? formatCompactUsd(token.volume_24h_usd) : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Main Content: Trade Widget + Contract Specs / Order History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 w-full min-w-0 bg-[#0D1424] border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#070B14] border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setTradeSide('buy');
                setConfirmStep(false);
                setTradeFeedback(null);
              }}
              className={`py-2 rounded-md text-xs font-bold ${
                tradeSide === 'buy' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-slate-400 hover:text-white'
              }`}
            >
              Buy {token.symbol}
            </button>
            <button
              type="button"
              disabled={!token.sellable}
              onClick={() => {
                setTradeSide('sell');
                setConfirmStep(false);
                setTradeFeedback(null);
              }}
              className={`py-2 rounded-md text-xs font-bold ${
                tradeSide === 'sell' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Sell {token.symbol}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setExecutionMode('pancakeswap_v2');
                setConfirmStep(false);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-semibold border ${
                executionMode === 'pancakeswap_v2'
                  ? 'bg-[#2563EB]/20 border-[#2563EB] text-white'
                  : 'bg-[#070B14] border-slate-800 text-slate-400'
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
              className={`py-2 px-3 rounded-lg text-xs font-semibold border ${
                executionMode === 'platform_balance'
                  ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#FDE68A]'
                  : 'bg-[#070B14] border-slate-800 text-slate-400'
              }`}
            >
              Platform Balance
            </button>
          </div>

          {executionMode === 'pancakeswap_v2' && (
            <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">
                  {walletAddress ? formatWalletProviderName(walletProviderType) : 'Web3 Wallet'}
                </span>
                {walletAddress ? (
                  walletChainId === 56 ? (
                    <span className="font-mono text-emerald-400">
                      {shortAddress(walletAddress)} · BSC (56)
                    </span>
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
                  <span className="text-amber-300">Wallet disconnected</span>
                )}
              </div>
              {walletAddress ? (
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>On-Chain Balance</span>
                  <span className="font-mono text-slate-200">
                    {formatBnb(onChainBnb)} · {formatTokenQty(walletTokenBalance, token.symbol)}
                  </span>
                </div>
              ) : (
                <div className="space-y-1.5 pt-1">
                  {web3Env.hasAnyInjected && (
                    <button
                      type="button"
                      disabled={connectingWallet}
                      onClick={() => connectWallet('injected')}
                      className="w-full py-1.5 px-2.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-[11px] font-bold text-emerald-200"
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
                      Binance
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
                <label className="font-semibold text-slate-300">Spend (BNB)</label>
                <span className="font-mono text-slate-400">
                  {executionMode === 'platform_balance'
                    ? `Avail: ${formatBnb(userProfile?.bnb_balance ?? 0)}`
                    : `Wallet: ${formatBnb(onChainBnb)}`}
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
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <label className="font-semibold text-slate-300">Sell Quantity ({token.symbol})</label>
                <span className="font-mono text-slate-400">
                  {executionMode === 'platform_balance'
                    ? `Holding: ${holding ? formatTokenQty(holding.balance) : '0'}`
                    : `Wallet: ${formatTokenQty(walletTokenBalance)}`}
                </span>
              </div>
              <input
                type="number"
                step="0.0001"
                min="0.000001"
                value={sellQty}
                onChange={(e) => {
                  setSellQty(e.target.value);
                  setConfirmStep(false);
                }}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-sm text-white focus:outline-none focus:border-[#2563EB]"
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

          {/* Transparent Swap Preview */}
          <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Token Sold</span>
              <span className="font-mono font-bold text-white">
                {tradeSide === 'buy' ? `${bnbInput || 0} BNB` : formatTokenQty(Number(sellQty) || 0, token.symbol)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Token Purchased (Est.)</span>
              <span className="font-mono font-bold text-[#FDE68A]">
                {quoting
                  ? 'Quoting...'
                  : tradeSide === 'buy'
                  ? quoteData?.estimatedTokens > 0
                    ? formatTokenQty(quoteData.estimatedTokens, token.symbol)
                    : 'Unavailable'
                  : sellNetBnb > 0
                  ? formatBnb(sellNetBnb)
                  : 'Unavailable'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Minimum Received ({slippagePct}% slippage)</span>
              <span className="font-mono text-slate-200">
                {tradeSide === 'buy'
                  ? quoteData?.minTokensOut > 0
                    ? formatTokenQty(quoteData.minTokensOut, token.symbol)
                    : '—'
                  : quoteData?.minBnbOut > 0
                  ? formatBnb(quoteData.minBnbOut)
                  : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Price Impact</span>
              <span className="font-mono text-emerald-400">
                {quoteData ? `${Number(quoteData.priceImpactPct || 0).toFixed(2)}%` : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">
                {executionMode === 'pancakeswap_v2' && quoteData?.dexRoutingAvailable
                  ? 'Platform Commission'
                  : `Developer Commission (${feePct}%)`}
              </span>
              <span className="font-mono text-amber-300">
                {executionMode === 'pancakeswap_v2' && quoteData?.dexRoutingAvailable
                  ? '0.000000 BNB (DEX Direct)'
                  : tradeSide === 'buy'
                  ? quoteData
                    ? formatBnb(quoteData.platformFeeBnb)
                    : '—'
                  : formatBnb(sellFeeBnb)}
              </span>
            </div>
            {(quoteData?.commission?.developerWallet || publicConfig.receivingWallet) && (
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-500">Fee Basis / Dev Wallet</span>
                <span className="font-mono text-slate-400 truncate max-w-[210px]">
                  {shortAddress(quoteData?.commission?.developerWallet || publicConfig.receivingWallet)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-400">Est. BSC Network Fee</span>
              <span className="font-mono text-slate-300">
                {executionMode === 'pancakeswap_v2' ? formatBnb(gasSwapBnb) : '0.000000 BNB'}
              </span>
            </div>
          </div>

          {tradeFeedback && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                tradeFeedback.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              }`}
            >
              {tradeFeedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              )}
              <span>{tradeFeedback.text}</span>
            </div>
          )}

          {!confirmStep ? (
            <button
              type="button"
              disabled={(tradeSide === 'buy' ? !token.tradable : !token.sellable) || quoting}
              onClick={() => {
                if (executionMode === 'platform_balance' && !firebaseUser) {
                  window.location.href = '/login';
                  return;
                }
                setConfirmStep(true);
              }}
              className="w-full py-3 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-50 text-[#070B14] text-sm font-bold flex items-center justify-center gap-2"
            >
              <Wallet className="w-4 h-4" />
              <span>Review Final Swap Confirmation</span>
            </button>
          ) : (
            <div className="p-4 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 space-y-3">
              <p className="text-xs font-bold text-[#FDE68A]">
                Final Confirmation: Approve {tradeSide === 'buy' ? `Buy ${token.symbol}` : `Sell ${token.symbol}`}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirmStep(false)}
                  className="flex-1 py-2.5 rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  Edit Order
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmTrade}
                  className="flex-1 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-60 text-[#070B14] text-xs font-bold"
                >
                  {submitting ? 'Confirming...' : 'Confirm & Execute'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Contract Verification Specs, Liquidity Pairs & Trade History */}
        <div className="lg:col-span-7 w-full min-w-0 space-y-6">
          <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-white">On-Chain BEP-20 Contract & Liquidity Pairs</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800">
                <p className="text-slate-400">BSC Smart Chain Contract</p>
                <p className="font-mono text-white mt-1 break-all">{token.contract_address}</p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800">
                <p className="text-slate-400">Contract Bytecode Status</p>
                <p className={`font-semibold mt-1 ${onChainContract?.exists ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {onChainContract?.exists
                    ? `Active Smart Contract (${onChainContract.symbol || token.symbol}, ${onChainContract.decimals ?? token.decimals} decimals)`
                    : onChainContract?.error || 'Verification unavailable'}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800">
                <p className="text-slate-400">PancakeSwap V2 WBNB Liquidity</p>
                <p className="font-mono text-white mt-1">
                  {liquidity?.hasPool
                    ? `${formatBnb(liquidity.reserveBnb, 2)} / ${formatTokenQty(liquidity.reserveTokens, token.symbol)}`
                    : 'Pool Reserves Unavailable'}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800">
                <p className="text-slate-400">Your {token.symbol} Holding</p>
                <p className="font-mono font-bold text-[#FDE68A] mt-1">
                  {holding ? formatTokenQty(holding.balance, token.symbol) : `0 ${token.symbol}`}
                </p>
              </div>
            </div>

            {tradingPairs.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <span className="text-slate-400">Active Pairs:</span>
                {tradingPairs.map((pair) => (
                  <span
                    key={pair.id}
                    className="px-2.5 py-1 rounded-md bg-[#070B14] border border-slate-800 font-mono text-slate-200"
                  >
                    {pair.pair_symbol} ({pair.dex_name || 'PancakeSwap V2'})
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-800">
              <h2 className="text-base font-bold text-white">Your {token.symbol} Trade History</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Side</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">BNB Value</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">TxHash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {orders.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        {firebaseUser ? `No ${token.symbol} swaps recorded yet.` : 'Sign in to view your token trades.'}
                      </td>
                    </tr>
                  ) : (
                    orders.map((o) => {
                      const statusNorm = String(o.status || 'pending').toLowerCase();
                      return (
                        <tr key={o.id} className="hover:bg-[#111A2E]/60">
                          <td className="py-3 px-4 text-slate-400 whitespace-nowrap">{formatReceiptDate(o.created_at)}</td>
                          <td className="py-3 px-4 font-bold uppercase">
                            <span className={o.order_side === 'sell' ? 'text-amber-400' : 'text-emerald-400'}>
                              {o.order_side}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-white">{formatTokenQty(o.token_amount)}</td>
                          <td className="py-3 px-4 text-right font-mono text-[#FDE68A]">{formatBnb(o.bnb_amount)}</td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5">
                              {statusNorm === 'successful' || statusNorm === 'completed' ? (
                                <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                                  <CheckCircle2 className="w-3 h-3" /> Successful
                                </span>
                              ) : statusNorm === 'failed' ? (
                                <span className="inline-flex items-center gap-1 text-rose-300 font-semibold">
                                  <XCircle className="w-3 h-3" /> Failed
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                                  <Clock className="w-3 h-3" /> Pending
                                </span>
                              )}
                              {statusNorm === 'pending' && o.tx_hash && (
                                <button
                                  type="button"
                                  disabled={retryingOrderId === o.id}
                                  onClick={() => handleRetryVerifyOrder(o)}
                                  className="px-2 py-0.5 rounded bg-[#2563EB] text-white text-[10px] font-semibold"
                                >
                                  {retryingOrderId === o.id ? '...' : 'Retry'}
                                </button>
                              )}
                            </div>
                            {o.failure_reason && (
                              <p className="text-[11px] text-rose-300 mt-0.5 max-w-[180px] truncate" title={o.failure_reason}>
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
        </div>
      </div>
    </div>
  );
};

export const TokenDetailsPage: React.FC<{ tokenId: string }> = ({ tokenId }) => (
  <AppShell activePath="/marketplace">
    <TokenDetailsInner tokenId={tokenId} />
  </AppShell>
);
