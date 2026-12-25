import { ensureDatabaseSchema, getPlatformConfig, recordSecurityLog } from '../lib/database';
import { calculateFeeBreakdown, PLATFORM_FEE_PERCENT } from './fees';
import { fetchLiveMarketPrices, isValidEvmAddress, roundBnb } from '../lib/bnb';

export interface RecordCommissionParams {
  sourceType:
    | 'earner_activation'
    | 'employer_activation'
    | 'account_activation'
    | 'task_funding'
    | 'task_payment'
    | 'task_service_fee'
    | 'coin_creation'
    | 'token_service'
    | 'marketplace_order'
    | 'marketplace_swap'
    | 'bnb_withdrawal'
    | 'platform_service'
    | 'video_purchase'
    | 'video_seller_transaction';
  sourceId: string;
  sourceReference: string;
  orderId?: string | null;
  payerUserId?: string | null;
  payerEmail?: string | null;
  developerWallet?: string | null;
  feeBasis?: string | null;
  grossBnb: number;
  commissionPercent?: number;
  commissionBnb?: number;
  netBnb?: number;
  grossNgn?: number;
  commissionNgn?: number;
  netNgn?: number;
  grossUsd?: number;
  commissionUsd?: number;
  currency?: string;
  txHash?: string | null;
  description: string;
  env?: any;
}

export function calculateMarketplaceCommission(params: {
  grossBnb: number;
  executionMode: 'pancakeswap_v2' | 'platform_balance' | 'treasury_settlement';
  paidToTreasury?: boolean;
  platformFeePercent?: number;
  developerWallet?: string | null;
  bnbUsd?: number;
}) {
  const pct = Number.isFinite(Number(params.platformFeePercent))
    ? Number(params.platformFeePercent)
    : PLATFORM_FEE_PERCENT;
  const grossBnb = roundBnb(Math.max(0, Number(params.grossBnb || 0)));
  const chargesCommission =
    params.executionMode === 'platform_balance' ||
    params.executionMode === 'treasury_settlement' ||
    Boolean(params.paidToTreasury);

  const breakdown = calculateFeeBreakdown(grossBnb, chargesCommission ? pct : 0);
  const feeBasis = chargesCommission
    ? `${pct}% developer commission on ${
        params.executionMode === 'platform_balance' ? 'platform balance settlement' : 'treasury trade settlement'
      }`
    : 'Direct PancakeSwap V2 swap (0% hidden platform deduction — user pays network gas & DEX pool fee only)';

  const bnbUsd = Number(params.bnbUsd || 0);
  const grossUsd = bnbUsd > 0 ? Math.round(grossBnb * bnbUsd * 100) / 100 : 0;
  const commissionUsd = bnbUsd > 0 ? Math.round(breakdown.platformFee * bnbUsd * 100) / 100 : 0;

  return {
    chargesCommission,
    commissionPercent: chargesCommission ? pct : 0,
    configuredCommissionPercent: pct,
    grossBnb: breakdown.grossAmount,
    commissionBnb: breakdown.platformFee,
    netBnb: breakdown.netAmount,
    grossUsd,
    commissionUsd,
    feeBasis,
    developerWallet: isValidEvmAddress(params.developerWallet) ? params.developerWallet : 'treasury_not_configured',
  };
}

/**
 * Records a 30% platform commission into both `developer_commissions` and `commission_transactions`.
 * Uses source_reference / reference UNIQUE constraint so commission can NEVER be deducted or recorded twice
 * for the same financial event. Never charges on failed, pending, or cancelled transactions.
 */
