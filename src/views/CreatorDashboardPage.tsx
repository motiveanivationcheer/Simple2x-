import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  PlusCircle,
  Wallet,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Upload,
  ExternalLink,
  ShieldAlert,
  Receipt,
  X,
  Eye,
  RotateCcw,
  Coins,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { parseUnits } from 'viem';
import { AppShell } from '../components/AppShell';
import { CommunityActionStrip } from '../components/CommunityLinks';
import { ReceiptModal, type ReceiptData } from '../components/ReceiptModal';
import { CloudinaryEvidenceUploader, type CloudinaryUploadedAsset } from '../components/CloudinaryEvidenceUploader';
import { useAuth } from '../context/AuthContext';
import type { TaskRecord, TaskSubmissionRecord, TaskPaymentRecord, TaskProofRecord } from '../types';
import { formatBnb, formatBigIntUnits, formatReceiptDate, shortAddress } from '../utils/format';
import {
  executePreparedEvmTx,
  switchToNetwork,
  waitForTransactionConfirmation,
} from '../utils/web3Wallet';
import { getNetworkByChainId, getExplorerTxUrl } from '../lib/chains';

type CreatorTab = 'create' | 'tasks' | 'submissions' | 'proofs' | 'payments' | 'history';

interface NetworkOption {
  id: string;
  chainId: number;
  chainIdHex: string;
  name: string;
  shortName: string;
  isTestnet: boolean;
  nativeCurrency: { name: string; symbol: string; decimals: number };
  explorerUrl: string;
  tokenStandard: string;
  escrowReceivingAddress: string | null;
  treasuryConfigured: boolean;
  tokens: Array<{
    address: string;
    symbol: string;
    name: string;
    decimals: number;
    isNative: boolean;
  }>;
}

