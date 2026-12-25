import { roundCurrency, calculateFeeBreakdown, PLATFORM_FEE_PERCENT } from './fees';
import { roundBnb } from '../lib/bnb';

export interface UnifiedWalletTransaction {
  id: string;
  user_id: string;
  transaction_type: string;
  type: string;
  gross_amount: number;
  amount: number;
  platform_fee: number;
  fee_amount: number;
  net_amount: number;
  currency: string;
  tx_hash: string | null;
  reference: string;
  status: string;
  created_at: string;
  completed_at: string | null;
  description: string;
}

export function normalizeTransactionType(rawType?: string | null, description?: string | null): string {
  const t = String(rawType || '').trim().toLowerCase();
  const desc = String(description || '').toLowerCase();
  if (t === 'bnb_deposit' || t === 'credit' || t === 'deposit' || t === 'wallet_funding') return 'bnb_deposit';
  if (t === 'bnb_withdrawal' || t === 'withdrawal') return 'bnb_withdrawal';
  if (t === 'token_buy' || t === 'buy') return 'token_buy';
  if (t === 'token_sell' || t === 'sell') return 'token_sell';
  if (t === 'coin_creation' || desc.includes('coin')) return 'coin_creation';
  return t || 'transaction';
}

function isSuccessStatus(status?: string | null): boolean {
  const s = String(status || '').trim().toLowerCase();
  return ['success', 'completed', 'approved', 'paid', 'verified', 'deployed'].includes(s);
}

function isPendingStatus(status?: string | null): boolean {
  const s = String(status || '').trim().toLowerCase();
  return ['pending', 'awaiting_deploy', 'awaiting_payment'].includes(s);
}

function isFailedStatus(status?: string | null): boolean {
  const s = String(status || '').trim().toLowerCase();
  return ['failed', 'rejected', 'cancelled'].includes(s);
}

