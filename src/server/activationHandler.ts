import { verifyFirebaseToken, isAdminEmail } from './auth';
import {
  resolveServerEnv,
  ensureDatabaseSchema,
  getPlatformConfig,
  ensureUserRecord,
  syncUserWallet,
  createNotification,
} from '../lib/database';
import {
  isValidEvmAddress,
  isValidTxHash,
  verifyBnbTransaction,
  roundBnb,
} from '../lib/bnb';
import { getActivationQuote, getLiveFxSnapshot, convertNgnToLocalAndBnb, SUPPORTED_COUNTRIES, resolveCountryInfo } from '../lib/fx';
import { calculateFeeBreakdown, ACTIVATION_FEE_NGN, PLATFORM_FEE_PERCENT } from './fees';
import { recordDeveloperCommission, createPaymentReceipt, writeAuditLog } from './commissionService';
import { checkRateLimit, getClientIp } from './rateLimit';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

async function authUser(request: Request, env: any) {
  const resolved = resolveServerEnv(env);
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  return verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
    allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
  });
}

export async function handleFxRates(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (db) await ensureDatabaseSchema(db);

    const url = new URL(request.url);
    const countryParam = url.searchParams.get('country') || '';
    const currencyParam = url.searchParams.get('currency') || '';
    const amountNgn = Number(url.searchParams.get('amountNgn') || ACTIVATION_FEE_NGN);

    const info = resolveCountryInfo(countryParam || currencyParam || 'NG');
    const targetCurrency = currencyParam ? currencyParam.toUpperCase() : info.currency;

    const [snapshot, conversion] = await Promise.all([
      getLiveFxSnapshot(db),
      convertNgnToLocalAndBnb(Number.isFinite(amountNgn) && amountNgn > 0 ? amountNgn : ACTIVATION_FEE_NGN, targetCurrency, db),
    ]);

    return jsonRes({
      success: true,
      countries: SUPPORTED_COUNTRIES,
      selectedCountry: info,
      conversion,
      rates: snapshot.rates,
      bnbUsd: snapshot.bnbUsd,
      bnbNgn: snapshot.bnbNgn,
      source: snapshot.source,
      fetchedAt: snapshot.fetchedAt,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Unable to load live FX rates.' }, 503);
  }
}

export async function handleActivationQuote(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);
    await ensureDatabaseSchema(db);

    const auth = await authUser(request, env);
    const url = new URL(request.url);
    let countryOrCur = url.searchParams.get('country') || url.searchParams.get('currency') || '';

    let userRecord: any = null;
    if (auth.success && auth.user) {
      userRecord = await db.prepare('SELECT id, role, country, currency, is_activated, activated_at, bnb_balance, balance FROM users WHERE id = ?').bind(auth.user.uid).first().catch(() => null);
      if (!countryOrCur && userRecord) {
        countryOrCur = userRecord.country || userRecord.currency || 'NG';
      }
    }

    const quote = await getActivationQuote(countryOrCur || 'NG', db);
    const config = await getPlatformConfig(db, resolved);
    const feeBreakdown = calculateFeeBreakdown(quote.bnbAmount, PLATFORM_FEE_PERCENT);
    const accountRole = userRecord?.role === 'employer' ? 'employer' : userRecord?.role === 'admin' ? 'admin' : 'earner';

    return jsonRes({
      success: true,
      accountRole,
      isActivated: Boolean(userRecord && (Number(userRecord.is_activated) === 1 || isAdminEmail(auth.user?.email, resolved))),
      activatedAt: userRecord?.activated_at || null,
      walletBalanceBnb: roundBnb(Number(userRecord?.bnb_balance ?? userRecord?.balance ?? 0)),
      receivingWallet: config.receivingWallet,
      networkName: 'BNB Smart Chain Mainnet',
      commissionPercent: PLATFORM_FEE_PERCENT,
      quote: {
        ...quote,
        networkName: 'BNB Smart Chain Mainnet',
        commissionPercent: PLATFORM_FEE_PERCENT,
        commissionBnb: feeBreakdown.platformFee,
        netBnb: feeBreakdown.netAmount,
        commissionNgn: 1500,
        netNgn: 3500,
      },
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Could not calculate activation quote.' }, 503);
  }
}

export async function handleActivationVerify(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authUser(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const rl = checkRateLimit(`act_ver:${auth.user.uid}:${getClientIp(request)}`, 10, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Too many requests. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const user: any = await db.prepare('SELECT * FROM users WHERE id = ?').bind(auth.user.uid).first();
    if (!user) return jsonRes({ success: false, error: 'User profile not found.' }, 404);
    if (Number(user.is_activated) === 1) {
      return jsonRes({ success: true, alreadyActivated: true, isActivated: true, user });
    }

    const body: any = await request.json().catch(() => ({}));
    const paymentMethod = body.paymentMethod === 'wallet_balance' ? 'wallet_balance' : 'bnb_onchain';
    const txHash = body.txHash ? String(body.txHash).trim() : '';
    const countryInput = String(body.country || user.country || 'NG').trim();

    const quote = await getActivationQuote(countryInput, db);
    const config = await getPlatformConfig(db, resolved);
    const requiredBnb = roundBnb(quote.bnbAmount);
    if (requiredBnb <= 0) {
      return jsonRes({ success: false, error: 'Live BNB activation conversion unavailable. Retry shortly.' }, 503);
    }

    const nowIso = new Date().toISOString();
    const actId = 'act_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const reference = `ACT-${Date.now()}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;
    let paidBnb = requiredBnb;
    let verifiedTxHash: string | null = null;

    if (paymentMethod === 'wallet_balance') {
      const debitRes = await db
        .prepare(
          `UPDATE users
           SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
               balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
               total_fees_paid = ROUND(COALESCE(total_fees_paid, 0) + ?, 8),
               updated_at = ?
           WHERE id = ? AND COALESCE(bnb_balance, balance, 0) >= ?`
        )
        .bind(requiredBnb, requiredBnb, roundBnb(requiredBnb * 0.30), nowIso, user.id, requiredBnb)
        .run();

      if (Number(debitRes?.meta?.changes ?? 0) !== 1) {
        return jsonRes({
          success: false,
          error: `Insufficient platform BNB balance. Required: ${requiredBnb} BNB (≈ ₦${ACTIVATION_FEE_NGN.toLocaleString()}). Deposit BNB or pay with connected wallet.`,
        }, 400);
      }
      paidBnb = requiredBnb;
    } else {
      if (!isValidEvmAddress(config.receivingWallet)) {
        return jsonRes({
          success: false,
          error: 'Treasury BNB receiving wallet is not configured yet. Contact Administrator.',
        }, 503);
      }
      if (!isValidTxHash(txHash)) {
        return jsonRes({ success: false, error: 'Valid BSC transaction hash (0x + 64 hex chars) is required.' }, 400);
      }
      verifiedTxHash = txHash.toLowerCase();

      const [dupAct, dupDep, dupTx, dupOrd] = await Promise.all([
        db.prepare('SELECT id FROM account_activations WHERE LOWER(tx_hash) = ?').bind(verifiedTxHash).first().catch(() => null),
        db.prepare('SELECT id FROM deposits WHERE LOWER(tx_hash) = ?').bind(verifiedTxHash).first().catch(() => null),
        db.prepare('SELECT id FROM transactions WHERE LOWER(tx_hash) = ?').bind(verifiedTxHash).first().catch(() => null),
        db.prepare('SELECT id FROM marketplace_orders WHERE LOWER(tx_hash) = ?').bind(verifiedTxHash).first().catch(() => null),
      ]);
      if (dupAct || dupDep || dupTx || dupOrd) {
        return jsonRes({ success: false, error: 'This BNB transaction hash has already been used.' }, 409);
      }

      // Allow 2% tolerance for minor live FX movement between quote display and block confirmation
      const minAcceptedBnb = roundBnb(requiredBnb * 0.98);
      const ver = await verifyBnbTransaction({
        rpcUrl: config.rpcUrl,
        txHash: verifiedTxHash,
        expectedChainId: config.chainId,
        expectedTo: config.receivingWallet,
        minValueBnb: minAcceptedBnb,
        requiredConfirmations: config.requiredConfirmations,
      });

      if (!ver.valid) {
        return jsonRes({
          success: false,
          error: ver.error || `On-chain activation payment verification failed (minimum required: ${minAcceptedBnb} BNB).`,
        }, 400);
      }

      paidBnb = ver.valueBnb;
    }

    const accountRole: 'earner' | 'employer' = user.role === 'employer' ? 'employer' : 'earner';
    const commissionSourceType = accountRole === 'employer' ? 'employer_activation' : 'earner_activation';
    const breakdown = calculateFeeBreakdown(paidBnb, PLATFORM_FEE_PERCENT);
    const ngnComm = Math.round(ACTIVATION_FEE_NGN * 0.30 * 100) / 100;
    const ngnNet = Math.round((ACTIVATION_FEE_NGN - ngnComm) * 100) / 100;

    await db.batch([
      db
        .prepare(
          `INSERT INTO account_activations (
             id, user_id, user_email, account_role, country, local_currency, ngn_reference_amount,
             local_amount, exchange_rate, bnb_amount, gross_bnb, commission_percent,
             commission_bnb, net_bnb, payment_method, tx_hash, reference, status, verified_at, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)`
        )
        .bind(
          actId,
          user.id,
          user.email,
          accountRole,
          quote.country.code,
          quote.localCurrency,
          ACTIVATION_FEE_NGN,
          quote.localAmount,
          quote.rateNgnToLocal,
          paidBnb,
          breakdown.grossAmount,
          PLATFORM_FEE_PERCENT,
          breakdown.platformFee,
          breakdown.netAmount,
          paymentMethod,
          verifiedTxHash,
          reference,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `UPDATE users
           SET is_activated = 1,
               payment_status = 'paid',
               country = ?,
               currency = ?,
               activated_at = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .bind(quote.country.code, quote.localCurrency, nowIso, nowIso, user.id),
      db
        .prepare(
          `UPDATE user_profiles
           SET is_activated = 1,
               country = ?,
               currency = ?,
               activation_paid_at = ?,
               updated_at = ?
           WHERE user_id = ?`
        )
        .bind(quote.country.code, quote.localCurrency, nowIso, nowIso, user.id),
      db
        .prepare(
          accountRole === 'employer'
            ? `UPDATE employer_accounts SET is_activated = 1, activated_at = ?, country = ?, currency = ?, updated_at = ? WHERE user_id = ?`
            : `UPDATE earner_accounts SET is_activated = 1, activated_at = ?, country = ?, currency = ?, updated_at = ? WHERE user_id = ?`
        )
        .bind(nowIso, quote.country.code, quote.localCurrency, nowIso, user.id),
      db
        .prepare(
          `INSERT INTO transactions (id, reference, tx_hash, user_id, email, amount, gross_amount, fee_amount, platform_fee, fee, net_amount, currency, chain_id, payment_gateway, payment_method, description, status, transaction_type, created_at, completed_at, verified_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BNB', ?, 'bnb_chain', ?, ?, 'completed', ?, ?, ?, ?)`
        )
        .bind(
          'tx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
          reference,
          verifiedTxHash,
          user.id,
          user.email,
          breakdown.grossAmount,
          breakdown.grossAmount,
          breakdown.platformFee,
          breakdown.platformFee,
          breakdown.platformFee,
          breakdown.netAmount,
          config.chainId,
          paymentMethod,
          `${accountRole === 'employer' ? 'Employer' : 'Earner'} Activation (NGN 5,000 / ${quote.localCurrency} ${quote.localAmount}) — 30% Developer Commission: ${breakdown.platformFee} BNB`,
          commissionSourceType,
          nowIso,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO wallet_transactions (id, user_id, reference, tx_hash, amount, gross_amount, fee_amount, platform_fee, net_amount, type, transaction_type, description, status, created_at, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?)`
        )
        .bind(
          'wtx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
          user.id,
          reference,
          verifiedTxHash,
          breakdown.grossAmount,
          breakdown.grossAmount,
          breakdown.platformFee,
          breakdown.platformFee,
          breakdown.netAmount,
          commissionSourceType,
          commissionSourceType,
          `${accountRole === 'employer' ? 'Employer' : 'Earner'} Account Activation (${quote.localCurrency} ${quote.localAmount.toLocaleString()}) — Verified & Activated`,
          nowIso,
          nowIso
        ),
    ]);

    await recordDeveloperCommission(db, {
      sourceType: commissionSourceType,
      sourceId: actId,
      sourceReference: reference,
      payerUserId: user.id,
      payerEmail: user.email,
      grossBnb: breakdown.grossAmount,
      commissionPercent: PLATFORM_FEE_PERCENT,
      commissionBnb: breakdown.platformFee,
      netBnb: breakdown.netAmount,
      grossNgn: ACTIVATION_FEE_NGN,
      commissionNgn: ngnComm,
      netNgn: ngnNet,
      txHash: verifiedTxHash,
      description: `30% Developer Commission on ${accountRole === 'employer' ? 'Employer' : 'Earner'} Activation (${quote.country.name} / ${quote.localCurrency})`,
    });

    const receipt = await createPaymentReceipt(db, {
      userId: user.id,
      userEmail: user.email,
      transactionType: commissionSourceType,
      reference,
      txHash: verifiedTxHash,
      paymentMethod,
      grossAmount: breakdown.grossAmount,
      commissionAmount: breakdown.platformFee,
      netAmount: breakdown.netAmount,
      localCurrency: quote.localCurrency,
      localAmount: quote.localAmount,
      ngnAmount: ACTIVATION_FEE_NGN,
      description: `SIMPLE 2X ${accountRole === 'employer' ? 'Employer' : 'Earner'} Activation (NGN 5,000 / ${quote.localCurrency} ${quote.localAmount})`,
    });

    await syncUserWallet(db, user.id);
    const updatedUser: any = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();

    await writeAuditLog(db, {
      actorUserId: user.id,
      actorEmail: user.email,
      action: `${accountRole}_account_activated`,
      entityType: 'account_activation',
      entityId: actId,
      ipAddress: getClientIp(request),
      txHash: verifiedTxHash,
      details: `Activated ${accountRole} ${user.email} (${quote.country.code}/${quote.localCurrency}): paid ${paidBnb} BNB, devCommission=${breakdown.platformFee} BNB`,
    });

    await createNotification(
      db,
      user.id,
      `${accountRole === 'employer' ? 'Employer' : 'Earner'} Account Activated`,
      accountRole === 'employer'
        ? 'Your Employer account is now active. You can now publish funded task campaigns and review worker submissions.'
        : 'Your Earner account is now active. You can now accept verified tasks and earn payouts.',
      'activation'
    );

    return jsonRes({
      success: true,
      accountRole,
      isActivated: true,
      activation: {
        id: actId,
        account_role: accountRole,
        reference,
        tx_hash: verifiedTxHash,
        ngn_reference_amount: ACTIVATION_FEE_NGN,
        local_currency: quote.localCurrency,
        local_amount: quote.localAmount,
        bnb_amount: paidBnb,
        commission_bnb: breakdown.platformFee,
        net_bnb: breakdown.netAmount,
      },
      receipt,
      balance: roundBnb(Number(updatedUser?.bnb_balance ?? updatedUser?.balance ?? 0)),
      user: updatedUser,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Account activation verification failed.' }, 500);
  }
}
