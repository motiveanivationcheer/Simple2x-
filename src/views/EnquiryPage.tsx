import React, { useCallback, useEffect, useState } from 'react';
import {
  Send,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  Clock,
  ShieldCheck,
  Eye,
  X,
  RefreshCw,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CommunityActionStrip } from '../components/CommunityLinks';
import { CloudinaryEvidenceUploader, type CloudinaryUploadedAsset } from '../components/CloudinaryEvidenceUploader';
import { useAuth } from '../context/AuthContext';
import type { EnquiryRecord } from '../types';
import { formatReceiptDate } from '../utils/format';

const ENQUIRY_CATEGORIES: Array<EnquiryRecord['category']> = [
  'General',
  'Payment',
  'Task',
  'Account Activation',
  'Withdrawal',
  'Marketplace',
];

const STATUS_STYLE: Record<string, string> = {
  Submitted: 'text-[#38BDF8] border-[#38BDF8]/40 bg-[#38BDF8]/10',
  'Under review': 'text-amber-300 border-amber-500/40 bg-amber-500/10',
  Responded: 'text-[#FDE68A] border-[#D4AF37]/50 bg-[#D4AF37]/10',
  Resolved: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
};

const EnquiryInner: React.FC = () => {
  const { firebaseUser, userProfile, authFetch } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState<EnquiryRecord['category']>('General');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [attachmentViewUrl, setAttachmentViewUrl] = useState('');
  const [attachmentMeta, setAttachmentMeta] = useState<Partial<CloudinaryUploadedAsset> | null>(null);

  const [enquiries, setEnquiries] = useState<EnquiryRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  useEffect(() => {
    if (userProfile) {
      if (!fullName) setFullName(userProfile.full_name || userProfile.name || '');
      if (!email) setEmail(userProfile.email || firebaseUser?.email || '');
    } else if (firebaseUser?.email && !email) {
      setEmail(firebaseUser.email);
    }
  }, [userProfile, firebaseUser, fullName, email]);

  const loadEnquiries = useCallback(async () => {
    if (!firebaseUser) {
      setEnquiries([]);
      return;
    }
    setLoadingList(true);
    try {
      const res = await authFetch(`/api/enquiries?_=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setEnquiries(data.enquiries || []);
      }
    } catch {
      // Leave list intact on transient fetch errors
    } finally {
      setLoadingList(false);
    }
  }, [firebaseUser, authFetch]);

  useEffect(() => {
    loadEnquiries();
  }, [loadEnquiries]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          category,
          subject: subject.trim(),
          message: message.trim(),
          attachmentUrl: attachmentUrl.trim() || undefined,
          attachmentPublicId: attachmentMeta?.publicId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not submit your enquiry.' });
      } else {
        setFeedback({
          ok: true,
          text: `Enquiry ${data.enquiry?.id || ''} received with status "Submitted". Our team will respond shortly.`,
        });
        setSubject('');
        setMessage('');
        setAttachmentUrl('');
        setAttachmentViewUrl('');
        setAttachmentMeta(null);
        if (data.enquiry) {
          setEnquiries((prev) => [data.enquiry, ...prev]);
        }
        await loadEnquiries();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not submit your enquiry.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#FDE68A]">
            Support Desk &amp; Resolution Tracking
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            REQUEST FOR ENQUIRIES
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Submit support tickets for payments, task evidence, account activation, withdrawals, or Marketplace access.
          </p>
        </div>
        <a
          href="/support"
          className="px-4 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200 self-start md:self-auto"
        >
          Support &amp; Guides
        </a>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Submit Enquiry Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-[#0D1424] border border-slate-800 rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#FDE68A]" />
              <span>Submit New Enquiry</span>
            </h2>
            {firebaseUser && (
              <span className="text-[11px] font-mono text-[#38BDF8] truncate max-w-[140px]">
                UID: {firebaseUser.uid.slice(0, 10)}...
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">Full Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Enquiry Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as EnquiryRecord['category'])}
                className="w-full px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {ENQUIRY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">Subject</label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={180}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Concise summary of your enquiry or issue"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">Detailed Message</label>
            <textarea
              rows={4}
              required
              minLength={10}
              maxLength={4000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Include dates, transaction reference / TxHash (0x...), task title, or details needed to resolve your request..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          {firebaseUser ? (
            <CloudinaryEvidenceUploader
              category="support-attachments"
              label="Optional Screenshot Attachment"
              helperText="Attach a JPG, PNG, or WEBP screenshot (max 10MB) from gallery or camera."
              currentUrl={attachmentUrl}
              currentViewUrl={attachmentViewUrl}
              onUploaded={(asset) => {
                setAttachmentUrl(asset.url);
                setAttachmentViewUrl(asset.viewUrl);
                setAttachmentMeta(asset);
              }}
              onClear={() => {
                setAttachmentUrl('');
                setAttachmentViewUrl('');
                setAttachmentMeta(null);
              }}
            />
          ) : (
            <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 text-[11px] text-slate-400">
              Sign in before submitting if you want to attach a screenshot or track Admin replies live in your dashboard.
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-50 text-[#070B14] text-sm font-bold flex items-center justify-center gap-2"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'Submitting Enquiry...' : 'Submit Enquiry'}</span>
          </button>
        </form>

        {/* Enquiry History & Status Tracking */}
        <div className="lg:col-span-7 bg-[#0D1424] border border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-5 border-b border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white">Your Enquiries &amp; Admin Responses</h2>
              <p className="text-xs text-slate-400">
                Track lifecycle status: Submitted → Under review → Responded → Resolved
              </p>
            </div>
            {firebaseUser && (
              <button
                type="button"
                onClick={loadEnquiries}
                disabled={loadingList}
                className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            )}
          </div>

          {!firebaseUser ? (
            <div className="p-10 text-center space-y-3">
              <ShieldCheck className="w-8 h-8 text-[#38BDF8] mx-auto" />
              <p className="text-sm font-semibold text-white">Sign In to Track Enquiry Status</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Visitors can submit enquiries on the left anytime. Sign in with your registered email to view live status updates and administrator responses.
              </p>
              <a
                href="/login"
                className="inline-flex px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold"
              >
                Sign In to Track Enquiries
              </a>
            </div>
          ) : enquiries.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              {loadingList ? 'Loading your enquiries...' : 'No enquiries submitted under your account yet.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {enquiries.map((enq) => (
                <div key={enq.id} className="p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-400">{enq.id}</span>
                        <span className="font-semibold text-[#38BDF8]">{enq.category}</span>
                      </div>
                      <h3 className="text-sm font-bold text-white">{enq.subject}</h3>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                        STATUS_STYLE[enq.status] || 'text-slate-300 border-slate-700 bg-slate-900'
                      }`}
                    >
                      {enq.status}
                    </span>
                  </div>

                  <p className="text-slate-300 whitespace-pre-line leading-relaxed">{enq.message}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatReceiptDate(enq.created_at)}
                    </span>
                    {enq.attachment_url && (
                      <button
                        type="button"
                        onClick={() => setPreviewImg(enq.attachment_url || null)}
                        className="text-[#FDE68A] hover:underline inline-flex items-center gap-1 font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Attachment</span>
                      </button>
                    )}
                  </div>

                  {enq.responses && enq.responses.length > 0 && (
                    <div className="mt-2 space-y-2 border-l-2 border-[#D4AF37]/50 pl-3.5">
                      {enq.responses.map((r) => (
                        <div key={r.id} className="p-3 rounded-lg bg-[#070B14] border border-slate-800 space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#FDE68A]">
                              Administrator Response ({r.status_after})
                            </span>
                            <span className="text-slate-500">{formatReceiptDate(r.created_at)}</span>
                          </div>
                          <p className="text-slate-200 whitespace-pre-line">{r.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {previewImg && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <div
            className="max-w-3xl w-full bg-[#0D1424] border border-slate-800 rounded-xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-white">Enquiry Attachment Preview</p>
              <button
                type="button"
                onClick={() => setPreviewImg(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewImg}
              alt="Enquiry attachment"
              className="w-full max-h-[75vh] object-contain rounded-lg bg-[#070B14]"
            />
          </div>
        </div>
      )}

      <CommunityActionStrip
        title="Need Real-Time Assistance?"
        subtitle="Connect with community support moderators on Telegram and WhatsApp alongside your enquiry ticket."
      />
    </div>
  );
};

export const EnquiryPage: React.FC = () => (
  <AppShell activePath="/request-for-enquiries">
    <EnquiryInner />
  </AppShell>
);
