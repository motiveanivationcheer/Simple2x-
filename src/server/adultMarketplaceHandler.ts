// 18+ Compliant Adult Video Marketplace ("I LOVE SEXXX") Handler
// Enforces Seller KYC, Performer 18+ Verification, Documented Consent & Ownership Proof,
// Admin Moderation, Live NGN 10,000 FX Conversion, 30% Developer Commission / 70% Seller Net Split,
// and Private Range-Streaming Video Access (never Cloudinary, never public video URLs).

import { verifyFirebaseToken, isAdminEmail } from './auth';
import {
  resolveServerEnv,
  ensureDatabaseSchema,
  getPlatformConfig,
  syncUserWallet,
  createNotification,
} from '../lib/database';
import {
  isValidTxHash,
  verifyBnbTransaction,
  roundBnb,
} from '../lib/bnb';
import { convertNgnToLocalAndBnb } from '../lib/fx';
import { calculateFeeBreakdown, PLATFORM_FEE_PERCENT } from './fees';
import {
  recordDeveloperCommission,
  createPaymentReceipt,
  writeAuditLog,
} from './commissionService';
import { checkRateLimit, getClientIp } from './rateLimit';
import { signMediaAccessToken, verifyMediaAccessToken, buildSignedImageUrl } from './mediaToken';
import {
  validateAdultVideoInput,
  hasValidVideoMagicBytes,
  storeProtectedAdultVideo,
  streamProtectedAdultVideo,
} from './adultMediaStorage';
import type { VideoListingQuote } from '../types';

export const ADULT_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Range',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

export const DEFAULT_ADULT_VIDEO_PRICE_NGN = 10000;
const MIN_ADULT_VIDEO_PRICE_NGN = 1000;
const BSC_STD_GAS_FEE_BNB = 0.000021;

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...ADULT_CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function getAgeYears(dobStr: string): number {
  const m = String(dobStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return -1;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return -1;
  }
  const now = new Date();
  let age = now.getUTCFullYear() - year;
  const mDiff = now.getUTCMonth() + 1 - month;
  if (mDiff < 0 || (mDiff === 0 && now.getUTCDate() < day)) {
    age -= 1;
  }
  return age;
}

function isSafeImageDocUrl(url?: string | null): boolean {
  if (!url) return false;
  const s = String(url).trim();
  if (!s || s.startsWith('data:') || s.toLowerCase().startsWith('javascript:')) return false;
  return s.startsWith('/api/image/') || s.startsWith('https://');
}

function isPrivateAdultMediaKey(key?: string | null): boolean {
  if (!key) return false;
  const s = String(key).trim();
  return s.startsWith('r2://adult-videos/') || s.startsWith('priv://');
}

export async function buildVideoQuote(
  priceNgn: number,
  targetCurrency: string,
  paymentMethod: 'wallet_balance' | 'bnb_onchain' = 'wallet_balance',
  db?: any
): Promise<VideoListingQuote> {
  const cleanNgn = Math.max(MIN_ADULT_VIDEO_PRICE_NGN, Number(priceNgn || DEFAULT_ADULT_VIDEO_PRICE_NGN));
  const fx = await convertNgnToLocalAndBnb(cleanNgn, targetCurrency || 'NGN', db);
  const feeBreakdown = calculateFeeBreakdown(fx.bnbAmount, PLATFORM_FEE_PERCENT);
  const commissionNgn = Math.round(cleanNgn * (PLATFORM_FEE_PERCENT / 100) * 100) / 100;
  const sellerAllocationNgn = Math.max(0, Math.round((cleanNgn - commissionNgn) * 100) / 100);

  return {
    ngnAmount: cleanNgn,
    localCurrency: fx.localCurrency,
    localAmount: fx.localAmount,
    exchangeRate: fx.rateNgnToLocal,
    bnbAmount: fx.bnbAmount,
    networkFeeBnb: paymentMethod === 'bnb_onchain' ? BSC_STD_GAS_FEE_BNB : 0,
    commissionPercent: PLATFORM_FEE_PERCENT,
    developerCommissionNgn: commissionNgn,
    developerCommissionBnb: feeBreakdown.platformFee,
    sellerAllocationNgn,
    sellerAllocationBnb: feeBreakdown.netAmount,
    fxSource: fx.source,
  };
}

function sanitizeListingRow(
  row: any,
  opts: { unlocked: boolean; streamUrl?: string | null; thumbnailUrl?: string | null; quote?: VideoListingQuote }
) {
  return {
    id: row.id,
    seller_id: row.seller_id,
    user_id: row.user_id,
    seller_stage_name: row.seller_stage_name || 'Verified Creator',
    title: row.title,
    description: row.description,
    category: row.category || 'I LOVE SEXXX',
    subcategory: row.subcategory || 'Featured',
    thumbnail_url: opts.thumbnailUrl ?? row.thumbnail_url ?? null,
    duration_seconds: Number(row.duration_seconds || 0),
    price_ngn: Number(row.price_ngn || DEFAULT_ADULT_VIDEO_PRICE_NGN),
    moderation_status: row.moderation_status,
    moderation_note: row.moderation_note || null,
    is_18_plus_confirmed: Number(row.is_18_plus_confirmed) === 1,
    consent_verified: Number(row.consent_verified) === 1,
    ownership_verified: Number(row.ownership_verified) === 1,
    purchase_count: Number(row.purchase_count || 0),
    unlocked: opts.unlocked,
    stream_url: opts.unlocked ? opts.streamUrl || null : null,
    quote: opts.quote,
    created_at: row.created_at,
    updated_at: row.updated_at,
    published_at: row.published_at || null,
  };
}

async function resolveOptionalAuth(request: Request, resolved: any, env: any) {
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  if (!authHeader) return null;
  const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
    allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
  });
  return auth.success && auth.user ? auth.user : null;
}

