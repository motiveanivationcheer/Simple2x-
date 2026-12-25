import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Upload,
  CheckCircle2,
  AlertCircle,
  Play,
  Wallet,
  FileCheck,
  UserCheck,
  Video,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { AdultAgeGate, ADULT_GATE_STORAGE_KEY } from '../components/AdultAgeGate';
import { CloudinaryEvidenceUploader } from '../components/CloudinaryEvidenceUploader';
import { useAuth } from '../context/AuthContext';
import type {
  VideoSellerRecord,
  PerformerVerificationRecord,
  ConsentRecord,
  VideoListingRecord,
  VideoListingQuote,
  VideoPurchaseRecord,
  SellerPaymentRecord,
} from '../types';
import { formatBnb, formatFiat, formatNgn, formatReceiptDate } from '../utils/format';

interface SellerListingWithStream extends VideoListingRecord {
  stream_url?: string | null;
}

const VideoSellerInner: React.FC = () => {
  const { firebaseUser, loading: authLoading, authFetch } = useAuth();
  const [ageVerified, setAgeVerified] = useState(false);

  const [tab, setTab] = useState<'compliance' | 'publish' | 'listings' | 'revenue'>('compliance');
  const [seller, setSeller] = useState<VideoSellerRecord | null>(null);
  const [performers, setPerformers] = useState<PerformerVerificationRecord[]>([]);
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [listings, setListings] = useState<SellerListingWithStream[]>([]);
  const [sales, setSales] = useState<VideoPurchaseRecord[]>([]);
  const [payments, setPayments] = useState<SellerPaymentRecord[]>([]);
  const [defaultQuote, setDefaultQuote] = useState<VideoListingQuote | null>(null);
  const [walletBalanceBnb, setWalletBalanceBnb] = useState(0);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Seller KYC form
  const [stageName, setStageName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [sellerDob, setSellerDob] = useState('');
  const [sellerIdDocUrl, setSellerIdDocUrl] = useState('');
  const [sellerSelfieUrl, setSellerSelfieUrl] = useState('');
  const [savingKyc, setSavingKyc] = useState(false);

  // Performer verification form
  const [perfName, setPerfName] = useState('');
  const [perfDob, setPerfDob] = useState('');
  const [perfIdType, setPerfIdType] = useState('national_id');
  const [perfIdDocUrl, setPerfIdDocUrl] = useState('');
  const [savingPerf, setSavingPerf] = useState(false);

  // Consent & ownership form
  const [consPerfId, setConsPerfId] = useState('');
  const [consPerfName, setConsPerfName] = useState('');
  const [consDocUrl, setConsDocUrl] = useState('');
  const [ownershipDocUrl, setOwnershipDocUrl] = useState('');
  const [consSignedAt, setConsSignedAt] = useState(new Date().toISOString().slice(0, 10));
  const [rightsAttested, setRightsAttested] = useState(true);
  const [savingCons, setSavingCons] = useState(false);

  // Publish Video Listing form
  const [vidTitle, setVidTitle] = useState('');
  const [vidSubcategory, setVidSubcategory] = useState('Featured');
  const [vidPriceNgn, setVidPriceNgn] = useState('10000');
  const [vidDescription, setVidDescription] = useState('');
  const [vidThumbUrl, setVidThumbUrl] = useState('');
  const [vidPerformerId, setVidPerformerId] = useState('');
  const [vidConsentId, setVidConsentId] = useState('');
  const [vid18Confirmed, setVid18Confirmed] = useState(true);
  const [mediaKey, setMediaKey] = useState('');
  const [hostingProvider, setHostingProvider] = useState('');
  const [mediaUploading, setMediaUploading] = useState(false);
  const [mediaProgress, setMediaProgress] = useState(0);
  const [mediaInfo, setMediaInfo] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  const [previewVideo, setPreviewVideo] = useState<{ title: string; streamUrl: string } | null>(null);

  useEffect(() => {
    try {
      const ack = sessionStorage.getItem(ADULT_GATE_STORAGE_KEY) || localStorage.getItem(ADULT_GATE_STORAGE_KEY);
      if (ack === '1') setAgeVerified(true);
    } catch {}
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const res = await authFetch(`/api/adult/seller/dashboard?_=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setSeller(data.seller || null);
        if (data.seller) {
          setStageName((prev) => prev || data.seller.stage_name || '');
          setLegalName((prev) => prev || data.seller.legal_name || '');
          setSellerDob((prev) => prev || data.seller.date_of_birth || '');
        }
        setPerformers(data.performers || []);
        setConsents(data.consents || []);
        setListings(data.listings || []);
        setSales(data.sales || []);
        setPayments(data.payments || []);
        setDefaultQuote(data.defaultQuote || null);
        setWalletBalanceBnb(Number(data.walletBalanceBnb || 0));
      }
    } catch {
      // Keep UI responsive
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, authFetch]);

  useEffect(() => {
    if (ageVerified && firebaseUser) {
      loadDashboard();
    }
  }, [ageVerified, firebaseUser, loadDashboard]);

  const handleApplyKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSavingKyc(true);
    try {
      const res = await authFetch('/api/adult/seller/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stageName: stageName.trim(),
          legalName: legalName.trim(),
          dateOfBirth: sellerDob,
          idDocumentUrl: sellerIdDocUrl,
          selfieVerificationUrl: sellerSelfieUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not submit Seller KYC.' });
      } else {
        setFeedback({
          ok: true,
          text: 'Seller KYC & 18+ application submitted for Administrator review.',
        });
        await loadDashboard();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not submit Seller KYC.' });
    } finally {
      setSavingKyc(false);
    }
  };

  const handleAddPerformer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSavingPerf(true);
    try {
      const res = await authFetch('/api/adult/seller/performer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          performerName: perfName.trim(),
          dateOfBirth: perfDob,
          idType: perfIdType,
          idDocumentUrl: perfIdDocUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not save performer verification.' });
      } else {
        setFeedback({ ok: true, text: 'Performer 18+ verification submitted.' });
        setPerfName('');
        setPerfDob('');
        setPerfIdDocUrl('');
        await loadDashboard();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not save performer verification.' });
    } finally {
      setSavingPerf(false);
    }
  };

  const handleAddConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSavingCons(true);
    try {
      const res = await authFetch('/api/adult/seller/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          performerVerificationId: consPerfId || undefined,
          performerName: consPerfName.trim(),
          consentDocumentUrl: consDocUrl,
          ownershipProofUrl: ownershipDocUrl,
          signedAt: consSignedAt,
          rightsAttested,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not save consent record.' });
      } else {
        setFeedback({ ok: true, text: 'Consent & Ownership proof submitted for review.' });
        setConsPerfName('');
        setConsDocUrl('');
        setOwnershipDocUrl('');
        await loadDashboard();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not save consent record.' });
    } finally {
      setSavingCons(false);
    }
  };

  const handleUploadProtectedVideo = async (file: File | undefined) => {
    if (!file || !firebaseUser) return;
    setFeedback(null);
    setMediaUploading(true);
    setMediaProgress(5);
    try {
      const token = await firebaseUser.getIdToken();
      const fd = new FormData();
      fd.append('file', file);

      const result: any = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/adult/media/upload', true);
        xhr.timeout = 90000;
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            setMediaProgress(Math.min(95, Math.max(8, Math.round((ev.loaded / ev.total) * 95))));
          }
        };
        xhr.onload = () => {
          let parsed: any = {};
          try {
            parsed = JSON.parse(xhr.responseText || '{}');
          } catch {}
          if (xhr.status >= 200 && xhr.status < 300 && parsed?.success) {
            resolve(parsed);
          } else {
            reject(new Error(parsed?.error || `Upload failed (${xhr.status})`));
          }
        };
        xhr.ontimeout = () => reject(new Error('Protected video upload timed out. Please try a smaller file or retry.'));
        xhr.onerror = () => reject(new Error('Network error uploading protected video.'));
        xhr.send(fd);
      });

      setMediaProgress(100);
      setMediaKey(result.mediaKey);
      setHostingProvider(result.hostingProvider || 'private_r2_stream');
      setMediaInfo(
        `${String(result.format || 'MP4').toUpperCase()} · ${Math.max(1, Math.round(Number(result.bytes || 0) / 1024))} KB stored privately (${result.hostingProvider})`
      );
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Protected video upload failed.' });
      setMediaProgress(0);
    } finally {
      setMediaUploading(false);
    }
  };

  const handlePublishListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setPublishing(true);
    try {
      const res = await authFetch('/api/adult/seller/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: vidTitle.trim(),
          subcategory: vidSubcategory,
          priceNgn: Number(vidPriceNgn || 10000),
          description: vidDescription.trim(),
          thumbnailUrl: vidThumbUrl || undefined,
          protectedVideoKey: mediaKey,
          hostingProvider,
          performerVerificationId: vidPerformerId,
          consentRecordId: vidConsentId,
          is18PlusConfirmed: vid18Confirmed,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not submit video listing.' });
      } else {
        setFeedback({
          ok: true,
          text: `Listing "${vidTitle}" submitted to compliance moderation (pending_review). Buyers can purchase once Admin approves.`,
        });
        setVidTitle('');
        setVidDescription('');
        setVidThumbUrl('');
        setMediaKey('');
        setMediaInfo(null);
        setMediaProgress(0);
        setTab('listings');
        await loadDashboard();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not submit video listing.' });
    } finally {
      setPublishing(false);
    }
  };

  if (!ageVerified) {
    return <AdultAgeGate onConfirm={() => setAgeVerified(true)} />;
  }

  if (!authLoading && !firebaseUser) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">I LOVE SEXXX — Verified Seller Desk</h1>
        <p className="text-sm text-slate-400">
          Sign in to apply for 18+ Seller KYC verification, upload consent documents, publish private streams, and receive 70% net BNB revenue.
        </p>
        <div className="flex items-center justify-center gap-3">
          <a href="/login" className="px-6 py-3 rounded-lg bg-[#D4AF37] text-[#070B14] text-sm font-bold">
            Sign In
          </a>
          <a href="/i-love-sexxx" className="px-6 py-3 rounded-lg border border-slate-700 text-white text-sm font-semibold">
            View Buyer Marketplace
          </a>
        </div>
      </div>
    );
  }

  const sellerApproved = seller?.verification_status === 'approved';
  const priceNum = Math.max(1000, Number(vidPriceNgn || 10000));
  const estNetNgn = Math.round(priceNum * 0.7 * 100) / 100;
  const estCommNgn = Math.round(priceNum * 0.3 * 100) / 100;

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#FDE68A]">
            I LOVE SEXXX · Creator &amp; Compliance Desk
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Video Seller Dashboard
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            70% net payout credits directly to your BNB Wallet after the single 30% developer commission. Unverified sellers cannot publish.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/i-love-sexxx"
            className="px-4 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200"
          >
            Buyer Marketplace
          </a>
          <a
            href="/wallet"
            className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Withdraw ({formatBnb(walletBalanceBnb, 5)})</span>
          </a>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Seller KYC Status</p>
          <p
            className={`text-xl font-bold capitalize ${
              sellerApproved
                ? 'text-emerald-400'
                : seller?.verification_status === 'rejected' || seller?.verification_status === 'suspended'
                ? 'text-rose-400'
                : 'text-amber-300'
            }`}
          >
            {seller ? seller.verification_status : 'Not Applied'}
          </p>
          <p className="text-[11px] text-slate-400">
            {seller?.review_note || (sellerApproved ? 'Verified 18+ creator active' : 'Admin KYC required before uploading')}
          </p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">70% Net Seller Earnings</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#FDE68A]">
            {formatBnb(seller?.total_earned_bnb || 0, 6)}
          </p>
          <p className="text-xs text-slate-400">{seller?.total_sales || 0} verified video sales</p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Compliance Records</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#38BDF8]">
            {performers.filter((p) => p.verification_status === 'approved').length}/{performers.length} ·{' '}
            {consents.filter((c) => c.status === 'approved').length}/{consents.length}
          </p>
          <p className="text-xs text-slate-400">Approved Performers · Consents</p>
        </div>
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Default Price Reference</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-white">
            {formatNgn(defaultQuote?.ngnAmount || 10000)}
          </p>
          <p className="text-xs font-mono text-emerald-400">
            Seller Net: {formatNgn(defaultQuote?.sellerAllocationNgn || 7000)} (70%)
          </p>
        </div>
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

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-[#0D1424] border border-slate-800 rounded-xl">
        {[
          { id: 'compliance', label: '1. KYC, Performers & Consent' },
          { id: 'publish', label: '2. Upload & Publish Video' },
          { id: 'listings', label: `3. My Video Listings (${listings.length})` },
          { id: 'revenue', label: `4. 70% Revenue & Sales (${payments.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === t.id ? 'bg-[#D4AF37] text-[#070B14]' : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: COMPLIANCE */}
      {tab === 'compliance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Seller KYC */}
          <form
            onSubmit={handleApplyKyc}
            className="lg:col-span-6 bg-[#0D1424] border border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <UserCheck className="w-4 h-4 text-[#FDE68A]" />
              <h2 className="text-base font-bold text-white">Seller KYC &amp; 18+ Identity Verification</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Creator / Stage Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={stageName}
                  onChange={(e) => setStageName(e.target.value)}
                  placeholder="Creator Brand Name"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Legal Full Name (On ID)</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="Full Legal Name"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Date of Birth (Must be 18+)</label>
              <input
                type="date"
                required
                value={sellerDob}
                onChange={(e) => setSellerDob(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
              />
            </div>

            <CloudinaryEvidenceUploader
              category="verification"
              label="Government Photo ID (Passport / NIN / Driver License)"
              helperText="Stored behind protected Admin KYC verification."
              currentUrl={sellerIdDocUrl}
              currentViewUrl={seller?.id_document_url}
              onUploaded={(a) => setSellerIdDocUrl(a.url)}
              onClear={() => setSellerIdDocUrl('')}
            />

            <CloudinaryEvidenceUploader
              category="verification"
              label="Selfie Holding Government ID"
              helperText="Live camera or clear selfie holding your government ID."
              currentUrl={sellerSelfieUrl}
              currentViewUrl={seller?.selfie_verification_url}
              onUploaded={(a) => setSellerSelfieUrl(a.url)}
              onClear={() => setSellerSelfieUrl('')}
            />

            <button
              type="submit"
              disabled={savingKyc || (!sellerIdDocUrl && !seller?.id_document_url) || (!sellerSelfieUrl && !seller?.selfie_verification_url)}
              className="w-full py-3 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-50 text-[#070B14] text-xs font-bold"
            >
              {savingKyc ? 'Submitting Seller KYC...' : seller ? 'Update Seller KYC Submission' : 'Submit Seller 18+ KYC'}
            </button>
          </form>

          {/* Performer & Consent Column */}
          <div className="lg:col-span-6 space-y-6">
            <form
              onSubmit={handleAddPerformer}
              className="bg-[#0D1424] border border-slate-800 rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                <ShieldCheck className="w-4 h-4 text-[#38BDF8]" />
                <h2 className="text-base font-bold text-white">Performer 18+ Age Verification</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={perfName}
                  onChange={(e) => setPerfName(e.target.value)}
                  placeholder="Performer Full Name"
                  className="px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                />
                <input
                  type="date"
                  required
                  value={perfDob}
                  onChange={(e) => setPerfDob(e.target.value)}
                  className="px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                />
                <select
                  value={perfIdType}
                  onChange={(e) => setPerfIdType(e.target.value)}
                  className="px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                >
                  <option value="national_id">National ID</option>
                  <option value="passport">Passport</option>
                  <option value="drivers_license">Driver License</option>
                </select>
              </div>

              <CloudinaryEvidenceUploader
                category="verification"
                label="Performer Government ID Document"
                currentUrl={perfIdDocUrl}
                onUploaded={(a) => setPerfIdDocUrl(a.url)}
                onClear={() => setPerfIdDocUrl('')}
              />

              <button
                type="submit"
                disabled={savingPerf || !seller || !perfIdDocUrl}
                className="w-full py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-bold"
              >
                {savingPerf ? 'Saving Performer Record...' : 'Add Performer 18+ Record'}
              </button>
            </form>

            <form
              onSubmit={handleAddConsent}
              className="bg-[#0D1424] border border-slate-800 rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                <FileCheck className="w-4 h-4 text-emerald-400" />
                <h2 className="text-base font-bold text-white">Documented Consent &amp; Ownership Proof</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={consPerfId}
                  onChange={(e) => {
                    setConsPerfId(e.target.value);
                    const match = performers.find((p) => p.id === e.target.value);
                    if (match) setConsPerfName(match.performer_name);
                  }}
                  className="px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                >
                  <option value="">Link Performer (Optional)</option>
                  {performers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.performer_name} ({p.verification_status})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={consPerfName}
                  onChange={(e) => setConsPerfName(e.target.value)}
                  placeholder="Performer Name on Release"
                  className="px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                />
                <input
                  type="date"
                  required
                  value={consSignedAt}
                  onChange={(e) => setConsSignedAt(e.target.value)}
                  className="px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                />
              </div>

              <CloudinaryEvidenceUploader
                category="verification"
                label="Signed Performer Consent Release"
                currentUrl={consDocUrl}
                onUploaded={(a) => setConsDocUrl(a.url)}
                onClear={() => setConsDocUrl('')}
              />

              <CloudinaryEvidenceUploader
                category="verification"
                label="Content Ownership / Commercial Rights Proof"
                currentUrl={ownershipDocUrl}
                onUploaded={(a) => setOwnershipDocUrl(a.url)}
                onClear={() => setOwnershipDocUrl('')}
              />

              <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={rightsAttested}
                  onChange={(e) => setRightsAttested(e.target.checked)}
                  className="mt-0.5 rounded border-slate-700 bg-[#070B14]"
                />
                <span>
                  I legally attest that all performers gave informed adult consent for commercial distribution and I hold full copyright ownership.
                </span>
              </label>

              <button
                type="submit"
                disabled={savingCons || !seller || !consDocUrl || !ownershipDocUrl}
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                {savingCons ? 'Saving Consent Record...' : 'Submit Consent & Ownership Proof'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: UPLOAD & PUBLISH */}
      {tab === 'publish' && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-2xl p-6 space-y-6">
          {!sellerApproved ? (
            <div className="p-6 rounded-xl border border-amber-500/40 bg-amber-500/10 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-white">Seller Verification Required Before Uploading Videos</h2>
                <p className="text-xs text-amber-100/90">
                  Unverified sellers are blocked from uploading or publishing adult video listings. Complete Step 1 (Seller KYC) and wait for Administrator approval.
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePublishListing} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-4">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Video className="w-4 h-4 text-[#FDE68A]" />
                  <span>Protected Adult Video Release (Private R2 / Range Stream)</span>
                </h2>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Video Title</label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={vidTitle}
                    onChange={(e) => setVidTitle(e.target.value)}
                    placeholder="Release title"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300">Subcategory</label>
                    <select
                      value={vidSubcategory}
                      onChange={(e) => setVidSubcategory(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                    >
                      <option value="Featured">Featured</option>
                      <option value="Solo">Solo</option>
                      <option value="Couples">Couples</option>
                      <option value="VIP Exclusive">VIP Exclusive</option>
                      <option value="Behind The Scenes">Behind The Scenes</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300">Price in NGN (Default 10,000)</label>
                    <input
                      type="number"
                      min="1000"
                      step="500"
                      required
                      value={vidPriceNgn}
                      onChange={(e) => setVidPriceNgn(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-xs text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Description</label>
                  <textarea
                    rows={3}
                    required
                    minLength={10}
                    value={vidDescription}
                    onChange={(e) => setVidDescription(e.target.value)}
                    placeholder="Describe release duration, format, and details..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300">Performer 18+ Record</label>
                    <select
                      required
                      value={vidPerformerId}
                      onChange={(e) => setVidPerformerId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                    >
                      <option value="">Select performer verification...</option>
                      {performers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.performer_name} ({p.verification_status})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300">Consent &amp; Ownership Record</label>
                    <select
                      required
                      value={vidConsentId}
                      onChange={(e) => setVidConsentId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
                    >
                      <option value="">Select consent record...</option>
                      {consents.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.performer_name} · {c.signed_at} ({c.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2.5">
                  <label className="block text-xs font-semibold text-slate-200">
                    Protected Adult Video File (MP4, WEBM, MOV up to 250MB)
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Stored in private access-gated R2 / local vault — never hosted on Cloudinary and never exposed publicly.
                  </p>
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{mediaUploading ? `Uploading ${mediaProgress}%...` : 'Upload Private Video'}</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                      onChange={(e) => handleUploadProtectedVideo(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                  {mediaUploading && (
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#2563EB] to-[#D4AF37]"
                        style={{ width: `${mediaProgress}%` }}
                      />
                    </div>
                  )}
                  {mediaInfo && (
                    <p className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{mediaInfo}</span>
                    </p>
                  )}
                </div>

                <CloudinaryEvidenceUploader
                  category="campaign-images"
                  label="Safe Cover Thumbnail (Non-explicit preview cover)"
                  helperText="Optional safe cover artwork for marketplace cards."
                  currentUrl={vidThumbUrl}
                  onUploaded={(a) => setVidThumbUrl(a.url)}
                  onClear={() => setVidThumbUrl('')}
                />

                <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Listing Price (Base NGN)</span>
                    <span className="font-mono text-white">{formatNgn(priceNum)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">30% Developer Commission (Once)</span>
                    <span className="font-mono text-amber-300">{formatNgn(estCommNgn)}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span className="text-emerald-400">70% Seller Wallet Net</span>
                    <span className="font-mono text-emerald-400">{formatNgn(estNetNgn)}</span>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={vid18Confirmed}
                    onChange={(e) => setVid18Confirmed(e.target.checked)}
                    className="mt-0.5 rounded border-slate-700 bg-[#070B14]"
                  />
                  <span>I confirm all performers are 18+, consented, and compliant with I LOVE SEXXX moderation rules.</span>
                </label>

                <button
                  type="submit"
                  disabled={publishing || mediaUploading || !mediaKey}
                  className="w-full py-3 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-50 text-[#070B14] text-sm font-bold"
                >
                  {publishing ? 'Submitting Listing...' : 'Submit Video for Compliance Review'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: MY LISTINGS */}
      {tab === 'listings' && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3.5 px-4">Title &amp; Subcategory</th>
                  <th className="py-3.5 px-4 text-right">Price</th>
                  <th className="py-3.5 px-4 text-right">Sales</th>
                  <th className="py-3.5 px-4">Moderation</th>
                  <th className="py-3.5 px-4 text-right">Preview</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {listings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      {loading ? 'Loading listings...' : 'No video listings submitted yet.'}
                    </td>
                  </tr>
                ) : (
                  listings.map((l) => (
                    <tr key={l.id} className="hover:bg-[#111A2E]/60">
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-white">{l.title}</p>
                        <p className="text-[11px] text-slate-400">{l.subcategory}</p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#FDE68A]">
                        {formatNgn(l.price_ngn)}
                        {l.quote && (
                          <span className="block text-[11px] text-slate-400">{formatBnb(l.quote.bnbAmount, 6)}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-white">{l.purchase_count}</td>
                      <td className="py-3.5 px-4 capitalize">
                        <span
                          className={`font-semibold ${
                            l.moderation_status === 'approved'
                              ? 'text-emerald-400'
                              : l.moderation_status === 'pending_review'
                              ? 'text-amber-300'
                              : 'text-rose-400'
                          }`}
                        >
                          {l.moderation_status.replace('_', ' ')}
                        </span>
                        {l.moderation_note && <p className="text-[11px] text-slate-400">{l.moderation_note}</p>}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {l.stream_url ? (
                          <button
                            type="button"
                            onClick={() => setPreviewVideo({ title: l.title, streamUrl: l.stream_url! })}
                            className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline font-semibold"
                          >
                            <Play className="w-3.5 h-3.5" /> Stream
                          </button>
                        ) : (
                          <span className="text-slate-500">Removed</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: REVENUE LEDGER */}
      {tab === 'revenue' && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white">70% Net Seller Settlements &amp; Sales History</h2>
              <p className="text-xs text-slate-400">
                Every sale settles 30% developer commission once and credits 70% net directly to your available BNB balance.
              </p>
            </div>
            <span className="text-xs font-mono text-[#FDE68A]">{sales.length} orders</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Video &amp; Reference</th>
                  <th className="py-3.5 px-4 text-right">Gross BNB</th>
                  <th className="py-3.5 px-4 text-right">30% Fee</th>
                  <th className="py-3.5 px-4 text-right">70% Net Credited</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No completed sales yet.
                    </td>
                  </tr>
                ) : (
                  payments.map((sp) => (
                    <tr key={sp.id} className="hover:bg-[#111A2E]/60">
                      <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                        {formatReceiptDate(sp.created_at)}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-white">{sp.listing_title || sp.listing_id}</p>
                        <p className="font-mono text-[11px] text-slate-400">{sp.reference}</p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-white">
                        {formatBnb(sp.gross_bnb, 6)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-amber-300">
                        {formatBnb(sp.commission_bnb, 6)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-400">
                        {formatBnb(sp.net_seller_bnb, 6)} ({formatFiat(sp.net_seller_ngn, 'NGN')})
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {previewVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewVideo(null)}
        >
          <div
            className="w-full max-w-3xl bg-[#0D1424] border border-slate-800 rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <p className="text-sm font-bold text-white">{previewVideo.title}</p>
              <button
                type="button"
                onClick={() => setPreviewVideo(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <video
              src={previewVideo.streamUrl}
              controls
              autoPlay
              playsInline
              controlsList="nodownload"
              onContextMenu={(e) => e.preventDefault()}
              className="w-full max-h-[75vh] bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export const VideoSellerDashboardPage: React.FC = () => (
  <AppShell activePath="/video-seller">
    <VideoSellerInner />
  </AppShell>
);