export async function fetchUnifiedWalletTransactions(
  db: any,
  userId: string
): Promise<UnifiedWalletTransaction[]> {
  if (!db || !userId) return [];

  const [wtxRes, depRes, wdrRes, ordRes, txRes] = await Promise.all([
    db.prepare('SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').bind(userId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM deposits WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').bind(userId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM withdrawals WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').bind(userId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM marketplace_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').bind(userId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').bind(userId).all().catch(() => ({ results: [] })),
  ]);

  const seenRefs = new Set<string>();
  const items: UnifiedWalletTransaction[] = [];

  for (const row of wtxRes?.results || []) {
    const ref = String(row.reference || row.id);
    seenRefs.add(ref);
    if (row.tx_hash) seenRefs.add(String(row.tx_hash).toLowerCase());

    const gross = roundBnb(Number(row.gross_amount || row.amount || 0));
    const fee = roundBnb(Number(row.platform_fee ?? row.fee_amount ?? 0));
    const net = roundBnb(
      row.net_amount !== undefined && row.net_amount !== null ? Number(row.net_amount) : Math.max(0, gross - fee)
    );
    const txType = normalizeTransactionType(row.transaction_type || row.type, row.description);

    items.push({
      id: row.id,
      user_id: row.user_id,
      transaction_type: txType,
      type: txType,
      gross_amount: gross,
      amount: gross,
      platform_fee: fee,
      fee_amount: fee,
      net_amount: net,
      currency: 'BNB',
      tx_hash: row.tx_hash || null,
      reference: ref,
      status: String(row.status || 'Pending'),
      created_at: row.created_at || new Date().toISOString(),
      completed_at: row.completed_at || (isSuccessStatus(row.status) ? row.created_at || null : null),
      description: String(row.description || ref),
    });
  }

  for (const w of wdrRes?.results || []) {
    const ref = String(w.reference || w.id);
    if (seenRefs.has(ref) || seenRefs.has(w.id)) continue;
    seenRefs.add(ref);
    seenRefs.add(w.id);

    const gross = roundBnb(Number(w.gross_amount || w.amount || 0));
    const fee = roundBnb(Number(w.platform_fee ?? w.fee ?? 0));
    const net = roundBnb(Number(w.net_amount || Math.max(0, gross - fee)));
    const dest = w.destination_address || w.account_number || '';

    items.push({
      id: w.id,
      user_id: w.user_id,
      transaction_type: 'bnb_withdrawal',
      type: 'bnb_withdrawal',
      gross_amount: gross,
      amount: gross,
      platform_fee: fee,
      fee_amount: fee,
      net_amount: net,
      currency: 'BNB',
      tx_hash: w.tx_hash || null,
      reference: ref,
      status: String(w.status || 'Pending'),
      created_at: w.created_at || new Date().toISOString(),
      completed_at: w.completed_at || w.reviewed_at || null,
      description: `BNB Withdrawal to ${dest ? `${dest.slice(0, 6)}...${dest.slice(-4)}` : 'BSC Wallet'}`,
    });
  }

  for (const d of depRes?.results || []) {
    const ref = String(d.reference || d.id);
    const hashKey = d.tx_hash ? String(d.tx_hash).toLowerCase() : '';
    if (seenRefs.has(ref) || (hashKey && seenRefs.has(hashKey))) continue;
    seenRefs.add(ref);
    if (hashKey) seenRefs.add(hashKey);

    const gross = roundBnb(Number(d.gross_amount || d.amount || 0));
    const fee = roundBnb(Number(d.platform_fee ?? d.fee ?? 0));
    const net = roundBnb(Number(d.net_amount || Math.max(0, gross - fee)));
    const stLower = String(d.status || 'pending').toLowerCase();
    const displayStatus =
      stLower === 'failed'
        ? 'Failed'
        : stLower === 'pending'
          ? 'Pending'
          : 'Successful';

    items.push({
      id: d.id,
      user_id: d.user_id,
      transaction_type: 'bnb_deposit',
      type: 'bnb_deposit',
      gross_amount: gross,
      amount: gross,
      platform_fee: fee,
      fee_amount: fee,
      net_amount: net,
      currency: 'BNB',
      tx_hash: d.tx_hash || null,
      reference: ref,
      status: displayStatus,
      created_at: d.created_at || new Date().toISOString(),
      completed_at: d.completed_at || d.verified_at || null,
      description:
        displayStatus === 'Failed' && d.failure_reason
          ? `BNB Deposit Failed: ${d.failure_reason}`
          : displayStatus === 'Pending'
            ? `BNB Deposit Pending Confirmation (${gross} BNB)`
            : `BNB Smart Chain Deposit (${gross} BNB)`,
    });
  }

  for (const o of ordRes?.results || []) {
    const ref = String(o.reference || o.id);
    const hashKey = o.tx_hash ? String(o.tx_hash).toLowerCase() : '';
    if (seenRefs.has(ref) || (hashKey && seenRefs.has(hashKey))) continue;
    seenRefs.add(ref);
    if (hashKey) seenRefs.add(hashKey);

    const side = o.order_side === 'sell' ? 'token_sell' : 'token_buy';
    const gross = roundBnb(Number(o.bnb_amount || o.amount || 0));
    const fee = roundBnb(Number(o.fee_bnb ?? o.platform_fee ?? 0));
    const net = roundBnb(Number(o.net_bnb || Math.max(0, gross - fee)));

    items.push({
      id: o.id,
      user_id: o.user_id,
      transaction_type: side,
      type: side,
      gross_amount: gross,
      amount: gross,
      platform_fee: fee,
      fee_amount: fee,
      net_amount: net,
      currency: 'BNB',
      tx_hash: o.tx_hash || null,
      reference: ref,
      status: String(o.status || 'completed'),
      created_at: o.created_at || new Date().toISOString(),
      completed_at: o.verified_at || o.created_at || null,
      description: `${o.order_side === 'sell' ? 'Sold' : 'Bought'} ${Number(o.token_amount || 0).toLocaleString()} ${o.token_symbol || 'BEP-20'}`,
    });
  }

  for (const tx of txRes?.results || []) {
    const ref = String(tx.reference || tx.id);
    const hashKey = tx.tx_hash ? String(tx.tx_hash).toLowerCase() : '';
    if (seenRefs.has(ref) || (hashKey && seenRefs.has(hashKey))) continue;
    seenRefs.add(ref);
    if (hashKey) seenRefs.add(hashKey);

    const txType = normalizeTransactionType(tx.transaction_type, tx.description);
    const gross = roundBnb(Number(tx.gross_amount || tx.amount || 0));
    const fee = roundBnb(Number(tx.platform_fee ?? tx.fee_amount ?? tx.fee ?? 0));
    const net = roundBnb(
      tx.net_amount !== undefined && tx.net_amount !== null ? Number(tx.net_amount) : Math.max(0, gross - fee)
    );

    items.push({
      id: tx.id,
      user_id: tx.user_id,
      transaction_type: txType,
      type: txType,
      gross_amount: gross,
      amount: gross,
      platform_fee: fee,
      fee_amount: fee,
      net_amount: net,
      currency: String(tx.currency || 'BNB'),
      tx_hash: tx.tx_hash || null,
      reference: ref,
      status: String(tx.status || 'completed'),
      created_at: tx.created_at || new Date().toISOString(),
      completed_at: tx.completed_at || tx.verified_at || null,
      description: String(tx.description || `${txType} (${gross} BNB)`),
    });
  }

  items.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  return items;
}

