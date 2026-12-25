// Unified BNB Wallet Operations Library for INTERCOOLER & SERVICE (SQLite & Server SQL Adapter)
import {
  ensureDatabaseSchema,
  getPlatformConfig,
  syncUserWallet,
  createNotification,
  recordSecurityLog,
} from './database';
import { calculateFeeBreakdown } from '../server/fees';
import { isValidEvmAddress, roundBnb } from './bnb';
import {
  fetchUnifiedWalletTransactions,
  buildPlatformEarningsReport,
  type UnifiedWalletTransaction,
} from '../server/walletService';

export { fetchUnifiedWalletTransactions, buildPlatformEarningsReport, type UnifiedWalletTransaction };

export async function getWalletBalance(db: any, userId: string, email?: string) {
  if (!db) {
    return {
      user_id: userId,
      balance: 0,
      bnb_balance: 0,
      wallet_address: null as string | null,
      currency: 'BNB',
      total_deposited: 0,
      total_withdrawn: 0,
      total_earned: 0,
      total_fees_paid: 0,
      holdings: [] as any[],
    };
  }

  await ensureDatabaseSchema(db);

  let user: any = await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first().catch(() => null);
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!user && normalizedEmail) {
    user = await db
      .prepare('SELECT * FROM users WHERE LOWER(email) = ?')
      .bind(normalizedEmail)
      .first()
      .catch(() => null);
  }

  const effectiveId = user?.id || userId;
  const holdingsRes = await db
    .prepare('SELECT * FROM token_holdings WHERE user_id = ? AND balance > 0 ORDER BY updated_at DESC')
    .bind(effectiveId)
    .all()
    .catch(() => ({ results: [] }));

  const bnbBal = roundBnb(Number(user?.bnb_balance ?? user?.balance ?? 0));

  return {
    user_id: effectiveId,
    balance: bnbBal,
    bnb_balance: bnbBal,
    wallet_address: user?.wallet_address || null,
    currency: 'BNB',
    total_deposited: roundBnb(Number(user?.total_deposited || 0)),
    total_withdrawn: roundBnb(Number(user?.total_withdrawn || 0)),
    total_earned: roundBnb(Number(user?.total_earned || 0)),
    total_fees_paid: roundBnb(Number(user?.total_fees_paid || 0)),
    holdings: holdingsRes?.results || [],
  };
}

export async function getWalletTransactions(db: any, userId: string, email?: string) {
  if (!db) {
    return {
      user_id: userId,
      balance: 0,
      bnb_balance: 0,
      wallet_address: null as string | null,
      transactions: [] as UnifiedWalletTransaction[],
    };
  }

  await ensureDatabaseSchema(db);
  const normalizedEmail = String(email || '').trim().toLowerCase();

  let user: any = await db
    .prepare('SELECT id, balance, bnb_balance, wallet_address FROM users WHERE id = ?')
    .bind(userId)
    .first()
    .catch(() => null);
  if (!user && normalizedEmail) {
    user = await db
      .prepare('SELECT id, balance, bnb_balance, wallet_address FROM users WHERE LOWER(email) = ?')
      .bind(normalizedEmail)
      .first()
      .catch(() => null);
  }

  const effectiveId = user?.id || userId;
  const transactions = await fetchUnifiedWalletTransactions(db, effectiveId);
  const bnbBal = roundBnb(Number(user?.bnb_balance ?? user?.balance ?? 0));

  return {
    user_id: effectiveId,
    balance: bnbBal,
    bnb_balance: bnbBal,
    wallet_address: user?.wallet_address || null,
    transactions,
  };
}

