import { requireAdmin, isAdminEmail } from './auth';
import {
  resolveServerEnv,
  ensureDatabaseSchema,
  getPlatformConfig,
  clearPlatformConfigCache,
  syncUserWallet,
  recordSecurityLog,
  createNotification,
} from '../lib/database';
import {
  isValidEvmAddress,
  isValidTxHash,
  isValidSafeRpcUrl,
  verifyBnbTransaction,
  introspectBep20Contract,
  roundBnb,
} from '../lib/bnb';
import { buildPlatformEarningsReport } from './walletService';
import { getClientIp } from './rateLimit';
import {
  recordDeveloperCommission,
  getDeveloperCommissionSummary,
  writeAuditLog,
} from './commissionService';
import { processSubmissionDecision } from './taskHandler';
import { PLATFORM_FEE_PERCENT } from './fees';
import { validateCommunityUrl } from '../utils/communityLinks';
import { buildSignedImageUrl, signMediaAccessToken } from './mediaToken';
import { buildVideoQuote, DEFAULT_ADULT_VIDEO_PRICE_NGN } from './adultMarketplaceHandler';

export const ADMIN_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...ADMIN_CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function guardAdmin(request: Request, env: any) {
  const resolved = resolveServerEnv(env);
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  return requireAdmin(authHeader, resolved, {
    allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    env: resolved,
  });
}

