import { verifyFirebaseToken, isAdminEmail } from './auth';
import {
  resolveServerEnv,
  ensureDatabaseSchema,
  getPlatformConfig,
  ensureUserRecord,
  syncUserWallet,
  recordSecurityLog,
  createNotification,
} from '../lib/database';
import {
  BSC_CHAIN_ID,
  BSC_EXPLORER_URL,
  PANCAKESWAP_V2_ROUTER,
  isValidEvmAddress,
  isValidTxHash,
  verifyBnbTransaction,
  fetchOnChainBnbBalance,
  estimateGasPriceGwei,
  fetchLiveMarketPrices,
  roundBnb,
} from '../lib/bnb';
import { calculateFeeBreakdown, PLATFORM_FEE_PERCENT } from './fees';
import { checkRateLimit, getClientIp } from './rateLimit';
import { getWalletBalance, getWalletTransactions, createWithdrawalRequest } from '../lib/wallet';
import { getLiveFxSnapshot, resolveCountryInfo } from '../lib/fx';
import { createPaymentReceipt, writeAuditLog } from './commissionService';
import { persistUserLocation } from './locationHandler';
import { fetchWithTimeout } from '../utils/http';

export const BNB_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...BNB_CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function authenticateRequest(request: Request, env: any) {
  const resolved = resolveServerEnv(env);
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  return verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
    allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
  });
}

