import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ShieldAlert,
  Play,
  Send,
  X,
  ArrowUpRight,
  Search,
  Wallet,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CommunityActionStrip } from '../components/CommunityLinks';
import { CloudinaryEvidenceUploader, type CloudinaryUploadedAsset } from '../components/CloudinaryEvidenceUploader';
import { ReceiptModal, type ReceiptData } from '../components/ReceiptModal';
import { useAuth } from '../context/AuthContext';
import type {
  TaskRecord,
  TaskSubmissionRecord,
  TaskPaymentRecord,
  EarnerWalletRecord,
  CryptoPayoutRecord,
} from '../types';
import { formatBnb, formatReceiptDate, shortAddress } from '../utils/format';

type EarnerTab = 'available' | 'active' | 'upload' | 'submissions' | 'earnings' | 'withdraw' | 'history';

const WorkerInner: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    publicConfig,
    isAdmin,
    walletAddress,
    connectWallet,
    authFetch,
    fetchWalletBalance,
    loading,
  } = useAuth();

  const [tab, setTab] = useState<EarnerTab>('available');
  const [availableTasks, setAvailableTasks] = useState<TaskRecord[]>([]);
  const [mySubmissions, setMySubmissions] = useState<TaskSubmissionRecord[]>([]);
  const [legacyPayments, setLegacyPayments] = useState<TaskPaymentRecord[]>([]);
  const [earnerWallets, setEarnerWallets] = useState<EarnerWalletRecord[]>([]);
  const [cryptoPayouts, setCryptoPayouts] = useState<CryptoPayoutRecord[]>([]);
  const [feePercent, setFeePercent] = useState<number>(30);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [tokenFilter, setTokenFilter] = useState('all');
  const [networkFilter, setNetworkFilter] = useState('all');

  const [busy, setBusy] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  // Proof submission state (supports multiple screenshots)
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [proofText, setProofText] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [primaryAsset, setPrimaryAsset] = useState<CloudinaryUploadedAsset | null>(null);
  const [extraAssets, setExtraAssets] = useState<CloudinaryUploadedAsset[]>([]);
  const [docAssets, setDocAssets] = useState<CloudinaryUploadedAsset[]>([]);

  // Withdrawal state
  const [withdrawWalletKey, setWithdrawWalletKey] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawDest, setWithdrawDest] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [tasksRes, dashRes] = await Promise.all([
        authFetch(`/api/tasks?_=${Date.now()}`, { cache: 'no-store' }),
        firebaseUser ? authFetch(`/api/tasks/crypto/dashboard?_=${Date.now()}`, { cache: 'no-store' }) : Promise.resolve(null),
      ]);
      const tData = await tasksRes.json().catch(() => null);
      if (tData?.success) {
        setAvailableTasks(tData.availableTasks || []);
        setMySubmissions(tData.mySubmissions || []);
        setLegacyPayments(tData.myTaskPayments || []);
        if (tData.commissionPercent) setFeePercent(Number(tData.commissionPercent));
      }
      if (dashRes) {
        const dData = await dashRes.json().catch(() => null);
        if (dData?.success) {
          setEarnerWallets(dData.earnerWallets || []);
          setCryptoPayouts(dData.payouts || []);
          if (!withdrawWalletKey && (dData.earnerWallets || []).length > 0) {
            const first = dData.earnerWallets[0];
            setWithdrawWalletKey(`${first.chain_id}:${first.token_address}`);
          }
        }
      }
    } catch {}
  }, [authFetch, firebaseUser, withdrawWalletKey]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (walletAddress && !withdrawDest) setWithdrawDest(walletAddress);
  }, [walletAddress, withdrawDest]);

  const tokenOptions = useMemo(() => {
    const s = new Set<string>();
    availableTasks.forEach((t) => s.add((t.token_symbol || 'BNB').toUpperCase()));
    return Array.from(s).sort();
  }, [availableTasks]);

  const networkOptions = useMemo(() => {
    const s = new Set<string>();
    availableTasks.forEach((t) => s.add(t.network_name || 'BNB Smart Chain Mainnet'));
    return Array.from(s).sort();
  }, [availableTasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return availableTasks.filter((t) => {
      const sym = (t.token_symbol || 'BNB').toUpperCase();
      const net = t.network_name || 'BNB Smart Chain Mainnet';
      if (tokenFilter !== 'all' && sym !== tokenFilter) return false;
      if (networkFilter !== 'all' && net !== networkFilter) return false;
      if (q && !`${t.title} ${t.description} ${t.category} ${sym} ${net}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [availableTasks, searchQuery, tokenFilter, networkFilter]);

  const activeSubs = mySubmissions.filter((s) => s.status === 'started' || s.status === 'resubmit_requested');
  const pendingSubs = mySubmissions.filter((s) => s.status === 'pending');
  const approvedSubs = mySubmissions.filter((s) => s.status === 'approved');
  const rejectedSubs = mySubmissions.filter((s) => s.status === 'rejected');
  const submissionByTaskId = new Map(mySubmissions.map((s) => [s.task_id, s]));

  const selectedUploadTask =
    availableTasks.find((t) => t.id === selectedTaskId) ||
    (() => {
      const s = activeSubs.find((x) => x.task_id === selectedTaskId);
      if (!s) return null;
      return {
        id: s.task_id,
        creator_id: '',
        title: s.task_title || s.task_id,
        description: '',
        category: s.task_category || 'Task',
        instructions: s.task_instructions || 'Follow instructions and upload proof.',
        instructions_file_url: s.instructions_file_url,
        reference_image_url: s.reference_image_url,
        supporting_doc_url: s.supporting_doc_url,
        evidence_requirements: s.evidence_requirements || 'Screenshot required.',
        workers_required: 1,
        completed_workers: 0,
        reward_ngn: s.reward_ngn,
        reward_bnb: s.reward_bnb,
        total_budget_ngn: s.reward_ngn,
        total_budget_bnb: s.reward_bnb,
        currency: s.token_symbol || 'BNB',
        token_symbol: s.token_symbol || 'BNB',
        gross_reward_per_slot: s.gross_reward_crypto,
        fee_per_slot: s.fee_crypto,
        net_reward_per_slot: s.net_reward_crypto,
        status: 'active',
        created_at: '',
      } as TaskRecord;
    })();

  const handleStartTask = async (task: TaskRecord) => {
    if (!firebaseUser) {
      window.location.href = '/login';
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/tasks/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: task.id, walletAddress: walletAddress || undefined }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setFeedback({ ok: false, text: json?.error || 'Could not accept task.' });
      } else {
        setSelectedTaskId(task.id);
        setProofText('');
        setProofUrl('');
        setPrimaryAsset(null);
        setExtraAssets([]);
        setDocAssets([]);
        setTab('upload');
        setFeedback({ ok: true, text: `Accepted "${task.title}". Complete it and upload your proof screenshots.` });
        await loadData();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not accept task.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTaskId) {
      setFeedback({ ok: false, text: 'Select an active task first.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const allExtra = [
        ...extraAssets.map((a) => ({
          url: a.url,
          publicId: a.publicId,
          format: a.format,
          bytes: a.bytes,
          caption: a.fileName || undefined,
          proofType: 'screenshot',
        })),
        ...docAssets.map((a) => ({
          url: a.url,
          publicId: a.publicId,
          format: a.format,
          bytes: a.bytes,
          caption: a.fileName || undefined,
          proofType: 'document',
        })),
      ];
      const res = await authFetch('/api/tasks/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: selectedTaskId,
          proofText: proofText.trim(),
          proofUrl: proofUrl.trim() || undefined,
          evidenceImageUrl: primaryAsset?.url || undefined,
          evidencePublicId: primaryAsset?.publicId || undefined,
          evidenceFormat: primaryAsset?.format || undefined,
          evidenceBytes: primaryAsset?.bytes || undefined,
          proofs: allExtra,
          walletAddress: walletAddress || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setFeedback({ ok: false, text: json?.error || 'Proof submission failed.' });
      } else {
        setFeedback({ ok: true, text: 'Proof submitted! The task creator has been notified for review.' });
        setProofText('');
        setProofUrl('');
        setPrimaryAsset(null);
        setExtraAssets([]);
        setDocAssets([]);
        setTab('submissions');
        await Promise.all([loadData(), fetchWalletBalance()]);
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Proof submission failed.' });
    } finally {
      setBusy(false);
    }
  };

  const selectedWithdrawWallet = earnerWallets.find(
    (w) => `${w.chain_id}:${w.token_address}` === withdrawWalletKey
  );

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWithdrawWallet) {
      setFeedback({ ok: false, text: 'No approved crypto balance selected.' });
      return;
    }
    setWithdrawing(true);
    setFeedback(null);
    try {
      const dest = (withdrawDest || walletAddress || '').trim();
      const res = await authFetch('/api/tasks/crypto/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chainId: selectedWithdrawWallet.chain_id,
          tokenAddress: selectedWithdrawWallet.token_address,
          amount: withdrawAmount.trim(),
          recipientAddress: dest,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setFeedback({ ok: false, text: json?.error || 'Withdrawal request failed.' });
      } else {
        setFeedback({ ok: true, text: json.message || 'Withdrawal request submitted.' });
        setWithdrawAmount('');
        setTab('history');
        await loadData();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Withdrawal failed.' });
    } finally {
      setWithdrawing(false);
    }
  };

  const handleVerifyPayout = async (payoutId: string) => {
    setVerifyingId(payoutId);
    setFeedback(null);
    try {
      const res = await authFetch('/api/tasks/crypto/verify-payout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payoutId }),
      });
      const json = await res.json().catch(() => ({}));
      if (json?.confirmed) {
        setFeedback({ ok: true, text: 'Payout confirmed on the blockchain!' });
      } else if (json?.success) {
        setFeedback({ ok: true, text: json.message || 'Still awaiting blockchain confirmation.' });
      } else {
        setFeedback({ ok: false, text: json?.error || 'Verification failed or pending.' });
      }
      await loadData();
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Network error verifying payout.' });
    } finally {
      setVerifyingId(null);
    }
  };

  const isWrongRole = Boolean(firebaseUser && !isAdmin && userProfile?.role === 'employer');

  if (!loading && !firebaseUser) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">Earners Dashboard</h1>
        <p className="text-sm text-slate-400">
          Sign in as an Earner to browse funded crypto tasks, submit screenshots as proof, and withdraw confirmed earnings.
        </p>
        <div className="flex items-center justify-center gap-3">
          <a href="/login" className="px-6 py-3 rounded-lg bg-[#D4AF37] text-[#070B14] text-sm font-bold hover:bg-[#EAB308]">
            Sign In
          </a>
          <a href="/signup?role=earner" className="px-6 py-3 rounded-lg border border-slate-700 text-white text-sm font-semibold hover:border-slate-500">
            Register as Earner
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#FDE68A]">Earners Workspace</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Earners Dashboard</h1>
          <p className="text-sm text-slate-400 mt-1">
            Browse funded crypto tasks, view exact gross / {feePercent}% fee / {100 - feePercent}% net reward before accepting, upload proof screenshots, and withdraw to your connected wallet.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-2 rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={() => connectWallet('metamask')}
            className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Wallet className="w-3.5 h-3.5" />
            {walletAddress ? shortAddress(walletAddress) : 'Connect Wallet'}
          </button>
        </div>
      </div>

      {isWrongRole && (
        <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-100">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>Signed in as a Task Creator / Employer account. Visit Workers / Task Creators to manage campaigns.</span>
          </div>
          <a href="/employer/dashboard" className="px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-bold whitespace-nowrap">
            Go to Workers
          </a>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Available Funded Tasks</p>
          <p className="text-2xl font-bold font-mono text-white">{availableTasks.length}</p>
          <p className="text-[11px] text-slate-400">Verified escrow only</p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">My Active Tasks</p>
          <p className="text-2xl font-bold font-mono text-[#38BDF8]">{activeSubs.length}</p>
          <p className="text-[11px] text-slate-400">{pendingSubs.length} pending review</p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Approved Tasks</p>
          <p className="text-2xl font-bold font-mono text-emerald-400">{approvedSubs.length}</p>
          <p className="text-[11px] text-slate-400">{rejectedSubs.length} rejected</p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Crypto Token Balances</p>
          <p className="text-2xl font-bold font-mono text-[#FDE68A]">{earnerWallets.length}</p>
          <p className="text-[11px] text-slate-400">Approved networks/tokens</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-[#0D1424] border border-slate-800 rounded-xl">
        {[
          { id: 'available', label: `Available Tasks (${availableTasks.length})` },
          { id: 'active', label: `My Active Tasks (${activeSubs.length})` },
          { id: 'upload', label: 'Upload Proof' },
          { id: 'submissions', label: `My Submissions (${mySubmissions.length})` },
          { id: 'earnings', label: `My Crypto Earnings (${earnerWallets.length})` },
          { id: 'withdraw', label: 'Withdraw' },
          { id: 'history', label: 'Transaction History' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as EarnerTab)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === item.id ? 'bg-[#D4AF37] text-[#070B14]' : 'text-slate-400 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2.5 ${
            feedback.ok
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* AVAILABLE TASKS */}
      {tab === 'available' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0D1424] border border-slate-800 text-xs text-white"
              />
            </div>
            <select
              value={tokenFilter}
              onChange={(e) => setTokenFilter(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#0D1424] border border-slate-800 text-xs text-white"
            >
              <option value="all">All Cryptocurrencies</option>
              {tokenOptions.map((sym) => (
                <option key={sym} value={sym}>{sym}</option>
              ))}
            </select>
            <select
              value={networkFilter}
              onChange={(e) => setNetworkFilter(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#0D1424] border border-slate-800 text-xs text-white"
            >
              <option value="all">All Networks</option>
              {networkOptions.map((net) => (
                <option key={net} value={net}>{net}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredTasks.length === 0 ? (
              <div className="md:col-span-2 lg:col-span-3 bg-[#0D1424] border border-slate-800 rounded-xl p-12 text-center text-sm text-slate-400">
                No funded tasks match your filters right now. Unfunded tasks are hidden until payment is confirmed on-chain.
              </div>
            ) : (
              filteredTasks.map((task) => {
                const sym = task.token_symbol || 'BNB';
                const gross = task.gross_reward_per_slot || String(task.reward_bnb || 0);
                const fee = task.fee_per_slot || 'Included';
                const net = task.net_reward_per_slot || String(task.net_worker_reward_bnb ?? task.reward_bnb ?? 0);
                const existing = submissionByTaskId.get(task.id);
                const isOwn = task.creator_id === firebaseUser?.uid;

                return (
                  <div key={task.id} className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between">
                    <div>
                      {task.task_image_url && (
                        <img src={task.task_image_url} alt={task.title} className="w-full h-36 object-cover border-b border-slate-800" />
                      )}
                      <div className="p-5 space-y-3">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[#38BDF8]">
                            {task.network_name || 'BSC'} {Number(task.is_testnet) === 1 ? '(Testnet)' : ''}
                          </span>
                          <span className="font-mono text-slate-400">
                            {task.completed_workers}/{task.workers_required} slots
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-white leading-snug">{task.title}</h3>
                        <p className="text-xs text-slate-300 line-clamp-3">{task.description}</p>
                        <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="text-slate-400">Gross Task Reward</span>
                            <span className="font-mono text-white">{gross} {sym}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">Developer Fee ({feePercent}%)</span>
                            <span className="font-mono text-amber-300">{fee} {task.fee_per_slot ? sym : ''}</span>
                          </div>
                          <div className="flex justify-between font-bold pt-1 border-t border-slate-800">
                            <span className="text-white">You Receive ({100 - feePercent}%)</span>
                            <span className="font-mono text-emerald-400">{net} {sym}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="px-5 pb-5">
                      {isWrongRole || isOwn ? (
                        <span className="block text-center py-2.5 rounded-lg border border-slate-800 text-xs text-slate-500">
                          {isOwn ? 'Your Task' : 'Earner Account Required'}
                        </span>
                      ) : existing ? (
                        existing.status === 'started' || existing.status === 'resubmit_requested' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTaskId(task.id);
                              setTab('upload');
                            }}
                            className="w-full py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            {existing.status === 'resubmit_requested' ? 'Resubmit Proof' : 'Upload Proof'}
                          </button>
                        ) : (
                          <span className="block text-center py-2.5 rounded-lg border border-slate-800 text-xs font-semibold uppercase text-emerald-400">
                            {existing.status}
                          </span>
                        )
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStartTask(task)}
                          className="w-full py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5" /> Accept Task
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* MY ACTIVE TASKS */}
      {tab === 'active' && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl divide-y divide-slate-800/70">
          {activeSubs.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-400">No active tasks yet. Accept a funded task from Available Tasks.</p>
          ) : (
            activeSubs.map((s) => (
              <div key={s.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">{s.task_title}</span>
                    {s.status === 'resubmit_requested' && (
                      <span className="text-[10px] font-bold uppercase text-amber-300">· Another Proof Requested</span>
                    )}
                  </div>
                  <p className="font-mono text-[#FDE68A]">
                    Net Reward: {s.net_reward_crypto || formatBnb(s.net_worker_bnb, 5)} {s.token_symbol || 'BNB'}
                  </p>
                  {s.review_note && <p className="text-amber-200/90">Creator note: {s.review_note}</p>}
                  {s.instructions_file_url && (
                    <a href={s.instructions_file_url} target="_blank" rel="noopener noreferrer" className="text-[#38BDF8] hover:underline inline-flex items-center gap-1">
                      View Instruction Image <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTaskId(s.task_id);
                    setTab('upload');
                  }}
                  className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold shrink-0"
                >
                  Upload Proof
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* UPLOAD PROOF */}
      {tab === 'upload' && (
        <form onSubmit={handleSubmitProof} className="bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-4 max-w-2xl">
          <h2 className="text-lg font-bold text-white">Upload Task Proof</h2>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Select Active Task</label>
            <select
              value={selectedTaskId}
              onChange={(e) => setSelectedTaskId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
            >
              <option value="">Choose an accepted task...</option>
              {activeSubs.map((s) => (
                <option key={s.id} value={s.task_id}>
                  {s.task_title} ({s.net_reward_crypto || s.net_worker_bnb} {s.token_symbol || 'BNB'})
                </option>
              ))}
            </select>
          </div>

          {selectedUploadTask && (
            <div className="p-4 rounded-lg bg-[#070B14] border border-slate-800 text-xs space-y-2">
              <p className="font-semibold text-white">Instructions</p>
              <p className="text-slate-300 whitespace-pre-line">{selectedUploadTask.instructions}</p>
              <p className="font-semibold text-[#38BDF8] pt-1">Proof Required</p>
              <p className="text-slate-300">{selectedUploadTask.evidence_requirements}</p>
              {(selectedUploadTask.instructions_file_url ||
                selectedUploadTask.reference_image_url ||
                selectedUploadTask.supporting_doc_url) && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800">
                  {selectedUploadTask.instructions_file_url && (
                    <a
                      href={selectedUploadTask.instructions_file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded bg-[#0D1424] border border-slate-700 text-[#38BDF8] hover:underline inline-flex items-center gap-1"
                    >
                      Instruction Image <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {selectedUploadTask.reference_image_url && (
                    <a
                      href={selectedUploadTask.reference_image_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded bg-[#0D1424] border border-slate-700 text-[#38BDF8] hover:underline inline-flex items-center gap-1"
                    >
                      Reference Screenshot <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {selectedUploadTask.supporting_doc_url && (
                    <a
                      href={selectedUploadTask.supporting_doc_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded bg-[#0D1424] border border-slate-700 text-[#FDE68A] hover:underline inline-flex items-center gap-1"
                    >
                      Supporting Document <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Completion Notes / Username / Tx Link</label>
            <textarea
              rows={3}
              required
              value={proofText}
              onChange={(e) => setProofText(e.target.value)}
              placeholder="Describe the completed task steps..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Supporting Proof URL (Optional)</label>
            <input
              type="url"
              value={proofUrl}
              onChange={(e) => setProofUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
            />
          </div>

          <CloudinaryEvidenceUploader
            category="task-evidence"
            relatedId={selectedTaskId || undefined}
            submissionId={activeSubs.find((x) => x.task_id === selectedTaskId)?.id}
            label="Task Completion Screenshot / Photo (JPG, PNG, WEBP)"
            helperText="Upload from gallery or capture directly with your phone camera (max 10MB)."
            currentUrl={primaryAsset?.url}
            currentViewUrl={primaryAsset?.viewUrl}
            onUploaded={(asset) => setPrimaryAsset(asset)}
            onClear={() => setPrimaryAsset(null)}
          />

          <div className="space-y-2">
            <CloudinaryEvidenceUploader
              category="task-evidence"
              relatedId={selectedTaskId || undefined}
              submissionId={activeSubs.find((x) => x.task_id === selectedTaskId)?.id}
              multi
              buttonText="Attach Extra Image / Photo"
              label="Supporting Images / Photographic Evidence (Optional)"
              helperText="Attach additional completion screenshots or camera photos."
              onUploaded={(asset) => setExtraAssets((prev) => [...prev, asset])}
            />
            {extraAssets.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                {extraAssets.map((a, idx) => (
                  <div key={a.publicId || idx} className="relative rounded-lg overflow-hidden border border-slate-700 bg-[#070B14]">
                    <img src={a.viewUrl || a.url} alt={a.fileName || `Supporting proof ${idx + 1}`} className="w-full h-20 object-cover" />
                    <button
                      type="button"
                      onClick={() => setExtraAssets((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] text-rose-300 hover:text-white"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <CloudinaryEvidenceUploader
              category="task-documents"
              relatedId={selectedTaskId || undefined}
              submissionId={activeSubs.find((x) => x.task_id === selectedTaskId)?.id}
              allowDocuments
              allowCamera={false}
              multi
              buttonText="Attach Task Document (PDF/DOC/DOCX/TXT)"
              label="Required Task Documents (Optional)"
              helperText="Upload PDF, DOC, DOCX, or TXT files up to 10MB via signed Cloudinary upload."
              onUploaded={(asset) => setDocAssets((prev) => [...prev, asset])}
            />
            {docAssets.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {docAssets.map((d, idx) => (
                  <div
                    key={d.publicId || idx}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#070B14] border border-slate-700 text-xs"
                  >
                    <a
                      href={d.viewUrl || d.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#FDE68A] hover:underline truncate inline-flex items-center gap-1.5"
                    >
                      <span>{d.fileName || `Document ${idx + 1}`}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setDocAssets((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[11px] text-rose-300 hover:text-white shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={busy || !selectedTaskId}
            className="w-full py-3 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-50 text-[#070B14] text-sm font-bold flex items-center justify-center gap-2"
          >
            <Send className="w-4 h-4" />
            <span>{busy ? 'Submitting Proof...' : 'Submit Completed Task Proof'}</span>
          </button>
        </form>
      )}

      {/* MY SUBMISSIONS */}
      {tab === 'submissions' && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4">Task</th>
                  <th className="py-3 px-4">Proof</th>
                  <th className="py-3 px-4 text-right">Net Reward ({100 - feePercent}%)</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {mySubmissions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">No submissions yet.</td>
                  </tr>
                ) : (
                  mySubmissions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 px-4">
                        <p className="font-bold text-white">{s.task_title}</p>
                        <p className="text-[11px] text-slate-400">{s.network_name || 'BSC'}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-300 max-w-xs">
                        <p className="truncate">{s.proof_text || '—'}</p>
                        {s.evidence_image_url && (
                          <a href={s.evidence_image_url} target="_blank" rel="noopener noreferrer" className="text-[#38BDF8] hover:underline inline-flex items-center gap-1">
                            Screenshot <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#FDE68A]">
                        {s.net_reward_crypto || formatBnb(s.net_worker_bnb, 5)} {s.token_symbol || 'BNB'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`uppercase text-[10px] font-bold ${
                            s.status === 'approved'
                              ? 'text-emerald-400'
                              : s.status === 'pending'
                                ? 'text-amber-300'
                                : s.status === 'resubmit_requested'
                                  ? 'text-[#38BDF8]'
                                  : 'text-rose-400'
                          }`}
                        >
                          {s.status.replace('_', ' ')}
                        </span>
                        {s.review_note && <p className="text-[11px] text-slate-400">{s.review_note}</p>}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-400 whitespace-nowrap">
                        {formatReceiptDate(s.reviewed_at || s.submitted_at || s.started_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MY CRYPTO EARNINGS */}
      {tab === 'earnings' && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-800">
            <h2 className="text-base font-bold text-white">Approved Crypto Earnings</h2>
            <p className="text-xs text-slate-400">Real per-network balances credited after task approval ({100 - feePercent}% net after {feePercent}% developer fee).</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4">Network / Token</th>
                  <th className="py-3 px-4 text-right">Available</th>
                  <th className="py-3 px-4 text-right">Pending Withdrawal</th>
                  <th className="py-3 px-4 text-right">Withdrawn</th>
                  <th className="py-3 px-4 text-right">Total Earned</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {earnerWallets.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No approved crypto earnings yet. Complete a funded task to earn cryptocurrency.
                    </td>
                  </tr>
                ) : (
                  earnerWallets.map((w) => (
                    <tr key={w.id}>
                      <td className="py-3 px-4">
                        <p className="font-bold text-white">{w.token_symbol}</p>
                        <p className="text-[11px] text-slate-400">
                          {w.network_name} {w.is_testnet === 1 ? '(Testnet)' : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-400 font-bold">{w.available_balance} {w.token_symbol}</td>
                      <td className="py-3 px-4 text-right font-mono text-amber-300">{w.pending_balance} {w.token_symbol}</td>
                      <td className="py-3 px-4 text-right font-mono text-slate-300">{w.withdrawn_balance} {w.token_symbol}</td>
                      <td className="py-3 px-4 text-right font-mono text-[#FDE68A]">{w.total_earned} {w.token_symbol}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setWithdrawWalletKey(`${w.chain_id}:${w.token_address}`);
                            setWithdrawAmount(w.available_balance);
                            setTab('withdraw');
                          }}
                          className="text-[#D4AF37] hover:underline font-semibold inline-flex items-center gap-1"
                        >
                          Withdraw <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* WITHDRAW */}
      {tab === 'withdraw' && (
        <form onSubmit={handleWithdraw} className="bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-4 max-w-lg">
          <h2 className="text-lg font-bold text-white">Withdraw Cryptocurrency</h2>
          <p className="text-xs text-slate-400">
            The {feePercent}% developer fee was already deducted when your task was approved — zero extra fee on withdrawal. Payouts are only marked Confirmed after blockchain receipt verification.
          </p>
          {earnerWallets.length === 0 ? (
            <p className="text-xs text-amber-300">No approved crypto balances available to withdraw yet.</p>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Token &amp; Network</label>
                <select
                  value={withdrawWalletKey}
                  onChange={(e) => setWithdrawWalletKey(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                >
                  {earnerWallets.map((w) => (
                    <option key={w.id} value={`${w.chain_id}:${w.token_address}`}>
                      {w.available_balance} {w.token_symbol} — {w.network_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Amount ({selectedWithdrawWallet?.token_symbol || ''})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  placeholder={selectedWithdrawWallet?.available_balance || '0.0'}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Connected Receiving Wallet Address (0x...)</label>
                <input
                  type="text"
                  required
                  value={withdrawDest}
                  onChange={(e) => setWithdrawDest(e.target.value)}
                  placeholder="0x..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
                />
              </div>
              <button
                type="submit"
                disabled={withdrawing}
                className="w-full py-3 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-50 text-[#070B14] text-sm font-bold"
              >
                {withdrawing ? 'Submitting...' : 'Request Crypto Withdrawal'}
              </button>
            </>
          )}
        </form>
      )}

      {/* TRANSACTION HISTORY */}
      {tab === 'history' && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-800">
            <h2 className="text-base font-bold text-white">Payout &amp; Withdrawal History</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Type / Network</th>
                  <th className="py-3 px-4 text-right">Net Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Blockchain Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {cryptoPayouts.length === 0 && legacyPayments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">No crypto payouts recorded yet.</td>
                  </tr>
                ) : (
                  <>
                    {cryptoPayouts.map((cp) => (
                      <tr key={cp.id}>
                        <td className="py-3 px-4 text-slate-400 whitespace-nowrap">{formatReceiptDate(cp.created_at)}</td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-white capitalize">{cp.payout_type.replace('_', ' ')} {cp.task_title ? `· ${cp.task_title}` : ''}</p>
                          <p className="text-[11px] text-slate-400">{cp.network_name}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-400">{cp.net_amount} {cp.token_symbol}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`uppercase text-[10px] font-bold ${
                              cp.status === 'confirmed'
                                ? 'text-emerald-400'
                                : cp.status === 'failed'
                                  ? 'text-rose-400'
                                  : 'text-amber-300'
                            }`}
                          >
                            {cp.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          {cp.explorer_url && cp.tx_hash && (
                            <a href={cp.explorer_url} target="_blank" rel="noopener noreferrer" className="text-[#38BDF8] hover:underline font-mono inline-flex items-center gap-1">
                              {shortAddress(cp.tx_hash)} <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {cp.status !== 'confirmed' && (cp.thirdweb_tx_id || cp.tx_hash) && (
                            <button
                              type="button"
                              disabled={verifyingId === cp.id}
                              onClick={() => handleVerifyPayout(cp.id)}
                              className="text-[#D4AF37] hover:underline font-semibold"
                            >
                              {verifyingId === cp.id ? 'Checking...' : 'Verify On-Chain'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {legacyPayments.map((p) => (
                      <tr key={`leg-${p.id}`}>
                        <td className="py-3 px-4 text-slate-400 whitespace-nowrap">{formatReceiptDate(p.created_at)}</td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-white">{p.task_title || p.task_id}</p>
                          <p className="text-[11px] font-mono text-slate-400">{p.reference}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#FDE68A]">
                          {p.net_amount_crypto ? `${p.net_amount_crypto} ${p.token_symbol || ''}` : formatBnb(p.net_worker_bnb, 5)}
                        </td>
                        <td className="py-3 px-4 uppercase text-[10px] text-emerald-400">{p.status}</td>
                        <td className="py-3 px-4 text-right text-slate-400">Escrow Record</td>
                      </tr>
                    ))}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CommunityActionStrip
        title="Earner Community & Support"
        subtitle="Connect with fellow Earners on Telegram and WhatsApp for proof tips and payout updates."
      />

      <ReceiptModal receipt={receipt} explorerUrl={publicConfig.explorerUrl} onClose={() => setReceipt(null)} />
    </div>
  );
};

export const WorkerDashboardPage: React.FC = () => (
  <AppShell activePath="/earner/dashboard">
    <WorkerInner />
  </AppShell>
);