export async function handleAdminOverview(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const adminCheck = await guardAdmin(request, env);
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes({ success: false, error: adminCheck.error || 'Admin access required.' }, adminCheck.status);
    }

    await ensureDatabaseSchema(db);
    const [
      usersRes,
      depositsRes,
      withdrawalsRes,
      tokensRes,
      coinsRes,
      ordersRes,
      networksRes,
      logsRes,
      tasksRes,
      submissionsRes,
      taskPaymentsRes,
      activationsRes,
      receiptsRes,
      auditLogsRes,
      earnersRes,
      employersRes,
      taskEscrowRes,
      taskEvidenceRes,
      enquiriesRes,
      enquiryResponsesRes,
      videoSellersRes,
      performersRes,
      consentsRes,
      videoListingsRes,
      videoPurchasesRes,
      sellerPaymentsRes,
      contentReportsRes,
      moderationRecordsRes,
      developerCommissions,
      config,
      earnings,
    ] = await Promise.all([
      db.prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT 250').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM deposits ORDER BY created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM withdrawals ORDER BY created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM tokens ORDER BY is_verified DESC, created_at DESC').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM coin_creations ORDER BY created_at DESC LIMIT 100').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM marketplace_orders ORDER BY created_at DESC LIMIT 150').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM supported_networks ORDER BY is_default DESC, chain_id ASC').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM security_logs ORDER BY created_at DESC LIMIT 100').all().catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT t.*,
                  COALESCE(e.remaining_escrow_bnb, b.remaining_budget_bnb, t.escrow_budget_bnb, 0) AS remaining_budget_bnb,
                  COALESCE(e.released_escrow_bnb, b.spent_budget_bnb, 0) AS spent_budget_bnb,
                  COALESCE(e.refunded_escrow_bnb, b.refunded_budget_bnb, 0) AS refunded_budget_bnb,
                  COALESCE(e.status, b.status, 'funded') AS budget_status
           FROM tasks t
           LEFT JOIN task_escrow e ON e.task_id = t.id
           LEFT JOIN task_budgets b ON b.task_id = t.id
           ORDER BY t.created_at DESC
           LIMIT 200`
        )
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT s.*, t.title AS task_title, t.creator_email, t.creator_id
           FROM task_submissions s
           LEFT JOIN tasks t ON t.id = s.task_id
           ORDER BY COALESCE(s.submitted_at, s.started_at) DESC
           LIMIT 200`
        )
        .all()
        .catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM task_payments ORDER BY created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM account_activations ORDER BY created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM payment_receipts ORDER BY created_at DESC LIMIT 150').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM earner_accounts ORDER BY created_at DESC LIMIT 250').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM employer_accounts ORDER BY created_at DESC LIMIT 250').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM task_escrow ORDER BY created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT te.*, t.title AS task_title, u.email AS worker_email
           FROM task_evidence te
           LEFT JOIN tasks t ON t.id = te.task_id
           LEFT JOIN users u ON u.id = te.user_id
           ORDER BY te.created_at DESC
           LIMIT 200`
        )
        .all()
        .catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM enquiries ORDER BY updated_at DESC, created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM enquiry_responses ORDER BY created_at ASC LIMIT 1000').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM video_sellers ORDER BY created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT pv.*, vs.stage_name AS seller_stage_name
           FROM performer_verifications pv
           LEFT JOIN video_sellers vs ON vs.id = pv.seller_id
           ORDER BY pv.created_at DESC
           LIMIT 200`
        )
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT cr.*, vs.stage_name AS seller_stage_name
           FROM consent_records cr
           LEFT JOIN video_sellers vs ON vs.id = cr.seller_id
           ORDER BY cr.created_at DESC
           LIMIT 200`
        )
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT l.*, vs.stage_name AS seller_stage_name, vs.verification_status AS seller_verification_status
           FROM video_listings l
           LEFT JOIN video_sellers vs ON vs.id = l.seller_id
           ORDER BY l.created_at DESC
           LIMIT 200`
        )
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT vp.*, vl.title AS listing_title
           FROM video_purchases vp
           LEFT JOIN video_listings vl ON vl.id = vp.listing_id
           ORDER BY vp.created_at DESC
           LIMIT 200`
        )
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT sp.*, vl.title AS listing_title
           FROM seller_payments sp
           LEFT JOIN video_listings vl ON vl.id = sp.listing_id
           ORDER BY sp.created_at DESC
           LIMIT 200`
        )
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT cr.*, vl.title AS listing_title
           FROM content_reports cr
           LEFT JOIN video_listings vl ON vl.id = cr.listing_id
           ORDER BY cr.created_at DESC
           LIMIT 200`
        )
        .all()
        .catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM moderation_records ORDER BY created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
      getDeveloperCommissionSummary(db),
      getPlatformConfig(db, resolved),
      buildPlatformEarningsReport(db),
    ]);

    const adminUid = adminCheck.user.uid;
    const usersList: any[] = usersRes?.results || [];
    const depositsList: any[] = depositsRes?.results || [];
    const withdrawalsList: any[] = withdrawalsRes?.results || [];
    const coinsList: any[] = coinsRes?.results || [];
    const ordersList: any[] = ordersRes?.results || [];
    const tasksList: any[] = tasksRes?.results || [];
    const rawSubmissionsList: any[] = submissionsRes?.results || [];
    const activationsList: any[] = activationsRes?.results || [];
    const earnersList: any[] = earnersRes?.results || [];
    const employersList: any[] = employersRes?.results || [];
    const escrowList: any[] = taskEscrowRes?.results || [];
    const rawTaskEvidence: any[] = taskEvidenceRes?.results || [];
    const rawEnquiries: any[] = enquiriesRes?.results || [];
    const rawEnquiryResponses: any[] = enquiryResponsesRes?.results || [];
    const rawVideoSellers: any[] = videoSellersRes?.results || [];
    const rawPerformers: any[] = performersRes?.results || [];
    const rawConsents: any[] = consentsRes?.results || [];
    const rawVideoListings: any[] = videoListingsRes?.results || [];
    const videoPurchasesList: any[] = videoPurchasesRes?.results || [];
    const sellerPaymentsList: any[] = sellerPaymentsRes?.results || [];
    const contentReportsList: any[] = contentReportsRes?.results || [];
    const moderationRecordsList: any[] = moderationRecordsRes?.results || [];

    const respByEnq = new Map<string, any[]>();
    for (const r of rawEnquiryResponses) {
      const arr = respByEnq.get(r.enquiry_id) || [];
      arr.push(r);
      respByEnq.set(r.enquiry_id, arr);
    }

    const [submissionsList, taskEvidenceList, enquiriesList, videoSellersList, performersList, consentsList, videoListingsList] =
      await Promise.all([
        Promise.all(
          rawSubmissionsList.map(async (s) => ({
            ...s,
            evidence_image_url: s.evidence_image_url
              ? (await buildSignedImageUrl(db, resolved, s.evidence_image_url, adminUid, 7200)) || s.evidence_image_url
              : null,
          }))
        ),
        Promise.all(
          rawTaskEvidence.map(async (te) => ({
            ...te,
            view_url: (await buildSignedImageUrl(db, resolved, te.asset_url, adminUid, 7200)) || te.asset_url,
          }))
        ),
        Promise.all(
          rawEnquiries.map(async (e) => ({
            ...e,
            attachment_view_url: e.attachment_url
              ? (await buildSignedImageUrl(db, resolved, e.attachment_url, adminUid, 7200)) || e.attachment_url
              : null,
            responses: respByEnq.get(e.id) || [],
          }))
        ),
        Promise.all(
          rawVideoSellers.map(async (vs) => ({
            ...vs,
            id_document_view_url: (await buildSignedImageUrl(db, resolved, vs.id_document_url, adminUid, 7200)) || vs.id_document_url,
            selfie_view_url: (await buildSignedImageUrl(db, resolved, vs.selfie_verification_url, adminUid, 7200)) || vs.selfie_verification_url,
          }))
        ),
        Promise.all(
          rawPerformers.map(async (p) => ({
            ...p,
            id_document_view_url: (await buildSignedImageUrl(db, resolved, p.id_document_url, adminUid, 7200)) || p.id_document_url,
          }))
        ),
        Promise.all(
          rawConsents.map(async (c) => ({
            ...c,
            rights_attested: Number(c.rights_attested) === 1,
            consent_view_url: (await buildSignedImageUrl(db, resolved, c.consent_document_url, adminUid, 7200)) || c.consent_document_url,
            ownership_view_url: (await buildSignedImageUrl(db, resolved, c.ownership_proof_url, adminUid, 7200)) || c.ownership_proof_url,
          }))
        ),
        Promise.all(
          rawVideoListings.map(async (l) => {
            const st = await signMediaAccessToken(db, resolved, {
              sub: adminUid,
              resourceId: l.id,
              kind: 'adult_video',
              ttlSec: 7200,
            });
            const thumbUrl = l.thumbnail_url ? await buildSignedImageUrl(db, resolved, l.thumbnail_url, adminUid, 7200) : null;
            const quote = await buildVideoQuote(Number(l.price_ngn || DEFAULT_ADULT_VIDEO_PRICE_NGN), 'NGN', 'wallet_balance', db).catch(
              () => undefined
            );
            return {
              id: l.id,
              seller_id: l.seller_id,
              user_id: l.user_id,
              seller_stage_name: l.seller_stage_name,
              seller_verification_status: l.seller_verification_status,
              title: l.title,
              description: l.description,
              category: l.category,
              subcategory: l.subcategory,
              thumbnail_url: thumbUrl,
              hosting_provider: l.hosting_provider,
              duration_seconds: Number(l.duration_seconds || 0),
              price_ngn: Number(l.price_ngn || DEFAULT_ADULT_VIDEO_PRICE_NGN),
              moderation_status: l.moderation_status,
              moderation_note: l.moderation_note,
              is_18_plus_confirmed: Number(l.is_18_plus_confirmed) === 1,
              consent_verified: Number(l.consent_verified) === 1,
              ownership_verified: Number(l.ownership_verified) === 1,
              purchase_count: Number(l.purchase_count || 0),
              stream_url: l.moderation_status !== 'removed' ? `/api/adult/videos/stream/${encodeURIComponent(l.id)}?st=${encodeURIComponent(st)}` : null,
              quote,
              created_at: l.created_at,
              updated_at: l.updated_at,
              published_at: l.published_at,
            };
          })
        ),
      ]);

    const earnerUsers = usersList.filter((u) => u.role === 'earner' || u.role === 'trader');
    const employerUsers = usersList.filter((u) => u.role === 'employer');
    const uniqueWorkers = new Set<string>([
      ...earnerUsers.map((u) => String(u.id)),
      ...submissionsList.map((s) => String(s.worker_id || '')).filter(Boolean),
    ]);
    const uniqueCreators = new Set<string>([
      ...employerUsers.map((u) => String(u.id)),
      ...tasksList.map((t) => String(t.creator_id || '')).filter(Boolean),
    ]);

    const earnerActivationRevenueBnb = roundBnb(
      activationsList
        .filter((a) => (a.account_role || 'earner') === 'earner')
        .reduce((acc, a) => acc + Number(a.bnb_amount || a.gross_bnb || 0), 0)
    );
    const employerActivationRevenueBnb = roundBnb(
      activationsList
        .filter((a) => a.account_role === 'employer')
        .reduce((acc, a) => acc + Number(a.bnb_amount || a.gross_bnb || 0), 0)
    );
    const totalActivationRevenueBnb = roundBnb(earnerActivationRevenueBnb + employerActivationRevenueBnb);
    const totalTaskFundingBnb = roundBnb(
      tasksList.reduce((acc, t) => acc + Number(t.total_budget_bnb || 0), 0)
    );
    const adultMarketplaceRevenueBnb = roundBnb(
      videoPurchasesList.reduce((acc, p) => acc + Number(p.gross_bnb || 0), 0)
    );
    const totalWithdrawalsBnb = roundBnb(
      withdrawalsList
        .filter((w) => String(w.status || '').toLowerCase() !== 'rejected')
        .reduce((acc, w) => acc + Number(w.gross_amount || w.amount || 0), 0)
    );
    const totalBnbPaymentsBnb = roundBnb(
      depositsList.reduce((acc, d) => acc + Number(d.amount || 0), 0) +
        activationsList.filter((a) => a.payment_method === 'bnb_onchain').reduce((acc, a) => acc + Number(a.bnb_amount || 0), 0) +
        tasksList.filter((t) => t.funding_method === 'bnb_onchain').reduce((acc, t) => acc + Number(t.total_budget_bnb || 0), 0) +
        coinsList.reduce((acc, c) => acc + Number(c.fee_bnb || 0), 0) +
        ordersList.reduce((acc, o) => acc + Number(o.bnb_amount || 0), 0) +
        videoPurchasesList.filter((p) => p.payment_method === 'bnb_onchain').reduce((acc, p) => acc + Number(p.gross_bnb || 0), 0)
    );

    const pendingEnquiries = enquiriesList.filter((e) => e.status === 'Submitted' || e.status === 'Under review').length;
    const openContentReports = contentReportsList.filter((r) => r.status === 'open' || r.status === 'under_review').length;
    const pendingAdultModeration =
      videoSellersList.filter((s) => s.verification_status === 'pending').length +
      performersList.filter((p) => p.verification_status === 'pending').length +
      consentsList.filter((c) => c.status === 'pending').length +
      videoListingsList.filter((l) => l.moderation_status === 'pending_review').length;

    const platformStats = {
      totalUsers: usersList.length,
      activatedUsers: usersList.filter((u) => Number(u.is_activated) === 1).length,
      totalEarners: Math.max(earnerUsers.length, earnersList.length),
      activatedEarners: earnerUsers.filter((u) => Number(u.is_activated) === 1).length,
      totalEmployers: Math.max(employerUsers.length, employersList.length),
      activatedEmployers: employerUsers.filter((u) => Number(u.is_activated) === 1).length,
      totalWorkers: uniqueWorkers.size,
      totalTaskCreators: uniqueCreators.size,
      totalTasks: tasksList.length,
      activeTasks: tasksList.filter((t) => t.status === 'active').length,
      completedTasks: tasksList.filter((t) => t.status === 'completed').length,
      pendingSubmissions: submissionsList.filter((s) => s.status === 'pending').length,
      pendingEnquiries,
      pendingAdultModeration,
      openContentReports,
      adultMarketplaceRevenueBnb,
      totalActivationRevenueBnb,
      earnerActivationRevenueBnb,
      employerActivationRevenueBnb,
      totalTaskFundingBnb,
      totalWithdrawalsBnb,
      totalBnbPaymentsBnb,
      totalCommissionBnb: developerCommissions.totalCommissionBnb,
      totalCommissionNgn: developerCommissions.totalCommissionNgn,
      coinCreationRevenueBnb: developerCommissions.bySourceType?.coin_creation?.grossBnb || 0,
      marketplaceRevenueBnb: developerCommissions.bySourceType?.marketplace_order?.grossBnb || 0,
      activationRevenueBnb: totalActivationRevenueBnb,
      taskCommissionBnb:
        developerCommissions.bySourceType?.task_funding?.commissionBnb ||
        developerCommissions.bySourceType?.task_payment?.commissionBnb ||
        0,
      adultMarketplaceCommissionBnb:
        developerCommissions.bySourceType?.video_purchase?.commissionBnb ||
        developerCommissions.bySourceType?.video_seller_transaction?.commissionBnb ||
        0,
    };

    return jsonRes({
      success: true,
      users: usersList,
      earners: earnersList,
      employers: employersList,
      taskEscrow: escrowList,
      taskEvidence: taskEvidenceList,
      enquiries: enquiriesList,
      videoSellers: videoSellersList,
      performerVerifications: performersList,
      consentRecords: consentsList,
      videoListings: videoListingsList,
      videoPurchases: videoPurchasesList,
      sellerPayments: sellerPaymentsList,
      contentReports: contentReportsList,
      moderationRecords: moderationRecordsList,
      deposits: depositsList,
      withdrawals: withdrawalsList,
      tokens: tokensRes?.results || [],
      coinCreations: coinsList,
      orders: ordersList,
      networks: networksRes?.results || [],
      securityLogs: logsRes?.results || [],
      tasks: tasksList,
      taskSubmissions: submissionsList,
      taskPayments: taskPaymentsRes?.results || [],
      accountActivations: activationsList,
      paymentReceipts: receiptsRes?.results || [],
      auditLogs: auditLogsRes?.results || [],
      developerCommissions,
      platformStats,
      config,
      earnings,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load admin overview.' }, 500);
  }
}

export async function handleAdminWithdrawalAction(
  request: Request,
  env: any,
  action: 'approve' | 'reject'
): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const adminCheck = await guardAdmin(request, env);
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes({ success: false, error: adminCheck.error || 'Admin access required.' }, adminCheck.status);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const withdrawalId = String(body.withdrawalId || body.id || '').trim();
    const adminNote = String(body.adminNote || body.note || '').trim();
    const payoutTxHash = body.txHash ? String(body.txHash).trim() : '';

    if (!withdrawalId) return jsonRes({ success: false, error: 'withdrawalId is required.' }, 400);

    const withdrawal: any = await db.prepare('SELECT * FROM withdrawals WHERE id = ?').bind(withdrawalId).first();
    if (!withdrawal) return jsonRes({ success: false, error: 'Withdrawal record not found.' }, 404);
    if (String(withdrawal.status).toLowerCase() !== 'pending') {
      return jsonRes({ success: false, error: `Withdrawal is already ${withdrawal.status}.` }, 400);
    }

    const nowIso = new Date().toISOString();
    const gross = roundBnb(Number(withdrawal.gross_amount || withdrawal.amount || 0));
    const fee = roundBnb(Number(withdrawal.platform_fee ?? withdrawal.fee ?? 0));
    const net = roundBnb(Number(withdrawal.net_amount || Math.max(0, gross - fee)));

    if (action === 'approve') {
      let verifiedHash: string | null = null;
      if (payoutTxHash) {
        if (!isValidTxHash(payoutTxHash)) {
          return jsonRes({ success: false, error: 'Invalid payout transaction hash format.' }, 400);
        }
        const config = await getPlatformConfig(db, resolved);
        const dest = withdrawal.destination_address || withdrawal.account_number;
        const ver = await verifyBnbTransaction({
          rpcUrl: config.rpcUrl,
          txHash: payoutTxHash,
          expectedChainId: config.chainId,
          expectedTo: isValidEvmAddress(dest) ? dest : undefined,
          requiredConfirmations: 1,
        });
        if (!ver.valid) {
          return jsonRes({ success: false, error: ver.error || 'Payout txHash verification failed on BSC Mainnet.' }, 400);
        }
        verifiedHash = payoutTxHash.toLowerCase();
      }

      const upd = await db
        .prepare(
          `UPDATE withdrawals
           SET status = 'Paid',
               tx_hash = COALESCE(?, tx_hash),
               admin_id = ?,
               admin_note = ?,
               completed_at = ?,
               reviewed_at = ?,
               updated_at = ?
           WHERE id = ? AND status = 'Pending'`
        )
        .bind(verifiedHash, adminCheck.user.uid, adminNote || 'Approved & settled by Admin', nowIso, nowIso, nowIso, withdrawalId)
        .run();

      if (Number(upd?.meta?.changes ?? 0) !== 1) {
        return jsonRes({ success: false, error: 'Withdrawal state changed concurrently.' }, 409);
      }

      await db.batch([
        db
          .prepare(
            `UPDATE users
             SET total_withdrawn = ROUND(COALESCE(total_withdrawn, 0) + ?, 8),
                 total_fees_paid = ROUND(COALESCE(total_fees_paid, 0) + ?, 8),
                 updated_at = ?
             WHERE id = ?`
          )
          .bind(net, fee, nowIso, withdrawal.user_id),
        db
          .prepare(
            `UPDATE wallet_transactions
             SET status = 'Paid',
                 tx_hash = COALESCE(?, tx_hash),
                 admin_id = ?,
                 completed_at = ?
             WHERE reference = ? OR id = ?`
          )
          .bind(verifiedHash, adminCheck.user.uid, nowIso, withdrawal.reference, withdrawalId),
      ]);

      if (fee > 0) {
        await recordDeveloperCommission(db, {
          sourceType: 'bnb_withdrawal',
          sourceId: withdrawalId,
          sourceReference: withdrawal.reference || withdrawalId,
          payerUserId: withdrawal.user_id,
          payerEmail: withdrawal.user_email || '',
          grossBnb: gross,
          commissionPercent: Number(withdrawal.fee_percent || PLATFORM_FEE_PERCENT),
          commissionBnb: fee,
          netBnb: net,
          txHash: verifiedHash,
          description: `30% Developer Commission on approved BNB withdrawal (${withdrawal.reference || withdrawalId})`,
        });
      }

      await db
        .prepare(`UPDATE payment_receipts SET status = 'Paid', tx_hash = COALESCE(?, tx_hash) WHERE reference = ?`)
        .bind(verifiedHash, withdrawal.reference || withdrawalId)
        .run()
        .catch(() => {});

      await writeAuditLog(db, {
        actorUserId: adminCheck.user.uid,
        actorEmail: adminCheck.user.email,
        action: 'admin_withdrawal_approved',
        entityType: 'withdrawal',
        entityId: withdrawalId,
        ipAddress: getClientIp(request),
        txHash: verifiedHash,
        details: `Admin approved withdrawal ${withdrawalId} for ${withdrawal.user_email || withdrawal.user_id} (${net} BNB net, ${fee} BNB 30% commission)`,
      });

      await createNotification(
        db,
        withdrawal.user_id,
        'BNB Withdrawal Approved & Paid',
        `Your withdrawal of ${net} BNB net payout has been approved by Admin.${verifiedHash ? ` Tx: ${verifiedHash.slice(0, 12)}...` : ''}`,
        'withdrawal'
      );

      return jsonRes({ success: true, status: 'Paid', withdrawalId, txHash: verifiedHash });
    }

    // Reject & atomically restore reserved funds
    const shouldRefund = Number(withdrawal.funds_reserved ?? 1) === 1;
    const rejectRes = await db
      .prepare(
        `UPDATE withdrawals
         SET status = 'Rejected',
             admin_id = ?,
             admin_note = ?,
             restored_at = ?,
             reviewed_at = ?,
             updated_at = ?
         WHERE id = ? AND status = 'Pending' AND restored_at IS NULL`
      )
      .bind(adminCheck.user.uid, adminNote || 'Rejected by Admin', nowIso, nowIso, nowIso, withdrawalId)
      .run();

    if (Number(rejectRes?.meta?.changes ?? 0) !== 1) {
      return jsonRes({ success: false, error: 'Withdrawal was already processed.' }, 409);
    }

    if (shouldRefund && gross > 0) {
      await db
        .prepare(
          `UPDATE users
           SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
               balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
               updated_at = ?
           WHERE id = ?`
        )
        .bind(gross, gross, nowIso, withdrawal.user_id)
        .run();
      await syncUserWallet(db, withdrawal.user_id);
    }

    await db
      .prepare(
        `UPDATE wallet_transactions
         SET status = 'Rejected',
             admin_id = ?,
             completed_at = ?
         WHERE reference = ? OR id = ?`
      )
      .bind(adminCheck.user.uid, nowIso, withdrawal.reference, withdrawalId)
      .run();

    await recordSecurityLog(db, {
      userId: adminCheck.user.uid,
      userEmail: adminCheck.user.email,
      eventType: 'admin_withdrawal_rejected',
      severity: 'info',
      ipAddress: getClientIp(request),
      details: `Admin rejected withdrawal ${withdrawalId}; refunded ${shouldRefund ? gross : 0} BNB to ${withdrawal.user_email || withdrawal.user_id}`,
    });

    await createNotification(
      db,
      withdrawal.user_id,
      'BNB Withdrawal Rejected',
      `Your withdrawal request (${gross} BNB) was declined${adminNote ? `: ${adminNote}` : ''}. Reserved BNB was restored to your wallet.`,
      'withdrawal'
    );

    return jsonRes({ success: true, status: 'Rejected', refundedBnb: shouldRefund ? gross : 0, withdrawalId });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Withdrawal review failed.' }, 500);
  }
}

export async function handleAdminTokens(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const adminCheck = await guardAdmin(request, env);
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes({ success: false, error: adminCheck.error || 'Admin access required.' }, adminCheck.status);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const action = String(body.action || 'add').trim();
    const config = await getPlatformConfig(db, resolved);
    const nowIso = new Date().toISOString();

    if (action === 'add') {
      const contractAddress = String(body.contractAddress || body.contract_address || '').trim();
      if (!isValidEvmAddress(contractAddress)) {
        return jsonRes({ success: false, error: 'Valid BEP-20 contract address (0x...) is required.' }, 400);
      }

      const verifyOnChain = body.verifyOnChain !== false;
      const intro = await introspectBep20Contract(config.rpcUrl, contractAddress);
      if (verifyOnChain && !intro.exists) {
        return jsonRes({
          success: false,
          error: intro.error || 'No BEP-20 smart contract found on BNB Smart Chain Mainnet at that address.',
        }, 400);
      }

      const name = String(body.name || intro.name || '').trim();
      const symbol = String(body.symbol || intro.symbol || '').trim().toUpperCase();
      const decimals = Number(body.decimals ?? intro.decimals ?? 18);
      const priceUsd = Number(body.priceUsd ?? body.price_usd ?? 0);
      const description = String(body.description || '').trim();
      const category = String(body.category || 'BEP-20').trim();
      const logoUrl = body.logoUrl ? String(body.logoUrl).trim() : '';

      if (!name || !symbol) {
        return jsonRes({ success: false, error: 'Token name and symbol are required.' }, 400);
      }

      const id = 'tok_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      await db
        .prepare(
          `INSERT INTO tokens (id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, is_verified, tradable, sellable, source, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 1, 1, 'admin_listed', ?, ?)
           ON CONFLICT(contract_address) DO UPDATE SET
             name = excluded.name,
             symbol = excluded.symbol,
             decimals = excluded.decimals,
             logo_url = COALESCE(NULLIF(excluded.logo_url, ''), tokens.logo_url),
             description = COALESCE(NULLIF(excluded.description, ''), tokens.description),
             category = excluded.category,
             price_usd = CASE WHEN excluded.price_usd > 0 THEN excluded.price_usd ELSE tokens.price_usd END,
             is_verified = excluded.is_verified,
             updated_at = excluded.updated_at`
        )
        .bind(
          id,
          contractAddress.toLowerCase(),
          name,
          symbol,
          decimals,
          logoUrl || null,
          description,
          category,
          priceUsd,
          intro.isContract ? 1 : 0,
          nowIso,
          nowIso
        )
        .run();

      await db
        .prepare(
          `INSERT INTO crypto_tokens (id, contract_address, symbol, name, decimals, category, price_usd, price_bnb, is_verified, tradable, sellable, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 1, 1, ?, ?)
           ON CONFLICT(contract_address) DO UPDATE SET
             name = excluded.name,
             symbol = excluded.symbol,
             decimals = excluded.decimals,
             category = excluded.category,
             price_usd = CASE WHEN excluded.price_usd > 0 THEN excluded.price_usd ELSE crypto_tokens.price_usd END,
             is_verified = excluded.is_verified,
             updated_at = excluded.updated_at`
        )
        .bind(id, contractAddress.toLowerCase(), symbol, name, decimals, category, priceUsd, intro.isContract ? 1 : 0, nowIso, nowIso)
        .run()
        .catch(() => {});

      await db
        .prepare(
          `INSERT INTO marketplace_tokens (id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, is_verified, tradable, sellable, source, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 1, 1, 'admin_listed', ?, ?)
           ON CONFLICT(contract_address) DO UPDATE SET
             name = excluded.name,
             symbol = excluded.symbol,
             decimals = excluded.decimals,
             logo_url = COALESCE(NULLIF(excluded.logo_url, ''), marketplace_tokens.logo_url),
             description = COALESCE(NULLIF(excluded.description, ''), marketplace_tokens.description),
             category = excluded.category,
             price_usd = CASE WHEN excluded.price_usd > 0 THEN excluded.price_usd ELSE marketplace_tokens.price_usd END,
             is_verified = excluded.is_verified,
             updated_at = excluded.updated_at`
        )
        .bind(id, contractAddress.toLowerCase(), name, symbol, decimals, logoUrl || null, description, category, priceUsd, intro.isContract ? 1 : 0, nowIso, nowIso)
        .run()
        .catch(() => {});

      await db
        .prepare(
          `INSERT OR IGNORE INTO trading_pairs (id, pair_symbol, base_symbol, quote_symbol, base_token_id, quote_token_id, base_contract, quote_contract, dex_name, last_price_usd, is_active, created_at, updated_at)
           VALUES (?, ?, ?, 'BNB', ?, 'tok_bnb_native', ?, '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', 'PancakeSwap V2', ?, 1, ?, ?)`
        )
        .bind(`pair_${symbol.toLowerCase()}_bnb`, `${symbol.toUpperCase()}/BNB`, symbol.toUpperCase(), id, contractAddress.toLowerCase(), priceUsd, nowIso, nowIso)
        .run()
        .catch(() => {});

      await recordSecurityLog(db, {
        userId: adminCheck.user.uid,
        userEmail: adminCheck.user.email,
        eventType: 'admin_token_listed',
        severity: 'info',
        ipAddress: getClientIp(request),
        details: `Admin listed ${symbol} (${contractAddress.toLowerCase()}) verified=${intro.isContract}`,
      });

      return jsonRes({ success: true, verified: intro.isContract, onChain: intro });
    }

    const tokenId = String(body.tokenId || body.id || '').trim();
    if (!tokenId) return jsonRes({ success: false, error: 'tokenId is required.' }, 400);

    if (action === 'verify') {
      const tok: any = await db.prepare('SELECT * FROM tokens WHERE id = ?').bind(tokenId).first();
      if (!tok) return jsonRes({ success: false, error: 'Token not found.' }, 404);
      const nextVerified = body.isVerified === false ? 0 : 1;
      if (nextVerified === 1) {
        const intro = await introspectBep20Contract(config.rpcUrl, tok.contract_address);
        if (!intro.exists) {
          return jsonRes({ success: false, error: intro.error || 'Contract verification failed on BSC Mainnet RPC.' }, 400);
        }
      }
      await db
        .prepare('UPDATE tokens SET is_verified = ?, tradable = ?, updated_at = ? WHERE id = ?')
        .bind(nextVerified, nextVerified === 1 ? 1 : tok.tradable, nowIso, tokenId)
        .run();
      await db
        .prepare('UPDATE crypto_tokens SET is_verified = ?, tradable = ?, updated_at = ? WHERE id = ? OR contract_address = ?')
        .bind(nextVerified, nextVerified === 1 ? 1 : tok.tradable, nowIso, tokenId, tok.contract_address)
        .run()
        .catch(() => {});
      await db
        .prepare('UPDATE marketplace_tokens SET is_verified = ?, tradable = ?, updated_at = ? WHERE id = ? OR contract_address = ?')
        .bind(nextVerified, nextVerified === 1 ? 1 : tok.tradable, nowIso, tokenId, tok.contract_address)
        .run()
        .catch(() => {});
      return jsonRes({ success: true, is_verified: nextVerified === 1 });
    }

    if (action === 'toggle_tradable') {
      const tradable = body.tradable ? 1 : 0;
      await db.prepare('UPDATE tokens SET tradable = ?, updated_at = ? WHERE id = ?').bind(tradable, nowIso, tokenId).run();
      await db.prepare('UPDATE crypto_tokens SET tradable = ?, updated_at = ? WHERE id = ?').bind(tradable, nowIso, tokenId).run().catch(() => {});
      await db.prepare('UPDATE marketplace_tokens SET tradable = ?, updated_at = ? WHERE id = ?').bind(tradable, nowIso, tokenId).run().catch(() => {});
      await db.prepare('UPDATE trading_pairs SET is_active = ?, updated_at = ? WHERE base_token_id = ?').bind(tradable, nowIso, tokenId).run().catch(() => {});
      return jsonRes({ success: true, tradable: tradable === 1 });
    }

    if (action === 'delete') {
      await db.prepare('DELETE FROM tokens WHERE id = ?').bind(tokenId).run();
      await db.prepare('DELETE FROM crypto_tokens WHERE id = ?').bind(tokenId).run().catch(() => {});
      await db.prepare('DELETE FROM marketplace_tokens WHERE id = ?').bind(tokenId).run().catch(() => {});
      await db.prepare('DELETE FROM trading_pairs WHERE base_token_id = ?').bind(tokenId).run().catch(() => {});
      return jsonRes({ success: true, deleted: true });
    }

    return jsonRes({ success: false, error: 'Unsupported token admin action.' }, 400);
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Admin token update failed.' }, 500);
  }
}

export async function handleAdminCoinsReview(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const adminCheck = await guardAdmin(request, env);
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes({ success: false, error: adminCheck.error || 'Admin access required.' }, adminCheck.status);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const coinId = String(body.coinId || '').trim();
    const status = body.status === 'approved' ? 'approved' : body.status === 'rejected' ? 'rejected' : '';
    const adminNote = String(body.adminNote || body.note || '').trim();

    if (!coinId || !status) {
      return jsonRes({ success: false, error: 'coinId and status (approved | rejected) are required.' }, 400);
    }

    const coin: any = await db.prepare('SELECT * FROM coin_creations WHERE id = ?').bind(coinId).first();
    if (!coin) return jsonRes({ success: false, error: 'Coin creation entry not found.' }, 404);

    const nowIso = new Date().toISOString();
    await db
      .prepare('UPDATE coin_creations SET approval_status = ?, admin_note = ?, approved_at = ? WHERE id = ?')
      .bind(status, adminNote, status === 'approved' ? nowIso : null, coinId)
      .run();

    if (coin.contract_address) {
      const addr = String(coin.contract_address).toLowerCase();
      await db
        .prepare('UPDATE tokens SET is_verified = ?, tradable = ?, updated_at = ? WHERE contract_address = ?')
        .bind(status === 'approved' ? 1 : 0, status === 'approved' ? 1 : 0, nowIso, addr)
        .run();
      await db
        .prepare('UPDATE crypto_tokens SET is_verified = ?, tradable = ?, updated_at = ? WHERE contract_address = ?')
        .bind(status === 'approved' ? 1 : 0, status === 'approved' ? 1 : 0, nowIso, addr)
        .run()
        .catch(() => {});
      await db
        .prepare('UPDATE marketplace_tokens SET is_verified = ?, tradable = ?, updated_at = ? WHERE contract_address = ?')
        .bind(status === 'approved' ? 1 : 0, status === 'approved' ? 1 : 0, nowIso, addr)
        .run()
        .catch(() => {});
      await db
        .prepare('UPDATE trading_pairs SET is_active = ?, updated_at = ? WHERE base_contract = ?')
        .bind(status === 'approved' ? 1 : 0, nowIso, addr)
        .run()
        .catch(() => {});
    }

    await createNotification(
      db,
      coin.user_id,
      `Coin ${coin.symbol} ${status === 'approved' ? 'Approved' : 'Declined'}`,
      status === 'approved'
        ? `${coin.name} (${coin.symbol}) is now verified and tradable on the SIMPLE 2X Marketplace.`
        : `${coin.name} (${coin.symbol}) listing was declined${adminNote ? `: ${adminNote}` : ''}.`,
      'coin'
    );

    return jsonRes({ success: true, coinId, approval_status: status });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to review created coin.' }, 500);
  }
}

export async function handleAdminConfig(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const adminCheck = await guardAdmin(request, env);
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes({ success: false, error: adminCheck.error || 'Admin access required.' }, adminCheck.status);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const nowIso = new Date().toISOString();

    const updates: Array<[string, string]> = [];

    if (body.bnbRpcUrl !== undefined) {
      const rpc = String(body.bnbRpcUrl).trim();
      if (!isValidSafeRpcUrl(rpc)) {
        return jsonRes({ success: false, error: 'BNB RPC URL must be a valid public HTTPS endpoint.' }, 400);
      }
      updates.push(['bnb_rpc_url', rpc]);
      await db
        .prepare('UPDATE supported_networks SET rpc_url = ?, updated_at = ? WHERE chain_id = 56')
        .bind(rpc, nowIso)
        .run()
        .catch(() => {});
    }

    if (body.bnbReceivingWallet !== undefined) {
      const w = String(body.bnbReceivingWallet).trim();
      if (w !== '' && !isValidEvmAddress(w)) {
        return jsonRes({ success: false, error: 'Receiving wallet must be a valid 0x EVM address.' }, 400);
      }
      updates.push(['bnb_receiving_wallet', w]);
    }

    if (body.platformFeePercent !== undefined) {
      const pct = Number(body.platformFeePercent);
      if (!Number.isFinite(pct) || pct < 0 || pct > 50) {
        return jsonRes({ success: false, error: 'Platform fee percent must be between 0% and 50%.' }, 400);
      }
      updates.push(['platform_fee_percent', String(pct)]);
    }

    if (body.coinCreationFeeBnb !== undefined) {
      const fee = Number(body.coinCreationFeeBnb);
      if (!Number.isFinite(fee) || fee < 0 || fee > 10) {
        return jsonRes({ success: false, error: 'Coin creation fee must be between 0 and 10 BNB.' }, 400);
      }
      updates.push(['coin_creation_fee_bnb', String(fee)]);
    }

    if (body.requiredConfirmations !== undefined) {
      const conf = Math.floor(Number(body.requiredConfirmations));
      if (!Number.isInteger(conf) || conf < 1 || conf > 30) {
        return jsonRes({ success: false, error: 'Required confirmations must be 1–30 blocks.' }, 400);
      }
      updates.push(['required_confirmations', String(conf)]);
      await db
        .prepare('UPDATE supported_networks SET required_confirmations = ?, updated_at = ? WHERE chain_id = 56')
        .bind(conf, nowIso)
        .run()
        .catch(() => {});
    }

    if (body.telegramCommunityUrl !== undefined) {
      const check = validateCommunityUrl(String(body.telegramCommunityUrl), 'telegram');
      if (!check.valid || !check.url) {
        return jsonRes({ success: false, error: check.error || 'Invalid Telegram community URL.' }, 400);
      }
      updates.push(['telegram_community_url', check.url]);
    }

    if (body.whatsappCommunityUrl !== undefined) {
      const check = validateCommunityUrl(String(body.whatsappCommunityUrl), 'whatsapp');
      if (!check.valid || !check.url) {
        return jsonRes({ success: false, error: check.error || 'Invalid WhatsApp community URL.' }, 400);
      }
      updates.push(['whatsapp_community_url', check.url]);
    }

    for (const [k, v] of updates) {
      await db
        .prepare(
          `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
        )
        .bind(k, v, nowIso)
        .run();
    }

    await recordSecurityLog(db, {
      userId: adminCheck.user.uid,
      userEmail: adminCheck.user.email,
      eventType: 'admin_config_updated',
      severity: 'info',
      ipAddress: getClientIp(request),
      details: `Updated platform settings: ${updates.map(([k, v]) => `${k}=${v}`).join(', ')}`,
    });

    clearPlatformConfigCache();
    const config = await getPlatformConfig(db, resolved);
    return jsonRes({ success: true, config });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to save platform settings.' }, 500);
  }
}

