import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Globe,
  Wallet,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  ArrowRight,
  Receipt,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { ReceiptModal, type ReceiptData } from '../components/ReceiptModal';
import { useAuth } from '../context/AuthContext';
import { COUNTRY_OPTIONS } from '../utils/countries';
import { formatBnb, formatFiat, formatNgn, formatUsd, shortAddress } from '../utils/format';
import { sendBnbTransfer, waitForTransactionConfirmation } from '../utils/web3Wallet';

interface ActivationQuoteData {
  country: { code: string; name: string; currency: string; symbol: string };
  ngnAmount: number;
  localCurrency: string;
  localAmount: number;
  rateNgnToLocal: number;
  bnbAmount: number;
  bnbUsd: number;
  bnbNgn: number;
  networkName?: string;
  commissionBnb?: number;
  netBnb?: number;
  commissionNgn?: number;
  netNgn?: number;
  source: string;
  fetchedAt: string;
}

const ActivateInner: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    publicConfig,
    isActivated,
    walletAddress,
    connectWallet,
    authFetch,
    refreshUser,
    resendVerificationEmail,
    loading,
  } = useAuth();

  const [countryCode, setCountryCode] = useState('NG');
  const [quote, setQuote] = useState<ActivationQuoteData | null>(null);
  const [walletBalanceBnb, setWalletBalanceBnb] = useState(0);
  const [receivingWallet, setReceivingWallet] = useState('');
  const [loadingQuote, setLoadingQuote] = useState(true);
  const [manualTxHash, setManualTxHash] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  useEffect(() => {
    if (userProfile?.country) {
      setCountryCode(userProfile.country);
    }
  }, [userProfile?.country]);

  const loadQuote = useCallback(async () => {
    setLoadingQuote(true);
    try {
      const res = await authFetch(`/api/activation/quote?country=${encodeURIComponent(countryCode)}&_=${Date.now()}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setQuote(data.quote);
        setWalletBalanceBnb(Number(data.walletBalanceBnb || 0));
        setReceivingWallet(data.receivingWallet || publicConfig.receivingWallet || '');
      }
    } catch {}
    setLoadingQuote(false);
  }, [countryCode, authFetch, publicConfig.receivingWallet]);

  useEffect(() => {
    loadQuote();
  }, [loadQuote]);

  const handlePayWithWalletBalance = async () => {
    if (!firebaseUser) {
      window.location.href = '/login';
      return;
    }
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/activation/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentMethod: 'wallet_balance', country: countryCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not activate via platform balance.' });
      } else {
        setFeedback({ ok: true, text: 'Account activated successfully! Worker & Creator features unlocked.' });
        if (data.receipt) setReceipt(data.receipt);
        await refreshUser();
      }
    } catch {
      setFeedback({ ok: false, text: 'Network error while activating account.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayOnChain = async () => {
    if (!firebaseUser) {
      window.location.href = '/login';
      return;
    }
    if (!quote || quote.bnbAmount <= 0) {
      setFeedback({ ok: false, text: 'Live BNB activation quote is still loading.' });
      return;
    }
    const target = receivingWallet || publicConfig.receivingWallet;
    if (!target) {
      setFeedback({ ok: false, text: 'Treasury BNB receiving wallet is not configured yet.' });
      return;
    }

    setFeedback(null);
    setSubmitting(true);
    try {
      let fromAddr = walletAddress;
      if (!fromAddr) {
        const connectedAddr = await connectWallet('metamask');
        if (!connectedAddr) throw new Error('Connect MetaMask, Trust Wallet, or WalletConnect to send BNB.');
        fromAddr = connectedAddr;
      }
      const txHash = await sendBnbTransfer({
        from: fromAddr,
        to: target,
        amountBnb: quote.bnbAmount,
      });
      setManualTxHash(txHash);
      await waitForTransactionConfirmation(txHash);

      const res = await authFetch('/api/activation/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentMethod: 'bnb_onchain', txHash, country: countryCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({
          ok: false,
          text: `${data?.error || 'Pending confirmation'} — TxHash ${txHash} saved below; click Verify Activation Hash once confirmed.`,
        });
      } else {
        setFeedback({ ok: true, text: 'On-chain payment confirmed and account activated!' });
        if (data.receipt) setReceipt(data.receipt);
        await refreshUser();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'On-chain activation payment cancelled or failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyManualHash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTxHash.trim()) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/activation/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethod: 'bnb_onchain',
          txHash: manualTxHash.trim(),
          country: countryCode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Transaction verification failed.' });
      } else {
        setFeedback({ ok: true, text: 'Account verified & activated!' });
        if (data.receipt) setReceipt(data.receipt);
        setManualTxHash('');
        await refreshUser();
      }
    } catch {
      setFeedback({ ok: false, text: 'Could not verify transaction hash.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (!loading && !firebaseUser) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">Account Activation Required</h1>
        <p className="text-sm text-slate-400">Sign in or create an account to complete your NGN 5,000 activation.</p>
        <a
          href="/login"
          className="inline-flex px-6 py-3 rounded-lg bg-[#D4AF37] text-[#070B14] text-sm font-bold hover:bg-[#EAB308]"
        >
          Sign In
        </a>
      </div>
    );
  }

  const accountRole = userProfile?.role === 'employer' ? 'employer' : userProfile?.role === 'admin' ? 'admin' : 'earner';
  const roleLabel = accountRole === 'employer' ? 'EMPLOYER ACCOUNT' : accountRole === 'admin' ? 'ADMIN ACCOUNT' : 'EARNER ACCOUNT';
  const primaryDashboardHref = accountRole === 'employer' ? '/employer/dashboard' : accountRole === 'admin' ? '/admin/dashboard' : '/earner/dashboard';

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#FDE68A]">{roleLabel}</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mt-1">Account Activation</h1>
          <p className="text-sm text-slate-400 mt-1">
            One-time NGN 5,000 activation converts live into your local currency &amp; BNB to unlock your{' '}
            {accountRole === 'employer' ? 'Employer campaign dashboard' : 'Earner task workspace'}.
          </p>
        </div>
        <button
          type="button"
          onClick={loadQuote}
          className="px-3.5 py-2 rounded-lg border border-slate-700 bg-[#0D1424] hover:border-slate-600 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingQuote ? 'animate-spin' : ''}`} />
          Refresh Live Rate
        </button>
      </div>

      {firebaseUser && !firebaseUser.emailVerified && (
        <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <span className="text-amber-200">
            Email verification pending for <strong className="text-white">{firebaseUser.email}</strong>. Check your inbox or spam folder.
          </span>
          <button
            type="button"
            onClick={async () => {
              const r = await resendVerificationEmail();
              setFeedback({ ok: r.success, text: r.message });
            }}
            className="px-3 py-1.5 rounded-lg bg-[#0D1424] border border-amber-400/50 text-amber-200 font-semibold hover:bg-slate-900 shrink-0"
          >
            Resend Verification Email
          </button>
        </div>
      )}

      {isActivated ? (
        <div className="bg-[#0D1424] border border-emerald-500/40 rounded-2xl p-8 space-y-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-xl font-bold text-white">Account Active · {roleLabel}</h2>
              <p className="text-sm text-slate-300">
                Your SIMPLE 2X account is verified and unlocked for your {accountRole} dashboard.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <a
              href={primaryDashboardHref}
              className="px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-sm font-bold inline-flex items-center gap-2"
            >
              <span>
                {accountRole === 'employer' ? 'Open Employer Dashboard' : 'Open Earner Dashboard'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </a>
            <a
              href="/wallet"
              className="px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold inline-flex items-center gap-2"
            >
              <span>Open BNB Wallet</span>
              <ArrowRight className="w-4 h-4" />
            </a>
            {receipt && (
              <button
                type="button"
                onClick={() => setReceipt(receipt)}
                className="px-4 py-2.5 rounded-lg border border-slate-700 text-slate-200 text-sm font-semibold inline-flex items-center gap-2"
              >
                <Receipt className="w-4 h-4" />
                View Receipt
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Live Conversion Card */}
          <div className="lg:col-span-5 bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <Globe className="w-5 h-5 text-[#FDE68A]" />
              <h2 className="text-lg font-bold text-white">Live Activation Quote</h2>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Country / Display Currency</label>
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.currency})
                  </option>
                ))}
              </select>
            </div>

            <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Account Type</span>
                <span className="font-bold text-[#FDE68A]">{roleLabel}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Reference Amount</span>
                <span className="font-mono tabular-nums font-semibold text-white">{formatNgn(5000)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Your Local Currency</span>
                <span className="font-mono tabular-nums font-bold text-[#38BDF8]">
                  {quote ? `${quote.localCurrency} (${formatFiat(quote.localAmount, quote.localCurrency)})` : 'Loading...'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Current Exchange Rate (NGN → {quote?.localCurrency || 'USD'})</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {quote ? `1 NGN = ${quote.rateNgnToLocal.toFixed(6)} ${quote.localCurrency}` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Payment Network</span>
                <span className="font-semibold text-white">
                  {quote?.networkName || publicConfig.networkName} (Chain {publicConfig.chainId})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">30% Platform / 70% Ecosystem</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {formatNgn(quote?.commissionNgn ?? 1500)} / {formatNgn(quote?.netNgn ?? 3500)}
                </span>
              </div>
              <div className="border-t border-slate-800 pt-3 flex items-center justify-between">
                <span className="font-semibold text-slate-200">Total Payable (BNB Equivalent)</span>
                <span className="font-mono tabular-nums text-base font-bold text-[#FDE68A]">
                  {quote ? formatBnb(quote.bnbAmount, 6) : '—'}
                </span>
              </div>
              {quote && (
                <p className="text-[11px] text-slate-500">
                  Live rate ({quote.source}) · 1 BNB = {formatUsd(quote.bnbUsd)} ({formatNgn(quote.bnbNgn)})
                </p>
              )}
            </div>

            <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs space-y-1 text-slate-400">
              <p className="font-semibold text-slate-200">Activation Commission Allocation</p>
              <p>
                30% ({quote ? formatBnb(quote.commissionBnb || quote.bnbAmount * 0.3, 6) : 'NGN 1,500'}) supports platform &amp; developer infrastructure; 70% backs platform ecosystem operations.
              </p>
            </div>
          </div>

          {/* Payment Actions */}
          <div className="lg:col-span-7 bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <div>
                <h2 className="text-lg font-bold text-white">Complete Activation Payment</h2>
                <p className="text-xs text-slate-400">
                  Activation unlocks immediately after server-side confirmation.
                </p>
              </div>
            </div>

            {feedback && (
              <div
                className={`p-3.5 rounded-lg border text-xs flex items-start gap-2 ${
                  feedback.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                }`}
              >
                {feedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {/* Option 1: Pay via Platform Wallet Balance */}
            <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">Pay Using Platform Wallet Balance</span>
                <span className="font-mono tabular-nums text-[#FDE68A]">
                  Available: {formatBnb(walletBalanceBnb, 6)}
                </span>
              </div>
              <button
                type="button"
                disabled={submitting || loadingQuote || !quote || walletBalanceBnb < (quote?.bnbAmount || 0)}
                onClick={handlePayWithWalletBalance}
                className="w-full py-2.5 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <Wallet className="w-4 h-4" />
                <span>
                  {walletBalanceBnb >= (quote?.bnbAmount || 999)
                    ? `Activate Now (${formatBnb(quote?.bnbAmount || 0, 6)} from Wallet)`
                    : 'Insufficient Platform BNB Balance (Deposit or Pay On-Chain)'}
                </span>
              </button>
            </div>

            {/* Option 2: Direct On-Chain BNB Payment */}
            <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">Pay Directly on BNB Smart Chain Mainnet</span>
                <span className="font-mono text-slate-400">
                  {walletAddress ? shortAddress(walletAddress) : 'Wallet Not Connected'}
                </span>
              </div>

              <div className="text-[11px] font-mono text-slate-400 break-all">
                Treasury: {receivingWallet || publicConfig.receivingWallet || 'Configured by Admin'}
              </div>

              <button
                type="button"
                disabled={submitting || loadingQuote || !quote}
                onClick={handlePayOnChain}
                className="w-full py-3 px-4 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-60 text-[#070B14] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Verifying Activation on BSC...'
                    : `Pay ${quote ? formatBnb(quote.bnbAmount, 6) : ''} via MetaMask / WalletConnect`}
                </span>
              </button>

              <form onSubmit={handleVerifyManualHash} className="pt-3 border-t border-slate-800 space-y-2">
                <label className="block text-[11px] font-semibold text-slate-400">
                  Already sent {quote ? formatBnb(quote.bnbAmount, 6) : 'BNB'} to Treasury? Verify TxHash:
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualTxHash}
                    onChange={(e) => setManualTxHash(e.target.value)}
                    placeholder="0x..."
                    className="flex-1 px-3 py-2 rounded-lg bg-[#0D1424] border border-slate-800 font-mono text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#38BDF8]"
                  />
                  <button
                    type="submit"
                    disabled={submitting || !manualTxHash.trim()}
                    className="px-4 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Verify Activation Hash
                  </button>
                </div>
              </form>

              {manualTxHash && (
                <a
                  href={`${publicConfig.explorerUrl}/tx/${manualTxHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-[#38BDF8] hover:underline inline-flex items-center gap-1"
                >
                  Inspect on BscScan
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      <ReceiptModal
        receipt={receipt}
        explorerUrl={publicConfig.explorerUrl}
        onClose={() => setReceipt(null)}
      />
    </div>
  );
};

export const ActivatePage: React.FC = () => (
  <AppShell activePath="/activate-account">
    <ActivateInner />
  </AppShell>
);