export async function handleListAdultListings(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    await ensureDatabaseSchema(db);
    const authUser = await resolveOptionalAuth(request, resolved, env);
    const url = new URL(request.url);
    const requestedCur = String(url.searchParams.get('currency') || '').trim().toUpperCase();
    const subcategory = String(url.searchParams.get('subcategory') || '').trim();
    const search = String(url.searchParams.get('q') || '').trim().toLowerCase();

    let buyerCurrency = requestedCur || 'NGN';
    if (!requestedCur && authUser) {
      const uRow: any = await db.prepare('SELECT currency FROM users WHERE id = ?').bind(authUser.uid).first().catch(() => null);
      if (uRow?.currency) buyerCurrency = String(uRow.currency).toUpperCase();
    }

    const rowsRes = await db
      .prepare(
        `SELECT l.*, s.stage_name AS seller_stage_name, s.verification_status AS seller_verification_status
         FROM video_listings l
         INNER JOIN video_sellers s ON s.id = l.seller_id
         WHERE l.moderation_status = 'approved'
           AND s.verification_status = 'approved'
           AND l.consent_verified = 1
           AND l.ownership_verified = 1
           AND l.is_18_plus_confirmed = 1
         ORDER BY COALESCE(l.published_at, l.created_at) DESC
         LIMIT 120`
      )
      .all()
      .catch(() => ({ results: [] }));

    let listingRows: any[] = rowsRes?.results || [];
    if (subcategory && subcategory !== 'All') {
      listingRows = listingRows.filter((r) => String(r.subcategory || '').toLowerCase() === subcategory.toLowerCase());
    }
    if (search) {
      listingRows = listingRows.filter(
        (r) =>
          String(r.title || '').toLowerCase().includes(search) ||
          String(r.description || '').toLowerCase().includes(search) ||
          String(r.seller_stage_name || '').toLowerCase().includes(search)
      );
    }

    let unlockedIds = new Set<string>();
    let myPurchases: any[] = [];
    const isAdmin = authUser ? isAdminEmail(authUser.email, resolved) : false;

    if (authUser) {
      const [accessRes, purRes] = await Promise.all([
        db
          .prepare(
            `SELECT va.listing_id
             FROM video_access va
             INNER JOIN video_purchases vp ON vp.id = va.purchase_id
             WHERE va.user_id = ? AND va.revocation_status = 'active' AND vp.status = 'completed'`
          )
          .bind(authUser.uid)
          .all()
          .catch(() => ({ results: [] })),
        db
          .prepare(
            `SELECT vp.*, l.title AS listing_title
             FROM video_purchases vp
             LEFT JOIN video_listings l ON l.id = vp.listing_id
             WHERE vp.buyer_user_id = ?
             ORDER BY vp.created_at DESC
             LIMIT 100`
          )
          .bind(authUser.uid)
          .all()
          .catch(() => ({ results: [] })),
      ]);

      for (const a of accessRes?.results || []) {
        if (a.listing_id) unlockedIds.add(String(a.listing_id));
      }
      myPurchases = purRes?.results || [];
    }

    // Build default NGN 10,000 FX reference once so quote computation per card is fast
    const baseQuote = await buildVideoQuote(DEFAULT_ADULT_VIDEO_PRICE_NGN, buyerCurrency, 'wallet_balance', db);

    const listings = await Promise.all(
      listingRows.map(async (row) => {
        const priceNgn = Number(row.price_ngn || DEFAULT_ADULT_VIDEO_PRICE_NGN);
        const quote =
          priceNgn === DEFAULT_ADULT_VIDEO_PRICE_NGN
            ? baseQuote
            : await buildVideoQuote(priceNgn, buyerCurrency, 'wallet_balance', db);

        const isOwnerOrAdmin = Boolean(authUser && (isAdmin || row.user_id === authUser.uid));
        const unlocked = Boolean(authUser && (isOwnerOrAdmin || unlockedIds.has(row.id)));

        let streamUrl: string | null = null;
        if (unlocked && authUser) {
          const st = await signMediaAccessToken(db, resolved, {
            sub: authUser.uid,
            resourceId: row.id,
            kind: 'adult_video',
            ttlSec: 7200,
          });
          streamUrl = `/api/adult/videos/stream/${encodeURIComponent(row.id)}?st=${encodeURIComponent(st)}`;
        }

        const thumbUrl =
          row.thumbnail_url && authUser
            ? await buildSignedImageUrl(db, resolved, row.thumbnail_url, authUser.uid, 7200)
            : row.thumbnail_url;

        return sanitizeListingRow(row, {
          unlocked,
          streamUrl,
          thumbnailUrl: thumbUrl,
          quote,
        });
      })
    );

    const myPurchasesEnriched = await Promise.all(
      myPurchases.map(async (p) => {
        let streamUrl: string | null = null;
        if (authUser && unlockedIds.has(p.listing_id)) {
          const st = await signMediaAccessToken(db, resolved, {
            sub: authUser.uid,
            resourceId: p.listing_id,
            kind: 'adult_video',
            ttlSec: 7200,
          });
          streamUrl = `/api/adult/videos/stream/${encodeURIComponent(p.listing_id)}?st=${encodeURIComponent(st)}`;
        }
        return {
          ...p,
          stream_url: streamUrl,
        };
      })
    );

    return jsonRes({
      success: true,
      category: 'I LOVE SEXXX',
      buyerCurrency,
      defaultQuote: baseQuote,
      listings,
      unlockedListingIds: Array.from(unlockedIds),
      myPurchases: myPurchasesEnriched,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load marketplace listings.' }, 500);
  }
}

export async function handleAdultSellerDashboard(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    const uid = auth.user.uid;
    const userRow: any = await db.prepare('SELECT id, email, country, currency, bnb_balance, balance FROM users WHERE id = ?').bind(uid).first().catch(() => null);
    const seller: any = await db.prepare('SELECT * FROM video_sellers WHERE user_id = ?').bind(uid).first().catch(() => null);

    let signedSeller = null;
    let performers: any[] = [];
    let consents: any[] = [];
    let listings: any[] = [];
    let sales: any[] = [];
    let payments: any[] = [];

    if (seller) {
      const [idDocView, selfieView, perfRes, consRes, listRes, salesRes, payRes] = await Promise.all([
        buildSignedImageUrl(db, resolved, seller.id_document_url, uid, 7200),
        buildSignedImageUrl(db, resolved, seller.selfie_verification_url, uid, 7200),
        db.prepare('SELECT * FROM performer_verifications WHERE seller_id = ? ORDER BY created_at DESC').bind(seller.id).all().catch(() => ({ results: [] })),
        db.prepare('SELECT * FROM consent_records WHERE seller_id = ? ORDER BY created_at DESC').bind(seller.id).all().catch(() => ({ results: [] })),
        db.prepare('SELECT * FROM video_listings WHERE seller_id = ? ORDER BY created_at DESC').bind(seller.id).all().catch(() => ({ results: [] })),
        db
          .prepare(
            `SELECT vp.*, l.title AS listing_title
             FROM video_purchases vp
             LEFT JOIN video_listings l ON l.id = vp.listing_id
             WHERE vp.seller_id = ?
             ORDER BY vp.created_at DESC
             LIMIT 100`
          )
          .bind(seller.id)
          .all()
          .catch(() => ({ results: [] })),
        db
          .prepare(
            `SELECT sp.*, l.title AS listing_title
             FROM seller_payments sp
             LEFT JOIN video_listings l ON l.id = sp.listing_id
             WHERE sp.seller_id = ?
             ORDER BY sp.created_at DESC
             LIMIT 100`
          )
          .bind(seller.id)
          .all()
          .catch(() => ({ results: [] })),
      ]);

      signedSeller = {
        ...seller,
        id_document_url: idDocView || seller.id_document_url,
        selfie_verification_url: selfieView || seller.selfie_verification_url,
      };

      performers = await Promise.all(
        (perfRes?.results || []).map(async (p: any) => ({
          ...p,
          id_document_url: (await buildSignedImageUrl(db, resolved, p.id_document_url, uid, 7200)) || p.id_document_url,
        }))
      );

      consents = await Promise.all(
        (consRes?.results || []).map(async (c: any) => ({
          ...c,
          rights_attested: Number(c.rights_attested) === 1,
          consent_document_url: (await buildSignedImageUrl(db, resolved, c.consent_document_url, uid, 7200)) || c.consent_document_url,
          ownership_proof_url: (await buildSignedImageUrl(db, resolved, c.ownership_proof_url, uid, 7200)) || c.ownership_proof_url,
        }))
      );

      const userCur = String(userRow?.currency || seller.currency || 'NGN').toUpperCase();
      listings = await Promise.all(
        (listRes?.results || []).map(async (l: any) => {
          const st = await signMediaAccessToken(db, resolved, {
            sub: uid,
            resourceId: l.id,
            kind: 'adult_video',
            ttlSec: 7200,
          });
          const thumbUrl = l.thumbnail_url ? await buildSignedImageUrl(db, resolved, l.thumbnail_url, uid, 7200) : null;
          const quote = await buildVideoQuote(Number(l.price_ngn || DEFAULT_ADULT_VIDEO_PRICE_NGN), userCur, 'wallet_balance', db);
          return sanitizeListingRow(
            { ...l, seller_stage_name: seller.stage_name },
            {
              unlocked: l.moderation_status !== 'removed',
              streamUrl: l.moderation_status !== 'removed' ? `/api/adult/videos/stream/${encodeURIComponent(l.id)}?st=${encodeURIComponent(st)}` : null,
              thumbnailUrl: thumbUrl,
              quote,
            }
          );
        })
      );

      sales = salesRes?.results || [];
      payments = payRes?.results || [];
    }

    const defaultQuote = await buildVideoQuote(
      DEFAULT_ADULT_VIDEO_PRICE_NGN,
      String(userRow?.currency || seller?.currency || 'NGN').toUpperCase(),
      'wallet_balance',
      db
    );

    return jsonRes({
      success: true,
      seller: signedSeller,
      performers,
      consents,
      listings,
      sales,
      payments,
      defaultQuote,
      walletBalanceBnb: roundBnb(Number(userRow?.bnb_balance ?? userRow?.balance ?? 0)),
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load seller dashboard.' }, 500);
  }
}

export async function handleApplyAdultSeller(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const stageName = String(body.stageName || body.stage_name || '').trim();
    const legalName = String(body.legalName || body.legal_name || '').trim();
    const dateOfBirth = String(body.dateOfBirth || body.date_of_birth || '').trim();
    const idDocumentUrl = String(body.idDocumentUrl || body.id_document_url || '').trim();
    const selfieUrl = String(body.selfieVerificationUrl || body.selfie_verification_url || '').trim();

    if (stageName.length < 2 || stageName.length > 80) {
      return jsonRes({ success: false, error: 'Creator / Stage Name must be 2–80 characters.' }, 400);
    }
    if (legalName.length < 2 || legalName.length > 120) {
      return jsonRes({ success: false, error: 'Legal Full Name matching your government ID is required.' }, 400);
    }
    const age = getAgeYears(dateOfBirth);
    if (age < 18 || age > 110) {
      return jsonRes({ success: false, error: 'Strict 18+ compliance: Seller must be verified 18 years or older.' }, 400);
    }
    if (!isSafeImageDocUrl(idDocumentUrl) || !isSafeImageDocUrl(selfieUrl)) {
      return jsonRes({ success: false, error: 'Government ID and Selfie verification documents must be uploaded securely.' }, 400);
    }

    const userRow: any = await db
      .prepare('SELECT id, email, country, currency FROM users WHERE id = ?')
      .bind(auth.user.uid)
      .first()
      .catch(() => null);
    if (!userRow) {
      return jsonRes({ success: false, error: 'User profile not found. Complete registration first.' }, 404);
    }

    const existing: any = await db.prepare('SELECT * FROM video_sellers WHERE user_id = ?').bind(auth.user.uid).first().catch(() => null);
    if (existing?.verification_status === 'suspended') {
      return jsonRes({ success: false, error: 'This seller account is suspended by compliance moderation.' }, 403);
    }

    const nowIso = new Date().toISOString();
    const sellerId = existing?.id || `vsel_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

    if (existing) {
      await db
        .prepare(
          `UPDATE video_sellers
           SET stage_name = ?, legal_name = ?, date_of_birth = ?,
               id_document_url = ?, selfie_verification_url = ?,
               verification_status = 'pending', review_note = NULL, updated_at = ?
           WHERE id = ?`
        )
        .bind(stageName, legalName, dateOfBirth, idDocumentUrl, selfieUrl, nowIso, sellerId)
        .run();
    } else {
      await db
        .prepare(
          `INSERT INTO video_sellers (
             id, user_id, stage_name, legal_name, email, country, currency,
             date_of_birth, id_document_url, selfie_verification_url,
             verification_status, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
        )
        .bind(
          sellerId,
          auth.user.uid,
          stageName,
          legalName,
          userRow.email || auth.user.email,
          userRow.country || 'NG',
          userRow.currency || 'NGN',
          dateOfBirth,
          idDocumentUrl,
          selfieUrl,
          nowIso,
          nowIso
        )
        .run();
    }

    const adminRow: any = await db
      .prepare(`SELECT id FROM users WHERE role = 'admin' OR LOWER(email) = 'bunnysusanfabio@gmail.com' LIMIT 1`)
      .first()
      .catch(() => null);
    if (adminRow?.id) {
      await createNotification(
        db,
        adminRow.id,
        'New 18+ Seller KYC Application',
        `${stageName} (${userRow.email || auth.user.email}) submitted seller KYC verification for I LOVE SEXXX.`,
        'moderation'
      );
    }

    await writeAuditLog(db, {
      actorUserId: auth.user.uid,
      actorEmail: userRow.email || auth.user.email,
      action: 'adult_seller_kyc_submitted',
      entityType: 'video_seller',
      entityId: sellerId,
      ipAddress: getClientIp(request),
      details: `Seller KYC submitted by ${stageName} (${legalName})`,
    });

    const seller = await db.prepare('SELECT * FROM video_sellers WHERE id = ?').bind(sellerId).first();
    return jsonRes({ success: true, seller });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to submit seller application.' }, 500);
  }
}