export async function handleAdminUserStatus(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const adminCheck = await guardAdmin(request, env);
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes({ success: false, error: adminCheck.error || 'Admin access required.' }, adminCheck.status);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const userId = String(body.userId || '').trim();
    const accountStatus = body.status === 'suspended' ? 'suspended' : 'active';
    if (!userId) return jsonRes({ success: false, error: 'userId is required.' }, 400);

    const target: any = await db.prepare('SELECT id, email FROM users WHERE id = ?').bind(userId).first();
    if (!target) return jsonRes({ success: false, error: 'User not found.' }, 404);
    if (isAdminEmail(target.email, resolved) && accountStatus === 'suspended') {
      return jsonRes({ success: false, error: 'Cannot suspend primary administrator account.' }, 400);
    }

    await db
      .prepare('UPDATE users SET status = ?, account_status = ?, updated_at = ? WHERE id = ?')
      .bind(accountStatus, accountStatus, new Date().toISOString(), userId)
      .run();

    await recordSecurityLog(db, {
      userId: adminCheck.user.uid,
      userEmail: adminCheck.user.email,
      eventType: 'admin_user_status_changed',
      severity: accountStatus === 'suspended' ? 'warning' : 'info',
      ipAddress: getClientIp(request),
      details: `Set ${target.email || userId} status=${accountStatus}`,
    });

    return jsonRes({ success: true, userId, account_status: accountStatus });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to update user status.' }, 500);
  }
}

