import React, { useEffect, useState, useCallback } from 'react';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  ExternalLink,
  Copy,
  Check,
  AlertCircle,
  CheckCircle2,
  Receipt,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CommunityActionStrip } from '../components/CommunityLinks';
import { ReceiptModal, type ReceiptData } from '../components/ReceiptModal';
import { LocationSettingsCard } from '../components/LocationSettingsCard';
import { useAuth } from '../context/AuthContext';
import type { WalletTransactionRecord } from '../types';
import {
  formatBnb,
  formatUsd,
  formatFiat,
  formatTokenQty,
  shortAddress,
  formatReceiptDate,
} from '../utils/format';
import { sendBnbTransfer, waitForTransactionConfirmation } from '../utils/web3Wallet';

const WalletInner: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    publicConfig,
    holdings,
    walletAddress,
    walletProviderType,
    connectingWallet,
    walletError,
    connectWallet,
    fetchWalletBalance,
    fetchWalletTransactions,
    recordPendingDeposit,
    verifyBnbDeposit,
    submitWithdrawal,
    loading,
  } = useAuth();

  const [transactions, setTransactions] = useState<WalletTransactionRecord[]>([]);
  const [txFilter, setTxFilter] = useState<'all' | 'bnb_deposit' | 'bnb_withdrawal' | 'task' | 'token'>('all');
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptData | null>(null);

  const [depositBnb, setDepositBnb] = useState('0.05');
  const [manualTxHash, setManualTxHash] = useState('');
  const [depositing, setDepositing] = useState(false);
  const [depositFeedback, setDepositFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedAddr, setCopiedAddr] = useState(false);

  const [withdrawBnb, setWithdrawBnb] = useState('');
  const [withdrawDest, setWithdrawDest] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawFeedback, setWithdrawFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadWalletData = useCallback(async () => {
    if (!firebaseUser) return;
    const [, list] = await Promise.all([fetchWalletBalance(), fetchWalletTransactions()]);
    setTransactions(list);
  }, [firebaseUser, fetchWalletBalance, fetchWalletTransactions]);

  useEffect(() => {
    loadWalletData();
  }, [loadWalletData]);

  useEffect(() => {
    if (walletAddress && !withdrawDest) {
      setWithdrawDest(walletAddress);
    }
  }, [walletAddress, withdrawDest]);

  const handleCopyTreasury = () => {
    if (!publicConfig.receivingWallet) return;
    navigator.clipboard?.writeText(publicConfig.receivingWallet);
    setCopiedAddr(true);
    setTimeout(() => setCopiedAddr(false), 1800);
  };

  const handleSendWalletDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDepositFeedback(null);
    if (!firebaseUser) {
      window.location.href = '/login';
      return;
    }
    if (!publicConfig.receivingWallet) {
      setDepositFeedback({
        ok: false,
        text: 'Treasury BNB receiving wallet is not configured yet. Contact Admin in /admin settings.',
      });
      return;
    }
    const amt = Number(depositBnb);
    if (!Number.isFinite(amt) || amt <= 0) {
      setDepositFeedback({ ok: false, text: 'Enter a valid BNB deposit amount greater than 0.' });
      return;
    }

    setDepositing(true);
    try {
      let fromAddr = walletAddress;
      if (!fromAddr) {
        const connectedAddr = await connectWallet('metamask');
        if (!connectedAddr) {
          throw new Error('Connect MetaMask, Trust Wallet, or WalletConnect first.');
        }
        fromAddr = connectedAddr;
      }
      const txHash = await sendBnbTransfer({
        from: fromAddr,
        to: publicConfig.receivingWallet,
        amountBnb: amt,
      });
      setManualTxHash(txHash);

      // Persist immediately as Pending so users can track or retry even if browser closes
      await recordPendingDeposit(txHash, amt, fromAddr);
      setDepositFeedback({
        ok: true,
        text: `Transaction broadcasted (${shortAddress(txHash)}). Recording as Pending and awaiting BSC Mainnet confirmation...`,
      });
      await loadWalletData();

      await waitForTransactionConfirmation(txHash);
      const ver = await verifyBnbDeposit(txHash, amt);
      if (ver.pending) {
        setDepositFeedback({
          ok: true,
          text: `${ver.error || 'Awaiting confirmations on BSC Mainnet.'} Saved as Pending — click Verify Now in your ledger below to re-check.`,
        });
        await loadWalletData();
      } else if (!ver.success) {
        setDepositFeedback({
          ok: false,
          text: `${ver.error || 'Deposit could not be verified.'} Saved TxHash ${shortAddress(txHash)}.`,
        });
        await loadWalletData();
      } else {
        setDepositFeedback({
          ok: true,
          text: `Deposit verified on BSC Mainnet! 100% credited (${formatBnb(ver.deposit?.net_amount)}).`,
        });
        setManualTxHash('');
        await loadWalletData();
      }
    } catch (err: any) {
      setDepositFeedback({ ok: false, text: err?.message || 'BNB deposit cancelled or failed.' });
    } finally {
      setDepositing(false);
    }
  };

  const handleVerifyHash = async (e: React.FormEvent) => {
    e.preventDefault();
    setDepositFeedback(null);
    if (!manualTxHash.trim()) return;
    setDepositing(true);
    const res = await verifyBnbDeposit(manualTxHash.trim());
    setDepositing(false);
    if (res.pending) {
      setDepositFeedback({
        ok: true,
        text: res.error || 'Deposit is Pending BSC confirmations. Click Verify Now in a few seconds.',
      });
      await loadWalletData();
    } else if (!res.success) {
      setDepositFeedback({ ok: false, text: res.error || 'Verification failed.' });
      await loadWalletData();
    } else {
      setDepositFeedback({
        ok: true,
        text: `Verified on BSC Mainnet! 100% credited (${formatBnb(res.deposit?.net_amount)}).`,
      });
      setManualTxHash('');
      await loadWalletData();
    }
  };

  const handleRetryPendingDeposit = async (tx: WalletTransactionRecord) => {
    if (!tx.tx_hash) return;
    setDepositFeedback(null);
    setDepositing(true);
    const res = await verifyBnbDeposit(tx.tx_hash, tx.gross_amount);
    setDepositing(false);
    if (res.pending) {
      setDepositFeedback({ ok: true, text: res.error || 'Still waiting for BSC Mainnet confirmations.' });
    } else if (!res.success) {
      setDepositFeedback({ ok: false, text: res.error || 'Verification failed.' });
    } else {
      setDepositFeedback({
        ok: true,
        text: `Pending deposit settled! ${formatBnb(res.deposit?.net_amount)} credited.`,
      });
    }
    await loadWalletData();
  };

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawFeedback(null);
    const amt = Number(withdrawBnb);
    if (!Number.isFinite(amt) || amt <= 0) {
      setWithdrawFeedback({ ok: false, text: 'Enter a valid BNB withdrawal amount.' });
      return;
    }
    setWithdrawing(true);
    const res = await submitWithdrawal(amt, withdrawDest.trim());
    setWithdrawing(false);
    if (!res.success) {
      setWithdrawFeedback({ ok: false, text: res.error || 'Withdrawal submission failed.' });
    } else {
      setWithdrawFeedback({
        ok: true,
        text: `Withdrawal request submitted (${res.withdrawal?.reference}) — status: Pending Admin approval.`,
      });
      setWithdrawBnb('');
      await loadWalletData();
    }
  };

  const filteredTx = transactions.filter((t) => {
    if (txFilter === 'all') return true;
    if (txFilter === 'token') return t.transaction_type === 'token_buy' || t.transaction_type === 'token_sell';
    if (txFilter === 'task') {
      return ['task_earning', 'task_funding', 'task_refund', 'account_activation'].includes(t.transaction_type);
    }
    return t.transaction_type === txFilter;
  });

  const availBnb = userProfile?.bnb_balance ?? userProfile?.balance ?? 0;
  const pendingBnb = userProfile?.pending_balance ?? 0;
  const lockedBnb = userProfile?.locked_budget_balance ?? 0;
  const totalBnb = availBnb + pendingBnb + lockedBnb;

  const fx = userProfile?.liveFx;
  const bnbNgn = fx?.bnbNgn || publicConfig.bnbUsd * 1550;
  const userCur = userProfile?.currency || fx?.userCurrency || 'NGN';
  const ngnToUser = fx?.ngnToUserRate || 1;
  const formatBnbLocal = (bnb: number) => formatFiat(bnb * bnbNgn * ngnToUser, userCur);

  const wdrAmtNum = Number(withdrawBnb) || 0;
  const feePct = publicConfig.platformFeePercent || 30;
  const wdrFeeEst = (wdrAmtNum * feePct) / 100;
  const wdrNetEst = Math.max(0, wdrAmtNum - wdrFeeEst);

  if (!loading && !firebaseUser) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">BNB Smart Chain Wallet</h1>
        <p className="text-sm text-slate-400">Sign in to connect MetaMask or WalletConnect and manage your BNB balance.</p>
        <a
          href="/login"
          className="inline-flex px-6 py-3 rounded-lg bg-[#D4AF37] text-[#070B14] text-sm font-bold hover:bg-[#EAB308]"
        >
          Sign In to Continue
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">BNB Wallet &amp; Ledger</h1>
          <p className="text-sm text-slate-400 mt-1">
            BNB Smart Chain Mainnet · Chain ID {publicConfig.chainId} · Live Gas {publicConfig.gasEstimate.gasPriceGwei} Gwei · Display Currency: {userCur}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/marketplace?action=buy-bnb"
            className="px-3.5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold whitespace-nowrap"
          >
            Buy BNB with Crypto
          </a>
          {!walletAddress ? (
            <>
              <button
                type="button"
                disabled={connectingWallet}
                onClick={() => connectWallet('metamask')}
                className="px-3.5 py-2 rounded-lg bg-[#D4AF37]/20 hover:bg-[#D4AF37]/30 border border-[#D4AF37]/50 disabled:opacity-60 text-[#FDE68A] text-xs font-bold"
              >
                {connectingWallet ? 'Connecting...' : 'MetaMask'}
              </button>
              <button
                type="button"
                disabled={connectingWallet}
                onClick={() => connectWallet('trustwallet')}
                className="px-3.5 py-2 rounded-lg bg-[#0500FF]/20 hover:bg-[#0500FF]/30 border border-[#38BDF8]/50 disabled:opacity-60 text-[#38BDF8] text-xs font-bold"
              >
                Trust Wallet
              </button>
              <button
                type="button"
                disabled={connectingWallet}
                onClick={() => connectWallet('walletconnect')}
                className="px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs font-bold"
              >
                {connectingWallet ? 'Opening...' : 'WalletConnect'}
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1.5 rounded-lg">
                BSC Chain {publicConfig.chainId}
              </span>
              <span className="font-mono text-xs text-slate-300 bg-[#0D1424] border border-slate-800 px-3.5 py-2 rounded-lg">
                {walletProviderType === 'trustwallet'
                  ? 'Trust Wallet'
                  : walletProviderType === 'walletconnect'
                  ? 'WalletConnect'
                  : 'MetaMask'}{' '}
                · {shortAddress(walletAddress)}
              </span>
            </div>
          )}
        </div>
      </div>

      {walletError && (
        <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-200 text-xs flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <span>{walletError}</span>
        </div>
      )}

      {/* 4 KPI Balance Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Available Withdrawable Balance</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#FDE68A]">{formatBnb(availBnb)}</p>
          <p className="text-xs font-mono tabular-nums text-slate-400">
            {formatUsd(availBnb * publicConfig.bnbUsd)} · {formatBnbLocal(availBnb)}
          </p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Pending Task Earnings</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-300">{formatBnb(pendingBnb)}</p>
          <p className="text-xs font-mono tabular-nums text-slate-400">
            {formatBnbLocal(pendingBnb)} · Awaiting review
          </p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Locked Task Escrow</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#38BDF8]">{formatBnb(lockedBnb)}</p>
          <p className="text-xs font-mono tabular-nums text-slate-400">
            {formatBnbLocal(lockedBnb)} · Creator campaigns
          </p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Total Account Value (Earned: {formatBnb(userProfile?.total_earned ?? 0, 4)})</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400">{formatBnb(totalBnb)}</p>
          <p className="text-xs font-mono tabular-nums text-slate-400">
            {formatUsd(totalBnb * publicConfig.bnbUsd)} · Deposited: {formatBnb(userProfile?.total_deposited ?? 0, 4)}
          </p>
        </div>
      </div>

      {/* Deposit & Withdraw Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <ArrowDownLeft className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="text-lg font-bold text-white">Deposit BNB (BSC Mainnet)</h2>
              <p className="text-xs text-slate-400">
                Verified against BNB Smart Chain RPC · 100% credited (30% fee applies only on task/service/withdrawal settlement).
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-400">Treasury Receiving Address (BSC Mainnet)</p>
              <p className="font-mono text-xs text-slate-200 truncate">
                {publicConfig.receivingWallet || 'Not configured yet (set BNB_RECEIVING_WALLET in Admin)'}
              </p>
            </div>
            {publicConfig.receivingWallet && (
              <button
                type="button"
                onClick={handleCopyTreasury}
                className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white shrink-0"
                aria-label="Copy receiving wallet"
              >
                {copiedAddr ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            )}
          </div>

          <form onSubmit={handleSendWalletDeposit} className="space-y-3">
            <label className="block text-xs font-semibold text-slate-300">Send Directly from Connected Wallet (BNB)</label>
            <div className="flex gap-2.5">
              <input
                type="number"
                step="0.001"
                min="0.0001"
                value={depositBnb}
                onChange={(e) => setDepositBnb(e.target.value)}
                className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
              <button
                type="submit"
                disabled={depositing}
                className="px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-60 text-[#070B14] text-xs font-bold whitespace-nowrap"
              >
                {depositing ? 'Processing...' : 'Send & Verify'}
              </button>
            </div>
          </form>

          <form onSubmit={handleVerifyHash} className="space-y-2.5 pt-3 border-t border-slate-800/80">
            <label className="block text-xs font-semibold text-slate-300">
              Or Paste Existing BSC Transaction Hash (0x...)
            </label>
            <div className="flex gap-2.5">
              <input
                type="text"
                value={manualTxHash}
                onChange={(e) => setManualTxHash(e.target.value)}
                placeholder="0x..."
                className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#38BDF8]"
              />
              <button
                type="submit"
                disabled={depositing || !manualTxHash.trim()}
                className="px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap"
              >
                Verify Hash
              </button>
            </div>
          </form>

          {depositFeedback && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                depositFeedback.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              }`}
            >
              {depositFeedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              )}
              <span>{depositFeedback.text}</span>
            </div>
          )}
        </div>

        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <ArrowUpRight className="w-5 h-5 text-[#38BDF8]" />
            <div>
              <h2 className="text-lg font-bold text-white">Request BNB Withdrawal</h2>
              <p className="text-xs text-slate-400">
                Withdrawals deduct {feePct}% platform commission (70% net payout) upon Administrator approval.
              </p>
            </div>
          </div>

          <form onSubmit={handleWithdrawalSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <label className="font-semibold text-slate-300">Withdrawal Amount (BNB)</label>
                <span className="font-mono tabular-nums text-slate-400">Withdrawable: {formatBnb(availBnb)}</span>
              </div>
              <input
                type="number"
                step="0.001"
                min="0.0001"
                required
                value={withdrawBnb}
                onChange={(e) => setWithdrawBnb(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Destination BSC Wallet Address (0x...)</label>
              <input
                type="text"
                required
                value={withdrawDest}
                onChange={(e) => setWithdrawDest(e.target.value)}
                placeholder="0x..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Platform Commission ({feePct}%)</span>
                <span className="font-mono tabular-nums text-amber-300">{formatBnb(wdrFeeEst)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span className="text-white">Net Payout (70%)</span>
                <span className="font-mono tabular-nums text-[#FDE68A]">
                  {formatBnb(wdrNetEst)} · {formatBnbLocal(wdrNetEst)}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={withdrawing}
              className="w-full py-3 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Wallet className="w-4 h-4" />
              <span>{withdrawing ? 'Submitting Request...' : 'Submit Withdrawal Request'}</span>
            </button>
          </form>

          {withdrawFeedback && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                withdrawFeedback.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              }`}
            >
              {withdrawFeedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              )}
              <span>{withdrawFeedback.text}</span>
            </div>
          )}
        </div>
      </div>

      {holdings.length > 0 && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">BEP-20 Token Holdings</h2>
            <a href="/marketplace" className="text-xs font-semibold text-[#38BDF8] hover:underline">
              Trade on Marketplace
            </a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {holdings.map((h) => (
              <div key={h.id} className="p-4 rounded-lg bg-[#070B14] border border-slate-800 flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-white">{h.symbol}</p>
                  <p className="font-mono text-[11px] text-slate-400">{shortAddress(h.contract_address)}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono tabular-nums text-sm font-bold text-[#FDE68A]">
                    {formatTokenQty(h.balance)}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-400">
                    Cost: {formatBnb(h.total_cost_bnb)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Unified Transaction Ledger */}
      <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-white">Transaction &amp; Payment History</h2>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#070B14] border border-slate-800 rounded-lg self-start">
            {[
              { id: 'all', label: 'All' },
              { id: 'bnb_deposit', label: 'Deposits' },
              { id: 'bnb_withdrawal', label: 'Withdrawals' },
              { id: 'task', label: 'Tasks & Activation' },
              { id: 'token', label: 'Swaps' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTxFilter(tab.id as any)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  txFilter === tab.id ? 'bg-[#D4AF37] text-[#070B14]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400">
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4">Type &amp; Details</th>
                <th className="py-3.5 px-4 text-right">Gross</th>
                <th className="py-3.5 px-4 text-right">Fee</th>
                <th className="py-3.5 px-4 text-right">Net</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {filteredTx.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No transactions found for this filter.
                  </td>
                </tr>
              ) : (
                filteredTx.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#111A2E]/60">
                    <td className="py-3 px-4 tabular-nums text-slate-400 whitespace-nowrap">
                      {formatReceiptDate(tx.created_at)}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-white">{tx.description}</p>
                      <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono">
                        <span>{tx.reference}</span>
                        {tx.tx_hash && (
                          <a
                            href={`${publicConfig.explorerUrl}/tx/${tx.tx_hash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#38BDF8] hover:underline inline-flex items-center gap-0.5"
                          >
                            {shortAddress(tx.tx_hash)}
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-white">
                      {formatBnb(tx.gross_amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-300">
                      {formatBnb(tx.platform_fee)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#FDE68A]">
                      {formatBnb(tx.net_amount)}
                    </td>
                    <td className="py-3 px-4 font-semibold capitalize">
                      <div className="flex items-center gap-2">
                        <span
                          className={
                            ['completed', 'paid', 'approved', 'verified', 'successful'].includes(tx.status.toLowerCase())
                              ? 'text-emerald-400'
                              : tx.status.toLowerCase() === 'pending'
                              ? 'text-amber-300'
                              : 'text-rose-400'
                          }
                        >
                          {tx.status}
                        </span>
                        {tx.transaction_type === 'bnb_deposit' &&
                          tx.status.toLowerCase() === 'pending' &&
                          tx.tx_hash && (
                            <button
                              type="button"
                              disabled={depositing}
                              onClick={() => handleRetryPendingDeposit(tx)}
                              className="px-2 py-0.5 rounded bg-[#2563EB]/20 border border-[#2563EB]/50 text-[#38BDF8] hover:bg-[#2563EB]/30 text-[10px] font-bold"
                            >
                              Verify Now
                            </button>
                          )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(tx)}
                        className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <LocationSettingsCard />

      <CommunityActionStrip
        title="Wallet & Payment Community Support"
        subtitle="Questions about BNB Smart Chain deposits, TxHash verification, or withdrawals? Reach our community channels."
      />

      <ReceiptModal
        receipt={selectedReceipt}
        explorerUrl={publicConfig.explorerUrl}
        onClose={() => setSelectedReceipt(null)}
      />
    </div>
  );
};

export const WalletPage: React.FC = () => (
  <AppShell activePath="/wallet">
    <WalletInner />
  </AppShell>
);
