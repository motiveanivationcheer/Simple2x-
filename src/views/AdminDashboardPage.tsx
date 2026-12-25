import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldAlert,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  ExternalLink,
  RefreshCw,
  Plus,
  Trash2,
  Settings,
  ShieldCheck,
  AlertCircle,
  Eye,
  X,
  Video,
  MessageSquare,
  MapPin,
  Search,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DeveloperLocationMap } from '../components/DeveloperLocationMap';
import { AdminMultichainTab } from '../components/AdminMultichainTab';
import { AdminCryptoTasksTab } from '../components/AdminCryptoTasksTab';
import { useAuth, ADMIN_EMAIL } from '../context/AuthContext';
import type { DeveloperLocationRow, DeveloperLocationMapMarker } from '../types';
import { formatBnb, formatNgn, shortAddress, formatReceiptDate } from '../utils/format';
import {
  DEFAULT_TELEGRAM_COMMUNITY_URL,
  DEFAULT_WHATSAPP_COMMUNITY_URL,
  getSafeCommunityHref,
} from '../utils/communityLinks';

type AdminTab =
  | 'overview'
  | 'developer_wallet'
  | 'tasks'
  | 'enquiries'
  | 'adult_marketplace'
  | 'withdrawals'
  | 'tokens'
  | 'coins'
  | 'users'
  | 'locations'
  | 'multichain'
  | 'settings'
  | 'logs';