export async function handleAdminTaskAction(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const adminCheck = await guardAdmin(request, env);
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes({ success: false, error: adminCheck.error || 'Admin access required.' }, adminCheck.status);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const taskId = String(body.taskId || body.id || '').trim();
    const action = String(body.action || '').trim().toLowerCase();
    const adminNote = String(body.adminNote || body.note || '').trim();

    if (!taskId || !['approve', 'reject', 'suspend', 'activate'].includes(action)) {
      return jsonRes({ success: false, error: 'taskId and action (approve | reject | suspend | activate) are required.' }, 400);
    }

    const task: any = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
    if (!task) return jsonRes({ success: false, error: 'Task not found.' }, 404);

    const nextStatus = action === 'approve' || action === 'activate' ? 'active' : action === 'reject' ? 'rejected' : 'suspended';
    const nowIso = new Date().toISOString();

    let refundedBnb = 0;
    if (nextStatus === 'rejected' || nextStatus === 'suspended') {
      const escrow: any = await db.prepare('SELECT * FROM task_escrow WHERE task_id = ?').bind(taskId).first().catch(() => null);
      const budget: any = await db.prepare('SELECT * FROM task_budgets WHERE task_id = ?').bind(taskId).first().catch(() => null);
      const remainingBnb = roundBnb(Number(escrow?.remaining_escrow_bnb ?? budget?.remaining_budget_bnb ?? 0));
      const refundRequested = body.refundRemaining !== false;

      if (remainingBnb > 0 && escrow?.status !== 'refunded' && budget?.status !== 'refunded' && refundRequested) {
        refundedBnb = remainingBnb;
        const ref = `TSKREF-${Date.now()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
        await db.batch([
          db
            .prepare(
              `UPDATE task_escrow
               SET remaining_escrow_bnb = 0,
                   remaining_escrow_ngn = 0,
                   refunded_escrow_bnb = ROUND(COALESCE(refunded_escrow_bnb, 0) + ?, 8),
                   status = 'refunded',
                   updated_at = ?
               WHERE task_id = ?`
            )
            .bind(refundedBnb, nowIso, taskId),
          db
            .prepare(
              `UPDATE task_budgets
               SET remaining_budget_bnb = 0,
                   remaining_budget_ngn = 0,
                   refunded_budget_bnb = ROUND(COALESCE(refunded_budget_bnb, 0) + ?, 8),
                   status = 'refunded',
                   updated_at = ?
               WHERE task_id = ?`
            )
            .bind(refundedBnb, nowIso, taskId),
          db
            .prepare(
              `UPDATE users
               SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
                   balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
                   locked_budget_balance = ROUND(MAX(0, COALESCE(locked_budget_balance, 0) - ?), 8),
                   updated_at = ?
               WHERE id = ?`
            )
            .bind(refundedBnb, refundedBnb, refundedBnb, nowIso, task.creator_id),
          db
            .prepare(
              `INSERT INTO wallet_transactions (id, user_id, reference, amount, gross_amount, fee_amount, platform_fee, net_amount, type, transaction_type, description, status, created_at, completed_at)
               VALUES (?, ?, ?, ?, ?, 0, 0, ?, 'task_refund', 'task_refund', ?, 'Completed', ?, ?)`
            )
            .bind(
              'wtx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
              task.creator_id,
              ref,
              refundedBnb,
              refundedBnb,
              refundedBnb,
              `Unused 70% task escrow refunded (${refundedBnb} BNB) for "${task.title}" (${nextStatus})`,
              nowIso,
              nowIso
            ),
        ]);
        await syncUserWallet(db, task.creator_id);
      }
    }

    await db
      .prepare('UPDATE tasks SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?')
      .bind(nextStatus, adminNote || task.admin_note || null, nowIso, taskId)
      .run();

    await writeAuditLog(db, {
      actorUserId: adminCheck.user.uid,
      actorEmail: adminCheck.user.email,
      action: `admin_task_${nextStatus}`,
      entityType: 'task',
      entityId: taskId,
      ipAddress: getClientIp(request),
      details: `Admin set task "${task.title}" (${taskId}) to ${nextStatus}; refunded=${refundedBnb} BNB${adminNote ? ` — Note: ${adminNote}` : ''}`,
    });

    await createNotification(
      db,
      task.creator_id,
      `Task ${nextStatus.charAt(0).toUpperCase() + nextStatus.slice(1)}`,
      `Your task "${task.title}" was marked ${nextStatus} by Admin.${refundedBnb > 0 ? ` Unused escrow (${refundedBnb} BNB) returned to your wallet.` : ''}`,
      'task'
    );

    return jsonRes({ success: true, taskId, status: nextStatus, refundedBnb });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Admin task moderation failed.' }, 500);
  }
}

export async function handleAdminSubmissionReview(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const adminCheck = await guardAdmin(request, env);
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes({ success: false, error: adminCheck.error || 'Admin access required.' }, adminCheck.status);
    }

    const body: any = await request.json().catch(() => ({}));
    const submissionId = String(body.submissionId || body.id || '').trim();
    const decision = body.decision === 'reject' || body.status === 'rejected' ? 'reject' : 'approve';
    const reviewNote = String(body.reviewNote || body.note || '').trim();

    if (!submissionId) {
      return jsonRes({ success: false, error: 'submissionId is required.' }, 400);
    }

    const result = await processSubmissionDecision(db, {
      submissionId,
      decision,
      reviewerId: adminCheck.user.uid,
      reviewerEmail: adminCheck.user.email,
      isAdmin: true,
      reviewNote,
      ipAddress: getClientIp(request),
    });

    return jsonRes(result, result.status);
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Admin submission review failed.' }, 500);
  }
}

export async function handleAdminAdultModeration(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const adminCheck = await guardAdmin(request, env);
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes({ success: false, error: adminCheck.error || 'Admin access required.' }, adminCheck.status);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const targetType = String(body.targetType || '').trim();
    const targetId = String(body.targetId || '').trim();
    const action = String(body.action || body.decision || '').trim().toLowerCase();
    const reason = String(body.reason || body.note || '').trim();
    const reportId = body.reportId ? String(body.reportId).trim() : null;

    if (!targetType || !targetId || !action) {
      return jsonRes({ success: false, error: 'targetType, targetId, and action are required.' }, 400);
    }

    const nowIso = new Date().toISOString();
    const modId = `mod_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const ip = getClientIp(request);

    if (targetType === 'seller') {
      const seller: any = await db.prepare('SELECT * FROM video_sellers WHERE id = ?').bind(targetId).first();
      if (!seller) return jsonRes({ success: false, error: 'Video seller not found.' }, 404);
      const nextStatus =
        action === 'approve'
          ? 'approved'
          : action === 'suspend'
          ? 'suspended'
          : action === 'reject'
          ? 'rejected'
          : '';
      if (!nextStatus) return jsonRes({ success: false, error: 'Invalid seller moderation action.' }, 400);

      await db
        .prepare(
          `UPDATE video_sellers
           SET verification_status = ?, reviewer_id = ?, review_note = ?,
               verified_at = CASE WHEN ? = 'approved' THEN ? ELSE verified_at END,
               updated_at = ?
           WHERE id = ?`
        )
        .bind(nextStatus, adminCheck.user.uid, reason || null, nextStatus, nowIso, nowIso, targetId)
        .run();

      if (nextStatus === 'suspended' || nextStatus === 'rejected') {
        await db
          .prepare(`UPDATE video_listings SET moderation_status = 'removed', moderation_note = ?, updated_at = ? WHERE seller_id = ? AND moderation_status != 'removed'`)
          .bind(reason || `Seller ${nextStatus} by compliance moderation.`, nowIso, targetId)
          .run();
      }

      await db
        .prepare(
          `INSERT INTO moderation_records (id, entity_type, entity_id, action, reason, moderator_user_id, moderator_email, previous_status, next_status, created_at)
           VALUES (?, 'video_seller', ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(modId, targetId, `seller_${nextStatus}`, reason || null, adminCheck.user.uid, adminCheck.user.email, seller.verification_status, nextStatus, nowIso)
        .run();

      await createNotification(
        db,
        seller.user_id,
        `18+ Seller Verification ${nextStatus.toUpperCase()}`,
        nextStatus === 'approved'
          ? 'Your 18+ Seller KYC is approved. You may now submit performer consent records and upload protected videos.'
          : `Your 18+ Seller status is ${nextStatus}${reason ? `: ${reason}` : ''}.`,
        'moderation'
      );

      await writeAuditLog(db, {
        actorUserId: adminCheck.user.uid,
        actorEmail: adminCheck.user.email,
        action: `admin_adult_seller_${nextStatus}`,
        entityType: 'video_seller',
        entityId: targetId,
        ipAddress: ip,
        details: `Set seller ${seller.stage_name} (${targetId}) to ${nextStatus}`,
      });

      return jsonRes({ success: true, targetType, targetId, status: nextStatus });
    }

    if (targetType === 'performer') {
      const perf: any = await db.prepare('SELECT pv.*, vs.user_id AS seller_user_id FROM performer_verifications pv LEFT JOIN video_sellers vs ON vs.id = pv.seller_id WHERE pv.id = ?').bind(targetId).first();
      if (!perf) return jsonRes({ success: false, error: 'Performer verification not found.' }, 404);
      const nextStatus = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : '';
      if (!nextStatus) return jsonRes({ success: false, error: 'Invalid performer action.' }, 400);

      await db
        .prepare(
          `UPDATE performer_verifications
           SET verification_status = ?, reviewed_by = ?, review_note = ?, verified_at = ?
           WHERE id = ?`
        )
        .bind(nextStatus, adminCheck.user.uid, reason || null, nextStatus === 'approved' ? nowIso : null, targetId)
        .run();

      await db
        .prepare(
          `INSERT INTO moderation_records (id, entity_type, entity_id, action, reason, moderator_user_id, moderator_email, previous_status, next_status, created_at)
           VALUES (?, 'performer_verification', ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(modId, targetId, `performer_${nextStatus}`, reason || null, adminCheck.user.uid, adminCheck.user.email, perf.verification_status, nextStatus, nowIso)
        .run();

      return jsonRes({ success: true, targetType, targetId, status: nextStatus });
    }

    if (targetType === 'consent') {
      const cons: any = await db.prepare('SELECT * FROM consent_records WHERE id = ?').bind(targetId).first();
      if (!cons) return jsonRes({ success: false, error: 'Consent record not found.' }, 404);
      const nextStatus = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : '';
      if (!nextStatus) return jsonRes({ success: false, error: 'Invalid consent action.' }, 400);

      await db
        .prepare('UPDATE consent_records SET status = ?, verified_by = ?, review_note = ? WHERE id = ?')
        .bind(nextStatus, adminCheck.user.uid, reason || null, targetId)
        .run();

      await db
        .prepare(
          `INSERT INTO moderation_records (id, entity_type, entity_id, action, reason, moderator_user_id, moderator_email, previous_status, next_status, created_at)
           VALUES (?, 'consent_record', ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(modId, targetId, `consent_${nextStatus}`, reason || null, adminCheck.user.uid, adminCheck.user.email, cons.status, nextStatus, nowIso)
        .run();

      return jsonRes({ success: true, targetType, targetId, status: nextStatus });
    }

    if (targetType === 'listing') {
      const listing: any = await db
        .prepare(
          `SELECT l.*, s.verification_status AS seller_verification_status
           FROM video_listings l
           INNER JOIN video_sellers s ON s.id = l.seller_id
           WHERE l.id = ?`
        )
        .bind(targetId)
        .first();
      if (!listing) return jsonRes({ success: false, error: 'Video listing not found.' }, 404);

      const nextStatus =
        action === 'approve'
          ? 'approved'
          : action === 'reject'
          ? 'rejected'
          : action === 'remove'
          ? 'removed'
          : '';
      if (!nextStatus) return jsonRes({ success: false, error: 'Invalid listing action.' }, 400);

      if (nextStatus === 'approved') {
        if (listing.seller_verification_status !== 'approved') {
          return jsonRes({ success: false, error: 'Approve the seller 18+ KYC before approving this video listing.' }, 400);
        }
        const [approvedPerf, approvedCons] = await Promise.all([
          db
            .prepare(`SELECT id FROM performer_verifications WHERE seller_id = ? AND verification_status = 'approved' LIMIT 1`)
            .bind(listing.seller_id)
            .first()
            .catch(() => null),
          db
            .prepare(`SELECT id FROM consent_records WHERE seller_id = ? AND status = 'approved' AND rights_attested = 1 LIMIT 1`)
            .bind(listing.seller_id)
            .first()
            .catch(() => null),
        ]);
        if (!approvedPerf || !approvedCons) {
          return jsonRes(
            {
              success: false,
              error: 'Cannot publish listing until both Performer 18+ Verification and Performer Consent/Ownership records are approved.',
            },
            400
          );
        }

        await db
          .prepare(
            `UPDATE video_listings
             SET moderation_status = 'approved', moderation_note = ?,
                 consent_verified = 1, ownership_verified = 1,
                 published_at = COALESCE(published_at, ?), updated_at = ?
             WHERE id = ?`
          )
          .bind(reason || 'Compliance verified & published', nowIso, nowIso, targetId)
          .run();
      } else {
        await db
          .prepare('UPDATE video_listings SET moderation_status = ?, moderation_note = ?, updated_at = ? WHERE id = ?')
          .bind(nextStatus, reason || `Listing ${nextStatus} by compliance moderation.`, nowIso, targetId)
          .run();

        if (nextStatus === 'removed' && reportId) {
          await db
            .prepare(`UPDATE content_reports SET status = 'action_taken', resolution_note = ?, reviewed_by = ?, resolved_at = ? WHERE id = ?`)
            .bind(reason || 'Listing removed by moderation.', adminCheck.user.uid, nowIso, reportId)
            .run()
            .catch(() => {});
        }
      }

      await db
        .prepare(
          `INSERT INTO moderation_records (id, entity_type, entity_id, action, reason, moderator_user_id, moderator_email, previous_status, next_status, created_at)
           VALUES (?, 'video_listing', ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(modId, targetId, `listing_${nextStatus}`, reason || null, adminCheck.user.uid, adminCheck.user.email, listing.moderation_status, nextStatus, nowIso)
        .run();

      await createNotification(
        db,
        listing.user_id,
        `I LOVE SEXXX Listing ${nextStatus.toUpperCase()}`,
        nextStatus === 'approved'
          ? `Your video "${listing.title}" is now live in I LOVE SEXXX.`
          : `Your video "${listing.title}" was marked ${nextStatus}${reason ? `: ${reason}` : ''}.`,
        'moderation'
      );

      await writeAuditLog(db, {
        actorUserId: adminCheck.user.uid,
        actorEmail: adminCheck.user.email,
        action: `admin_adult_listing_${nextStatus}`,
        entityType: 'video_listing',
        entityId: targetId,
        ipAddress: ip,
        details: `Listing "${listing.title}" (${targetId}) -> ${nextStatus}`,
      });

      return jsonRes({ success: true, targetType, targetId, status: nextStatus });
    }

    if (targetType === 'report') {
      const rep: any = await db.prepare('SELECT * FROM content_reports WHERE id = ?').bind(targetId).first();
      if (!rep) return jsonRes({ success: false, error: 'Content report not found.' }, 404);
      const nextStatus = ['under_review', 'action_taken', 'dismissed'].includes(action) ? action : 'action_taken';

      await db
        .prepare('UPDATE content_reports SET status = ?, resolution_note = ?, reviewed_by = ?, resolved_at = ? WHERE id = ?')
        .bind(nextStatus, reason || null, adminCheck.user.uid, nowIso, targetId)
        .run();

      if (nextStatus === 'action_taken' && body.removeListing === true) {
        await db
          .prepare(`UPDATE video_listings SET moderation_status = 'removed', moderation_note = ?, updated_at = ? WHERE id = ?`)
          .bind(reason || 'Removed following compliance report.', nowIso, rep.listing_id)
          .run();
      }

      await db
        .prepare(
          `INSERT INTO moderation_records (id, entity_type, entity_id, action, reason, moderator_user_id, moderator_email, previous_status, next_status, created_at)
           VALUES (?, 'content_report', ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(modId, targetId, `report_${nextStatus}`, reason || null, adminCheck.user.uid, adminCheck.user.email, rep.status, nextStatus, nowIso)
        .run();

      return jsonRes({ success: true, targetType, targetId, status: nextStatus });
    }

    if (targetType === 'access') {
      const nextStatus = action === 'restore' ? 'active' : 'revoked';
      await db
        .prepare('UPDATE video_access SET revocation_status = ? WHERE id = ? OR purchase_id = ?')
        .bind(nextStatus, targetId, targetId)
        .run();

      await db
        .prepare(
          `INSERT INTO moderation_records (id, entity_type, entity_id, action, reason, moderator_user_id, moderator_email, previous_status, next_status, created_at)
           VALUES (?, 'video_access', ?, ?, ?, ?, ?, NULL, ?, ?)`
        )
        .bind(modId, targetId, `access_${nextStatus}`, reason || null, adminCheck.user.uid, adminCheck.user.email, nextStatus, nowIso)
        .run();

      return jsonRes({ success: true, targetType, targetId, status: nextStatus });
    }

    return jsonRes({ success: false, error: 'Unsupported moderation targetType.' }, 400);
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Admin adult moderation failed.' }, 500);
  }
}
