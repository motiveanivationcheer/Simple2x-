import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getLocalDb } from './localDb';
import { resolveServerEnv, ensureDatabaseSchema } from '../lib/database';
import { verifyFirebaseToken } from './auth';
import {
  handlePublicConfig,
  handleUserSync,
  handleConnectWallet,
  handleDisconnectWallet,
  handleWalletBalance,
  handleWalletTransactions,
  handleDepositVerify,
  handleDepositPending,
  handleWithdrawRequest,
  handleResolvePhoneLogin,
} from './bnbApiHandler';
import { handleDbHealth } from './healthHandler';
import {
  handleFxRates,
  handleActivationQuote,
  handleActivationVerify,
} from './activationHandler';
import {
  handleListTasks,
  handleCreateTask,
  handleStartTask,
  handleSubmitTaskProof,
  handleReviewTaskSubmission,
} from './taskHandler';
import {
  handleListTokens,
  handleTokenDetail,
  handleQuoteToken,
  handlePendingTrade,
  handleBuyToken,
  handleSellToken,
  handleToggleWatchlist,
  handleDiscoverToken,
  handleWalletTokenBalances,
  handleSwapTokens,
} from './marketplaceHandler';
import {
  handleListCoins,
  handlePrepareCoin,
  handleVerifyCoinDeployment,
} from './coinHandler';
import {
  handleAdminOverview,
  handleAdminWithdrawalAction,
  handleAdminTokens,
  handleAdminCoinsReview,
  handleAdminConfig,
  handleAdminUserStatus,
  handleAdminTaskAction,
  handleAdminSubmissionReview,
  handleAdminAdultModeration,
} from './adminHandler';
import {
  handleSignCloudinaryUpload,
  handleRecordCloudinaryImage,
  handleDeleteCloudinaryImage,
  handleListCloudinaryImages,
  handleReviewCloudinaryImage,
} from './cloudinaryProcessor';
import { handleImageUpload, handleGetImage } from './imageProxy';
import {
  handleListEnquiries,
  handleCreateEnquiry,
  handleAdminEnquiryUpdate,
} from './enquiryHandler';
import {
  handleListAdultListings,
  handleAdultSellerDashboard,
  handleApplyAdultSeller,
  handleCreatePerformerVerification,
  handleCreateConsentRecord,
  handleUploadAdultMedia,
  handleCreateAdultListing,
  handlePurchaseAdultVideo,
  handleStreamAdultVideo,
  handleReportAdultContent,
} from './adultMarketplaceHandler';
import {
  handleReverseGeocode,
  handleGetMyLocation,
  handleVerifyOrUpdateLocation,
  handleRevokeLocation,
  handleAdminLocations,
} from './locationHandler';
import {
  handleMultichainNetworks,
  handleMultichainTokens,
  handleMultichainDiscover,
  handleMultichainBalances,
  handleMultichainChart,
  handleMultichainQuote,
  handleMultichainSimulate,
  handleMultichainSubmitTx,
  handleMultichainVerifyTx,
  handleMultichainTxHistory,
  handleVerifyWalletOwnership,
} from './multichainHandler';
import {
  handlePublicV1Networks,
  handlePublicV1Tokens,
  handlePublicV1TokenDetail,
  handlePublicV1Quote,
} from './developerHandler';
import {
  handleAdminMultichainOverview,
  handleAdminMultichainNetworkUpdate,
  handleAdminMultichainTokenAction,
  handleAdminTreasuryGet,
  handleAdminTreasuryUpdate,
  handleAdminThirdwebStatus,
  handleAdminThirdwebSubmitTx,
  handleAdminThirdwebTxStatus,
} from './adminMultichainHandler';
import {
  handleCryptoTaskOptions,
  handleCreateCryptoTask,
  handleFundCryptoTask,
  handleCryptoWithdrawalRequest,
  handleVerifyCryptoPayout,
  handleCryptoTaskDashboard,
  handleAdminCryptoTasksOverview,
} from './cryptoTaskHandler';

