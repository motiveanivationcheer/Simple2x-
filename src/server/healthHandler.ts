import { resolveServerEnv, ensureDatabaseSchema } from '../lib/database';
import { ensureMultichainSchema } from '../lib/multichainSchema';

export const HEALTH_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

export const REQUIRED_CANONICAL_TABLES = [
  'users',
  'user_profiles',
  'wallets',
  'wallet_connections',
  'wallet_balances',
  'wallet_transactions',
  'deposits',
  'withdrawals',
  'transactions',
  'marketplace_tokens',
  'token_metadata',
  'trading_pairs',
  'trade_orders',
  'trade_history',
  'screenshot_submissions',
  'notifications',
  'referrals',
  'admin_users',
  'tasks',
  'task_submissions',
  'task_evidence',
  'employers',
  'earners',
  'developer_commissions',
  'commission_transactions',
  'crypto_tokens',
  'crypto_transactions',
  'location_permissions',
  'user_locations',
  'audit_logs',
  'connected_wallets',
  'multichain_network_configs',
  'token_prices',
  'developer_accounts',
  'developer_api_keys',
  'api_usage',
  'swap_quotes',
  'trade_transactions',
  'transaction_history',
  'developer_token_registry',
  'admin_activity_logs',
] as const;

export async function handleDbHealth(_request: Request, env: any): Promise<Response> {
  const resolved = resolveServerEnv(env);
  const db = resolved.DB;

  const safeEnvStatus = {
    firebaseAuthConfigured: Boolean(resolved.FIREBASE_PROJECT_ID),
    walletConnectConfigured: Boolean(resolved.WALLETCONNECT_PROJECT_ID),
    bnbReceivingWalletConfigured: Boolean(resolved.BNB_RECEIVING_WALLET),
    cloudinaryCloudName: resolved.CLOUDINARY_CLOUD_NAME || 'yojvb8cn',
    cloudinarySigningConfigured: Boolean(resolved.CLOUDINARY_API_KEY && resolved.CLOUDINARY_API_SECRET),
    googleMapsConfigured: Boolean(resolved.GOOGLE_MAPS_API_KEY || resolved.VITE_GOOGLE_MAPS_API_KEY),
  };

  if (!db) {
    return new Response(
      JSON.stringify({
        ok: false,
        healthy: false,
        dbBound: false,
        d1BindingName: 'DB',
        driver: 'none',
        error: 'Cloudflare D1 binding "DB" is not attached to this deployment.',
        remediation:
          'In Cloudflare Dashboard -> Workers & Pages -> intercooler-service -> Settings -> Functions -> D1 database bindings, bind variable name "DB" to intercooler_service_db and apply migrations.',
        presentTables: [],
        missingTables: [...REQUIRED_CANONICAL_TABLES],
        envStatus: safeEnvStatus,
      }),
      {
        status: 503,
        headers: { ...HEALTH_CORS_HEADERS, 'Content-Type': 'application/json' },
      }
    );
  }

  try {
    await ensureDatabaseSchema(db);
    await ensureMultichainSchema(db);
    await db.prepare('SELECT 1 AS ok').first();
    const res = await db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC`)
      .all();

    const tableNames = new Set((res?.results || []).map((r: any) => String(r.name)));
    const presentTables = REQUIRED_CANONICAL_TABLES.filter((t) => tableNames.has(t));
    const missingTables = REQUIRED_CANONICAL_TABLES.filter((t) => !tableNames.has(t));

    const [tokCnt, pairCnt, userCnt] = await Promise.all([
      db.prepare('SELECT COUNT(*) AS c FROM marketplace_tokens').first().catch(() => null),
      db.prepare('SELECT COUNT(*) AS c FROM trading_pairs').first().catch(() => null),
      db.prepare('SELECT COUNT(*) AS c FROM users').first().catch(() => null),
    ]);

    const healthy = missingTables.length === 0;
    return new Response(
      JSON.stringify({
        ok: healthy,
        healthy,
        dbBound: true,
        d1BindingName: 'DB',
        driver: env?.ALLOW_DEV_SYNTHETIC ? 'local_sqlite_d1_adapter' : 'cloudflare_d1',
        totalTables: tableNames.size,
        presentTables,
        missingTables,
        seededTokens: Number(tokCnt?.c || 0),
        seededTradingPairs: Number(pairCnt?.c || 0),
        totalUsers: Number(userCnt?.c || 0),
        envStatus: safeEnvStatus,
        checkedAt: new Date().toISOString(),
      }),
      {
        status: healthy ? 200 : 500,
        headers: { ...HEALTH_CORS_HEADERS, 'Content-Type': 'application/json' },
      }
    );
  } catch (err: any) {
    console.error('[DB Health Error]', err);
    return new Response(
      JSON.stringify({
        ok: false,
        healthy: false,
        dbBound: true,
        d1BindingName: 'DB',
        error: err?.message || 'Database health query failed.',
        presentTables: [],
        missingTables: [...REQUIRED_CANONICAL_TABLES],
        envStatus: safeEnvStatus,
      }),
      {
        status: 500,
        headers: { ...HEALTH_CORS_HEADERS, 'Content-Type': 'application/json' },
      }
    );
  }
}