const CreatorInner: React.FC = () => {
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

  const [tab, setTab] = useState<CreatorTab>('create');
  const [myTasks, setMyTasks] = useState<TaskRecord[]>([]);
  const [reviewQueue, setReviewQueue] = useState<TaskSubmissionRecord[]>([]);
  const [spendingHistory, setSpendingHistory] = useState<TaskPaymentRecord[]>([]);
  const [allProofs, setAllProofs] = useState<TaskProofRecord[]>([]);
  const [networkOptions, setNetworkOptions] = useState<NetworkOption[]>([]);
  const [feePercent, setFeePercent] = useState<number>(30);
  const [subFilter, setSubFilter] = useState<'all' | 'pending' | 'resubmit_requested' | 'approved' | 'rejected'>('all');

  // Create Crypto Task form
  const [includeTestnets, setIncludeTestnets] = useState(true);
  const [selectedChainId, setSelectedChainId] = useState<number>(97); // Default BSC Testnet for safe testing
  const [selectedTokenAddr, setSelectedTokenAddr] = useState<string>('native');
  const [customTokenAddr, setCustomTokenAddr] = useState('');
  const [customTokenSymbol, setCustomTokenSymbol] = useState('');
  const [customTokenDecimals, setCustomTokenDecimals] = useState('18');
  const [useCustomToken, setUseCustomToken] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Web3 & On-Chain');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [evidenceReq, setEvidenceReq] = useState('Upload a clear screenshot showing the completed action and your username/address.');
  const [workersRequired, setWorkersRequired] = useState('5');
  const [rewardAmount, setRewardAmount] = useState('10');
  const [deadline, setDeadline] = useState('');
  const [taskImageAsset, setTaskImageAsset] = useState<CloudinaryUploadedAsset | null>(null);
  const [instructionAsset, setInstructionAsset] = useState<CloudinaryUploadedAsset | null>(null);
  const [referenceAsset, setReferenceAsset] = useState<CloudinaryUploadedAsset | null>(null);
  const [supportingDocAsset, setSupportingDocAsset] = useState<CloudinaryUploadedAsset | null>(null);
  const [fundNow, setFundNow] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [fundingTaskId, setFundingTaskId] = useState<string | null>(null);
  const [busySubId, setBusySubId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  // Review modals
  const [reviewModal, setReviewModal] = useState<{
    sub: TaskSubmissionRecord;
    mode: 'reject' | 'request_proof';
  } | null>(null);
  const [reviewReason, setReviewReason] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const loadCreatorData = useCallback(async () => {
    try {
      const [tasksRes, optRes, dashRes] = await Promise.all([
        authFetch(`/api/tasks?_=${Date.now()}`, { cache: 'no-store' }),
        authFetch(`/api/tasks/crypto/options?_=${Date.now()}`, { cache: 'no-store' }),
        firebaseUser ? authFetch(`/api/tasks/crypto/dashboard?_=${Date.now()}`, { cache: 'no-store' }) : Promise.resolve(null),
      ]);
      const tData = await tasksRes.json().catch(() => null);
      if (tData?.success) {
        setMyTasks(tData.myCreatedTasks || []);
        setReviewQueue(tData.creatorReviewQueue || []);
        setSpendingHistory(tData.myTaskPayments || []);
      }
      const oData = await optRes.json().catch(() => null);
      if (oData?.success) {
        setNetworkOptions(oData.networks || []);
        setFeePercent(Number(oData.feePercent ?? 30));
        if ((oData.networks || []).length > 0 && !oData.networks.some((n: NetworkOption) => n.chainId === selectedChainId)) {
          const preferred = oData.networks.find((n: NetworkOption) => n.isTestnet) || oData.networks[0];
          setSelectedChainId(preferred.chainId);
        }
      }
      if (dashRes) {
        const dData = await dashRes.json().catch(() => null);
        if (dData?.success) {
          setAllProofs(dData.proofs || []);
        }
      }
    } catch {}
  }, [authFetch, firebaseUser, selectedChainId]);

  useEffect(() => {
    loadCreatorData();
  }, [loadCreatorData]);

  const visibleNetworks = useMemo(
    () => networkOptions.filter((n) => (includeTestnets ? true : !n.isTestnet)),
    [networkOptions, includeTestnets]
  );

  const selectedNetwork = useMemo(
    () => networkOptions.find((n) => n.chainId === selectedChainId) || visibleNetworks[0] || null,
    [networkOptions, visibleNetworks, selectedChainId]
  );

  const selectedToken = useMemo(() => {
    if (useCustomToken) {
      return {
        address: customTokenAddr.trim(),
        symbol: (customTokenSymbol.trim() || 'TOKEN').toUpperCase(),
        decimals: Math.min(Math.max(Math.floor(Number(customTokenDecimals) || 18), 0), 36),
        isNative: false,
      };
    }
    const list = selectedNetwork?.tokens || [];
    return list.find((t) => t.address.toLowerCase() === selectedTokenAddr.toLowerCase()) || list[0] || {
      address: 'native',
      symbol: selectedNetwork?.nativeCurrency.symbol || 'BNB',
      decimals: selectedNetwork?.nativeCurrency.decimals || 18,
      isNative: true,
    };
  }, [selectedNetwork, selectedTokenAddr, useCustomToken, customTokenAddr, customTokenSymbol, customTokenDecimals]);

  // Exact bigint fee & budget preview
  const preview = useMemo(() => {
    const slots = Math.max(0, Math.floor(Number(workersRequired) || 0));
    const dec = selectedToken.decimals;
    const raw = rewardAmount.trim();
    if (!raw || !/^\d+(\.\d+)?$/.test(raw) || slots <= 0) {
      return { valid: false, grossSlot: '0', feeSlot: '0', netSlot: '0', totalBudget: '0' };
    }
    try {
      const grossWei = parseUnits(raw, dec);
      if (grossWei <= 0n) return { valid: false, grossSlot: '0', feeSlot: '0', netSlot: '0', totalBudget: '0' };
      const bps = BigInt(Math.round(feePercent * 100));
      const feeWei = (grossWei * bps) / 10000n;
      const netWei = grossWei - feeWei;
      const totalWei = grossWei * BigInt(slots);
      const dispDec = Math.min(dec, 6);
      return {
        valid: true,
        grossSlot: formatBigIntUnits(grossWei, dec, dispDec),
        feeSlot: formatBigIntUnits(feeWei, dec, dispDec),
        netSlot: formatBigIntUnits(netWei, dec, dispDec),
        totalBudget: formatBigIntUnits(totalWei, dec, dispDec),
      };
    } catch {
      return { valid: false, grossSlot: '0', feeSlot: '0', netSlot: '0', totalBudget: '0' };
    }
  }, [rewardAmount, workersRequired, selectedToken.decimals, feePercent]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      window.location.href = '/login';
      return;
    }
    if (!selectedNetwork || !preview.valid) {
      setFeedback({ ok: false, text: 'Enter valid network, token, reward amount, and slot count.' });
      return;
    }
    if (fundNow && !selectedNetwork.escrowReceivingAddress) {
      setFeedback({
        ok: false,
        text: `No developer treasury / escrow address is configured for ${selectedNetwork.name}. Configure it in Admin → Multichain & API first.`,
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const createRes = await authFetch('/api/tasks/crypto/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          category,
          description: description.trim(),
          instructions: instructions.trim(),
          evidenceRequirements: evidenceReq.trim(),
          taskImageUrl: taskImageAsset?.url || undefined,
          taskImagePublicId: taskImageAsset?.publicId || undefined,
          instructionsFileUrl: instructionAsset?.url || undefined,
          instructionsPublicId: instructionAsset?.publicId || undefined,
          referenceImageUrl: referenceAsset?.url || undefined,
          referenceImagePublicId: referenceAsset?.publicId || undefined,
          supportingDocUrl: supportingDocAsset?.url || undefined,
          supportingDocPublicId: supportingDocAsset?.publicId || undefined,
          supportingDocFormat: supportingDocAsset?.format || undefined,
          deadline: deadline || undefined,
          workersRequired: Math.floor(Number(workersRequired)),
          rewardAmount: rewardAmount.trim(),
          chainId: selectedNetwork.chainId,
          tokenAddress: selectedToken.address,
          tokenSymbol: selectedToken.symbol,
          tokenDecimals: selectedToken.decimals,
          creatorWalletAddress: walletAddress || undefined,
        }),
      });
      const createData = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createData?.success) {
        setFeedback({ ok: false, text: createData?.error || 'Could not create task.' });
        return;
      }

      const taskId = createData.task?.id;
      if (fundNow && createData.fundingInstructions?.tx && taskId) {
        let fromAddr = walletAddress;
        if (!fromAddr) {
          fromAddr = await connectWallet('metamask');
          if (!fromAddr) {
            setFeedback({
              ok: false,
              text: 'Task saved as Unfunded Draft. Connect MetaMask, Trust Wallet, or WalletConnect and click Fund Task in My Tasks.',
            });
            setTab('tasks');
            await loadCreatorData();
            return;
          }
        }
        const netObj = getNetworkByChainId(selectedNetwork.chainId);
        if (netObj) {
          await switchToNetwork(netObj.chainId);
        }
        const tx = createData.fundingInstructions.tx;
        const txHash = await executePreparedEvmTx({
          from: fromAddr,
          chainId: selectedNetwork.chainId,
          transaction: {
            to: tx.to,
            data: tx.data,
            value: tx.value,
          },
        });
        await waitForTransactionConfirmation(txHash, undefined, 90_000);

        const fundRes = await authFetch('/api/tasks/crypto/fund', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            taskId,
            txHash,
            creatorWalletAddress: fromAddr,
          }),
        });
        const fundData = await fundRes.json().catch(() => ({}));
        if (!fundRes.ok || !fundData?.success) {
          setFeedback({
            ok: false,
            text: `Transaction broadcast (${shortAddress(txHash)}), awaiting verification: ${fundData?.error || 'retry Verify Funding in My Tasks.'}`,
          });
        } else {
          setFeedback({
            ok: true,
            text: `Task "${title}" funded with ${preview.totalBudget} ${selectedToken.symbol} on ${selectedNetwork.shortName} and verified on-chain!`,
          });
        }
      } else {
        setFeedback({
          ok: true,
          text: `Task "${title}" saved as Unfunded Draft. Fund it on-chain in My Tasks to unlock slots for earners.`,
        });
      }

      setTitle('');
      setDescription('');
      setInstructions('');
      setTaskImageAsset(null);
      setInstructionAsset(null);
      setReferenceAsset(null);
      setSupportingDocAsset(null);
      setTab('tasks');
      await Promise.all([loadCreatorData(), fetchWalletBalance()]);
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Task creation or funding cancelled.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleFundExistingTask = async (task: TaskRecord) => {
    setFeedback(null);
    setFundingTaskId(task.id);
    try {
      const chainId = Number(task.chain_id || 56);
      const net = getNetworkByChainId(chainId);
      const netOpt = networkOptions.find((n) => n.chainId === chainId);
      const recipient = task.escrow_receiving_address || netOpt?.escrowReceivingAddress;
      if (!net || !recipient) {
        throw new Error(`Escrow receiving wallet is not configured for ${task.network_name || chainId}.`);
      }

      let fromAddr = walletAddress;
      if (!fromAddr) {
        fromAddr = await connectWallet('metamask');
        if (!fromAddr) throw new Error('Connect your wallet to fund this task.');
      }
      await switchToNetwork(net.chainId);

      const dec = Number(task.token_decimals || 18);
      const totalWei = parseUnits(String(task.total_budget_crypto || '0'), dec);
      if (totalWei <= 0n) throw new Error('Invalid task budget amount.');

      const isNative = !task.token_address || task.token_address === 'native';
      let txHash = '';
      if (isNative) {
        txHash = await executePreparedEvmTx({
          from: fromAddr,
          chainId: net.chainId,
          transaction: {
            to: recipient,
            data: '0x',
            value: `0x${totalWei.toString(16)}`,
          },
        });
      } else {
        const { encodeFunctionData } = await import('viem');
        const data = encodeFunctionData({
          abi: [
            {
              name: 'transfer',
              type: 'function',
              stateMutability: 'nonpayable',
              inputs: [
                { name: 'recipient', type: 'address' },
                { name: 'amount', type: 'uint256' },
              ],
              outputs: [{ name: '', type: 'bool' }],
            },
          ],
          functionName: 'transfer',
          args: [recipient as `0x${string}`, totalWei],
        });
        txHash = await executePreparedEvmTx({
          from: fromAddr,
          chainId: net.chainId,
          transaction: {
            to: task.token_address!,
            data,
            value: '0x0',
          },
        });
      }

      await waitForTransactionConfirmation(txHash, undefined, 90_000);
      const res = await authFetch('/api/tasks/crypto/fund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: task.id, txHash, creatorWalletAddress: fromAddr }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setFeedback({ ok: false, text: json?.error || 'Could not verify funding tx yet.' });
      } else {
        setFeedback({ ok: true, text: `Task "${task.title}" verified on-chain and activated for earners!` });
        await loadCreatorData();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Task funding failed or cancelled.' });
    } finally {
      setFundingTaskId(null);
    }
  };

  const handleReviewSubmission = async (
    submissionId: string,
    decision: 'approve' | 'reject' | 'request_proof',
    note?: string
  ) => {
    const cleanNote = String(note || '').trim();
    if ((decision === 'reject' || decision === 'request_proof') && cleanNote.length < 3) {
      setFeedback({ ok: false, text: 'Enter a clear explanation (minimum 3 characters).' });
      return;
    }
    setBusySubId(submissionId);
    setFeedback(null);
    try {
      const res = await authFetch('/api/tasks/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId,
          decision,
          reviewNote: decision === 'approve' ? 'Approved by Task Creator' : cleanNote,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setFeedback({ ok: false, text: json?.error || `Failed to ${decision} submission.` });
      } else {
        setFeedback({
          ok: true,
          text:
            decision === 'approve'
              ? 'Submission approved! 30% developer fee recorded once and 70% net reward credited to earner.'
              : decision === 'request_proof'
                ? 'Requested another proof from earner with your explanation.'
                : 'Submission rejected with explanation sent to earner.',
        });
        setReviewModal(null);
        setReviewReason('');
        await Promise.all([loadCreatorData(), fetchWalletBalance()]);
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Review failed.' });
    } finally {
      setBusySubId(null);
    }
  };

  const pendingReviews = reviewQueue.filter((s) => s.status === 'pending');
  const fundedTasks = myTasks.filter((t) => t.funding_status === 'funded' || t.funding_status === 'depleted');
  const unfundedTasks = myTasks.filter((t) => t.funding_status === 'unfunded');
  const completedTasks = myTasks.filter((t) => t.status === 'completed');
  const isWrongRole = Boolean(firebaseUser && !isAdmin && userProfile?.role !== 'employer');
  const filteredSubs =
    subFilter === 'all' ? reviewQueue : reviewQueue.filter((s) => s.status === subFilter);

  if (!loading && !firebaseUser) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">Workers / Task Creators Dashboard</h1>
        <p className="text-sm text-slate-400">
          Sign in as an Employer/Worker Creator to publish crypto tasks, fund budgets on-chain, inspect proofs, and approve rewards.
        </p>
        <div className="flex items-center justify-center gap-3">
          <a href="/login" className="px-6 py-3 rounded-lg bg-[#2563EB] text-white text-sm font-bold hover:bg-[#1D4ED8]">
            Sign In
          </a>
          <a href="/signup?role=employer" className="px-6 py-3 rounded-lg border border-slate-700 text-white text-sm font-semibold hover:border-slate-500">
            Register Creator Account
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#38BDF8]">
            Workers / Task Creators{userProfile?.business_name ? ` · ${userProfile.business_name}` : ''}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Task Creator Dashboard</h1>
          <p className="text-sm text-slate-400 mt-1">
            Fund tasks in real crypto across mainnets or testnets. Each approved submission routes {feePercent}% developer fee once and credits {100 - feePercent}% to the earner.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadCreatorData}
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
            <span>You are signed in as an Earner account. Switch to an Employer/Creator account to publish funded tasks.</span>
          </div>
          <a href="/earner/dashboard" className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#070B14] text-xs font-bold whitespace-nowrap">
            Go to Earners
          </a>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Tasks Created</p>
          <p className="text-2xl font-bold font-mono text-white">{myTasks.length}</p>
          <p className="text-[11px] text-slate-400">{fundedTasks.length} funded · {unfundedTasks.length} unfunded</p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Pending Reviews</p>
          <p className="text-2xl font-bold font-mono text-amber-300">{pendingReviews.length}</p>
          <p className="text-[11px] text-slate-400">{reviewQueue.length} total submissions</p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Uploaded Proofs</p>
          <p className="text-2xl font-bold font-mono text-[#38BDF8]">{allProofs.length}</p>
          <p className="text-[11px] text-slate-400">Ready for creator inspection</p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Completed Tasks</p>
          <p className="text-2xl font-bold font-mono text-emerald-400">{completedTasks.length}</p>
          <p className="text-[11px] text-slate-400">{feePercent}% developer fee per approval</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-[#0D1424] border border-slate-800 rounded-xl">
        {[
          { id: 'create', label: 'Create Task' },
          { id: 'tasks', label: `My Tasks (${myTasks.length})` },
          { id: 'submissions', label: `Task Submissions (${pendingReviews.length})` },
          { id: 'proofs', label: `Review Proofs (${allProofs.length})` },
          { id: 'payments', label: 'Task Payments' },
          { id: 'history', label: 'Transaction History' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as CreatorTab)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === item.id ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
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

      {/* CREATE TASK */}
      {tab === 'create' && (
        <form onSubmit={handleCreateTask} className="bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-5 max-w-3xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-[#FDE68A]" /> Create &amp; Fund Cryptocurrency Task
            </h2>
            <label className="flex items-center gap-1.5 text-xs text-amber-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeTestnets}
                onChange={(e) => setIncludeTestnets(e.target.checked)}
                className="rounded border-slate-700 bg-[#070B14]"
              />
              Show Testnets (Recommended First)
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Blockchain Network</label>
              <select
                value={selectedChainId}
                onChange={(e) => {
                  const cid = Number(e.target.value);
                  setSelectedChainId(cid);
                  setSelectedTokenAddr('native');
                  setUseCustomToken(false);
                }}
                className="w-full px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
              >
                {visibleNetworks.map((n) => (
                  <option key={n.chainId} value={n.chainId}>
                    {n.name} {n.isTestnet ? '(Testnet)' : '(Mainnet)'}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">Cryptocurrency Reward</label>
                <label className="text-[10px] text-[#38BDF8] cursor-pointer flex items-center gap-1">
                  <input type="checkbox" checked={useCustomToken} onChange={(e) => setUseCustomToken(e.target.checked)} />
                  Custom token
                </label>
              </div>
              {!useCustomToken ? (
                <select
                  value={selectedTokenAddr}
                  onChange={(e) => setSelectedTokenAddr(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                >
                  {(selectedNetwork?.tokens || []).map((t) => (
                    <option key={t.address} value={t.address}>
                      {t.symbol} — {t.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="0x... contract"
                    value={customTokenAddr}
                    onChange={(e) => setCustomTokenAddr(e.target.value)}
                    className="col-span-2 px-2.5 py-2 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-[11px] text-white"
                  />
                  <input
                    type="text"
                    placeholder="SYM"
                    value={customTokenSymbol}
                    onChange={(e) => setCustomTokenSymbol(e.target.value)}
                    className="px-2.5 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-[11px] text-white"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Gross Reward per Slot ({selectedToken.symbol})
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={rewardAmount}
                onChange={(e) => setRewardAmount(e.target.value)}
                placeholder="10"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Available Task Slots</label>
              <input
                type="number"
                min="1"
                max="10000"
                required
                value={workersRequired}
                onChange={(e) => setWorkersRequired(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Deadline (Optional)</label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Task Title</label>
              <input
                type="text"
                required
                minLength={4}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Test dApp Swap and Submit Screenshot"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
              >
                <option value="Web3 & On-Chain">Web3 &amp; On-Chain</option>
                <option value="Social & Engagement">Social &amp; Engagement</option>
                <option value="App & Product Testing">App &amp; Product Testing</option>
                <option value="Community Growth">Community Growth</option>
                <option value="Content & Reviews">Content &amp; Reviews</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Task Description</label>
            <textarea
              rows={2}
              required
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain what earners need to accomplish..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Step-by-Step Task Instructions</label>
            <textarea
              rows={3}
              required
              minLength={8}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="1. Open... 2. Complete... 3. Screenshot confirmation..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Proof Submission Requirements</label>
            <input
              type="text"
              required
              value={evidenceReq}
              onChange={(e) => setEvidenceReq(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-[#070B14]/60 border border-slate-800">
            <CloudinaryEvidenceUploader
              category="campaign-images"
              label="Task Cover Image"
              helperText="JPG, PNG, or WEBP up to 10MB."
              currentUrl={taskImageAsset?.url}
              currentViewUrl={taskImageAsset?.viewUrl}
              onUploaded={(asset) => setTaskImageAsset(asset)}
              onClear={() => setTaskImageAsset(null)}
            />
            <CloudinaryEvidenceUploader
              category="task-instructions"
              label="Task Instruction Image"
              helperText="Visual step-by-step guide (JPG, PNG, WEBP)."
              currentUrl={instructionAsset?.url}
              currentViewUrl={instructionAsset?.viewUrl}
              onUploaded={(asset) => setInstructionAsset(asset)}
              onClear={() => setInstructionAsset(null)}
            />
            <CloudinaryEvidenceUploader
              category="task-instructions"
              label="Reference Screenshot"
              helperText="Show earners an example of acceptable proof."
              currentUrl={referenceAsset?.url}
              currentViewUrl={referenceAsset?.viewUrl}
              onUploaded={(asset) => setReferenceAsset(asset)}
              onClear={() => setReferenceAsset(null)}
            />
            <CloudinaryEvidenceUploader
              category="task-documents"
              allowDocuments
              allowCamera={false}
              label="Supporting Document (Optional)"
              helperText="PDF, DOC, DOCX, or TXT up to 10MB."
              currentUrl={supportingDocAsset?.url}
              currentViewUrl={supportingDocAsset?.viewUrl}
              onUploaded={(asset) => setSupportingDocAsset(asset)}
              onClear={() => setSupportingDocAsset(null)}
            />
          </div>

          {/* Transparent Budget & 30% Fee Breakdown */}
          <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Network / Token</span>
              <span className="font-semibold text-white">
                {selectedNetwork?.name || '—'} · {selectedToken.symbol}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Gross Reward per Slot (100%)</span>
              <span className="font-mono text-white">
                {preview.grossSlot} {selectedToken.symbol}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Developer Fee ({feePercent}% per approved task)</span>
              <span className="font-mono text-amber-300">
                {preview.feeSlot} {selectedToken.symbol}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Earner Receives ({100 - feePercent}% net)</span>
              <span className="font-mono text-emerald-400">
                {preview.netSlot} {selectedToken.symbol}
              </span>
            </div>
            <div className="flex justify-between font-bold pt-2 border-t border-slate-800">
              <span className="text-white">Total Task Budget ({workersRequired || 0} slots)</span>
              <span className="font-mono text-[#FDE68A]">
                {preview.totalBudget} {selectedToken.symbol}
              </span>
            </div>
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Escrow / Treasury Receiving Address</span>
              <span className="font-mono">
                {selectedNetwork?.escrowReceivingAddress
                  ? shortAddress(selectedNetwork.escrowReceivingAddress)
                  : 'Not configured yet (set in Admin)'}
              </span>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={fundNow}
              onChange={(e) => setFundNow(e.target.checked)}
              className="rounded border-slate-700 bg-[#070B14]"
            />
            <span>Fund task budget immediately from my connected wallet (unfunded drafts stay hidden from earners)</span>
          </label>

          <button
            type="submit"
            disabled={submitting || isWrongRole || !preview.valid}
            className="w-full py-3 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-50 text-[#070B14] text-sm font-bold flex items-center justify-center gap-2"
          >
            <Coins className="w-4 h-4" />
            <span>
              {submitting
                ? 'Creating & Verifying On-Chain...'
                : fundNow
                  ? `Fund ${preview.totalBudget} ${selectedToken.symbol} & Publish Task`
                  : 'Save as Unfunded Draft'}
            </span>
          </button>
        </form>
      )}

      {/* MY TASKS */}
      {tab === 'tasks' && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-800">
            <h2 className="text-base font-bold text-white">My Tasks ({myTasks.length})</h2>
            <p className="text-xs text-slate-400">Unfunded tasks remain hidden from earners until on-chain funding is confirmed.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4">Task</th>
                  <th className="py-3 px-4">Network / Token</th>
                  <th className="py-3 px-4 text-right">Budget</th>
                  <th className="py-3 px-4 text-right">Remaining</th>
                  <th className="py-3 px-4 text-right">Slots</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {myTasks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">No tasks created yet.</td>
                  </tr>
                ) : (
                  myTasks.map((t) => {
                    const sym = t.token_symbol || 'BNB';
                    const isUnfunded = t.funding_status === 'unfunded';
                    return (
                      <tr key={t.id} className="hover:bg-[#111A2E]/60">
                        <td className="py-3 px-4">
                          <p className="font-bold text-white">{t.title}</p>
                          <p className="text-[11px] text-slate-400">{t.category}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-300">
                          {t.network_name || 'BSC'} {Number(t.is_testnet) === 1 && <span className="text-[10px] text-amber-400">(Testnet)</span>}
                          <span className="block font-mono text-[11px] text-[#38BDF8]">{sym}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-white">
                          {t.total_budget_crypto ? `${t.total_budget_crypto} ${sym}` : formatBnb(t.total_budget_bnb, 5)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#FDE68A]">
                          {t.remaining_budget_crypto ? `${t.remaining_budget_crypto} ${sym}` : formatBnb(t.remaining_budget_bnb ?? 0, 5)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-white">
                          {t.completed_workers}/{t.workers_required}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-[11px] font-semibold uppercase ${
                              isUnfunded ? 'text-amber-300' : t.status === 'completed' ? 'text-emerald-400' : 'text-[#38BDF8]'
                            }`}
                          >
                            {isUnfunded ? 'Unfunded' : t.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {isUnfunded ? (
                            <button
                              type="button"
                              disabled={fundingTaskId === t.id}
                              onClick={() => handleFundExistingTask(t)}
                              className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#070B14] font-bold text-[11px]"
                            >
                              {fundingTaskId === t.id ? 'Funding...' : 'Fund On-Chain'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setTab('submissions')}
                              className="text-[#38BDF8] hover:underline font-semibold"
                            >
                              View Queue
                            </button>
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

      {/* TASK SUBMISSIONS & REVIEW */}
      {(tab === 'submissions' || tab === 'proofs') && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                {tab === 'proofs' ? 'Inspect Uploaded Proofs' : 'Task Submissions'}
              </h2>
              <p className="text-xs text-slate-400">
                Approve verified proof ({100 - feePercent}% net to earner, {feePercent}% developer fee), request another proof, or reject with explanation.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {(['all', 'pending', 'resubmit_requested', 'approved', 'rejected'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSubFilter(st)}
                  className={`px-2.5 py-1 rounded-lg border font-semibold ${
                    subFilter === st ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]' : 'border-slate-800 text-slate-400'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-slate-800/70">
            {filteredSubs.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-400">No submissions match this filter.</p>
            ) : (
              filteredSubs.map((sub) => {
                const sym = sub.token_symbol || 'BNB';
                const proofs = sub.proofs || [];
                return (
                  <div key={sub.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white">{sub.task_title}</span>
                        <span
                          className={`uppercase text-[10px] font-bold ${
                            sub.status === 'approved'
                              ? 'text-emerald-400'
                              : sub.status === 'pending'
                                ? 'text-amber-300'
                                : sub.status === 'resubmit_requested'
                                  ? 'text-[#38BDF8]'
                                  : 'text-rose-400'
                          }`}
                        >
                          · {sub.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-slate-400">
                        Earner: <span className="text-slate-200">{sub.worker_name || sub.worker_email}</span>
                        {sub.earner_wallet_address && (
                          <span className="ml-2 font-mono text-[11px] text-[#38BDF8]">
                            {shortAddress(sub.earner_wallet_address)}
                          </span>
                        )}
                      </p>
                      {sub.gross_reward_crypto && (
                        <p className="font-mono text-[11px] text-slate-300">
                          Gross: {sub.gross_reward_crypto} {sym} · Fee ({feePercent}%): {sub.fee_crypto} {sym} · Net: <span className="text-emerald-400">{sub.net_reward_crypto} {sym}</span>
                        </p>
                      )}
                      {sub.proof_text && <p className="text-slate-200">{sub.proof_text}</p>}
                      {sub.review_note && <p className="text-[11px] text-amber-200/90">Review note: {sub.review_note}</p>}
                      <div className="flex flex-wrap gap-2.5 pt-1">
                        {sub.evidence_image_url && (
                          <button
                            type="button"
                            onClick={() => setPreviewUrl(sub.evidence_image_url || null)}
                            className="px-2.5 py-1 rounded bg-[#070B14] border border-slate-700 text-[#FDE68A] hover:border-[#D4AF37] inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" /> Primary Screenshot
                          </button>
                        )}
                        {proofs.map((p, idx) => (
                          p.proof_type === 'link' ? (
                            <a
                              key={p.id}
                              href={p.proof_url || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 rounded bg-[#070B14] border border-slate-700 text-[#38BDF8] inline-flex items-center gap-1"
                            >
                              Proof Link {idx + 1} <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : p.proof_type === 'document' ? (
                            <a
                              key={p.id}
                              href={p.view_url || p.proof_url || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 rounded bg-[#070B14] border border-slate-700 text-[#FDE68A] hover:border-[#D4AF37] inline-flex items-center gap-1"
                            >
                              <FileText className="w-3 h-3" /> Document #{idx + 1}
                            </a>
                          ) : (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setPreviewUrl(p.view_url || p.proof_url || null)}
                              className="px-2.5 py-1 rounded bg-[#070B14] border border-slate-700 text-slate-200 inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" /> Proof #{idx + 1}
                            </button>
                          )
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {sub.status === 'pending' ? (
                        <>
                          <button
                            type="button"
                            disabled={busySubId === sub.id}
                            onClick={() => handleReviewSubmission(sub.id, 'approve')}
                            className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={busySubId === sub.id}
                            onClick={() => {
                              setReviewModal({ sub, mode: 'request_proof' });
                              setReviewReason('');
                            }}
                            className="px-3 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Request Proof
                          </button>
                          <button
                            type="button"
                            disabled={busySubId === sub.id}
                            onClick={() => {
                              setReviewModal({ sub, mode: 'reject' });
                              setReviewReason('');
                            }}
                            className="px-3 py-2 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </>
                      ) : (
                        <span className="font-mono text-slate-400">
                          {formatReceiptDate(sub.reviewed_at || sub.submitted_at)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TASK PAYMENTS & TRANSACTION HISTORY */}
      {(tab === 'payments' || tab === 'history') && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-800">
            <h2 className="text-base font-bold text-white">
              {tab === 'payments' ? 'Task Payments & Escrow Allocation' : 'Transaction History'}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Developer Fee</th>
                  <th className="py-3 px-4 text-right">Status / Tx</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {myTasks.length === 0 && spendingHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">No task payments recorded yet.</td>
                  </tr>
                ) : (
                  <>
                    {myTasks.map((t) => {
                      const net = getNetworkByChainId(Number(t.chain_id || 56));
                      const sym = t.token_symbol || 'BNB';
                      return (
                        <tr key={`fund-${t.id}`}>
                          <td className="py-3 px-4 text-slate-400 whitespace-nowrap">{formatReceiptDate(t.created_at)}</td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-white">Task Escrow Funding · {t.title}</p>
                            <p className="text-[11px] text-slate-400">{t.network_name || 'BSC'}</p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[#FDE68A]">
                            {t.total_budget_crypto ? `${t.total_budget_crypto} ${sym}` : formatBnb(t.total_budget_bnb, 5)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-amber-300">{feePercent}% on approval</td>
                          <td className="py-3 px-4 text-right">
                            {t.funding_tx_hash && net ? (
                              <a
                                href={getExplorerTxUrl(net, t.funding_tx_hash)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#38BDF8] hover:underline font-mono inline-flex items-center gap-1"
                              >
                                {shortAddress(t.funding_tx_hash)} <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="uppercase text-[10px] text-amber-300">{t.funding_status || t.status}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {spendingHistory.map((p) => (
                      <tr key={`pay-${p.id}`}>
                        <td className="py-3 px-4 text-slate-400 whitespace-nowrap">{formatReceiptDate(p.created_at)}</td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-white">Approved Reward · {p.task_title || p.task_id}</p>
                          <p className="text-[11px] text-slate-400">{p.worker_email || p.worker_id}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-400">
                          {p.net_amount_crypto ? `${p.net_amount_crypto} ${p.token_symbol || ''}` : formatBnb(p.net_worker_bnb, 5)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-amber-300">
                          {p.fee_amount_crypto ? `${p.fee_amount_crypto} ${p.token_symbol || ''}` : formatBnb(p.commission_bnb, 5)}
                        </td>
                        <td className="py-3 px-4 text-right uppercase text-[10px] text-emerald-400">{p.status}</td>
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
        title="Task Creator Support"
        subtitle="Need assistance funding crypto escrow on testnet/mainnet or reviewing proofs? Reach us on Telegram or WhatsApp."
      />

      {reviewModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setReviewModal(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleReviewSubmission(reviewModal.sub.id, reviewModal.mode, reviewReason);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white">
                {reviewModal.mode === 'request_proof' ? 'Request Another Proof' : 'Reject Submission'}
              </h2>
              <button type="button" onClick={() => setReviewModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              required
              minLength={3}
              value={reviewReason}
              onChange={(e) => setReviewReason(e.target.value)}
              placeholder={
                reviewModal.mode === 'request_proof'
                  ? 'Explain which extra screenshot or link is required...'
                  : 'Explain why this submission was rejected...'
              }
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewModal(null)} className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-300">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busySubId === reviewModal.sub.id}
                className={`px-4 py-2 rounded-lg text-xs font-bold text-white ${
                  reviewModal.mode === 'request_proof' ? 'bg-[#2563EB]' : 'bg-rose-600'
                }`}
              >
                {reviewModal.mode === 'request_proof' ? 'Send Request' : 'Confirm Rejection'}
              </button>
            </div>
          </form>
        </div>
      )}

      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <div className="max-w-3xl w-full bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center">
              <span className="text-xs font-semibold text-white">Proof Screenshot Inspection</span>
              <button type="button" onClick={() => setPreviewUrl(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={previewUrl} alt="Task proof inspection" className="w-full max-h-[75vh] object-contain rounded-lg bg-[#070B14]" />
          </div>
        </div>
      )}

      <ReceiptModal receipt={receipt} explorerUrl={publicConfig.explorerUrl} onClose={() => setReceipt(null)} />
    </div>
  );
};

export const CreatorDashboardPage: React.FC = () => (
  <AppShell activePath="/employer/dashboard">
    <CreatorInner />
  </AppShell>
);
