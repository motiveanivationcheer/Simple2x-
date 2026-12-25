import React, { useCallback, useEffect, useState } from 'react';
import {
  Play,
  Lock,
  ShieldCheck,
  Search,
  Flag,
  CheckCircle2,
  AlertCircle,
  Wallet,
  Upload,
  X,
  Receipt,
  Video,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { AdultAgeGate, ADULT_GATE_STORAGE_KEY } from '../components/AdultAgeGate';
import { ReceiptModal, type ReceiptData } from '../components/ReceiptModal';
import { useAuth } from '../context/AuthContext';
import type { VideoListingRecord, VideoListingQuote, VideoPurchaseRecord } from '../types';
import { formatBnb, formatFiat, formatNgn, formatReceiptDate } from '../utils/format';
import { sendBnbTransfer, waitForTransactionConfirmation } from '../utils/web3Wallet';

const CURRENCY_OPTIONS = ['NGN', 'USD', 'GBP', 'EUR', 'CAD', 'GHS', 'ZAR', 'KES', 'AUD', 'JPY'];
const SUBCATEGORIES = ['All', 'Featured', 'Solo', 'Couples', 'VIP Exclusive', 'Behind The Scenes'];

interface ListingWithStream extends VideoListingRecord {
  stream_url?: string | null;
}

interface PurchaseWithStream extends VideoPurchaseRecord {
  stream_url?: string | null;
}

const AdultMarketplaceInner: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    publicConfig,
    walletAddress,
    connectWallet,
    authFetch,
    fetchWalletBalance,
  } = useAuth();

  const [ageVerified, setAgeVerified] = useState(false);
  const [activeTab, setActiveTab] = useState<'catalog' | 'library' | 'history'>('catalog');
  const [currency, setCurrency] = useState('NGN');
  const [subcategory, setSubcategory] = useState('All');
  const [search, setSearch] = useState('');
  const [listings, setListings] = useState<ListingWithStream[]>([]);
  const [purchases, setPurchases] = useState<PurchaseWithStream[]>([]);
  const [defaultQuote, setDefaultQuote] = useState<VideoListingQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Checkout Modal State
  const [buyTarget, setBuyTarget] = useState<ListingWithStream | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'wallet_balance' | 'bnb_onchain'>('wallet_balance');
  const [age18Confirmed, setAge18Confirmed] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  // Stream Player Modal State
  const [playingVideo, setPlayingVideo] = useState<{ title: string; streamUrl: string; seller?: string } | null>(null);

  // Report Content Modal State
  const [reportTarget, setReportTarget] = useState<ListingWithStream | null>(null);
  const [reportReason, setReportReason] = useState('Non-consensual or unauthorized content');
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    try {
      const ack = sessionStorage.getItem(ADULT_GATE_STORAGE_KEY) || localStorage.getItem(ADULT_GATE_STORAGE_KEY);
      if (ack === '1') setAgeVerified(true);
    } catch {}
  }, []);

  useEffect(() => {
    if (userProfile?.currency && CURRENCY_OPTIONS.includes(userProfile.currency)) {
      setCurrency(userProfile.currency);
    }
  }, [userProfile?.currency]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ currency, _: String(Date.now()) });
      if (subcategory !== 'All') params.set('subcategory', subcategory);
      if (search.trim()) params.set('q', search.trim());
      const res = await authFetch(`/api/adult/listings?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setListings(data.listings || []);
        setPurchases(data.myPurchases || []);
        setDefaultQuote(data.defaultQuote || null);
      }
    } catch {
      // Keep UI interactive if catalog fetch fails
    } finally {
      setLoading(false);
    }
  }, [authFetch, currency, subcategory, search]);

  useEffect(() => {
    if (ageVerified) {
      loadCatalog();
    }
  }, [ageVerified, loadCatalog]);

  const availBnb = userProfile?.bnb_balance ?? userProfile?.balance ?? 0;

  const handleConfirmPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyTarget) return;
    if (!firebaseUser) {
      window.location.href = '/login';
      return;
    }
    if (!age18Confirmed) {
      setFeedback({ ok: false, text: 'Confirm 18+ eligibility before unlocking this video.' });
      return;
    }

    setFeedback(null);
    setPurchasing(true);
    try {
      const quote = buyTarget.quote || defaultQuote;
      const grossBnb = Number(quote?.bnbAmount || 0);

      if (paymentMethod === 'wallet_balance' && availBnb < grossBnb) {
        setFeedback({
          ok: false,
          text: `Insufficient BNB balance (${formatBnb(availBnb)} available, ${formatBnb(grossBnb)} needed). Fund your wallet or switch to Connected BSC Wallet.`,
        });
        setPurchasing(false);
        return;
      }

      let txHash: string | undefined;
      if (paymentMethod === 'bnb_onchain') {
        if (!publicConfig.receivingWallet) {
          throw new Error('Platform BNB receiving wallet is not configured.');
        }
        let fromAddr = walletAddress;
        if (!fromAddr) {
          const connectedAddr = await connectWallet('metamask');
          if (!connectedAddr) throw new Error('Connect MetaMask, Trust Wallet, or WalletConnect to continue.');
          fromAddr = connectedAddr;
        }
        txHash = await sendBnbTransfer({
          from: fromAddr,
          to: publicConfig.receivingWallet,
          amountBnb: grossBnb,
        });
        await waitForTransactionConfirmation(txHash);
      }

      const res = await authFetch('/api/adult/videos/purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: buyTarget.id,
          paymentMethod,
          currency,
          txHash,
          age18Confirmed: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not complete video unlock.' });
      } else {
        setFeedback({
          ok: true,
          text: `Access unlocked for "${buyTarget.title}". Enjoy private streaming in your library.`,
        });
        if (data.receipt) setReceipt(data.receipt);
        const unlockedTitle = buyTarget.title;
        const unlockedSeller = buyTarget.seller_stage_name;
        const streamUrl = data.streamUrl;
        setBuyTarget(null);
        setAge18Confirmed(false);
        await Promise.all([loadCatalog(), fetchWalletBalance()]);
        if (streamUrl) {
          setPlayingVideo({ title: unlockedTitle, streamUrl, seller: unlockedSeller });
        }
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Payment cancelled or failed.' });
    } finally {
      setPurchasing(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    setReporting(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/adult/videos/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: reportTarget.id,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not submit content report.' });
      } else {
        setFeedback({
          ok: true,
          text: `Compliance report ${data.report?.id || ''} logged for immediate Administrator review.`,
        });
        setReportTarget(null);
        setReportDetails('');
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not submit content report.' });
    } finally {
      setReporting(false);
    }
  };

  if (!ageVerified) {
    return <AdultAgeGate onConfirm={() => setAgeVerified(true)} />;
  }

  const unlockedListings = listings.filter((l) => l.unlocked && l.stream_url);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#FDE68A]">
            18+ Verified Marketplace · Private Streaming
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">I LOVE SEXXX</h1>
          <p className="text-sm text-slate-400 mt-1">
            Admin-moderated 18+ creator releases with verified performer consent, live FX conversion from NGN 10,000, and private protected streaming.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-[#0D1424] border border-slate-800 rounded-lg px-3 py-1.5">
            <span className="text-[11px] text-slate-400">Currency</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="bg-transparent text-xs font-mono font-bold text-[#FDE68A] focus:outline-none"
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c} value={c} className="bg-[#0D1424] text-white">
                  {c}
                </option>
              ))}
            </select>
          </div>
          <a
            href="/video-seller"
            className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Creator / Seller Portal</span>
          </a>
          <a
            href="/wallet"
            className="px-4 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
          >
            <Wallet className="w-3.5 h-3.5 text-[#FDE68A]" />
            <span>{firebaseUser ? formatBnb(availBnb, 5) : 'Wallet'}</span>
          </a>
        </div>
      </div>

      {/* Live FX Base Price Banner */}
      {defaultQuote && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 bg-[#0D1424] border border-slate-800 rounded-xl p-4 text-xs">
          <div>
            <p className="text-slate-400">Standard Creator Price</p>
            <p className="text-lg font-bold font-mono tabular-nums text-white">
              {formatNgn(defaultQuote.ngnAmount)}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Converted ({defaultQuote.localCurrency})</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#FDE68A]">
              {formatFiat(defaultQuote.localAmount, defaultQuote.localCurrency)}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Live BNB Equivalent</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#38BDF8]">
              {formatBnb(defaultQuote.bnbAmount, 6)}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Compliance Standard</p>
            <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5 mt-1">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>KYC + 18+ Consent Verified</span>
            </p>
          </div>
        </div>
      )}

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

      {/* Tabs + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap gap-1.5 p-1 bg-[#0D1424] border border-slate-800 rounded-xl">
          {[
            { id: 'catalog', label: `Catalog (${listings.length})` },
            { id: 'library', label: `Unlocked Library (${unlockedListings.length})` },
            { id: 'history', label: `Purchase History (${purchases.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as any)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === t.id ? 'bg-[#D4AF37] text-[#070B14]' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search videos or creator..."
              className="pl-8 pr-3 py-2 rounded-lg bg-[#0D1424] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
          <select
            value={subcategory}
            onChange={(e) => setSubcategory(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#0D1424] border border-slate-800 text-xs text-slate-200"
          >
            {SUBCATEGORIES.map((sc) => (
              <option key={sc} value={sc}>
                {sc}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* CATALOG */}
      {activeTab === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {loading ? (
            <div className="md:col-span-2 lg:col-span-3 p-12 text-center text-xs text-slate-400">
              Loading approved 18+ releases...
            </div>
          ) : listings.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 bg-[#0D1424] border border-slate-800 rounded-xl p-12 text-center space-y-3">
              <Video className="w-8 h-8 text-[#FDE68A] mx-auto" />
              <p className="text-sm font-semibold text-white">No Approved Releases Matching Filter</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Only KYC-verified 18+ sellers whose performer age, consent records, and media pass compliance moderation appear here.
              </p>
              <a
                href="/video-seller"
                className="inline-flex px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-bold"
              >
                Apply as Verified 18+ Seller
              </a>
            </div>
          ) : (
            listings.map((item) => {
              const q = item.quote || defaultQuote;
              return (
                <div
                  key={item.id}
                  className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="relative h-44 bg-[#070B14] border-b border-slate-800 flex items-center justify-center overflow-hidden">
                      {item.thumbnail_url ? (
                        <img
                          src={item.thumbnail_url}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Video className="w-10 h-10 text-slate-600" />
                      )}
                      <div className="absolute top-3 left-3 px-2 py-0.5 rounded bg-[#070B14]/85 border border-slate-700 text-[10px] font-semibold text-[#FDE68A]">
                        18+ {item.subcategory}
                      </div>
                      <div className="absolute top-3 right-3 px-2 py-0.5 rounded bg-[#070B14]/85 border border-emerald-500/40 text-[10px] font-semibold text-emerald-400">
                        Verified Consent
                      </div>
                    </div>

                    <div className="p-5 space-y-3">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Creator: <strong className="text-slate-200">{item.seller_stage_name}</strong></span>
                        <span className="font-mono">{item.purchase_count} unlocks</span>
                      </div>
                      <h3 className="text-base font-bold text-white leading-snug">{item.title}</h3>
                      <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">{item.description}</p>

                      {q && (
                        <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 space-y-1 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">Price ({q.localCurrency})</span>
                            <span className="font-mono tabular-nums font-bold text-[#FDE68A]">
                              {formatFiat(q.localAmount, q.localCurrency)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span>Base: {formatNgn(q.ngnAmount)}</span>
                            <span className="font-mono tabular-nums text-[#38BDF8]">{formatBnb(q.bnbAmount, 6)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="px-5 pb-5 flex items-center gap-2">
                    {item.unlocked && item.stream_url ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPlayingVideo({
                            title: item.title,
                            streamUrl: item.stream_url!,
                            seller: item.seller_stage_name,
                          })
                        }
                        className="flex-1 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Watch Private Stream</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (!firebaseUser) {
                            window.location.href = '/login';
                            return;
                          }
                          setBuyTarget(item);
                          setAge18Confirmed(false);
                        }}
                        className="flex-1 py-2.5 px-4 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Unlock Video</span>
                      </button>
                    )}
                    <button
                      type="button"
                      title="Report content"
                      onClick={() => {
                        setReportTarget(item);
                        setReportDetails('');
                      }}
                      className="p-2.5 rounded-lg border border-slate-700 hover:border-rose-500/60 text-slate-400 hover:text-rose-400"
                    >
                      <Flag className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* UNLOCKED LIBRARY */}
      {activeTab === 'library' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {unlockedListings.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 bg-[#0D1424] border border-slate-800 rounded-xl p-10 text-center text-xs text-slate-400">
              No unlocked videos yet. Unlock any approved release from the Catalog to stream securely here.
            </div>
          ) : (
            unlockedListings.map((item) => (
              <div
                key={item.id}
                className="bg-[#0D1424] border border-emerald-500/30 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-center justify-between text-[11px] text-emerald-400 font-semibold">
                  <span>Unlocked Access</span>
                  <span>{item.seller_stage_name}</span>
                </div>
                <h3 className="text-base font-bold text-white">{item.title}</h3>
                <button
                  type="button"
                  onClick={() =>
                    setPlayingVideo({
                      title: item.title,
                      streamUrl: item.stream_url!,
                      seller: item.seller_stage_name,
                    })
                  }
                  className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Play Protected Stream</span>
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* PURCHASE HISTORY */}
      {activeTab === 'history' && (
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Release &amp; Reference</th>
                  <th className="py-3.5 px-4 text-right">Local Paid</th>
                  <th className="py-3.5 px-4 text-right">Gross BNB</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {purchases.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No purchases recorded yet.
                    </td>
                  </tr>
                ) : (
                  purchases.map((p) => (
                    <tr key={p.id} className="hover:bg-[#111A2E]/60">
                      <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                        {formatReceiptDate(p.created_at)}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-white">{p.listing_title || p.listing_id}</p>
                        <p className="font-mono text-[11px] text-slate-400">{p.reference}</p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-white">
                        {formatFiat(p.local_price, p.buyer_currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#FDE68A]">
                        {formatBnb(p.gross_bnb, 6)}
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-3">
                        {p.stream_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setPlayingVideo({
                                title: p.listing_title || p.listing_id,
                                streamUrl: p.stream_url!,
                              })
                            }
                            className="text-emerald-400 hover:underline font-semibold"
                          >
                            Stream
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setReceipt({
                              id: p.id,
                              reference: p.reference,
                              tx_hash: p.tx_hash,
                              transaction_type: 'video_purchase',
                              gross_amount: p.gross_bnb,
                              platform_fee: p.commission_bnb,
                              net_amount: p.seller_net_bnb,
                              status: p.status,
                              description: `Unlocked I LOVE SEXXX Video: ${p.listing_title || p.listing_id} (${p.buyer_currency || 'NGN'} ${Number(p.local_price || 0).toLocaleString()})`,
                              created_at: p.created_at,
                            })
                          }
                          className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                        >
                          <Receipt className="w-3.5 h-3.5" /> Receipt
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

      {/* PRE-PAYMENT CHECKOUT MODAL */}
      {buyTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setBuyTarget(null)}
        >
          <form
            onSubmit={handleConfirmPurchase}
            className="w-full max-w-lg bg-[#0D1424] border border-slate-800 rounded-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <p className="text-[11px] font-mono uppercase text-[#FDE68A]">I LOVE SEXXX · Checkout Breakdown</p>
                <h2 className="text-lg font-bold text-white">{buyTarget.title}</h2>
                <p className="text-xs text-slate-400">Creator: {buyTarget.seller_stage_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setBuyTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const q = buyTarget.quote || defaultQuote;
              if (!q) return null;
              const gasFee = paymentMethod === 'bnb_onchain' ? 0.000021 : 0;
              return (
                <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Base Creator Price (NGN)</span>
                    <span className="font-mono tabular-nums text-white">{formatNgn(q.ngnAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Converted Local Amount ({q.localCurrency})</span>
                    <span className="font-mono tabular-nums font-bold text-white">
                      {formatFiat(q.localAmount, q.localCurrency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Live FX Rate</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      1 NGN = {q.exchangeRate.toFixed(6)} {q.localCurrency}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">BNB Settlement Amount</span>
                    <span className="font-mono tabular-nums font-bold text-[#FDE68A]">
                      {formatBnb(q.bnbAmount, 6)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">BSC Network Gas Estimate</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      {gasFee > 0 ? formatBnb(gasFee, 6) : '0.000000 BNB (Off-chain custody)'}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-slate-800 flex justify-between">
                    <span className="text-slate-400">Developer Commission (30%)</span>
                    <span className="font-mono tabular-nums text-amber-300">
                      {formatBnb(q.developerCommissionBnb, 6)} ({formatNgn(q.developerCommissionNgn)})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Verified Seller Allocation (70% Net)</span>
                    <span className="font-mono tabular-nums text-emerald-400">
                      {formatBnb(q.sellerAllocationBnb, 6)} ({formatNgn(q.sellerAllocationNgn)})
                    </span>
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('wallet_balance')}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold border ${
                  paymentMethod === 'wallet_balance'
                    ? 'bg-[#2563EB]/20 border-[#2563EB] text-white'
                    : 'bg-[#070B14] border-slate-800 text-slate-400'
                }`}
              >
                Platform BNB Balance ({formatBnb(availBnb, 4)})
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('bnb_onchain')}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold border ${
                  paymentMethod === 'bnb_onchain'
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#FDE68A]'
                    : 'bg-[#070B14] border-slate-800 text-slate-400'
                }`}
              >
                Connected BSC Wallet
              </button>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={age18Confirmed}
                onChange={(e) => setAge18Confirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-700 bg-[#0D1424]"
              />
              <span>
                I confirm I am 18+ years old and purchasing private personal streaming access only (non-downloadable, non-transferable).
              </span>
            </label>

            <button
              type="submit"
              disabled={purchasing || !age18Confirmed}
              className="w-full py-3 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-50 text-[#070B14] text-sm font-bold flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>{purchasing ? 'Processing Settlement...' : 'Confirm & Unlock Private Stream'}</span>
            </button>
          </form>
        </div>
      )}

      {/* PROTECTED VIDEO PLAYER MODAL */}
      {playingVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPlayingVideo(null)}
        >
          <div
            className="w-full max-w-4xl bg-[#0D1424] border border-slate-800 rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-white">{playingVideo.title}</h2>
                {playingVideo.seller && (
                  <p className="text-[11px] text-slate-400">
                    Protected Private Stream · {playingVideo.seller}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPlayingVideo(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black">
              <video
                src={playingVideo.streamUrl}
                controls
                autoPlay
                playsInline
                controlsList="nodownload noplaybackrate"
                disablePictureInPicture
                onContextMenu={(e) => e.preventDefault()}
                className="w-full max-h-[75vh] bg-black"
              />
            </div>
          </div>
        </div>
      )}

      {/* REPORT CONTENT MODAL */}
      {reportTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setReportTarget(null)}
        >
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-md bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-white">Report Content Compliance Issue</h2>
                <p className="text-xs text-slate-400 mt-0.5">{reportTarget.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Reason</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
              >
                <option value="Non-consensual or unauthorized content">Non-consensual or unauthorized content</option>
                <option value="Suspected underage individual">Suspected underage individual</option>
                <option value="Copyright / ownership infringement">Copyright / ownership infringement</option>
                <option value="Broken media or misleading description">Broken media or misleading description</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Details</label>
              <textarea
                rows={3}
                required
                minLength={8}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Provide details to assist compliance moderators..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={reporting}
              className="w-full py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
            >
              {reporting ? 'Submitting Report...' : 'Submit Compliance Report'}
            </button>
          </form>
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

export const AdultMarketplacePage: React.FC = () => (
  <AppShell activePath="/i-love-sexxx">
    <AdultMarketplaceInner />
  </AppShell>
);