export async function handleCreatePerformerVerification(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    const seller: any = await db.prepare('SELECT * FROM video_sellers WHERE user_id = ?').bind(auth.user.uid).first().catch(() => null);
    if (!seller) {
      return jsonRes({ success: false, error: 'Submit Seller KYC verification first.' }, 403);
    }
    if (seller.verification_status === 'suspended') {
      return jsonRes({ success: false, error: 'Suspended sellers cannot submit performer verifications.' }, 403);
    }

    const body: any = await request.json().catch(() => ({}));
    const performerName = String(body.performerName || body.performer_name || '').trim();
    const dateOfBirth = String(body.dateOfBirth || body.date_of_birth || '').trim();
    const idType = String(body.idType || body.id_type || 'government_id').trim();
    const idDocumentUrl = String(body.idDocumentUrl || body.id_document_url || '').trim();

    if (performerName.length < 2 || performerName.length > 120) {
      return jsonRes({ success: false, error: 'Performer full name is required.' }, 400);
    }
    const age = getAgeYears(dateOfBirth);
    if (age < 18 || age > 110) {
      return jsonRes({ success: false, error: 'Performer must be strictly 18 years or older.' }, 400);
    }
    if (!isSafeImageDocUrl(idDocumentUrl)) {
      return jsonRes({ success: false, error: 'Valid uploaded performer ID document is required.' }, 400);
    }

    const id = `perf_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO performer_verifications (
           id, seller_id, performer_name, date_of_birth, id_type, id_document_url, verification_status, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
      )
      .bind(id, seller.id, performerName, dateOfBirth, idType, idDocumentUrl, nowIso)
      .run();

    await writeAuditLog(db, {
      actorUserId: auth.user.uid,
      actorEmail: auth.user.email,
      action: 'performer_verification_submitted',
      entityType: 'performer_verification',
      entityId: id,
      ipAddress: getClientIp(request),
      details: `Performer 18+ verification submitted for ${performerName} by seller ${seller.id}`,
    });

    const record = await db.prepare('SELECT * FROM performer_verifications WHERE id = ?').bind(id).first();
    return jsonRes({ success: true, performer: record });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to save performer verification.' }, 500);
  }
}

export async function handleCreateConsentRecord(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    const seller: any = await db.prepare('SELECT * FROM video_sellers WHERE user_id = ?').bind(auth.user.uid).first().catch(() => null);
    if (!seller) {
      return jsonRes({ success: false, error: 'Submit Seller KYC verification first.' }, 403);
    }
    if (seller.verification_status === 'suspended') {
      return jsonRes({ success: false, error: 'Suspended sellers cannot submit consent records.' }, 403);
    }

    const body: any = await request.json().catch(() => ({}));
    const performerVerificationId = body.performerVerificationId ? String(body.performerVerificationId).trim() : null;
    const performerName = String(body.performerName || body.performer_name || '').trim();
    const consentDocUrl = String(body.consentDocumentUrl || body.consent_document_url || '').trim();
    const ownershipProofUrl = String(body.ownershipProofUrl || body.ownership_proof_url || '').trim();
    const signedAt = String(body.signedAt || body.signed_at || new Date().toISOString().slice(0, 10)).trim();
    const rightsAttested = body.rightsAttested === true || body.rights_attested === true;

    if (!rightsAttested) {
      return jsonRes({ success: false, error: 'Explicit performer consent and commercial rights attestation is required.' }, 400);
    }
    if (performerName.length < 2) {
      return jsonRes({ success: false, error: 'Performer name on the consent agreement is required.' }, 400);
    }
    if (!isSafeImageDocUrl(consentDocUrl) || !isSafeImageDocUrl(ownershipProofUrl)) {
      return jsonRes({ success: false, error: 'Both signed Performer Consent and Content Ownership Proof documents are required.' }, 400);
    }
    if (performerVerificationId) {
      const perf: any = await db
        .prepare('SELECT id FROM performer_verifications WHERE id = ? AND seller_id = ?')
        .bind(performerVerificationId, seller.id)
        .first()
        .catch(() => null);
      if (!perf) {
        return jsonRes({ success: false, error: 'Selected performer verification record does not belong to your seller account.' }, 400);
      }
    }

    const id = `cons_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO consent_records (
           id, seller_id, performer_verification_id, performer_name,
           consent_document_url, ownership_proof_url, signed_at, rights_attested, status, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)`
      )
      .bind(id, seller.id, performerVerificationId, performerName, consentDocUrl, ownershipProofUrl, signedAt, nowIso)
      .run();

    await writeAuditLog(db, {
      actorUserId: auth.user.uid,
      actorEmail: auth.user.email,
      action: 'consent_record_submitted',
      entityType: 'consent_record',
      entityId: id,
      ipAddress: getClientIp(request),
      details: `Consent & ownership proof submitted for performer "${performerName}" by seller ${seller.id}`,
    });

    const record = await db.prepare('SELECT * FROM consent_records WHERE id = ?').bind(id).first();
    return jsonRes({ success: true, consent: record });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to save consent record.' }, 500);
  }
}

export async function handleUploadAdultMedia(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    const seller: any = await db
      .prepare('SELECT * FROM video_sellers WHERE user_id = ?')
      .bind(auth.user.uid)
      .first()
      .catch(() => null);

    if (!seller || seller.verification_status !== 'approved') {
      return jsonRes(
        {
          success: false,
          error: 'Only Admin-approved verified 18+ sellers may upload protected adult video files.',
        },
        403
      );
    }

    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return jsonRes({ success: false, error: 'Multipart video file upload is required.' }, 400);
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return jsonRes({ success: false, error: 'Missing video file field.' }, 400);
    }

    const validation = validateAdultVideoInput({
      fileName: file.name,
      fileType: file.type,
      fileSize: file.size,
    });
    if (!validation.valid || !validation.ext || !validation.mime) {
      return jsonRes({ success: false, error: validation.error || 'Invalid video file.' }, 400);
    }

    const ab = await file.arrayBuffer();
    const bytes = new Uint8Array(ab);
    if (!hasValidVideoMagicBytes(bytes, validation.ext)) {
      return jsonRes(
        { success: false, error: 'Video file binary header failed verification. Upload a valid MP4, WEBM, or MOV.' },
        400
      );
    }

    const stored = await storeProtectedAdultVideo(resolved, {
      bytes,
      ext: validation.ext,
      mime: validation.mime,
    });
    if (!stored.ok || !stored.mediaKey) {
      return jsonRes({ success: false, error: stored.error || 'Private video storage unavailable.' }, 503);
    }

    await writeAuditLog(db, {
      actorUserId: auth.user.uid,
      actorEmail: auth.user.email,
      action: 'adult_video_uploaded',
      entityType: 'adult_media',
      entityId: stored.mediaKey,
      ipAddress: getClientIp(request),
      details: `Verified seller ${seller.id} uploaded protected ${validation.ext} (${bytes.length} bytes) to ${stored.hostingProvider}`,
    });

    return jsonRes({
      success: true,
      mediaKey: stored.mediaKey,
      hostingProvider: stored.hostingProvider,
      format: validation.ext,
      bytes: bytes.length,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Adult video upload failed.' }, 500);
  }
}

export async function handleCreateAdultListing(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    const seller: any = await db
      .prepare('SELECT * FROM video_sellers WHERE user_id = ?')
      .bind(auth.user.uid)
      .first()
      .catch(() => null);

    if (!seller || seller.verification_status !== 'approved') {
      return jsonRes(
        {
          success: false,
          error: 'Unverified sellers cannot create video listings. Wait for Admin 18+ KYC approval.',
        },
        403
      );
    }

    const body: any = await request.json().catch(() => ({}));
    const title = String(body.title || '').trim();
    const description = String(body.description || '').trim();
    const subcategory = String(body.subcategory || 'Featured').trim().slice(0, 60);
    const thumbnailUrl = body.thumbnailUrl || body.thumbnail_url ? String(body.thumbnailUrl || body.thumbnail_url).trim() : null;
    const protectedVideoKey = String(body.protectedVideoKey || body.mediaKey || '').trim();
    const hostingProvider = String(body.hostingProvider || (protectedVideoKey.startsWith('r2://') ? 'private_r2_stream' : 'private_node_stream'));
    const durationSeconds = Math.max(0, Math.floor(Number(body.durationSeconds || body.duration_seconds || 0)));
    const priceNgn = Math.max(MIN_ADULT_VIDEO_PRICE_NGN, Number(body.priceNgn || body.price_ngn || DEFAULT_ADULT_VIDEO_PRICE_NGN));
    const is18PlusConfirmed = body.is18PlusConfirmed === true || body.is_18_plus_confirmed === true;
    const performerVerificationId = String(body.performerVerificationId || body.performer_verification_id || '').trim();
    const consentRecordId = String(body.consentRecordId || body.consent_record_id || '').trim();

    if (title.length < 4 || title.length > 140) {
      return jsonRes({ success: false, error: 'Video title must be 4–140 characters.' }, 400);
    }
    if (description.length < 10 || description.length > 2000) {
      return jsonRes({ success: false, error: 'Description must be 10–2,000 characters.' }, 400);
    }
    if (!is18PlusConfirmed) {
      return jsonRes({ success: false, error: 'You must attest that all content and performers are 18+.' }, 400);
    }
    if (!isPrivateAdultMediaKey(protectedVideoKey)) {
      return jsonRes(
        {
          success: false,
          error: 'Video must be uploaded through the protected adult media endpoint (Cloudinary/public URLs are prohibited).',
        },
        400
      );
    }
    if (thumbnailUrl && !isSafeImageDocUrl(thumbnailUrl)) {
      return jsonRes({ success: false, error: 'Cover thumbnail URL is invalid.' }, 400);
    }

    const perf: any = performerVerificationId
      ? await db
          .prepare('SELECT * FROM performer_verifications WHERE id = ? AND seller_id = ?')
          .bind(performerVerificationId, seller.id)
          .first()
          .catch(() => null)
      : null;
    if (!perf || perf.verification_status === 'rejected') {
      return jsonRes({ success: false, error: 'A valid non-rejected Performer 18+ Verification record is required.' }, 400);
    }

    const cons: any = consentRecordId
      ? await db
          .prepare('SELECT * FROM consent_records WHERE id = ? AND seller_id = ?')
          .bind(consentRecordId, seller.id)
          .first()
          .catch(() => null)
      : null;
    if (!cons || Number(cons.rights_attested) !== 1 || cons.status === 'rejected') {
      return jsonRes({ success: false, error: 'A valid Performer Consent & Ownership Proof record is required.' }, 400);
    }

    const listingId = `vvid_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const nowIso = new Date().toISOString();
    const consentReady = perf.verification_status === 'approved' && cons.status === 'approved' ? 1 : 0;

    await db
      .prepare(
        `INSERT INTO video_listings (
           id, seller_id, user_id, title, description, category, subcategory,
           thumbnail_url, protected_video_key, hosting_provider, duration_seconds, price_ngn,
           moderation_status, is_18_plus_confirmed, consent_verified, ownership_verified,
           created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, 'I LOVE SEXXX', ?, ?, ?, ?, ?, ?, 'pending_review', 1, ?, ?, ?, ?)`
      )
      .bind(
        listingId,
        seller.id,
        auth.user.uid,
        title,
        description,
        subcategory || 'Featured',
        thumbnailUrl,
        protectedVideoKey,
        hostingProvider,
        durationSeconds,
        priceNgn,
        consentReady,
        consentReady,
        nowIso,
        nowIso
      )
      .run();

    await db
      .prepare('UPDATE consent_records SET listing_id = COALESCE(listing_id, ?) WHERE id = ?')
      .bind(listingId, cons.id)
      .run()
      .catch(() => {});

    const adminRow: any = await db
      .prepare(`SELECT id FROM users WHERE role = 'admin' OR LOWER(email) = 'bunnysusanfabio@gmail.com' LIMIT 1`)
      .first()
      .catch(() => null);
    if (adminRow?.id) {
      await createNotification(
        db,
        adminRow.id,
        'New I LOVE SEXXX Video Pending Review',
        `${seller.stage_name} submitted "${title}" (${priceNgn} NGN) for Admin compliance moderation.`,
        'moderation'
      );
    }

    await writeAuditLog(db, {
      actorUserId: auth.user.uid,
      actorEmail: auth.user.email,
      action: 'adult_listing_submitted',
      entityType: 'video_listing',
      entityId: listingId,
      ipAddress: getClientIp(request),
      details: `Listing "${title}" (${priceNgn} NGN) queued for pending_review by seller ${seller.id}`,
    });

    const row: any = await db.prepare('SELECT * FROM video_listings WHERE id = ?').bind(listingId).first();
    return jsonRes({
      success: true,
      listing: sanitizeListingRow({ ...row, seller_stage_name: seller.stage_name }, { unlocked: false }),
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to create video listing.' }, 500);
  }
}

export async function handlePurchaseAdultVideo(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const ip = getClientIp(request);
    const rl = checkRateLimit(`adult_buy:${ip}`, 12, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Sign in to purchase access.' }, 401);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const listingId = String(body.listingId || '').trim();
    const paymentMethod = body.paymentMethod === 'bnb_onchain' ? 'bnb_onchain' : 'wallet_balance';
    const txHashInput = body.txHash ? String(body.txHash).trim() : '';
    const age18Confirmed = body.age18Confirmed === true || body.age_18_confirmed === true;

    if (!listingId) return jsonRes({ success: false, error: 'listingId is required.' }, 400);
    if (!age18Confirmed) {
      return jsonRes({ success: false, error: 'Explicit 18+ age confirmation is required before purchase.' }, 400);
    }

    const [buyer, listing]: any[] = await Promise.all([
      db.prepare('SELECT * FROM users WHERE id = ?').bind(auth.user.uid).first(),
      db
        .prepare(
          `SELECT l.*, s.stage_name AS seller_stage_name, s.verification_status AS seller_verification_status
           FROM video_listings l
           INNER JOIN video_sellers s ON s.id = l.seller_id
           WHERE l.id = ?`
        )
        .bind(listingId)
        .first(),
    ]);

    if (!buyer) return jsonRes({ success: false, error: 'Buyer account not found.' }, 404);
    if (!listing) return jsonRes({ success: false, error: 'Video listing not found.' }, 404);
    if (
      listing.moderation_status !== 'approved' ||
      listing.seller_verification_status !== 'approved' ||
      Number(listing.consent_verified) !== 1 ||
      Number(listing.ownership_verified) !== 1
    ) {
      return jsonRes({ success: false, error: 'This listing is not approved for public purchase.' }, 403);
    }
    if (listing.user_id === buyer.id) {
      return jsonRes({ success: false, error: 'Sellers cannot purchase their own video listing.' }, 400);
    }

    const existingPurchase: any = await db
      .prepare('SELECT id FROM video_purchases WHERE listing_id = ? AND buyer_user_id = ?')
      .bind(listingId, buyer.id)
      .first()
      .catch(() => null);
    if (existingPurchase) {
      return jsonRes({ success: false, error: 'You already hold active access for this video.' }, 409);
    }

    const buyerCurrency = String(body.currency || buyer.currency || 'NGN').toUpperCase();
    const quote = await buildVideoQuote(Number(listing.price_ngn || DEFAULT_ADULT_VIDEO_PRICE_NGN), buyerCurrency, paymentMethod, db);
    const grossBnb = roundBnb(quote.bnbAmount);
    const commissionBnb = roundBnb(quote.developerCommissionBnb);
    const sellerNetBnb = roundBnb(quote.sellerAllocationBnb);
    const networkFeeBnb = quote.networkFeeBnb;

    const nowIso = new Date().toISOString();
    const reference = `ILX-${Date.now()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    let verifiedTxHash: string | null = null;

    if (paymentMethod === 'wallet_balance') {
      const avail = roundBnb(Number(buyer.bnb_balance ?? buyer.balance ?? 0));
      if (avail < grossBnb) {
        return jsonRes(
          {
            success: false,
            error: `Insufficient platform BNB balance (${avail} BNB available, ${grossBnb} BNB required).`,
          },
          400
        );
      }
      const debitRes = await db
        .prepare(
          `UPDATE users
           SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
               balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
               total_fees_paid = ROUND(COALESCE(total_fees_paid, 0) + ?, 8),
               updated_at = ?
           WHERE id = ? AND COALESCE(bnb_balance, balance, 0) >= ?`
        )
        .bind(grossBnb, grossBnb, commissionBnb, nowIso, buyer.id, grossBnb)
        .run();

      if (Number(debitRes?.meta?.changes ?? 0) !== 1) {
        return jsonRes({ success: false, error: 'Wallet balance changed concurrently. Please retry.' }, 409);
      }
      await syncUserWallet(db, buyer.id);
    } else {
      if (!isValidTxHash(txHashInput)) {
        return jsonRes({ success: false, error: 'Valid BSC transaction hash (0x...) is required.' }, 400);
      }
      const normalizedHash = txHashInput.toLowerCase();
      const [dupVp, dupDep, dupTx, dupTask, dupAct] = await Promise.all([
        db.prepare('SELECT id FROM video_purchases WHERE tx_hash = ?').bind(normalizedHash).first().catch(() => null),
        db.prepare('SELECT id FROM deposits WHERE tx_hash = ?').bind(normalizedHash).first().catch(() => null),
        db.prepare('SELECT id FROM transactions WHERE tx_hash = ?').bind(normalizedHash).first().catch(() => null),
        db.prepare('SELECT id FROM tasks WHERE funding_tx_hash = ?').bind(normalizedHash).first().catch(() => null),
        db.prepare('SELECT id FROM account_activations WHERE tx_hash = ?').bind(normalizedHash).first().catch(() => null),
      ]);
      if (dupVp || dupDep || dupTx || dupTask || dupAct) {
        return jsonRes({ success: false, error: 'This BSC transaction hash has already been redeemed.' }, 409);
      }

      const config = await getPlatformConfig(db, resolved);
      if (!config.receivingWallet) {
        return jsonRes({ success: false, error: 'Platform BNB receiving wallet is not configured.' }, 503);
      }
      const verification = await verifyBnbTransaction({
        rpcUrl: config.rpcUrl,
        txHash: normalizedHash,
        expectedChainId: config.chainId,
        expectedTo: config.receivingWallet,
        minValueBnb: roundBnb(grossBnb * 0.995),
        requiredConfirmations: config.requiredConfirmations,
      });
      if (!verification.valid) {
        return jsonRes({ success: false, error: verification.error || 'BSC Mainnet payment verification failed.' }, 400);
      }
      verifiedTxHash = normalizedHash;
    }

    const purchaseId = `vpur_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const accessId = `vacc_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const sellerPaymentId = `spay_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

    // Record 30% Developer Commission ONCE (UNIQUE lock on source_reference)
    const commResult = await recordDeveloperCommission(db, {
      sourceType: 'video_purchase',
      sourceId: purchaseId,
      sourceReference: reference,
      payerUserId: buyer.id,
      payerEmail: buyer.email || auth.user.email,
      grossBnb,
      commissionPercent: PLATFORM_FEE_PERCENT,
      commissionBnb,
      netBnb: sellerNetBnb,
      grossNgn: quote.ngnAmount,
      commissionNgn: quote.developerCommissionNgn,
      netNgn: quote.sellerAllocationNgn,
      txHash: verifiedTxHash,
      description: `30% Developer Commission on I LOVE SEXXX purchase "${listing.title}" (${reference})`,
    });

    if (commResult.duplicate) {
      return jsonRes({ success: false, error: 'Duplicate purchase reference detected.' }, 409);
    }

    // Credit 70% net ONCE to Seller Wallet + record purchase, access & seller_payments atomically
    await db.batch([
      db
        .prepare(
          `INSERT INTO video_purchases (
             id, listing_id, buyer_user_id, buyer_email, seller_id, reference, tx_hash,
             payment_method, buyer_currency, local_price, exchange_rate, ngn_amount,
             gross_bnb, commission_percent, commission_bnb, seller_net_bnb, network_fee_bnb,
             status, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?)`
        )
        .bind(
          purchaseId,
          listing.id,
          buyer.id,
          buyer.email || auth.user.email,
          listing.seller_id,
          reference,
          verifiedTxHash,
          paymentMethod,
          quote.localCurrency,
          quote.localAmount,
          quote.exchangeRate,
          quote.ngnAmount,
          grossBnb,
          PLATFORM_FEE_PERCENT,
          commissionBnb,
          sellerNetBnb,
          networkFeeBnb,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO video_access (
             id, purchase_id, listing_id, user_id, access_token_hash, revocation_status, view_count, created_at
           ) VALUES (?, ?, ?, ?, ?, 'active', 0, ?)`
        )
        .bind(accessId, purchaseId, listing.id, buyer.id, reference, nowIso),
      db
        .prepare(
          `INSERT INTO seller_payments (
             id, seller_id, seller_user_id, listing_id, purchase_id, reference,
             gross_bnb, commission_percent, commission_bnb, net_seller_bnb,
             gross_ngn, net_seller_ngn, status, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'credited_to_wallet', ?)`
        )
        .bind(
          sellerPaymentId,
          listing.seller_id,
          listing.user_id,
          listing.id,
          purchaseId,
          `${reference}-NET70`,
          grossBnb,
          PLATFORM_FEE_PERCENT,
          commissionBnb,
          sellerNetBnb,
          quote.ngnAmount,
          quote.sellerAllocationNgn,
          nowIso
        ),
      db
        .prepare(
          `UPDATE users
           SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
               balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
               total_earned = ROUND(COALESCE(total_earned, 0) + ?, 8),
               updated_at = ?
           WHERE id = ?`
        )
        .bind(sellerNetBnb, sellerNetBnb, sellerNetBnb, nowIso, listing.user_id),
      db
        .prepare(
          `UPDATE video_sellers
           SET total_earned_bnb = ROUND(COALESCE(total_earned_bnb, 0) + ?, 8),
               total_sales = COALESCE(total_sales, 0) + 1,
               updated_at = ?
           WHERE id = ?`
        )
        .bind(sellerNetBnb, nowIso, listing.seller_id),
      db
        .prepare(
          `UPDATE video_listings
           SET purchase_count = COALESCE(purchase_count, 0) + 1,
               updated_at = ?
           WHERE id = ?`
        )
        .bind(nowIso, listing.id),
      db
        .prepare(
          `INSERT INTO transactions (
             id, reference, tx_hash, user_id, email, product_id, amount, gross_amount,
             fee_amount, platform_fee, fee, net_amount, currency, payment_method, description,
             status, transaction_type, created_at, completed_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BNB', ?, ?, 'completed', 'video_purchase', ?, ?)`
        )
        .bind(
          `tx_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          reference,
          verifiedTxHash,
          buyer.id,
          buyer.email || auth.user.email,
          listing.id,
          grossBnb,
          grossBnb,
          commissionBnb,
          commissionBnb,
          commissionBnb,
          sellerNetBnb,
          paymentMethod,
          `I LOVE SEXXX purchase: "${listing.title}" (${quote.localAmount} ${quote.localCurrency})`,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO wallet_transactions (
             id, user_id, reference, tx_hash, amount, gross_amount, fee_amount, platform_fee,
             net_amount, type, transaction_type, description, status, created_at, completed_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'video_purchase', 'video_purchase', ?, 'Completed', ?, ?)`
        )
        .bind(
          `wtx_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          buyer.id,
          reference,
          verifiedTxHash,
          grossBnb,
          grossBnb,
          commissionBnb,
          commissionBnb,
          sellerNetBnb,
          `Unlocked 18+ Video: "${listing.title}"`,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO wallet_transactions (
             id, user_id, reference, tx_hash, amount, gross_amount, fee_amount, platform_fee,
             net_amount, type, transaction_type, description, status, created_at, completed_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'seller_payout', 'seller_payout', ?, 'Completed', ?, ?)`
        )
        .bind(
          `wtx_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          listing.user_id,
          `${reference}-NET70`,
          verifiedTxHash,
          sellerNetBnb,
          grossBnb,
          commissionBnb,
          commissionBnb,
          sellerNetBnb,
          `70% Net Seller Payout for "${listing.title}" (30% developer fee already deducted)`,
          nowIso,
          nowIso
        ),
    ]);

    await syncUserWallet(db, listing.user_id);

    const receipt = await createPaymentReceipt(db, {
      userId: buyer.id,
      userEmail: buyer.email || auth.user.email,
      transactionType: 'video_purchase',
      reference,
      txHash: verifiedTxHash,
      paymentMethod,
      grossAmount: grossBnb,
      commissionAmount: commissionBnb,
      netAmount: sellerNetBnb,
      localCurrency: quote.localCurrency,
      localAmount: quote.localAmount,
      ngnAmount: quote.ngnAmount,
      status: 'completed',
      description: `Unlocked I LOVE SEXXX video "${listing.title}" (30% commission: ${commissionBnb} BNB, 70% seller allocation: ${sellerNetBnb} BNB)`,
    });

    await Promise.all([
      createNotification(
        db,
        buyer.id,
        'Video Access Unlocked',
        `Your purchase of "${listing.title}" is confirmed. Stream securely in your I LOVE SEXXX library.`,
        'marketplace'
      ),
      createNotification(
        db,
        listing.user_id,
        '70% Video Sale Credited',
        `You earned ${sellerNetBnb} BNB (70% of ${grossBnb} BNB) from a purchase of "${listing.title}".`,
        'wallet'
      ),
      writeAuditLog(db, {
        actorUserId: buyer.id,
        actorEmail: buyer.email || auth.user.email,
        action: 'adult_video_purchased',
        entityType: 'video_purchase',
        entityId: purchaseId,
        ipAddress: ip,
        txHash: verifiedTxHash,
        details: `Purchased listing ${listing.id} (${grossBnb} BNB gross, ${commissionBnb} BNB 30% commission, ${sellerNetBnb} BNB 70% seller net)`,
      }),
    ]);

    const streamToken = await signMediaAccessToken(db, resolved, {
      sub: buyer.id,
      resourceId: listing.id,
      kind: 'adult_video',
      ttlSec: 7200,
    });
    const streamUrl = `/api/adult/videos/stream/${encodeURIComponent(listing.id)}?st=${encodeURIComponent(streamToken)}`;
    const purchase = await db.prepare('SELECT * FROM video_purchases WHERE id = ?').bind(purchaseId).first();

    return jsonRes({
      success: true,
      purchase: { ...purchase, stream_url: streamUrl },
      streamUrl,
      receipt,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Purchase failed.' }, 500);
  }
}

export async function handleStreamAdultVideo(
  request: Request,
  env: any,
  listingIdRaw: string
): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    await ensureDatabaseSchema(db);
    const listingId = decodeURIComponent(String(listingIdRaw || '')).trim();
    if (!listingId) return jsonRes({ success: false, error: 'Missing listing ID.' }, 400);

    const url = new URL(request.url);
    const streamToken = url.searchParams.get('st') || url.searchParams.get('token');
    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');

    let viewerUid: string | null = null;
    let viewerEmail: string | null = null;

    if (authHeader) {
      const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
        allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
      });
      if (auth.success && auth.user) {
        viewerUid = auth.user.uid;
        viewerEmail = auth.user.email || null;
      }
    }

    if (!viewerUid && streamToken) {
      const tokRes = await verifyMediaAccessToken(db, resolved, streamToken, 'adult_video', listingId);
      if (tokRes.valid && tokRes.payload?.sub) {
        viewerUid = tokRes.payload.sub;
        const u: any = await db.prepare('SELECT email FROM users WHERE id = ?').bind(viewerUid).first().catch(() => null);
        viewerEmail = u?.email || null;
      }
    }

    if (!viewerUid) {
      return jsonRes({ success: false, error: 'Authenticated or signed playback access is required.' }, 401);
    }

    const listing: any = await db.prepare('SELECT * FROM video_listings WHERE id = ?').bind(listingId).first().catch(() => null);
    if (!listing || listing.moderation_status === 'removed') {
      return jsonRes({ success: false, error: 'Protected video is unavailable or has been removed.' }, 404);
    }

    const isAdmin = isAdminEmail(viewerEmail, resolved);
    const isOwner = listing.user_id === viewerUid;

    let accessRow: any = null;
    if (!isAdmin && !isOwner) {
      if (listing.moderation_status !== 'approved') {
        return jsonRes({ success: false, error: 'Access denied.' }, 403);
      }
      accessRow = await db
        .prepare(
          `SELECT va.*
           FROM video_access va
           INNER JOIN video_purchases vp ON vp.id = va.purchase_id
           WHERE va.listing_id = ? AND va.user_id = ?
             AND va.revocation_status = 'active' AND vp.status = 'completed'
           LIMIT 1`
        )
        .bind(listingId, viewerUid)
        .first()
        .catch(() => null);
      if (!accessRow) {
        return jsonRes({ success: false, error: 'Purchase required to stream this video.' }, 403);
      }
      await db
        .prepare('UPDATE video_access SET view_count = COALESCE(view_count, 0) + 1, last_accessed_at = ? WHERE id = ?')
        .bind(new Date().toISOString(), accessRow.id)
        .run()
        .catch(() => {});
    }

    return streamProtectedAdultVideo(request, resolved, listing.protected_video_key);
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Protected stream error.' }, 500);
  }
}

export async function handleReportAdultContent(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const ip = getClientIp(request);
    const rl = checkRateLimit(`adult_report:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureDatabaseSchema(db);
    const authUser = await resolveOptionalAuth(request, resolved, env);
    const body: any = await request.json().catch(() => ({}));
    const listingId = String(body.listingId || '').trim();
    const reason = String(body.reason || '').trim();
    const details = String(body.details || '').trim();
    const reporterEmail = String(body.reporterEmail || authUser?.email || '').trim().toLowerCase() || null;

    if (!listingId) return jsonRes({ success: false, error: 'listingId is required.' }, 400);
    if (reason.length < 3 || reason.length > 120) {
      return jsonRes({ success: false, error: 'Select or enter a valid report reason.' }, 400);
    }
    if (details.length < 8 || details.length > 2000) {
      return jsonRes({ success: false, error: 'Provide report details (minimum 8 characters).' }, 400);
    }

    const listing: any = await db.prepare('SELECT id, title FROM video_listings WHERE id = ?').bind(listingId).first().catch(() => null);
    if (!listing) return jsonRes({ success: false, error: 'Video listing not found.' }, 404);

    const reportId = `crep_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const nowIso = new Date().toISOString();

    await db
      .prepare(
        `INSERT INTO content_reports (
           id, listing_id, reporter_user_id, reporter_email, reason, details, status, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
      )
      .bind(reportId, listingId, authUser?.uid || null, reporterEmail, reason, details, nowIso)
      .run();

    const adminRow: any = await db
      .prepare(`SELECT id FROM users WHERE role = 'admin' OR LOWER(email) = 'bunnysusanfabio@gmail.com' LIMIT 1`)
      .first()
      .catch(() => null);
    if (adminRow?.id) {
      await createNotification(
        db,
        adminRow.id,
        `Content Report: ${reason}`,
        `Report filed on "${listing.title}" (${listingId}): ${details.slice(0, 120)}`,
        'moderation'
      );
    }

    await db
      .prepare(
        `INSERT INTO moderation_records (id, entity_type, entity_id, action, reason, moderator_user_id, moderator_email, previous_status, next_status, created_at)
         VALUES (?, 'content_report', ?, 'report_opened', ?, ?, ?, 'none', 'open', ?)`
      )
      .bind(
        `mod_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        reportId,
        `${reason}: ${details}`,
        authUser?.uid || 'anonymous_reporter',
        reporterEmail,
        nowIso
      )
      .run()
      .catch(() => {});

    const report = await db.prepare('SELECT * FROM content_reports WHERE id = ?').bind(reportId).first();
    return jsonRes({ success: true, report });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to submit content report.' }, 500);
  }
}