export async function handlePublicConfig(_request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    const [config, prices, gas] = await Promise.all([
      getPlatformConfig(db, resolved),
      fetchLiveMarketPrices(resolved.BNB_RPC_URL),
      estimateGasPriceGwei(resolved.BNB_RPC_URL),
    ]);

    return jsonRes({
      success: true,
      brandName: 'SIMPLE 2X',
      chainId: config.chainId || BSC_CHAIN_ID,
      networkName: 'BNB Smart Chain Mainnet',
      nativeCurrency: 'BNB',
      explorerUrl: config.explorerUrl || BSC_EXPLORER_URL,
      receivingWallet: config.receivingWallet || '',
      walletConnectProjectId: config.walletConnectProjectId || '',
      walletConnectEnabled: Boolean(config.walletConnectProjectId),
      thirdwebClientId: resolved.PUBLIC_THIRDWEB_CLIENT_ID || '',
      thirdwebClientConfigured: Boolean(resolved.PUBLIC_THIRDWEB_CLIENT_ID),
      platformFeePercent: config.platformFeePercent,
      coinCreationFeeBnb: config.coinCreationFeeBnb,
      requiredConfirmations: config.requiredConfirmations,
      pancakeRouter: PANCAKESWAP_V2_ROUTER,
      bnbUsd: prices.bnbUsd,
      priceSource: prices.source,
      marketDataUnavailable: Boolean(prices.marketDataUnavailable || prices.source === 'unavailable'),
      telegramCommunityUrl: config.telegramCommunityUrl,
      whatsappCommunityUrl: config.whatsappCommunityUrl,
      gasEstimate: gas,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Could not load BNB configuration.' }, 500);
  }
}

export async function handleUserSync(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authenticateRequest(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const uid = auth.user.uid;
    const email = String(auth.user.email || body.email || '').trim().toLowerCase();
    const incomingName = String(body.name || body.displayName || body.full_name || '').trim();
    const incomingBusinessName = String(body.businessName || body.business_name || '').trim() || null;
    const incomingPhone = String(body.phone || '').trim();
    const countryInfo = resolveCountryInfo(body.country || body.currency);
    const incomingCountry = body.country ? countryInfo.code : '';
    const incomingCurrency = body.country || body.currency ? countryInfo.currency : '';
    const requestedRoleRaw = String(body.role || body.accountRole || body.account_type || '').trim().toLowerCase();
    const requestedRole: 'earner' | 'employer' | 'creator' | null =
      requestedRoleRaw === 'employer'
        ? 'employer'
        : requestedRoleRaw === 'creator'
          ? 'creator'
          : requestedRoleRaw === 'earner'
            ? 'earner'
            : null;
    const referredBy = String(body.referralCode || body.referredBy || body.referred_by || '').trim().toUpperCase() || null;
    const emailVerified = Boolean(auth.user.tokenPayload?.email_verified || body.email_verified);
    const incomingWallet = isValidEvmAddress(body.walletAddress || body.wallet_address)
      ? String(body.walletAddress || body.wallet_address).trim().toLowerCase()
      : null;
    const nowIso = new Date().toISOString();
    const adminUser = isAdminEmail(email, resolved);

    let existing: any = await db.prepare('SELECT * FROM users WHERE id = ? OR firebase_uid = ?').bind(uid, uid).first().catch(() => null);
    if (!existing && email) {
      existing = await db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').bind(email).first().catch(() => null);
    }

    if (existing) {
      const nextName = incomingName || existing.name || existing.full_name || email.split('@')[0] || 'Member';
      const nextBusinessName = incomingBusinessName ?? existing.business_name ?? null;
      const nextPhone = incomingPhone || existing.phone || '';
      const nextCountry = incomingCountry || existing.country || 'NG';
      const nextCurrency = incomingCurrency || existing.currency || resolveCountryInfo(nextCountry).currency;
      const nextWallet = incomingWallet || existing.wallet_address || null;
      const existingRoleNormalized =
        existing.role === 'admin'
          ? 'admin'
          : existing.role === 'employer'
            ? 'employer'
            : existing.role === 'creator'
              ? 'creator'
              : existing.role === 'earner'
                ? 'earner'
                : null;
      const nextRole: 'earner' | 'employer' | 'creator' | 'admin' = adminUser
        ? 'admin'
        : existingRoleNormalized || requestedRole || 'earner';
      const nextEmailVerified = emailVerified || Number(existing.email_verified) === 1 ? 1 : 0;
      const nextActivated = adminUser || Number(existing.is_activated) === 1 ? 1 : 0;
      const nextPaymentStatus = nextActivated === 1 ? 'paid' : existing.payment_status || 'unpaid';

      await db
        .prepare(
          `UPDATE users
           SET firebase_uid = COALESCE(firebase_uid, ?),
               name = ?,
               full_name = ?,
               business_name = COALESCE(?, business_name),
               email = COALESCE(NULLIF(?, ''), email),
               phone = ?,
               country = ?,
               currency = ?,
               referred_by = COALESCE(referred_by, ?),
               email_verified = ?,
               is_activated = ?,
               payment_status = ?,
               role = ?,
               requested_role = ?,
               wallet_address = COALESCE(?, wallet_address),
               status = CASE WHEN status = 'suspended' THEN 'suspended' ELSE 'active' END,
               account_status = CASE WHEN account_status = 'suspended' THEN 'suspended' ELSE 'active' END,
               updated_at = ?
           WHERE id = ?`
        )
        .bind(
          uid,
          nextName,
          nextName,
          nextBusinessName,
          email,
          nextPhone,
          nextCountry,
          nextCurrency,
          referredBy,
          nextEmailVerified,
          nextActivated,
          nextPaymentStatus,
          nextRole,
          nextRole,
          nextWallet,
          nowIso,
          existing.id
        )
        .run();

      await db
        .prepare(
          `INSERT INTO user_roles (id, user_id, role, assigned_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET role = excluded.role, updated_at = excluded.updated_at`
        )
        .bind(`rol_${existing.id.slice(0, 22)}`, existing.id, nextRole, adminUser ? 'system_admin' : 'account_sync', nowIso, nowIso)
        .run()
        .catch(() => {});

      await db
        .prepare(
          `INSERT INTO user_profiles (id, user_id, full_name, business_name, email, phone, country, currency, referral_code, referred_by, email_verified, is_activated, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             full_name = excluded.full_name,
             business_name = COALESCE(excluded.business_name, user_profiles.business_name),
             phone = COALESCE(NULLIF(excluded.phone, ''), user_profiles.phone),
             country = excluded.country,
             currency = excluded.currency,
             email_verified = excluded.email_verified,
             is_activated = excluded.is_activated,
             updated_at = excluded.updated_at`
        )
        .bind(
          `prof_${existing.id.slice(0, 20)}`,
          existing.id,
          nextName,
          nextBusinessName,
          email || existing.email,
          nextPhone,
          nextCountry,
          nextCurrency,
          existing.referral_code || `INT-${existing.id.slice(0, 6).toUpperCase()}`,
          existing.referred_by || referredBy,
          nextEmailVerified,
          nextActivated,
          nowIso,
          nowIso
        )
        .run()
        .catch(() => {});

      if (referredBy) {
        const cleanRef = String(referredBy).trim().toUpperCase();
        const referrer: any = await db
          .prepare('SELECT id FROM users WHERE UPPER(referral_code) = ? AND id != ? LIMIT 1')
          .bind(cleanRef, existing.id)
          .first()
          .catch(() => null);
        if (referrer?.id) {
          await db
            .prepare(
              `INSERT OR IGNORE INTO referrals (id, referrer_id, referred_user_id, referral_code, reward, status, created_at)
               VALUES (?, ?, ?, ?, 0, 'registered', ?)`
            )
            .bind(`ref_${existing.id.slice(0, 22)}`, referrer.id, existing.id, cleanRef, nowIso)
            .run()
            .catch(() => {});
        }
      }

      if (nextRole === 'employer') {
        await db
          .prepare(
            `INSERT INTO employer_accounts (id, user_id, email, contact_name, business_name, phone, country, currency, is_activated, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET
               contact_name = excluded.contact_name,
               business_name = COALESCE(excluded.business_name, employer_accounts.business_name),
               phone = COALESCE(NULLIF(excluded.phone, ''), employer_accounts.phone),
               country = excluded.country,
               currency = excluded.currency,
               is_activated = excluded.is_activated,
               updated_at = excluded.updated_at`
          )
          .bind(
            `emp_${existing.id.slice(0, 22)}`,
            existing.id,
            email || existing.email,
            nextName,
            nextBusinessName,
            nextPhone,
            nextCountry,
            nextCurrency,
            nextActivated,
            nowIso,
            nowIso
          )
          .run()
          .catch(() => {});
        await db
          .prepare(
            `INSERT INTO employers (id, user_id, email, contact_name, business_name, phone, country, currency, is_activated, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET
               contact_name = excluded.contact_name,
               business_name = COALESCE(excluded.business_name, employers.business_name),
               phone = COALESCE(NULLIF(excluded.phone, ''), employers.phone),
               country = excluded.country,
               currency = excluded.currency,
               is_activated = excluded.is_activated,
               updated_at = excluded.updated_at`
          )
          .bind(
            `emp_${existing.id.slice(0, 22)}`,
            existing.id,
            email || existing.email,
            nextName,
            nextBusinessName,
            nextPhone,
            nextCountry,
            nextCurrency,
            nextActivated,
            nowIso,
            nowIso
          )
          .run()
          .catch(() => {});
      } else if (nextRole === 'earner') {
        await db
          .prepare(
            `INSERT INTO earner_accounts (id, user_id, email, full_name, phone, country, currency, referral_code, referred_by, is_activated, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET
               full_name = excluded.full_name,
               phone = COALESCE(NULLIF(excluded.phone, ''), earner_accounts.phone),
               country = excluded.country,
               currency = excluded.currency,
               is_activated = excluded.is_activated,
               updated_at = excluded.updated_at`
          )
          .bind(
            `ern_${existing.id.slice(0, 22)}`,
            existing.id,
            email || existing.email,
            nextName,
            nextPhone,
            nextCountry,
            nextCurrency,
            existing.referral_code || `INT-${existing.id.slice(0, 6).toUpperCase()}`,
            existing.referred_by || referredBy,
            nextActivated,
            nowIso,
            nowIso
          )
          .run()
          .catch(() => {});
        await db
          .prepare(
            `INSERT INTO earners (id, user_id, email, full_name, phone, country, currency, referral_code, referred_by, is_activated, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET
               full_name = excluded.full_name,
               phone = COALESCE(NULLIF(excluded.phone, ''), earners.phone),
               country = excluded.country,
               currency = excluded.currency,
               is_activated = excluded.is_activated,
               updated_at = excluded.updated_at`
          )
          .bind(
            `ern_${existing.id.slice(0, 22)}`,
            existing.id,
            email || existing.email,
            nextName,
            nextPhone,
            nextCountry,
            nextCurrency,
            existing.referral_code || `INT-${existing.id.slice(0, 6).toUpperCase()}`,
            existing.referred_by || referredBy,
            nextActivated,
            nowIso,
            nowIso
          )
          .run()
          .catch(() => {});
      }

      await syncUserWallet(db, existing.id, undefined, nextWallet);
      if (body.location && typeof body.location === 'object') {
        await persistUserLocation(db, existing.id, body.location, {
          actorUserId: existing.id,
          actorEmail: email || existing.email,
          action: 'signup_location_verified',
          ipAddress: getClientIp(request),
        }).catch(() => {});
      }
      const updated = await db.prepare('SELECT * FROM users WHERE id = ?').bind(existing.id).first();
      return jsonRes({ success: true, user: updated, isAdmin: adminUser, created: false });
    }

    const displayName = incomingName || email.split('@')[0] || 'Member';
    const finalCountry = incomingCountry || 'NG';
    const finalCurrency = incomingCurrency || resolveCountryInfo(finalCountry).currency;
    const finalRole: 'earner' | 'employer' | 'creator' | 'admin' = adminUser
      ? 'admin'
      : requestedRole === 'employer'
        ? 'employer'
        : requestedRole === 'creator'
          ? 'creator'
          : 'earner';

    await ensureUserRecord(db, uid, email, displayName, incomingWallet || undefined, {
      role: finalRole,
      businessName: incomingBusinessName || undefined,
      phone: incomingPhone,
      country: finalCountry,
      currency: finalCurrency,
      referredBy: referredBy || undefined,
      emailVerified,
      isAdmin: adminUser,
    });

    if (body.location && typeof body.location === 'object') {
      await persistUserLocation(db, uid, body.location, {
        actorUserId: uid,
        actorEmail: email,
        action: 'signup_location_verified',
        ipAddress: getClientIp(request),
      }).catch(() => {});
    } else {
      await persistUserLocation(db, uid, { verification_method: 'pending', permission_status: 'pending' }, {
        actorUserId: uid,
        actorEmail: email,
        action: 'location_initialized_pending',
        ipAddress: getClientIp(request),
      }).catch(() => {});
    }

    const created = await db.prepare('SELECT * FROM users WHERE id = ?').bind(uid).first();
    return jsonRes({ success: true, user: created, isAdmin: adminUser, created: true });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to sync user profile.' }, 500);
  }
}

export async function handleConnectWallet(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authenticateRequest(request, env).catch(() => ({ success: false, user: null }));
    const body: any = await request.json().catch(() => ({}));
    const walletAddress = String(body.walletAddress || body.wallet_address || '').trim();
    const providerType = String(body.provider || 'metamask').trim().slice(0, 48);
    const chainId = Number(body.chainId || BSC_CHAIN_ID);
    const isDappBrowser = body.isDappBrowser ? 1 : 0;
    const userAgent = String(request.headers.get('User-Agent') || '').slice(0, 240);

    if (!isValidEvmAddress(walletAddress)) {
      return jsonRes({ success: false, error: 'Invalid BNB Smart Chain wallet address.' }, 400);
    }
    if (chainId !== BSC_CHAIN_ID) {
      return jsonRes(
        {
          success: false,
          error: `Wrong network selected (Chain ID ${chainId}). Switch wallet to BNB Smart Chain Mainnet (Chain ID ${BSC_CHAIN_ID}).`,
        },
        400
      );
    }

    await ensureDatabaseSchema(db);
    const normalized = walletAddress.toLowerCase();
    const nowIso = new Date().toISOString();
    const uid = auth.success && auth.user ? auth.user.uid : `wlt_${normalized.slice(2, 22)}`;
    const userEmail = auth.success && auth.user ? auth.user.email : `${normalized}@bsc.wallet`;
    const userName =
      auth.success && auth.user ? auth.user.name || '' : `BSC Wallet ${normalized.slice(0, 6)}...${normalized.slice(-4)}`;

    await ensureUserRecord(db, uid, userEmail, userName, normalized);

    if (auth.success && auth.user) {
      await db
        .prepare('UPDATE users SET wallet_address = ?, updated_at = ? WHERE id = ?')
        .bind(normalized, nowIso, auth.user.uid)
        .run();
      await syncUserWallet(db, auth.user.uid, undefined, normalized);
    }

    const connId = 'wcon_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
    await db
      .prepare(
        `UPDATE wallet_connections
         SET status = 'disconnected', disconnected_at = COALESCE(disconnected_at, ?), updated_at = ?
         WHERE LOWER(wallet_address) = ? AND status = 'connected'`
      )
      .bind(nowIso, nowIso, normalized)
      .run()
      .catch(() => {});

    await db
      .prepare(
        `INSERT INTO wallet_connections (
           id, user_id, wallet_address, provider, chain_id, network_name,
           status, is_dapp_browser, user_agent, connected_at, last_seen_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, 'BNB Smart Chain Mainnet', 'connected', ?, ?, ?, ?, ?)`
      )
      .bind(connId, uid, normalized, providerType, BSC_CHAIN_ID, isDappBrowser, userAgent, nowIso, nowIso, nowIso)
      .run()
      .catch(() => {});

    const [config, prices] = await Promise.all([
      getPlatformConfig(db, resolved),
      fetchLiveMarketPrices().catch(() => ({ bnbUsd: 0 })),
    ]);

    let onChainBnbBalance = 0;
    try {
      onChainBnbBalance = await fetchOnChainBnbBalance(config.rpcUrl, normalized);
    } catch {}

    const bnbUsd = Number((prices as any)?.bnbUsd || 0);
    await db
      .prepare(
        `INSERT INTO wallet_balances (
           id, user_id, wallet_address, chain_id, token_id, contract_address,
           symbol, decimals, balance, usd_value, bnb_value, source, updated_at
         ) VALUES (?, ?, ?, ?, 'tok_bnb_native_coin', 'native', 'BNB', 18, ?, ?, ?, 'bsc_rpc', ?)
         ON CONFLICT(wallet_address, contract_address) DO UPDATE SET
           user_id = COALESCE(excluded.user_id, wallet_balances.user_id),
           balance = excluded.balance,
           usd_value = excluded.usd_value,
           bnb_value = excluded.bnb_value,
           updated_at = excluded.updated_at`
      )
      .bind(
        'wbal_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14),
        uid,
        normalized,
        BSC_CHAIN_ID,
        onChainBnbBalance,
        bnbUsd > 0 ? Math.round(onChainBnbBalance * bnbUsd * 100) / 100 : 0,
        onChainBnbBalance,
        nowIso
      )
      .run()
      .catch(() => {});

    await recordSecurityLog(db, {
      userId: uid,
      userEmail: auth.success && auth.user ? auth.user.email : null,
      eventType: 'wallet_connected',
      severity: 'info',
      ipAddress: getClientIp(request),
      details: `Connected ${providerType} wallet ${normalized} on BSC Mainnet (on-chain: ${onChainBnbBalance} BNB)`,
    });

    return jsonRes({
      success: true,
      connectionId: connId,
      userId: uid,
      linkedAccount: Boolean(auth.success && auth.user),
      walletAddress: normalized,
      chainId: BSC_CHAIN_ID,
      provider: providerType,
      onChainBnbBalance,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to bind wallet address.' }, 500);
  }
}

export async function handleDisconnectWallet(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authenticateRequest(request, env).catch(() => ({ success: false, user: null }));
    const body: any = await request.json().catch(() => ({}));
    const walletAddress = String(body.walletAddress || body.wallet_address || '').trim().toLowerCase();

    await ensureDatabaseSchema(db);
    const nowIso = new Date().toISOString();

    if (isValidEvmAddress(walletAddress)) {
      await db
        .prepare(
          `UPDATE wallet_connections
           SET status = 'disconnected', disconnected_at = ?, updated_at = ?
           WHERE LOWER(wallet_address) = ? AND status = 'connected'`
        )
        .bind(nowIso, nowIso, walletAddress)
        .run();
    } else if (auth.success && auth.user) {
      await db
        .prepare(
          `UPDATE wallet_connections
           SET status = 'disconnected', disconnected_at = ?, updated_at = ?
           WHERE user_id = ? AND status = 'connected'`
        )
        .bind(nowIso, nowIso, auth.user.uid)
        .run();
    }

    return jsonRes({ success: true, disconnected: true, walletAddress: walletAddress || null });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to record wallet disconnection.' }, 500);
  }
}

export async function handleWalletBalance(request: Request, env: any, targetUserId?: string): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authenticateRequest(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const uid = targetUserId || auth.user.uid;
    if (uid !== auth.user.uid && !isAdminEmail(auth.user.email, resolved)) {
      return jsonRes({ success: false, error: 'Forbidden: cannot inspect another user wallet.' }, 403);
    }

    const data = await getWalletBalance(db, uid, uid === auth.user.uid ? auth.user.email : undefined);
    const url = new URL(request.url);
    let onChainBnbBalance: number | null = null;
    if (url.searchParams.get('onchain') === '1' && data.wallet_address) {
      try {
        const config = await getPlatformConfig(db, resolved);
        onChainBnbBalance = await fetchOnChainBnbBalance(config.rpcUrl, data.wallet_address);
      } catch {}
    }

    const userRow: any = await db
      .prepare('SELECT role, business_name, pending_balance, locked_budget_balance, is_activated, country, currency FROM users WHERE id = ?')
      .bind(data.user_id)
      .first()
      .catch(() => null);

    let liveFx: any = null;
    try {
      const snap = await getLiveFxSnapshot(db);
      const cur = String(userRow?.currency || 'NGN').toUpperCase();
      liveFx = {
        bnbUsd: snap.bnbUsd,
        bnbNgn: snap.bnbNgn,
        userCurrency: cur,
        ngnToUserRate: snap.rates[cur] || 1,
        source: snap.source,
      };
    } catch {}

    const pendingBal = roundBnb(Number(userRow?.pending_balance || 0));
    const lockedBal = roundBnb(Number(userRow?.locked_budget_balance || 0));

    return jsonRes({
      success: true,
      ...data,
      role: userRow?.role || 'earner',
      business_name: userRow?.business_name || null,
      available_balance: data.bnb_balance,
      pending_balance: pendingBal,
      locked_budget_balance: lockedBal,
      total_balance: roundBnb(data.bnb_balance + pendingBal + lockedBal),
      is_activated: Number(userRow?.is_activated || 0) === 1,
      country: userRow?.country || 'NG',
      user_currency: userRow?.currency || 'NGN',
      liveFx,
      onChainBnbBalance,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to fetch BNB wallet balance.' }, 500);
  }
}

export async function handleWalletTransactions(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authenticateRequest(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const result = await getWalletTransactions(db, auth.user.uid, auth.user.email);
    const receiptsRes = await db
      .prepare('SELECT * FROM payment_receipts WHERE user_id = ? ORDER BY created_at DESC LIMIT 100')
      .bind(result.user_id || auth.user.uid)
      .all()
      .catch(() => ({ results: [] }));
    return jsonRes({ success: true, ...result, receipts: receiptsRes?.results || [] });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load wallet transactions.' }, 500);
  }
}

export async function handleDepositPending(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authenticateRequest(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const body: any = await request.json().catch(() => ({}));
    const txHash = String(body.txHash || body.tx_hash || '').trim();
    const amountBnb = roundBnb(Number(body.amountBnb || body.amount || 0));
    const fromAddress = body.fromAddress && isValidEvmAddress(body.fromAddress)
      ? String(body.fromAddress).trim().toLowerCase()
      : null;

    if (!isValidTxHash(txHash)) {
      return jsonRes({ success: false, error: 'Valid BNB transaction hash (0x + 64 hex chars) is required.' }, 400);
    }
    if (!Number.isFinite(amountBnb) || amountBnb <= 0) {
      return jsonRes({ success: false, error: 'Deposit BNB amount must be greater than 0.' }, 400);
    }

    const config = await getPlatformConfig(db, resolved);
    const normalizedHash = txHash.toLowerCase();
    const existing: any = await db
      .prepare('SELECT id, user_id, status FROM deposits WHERE LOWER(tx_hash) = ?')
      .bind(normalizedHash)
      .first()
      .catch(() => null);

    if (existing) {
      return jsonRes({
        success: true,
        alreadyRecorded: true,
        deposit: existing,
      });
    }

    const nowIso = new Date().toISOString();
    const depId = 'dep_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const reference = `BNBDEP-${Date.now()}-${normalizedHash.slice(2, 8).toUpperCase()}`;

    await db
      .prepare(
        `INSERT INTO deposits (id, user_id, tx_hash, from_address, to_address, email, user_email, user_name, amount, gross_amount, platform_fee, fee, net_amount, transaction_type, currency, chain_id, block_number, confirmations, reference, payment_method, status, payment_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'bnb_deposit', 'BNB', ?, 0, 0, ?, 'bnb_onchain', 'pending', 'pending', ?, ?)`
      )
      .bind(
        depId,
        auth.user.uid,
        normalizedHash,
        fromAddress,
        config.receivingWallet ? config.receivingWallet.toLowerCase() : null,
        auth.user.email,
        auth.user.email,
        auth.user.name || 'Trader',
        amountBnb,
        amountBnb,
        amountBnb,
        config.chainId,
        reference,
        nowIso,
        nowIso
      )
      .run();

    const deposit = await db.prepare('SELECT * FROM deposits WHERE id = ?').bind(depId).first().catch(() => null);
    return jsonRes({ success: true, deposit, depositStatus: 'Pending' });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Could not record pending deposit.' }, 500);
  }
}

export async function handleDepositVerify(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authenticateRequest(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const rl = checkRateLimit(`dep_ver:${auth.user.uid}:${getClientIp(request)}`, 20, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Too many verification requests. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const body: any = await request.json().catch(() => ({}));
    const txHash = String(body.txHash || body.tx_hash || '').trim();
    const expectedFrom = body.fromAddress ? String(body.fromAddress).trim() : null;
    const minValueBnb = Number(body.expectedAmountBnb || 0) > 0 ? Number(body.expectedAmountBnb) : 0;

    if (!isValidTxHash(txHash)) {
      return jsonRes({ success: false, error: 'Valid BNB transaction hash (0x + 64 hex chars) is required.' }, 400);
    }

    const config = await getPlatformConfig(db, resolved);
    if (!isValidEvmAddress(config.receivingWallet)) {
      return jsonRes({
        success: false,
        error: 'Platform BNB receiving wallet address is not configured yet. Contact Admin to set BNB_RECEIVING_WALLET.',
      }, 503);
    }

    const normalizedHash = txHash.toLowerCase();
    const [existingDep, existingTx, existingOrd] = await Promise.all([
      db.prepare('SELECT * FROM deposits WHERE LOWER(tx_hash) = ?').bind(normalizedHash).first().catch(() => null),
      db.prepare('SELECT id, user_id, status FROM transactions WHERE LOWER(tx_hash) = ?').bind(normalizedHash).first().catch(() => null),
      db.prepare('SELECT id, user_id, status FROM marketplace_orders WHERE LOWER(tx_hash) = ?').bind(normalizedHash).first().catch(() => null),
    ]);

    const depAlreadySettled =
      existingDep &&
      ['completed', 'verified', 'approved', 'paid', 'success'].includes(String(existingDep.status || '').toLowerCase());

    if (depAlreadySettled || existingTx || existingOrd) {
      await recordSecurityLog(db, {
        userId: auth.user.uid,
        userEmail: auth.user.email,
        eventType: 'duplicate_tx_replay_blocked',
        severity: 'warning',
        ipAddress: getClientIp(request),
        txHash: normalizedHash,
        details: `Blocked duplicate transaction submission for tx ${normalizedHash}`,
      });
      return jsonRes({ success: false, error: 'This BNB transaction hash has already been verified and credited.' }, 409);
    }

    if (existingDep && existingDep.user_id !== auth.user.uid) {
      return jsonRes({ success: false, error: 'This transaction hash is linked to a different account.' }, 409);
    }

    const verification = await verifyBnbTransaction({
      rpcUrl: config.rpcUrl,
      txHash: normalizedHash,
      expectedChainId: config.chainId,
      expectedTo: config.receivingWallet,
      expectedFrom: expectedFrom && isValidEvmAddress(expectedFrom) ? expectedFrom : null,
      minValueBnb,
      requiredConfirmations: config.requiredConfirmations,
    });

    const nowIso = new Date().toISOString();

    if (!verification.valid) {
      const errMsg = verification.error || 'BNB transaction verification failed.';
      const isPendingOnChain =
        errMsg.toLowerCase().includes('pending confirmation') ||
        errMsg.toLowerCase().includes('confirmation(s);') ||
        errMsg.toLowerCase().includes('not found on bnb smart chain');

      if (isPendingOnChain) {
        const pendingDepId = existingDep?.id || 'dep_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
        const pendingRef = existingDep?.reference || `BNBDEP-${Date.now()}-${normalizedHash.slice(2, 8).toUpperCase()}`;
        const pendingVal = verification.valueBnb > 0 ? verification.valueBnb : roundBnb(Number(existingDep?.amount || minValueBnb || 0));

        await db
          .prepare(
            `INSERT INTO deposits (id, user_id, tx_hash, from_address, to_address, email, user_email, user_name, amount, gross_amount, platform_fee, fee, net_amount, transaction_type, currency, chain_id, block_number, confirmations, reference, payment_method, status, payment_status, failure_reason, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'bnb_deposit', 'BNB', ?, ?, ?, ?, 'bnb_onchain', 'pending', 'pending', NULL, ?, ?)
             ON CONFLICT(tx_hash) DO UPDATE SET
               block_number = excluded.block_number,
               confirmations = excluded.confirmations,
               status = 'pending',
               payment_status = 'pending',
               failure_reason = NULL,
               updated_at = excluded.updated_at`
          )
          .bind(
            pendingDepId,
            auth.user.uid,
            normalizedHash,
            verification.from || existingDep?.from_address || expectedFrom || null,
            verification.to || config.receivingWallet.toLowerCase(),
            auth.user.email,
            auth.user.email,
            auth.user.name || 'Trader',
            pendingVal,
            pendingVal,
            pendingVal,
            verification.chainId || config.chainId,
            verification.blockNumber || 0,
            verification.confirmations || 0,
            pendingRef,
            nowIso,
            nowIso
          )
          .run()
          .catch(() => {});

        return jsonRes({
          success: false,
          pending: true,
          depositStatus: 'Pending',
          error: errMsg,
          verification,
        }, 202);
      }

      // Deterministic failure (reverted 0x0, wrong recipient, mismatch, insufficient value)
      const failDepId = existingDep?.id || 'dep_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      const failRef = existingDep?.reference || `BNBDEP-${Date.now()}-${normalizedHash.slice(2, 8).toUpperCase()}`;
      const failVal = verification.valueBnb > 0 ? verification.valueBnb : roundBnb(Number(existingDep?.amount || minValueBnb || 0));

      await db
        .prepare(
          `INSERT INTO deposits (id, user_id, tx_hash, from_address, to_address, email, user_email, user_name, amount, gross_amount, platform_fee, fee, net_amount, transaction_type, currency, chain_id, block_number, confirmations, reference, payment_method, status, payment_status, failure_reason, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'bnb_deposit', 'BNB', ?, ?, ?, ?, 'bnb_onchain', 'failed', 'failed', ?, ?, ?)
           ON CONFLICT(tx_hash) DO UPDATE SET
             from_address = COALESCE(excluded.from_address, deposits.from_address),
             to_address = COALESCE(excluded.to_address, deposits.to_address),
             block_number = excluded.block_number,
             confirmations = excluded.confirmations,
             status = 'failed',
             payment_status = 'failed',
             failure_reason = excluded.failure_reason,
             updated_at = excluded.updated_at`
        )
        .bind(
          failDepId,
          auth.user.uid,
          normalizedHash,
          verification.from || existingDep?.from_address || expectedFrom || null,
          verification.to || config.receivingWallet.toLowerCase(),
          auth.user.email,
          auth.user.email,
          auth.user.name || 'Trader',
          failVal,
          failVal,
          failVal,
          verification.chainId || config.chainId,
          verification.blockNumber || 0,
          verification.confirmations || 0,
          failRef,
          errMsg,
          nowIso,
          nowIso
        )
        .run()
        .catch(() => {});

      await recordSecurityLog(db, {
        userId: auth.user.uid,
        userEmail: auth.user.email,
        eventType: 'deposit_verification_failed',
        severity: 'warning',
        ipAddress: getClientIp(request),
        txHash: normalizedHash,
        details: errMsg,
      });

      return jsonRes({
        success: false,
        failed: true,
        depositStatus: 'Failed',
        error: errMsg,
        verification,
      }, 400);
    }

    if (verification.valueBnb <= 0) {
      return jsonRes({ success: false, failed: true, depositStatus: 'Failed', error: 'Verified transaction transferred 0 BNB.' }, 400);
    }

    // Wallet funding deposits credit 100% of verified BNB so the 30% platform commission
    // applies cleanly at spend/payout time (activations, tasks, coin creation, marketplace, withdrawals)
    // and is NEVER deducted twice.
    const breakdown = calculateFeeBreakdown(verification.valueBnb, 0);
    const depId = existingDep?.id || 'dep_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const txId = 'tx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const wtxId = 'wtx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const reference = existingDep?.reference || `BNBDEP-${Date.now()}-${normalizedHash.slice(2, 8).toUpperCase()}`;

    await db.batch([
      db
        .prepare(
          `INSERT INTO deposits (id, user_id, transaction_id, tx_hash, from_address, to_address, email, user_email, user_name, amount, gross_amount, platform_fee, fee, net_amount, transaction_type, currency, chain_id, block_number, confirmations, reference, payment_method, status, payment_status, failure_reason, verified_at, created_at, completed_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'bnb_deposit', 'BNB', ?, ?, ?, ?, 'bnb_onchain', 'completed', 'verified', NULL, ?, ?, ?, ?)
           ON CONFLICT(tx_hash) DO UPDATE SET
             transaction_id = excluded.transaction_id,
             from_address = excluded.from_address,
             to_address = excluded.to_address,
             amount = excluded.amount,
             gross_amount = excluded.gross_amount,
             net_amount = excluded.net_amount,
             block_number = excluded.block_number,
             confirmations = excluded.confirmations,
             status = 'completed',
             payment_status = 'verified',
             failure_reason = NULL,
             verified_at = excluded.verified_at,
             completed_at = excluded.completed_at,
             updated_at = excluded.updated_at`
        )
        .bind(
          depId,
          auth.user.uid,
          txId,
          normalizedHash,
          verification.from,
          verification.to,
          auth.user.email,
          auth.user.email,
          auth.user.name || 'Trader',
          breakdown.grossAmount,
          breakdown.grossAmount,
          0,
          0,
          breakdown.netAmount,
          verification.chainId,
          verification.blockNumber,
          verification.confirmations,
          reference,
          nowIso,
          existingDep?.created_at || nowIso,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO transactions (id, reference, tx_hash, user_id, email, amount, gross_amount, fee_amount, platform_fee, fee, net_amount, currency, chain_id, payment_gateway, payment_method, description, status, transaction_type, created_at, completed_at, verified_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, 'BNB', ?, 'bnb_chain', 'bnb_onchain', ?, 'completed', 'bnb_deposit', ?, ?, ?)`
        )
        .bind(
          txId,
          reference,
          normalizedHash,
          auth.user.uid,
          auth.user.email,
          breakdown.grossAmount,
          breakdown.grossAmount,
          breakdown.netAmount,
          verification.chainId,
          `Verified BSC Mainnet deposit ${breakdown.grossAmount} BNB (100% credited to available wallet balance)`,
          nowIso,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO wallet_transactions (id, user_id, reference, tx_hash, amount, gross_amount, fee_amount, platform_fee, net_amount, type, transaction_type, description, status, created_at, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, 'bnb_deposit', 'bnb_deposit', ?, 'Completed', ?, ?)`
        )
        .bind(
          wtxId,
          auth.user.uid,
          reference,
          normalizedHash,
          breakdown.grossAmount,
          breakdown.grossAmount,
          breakdown.netAmount,
          `BNB Deposit verified on BSC Mainnet (${verification.confirmations} confs) — Credited ${breakdown.netAmount} BNB`,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `UPDATE users
           SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
               balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
               total_deposited = ROUND(COALESCE(total_deposited, 0) + ?, 8),
               wallet_address = COALESCE(wallet_address, ?),
               updated_at = ?
           WHERE id = ?`
        )
        .bind(
          breakdown.netAmount,
          breakdown.netAmount,
          breakdown.grossAmount,
          verification.from,
          nowIso,
          auth.user.uid
        ),
    ]);

    const updatedUser: any = await db.prepare('SELECT bnb_balance, balance, wallet_address FROM users WHERE id = ?').bind(auth.user.uid).first();
    const nextBalance = roundBnb(Number(updatedUser?.bnb_balance ?? updatedUser?.balance ?? breakdown.netAmount));
    await syncUserWallet(db, auth.user.uid, nextBalance, updatedUser?.wallet_address);

    const receipt = await createPaymentReceipt(db, {
      userId: auth.user.uid,
      userEmail: auth.user.email,
      transactionType: 'bnb_deposit',
      reference,
      txHash: normalizedHash,
      paymentMethod: 'bnb_smart_chain',
      grossAmount: breakdown.grossAmount,
      commissionAmount: 0,
      netAmount: breakdown.netAmount,
      description: `Verified BSC Mainnet deposit of ${breakdown.grossAmount} BNB`,
    });

    await writeAuditLog(db, {
      actorUserId: auth.user.uid,
      actorEmail: auth.user.email,
      action: 'bnb_deposit_verified',
      entityType: 'deposit',
      entityId: depId,
      ipAddress: getClientIp(request),
      txHash: normalizedHash,
      details: `Verified BSC deposit ${breakdown.grossAmount} BNB from ${verification.from} (${verification.confirmations} confs)`,
    });

    await createNotification(
      db,
      auth.user.uid,
      'BNB Deposit Verified & Credited',
      `${breakdown.grossAmount} BNB confirmed on BNB Smart Chain Mainnet and added to your available wallet balance.`,
      'deposit'
    );

    return jsonRes({
      success: true,
      depositStatus: 'Successful',
      deposit: {
        id: depId,
        reference,
        tx_hash: normalizedHash,
        gross_amount: breakdown.grossAmount,
        platform_fee: 0,
        net_amount: breakdown.netAmount,
        confirmations: verification.confirmations,
        block_number: verification.blockNumber,
        from_address: verification.from,
        to_address: verification.to,
        status: 'completed',
      },
      receipt,
      balance: nextBalance,
      bnb_balance: nextBalance,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'BNB deposit verification failed.' }, 500);
  }
}

export async function handleWithdrawRequest(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authenticateRequest(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const rl = checkRateLimit(`wdr_req:${auth.user.uid}:${getClientIp(request)}`, 10, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    const body: any = await request.json().catch(() => ({}));
    const result = await createWithdrawalRequest(db, auth.user.uid, {
      amount: Number(body.amount),
      destinationAddress: body.destinationAddress || body.destination_address || body.walletAddress || body.accountNumber,
      reference: body.reference,
      ipAddress: getClientIp(request),
    });

    if (result.success && result.withdrawal) {
      await createPaymentReceipt(db, {
        userId: auth.user.uid,
        userEmail: auth.user.email,
        transactionType: 'bnb_withdrawal',
        reference: result.withdrawal.reference,
        paymentMethod: 'bnb_smart_chain',
        grossAmount: Number(result.gross_amount || 0),
        commissionAmount: Number(result.platform_fee || 0),
        netAmount: Number(result.net_amount || 0),
        status: 'Pending',
        description: `Withdrawal request (${result.gross_amount} BNB gross, ${PLATFORM_FEE_PERCENT}% commission = ${result.platform_fee} BNB, Net = ${result.net_amount} BNB)`,
      });
    }

    return jsonRes(result, result.status);
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Withdrawal request failed.' }, 500);
  }
}

export async function handleResolvePhoneLogin(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const rl = checkRateLimit(`phone_login:${getClientIp(request)}`, 10, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Too many sign-in attempts. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const rawPhone = String(body.phone || body.identifier || '').trim();
    const password = String(body.password || '');

    if (!rawPhone || !password) {
      return jsonRes({ success: false, error: 'Phone number and password are required.' }, 400);
    }

    const digitsOnly = rawPhone.replace(/[^\d+]/g, '');
    const userRow: any = await db
      .prepare('SELECT email FROM users WHERE phone = ? OR REPLACE(REPLACE(phone, \' \', \'\'), \'-\', \'\') = ? LIMIT 1')
      .bind(rawPhone, digitsOnly)
      .first()
      .catch(() => null);

    if (!userRow?.email) {
      return jsonRes({ success: false, error: 'Invalid phone number or password.' }, 401);
    }

    const procEnv = typeof process !== 'undefined' ? process.env : {};
    const firebaseApiKey = String(
      resolved.VITE_FIREBASE_API_KEY ||
        resolved.FIREBASE_API_KEY ||
        procEnv.VITE_FIREBASE_API_KEY ||
        ''
    ).trim();

    if (firebaseApiKey) {
      const verifyRes = await fetchWithTimeout(
        `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(firebaseApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: userRow.email,
            password,
            returnSecureToken: false,
          }),
        },
        7000
      );
      if (!verifyRes.ok) {
        return jsonRes({ success: false, error: 'Invalid phone number or password.' }, 401);
      }
    }

    return jsonRes({ success: true, email: userRow.email });
  } catch {
    return jsonRes({ success: false, error: 'Phone sign-in failed.' }, 500);
  }
}