const AdminInner: React.FC = () => {
  const { firebaseUser, isAdmin, loading, publicConfig, authFetch, refreshPublicConfig, logout } = useAuth();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [dataLoading, setDataLoading] = useState<boolean>(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [users, setUsers] = useState<any[]>([]);
  const [deposits, setDeposits] = useState<any[]>([]);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [tokens, setTokens] = useState<any[]>([]);
  const [coinCreations, setCoinCreations] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [securityLogs, setSecurityLogs] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [taskSubmissions, setTaskSubmissions] = useState<any[]>([]);
  const [taskEvidence, setTaskEvidence] = useState<any[]>([]);
  const [enquiries, setEnquiries] = useState<any[]>([]);
  const [videoSellers, setVideoSellers] = useState<any[]>([]);
  const [performerVerifications, setPerformerVerifications] = useState<any[]>([]);
  const [consentRecords, setConsentRecords] = useState<any[]>([]);
  const [videoListings, setVideoListings] = useState<any[]>([]);
  const [videoPurchases, setVideoPurchases] = useState<any[]>([]);
  const [sellerPayments, setSellerPayments] = useState<any[]>([]);
  const [contentReports, setContentReports] = useState<any[]>([]);
  const [moderationRecords, setModerationRecords] = useState<any[]>([]);
  const [developerCommissions, setDeveloperCommissions] = useState<any>(null);
  const [platformStats, setPlatformStats] = useState<any>(null);
  const [paymentReceipts, setPaymentReceipts] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [earnings, setEarnings] = useState<any>(null);

  // Evidence & Video Preview Modals + Submission Rejection Modal
  const [previewImage, setPreviewImage] = useState<{ title: string; url: string; subtitle?: string } | null>(null);
  const [previewVideo, setPreviewVideo] = useState<{ title: string; url: string; subtitle?: string } | null>(null);
  const [rejectSubTarget, setRejectSubTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [submittingReject, setSubmittingReject] = useState<boolean>(false);

  // Enquiries Filter & Reply State
  const [enquiryCategoryFilter, setEnquiryCategoryFilter] = useState<string>('All');
  const [enquiryStatusFilter, setEnquiryStatusFilter] = useState<string>('All');
  const [enquiryReplyDrafts, setEnquiryReplyDrafts] = useState<Record<string, string>>({});
  const [enquiryStatusDrafts, setEnquiryStatusDrafts] = useState<Record<string, string>>({});

  // I LOVE SEXXX Moderation Sub-tab & Reason Drafts
  const [adultModSection, setAdultModSection] = useState<
    'sellers' | 'performers' | 'consents' | 'listings' | 'reports' | 'ledger'
  >('sellers');
  const [modReasonDrafts, setModReasonDrafts] = useState<Record<string, string>>({});

  // Payout txHash overrides by withdrawal ID
  const [payoutHashes, setPayoutHashes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add Token Form
  const [tokAddress, setTokAddress] = useState('');
  const [tokName, setTokName] = useState('');
  const [tokSymbol, setTokSymbol] = useState('');
  const [tokCategory, setTokCategory] = useState('BEP-20');
  const [tokPriceUsd, setTokPriceUsd] = useState('');
  const [tokDesc, setTokDesc] = useState('');
  const [addingToken, setAddingToken] = useState(false);

  // Config Form
  const [cfgRpcUrl, setCfgRpcUrl] = useState('');
  const [cfgReceivingWallet, setCfgReceivingWallet] = useState('');
  const [cfgFeePct, setCfgFeePct] = useState('30');
  const [cfgCoinFee, setCfgCoinFee] = useState('0.015');
  const [cfgConfirmations, setCfgConfirmations] = useState('2');
  const [cfgTelegramUrl, setCfgTelegramUrl] = useState(DEFAULT_TELEGRAM_COMMUNITY_URL);
  const [cfgWhatsappUrl, setCfgWhatsappUrl] = useState(DEFAULT_WHATSAPP_COMMUNITY_URL);
  const [savingConfig, setSavingConfig] = useState(false);

  // User Locations & Map State (Developer Only)
  const [locationRows, setLocationRows] = useState<DeveloperLocationRow[]>([]);
  const [locationMapMarkers, setLocationMapMarkers] = useState<DeveloperLocationMapMarker[]>([]);
  const [locationStats, setLocationStats] = useState<any>(null);
  const [locationRetentionNotice, setLocationRetentionNotice] = useState<string>('');
  const [loadingLocations, setLoadingLocations] = useState<boolean>(false);
  const [locSearch, setLocSearch] = useState<string>('');
  const [locCountry, setLocCountry] = useState<string>('');
  const [locState, setLocState] = useState<string>('');
  const [locCity, setLocCity] = useState<string>('');
  const [locAccountType, setLocAccountType] = useState<string>('');
  const [locVerificationStatus, setLocVerificationStatus] = useState<string>('');
  const [locFilterOptions, setLocFilterOptions] = useState<{
    countries: string[];
    states: string[];
    cities: string[];
    accountTypes: string[];
    verificationStatuses: string[];
  }>({
    countries: [],
    states: [],
    cities: [],
    accountTypes: [],
    verificationStatuses: [
      'Verified GPS location',
      'Manually provided location',
      'Verification pending',
      'Permission denied',
    ],
  });

  const loadLocations = useCallback(async () => {
    if (!firebaseUser || !isAdmin) return;
    setLoadingLocations(true);
    try {
      const qs = new URLSearchParams();
      if (locSearch.trim()) qs.set('search', locSearch.trim());
      if (locCountry) qs.set('country', locCountry);
      if (locState) qs.set('state', locState);
      if (locCity) qs.set('city', locCity);
      if (locAccountType) qs.set('accountType', locAccountType);
      if (locVerificationStatus) qs.set('verificationStatus', locVerificationStatus);
      qs.set('_', String(Date.now()));

      const res = await authFetch(`/api/admin/locations?${qs.toString()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setLocationRows(Array.isArray(data.rows) ? data.rows : []);
        setLocationMapMarkers(Array.isArray(data.mapMarkers) ? data.mapMarkers : []);
        setLocationStats(data.stats || null);
        if (data.filterOptions) setLocFilterOptions(data.filterOptions);
        if (data.retentionPolicy?.notice) setLocationRetentionNotice(data.retentionPolicy.notice);
      } else if (data?.error) {
        setFeedback({ ok: false, text: data.error });
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not load location records.' });
    } finally {
      setLoadingLocations(false);
    }
  }, [
    firebaseUser,
    isAdmin,
    authFetch,
    locSearch,
    locCountry,
    locState,
    locCity,
    locAccountType,
    locVerificationStatus,
  ]);

  const loadOverview = useCallback(async () => {
    if (!firebaseUser || !isAdmin) return;
    setDataLoading(true);
    try {
      const res = await authFetch(`/api/admin/overview?_=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setUsers(data.users || []);
        setDeposits(data.deposits || []);
        setWithdrawals(data.withdrawals || []);
        setTokens(data.tokens || []);
        setCoinCreations(data.coinCreations || []);
        setOrders(data.orders || []);
        setSecurityLogs(data.securityLogs || []);
        setTasks(data.tasks || []);
        setTaskSubmissions(data.taskSubmissions || []);
        setTaskEvidence(data.taskEvidence || []);
        setEnquiries(data.enquiries || []);
        setVideoSellers(data.videoSellers || []);
        setPerformerVerifications(data.performerVerifications || []);
        setConsentRecords(data.consentRecords || []);
        setVideoListings(data.videoListings || []);
        setVideoPurchases(data.videoPurchases || []);
        setSellerPayments(data.sellerPayments || []);
        setContentReports(data.contentReports || []);
        setModerationRecords(data.moderationRecords || []);
        setDeveloperCommissions(data.developerCommissions || null);
        setPlatformStats(data.platformStats || null);
        setPaymentReceipts(data.paymentReceipts || []);
        setAuditLogs(data.auditLogs || []);
        setEarnings(data.earnings || null);
        if (data.config) {
          setCfgRpcUrl(data.config.rpcUrl || '');
          setCfgReceivingWallet(data.config.receivingWallet || '');
          setCfgFeePct(String(data.config.platformFeePercent ?? 30));
          setCfgCoinFee(String(data.config.coinCreationFeeBnb ?? 0.015));
          setCfgConfirmations(String(data.config.requiredConfirmations ?? 2));
          setCfgTelegramUrl(data.config.telegramCommunityUrl || DEFAULT_TELEGRAM_COMMUNITY_URL);
          setCfgWhatsappUrl(data.config.whatsappCommunityUrl || DEFAULT_WHATSAPP_COMMUNITY_URL);
        }
      } else if (data?.error) {
        setFeedback({ ok: false, text: data.error });
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not load administrator overview.' });
    } finally {
      setDataLoading(false);
    }
  }, [firebaseUser, isAdmin, authFetch]);

  useEffect(() => {
    if (firebaseUser && isAdmin) {
      loadOverview();
    } else if (!loading) {
      setDataLoading(false);
    }
  }, [firebaseUser, isAdmin, loading, loadOverview]);

  useEffect(() => {
    if (firebaseUser && isAdmin && tab === 'locations') {
      loadLocations();
    }
  }, [firebaseUser, isAdmin, tab, loadLocations]);

  const handleWithdrawalAction = async (withdrawalId: string, action: 'approve' | 'reject') => {
    setFeedback(null);
    setBusyId(withdrawalId);
    try {
      const endpoint =
        action === 'approve' ? '/api/admin/withdrawals/approve' : '/api/admin/withdrawals/reject';
      const payload: any = { withdrawalId };
      if (action === 'approve' && payoutHashes[withdrawalId]?.trim()) {
        payload.txHash = payoutHashes[withdrawalId].trim();
      }
      const res = await authFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || `Failed to ${action} withdrawal.` });
      } else {
        setFeedback({
          ok: true,
          text:
            action === 'approve'
              ? `Withdrawal ${withdrawalId} approved & marked Paid.`
              : `Withdrawal ${withdrawalId} rejected and ${formatBnb(data.refundedBnb)} restored.`,
        });
        await loadOverview();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || `Failed to ${action} withdrawal.` });
    } finally {
      setBusyId(null);
    }
  };

  const handleAddToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setAddingToken(true);
    try {
      const res = await authFetch('/api/admin/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add',
          contractAddress: tokAddress.trim(),
          name: tokName.trim() || undefined,
          symbol: tokSymbol.trim() || undefined,
          category: tokCategory,
          priceUsd: Number(tokPriceUsd || 0),
          description: tokDesc.trim(),
          verifyOnChain: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Failed to add BEP-20 token.' });
      } else {
        setFeedback({ ok: true, text: `Token listed on Marketplace (verified=${String(data.verified)}).` });
        setTokAddress('');
        setTokName('');
        setTokSymbol('');
        setTokPriceUsd('');
        setTokDesc('');
        await loadOverview();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Failed to add BEP-20 token.' });
    } finally {
      setAddingToken(false);
    }
  };

  const handleTokenAction = async (
    tokenId: string,
    action: 'verify' | 'toggle_tradable' | 'delete',
    extra: Record<string, any> = {}
  ) => {
    setFeedback(null);
    setBusyId(tokenId);
    try {
      const res = await authFetch('/api/admin/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, tokenId, ...extra }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Token action failed.' });
      } else {
        setFeedback({ ok: true, text: `Token directory updated (${action}).` });
        await loadOverview();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Token action failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleCoinReview = async (coinId: string, status: 'approved' | 'rejected') => {
    setFeedback(null);
    setBusyId(coinId);
    try {
      const res = await authFetch('/api/admin/coins/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coinId, status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Coin review update failed.' });
      } else {
        setFeedback({ ok: true, text: `Coin submission marked ${status}.` });
        await loadOverview();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Coin review update failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleUserStatus = async (userId: string, nextStatus: 'active' | 'suspended') => {
    setFeedback(null);
    setBusyId(userId);
    try {
      const res = await authFetch('/api/admin/users/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Failed to update user account status.' });
      } else {
        setFeedback({ ok: true, text: `User status updated to ${nextStatus}.` });
        await loadOverview();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Failed to update user account status.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSavingConfig(true);
    try {
      const res = await authFetch('/api/admin/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bnbRpcUrl: cfgRpcUrl.trim(),
          bnbReceivingWallet: cfgReceivingWallet.trim(),
          platformFeePercent: Number(cfgFeePct),
          coinCreationFeeBnb: Number(cfgCoinFee),
          requiredConfirmations: Number(cfgConfirmations),
          telegramCommunityUrl: cfgTelegramUrl.trim(),
          whatsappCommunityUrl: cfgWhatsappUrl.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not update platform configuration.' });
      } else {
        setFeedback({ ok: true, text: 'Platform configuration & community links saved.' });
        await refreshPublicConfig();
        await loadOverview();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not update platform configuration.' });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTaskAction = async (
    taskId: string,
    action: 'approve' | 'reject' | 'suspend'
  ) => {
    setFeedback(null);
    setBusyId(taskId);
    try {
      const res = await authFetch('/api/admin/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId, action, refundRemaining: action !== 'approve' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || `Task ${action} failed.` });
      } else {
        setFeedback({
          ok: true,
          text: `Task marked ${data.status}${data.refundedBnb > 0 ? ` and ${formatBnb(data.refundedBnb)} escrow refunded` : ''}.`,
        });
        await loadOverview();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || `Task ${action} failed.` });
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmissionReview = async (
    submissionId: string,
    decision: 'approve' | 'reject',
    customNote?: string
  ) => {
    setFeedback(null);
    if (decision === 'reject') {
      const cleaned = String(customNote || '').trim();
      if (cleaned.length < 3) {
        setFeedback({ ok: false, text: 'A rejection reason (minimum 3 characters) is required.' });
        return;
      }
      setSubmittingReject(true);
    }
    setBusyId(submissionId);
    try {
      const res = await authFetch('/api/admin/submissions/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId,
          decision,
          reviewNote: decision === 'approve' ? 'Approved by Administrator' : String(customNote || '').trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || `Submission ${decision} failed.` });
      } else {
        setFeedback({
          ok: true,
          text:
            decision === 'approve'
              ? 'Submission approved by Admin (100% allocated escrow payout credited to worker with zero double commission).'
              : 'Submission rejected by Admin and worker notified with reason.',
        });
        setRejectSubTarget(null);
        setRejectReason('');
        await loadOverview();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || `Submission ${decision} failed.` });
    } finally {
      setBusyId(null);
      setSubmittingReject(false);
    }
  };

  const handleEnquiryUpdate = async (enquiry: any) => {
    setFeedback(null);
    setBusyId(enquiry.id);
    const replyMessage = String(enquiryReplyDrafts[enquiry.id] || '').trim();
    const status = enquiryStatusDrafts[enquiry.id] || enquiry.status;
    try {
      const res = await authFetch('/api/admin/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enquiryId: enquiry.id,
          replyMessage,
          status,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not update enquiry.' });
      } else {
        setFeedback({ ok: true, text: `Enquiry ${enquiry.id} updated to ${data.status}.` });
        setEnquiryReplyDrafts((prev) => ({ ...prev, [enquiry.id]: '' }));
        await loadOverview();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not update enquiry.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleAdultModeration = async (
    targetType: 'seller' | 'performer' | 'consent' | 'listing' | 'report' | 'access',
    targetId: string,
    action: string,
    explicitReason?: string,
    extra: Record<string, any> = {}
  ) => {
    setFeedback(null);
    setBusyId(targetId);
    const reason = (explicitReason ?? modReasonDrafts[targetId] ?? '').trim();
    try {
      const res = await authFetch('/api/admin/adult-moderation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType, targetId, action, reason, ...extra }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Adult marketplace moderation failed.' });
      } else {
        setFeedback({ ok: true, text: `${targetType} (${targetId}) updated to ${data.status}.` });
        setModReasonDrafts((prev) => ({ ...prev, [targetId]: '' }));
        await loadOverview();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Adult marketplace moderation failed.' });
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-slate-400">Verifying administrator credentials...</div>
    );
  }

  if (!firebaseUser || !isAdmin) {
    return (
      <div className="max-w-md mx-auto my-12 bg-[#0D1424] border border-slate-800 rounded-2xl p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-white">Administrator Access Restricted</h1>
        <p className="text-xs text-slate-400 leading-relaxed">
          {firebaseUser
            ? `Signed in as ${firebaseUser.email || 'user'}. Only the authorized administrator (${ADMIN_EMAIL}) can access the SIMPLE 2X Admin Console.`
            : `Please sign in with the authorized administrator account (${ADMIN_EMAIL}) to continue.`}
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <a
            href="/dashboard"
            className="px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Dashboard</span>
          </a>
          {firebaseUser ? (
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2.5 rounded-lg bg-[#111A2E] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold"
            >
              Sign Out
            </button>
          ) : (
            <a
              href="/login"
              className="px-4 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold"
            >
              Sign In
            </a>
          )}
        </div>
      </div>
    );
  }

  const pendingWithdrawalsCount = withdrawals.filter((w) => String(w.status).toLowerCase() === 'pending').length;
  const pendingCoinsCount = coinCreations.filter((c) => c.approval_status === 'pending').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#FDE68A]">Admin Control Desk</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            SIMPLE 2X Administration
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Operator: {firebaseUser.email} · Chain ID {publicConfig.chainId}
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          disabled={dataLoading}
          className="px-4 py-2 rounded-lg bg-[#0D1424] hover:bg-[#111A2E] border border-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 self-start md:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-[#0D1424] border border-slate-800 rounded-xl">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'developer_wallet', label: 'Developer Wallet (30%)' },
          { id: 'tasks', label: `Tasks & Proofs (${platformStats?.pendingSubmissions || 0})` },
          { id: 'enquiries', label: `Enquiries (${platformStats?.pendingEnquiries || 0})` },
          {
            id: 'adult_marketplace',
            label: `I LOVE SEXXX (${(platformStats?.pendingAdultModeration || 0) + (platformStats?.openContentReports || 0)})`,
          },
          { id: 'withdrawals', label: `Withdrawals (${pendingWithdrawalsCount})` },
          { id: 'tokens', label: `Tokens (${tokens.length})` },
          { id: 'coins', label: `Coins (${pendingCoinsCount})` },
          { id: 'users', label: `Users (${users.length})` },
          { id: 'locations', label: 'User Locations' },
          { id: 'multichain', label: 'Multichain & API' },
          { id: 'settings', label: 'Settings' },
          { id: 'logs', label: 'Receipts & Logs' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as AdminTab)}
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
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0D1424] border border-[#D4AF37]/40 rounded-xl p-5 space-y-1">
              <p className="text-xs text-[#FDE68A]">Total Commission Earned (30%)</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#FDE68A]">
                {formatBnb(platformStats?.totalCommissionBnb ?? developerCommissions?.totalCommissionBnb ?? 0)}
              </p>
              <p className="text-[11px] font-mono text-slate-400">
                NGN Eq: {formatNgn(platformStats?.totalCommissionNgn ?? developerCommissions?.totalCommissionNgn ?? 0)} · {(developerCommissions?.commissions || []).length} entries
              </p>
            </div>
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Earners (Activated / Total)</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
                {platformStats?.activatedEarners ?? 0} / {platformStats?.totalEarners ?? 0}
              </p>
              <p className="text-[11px] text-slate-400">
                Total Workers Active: {platformStats?.totalWorkers ?? 0}
              </p>
            </div>
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Employers (Activated / Total)</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#38BDF8]">
                {platformStats?.activatedEmployers ?? 0} / {platformStats?.totalEmployers ?? 0}
              </p>
              <p className="text-[11px] text-slate-400">
                Total Task Creators: {platformStats?.totalTaskCreators ?? 0}
              </p>
            </div>
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Tasks (Completed / Total)</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-white">
                {platformStats?.completedTasks ?? 0} / {platformStats?.totalTasks ?? tasks.length}
              </p>
              <p className="text-[11px] text-slate-400">
                {platformStats?.activeTasks ?? 0} Active · {platformStats?.pendingSubmissions ?? 0} Pending Reviews
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Total Activation Revenue</p>
              <p className="text-xl font-bold font-mono tabular-nums text-white">
                {formatBnb(platformStats?.totalActivationRevenueBnb ?? 0)}
              </p>
              <p className="text-[11px] font-mono text-slate-400">
                Earner {formatBnb(platformStats?.earnerActivationRevenueBnb ?? 0, 4)} · Employer{' '}
                {formatBnb(platformStats?.employerActivationRevenueBnb ?? 0, 4)}
              </p>
            </div>
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Total Task Funding</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#38BDF8]">
                {formatBnb(platformStats?.totalTaskFundingBnb ?? 0)}
              </p>
              <p className="text-[11px] text-slate-400">70% Escrowed · 30% Commission</p>
            </div>
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Total Withdrawals</p>
              <p className="text-xl font-bold font-mono tabular-nums text-amber-300">
                {formatBnb(platformStats?.totalWithdrawalsBnb ?? 0)}
              </p>
              <p className="text-[11px] text-slate-400">
                {pendingWithdrawalsCount} pending admin payouts
              </p>
            </div>
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Total BNB Payments</p>
              <p className="text-xl font-bold font-mono tabular-nums text-emerald-400">
                {formatBnb(platformStats?.totalBnbPaymentsBnb ?? 0)}
              </p>
              <p className="text-[11px] text-slate-400">
                Deposits {formatBnb(earnings?.total_deposits_gross ?? 0, 4)} · Orders {orders.length}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-white">7-Category 30% Developer Commission Breakdown</h2>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-2 border-b border-slate-800/70">
                  <span className="text-slate-400">Earner Activation Commissions (30%)</span>
                  <span className="font-mono tabular-nums text-[#FDE68A]">
                    {formatBnb(developerCommissions?.categories?.earnerActivation?.commissionBnb || 0)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-800/70">
                  <span className="text-slate-400">Employer Activation Commissions (30%)</span>
                  <span className="font-mono tabular-nums text-[#38BDF8]">
                    {formatBnb(developerCommissions?.categories?.employerActivation?.commissionBnb || 0)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-800/70">
                  <span className="text-slate-400">Task Funding Commissions (30% Once)</span>
                  <span className="font-mono tabular-nums text-[#FDE68A]">
                    {formatBnb(developerCommissions?.categories?.taskFunding?.commissionBnb || 0)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-800/70">
                  <span className="text-slate-400">Withdrawal Commissions (30%)</span>
                  <span className="font-mono tabular-nums text-white">
                    {formatBnb(developerCommissions?.categories?.withdrawals?.commissionBnb || 0)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-800/70">
                  <span className="text-slate-400">Coin Creation Commissions (30%)</span>
                  <span className="font-mono tabular-nums text-white">
                    {formatBnb(developerCommissions?.categories?.coinCreation?.commissionBnb || 0)}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-800/70">
                  <span className="text-slate-400">Marketplace Commissions (30%)</span>
                  <span className="font-mono tabular-nums text-white">
                    {formatBnb(developerCommissions?.categories?.marketplace?.commissionBnb || 0)}
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-400">I LOVE SEXXX Video Commissions (30%)</span>
                  <span className="font-mono tabular-nums text-[#FDE68A]">
                    {formatBnb(developerCommissions?.categories?.adultMarketplace?.commissionBnb || 0)}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-white">Recent Platform Activity</h2>
              {(earnings?.recent_transactions || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">No recent transactions logged yet.</p>
              ) : (
                <div className="divide-y divide-slate-800/70">
                  {(earnings?.recent_transactions || []).slice(0, 6).map((t: any) => (
                    <div key={t.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-white truncate">{t.description || t.transaction_type}</p>
                        <p className="text-[11px] text-slate-400 font-mono">{t.reference}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono tabular-nums text-[#FDE68A]">{formatBnb(t.amount || t.gross_amount)}</p>
                        <p className="text-[11px] text-slate-400 capitalize">{t.status}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: DEVELOPER 30% COMMISSION WALLET */}
      {tab === 'developer_wallet' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-[#0D1424] border border-[#D4AF37]/40 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Developer Commission Balance (30%)</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#FDE68A]">
                {formatBnb(developerCommissions?.totalCommissionBnb ?? 0)}
              </p>
              <p className="text-xs text-slate-400">Owner: {developerCommissions?.developerEmail || ADMIN_EMAIL}</p>
              {(developerCommissions?.developerWallet || publicConfig?.receivingWallet) && (
                <p className="text-[11px] font-mono text-slate-300 truncate" title={developerCommissions?.developerWallet || publicConfig?.receivingWallet}>
                  Wallet: {shortAddress(developerCommissions?.developerWallet || publicConfig?.receivingWallet || '')}
                </p>
              )}
            </div>
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Gross Volume Processed</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-white">
                {formatBnb(developerCommissions?.totalGrossBnb ?? 0)}
              </p>
              <p className="text-xs text-slate-400">Net 70% Escrow/User Pool: {formatBnb(developerCommissions?.totalNetBnb ?? 0)}</p>
            </div>
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Accumulated NGN Value (Trackers)</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
                {formatNgn(developerCommissions?.totalCommissionNgn ?? 0)}
              </p>
              <p className="text-xs text-slate-400">Single-deduction idempotent ledger</p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'Earner Activation', val: developerCommissions?.categories?.earnerActivation?.commissionBnb || 0 },
              { label: 'Employer Activation', val: developerCommissions?.categories?.employerActivation?.commissionBnb || 0 },
              { label: 'Task Funding', val: developerCommissions?.categories?.taskFunding?.commissionBnb || 0 },
              { label: 'Withdrawals', val: developerCommissions?.categories?.withdrawals?.commissionBnb || 0 },
              { label: 'Coin Creation', val: developerCommissions?.categories?.coinCreation?.commissionBnb || 0 },
              { label: 'Marketplace', val: developerCommissions?.categories?.marketplace?.commissionBnb || 0 },
              { label: '18+ Video Sales', val: developerCommissions?.categories?.adultMarketplace?.commissionBnb || 0 },
            ].map((bucket) => (
              <div key={bucket.label} className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-1">
                <p className="text-[11px] text-slate-400">{bucket.label}</p>
                <p className="text-sm font-bold font-mono tabular-nums text-[#FDE68A]">
                  {formatBnb(bucket.val, 5)}
                </p>
              </div>
            ))}
          </div>

          <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-800">
              <h2 className="text-base font-bold text-white">Developer 30% Commission Ledger</h2>
              <p className="text-xs text-slate-400">
                Exclusive to Developer Admin ({ADMIN_EMAIL}). Never deducted twice per transaction.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Source Type &amp; Reference</th>
                    <th className="py-3 px-4">Payer</th>
                    <th className="py-3 px-4 text-right">Gross BNB</th>
                    <th className="py-3 px-4 text-right">30% Dev Commission</th>
                    <th className="py-3 px-4 text-right">70% Net Pool</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {(developerCommissions?.commissions || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        No developer commissions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    (developerCommissions?.commissions || []).map((c: any) => (
                      <tr key={c.id} className="hover:bg-[#111A2E]/60">
                        <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                          {formatReceiptDate(c.created_at)}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-white capitalize">
                            {String(c.source_type || '').replace(/_/g, ' ')}
                          </p>
                          <p className="font-mono text-[11px] text-slate-400">{c.source_reference}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-300">{c.payer_email || c.payer_user_id || '—'}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-white">
                          {formatBnb(c.gross_amount, 6)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#FDE68A]">
                          {formatBnb(c.commission_amount, 6)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400">
                          {formatBnb(c.net_amount, 6)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-800">
              <h2 className="text-base font-bold text-white">Canonical Commission Transactions Audit</h2>
              <p className="text-xs text-slate-400">
                Order-linked commission breakdown with developer wallet destination, fee basis, and tx hash verification.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Reference &amp; Order</th>
                    <th className="py-3 px-4">Fee Basis</th>
                    <th className="py-3 px-4">Dev Wallet</th>
                    <th className="py-3 px-4 text-right">Gross BNB</th>
                    <th className="py-3 px-4 text-right">Commission</th>
                    <th className="py-3 px-4 text-right">Net BNB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {(developerCommissions?.commissionTransactions || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No canonical commission transaction entries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    (developerCommissions?.commissionTransactions || []).map((tx: any) => (
                      <tr key={tx.id} className="hover:bg-[#111A2E]/60">
                        <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                          {formatReceiptDate(tx.created_at)}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-mono text-white">{tx.reference}</p>
                          <p className="text-[11px] text-slate-400">
                            {String(tx.source_type || '').replace(/_/g, ' ')} {tx.order_id ? `· ${tx.order_id}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-slate-300 max-w-[200px] truncate" title={tx.fee_basis || ''}>
                          {tx.fee_basis || `${tx.commission_percent || 30}%`}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300">
                          {tx.developer_wallet ? shortAddress(tx.developer_wallet) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-white">
                          {formatBnb(tx.gross_bnb, 6)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#FDE68A]">
                          {formatBnb(tx.commission_bnb, 6)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400">
                          {formatBnb(tx.net_bnb, 6)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: TASKS & SUBMISSIONS MODERATION */}
      {tab === 'tasks' && (
        <div className="space-y-6">
          <AdminCryptoTasksTab />
          <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-800">
              <h2 className="text-base font-bold text-white">Task Campaigns &amp; Escrow Moderation ({tasks.length})</h2>
              <p className="text-xs text-slate-400">
                Approve, reject, or suspend fraudulent tasks. Rejecting/suspending refunds unused escrow back to the creator.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-3 px-4">Task &amp; Creator</th>
                    <th className="py-3 px-4 text-right">Slots</th>
                    <th className="py-3 px-4 text-right">Remaining Escrow</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {tasks.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">No tasks published yet.</td>
                    </tr>
                  ) : (
                    tasks.map((t) => (
                      <tr key={t.id} className="hover:bg-[#111A2E]/60">
                        <td className="py-3 px-4">
                          <p className="font-bold text-white">{t.title}</p>
                          <p className="text-[11px] text-slate-400">{t.creator_email || t.creator_id} · {t.category}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-white">
                          {t.completed_workers}/{t.workers_required}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#FDE68A]">
                          {formatBnb(t.remaining_budget_bnb ?? t.total_budget_bnb, 5)}
                        </td>
                        <td className="py-3 px-4 font-semibold capitalize text-[#38BDF8]">{t.status}</td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === t.id}
                              onClick={() => handleTaskAction(t.id, 'approve')}
                              className="px-2.5 py-1 rounded bg-emerald-600/80 hover:bg-emerald-500 text-white font-semibold"
                            >
                              Activate
                            </button>
                            <button
                              type="button"
                              disabled={busyId === t.id}
                              onClick={() => handleTaskAction(t.id, 'suspend')}
                              className="px-2.5 py-1 rounded bg-amber-600/80 hover:bg-amber-500 text-white font-semibold"
                            >
                              Suspend
                            </button>
                            <button
                              type="button"
                              disabled={busyId === t.id}
                              onClick={() => handleTaskAction(t.id, 'reject')}
                              className="px-2.5 py-1 rounded bg-rose-600/80 hover:bg-rose-500 text-white font-semibold"
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-800">
              <h2 className="text-base font-bold text-white">Worker Submissions &amp; Dispute Resolution ({taskSubmissions.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-3 px-4">Task &amp; Worker</th>
                    <th className="py-3 px-4">Proof</th>
                    <th className="py-3 px-4 text-right">70% Payout</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {taskSubmissions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">No submissions recorded yet.</td>
                    </tr>
                  ) : (
                    taskSubmissions.map((s) => (
                      <tr key={s.id} className="hover:bg-[#111A2E]/60">
                        <td className="py-3 px-4">
                          <p className="font-bold text-white">{s.task_title || s.task_id}</p>
                          <p className="text-[11px] text-slate-400">{s.worker_email || s.worker_id}</p>
                        </td>
                        <td className="py-3 px-4 max-w-xs space-y-1">
                          <p className="text-slate-300 truncate">{s.proof_text || '—'}</p>
                          {s.evidence_image_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewImage({
                                  title: `Task Proof · ${s.task_title || s.task_id}`,
                                  url: s.evidence_image_url,
                                  subtitle: `Worker: ${s.worker_email || s.worker_id}`,
                                })
                              }
                              className="text-[#38BDF8] hover:underline inline-flex items-center gap-1 font-semibold"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Inspect Screenshot</span>
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#FDE68A]">
                          {formatBnb(s.net_worker_bnb, 5)}
                        </td>
                        <td className="py-3 px-4 font-semibold capitalize">{s.status}</td>
                        <td className="py-3 px-4 text-right">
                          {s.status === 'pending' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === s.id}
                                onClick={() => handleSubmissionReview(s.id, 'approve')}
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyId === s.id}
                                onClick={() => {
                                  setRejectSubTarget(s);
                                  setRejectReason('');
                                }}
                                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400">{s.review_note || 'Reviewed'}</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-800">
              <h2 className="text-base font-bold text-white">Task Evidence Screenshots ({taskEvidence.length})</h2>
              <p className="text-xs text-slate-400">
                Access-gated Cloudinary evidence assets uploaded by workers and signed for authorized review.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-3 px-4">Evidence &amp; Task</th>
                    <th className="py-3 px-4">Worker</th>
                    <th className="py-3 px-4">File Meta</th>
                    <th className="py-3 px-4">Uploaded</th>
                    <th className="py-3 px-4 text-right">Screenshot</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {taskEvidence.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        No Cloudinary task evidence records uploaded yet.
                      </td>
                    </tr>
                  ) : (
                    taskEvidence.map((te) => (
                      <tr key={te.id} className="hover:bg-[#111A2E]/60">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-white">{te.task_title || te.task_id}</p>
                          <p className="font-mono text-[11px] text-slate-400">{te.id}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-300">{te.worker_email || te.user_id}</td>
                        <td className="py-3 px-4 font-mono text-slate-300">
                          {(te.format || 'img').toUpperCase()} · {Math.round(Number(te.bytes || 0) / 1024)} KB
                        </td>
                        <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                          {formatReceiptDate(te.created_at)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewImage({
                                title: `Evidence · ${te.task_title || te.task_id}`,
                                url: te.view_url || te.asset_url,
                                subtitle: `Worker: ${te.worker_email || te.user_id}`,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#111A2E] border border-slate-700 text-[#38BDF8] hover:text-white font-semibold inline-flex items-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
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
        </div>
      )}

      {/* TAB: ENQUIRIES */}
      {tab === 'enquiries' && (
        <div className="space-y-5">
          <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#38BDF8]" />
                <span>REQUEST FOR ENQUIRIES — Support Queue ({enquiries.length})</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Respond to user tickets, inspect optional Cloudinary attachments, and advance ticket lifecycle statuses.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={enquiryCategoryFilter}
                onChange={(e) => setEnquiryCategoryFilter(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-slate-200"
              >
                {['All', 'General', 'Payment', 'Task', 'Account Activation', 'Withdrawal', 'Marketplace'].map((c) => (
                  <option key={c} value={c}>
                    Category: {c}
                  </option>
                ))}
              </select>
              <select
                value={enquiryStatusFilter}
                onChange={(e) => setEnquiryStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-slate-200"
              >
                {['All', 'Submitted', 'Under review', 'Responded', 'Resolved'].map((s) => (
                  <option key={s} value={s}>
                    Status: {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(() => {
            const filteredEnqs = enquiries.filter(
              (e) =>
                (enquiryCategoryFilter === 'All' || e.category === enquiryCategoryFilter) &&
                (enquiryStatusFilter === 'All' || e.status === enquiryStatusFilter)
            );
            if (filteredEnqs.length === 0) {
              return (
                <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-10 text-center text-xs text-slate-400">
                  No enquiries match the selected filters.
                </div>
              );
            }
            return (
              <div className="space-y-4">
                {filteredEnqs.map((enq) => {
                  const statusValue = enquiryStatusDrafts[enq.id] || enq.status;
                  return (
                    <div key={enq.id} className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono text-[#FDE68A]">{enq.id}</span>
                            <span className="text-slate-500">·</span>
                            <span className="font-semibold text-[#38BDF8]">{enq.category}</span>
                            <span className="text-slate-500">·</span>
                            <span
                              className={`font-semibold ${
                                enq.status === 'Resolved'
                                  ? 'text-emerald-400'
                                  : enq.status === 'Responded'
                                  ? 'text-[#38BDF8]'
                                  : 'text-amber-300'
                              }`}
                            >
                              {enq.status}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-white mt-1">{enq.subject}</h3>
                          <p className="text-xs text-slate-400 mt-0.5">
                            From: {enq.full_name} ({enq.email}) · {formatReceiptDate(enq.created_at)}
                          </p>
                        </div>
                        {enq.attachment_view_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewImage({
                                title: `Enquiry Attachment · ${enq.subject}`,
                                url: enq.attachment_view_url,
                                subtitle: `${enq.full_name} (${enq.email})`,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#111A2E] border border-slate-700 text-xs font-semibold text-[#38BDF8] hover:text-white inline-flex items-center gap-1.5 self-start"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Attachment</span>
                          </button>
                        )}
                      </div>

                      <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed bg-[#070B14] border border-slate-800/80 rounded-lg p-3.5">
                        {enq.message}
                      </p>

                      {(enq.responses || []).length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                            Admin Response Thread
                          </p>
                          <div className="space-y-2">
                            {(enq.responses || []).map((resp: any) => (
                              <div
                                key={resp.id}
                                className="p-3 rounded-lg bg-[#111A2E]/80 border border-slate-800 text-xs space-y-1"
                              >
                                <div className="flex justify-between text-[11px] text-slate-400">
                                  <span className="font-semibold text-[#FDE68A]">
                                    {resp.responder_email || 'Administrator'}
                                  </span>
                                  <span>{formatReceiptDate(resp.created_at)}</span>
                                </div>
                                <p className="text-slate-200 whitespace-pre-wrap">{resp.message}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
                        <textarea
                          rows={2}
                          value={enquiryReplyDrafts[enq.id] || ''}
                          onChange={(e) =>
                            setEnquiryReplyDrafts((prev) => ({ ...prev, [enq.id]: e.target.value }))
                          }
                          placeholder="Write admin reply to user..."
                          className="lg:col-span-2 px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                        />
                        <select
                          value={statusValue}
                          onChange={(e) =>
                            setEnquiryStatusDrafts((prev) => ({ ...prev, [enq.id]: e.target.value }))
                          }
                          className="px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white h-fit"
                        >
                          <option value="Submitted">Submitted</option>
                          <option value="Under review">Under review</option>
                          <option value="Responded">Responded</option>
                          <option value="Resolved">Resolved</option>
                        </select>
                        <button
                          type="button"
                          disabled={busyId === enq.id}
                          onClick={() => handleEnquiryUpdate(enq)}
                          className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-60 text-[#070B14] text-xs font-bold h-fit"
                        >
                          {busyId === enq.id ? 'Updating...' : 'Send Reply / Save'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB: I LOVE SEXXX 18+ MODERATION */}
      {tab === 'adult_marketplace' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Pending Sellers', value: videoSellers.filter((s) => s.verification_status === 'pending').length },
              { label: 'Pending Performers', value: performerVerifications.filter((p) => p.verification_status === 'pending').length },
              { label: 'Pending Consents', value: consentRecords.filter((c) => c.status === 'pending').length },
              { label: 'Pending Listings', value: videoListings.filter((l) => l.moderation_status === 'pending_review').length },
              { label: 'Open Reports', value: contentReports.filter((r) => r.status === 'open' || r.status === 'under_review').length },
              { label: 'Total Sales', value: videoPurchases.length },
            ].map((stat) => (
              <div key={stat.label} className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-1">
                <p className="text-[11px] text-slate-400">{stat.label}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#FDE68A]">{stat.value}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5 p-1 bg-[#0D1424] border border-slate-800 rounded-xl">
            {[
              { id: 'sellers', label: `Sellers KYC (${videoSellers.length})` },
              { id: 'performers', label: `Performer 18+ (${performerVerifications.length})` },
              { id: 'consents', label: `Consents (${consentRecords.length})` },
              { id: 'listings', label: `Video Listings (${videoListings.length})` },
              { id: 'reports', label: `Reports & Takedowns (${contentReports.length})` },
              { id: 'ledger', label: `Sales, 70% Payouts & Log (${videoPurchases.length})` },
            ].map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setAdultModSection(sec.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  adultModSection === sec.id ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {sec.label}
              </button>
            ))}
          </div>

          {adultModSection === 'sellers' && (
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-800">
                <h2 className="text-sm font-bold text-white">18+ Seller Identity &amp; Age KYC Applications</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-3 px-4">Seller &amp; Legal Name</th>
                      <th className="py-3 px-4">Country / DOB</th>
                      <th className="py-3 px-4">KYC Documents</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {videoSellers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          No seller KYC applications yet.
                        </td>
                      </tr>
                    ) : (
                      videoSellers.map((s) => (
                        <tr key={s.id} className="hover:bg-[#111A2E]/60">
                          <td className="py-3 px-4">
                            <p className="font-bold text-white">{s.stage_name}</p>
                            <p className="text-[11px] text-slate-400">{s.legal_full_name} · {s.email || s.user_id}</p>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-300">
                            {s.country} · {s.date_of_birth}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-2">
                              {s.id_document_view_url && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewImage({
                                      title: `Seller Gov ID · ${s.stage_name}`,
                                      url: s.id_document_view_url,
                                      subtitle: s.legal_full_name,
                                    })
                                  }
                                  className="text-[#38BDF8] hover:underline font-semibold"
                                >
                                  Gov ID
                                </button>
                              )}
                              {s.selfie_view_url && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewImage({
                                      title: `Seller Selfie KYC · ${s.stage_name}`,
                                      url: s.selfie_view_url,
                                      subtitle: s.legal_full_name,
                                    })
                                  }
                                  className="text-[#FDE68A] hover:underline font-semibold"
                                >
                                  Selfie
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-semibold capitalize">
                            <span
                              className={
                                s.verification_status === 'approved'
                                  ? 'text-emerald-400'
                                  : s.verification_status === 'pending'
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                              }
                            >
                              {s.verification_status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <input
                                type="text"
                                placeholder="Reason (optional)"
                                value={modReasonDrafts[s.id] || ''}
                                onChange={(e) => setModReasonDrafts((p) => ({ ...p, [s.id]: e.target.value }))}
                                className="px-2 py-1 rounded bg-[#070B14] border border-slate-800 text-[11px] text-white w-32"
                              />
                              <button
                                type="button"
                                disabled={busyId === s.id}
                                onClick={() => handleAdultModeration('seller', s.id, 'approve')}
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyId === s.id}
                                onClick={() => handleAdultModeration('seller', s.id, 'reject')}
                                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                disabled={busyId === s.id}
                                onClick={() => handleAdultModeration('seller', s.id, 'suspend')}
                                className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                              >
                                Suspend
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adultModSection === 'performers' && (
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-800">
                <h2 className="text-sm font-bold text-white">Performer 18+ Verification Records</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-3 px-4">Performer &amp; Seller</th>
                      <th className="py-3 px-4">DOB / Country</th>
                      <th className="py-3 px-4">ID Document</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {performerVerifications.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          No performer verifications recorded yet.
                        </td>
                      </tr>
                    ) : (
                      performerVerifications.map((p) => (
                        <tr key={p.id} className="hover:bg-[#111A2E]/60">
                          <td className="py-3 px-4">
                            <p className="font-bold text-white">{p.performer_name}</p>
                            <p className="text-[11px] text-slate-400">Seller: {p.seller_stage_name || p.seller_id}</p>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-300">
                            {p.date_of_birth} · {p.country}
                          </td>
                          <td className="py-3 px-4">
                            {p.id_document_view_url ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewImage({
                                    title: `Performer ID · ${p.performer_name}`,
                                    url: p.id_document_view_url,
                                    subtitle: `DOB: ${p.date_of_birth}`,
                                  })
                                }
                                className="text-[#38BDF8] hover:underline font-semibold"
                              >
                                View ID Doc
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3 px-4 font-semibold capitalize">{p.verification_status}</td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() => handleAdultModeration('performer', p.id, 'approve')}
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() => handleAdultModeration('performer', p.id, 'reject')}
                                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adultModSection === 'consents' && (
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-800">
                <h2 className="text-sm font-bold text-white">Documented Consent &amp; Ownership Proof</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-3 px-4">Seller &amp; Attestation</th>
                      <th className="py-3 px-4">Documents</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {consentRecords.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400">
                          No consent records uploaded yet.
                        </td>
                      </tr>
                    ) : (
                      consentRecords.map((c) => (
                        <tr key={c.id} className="hover:bg-[#111A2E]/60">
                          <td className="py-3 px-4">
                            <p className="font-bold text-white">{c.seller_stage_name || c.seller_id}</p>
                            <p className="text-[11px] text-slate-400">
                              Rights Attested: {c.rights_attested ? 'Yes' : 'No'} · {c.notes || c.id}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-3">
                              {c.consent_view_url && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewImage({
                                      title: `Signed Consent Form · ${c.seller_stage_name || c.seller_id}`,
                                      url: c.consent_view_url,
                                    })
                                  }
                                  className="text-[#38BDF8] hover:underline font-semibold"
                                >
                                  Consent Form
                                </button>
                              )}
                              {c.ownership_view_url && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewImage({
                                      title: `Ownership Proof · ${c.seller_stage_name || c.seller_id}`,
                                      url: c.ownership_view_url,
                                    })
                                  }
                                  className="text-[#FDE68A] hover:underline font-semibold"
                                >
                                  Ownership Proof
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-semibold capitalize">{c.status}</td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === c.id}
                                onClick={() => handleAdultModeration('consent', c.id, 'approve')}
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyId === c.id}
                                onClick={() => handleAdultModeration('consent', c.id, 'reject')}
                                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adultModSection === 'listings' && (
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-800">
                <h2 className="text-sm font-bold text-white">18+ Video Listings &amp; Protected Stream Preview</h2>
                <p className="text-xs text-slate-400">
                  Listings cannot be published until Seller KYC, Performer 18+, and Consent/Ownership records are approved.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-3 px-4">Title &amp; Seller</th>
                      <th className="py-3 px-4 text-right">Price (NGN / BNB)</th>
                      <th className="py-3 px-4">Stream</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {videoListings.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          No video listings uploaded yet.
                        </td>
                      </tr>
                    ) : (
                      videoListings.map((l) => (
                        <tr key={l.id} className="hover:bg-[#111A2E]/60">
                          <td className="py-3 px-4">
                            <p className="font-bold text-white">{l.title}</p>
                            <p className="text-[11px] text-slate-400">
                              Seller: {l.seller_stage_name || l.seller_id} ({l.seller_verification_status}) · {l.hosting_provider}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            <p className="text-[#FDE68A]">{formatNgn(l.price_ngn)}</p>
                            {l.quote?.grossBnb && (
                              <p className="text-[11px] text-slate-400">{formatBnb(l.quote.grossBnb, 5)}</p>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {l.stream_url ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewVideo({
                                    title: l.title,
                                    url: l.stream_url,
                                    subtitle: `Seller: ${l.seller_stage_name || l.seller_id} · ${l.hosting_provider}`,
                                  })
                                }
                                className="px-2.5 py-1 rounded bg-[#111A2E] border border-slate-700 text-[#38BDF8] hover:text-white inline-flex items-center gap-1 font-semibold"
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span>Preview</span>
                              </button>
                            ) : (
                              <span className="text-slate-500">Removed</span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-semibold capitalize">
                            <span
                              className={
                                l.moderation_status === 'approved'
                                  ? 'text-emerald-400'
                                  : l.moderation_status === 'pending_review'
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                              }
                            >
                              {l.moderation_status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <input
                                type="text"
                                placeholder="Moderation note"
                                value={modReasonDrafts[l.id] || ''}
                                onChange={(e) => setModReasonDrafts((p) => ({ ...p, [l.id]: e.target.value }))}
                                className="px-2 py-1 rounded bg-[#070B14] border border-slate-800 text-[11px] text-white w-28"
                              />
                              <button
                                type="button"
                                disabled={busyId === l.id}
                                onClick={() => handleAdultModeration('listing', l.id, 'approve')}
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyId === l.id}
                                onClick={() => handleAdultModeration('listing', l.id, 'reject')}
                                className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                disabled={busyId === l.id}
                                onClick={() => handleAdultModeration('listing', l.id, 'remove')}
                                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                              >
                                Remove
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adultModSection === 'reports' && (
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-800">
                <h2 className="text-sm font-bold text-white">Content Reports &amp; Takedown Queue</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-3 px-4">Listing &amp; Category</th>
                      <th className="py-3 px-4">Reporter &amp; Details</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {contentReports.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400">
                          No content reports filed.
                        </td>
                      </tr>
                    ) : (
                      contentReports.map((rep) => (
                        <tr key={rep.id} className="hover:bg-[#111A2E]/60">
                          <td className="py-3 px-4">
                            <p className="font-bold text-white">{rep.listing_title || rep.listing_id}</p>
                            <p className="text-[11px] text-rose-300 capitalize">
                              {String(rep.reason_category || '').replace(/_/g, ' ')}
                            </p>
                          </td>
                          <td className="py-3 px-4 max-w-sm">
                            <p className="text-slate-300">{rep.details}</p>
                            <p className="text-[11px] text-slate-500">
                              Reporter: {rep.reporter_email || rep.reporter_user_id} · {formatReceiptDate(rep.created_at)}
                            </p>
                          </td>
                          <td className="py-3 px-4 font-semibold capitalize">{rep.status}</td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === rep.id}
                                onClick={() => handleAdultModeration('report', rep.id, 'under_review')}
                                className="px-2.5 py-1 rounded bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold"
                              >
                                Under Review
                              </button>
                              <button
                                type="button"
                                disabled={busyId === rep.id}
                                onClick={() =>
                                  handleAdultModeration(
                                    'report',
                                    rep.id,
                                    'action_taken',
                                    modReasonDrafts[rep.id] || 'Removed following compliance review.',
                                    { removeListing: true }
                                  )
                                }
                                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                              >
                                Remove Listing
                              </button>
                              <button
                                type="button"
                                disabled={busyId === rep.id}
                                onClick={() => handleAdultModeration('report', rep.id, 'dismissed')}
                                className="px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600 text-white font-semibold"
                              >
                                Dismiss
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adultModSection === 'ledger' && (
            <div className="space-y-6">
              <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-800">
                  <h2 className="text-sm font-bold text-white">18+ Video Purchases &amp; 30%/70% Revenue Splits ({videoPurchases.length})</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                        <th className="py-3 px-4">Reference &amp; Video</th>
                        <th className="py-3 px-4">Buyer / Method</th>
                        <th className="py-3 px-4 text-right">Gross BNB</th>
                        <th className="py-3 px-4 text-right">30% Dev</th>
                        <th className="py-3 px-4 text-right">70% Seller</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {videoPurchases.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-slate-400">No 18+ video purchases recorded yet.</td>
                        </tr>
                      ) : (
                        videoPurchases.map((vp) => (
                          <tr key={vp.id} className="hover:bg-[#111A2E]/60">
                            <td className="py-3 px-4">
                              <p className="font-bold text-white">{vp.listing_title || vp.listing_id}</p>
                              <p className="font-mono text-[11px] text-slate-400">{vp.reference}</p>
                            </td>
                            <td className="py-3 px-4 text-slate-300">
                              {vp.buyer_email || vp.buyer_user_id} · {vp.payment_method}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-white">{formatBnb(vp.gross_bnb, 6)}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#FDE68A]">{formatBnb(vp.dev_commission_bnb, 6)}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400">{formatBnb(vp.seller_net_bnb, 6)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-800">
                  <h2 className="text-sm font-bold text-white">70% Seller Payouts ({sellerPayments.length}) &amp; Moderation Log ({moderationRecords.length})</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Entity &amp; Action</th>
                        <th className="py-3 px-4">Moderator</th>
                        <th className="py-3 px-4">Transition &amp; Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {moderationRecords.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-8 text-center text-slate-400">No moderation actions logged yet.</td>
                        </tr>
                      ) : (
                        moderationRecords.slice(0, 60).map((m) => (
                          <tr key={m.id} className="hover:bg-[#111A2E]/60">
                            <td className="py-3 px-4 whitespace-nowrap text-slate-400">{formatReceiptDate(m.created_at)}</td>
                            <td className="py-3 px-4">
                              <p className="font-mono text-[#FDE68A]">{m.action}</p>
                              <p className="text-[11px] text-slate-400">{m.entity_type} · {m.entity_id}</p>
                            </td>
                            <td className="py-3 px-4 text-slate-300">{m.moderator_email || m.moderator_user_id}</td>
                            <td className="py-3 px-4 text-slate-300">
                              {m.previous_status ? `${m.previous_status} -> ` : ''}
                              <span className="font-semibold text-white">{m.next_status}</span>
                              {m.reason ? ` (${m.reason})` : ''}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: WITHDRAWALS */}
      {tab === 'withdrawals' && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-800">
            <h2 className="text-base font-bold text-white">BNB Withdrawal Queue</h2>
            <p className="text-xs text-slate-400">
              Approve with optional verified on-chain payout TxHash, or reject to restore reserved user BNB.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4">User / Ref</th>
                  <th className="py-3 px-4">Destination</th>
                  <th className="py-3 px-4 text-right">Gross / Net</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Payout TxHash &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {withdrawals.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No withdrawal requests recorded.
                    </td>
                  </tr>
                ) : (
                  withdrawals.map((w) => {
                    const isPending = String(w.status).toLowerCase() === 'pending';
                    return (
                      <tr key={w.id} className="hover:bg-[#111A2E]/60">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-white">{w.user_email || w.user_id}</p>
                          <p className="font-mono text-[11px] text-slate-400">
                            {w.reference} · {formatReceiptDate(w.created_at)}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-300">
                          {shortAddress(w.destination_address || w.account_number)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <p className="text-white">{formatBnb(w.gross_amount || w.amount)}</p>
                          <p className="text-[11px] text-[#FDE68A]">Net {formatBnb(w.net_amount)}</p>
                        </td>
                        <td className="py-3.5 px-4 font-semibold capitalize">
                          <span
                            className={
                              w.status === 'Paid'
                                ? 'text-emerald-400'
                                : isPending
                                ? 'text-amber-300'
                                : 'text-rose-400'
                            }
                          >
                            {w.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          {isPending ? (
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={payoutHashes[w.id] || ''}
                                onChange={(e) =>
                                  setPayoutHashes((prev) => ({ ...prev, [w.id]: e.target.value }))
                                }
                                placeholder="Optional 0x payout txHash"
                                className="px-2.5 py-1.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-[11px] text-white w-48"
                              />
                              <button
                                type="button"
                                disabled={busyId === w.id}
                                onClick={() => handleWithdrawalAction(w.id, 'approve')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyId === w.id}
                                onClick={() => handleWithdrawalAction(w.id, 'reject')}
                                className="px-3 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </div>
                          ) : w.tx_hash ? (
                            <a
                              href={`${publicConfig.explorerUrl}/tx/${w.tx_hash}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-[#38BDF8] hover:underline inline-flex items-center gap-1"
                            >
                              {shortAddress(w.tx_hash)}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-slate-500">{w.admin_note || 'Reviewed'}</span>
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

      {/* TAB: TOKENS */}
      {tab === 'tokens' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <form
            onSubmit={handleAddToken}
            className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#FDE68A]" />
              <span>List BEP-20 Contract</span>
            </h2>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">BSC Contract Address (0x...)</label>
              <input
                type="text"
                required
                value={tokAddress}
                onChange={(e) => setTokAddress(e.target.value)}
                placeholder="0x..."
                className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Name (Optional auto)</label>
                <input
                  type="text"
                  value={tokName}
                  onChange={(e) => setTokName(e.target.value)}
                  placeholder="Auto from RPC"
                  className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Symbol (Optional)</label>
                <input
                  type="text"
                  value={tokSymbol}
                  onChange={(e) => setTokSymbol(e.target.value.toUpperCase())}
                  placeholder="AUTO"
                  className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white uppercase"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Category</label>
                <select
                  value={tokCategory}
                  onChange={(e) => setTokCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                >
                  <option value="BEP-20">BEP-20</option>
                  <option value="DeFi / DEX">DeFi / DEX</option>
                  <option value="Stablecoin">Stablecoin</option>
                  <option value="Infrastructure">Infrastructure</option>
                  <option value="Community">Community</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Ref Price (USD)</label>
                <input
                  type="number"
                  step="any"
                  value={tokPriceUsd}
                  onChange={(e) => setTokPriceUsd(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Description</label>
              <textarea
                rows={2}
                value={tokDesc}
                onChange={(e) => setTokDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={addingToken}
              className="w-full py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold"
            >
              {addingToken ? 'Verifying On-Chain...' : 'Verify & List Token'}
            </button>
          </form>

          <div className="lg:col-span-2 bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800">
              <h2 className="text-sm font-bold text-white">Marketplace Token Directory</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-3 px-4">Token</th>
                    <th className="py-3 px-4">Contract</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {tokens.map((t) => (
                    <tr key={t.id} className="hover:bg-[#111A2E]/60">
                      <td className="py-3 px-4">
                        <p className="font-bold text-white">{t.symbol}</p>
                        <p className="text-[11px] text-slate-400">{t.name}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-300">{shortAddress(t.contract_address)}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className={Number(t.is_verified) === 1 ? 'text-emerald-400' : 'text-amber-300'}>
                            {Number(t.is_verified) === 1 ? 'Verified' : 'Unverified'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={Number(t.tradable) === 1 ? 'text-[#38BDF8]' : 'text-slate-500'}>
                            {Number(t.tradable) === 1 ? 'Tradable' : 'Paused'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() =>
                              handleTokenAction(t.id, 'verify', { isVerified: Number(t.is_verified) !== 1 })
                            }
                            className="px-2.5 py-1 rounded bg-[#111A2E] border border-slate-700 text-slate-200 hover:text-white"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() =>
                              handleTokenAction(t.id, 'toggle_tradable', { tradable: Number(t.tradable) !== 1 })
                            }
                            className="px-2.5 py-1 rounded bg-[#111A2E] border border-slate-700 text-slate-200 hover:text-white"
                          >
                            {Number(t.tradable) === 1 ? 'Pause' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() => handleTokenAction(t.id, 'delete')}
                            className="px-2.5 py-1 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: COIN APPROVALS */}
      {tab === 'coins' && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-800">
            <h2 className="text-base font-bold text-white">BEP-20 Coin Studio Submissions</h2>
            <p className="text-xs text-slate-400">Approve deployed user tokens to verify them on the Marketplace.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4">Token</th>
                  <th className="py-3 px-4">Creator</th>
                  <th className="py-3 px-4">Contract &amp; Status</th>
                  <th className="py-3 px-4 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {coinCreations.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-400">
                      No BEP-20 coins created yet.
                    </td>
                  </tr>
                ) : (
                  coinCreations.map((c) => (
                    <tr key={c.id} className="hover:bg-[#111A2E]/60">
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-white">
                          {c.name} ({c.symbol})
                        </p>
                        <p className="font-mono text-[11px] text-slate-400">
                          Supply {Number(c.total_supply || 0).toLocaleString()} · {c.token_type}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-300">{c.user_email || c.user_id}</td>
                      <td className="py-3.5 px-4 font-mono text-[11px]">
                        <p className="text-slate-300">{shortAddress(c.contract_address)}</p>
                        <p className="text-slate-400 capitalize">
                          {c.deploy_status} · Approval: {c.approval_status}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => handleCoinReview(c.id, 'approved')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => handleCoinReview(c.id, 'rejected')}
                            className="px-3 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white font-semibold"
                          >
                            Decline
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: USERS & DEPOSITS */}
      {tab === 'users' && (
        <div className="space-y-6">
          <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800">
              <h2 className="text-sm font-bold text-white">Registered Earners &amp; Employers ({users.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Role &amp; Activation</th>
                    <th className="py-3 px-4">Wallet Address</th>
                    <th className="py-3 px-4 text-right">BNB Balance</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {users.map((u) => {
                    const suspended = u.account_status === 'suspended' || u.status === 'suspended';
                    const roleDisplay =
                      u.role === 'employer'
                        ? 'Employer'
                        : u.role === 'creator'
                        ? 'Creator'
                        : u.role === 'admin'
                        ? 'Admin'
                        : 'Earner';
                    return (
                      <tr key={u.id} className="hover:bg-[#111A2E]/60">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-white">
                            {u.full_name || u.name || 'Account Holder'}
                            {u.business_name ? ` (${u.business_name})` : ''}
                          </p>
                          <p className="text-[11px] text-slate-400">{u.email}</p>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-[#FDE68A]">{roleDisplay}</span>
                          <span className="text-slate-500"> · </span>
                          <span className={Number(u.is_activated) === 1 ? 'text-emerald-400' : 'text-amber-300'}>
                            {Number(u.is_activated) === 1 ? 'Activated' : 'Unactivated'}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300">{shortAddress(u.wallet_address)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#FDE68A]">
                          {formatBnb(u.bnb_balance ?? u.balance ?? 0)}
                        </td>
                        <td className="py-3 px-4 capitalize">
                          <span className={suspended ? 'text-rose-400' : 'text-emerald-400'}>
                            {suspended ? 'suspended' : 'active'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={busyId === u.id}
                            onClick={() => handleUserStatus(u.id, suspended ? 'active' : 'suspended')}
                            className={`px-3 py-1.5 rounded-lg font-semibold ${
                              suspended
                                ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-rose-600/20 text-rose-300 border border-rose-500/30'
                            }`}
                          >
                            {suspended ? 'Activate' : 'Suspend'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800">
              <h2 className="text-sm font-bold text-white">Verified On-Chain Deposits</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">TxHash</th>
                    <th className="py-3 px-4 text-right">Gross / Net</th>
                    <th className="py-3 px-4">Confirmations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {deposits.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">
                        No verified BNB deposits yet.
                      </td>
                    </tr>
                  ) : (
                    deposits.map((d) => (
                      <tr key={d.id} className="hover:bg-[#111A2E]/60">
                        <td className="py-3 px-4 text-white">{d.user_email || d.user_id}</td>
                        <td className="py-3 px-4 font-mono">
                          {d.tx_hash ? (
                            <a
                              href={`${publicConfig.explorerUrl}/tx/${d.tx_hash}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#38BDF8] hover:underline inline-flex items-center gap-1"
                            >
                              {shortAddress(d.tx_hash)}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#FDE68A]">
                          {formatBnb(d.gross_amount || d.amount)} / {formatBnb(d.net_amount)}
                        </td>
                        <td className="py-3 px-4 font-mono text-emerald-400">{d.confirmations ?? 0}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: MULTICHAIN & DEVELOPER API */}
      {tab === 'multichain' && <AdminMultichainTab />}

      {/* TAB: DEVELOPER USER LOCATIONS & LOCATION MAP */}
      {tab === 'locations' && (
        <div className="space-y-6">
          <div className="bg-[#0D1424] border border-[#2563EB]/40 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#2563EB]/15 border border-[#2563EB]/40 flex items-center justify-center text-[#38BDF8] shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold tracking-tight text-white uppercase">
                  USER LOCATIONS
                </h2>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  Protected developer view of voluntarily verified user countries, states, cities, and consent-based GPS coordinates.{' '}
                  {locationRetentionNotice ||
                    'GPS coordinates expire after 30 days or are purged immediately upon permission revocation.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={loadingLocations}
              onClick={loadLocations}
              className="px-4 py-2 rounded-lg bg-[#070B14] border border-slate-700 hover:border-[#D4AF37] text-xs font-semibold text-white inline-flex items-center gap-2 shrink-0 self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLocations ? 'animate-spin' : ''}`} />
              <span>{loadingLocations ? 'Refreshing...' : 'Refresh Locations'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-4">
              <p className="text-[11px] text-slate-400">Total Registered Users</p>
              <p className="text-xl font-bold font-mono tabular-nums text-white mt-1">
                {locationStats?.totalUsers ?? locationRows.length}
              </p>
            </div>
            <div className="bg-[#0D1424] border border-emerald-500/30 rounded-xl p-4">
              <p className="text-[11px] text-emerald-300">Verified GPS Location</p>
              <p className="text-xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                {locationStats?.verifiedGpsCount ?? 0}
              </p>
            </div>
            <div className="bg-[#0D1424] border border-amber-500/30 rounded-xl p-4">
              <p className="text-[11px] text-amber-200">Manually Provided</p>
              <p className="text-xl font-bold font-mono tabular-nums text-amber-300 mt-1">
                {locationStats?.manualCount ?? 0}
              </p>
            </div>
            <div className="bg-[#0D1424] border border-rose-500/30 rounded-xl p-4">
              <p className="text-[11px] text-rose-200">Permission Denied / Revoked</p>
              <p className="text-xl font-bold font-mono tabular-nums text-rose-300 mt-1">
                {locationStats?.deniedCount ?? 0}
              </p>
            </div>
            <div className="bg-[#0D1424] border border-[#D4AF37]/40 rounded-xl p-4">
              <p className="text-[11px] text-[#FDE68A]">Active Map Pins</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#FDE68A] mt-1">
                {locationStats?.consentingMapCount ?? locationMapMarkers.length}
              </p>
            </div>
          </div>

          {/* Search & 5 Multi-Facet Filters */}
          <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2 relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={locSearch}
                  onChange={(e) => setLocSearch(e.target.value)}
                  placeholder="Search user ID, name, email, city..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <select
                aria-label="Filter by country"
                value={locCountry}
                onChange={(e) => setLocCountry(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="">All Countries</option>
                {locFilterOptions.countries.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by state"
                value={locState}
                onChange={(e) => setLocState(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="">All States / Regions</option>
                {locFilterOptions.states.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by city"
                value={locCity}
                onChange={(e) => setLocCity(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="">All Cities</option>
                {locFilterOptions.cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by account type"
                value={locAccountType}
                onChange={(e) => setLocAccountType(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="">All Account Types</option>
                <option value="earner">Earner</option>
                <option value="employer">Employer</option>
                <option value="creator">Creator</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-400">Verification Status:</span>
                <select
                  aria-label="Filter by verification status"
                  value={locVerificationStatus}
                  onChange={(e) => setLocVerificationStatus(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="">All Verification Statuses</option>
                  {locFilterOptions.verificationStatuses.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {(locSearch || locCountry || locState || locCity || locAccountType || locVerificationStatus) && (
                <button
                  type="button"
                  onClick={() => {
                    setLocSearch('');
                    setLocCountry('');
                    setLocState('');
                    setLocCity('');
                    setLocAccountType('');
                    setLocVerificationStatus('');
                  }}
                  className="text-xs text-[#38BDF8] hover:underline font-semibold"
                >
                  Reset All Filters
                </button>
              )}
            </div>
          </div>

          {/* Interactive Google Maps LOCATION MAP */}
          <DeveloperLocationMap markers={locationMapMarkers} />

          {/* Complete 13-Column USER LOCATIONS Table */}
          <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-white">
                User Location Verification Directory ({locationRows.length})
              </h3>
              <span className="text-[11px] text-slate-400">
                Developer Access Logged in Audit Trail
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400 whitespace-nowrap">
                    <th className="py-3 px-3">User ID</th>
                    <th className="py-3 px-3">Full Name</th>
                    <th className="py-3 px-3">Account Type</th>
                    <th className="py-3 px-3">Email</th>
                    <th className="py-3 px-3">Country</th>
                    <th className="py-3 px-3">State</th>
                    <th className="py-3 px-3">City</th>
                    <th className="py-3 px-3">Location Verification Status</th>
                    <th className="py-3 px-3">Last Voluntarily Shared Coordinates</th>
                    <th className="py-3 px-3">Location Accuracy</th>
                    <th className="py-3 px-3">Last Location Update</th>
                    <th className="py-3 px-3">Registration Date</th>
                    <th className="py-3 px-3">Account Activation Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {loadingLocations && locationRows.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="py-10 text-center text-slate-400">
                        Loading verified user location records...
                      </td>
                    </tr>
                  ) : locationRows.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="py-10 text-center text-slate-400">
                        No users match the selected location filters.
                      </td>
                    </tr>
                  ) : (
                    locationRows.map((row) => {
                      const acctLabel =
                        row.account_type === 'employer'
                          ? 'Employer'
                          : row.account_type === 'creator'
                          ? 'Creator'
                          : row.account_type === 'admin'
                          ? 'Admin'
                          : 'Earner';
                      return (
                        <tr key={row.user_id} className="hover:bg-[#111A2E]/60 whitespace-nowrap">
                          <td className="py-3 px-3 font-mono text-[11px] text-slate-300">
                            {row.user_id}
                          </td>
                          <td className="py-3 px-3 font-semibold text-white">{row.full_name}</td>
                          <td className="py-3 px-3">
                            <span
                              className={`font-semibold ${
                                row.account_type === 'employer'
                                  ? 'text-[#38BDF8]'
                                  : row.account_type === 'creator'
                                  ? 'text-emerald-300'
                                  : 'text-[#FDE68A]'
                              }`}
                            >
                              {acctLabel}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-300">{row.email}</td>
                          <td className="py-3 px-3 text-white">{row.country || '—'}</td>
                          <td className="py-3 px-3 text-slate-200">{row.state || '—'}</td>
                          <td className="py-3 px-3 text-slate-200">{row.city || '—'}</td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                row.verification_status === 'Verified GPS location'
                                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                  : row.verification_status === 'Manually provided location'
                                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                                  : row.verification_status === 'Permission denied'
                                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-200'
                                  : 'bg-slate-800 border-slate-700 text-slate-300'
                              }`}
                            >
                              {row.verification_status}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px]">
                            {row.consent_granted && row.latitude !== null && row.longitude !== null ? (
                              <span className="text-emerald-300">
                                {row.latitude.toFixed(5)}, {row.longitude.toFixed(5)}
                              </span>
                            ) : (
                              <span className="text-slate-500">Not shared</span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-300">
                            {row.consent_granted && row.accuracy !== null
                              ? `±${Math.round(row.accuracy)} m`
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-slate-400">
                            {row.last_location_update ? formatReceiptDate(row.last_location_update) : '—'}
                          </td>
                          <td className="py-3 px-3 text-slate-400">
                            {row.registration_date ? formatReceiptDate(row.registration_date) : '—'}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`font-semibold ${
                                row.is_activated ? 'text-emerald-400' : 'text-amber-300'
                              }`}
                            >
                              {row.is_activated ? 'Activated' : 'Unactivated'}
                            </span>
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
      )}

      {/* TAB: SETTINGS */}
      {tab === 'settings' && (
        <form
          onSubmit={handleSaveConfig}
          className="max-w-2xl bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-[#FDE68A]" />
            <div>
              <h2 className="text-base font-bold text-white">BNB Smart Chain Mainnet Settings</h2>
              <p className="text-xs text-slate-400">Runtime fee parameters, RPC endpoint, and treasury custody wallet.</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Treasury Receiving Wallet (0x...)</label>
            <input
              type="text"
              value={cfgReceivingWallet}
              onChange={(e) => setCfgReceivingWallet(e.target.value)}
              placeholder="0x..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">BNB Smart Chain Mainnet RPC URL (HTTPS)</label>
            <input
              type="url"
              required
              value={cfgRpcUrl}
              onChange={(e) => setCfgRpcUrl(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Platform Fee (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="50"
                value={cfgFeePct}
                onChange={(e) => setCfgFeePct(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Coin Creation Fee (BNB)</label>
              <input
                type="number"
                step="0.001"
                min="0"
                max="10"
                value={cfgCoinFee}
                onChange={(e) => setCfgCoinFee(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Required Confirmations</label>
              <input
                type="number"
                min="1"
                max="30"
                value={cfgConfirmations}
                onChange={(e) => setCfgConfirmations(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800/80 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white">Community Invitation Links (Admin Managed)</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Update the official Telegram and WhatsApp group invitations displayed across the entire application without editing source code.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="cfg-telegram-url" className="text-xs font-semibold text-slate-300">
                  Telegram Community Invitation URL
                </label>
                {cfgTelegramUrl && (
                  <a
                    href={getSafeCommunityHref(cfgTelegramUrl, 'telegram')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-semibold text-[#38BDF8] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Test Link</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <input
                id="cfg-telegram-url"
                type="url"
                required
                value={cfgTelegramUrl}
                onChange={(e) => setCfgTelegramUrl(e.target.value)}
                placeholder="https://t.me/+..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="cfg-whatsapp-url" className="text-xs font-semibold text-slate-300">
                  WhatsApp Community Invitation URL
                </label>
                {cfgWhatsappUrl && (
                  <a
                    href={getSafeCommunityHref(cfgWhatsappUrl, 'whatsapp')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-semibold text-[#4ADE80] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Test Link</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <input
                id="cfg-whatsapp-url"
                type="url"
                required
                value={cfgWhatsappUrl}
                onChange={(e) => setCfgWhatsappUrl(e.target.value)}
                placeholder="https://chat.whatsapp.com/..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="px-6 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold"
          >
            {savingConfig ? 'Saving Settings...' : 'Save Configuration'}
          </button>
        </form>
      )}

      {/* TAB: RECEIPTS & SECURITY LOGS */}
      {tab === 'logs' && (
        <div className="space-y-6">
          <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800">
              <h2 className="text-sm font-bold text-white">Verified Payment Receipts ({paymentReceipts.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Reference &amp; Type</th>
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4 text-right">Gross / Commission / Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {paymentReceipts.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">No receipts generated yet.</td>
                    </tr>
                  ) : (
                    paymentReceipts.slice(0, 50).map((r) => (
                      <tr key={r.id} className="hover:bg-[#111A2E]/60">
                        <td className="py-3 px-4 whitespace-nowrap text-slate-400">{formatReceiptDate(r.created_at)}</td>
                        <td className="py-3 px-4">
                          <p className="font-mono text-[#FDE68A]">{r.reference}</p>
                          <p className="text-[11px] text-slate-400 capitalize">{String(r.transaction_type || '').replace(/_/g, ' ')}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-300">{r.user_email || r.user_id}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-white">
                          {formatBnb(r.gross_amount, 5)} / {formatBnb(r.commission_amount, 5)} /{' '}
                          <span className="text-emerald-400">{formatBnb(r.net_amount, 5)}</span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800">
              <h2 className="text-sm font-bold text-white">Security &amp; Audit Trail</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Event</th>
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {[...auditLogs.map((a) => ({ ...a, event_type: a.action, user_email: a.actor_email })), ...securityLogs].length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">
                        No audit events recorded yet.
                      </td>
                    </tr>
                  ) : (
                    [...auditLogs.map((a) => ({ ...a, event_type: a.action, user_email: a.actor_email })), ...securityLogs]
                      .slice(0, 80)
                      .map((log, i) => (
                        <tr key={`${log.id}-${i}`} className="hover:bg-[#111A2E]/60">
                          <td className="py-3 px-4 whitespace-nowrap text-slate-400">
                            {formatReceiptDate(log.created_at)}
                          </td>
                          <td className="py-3 px-4 font-mono text-[#FDE68A]">{log.event_type}</td>
                          <td className="py-3 px-4 text-slate-300">{log.user_email || log.user_id || '—'}</td>
                          <td className="py-3 px-4 text-slate-300">{log.details}</td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Submission Rejection Reason Modal */}
      {rejectSubTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !submittingReject && setRejectSubTarget(null)}
        >
          <div
            className="w-full max-w-md bg-[#0D1424] border border-slate-800 rounded-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Reject Worker Submission</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {rejectSubTarget.task_title || rejectSubTarget.task_id} · {rejectSubTarget.worker_email || rejectSubTarget.worker_id}
                </p>
              </div>
              <button
                type="button"
                disabled={submittingReject}
                onClick={() => setRejectSubTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Mandatory Rejection Reason (shown to Earner)
              </label>
              <textarea
                rows={3}
                required
                minLength={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain clearly why this submission or screenshot does not meet task requirements..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={submittingReject}
                onClick={() => setRejectSubTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingReject || rejectReason.trim().length < 3}
                onClick={() => handleSubmissionReview(rejectSubTarget.id, 'reject', rejectReason)}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-bold text-white"
              >
                {submittingReject ? 'Rejecting...' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Signed Image / KYC Lightbox Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="w-full max-w-2xl bg-[#0D1424] border border-slate-800 rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">{previewImage.title}</h3>
                {previewImage.subtitle && <p className="text-[11px] text-slate-400">{previewImage.subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#070B14] flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={previewImage.url}
                alt={previewImage.title}
                className="max-w-full max-h-[68vh] rounded-lg object-contain border border-slate-800"
              />
            </div>
          </div>
        </div>
      )}

      {/* Protected Video Stream Preview Modal */}
      {previewVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewVideo(null)}
        >
          <div
            className="w-full max-w-3xl bg-[#0D1424] border border-slate-800 rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">{previewVideo.title}</h3>
                {previewVideo.subtitle && <p className="text-[11px] text-slate-400">{previewVideo.subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={() => setPreviewVideo(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-black">
              <video
                src={previewVideo.url}
                controls
                playsInline
                preload="metadata"
                controlsList="nodownload"
                className="w-full max-h-[70vh] rounded-lg bg-black"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminDashboardPage: React.FC = () => (
  <AppShell activePath="/admin/dashboard">
    <AdminInner />
  </AppShell>
);