function createLocalD1Adapter(sqliteDb: ReturnType<typeof getLocalDb>) {
  const wrapStmt = (sql: string, boundParams: any[] = []) => ({
    sql,
    boundParams,
    bind(...args: any[]) {
      return wrapStmt(sql, args);
    },
    async first() {
      return sqliteDb.prepare(sql).get(...boundParams) ?? null;
    },
    async all() {
      const results = sqliteDb.prepare(sql).all(...boundParams);
      return { results: results || [], success: true };
    },
    async run() {
      const info = sqliteDb.prepare(sql).run(...boundParams);
      return { success: true, meta: { changes: Number(info?.changes ?? 0) } };
    },
  });

  return {
    prepare(sql: string) {
      return wrapStmt(sql);
    },
    async batch(stmts: any[]) {
      const results = [];
      sqliteDb.exec('BEGIN');
      try {
        for (const s of stmts) {
          results.push(await s.run());
        }
        sqliteDb.exec('COMMIT');
        return results;
      } catch (err) {
        sqliteDb.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

async function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function nodeToWebRequest(req: IncomingMessage, urlPath: string): Promise<Request> {
  const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
  const host = req.headers.host || 'localhost:3000';
  const fullUrl = `${proto}://${host}${urlPath}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) headers.set(k, v.join(', '));
    else if (typeof v === 'string') headers.set(k, v);
  }
  const method = (req.method || 'GET').toUpperCase();
  let body: BodyInit | undefined;
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const buf = await readRawBody(req);
    if (buf.length > 0) body = new Uint8Array(buf);
  }
  return new Request(fullUrl, { method, headers, body });
}

async function sendWebResponse(res: ServerResponse, webRes: Response) {
  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() !== 'transfer-encoding') {
      res.setHeader(key, value);
    }
  });
  const ab = await webRes.arrayBuffer();
  res.end(Buffer.from(ab));
}

function jsonOut(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    },
  });
}

async function dispatchApi(request: Request, env: any): Promise<Response | null> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, Range, X-API-Key',
      },
    });
  }

  if (pathname === '/api/health/db' && method === 'GET') return handleDbHealth(request, env);
  if (pathname === '/api/config/public' && method === 'GET') return handlePublicConfig(request, env);
  if (pathname === '/api/fx/rates' && method === 'GET') return handleFxRates(request, env);
  if (pathname === '/api/activation/quote' && method === 'GET') return handleActivationQuote(request, env);
  if (pathname === '/api/activation/verify' && method === 'POST') return handleActivationVerify(request, env);
  if (pathname === '/api/auth/resolve-identifier' && method === 'POST') return handleResolvePhoneLogin(request, env);
  if (pathname === '/api/users/sync' && method === 'POST') return handleUserSync(request, env);

  if (pathname === '/api/tasks' && method === 'GET') return handleListTasks(request, env);
  if (pathname === '/api/tasks/create' && method === 'POST') return handleCreateTask(request, env);
  if (pathname === '/api/tasks/start' && method === 'POST') return handleStartTask(request, env);
  if (pathname === '/api/tasks/submit' && method === 'POST') return handleSubmitTaskProof(request, env);
  if (pathname === '/api/tasks/review' && method === 'POST') return handleReviewTaskSubmission(request, env);
  if (pathname === '/api/tasks/crypto/options' && method === 'GET') return handleCryptoTaskOptions(request, env);
  if (pathname === '/api/tasks/crypto/create' && method === 'POST') return handleCreateCryptoTask(request, env);
  if (pathname === '/api/tasks/crypto/fund' && method === 'POST') return handleFundCryptoTask(request, env);
  if (pathname === '/api/tasks/crypto/withdraw' && method === 'POST') return handleCryptoWithdrawalRequest(request, env);
  if (pathname === '/api/tasks/crypto/verify-payout' && method === 'POST') return handleVerifyCryptoPayout(request, env);
  if (pathname === '/api/tasks/crypto/dashboard' && method === 'GET') return handleCryptoTaskDashboard(request, env);

  if (pathname === '/api/users/avatar' && method === 'POST') {
    const auth = await verifyFirebaseToken(request.headers.get('Authorization'), env.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: true,
    });
    if (!auth.success || !auth.user) return jsonOut({ success: false, error: auth.error }, 401);
    const body: any = await request.json().catch(() => ({}));
    const avatarUrl = String(body.avatar_url || '').trim();
    if (!avatarUrl || (!avatarUrl.startsWith('https://') && !avatarUrl.startsWith('/api/image/'))) {
      return jsonOut({ success: false, error: 'Valid image URL required.' }, 400);
    }
    await ensureDatabaseSchema(env.DB);
    await env.DB.prepare('UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?')
      .bind(avatarUrl, new Date().toISOString(), auth.user.uid)
      .run();
    const updated = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(auth.user.uid).first();
    return jsonOut({ success: true, user: updated });
  }

  if (pathname === '/api/wallet/connect' && method === 'POST') return handleConnectWallet(request, env);
  if (pathname === '/api/wallet/disconnect' && method === 'POST') return handleDisconnectWallet(request, env);
  if (pathname === '/api/wallet/balance' && method === 'GET') return handleWalletBalance(request, env);
  if (pathname === '/api/wallet/transactions' && method === 'GET') return handleWalletTransactions(request, env);
  if (pathname === '/api/wallet/deposit/pending' && method === 'POST') return handleDepositPending(request, env);
  if (pathname === '/api/wallet/deposit/verify' && method === 'POST') return handleDepositVerify(request, env);
  if (pathname === '/api/wallet/withdraw' && method === 'POST') return handleWithdrawRequest(request, env);
  if (pathname.startsWith('/api/wallet/') && method === 'GET') {
    const uid = decodeURIComponent(pathname.slice('/api/wallet/'.length));
    return handleWalletBalance(request, env, uid);
  }

  if (pathname === '/api/tokens' && method === 'GET') return handleListTokens(request, env);
  if (pathname === '/api/tokens/discover' && method === 'POST') return handleDiscoverToken(request, env);
  if (pathname === '/api/tokens/balances' && (method === 'GET' || method === 'POST')) return handleWalletTokenBalances(request, env);
  if (pathname === '/api/tokens/quote' && method === 'POST') return handleQuoteToken(request, env);
  if (pathname === '/api/tokens/pending' && method === 'POST') return handlePendingTrade(request, env);
  if (pathname === '/api/tokens/buy' && method === 'POST') return handleBuyToken(request, env);
  if (pathname === '/api/tokens/sell' && method === 'POST') return handleSellToken(request, env);
  if (pathname === '/api/tokens/swap' && method === 'POST') return handleSwapTokens(request, env);
  if (pathname === '/api/tokens/watchlist' && method === 'POST') return handleToggleWatchlist(request, env);
  if (pathname.startsWith('/api/tokens/') && method === 'GET') {
    const tokenKey = pathname.slice('/api/tokens/'.length);
    return handleTokenDetail(request, env, tokenKey);
  }

  if (pathname === '/api/coins' && method === 'GET') return handleListCoins(request, env);
  if (pathname === '/api/coins/prepare' && method === 'POST') return handlePrepareCoin(request, env);
  if (pathname === '/api/coins/verify-deployment' && method === 'POST') return handleVerifyCoinDeployment(request, env);

  if ((pathname === '/api/admin/overview' || pathname === '/api/admin/platform-earnings') && method === 'GET') {
    return handleAdminOverview(request, env);
  }
  if (pathname === '/api/admin/withdrawals/approve' && method === 'POST') {
    return handleAdminWithdrawalAction(request, env, 'approve');
  }
  if (pathname === '/api/admin/withdrawals/reject' && method === 'POST') {
    return handleAdminWithdrawalAction(request, env, 'reject');
  }
  if (pathname === '/api/admin/tokens' && method === 'POST') return handleAdminTokens(request, env);
  if (pathname === '/api/admin/coins/review' && method === 'POST') return handleAdminCoinsReview(request, env);
  if (pathname === '/api/admin/config' && method === 'POST') return handleAdminConfig(request, env);
  if (pathname === '/api/admin/users/status' && method === 'POST') return handleAdminUserStatus(request, env);
  if (pathname === '/api/admin/tasks' && method === 'POST') return handleAdminTaskAction(request, env);
  if (pathname === '/api/admin/submissions/review' && method === 'POST') return handleAdminSubmissionReview(request, env);

  if (pathname === '/api/notifications') {
    const auth = await verifyFirebaseToken(request.headers.get('Authorization'), env.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: true,
    });
    if (!auth.success || !auth.user) return jsonOut({ success: false, error: auth.error }, 401);
    await ensureDatabaseSchema(env.DB);
    if (method === 'GET') {
      const rows = await env.DB.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
        .bind(auth.user.uid)
        .all();
      const notifications = rows?.results || [];
      return jsonOut({
        success: true,
        notifications,
        unreadCount: notifications.filter((n: any) => Number(n.is_read) === 0).length,
      });
    }
    if (method === 'POST') {
      const body: any = await request.json().catch(() => ({}));
      const id = String(body.id || body.notificationId || '').trim();
      if (id) {
        await env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
          .bind(id, auth.user.uid)
          .run();
      } else {
        await env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').bind(auth.user.uid).run();
      }
      return jsonOut({ success: true });
    }
  }

  if (pathname === '/api/image/upload' && method === 'POST') return handleImageUpload(request, env);
  if (pathname.startsWith('/api/image/') && method === 'GET') {
    return handleGetImage(request, env, pathname.slice('/api/image/'.length));
  }
  if (pathname === '/api/cloudinary/sign' && method === 'POST') return handleSignCloudinaryUpload(request, env);
  if (pathname === '/api/cloudinary/record' && method === 'POST') return handleRecordCloudinaryImage(request, env);
  if (pathname === '/api/cloudinary/delete' && method === 'POST') return handleDeleteCloudinaryImage(request, env);
  if (pathname === '/api/cloudinary/images' && method === 'GET') return handleListCloudinaryImages(request, env);
  if (pathname === '/api/cloudinary/review' && method === 'POST') return handleReviewCloudinaryImage(request, env);

  if ((pathname === '/api/enquiries' || pathname === '/api/enquiries/') && method === 'GET') {
    return handleListEnquiries(request, env);
  }
  if ((pathname === '/api/enquiries' || pathname === '/api/enquiries/') && method === 'POST') {
    return handleCreateEnquiry(request, env);
  }
  if (pathname === '/api/admin/enquiries' && method === 'POST') return handleAdminEnquiryUpdate(request, env);
  if (pathname === '/api/admin/adult-moderation' && method === 'POST') {
    return handleAdminAdultModeration(request, env);
  }

  if (pathname === '/api/adult/listings' && method === 'GET') return handleListAdultListings(request, env);
  if (pathname === '/api/adult/seller/dashboard' && method === 'GET') return handleAdultSellerDashboard(request, env);
  if (pathname === '/api/adult/seller/apply' && method === 'POST') return handleApplyAdultSeller(request, env);
  if (pathname === '/api/adult/seller/performer' && method === 'POST') {
    return handleCreatePerformerVerification(request, env);
  }
  if (pathname === '/api/adult/seller/consent' && method === 'POST') return handleCreateConsentRecord(request, env);
  if (pathname === '/api/adult/seller/listings' && method === 'POST') return handleCreateAdultListing(request, env);
  if (pathname === '/api/adult/media/upload' && method === 'POST') return handleUploadAdultMedia(request, env);
  if (pathname === '/api/adult/videos/purchase' && method === 'POST') return handlePurchaseAdultVideo(request, env);
  if (pathname === '/api/adult/videos/report' && method === 'POST') return handleReportAdultContent(request, env);
  if (pathname.startsWith('/api/adult/videos/stream/') && method === 'GET') {
    return handleStreamAdultVideo(request, env, pathname.slice('/api/adult/videos/stream/'.length));
  }

  if (pathname === '/api/location/reverse-geocode' && method === 'POST') return handleReverseGeocode(request, env);
  if (pathname === '/api/location/me' && method === 'GET') return handleGetMyLocation(request, env);
  if (pathname === '/api/location/verify' && method === 'POST') return handleVerifyOrUpdateLocation(request, env);
  if (pathname === '/api/location/revoke' && method === 'POST') return handleRevokeLocation(request, env);
  if (pathname === '/api/admin/locations' && method === 'GET') return handleAdminLocations(request, env);

  // Multichain Trading API
  if (pathname === '/api/multichain/networks' && method === 'GET') return handleMultichainNetworks(request, env);
  if (pathname === '/api/multichain/tokens' && method === 'GET') return handleMultichainTokens(request, env);
  if (pathname === '/api/multichain/discover' && method === 'POST') return handleMultichainDiscover(request, env);
  if (pathname === '/api/multichain/balances' && method === 'GET') return handleMultichainBalances(request, env);
  if (pathname === '/api/multichain/chart' && method === 'GET') return handleMultichainChart(request, env);
  if ((pathname === '/api/multichain/quote' || pathname === '/api/multichain/cross-chain/quote') && method === 'POST') {
    return handleMultichainQuote(request, env);
  }
  if (pathname === '/api/multichain/simulate' && method === 'POST') return handleMultichainSimulate(request, env);
  if (pathname === '/api/multichain/tx/submit' && method === 'POST') return handleMultichainSubmitTx(request, env);
  if (pathname === '/api/multichain/tx/verify' && method === 'POST') return handleMultichainVerifyTx(request, env);
  if (pathname === '/api/multichain/tx/history' && method === 'GET') return handleMultichainTxHistory(request, env);
  if (pathname === '/api/multichain/wallet/verify' && method === 'POST') return handleVerifyWalletOwnership(request, env);

  // Public v1 REST API (API-key authenticated; public /developer portal removed)
  if (pathname === '/api/v1/networks' && method === 'GET') return handlePublicV1Networks(request, env);
  if (pathname === '/api/v1/tokens' && method === 'GET') return handlePublicV1Tokens(request, env);
  if (pathname.startsWith('/api/v1/tokens/') && method === 'GET') {
    const rest = pathname.slice('/api/v1/tokens/'.length).split('/');
    if (rest.length >= 2) {
      return handlePublicV1TokenDetail(request, env, decodeURIComponent(rest[0]), decodeURIComponent(rest[1]));
    }
  }
  if (pathname === '/api/v1/quote' && method === 'POST') return handlePublicV1Quote(request, env);

  // Admin Multichain Controls & Treasury Fee Routing
  if (pathname === '/api/admin/multichain/overview' && method === 'GET') return handleAdminMultichainOverview(request, env);
  if (pathname === '/api/admin/multichain/networks' && method === 'POST') return handleAdminMultichainNetworkUpdate(request, env);
  if (pathname === '/api/admin/multichain/tokens' && method === 'POST') return handleAdminMultichainTokenAction(request, env);
  if (pathname === '/api/admin/treasury' && method === 'GET') return handleAdminTreasuryGet(request, env);
  if (pathname === '/api/admin/treasury' && method === 'POST') return handleAdminTreasuryUpdate(request, env);
  if (pathname === '/api/admin/thirdweb/status' && method === 'GET') return handleAdminThirdwebStatus(request, env);
  if (pathname === '/api/admin/thirdweb/transactions' && method === 'GET') return handleAdminThirdwebTxStatus(request, env);
  if (pathname === '/api/admin/thirdweb/transactions' && method === 'POST') return handleAdminThirdwebSubmitTx(request, env);
  if (pathname === '/api/admin/crypto-tasks' && method === 'GET') return handleAdminCryptoTasksOverview(request, env);

  return null;
}

export function devApiPlugin(): Plugin {
  return {
    name: 'intercooler-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlPath = req.url || '/';
        if (!urlPath.startsWith('/api/')) {
          return next();
        }
        try {
          const sqliteDb = getLocalDb();
          const d1Adapter = createLocalD1Adapter(sqliteDb);
          const env = {
            ...resolveServerEnv(),
            DB: d1Adapter,
            ALLOW_DEV_SYNTHETIC: true,
          };
          const webReq = await nodeToWebRequest(req, urlPath);
          const webRes = await dispatchApi(webReq, env);
          if (!webRes) {
            return sendWebResponse(res, jsonOut({ success: false, error: 'API route not found.' }, 404));
          }
          return sendWebResponse(res, webRes);
        } catch (err: any) {
          return sendWebResponse(res, jsonOut({ success: false, error: err?.message || 'Dev API error.' }, 500));
        }
      });
    },
  };
}