export async function createWithdrawalRequest(
  db: any,
  uid: string,
  params: {
    amount: number;
    destinationAddress?: string;
    accountNumber?: string;
    bankName?: string;
    accountName?: string;
    reference?: string;
    ipAddress?: string;
  }
): Promise<{
  success: boolean;
  status: number;
  error?: string;
  withdrawal?: any;
  gross_amount?: number;
  platform_fee?: number;
  net_amount?: number;
  balance?: number;
}> {
  if (!db) {
    return { success: false, status: 503, error: 'Database binding is not available.' };
  }

  await ensureDatabaseSchema(db);
  const config = await getPlatformConfig(db);

  const rawAmount = Number(params.amount);
  const destAddr = String(params.destinationAddress || params.accountNumber || '').trim();
  const requestedRef = params.reference ? String(params.reference).trim() : '';

  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    return { success: false, status: 400, error: 'Valid BNB withdrawal amount greater than 0 is required.' };
  }
  if (!isValidEvmAddress(destAddr)) {
    return {
      success: false,
      status: 400,
      error: 'Valid BNB Smart Chain destination wallet address (0x...) is required.',
    };
  }

  const breakdown = calculateFeeBreakdown(rawAmount, config.platformFeePercent);
  const user: any = await db.prepare('SELECT * FROM users WHERE id = ?').bind(uid).first();
  if (!user) {
    return { success: false, status: 404, error: 'User account not found.' };
  }
  if (user.account_status === 'suspended' || user.status === 'suspended') {
    return { success: false, status: 403, error: 'Account is suspended. Withdrawals are disabled.' };
  }

  if (requestedRef) {
    const dupRef = await db
      .prepare('SELECT id FROM withdrawals WHERE reference = ? OR id = ?')
      .bind(requestedRef, requestedRef)
      .first()
      .catch(() => null);
    if (dupRef) {
      return { success: false, status: 409, error: 'Duplicate withdrawal reference detected.' };
    }
  }

  const recentWindow = new Date(Date.now() - 10_000).toISOString();
  const recentDup = await db
    .prepare(
      `SELECT id FROM withdrawals
       WHERE user_id = ? AND status = 'Pending' AND gross_amount = ? AND COALESCE(destination_address, account_number) = ? AND created_at >= ?`
    )
    .bind(user.id, breakdown.grossAmount, destAddr.toLowerCase(), recentWindow)
    .first()
    .catch(() => null);
  if (recentDup) {
    return {
      success: false,
      status: 409,
      error: 'A duplicate withdrawal request was just submitted. Please wait a moment.',
    };
  }

  const currentBal = roundBnb(Number(user.bnb_balance ?? user.balance ?? 0));
  if (breakdown.grossAmount > currentBal) {
    return { success: false, status: 400, error: 'Insufficient BNB wallet balance.' };
  }

  const withdrawalId = 'wdr_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const reference = requestedRef || `BNBWDR-${Date.now()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const normalizedDest = destAddr.toLowerCase();

  const batchRes = await db.batch([
    db
      .prepare(
        `UPDATE users
         SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
             balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
             updated_at = ?
         WHERE id = ? AND COALESCE(bnb_balance, balance, 0) >= ?`
      )
      .bind(breakdown.grossAmount, breakdown.grossAmount, nowIso, user.id, breakdown.grossAmount),
    db
      .prepare(
        `INSERT INTO withdrawals (id, user_id, user_email, user_name, amount, gross_amount, platform_fee, fee, net_amount, currency, destination_address, network, transaction_type, reference, bank_name, account_number, account_name, status, funds_reserved, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BNB', ?, 'BNB Smart Chain Mainnet', 'bnb_withdrawal', ?, 'BNB Smart Chain Mainnet', ?, ?, 'Pending', 1, ?, ?
         WHERE changes() = 1`
      )
      .bind(
        withdrawalId,
        user.id,
        user.email,
        user.name || user.full_name || 'Trader',
        breakdown.grossAmount,
        breakdown.grossAmount,
        breakdown.platformFee,
        breakdown.platformFee,
        breakdown.netAmount,
        normalizedDest,
        reference,
        normalizedDest,
        user.name || 'BSC Mainnet Wallet',
        nowIso,
        nowIso
      ),
    db
      .prepare(
        `INSERT INTO wallet_transactions (id, user_id, reference, amount, gross_amount, fee_amount, platform_fee, net_amount, type, transaction_type, description, status, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'bnb_withdrawal', 'bnb_withdrawal', ?, 'Pending', ?
         WHERE EXISTS (SELECT 1 FROM withdrawals WHERE id = ?)`
      )
      .bind(
        'wtx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
        user.id,
        reference,
        breakdown.grossAmount,
        breakdown.grossAmount,
        breakdown.platformFee,
        breakdown.platformFee,
        breakdown.netAmount,
        `BNB withdrawal to ${normalizedDest.slice(0, 6)}...${normalizedDest.slice(-4)} (Net: ${breakdown.netAmount} BNB, Fee: ${breakdown.platformFee} BNB)`,
        nowIso,
        withdrawalId
      ),
  ]);

  const updatedRows = Number(batchRes?.[0]?.meta?.changes ?? 0);
  if (updatedRows !== 1) {
    return { success: false, status: 400, error: 'Insufficient BNB wallet balance.' };
  }

  const updatedUser: any = await db.prepare('SELECT bnb_balance, balance FROM users WHERE id = ?').bind(user.id).first();
  const nextBalance = roundBnb(Number(updatedUser?.bnb_balance ?? updatedUser?.balance ?? Math.max(0, currentBal - breakdown.grossAmount)));
  await syncUserWallet(db, user.id, nextBalance);

  await recordSecurityLog(db, {
    userId: user.id,
    userEmail: user.email,
    eventType: 'bnb_withdrawal_requested',
    severity: 'info',
    ipAddress: params.ipAddress,
    details: `Pending BNB withdrawal ${withdrawalId}: gross=${breakdown.grossAmount} BNB, net=${breakdown.netAmount} BNB -> ${normalizedDest}`,
  });

  await createNotification(
    db,
    user.id,
    'BNB Withdrawal Request Submitted',
    `${breakdown.grossAmount} BNB reserved (Fee: ${breakdown.platformFee} BNB, Net payout: ${breakdown.netAmount} BNB). Pending Admin verification & settlement.`,
    'withdrawal'
  );

  const withdrawal = await db.prepare('SELECT * FROM withdrawals WHERE id = ?').bind(withdrawalId).first();

  return {
    success: true,
    status: 200,
    withdrawal,
    gross_amount: breakdown.grossAmount,
    platform_fee: breakdown.platformFee,
    net_amount: breakdown.netAmount,
    balance: nextBalance,
  };
}