export async function buildPlatformEarningsReport(db: any) {
  if (!db) {
    return {
      total_deposits_gross: 0,
      total_deposits_net: 0,
      total_deposits_fees: 0,
      total_withdrawals_gross: 0,
      total_withdrawals_payout: 0,
      total_withdrawals_fees: 0,
      total_orders_gross: 0,
      total_marketplace_fees: 0,
      total_coin_creation_fees: 0,
      total_platform_fees_collected: 0,
      successful_transactions_count: 0,
      pending_transactions_count: 0,
      failed_transactions_count: 0,
      recent_transactions: [],
    };
  }

  const [depRes, wdrRes, ordRes, coinRes, txRes] = await Promise.all([
    db.prepare('SELECT * FROM deposits ORDER BY created_at DESC').all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM withdrawals ORDER BY created_at DESC').all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM marketplace_orders ORDER BY created_at DESC').all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM coin_creations ORDER BY created_at DESC').all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM transactions ORDER BY created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
  ]);

  const deposits: any[] = depRes?.results || [];
  const withdrawals: any[] = wdrRes?.results || [];
  const orders: any[] = ordRes?.results || [];
  const coins: any[] = coinRes?.results || [];
  const transactions: any[] = txRes?.results || [];

  let totalDepositsGross = 0;
  let totalDepositsNet = 0;
  let totalDepositsFees = 0;
  for (const d of deposits) {
    if (!isSuccessStatus(d.status)) continue;
    const gross = roundBnb(Number(d.gross_amount || d.amount || 0));
    const fee = roundBnb(Number(d.platform_fee ?? d.fee ?? 0));
    const net = roundBnb(Number(d.net_amount || Math.max(0, gross - fee)));
    totalDepositsGross = roundBnb(totalDepositsGross + gross);
    totalDepositsFees = roundBnb(totalDepositsFees + fee);
    totalDepositsNet = roundBnb(totalDepositsNet + net);
  }

  let totalWithdrawalsGross = 0;
  let totalWithdrawalsPayout = 0;
  let totalWithdrawalsFees = 0;
  for (const w of withdrawals) {
    if (!isSuccessStatus(w.status)) continue;
    const gross = roundBnb(Number(w.gross_amount || w.amount || 0));
    const fee = roundBnb(Number(w.platform_fee ?? w.fee ?? 0));
    const net = roundBnb(Number(w.net_amount || Math.max(0, gross - fee)));
    totalWithdrawalsGross = roundBnb(totalWithdrawalsGross + gross);
    totalWithdrawalsFees = roundBnb(totalWithdrawalsFees + fee);
    totalWithdrawalsPayout = roundBnb(totalWithdrawalsPayout + net);
  }

  let totalOrdersGross = 0;
  let totalMarketplaceFees = 0;
  for (const o of orders) {
    if (!isSuccessStatus(o.status)) continue;
    totalOrdersGross = roundBnb(totalOrdersGross + Number(o.bnb_amount || o.amount || 0));
    totalMarketplaceFees = roundBnb(totalMarketplaceFees + Number(o.fee_bnb ?? o.platform_fee ?? 0));
  }

  let totalCoinCreationFees = 0;
  for (const c of coins) {
    if (c.deploy_status === 'deployed' || c.fee_tx_hash) {
      totalCoinCreationFees = roundBnb(totalCoinCreationFees + Number(c.fee_bnb || 0));
    }
  }

  const totalPlatformFeesCollected = roundBnb(
    totalDepositsFees + totalWithdrawalsFees + totalMarketplaceFees + totalCoinCreationFees
  );

  let successfulCount = 0;
  let pendingCount = 0;
  let failedCount = 0;

  for (const row of [...deposits, ...withdrawals, ...orders]) {
    const st = String(row.status || 'pending');
    if (isSuccessStatus(st)) successfulCount += 1;
    else if (isPendingStatus(st)) pendingCount += 1;
    else if (isFailedStatus(st)) failedCount += 1;
  }

  const recent = [
    ...deposits.map((d) => ({
      id: d.id,
      reference: d.reference || d.id,
      tx_hash: d.tx_hash || null,
      user_id: d.user_id,
      user_email: d.user_email || d.email || '',
      transaction_type: 'bnb_deposit',
      gross_amount: roundCurrency(Number(d.gross_amount || d.amount || 0), 6),
      platform_fee: roundCurrency(Number(d.platform_fee ?? d.fee ?? 0), 6),
      net_amount: roundCurrency(Number(d.net_amount || 0), 6),
      status: d.status,
      created_at: d.created_at,
    })),
    ...withdrawals.map((w) => ({
      id: w.id,
      reference: w.reference || w.id,
      tx_hash: w.tx_hash || null,
      user_id: w.user_id,
      user_email: w.user_email || '',
      transaction_type: 'bnb_withdrawal',
      gross_amount: roundCurrency(Number(w.gross_amount || w.amount || 0), 6),
      platform_fee: roundCurrency(Number(w.platform_fee ?? w.fee ?? 0), 6),
      net_amount: roundCurrency(Number(w.net_amount || 0), 6),
      status: w.status,
      created_at: w.created_at,
    })),
    ...orders.map((o) => ({
      id: o.id,
      reference: o.reference || o.id,
      tx_hash: o.tx_hash || null,
      user_id: o.user_id,
      user_email: o.email || '',
      transaction_type: o.order_side === 'sell' ? 'token_sell' : 'token_buy',
      gross_amount: roundCurrency(Number(o.bnb_amount || o.amount || 0), 6),
      platform_fee: roundCurrency(Number(o.fee_bnb ?? o.platform_fee ?? 0), 6),
      net_amount: roundCurrency(Number(o.net_bnb || 0), 6),
      status: o.status,
      created_at: o.created_at,
    })),
    ...transactions
      .filter((t) => String(t.transaction_type) === 'coin_creation')
      .map((t) => ({
        id: t.id,
        reference: t.reference || t.id,
        tx_hash: t.tx_hash || null,
        user_id: t.user_id,
        user_email: t.email || '',
        transaction_type: 'coin_creation',
        gross_amount: roundCurrency(Number(t.gross_amount || t.amount || 0), 6),
        platform_fee: roundCurrency(Number(t.platform_fee ?? t.fee ?? 0), 6),
        net_amount: roundCurrency(Number(t.net_amount || 0), 6),
        status: t.status,
        created_at: t.created_at,
      })),
  ]
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    .slice(0, 60);

  return {
    fee_percent: PLATFORM_FEE_PERCENT,
    total_deposits_gross: totalDepositsGross,
    total_deposits_net: totalDepositsNet,
    total_deposits_fees: totalDepositsFees,
    total_withdrawals_gross: totalWithdrawalsGross,
    total_withdrawals_payout: totalWithdrawalsPayout,
    total_withdrawals_fees: totalWithdrawalsFees,
    total_orders_gross: totalOrdersGross,
    total_marketplace_fees: totalMarketplaceFees,
    total_coin_creation_fees: totalCoinCreationFees,
    total_platform_fees_collected: totalPlatformFeesCollected,
    successful_transactions_count: successfulCount,
    pending_transactions_count: pendingCount,
    failed_transactions_count: failedCount,
    recent_transactions: recent,
    calculateFeeBreakdown,
  };
}