export async function recordDeveloperCommission(db: any, params: RecordCommissionParams) {
  if (!db) return { recorded: false, duplicate: false };
  await ensureDatabaseSchema(db);

  const pct = Number.isFinite(Number(params.commissionPercent))
    ? Number(params.commissionPercent)
    : PLATFORM_FEE_PERCENT;
  const breakdown = calculateFeeBreakdown(params.grossBnb, pct);
  const grossBnb = roundBnb(params.grossBnb);
  const commissionBnb =
    params.commissionBnb !== undefined ? roundBnb(params.commissionBnb) : breakdown.platformFee;
  const netBnb = params.netBnb !== undefined ? roundBnb(params.netBnb) : breakdown.netAmount;

  const grossNgn = Number(params.grossNgn || 0);
  const commissionNgn =
    params.commissionNgn !== undefined
      ? Number(params.commissionNgn)
      : Math.round(grossNgn * (pct / 100) * 100) / 100;
  const netNgn =
    params.netNgn !== undefined
      ? Number(params.netNgn)
      : Math.max(0, Math.round((grossNgn - commissionNgn) * 100) / 100);

  if (commissionBnb <= 0 && commissionNgn <= 0) {
    return { recorded: false, duplicate: false };
  }

  const existing = await db
    .prepare('SELECT id FROM developer_commissions WHERE source_reference = ?')
    .bind(params.sourceReference)
    .first()
    .catch(() => null);

  if (existing) {
    return { recorded: false, duplicate: true, id: existing.id };
  }

  let developerWallet = params.developerWallet || '';
  if (!isValidEvmAddress(developerWallet)) {
    const cfg = await getPlatformConfig(db, params.env).catch(() => null);
    developerWallet = cfg?.receivingWallet || '';
  }
  const safeDevWallet = isValidEvmAddress(developerWallet)
    ? developerWallet.toLowerCase()
    : 'treasury_not_configured';

  let grossUsd = Number(params.grossUsd || 0);
  let commissionUsd = Number(params.commissionUsd || 0);
  if (grossUsd <= 0 && grossBnb > 0) {
    try {
      const prices = await fetchLiveMarketPrices();
      if (prices?.bnbUsd > 0) {
        grossUsd = Math.round(grossBnb * prices.bnbUsd * 100) / 100;
        commissionUsd = Math.round(commissionBnb * prices.bnbUsd * 100) / 100;
      }
    } catch {}
  }

  const feeBasis =
    String(params.feeBasis || '').trim() ||
    `${pct}% developer commission (${String(params.sourceType).replace(/_/g, ' ')})`;

  const id = 'devc_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
  const ctxId = 'cmtx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
  const nowIso = new Date().toISOString();

  await db.batch([
    db
      .prepare(
        `INSERT INTO developer_commissions (
           id, developer_email, developer_wallet, source_type, source_id, source_reference,
           payer_user_id, payer_email, currency,
           gross_amount, commission_percent, commission_amount, net_amount,
           gross_ngn, commission_ngn, net_ngn, fee_basis,
           tx_hash, status, description, created_at
         ) VALUES (?, 'bunnysusanfabio@gmail.com', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'credited', ?, ?)`
      )
      .bind(
        id,
        safeDevWallet,
        params.sourceType,
        params.sourceId,
        params.sourceReference,
        params.payerUserId || null,
        params.payerEmail || null,
        params.currency || 'BNB',
        grossBnb,
        pct,
        commissionBnb,
        netBnb,
        grossNgn,
        commissionNgn,
        netNgn,
        feeBasis,
        params.txHash || null,
        params.description,
        nowIso
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO commission_transactions (
           id, commission_id, order_id, reference, tx_hash,
           user_id, user_email, developer_email, developer_wallet,
           source_type, commission_percent, fee_basis,
           gross_bnb, commission_bnb, net_bnb,
           gross_usd, commission_usd, status, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'bunnysusanfabio@gmail.com', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'credited', ?)`
      )
      .bind(
        ctxId,
        id,
        params.orderId || params.sourceId,
        params.sourceReference,
        params.txHash || null,
        params.payerUserId || null,
        params.payerEmail || null,
        safeDevWallet,
        params.sourceType,
        pct,
        feeBasis,
        grossBnb,
        commissionBnb,
        netBnb,
        grossUsd,
        commissionUsd,
        nowIso
      ),
  ]);

  return {
    recorded: true,
    duplicate: false,
    id,
    commissionTransactionId: ctxId,
    developerWallet: safeDevWallet,
    feeBasis,
    grossBnb,
    commissionBnb,
    netBnb,
    commissionPercent: pct,
  };
}

export async function createPaymentReceipt(
  db: any,
  params: {
    userId: string;
    userEmail?: string | null;
    transactionType: string;
    reference: string;
    txHash?: string | null;
    paymentMethod?: string;
    currency?: string;
    grossAmount: number;
    commissionAmount: number;
    netAmount: number;
    localCurrency?: string;
    localAmount?: number;
    ngnAmount?: number;
    status?: string;
    description: string;
  }
) {
  if (!db) return null;
  await ensureDatabaseSchema(db);
  const id = 'rcpt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
  const nowIso = new Date().toISOString();

  await db
    .prepare(
      `INSERT OR IGNORE INTO payment_receipts (
         id, user_id, user_email, transaction_type, reference, tx_hash,
         payment_method, currency, gross_amount, commission_amount, net_amount,
         local_currency, local_amount, ngn_amount, status, description, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      params.userId,
      params.userEmail || null,
      params.transactionType,
      params.reference,
      params.txHash || null,
      params.paymentMethod || 'bnb_smart_chain',
      params.currency || 'BNB',
      roundBnb(params.grossAmount),
      roundBnb(params.commissionAmount),
      roundBnb(params.netAmount),
      params.localCurrency || 'NGN',
      Number(params.localAmount || 0),
      Number(params.ngnAmount || 0),
      params.status || 'completed',
      params.description,
      nowIso
    )
    .run()
    .catch(() => {});

  return db
    .prepare('SELECT * FROM payment_receipts WHERE reference = ?')
    .bind(params.reference)
    .first()
    .catch(() => null);
}

export async function writeAuditLog(
  db: any,
  params: {
    actorUserId?: string | null;
    actorEmail?: string | null;
    action: string;
    entityType?: string | null;
    entityId?: string | null;
    ipAddress?: string | null;
    txHash?: string | null;
    details: string;
  }
) {
  if (!db) return;
  const nowIso = new Date().toISOString();
  const id = 'aud_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
  await db
    .prepare(
      `INSERT INTO audit_logs (id, actor_user_id, actor_email, action, entity_type, entity_id, ip_address, tx_hash, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      params.actorUserId || null,
      params.actorEmail || null,
      params.action,
      params.entityType || null,
      params.entityId || null,
      params.ipAddress || null,
      params.txHash || null,
      params.details,
      nowIso
    )
    .run()
    .catch(() => {});

  await recordSecurityLog(db, {
    userId: params.actorUserId,
    userEmail: params.actorEmail,
    eventType: params.action,
    severity: 'info',
    ipAddress: params.ipAddress,
    txHash: params.txHash,
    details: params.details,
  });
}

export async function getDeveloperCommissionSummary(db: any, env?: any) {
  const cfg = await getPlatformConfig(db, env).catch(() => null);
  const developerWallet = cfg?.receivingWallet || '';

  if (!db) {
    const emptyBucket = { count: 0, commissionBnb: 0, grossBnb: 0 };
    return {
      developerEmail: 'bunnysusanfabio@gmail.com',
      developerWallet,
      commissionPercent: PLATFORM_FEE_PERCENT,
      totalCommissionBnb: 0,
      totalGrossBnb: 0,
      totalNetBnb: 0,
      totalCommissionNgn: 0,
      bySourceType: {} as Record<string, { count: number; commissionBnb: number; grossBnb: number }>,
      categories: {
        earnerActivation: { ...emptyBucket },
        employerActivation: { ...emptyBucket },
        taskFunding: { ...emptyBucket },
        withdrawals: { ...emptyBucket },
        coinCreation: { ...emptyBucket },
        marketplace: { ...emptyBucket },
        adultMarketplace: { ...emptyBucket },
      },
      commissions: [] as any[],
      commissionTransactions: [] as any[],
    };
  }
  await ensureDatabaseSchema(db);
  const [rows, txRows] = await Promise.all([
    db.prepare('SELECT * FROM developer_commissions ORDER BY created_at DESC LIMIT 250').all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM commission_transactions ORDER BY created_at DESC LIMIT 250').all().catch(() => ({ results: [] })),
  ]);
  const commissions: any[] = rows?.results || [];
  const commissionTransactions: any[] = txRows?.results || [];

  let totalCommissionBnb = 0;
  let totalGrossBnb = 0;
  let totalNetBnb = 0;
  let totalCommissionNgn = 0;
  const bySourceType: Record<string, { count: number; commissionBnb: number; grossBnb: number }> = {};

  for (const c of commissions) {
    const comm = roundBnb(Number(c.commission_amount || 0));
    const gross = roundBnb(Number(c.gross_amount || 0));
    const net = roundBnb(Number(c.net_amount || 0));
    totalCommissionBnb = roundBnb(totalCommissionBnb + comm);
    totalGrossBnb = roundBnb(totalGrossBnb + gross);
    totalNetBnb = roundBnb(totalNetBnb + net);
    totalCommissionNgn = Math.round((totalCommissionNgn + Number(c.commission_ngn || 0)) * 100) / 100;

    const st = String(c.source_type || 'other');
    if (!bySourceType[st]) bySourceType[st] = { count: 0, commissionBnb: 0, grossBnb: 0 };
    bySourceType[st].count += 1;
    bySourceType[st].commissionBnb = roundBnb(bySourceType[st].commissionBnb + comm);
    bySourceType[st].grossBnb = roundBnb(bySourceType[st].grossBnb + gross);
  }

  const mktBucket = {
    count: (bySourceType.marketplace_order?.count || 0) + (bySourceType.marketplace_swap?.count || 0),
    commissionBnb: roundBnb((bySourceType.marketplace_order?.commissionBnb || 0) + (bySourceType.marketplace_swap?.commissionBnb || 0)),
    grossBnb: roundBnb((bySourceType.marketplace_order?.grossBnb || 0) + (bySourceType.marketplace_swap?.grossBnb || 0)),
  };

  return {
    developerEmail: 'bunnysusanfabio@gmail.com',
    developerWallet,
    commissionPercent: PLATFORM_FEE_PERCENT,
    totalCommissionBnb,
    totalGrossBnb,
    totalNetBnb,
    totalCommissionNgn,
    bySourceType,
    categories: {
      earnerActivation: bySourceType.earner_activation || { count: 0, commissionBnb: 0, grossBnb: 0 },
      employerActivation: bySourceType.employer_activation || { count: 0, commissionBnb: 0, grossBnb: 0 },
      taskFunding: bySourceType.task_funding || bySourceType.task_payment || { count: 0, commissionBnb: 0, grossBnb: 0 },
      withdrawals: bySourceType.bnb_withdrawal || { count: 0, commissionBnb: 0, grossBnb: 0 },
      coinCreation: bySourceType.coin_creation || { count: 0, commissionBnb: 0, grossBnb: 0 },
      marketplace: mktBucket,
      adultMarketplace: bySourceType.video_purchase || bySourceType.video_seller_transaction || { count: 0, commissionBnb: 0, grossBnb: 0 },
    },
    commissions,
    commissionTransactions,
  };
}
