// Additive idempotent schema initializer for the Multichain Trading & Developer Platform tables
// Works identically in Cloudflare D1 and local SQLite D1 adapter.
import { ALL_SUPPORTED_NETWORKS } from './chains';

let multichainSchemaReady = false;
let multichainInitPromise: Promise<void> | null = null;

export async function ensureMultichainSchema(db: any): Promise<void> {
  if (!db || multichainSchemaReady) return;
  if (multichainInitPromise) return multichainInitPromise;

  multichainInitPromise = (async () => {
    const statements = [
      `CREATE TABLE IF NOT EXISTS connected_wallets (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        wallet_address TEXT NOT NULL,
        chain_id TEXT NOT NULL,
        chain_family TEXT DEFAULT 'evm',
        provider TEXT,
        signature_verified INTEGER DEFAULT 0,
        verified_message TEXT,
        verified_at TEXT,
        is_active INTEGER DEFAULT 1,
        last_seen_at TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_connected_wallets_addr ON connected_wallets(wallet_address)`,
      `CREATE INDEX IF NOT EXISTS idx_connected_wallets_user ON connected_wallets(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_connected_wallets_chain ON connected_wallets(chain_id)`,

      `CREATE TABLE IF NOT EXISTS token_prices (
        id TEXT PRIMARY KEY,
        chain_id TEXT NOT NULL,
        contract_address TEXT NOT NULL,
        symbol TEXT,
        price_usd REAL DEFAULT 0,
        price_native REAL DEFAULT 0,
        liquidity_usd REAL DEFAULT 0,
        volume_24h_usd REAL DEFAULT 0,
        market_cap_usd REAL DEFAULT 0,
        change_24h REAL DEFAULT 0,
        source TEXT NOT NULL,
        fetched_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_token_prices_lookup ON token_prices(chain_id, contract_address, fetched_at DESC)`,

      `CREATE TABLE IF NOT EXISTS developer_accounts (
        id TEXT PRIMARY KEY,
        user_id TEXT UNIQUE NOT NULL,
        organization_name TEXT,
        tier TEXT DEFAULT 'standard',
        daily_rate_limit INTEGER DEFAULT 1000,
        status TEXT DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_dev_accounts_user ON developer_accounts(user_id)`,

      `CREATE TABLE IF NOT EXISTS developer_api_keys (
        id TEXT PRIMARY KEY,
        developer_account_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        key_prefix TEXT NOT NULL,
        key_hash TEXT UNIQUE NOT NULL,
        scopes TEXT DEFAULT 'read:networks,read:tokens,write:quotes',
        rate_limit_per_minute INTEGER DEFAULT 60,
        status TEXT DEFAULT 'active',
        request_count INTEGER DEFAULT 0,
        last_used_at TEXT,
        created_at TEXT NOT NULL,
        revoked_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_dev_api_keys_hash ON developer_api_keys(key_hash)`,
      `CREATE INDEX IF NOT EXISTS idx_dev_api_keys_user ON developer_api_keys(user_id)`,

      `CREATE TABLE IF NOT EXISTS api_usage (
        id TEXT PRIMARY KEY,
        api_key_id TEXT,
        developer_account_id TEXT,
        endpoint TEXT NOT NULL,
        method TEXT NOT NULL,
        chain_id TEXT,
        status_code INTEGER DEFAULT 200,
        latency_ms INTEGER DEFAULT 0,
        ip_address TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_api_usage_key ON api_usage(api_key_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_api_usage_created ON api_usage(created_at DESC)`,

      `CREATE TABLE IF NOT EXISTS swap_quotes (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        wallet_address TEXT,
        provider TEXT NOT NULL,
        is_cross_chain INTEGER DEFAULT 0,
        from_chain_id TEXT NOT NULL,
        to_chain_id TEXT NOT NULL,
        from_token_address TEXT NOT NULL,
        from_token_symbol TEXT,
        to_token_address TEXT NOT NULL,
        to_token_symbol TEXT,
        amount_in TEXT NOT NULL,
        estimated_amount_out TEXT NOT NULL,
        min_amount_out TEXT,
        exchange_rate TEXT,
        price_impact_pct REAL DEFAULT 0,
        slippage_pct REAL DEFAULT 1,
        estimated_gas_usd REAL DEFAULT 0,
        bridge_fee_usd REAL DEFAULT 0,
        estimated_duration_sec INTEGER DEFAULT 0,
        spender_address TEXT,
        expires_at TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_swap_quotes_created ON swap_quotes(created_at DESC)`,

      `CREATE TABLE IF NOT EXISTS trade_transactions (
        id TEXT PRIMARY KEY,
        quote_id TEXT,
        user_id TEXT,
        wallet_address TEXT NOT NULL,
        provider TEXT NOT NULL,
        is_cross_chain INTEGER DEFAULT 0,
        side TEXT NOT NULL,
        from_chain_id TEXT NOT NULL,
        to_chain_id TEXT NOT NULL,
        from_token_address TEXT NOT NULL,
        from_token_symbol TEXT,
        to_token_address TEXT NOT NULL,
        to_token_symbol TEXT,
        amount_in TEXT NOT NULL,
        expected_amount_out TEXT,
        actual_amount_out TEXT,
        slippage_pct REAL DEFAULT 1,
        approval_tx_hash TEXT,
        tx_hash TEXT UNIQUE NOT NULL,
        destination_tx_hash TEXT,
        status TEXT DEFAULT 'pending',
        bridge_status TEXT,
        block_number TEXT,
        gas_used TEXT,
        error_message TEXT,
        confirmed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_trade_tx_wallet ON trade_transactions(wallet_address, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_trade_tx_user ON trade_transactions(user_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_trade_tx_status ON trade_transactions(status)`,

      `CREATE TABLE IF NOT EXISTS transaction_history (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        wallet_address TEXT,
        chain_id TEXT NOT NULL,
        tx_type TEXT NOT NULL,
        tx_hash TEXT,
        token_symbol TEXT,
        amount TEXT,
        usd_value REAL DEFAULT 0,
        fee_usd REAL DEFAULT 0,
        status TEXT DEFAULT 'pending',
        provider TEXT,
        explorer_url TEXT,
        metadata_json TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_tx_history_wallet ON transaction_history(wallet_address, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_history_user ON transaction_history(user_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_history_hash ON transaction_history(tx_hash)`,

      `CREATE TABLE IF NOT EXISTS developer_token_registry (
        id TEXT PRIMARY KEY,
        developer_user_id TEXT NOT NULL,
        chain_id TEXT NOT NULL,
        contract_address TEXT NOT NULL,
        name TEXT,
        symbol TEXT,
        decimals INTEGER DEFAULT 18,
        total_supply TEXT,
        creator_wallet TEXT,
        creation_tx_hash TEXT,
        logo_url TEXT,
        price_usd REAL DEFAULT 0,
        liquidity_usd REAL DEFAULT 0,
        volume_24h_usd REAL DEFAULT 0,
        buy_tx_count INTEGER DEFAULT 0,
        sell_tx_count INTEGER DEFAULT 0,
        holders_count INTEGER,
        verification_status TEXT DEFAULT 'unverified',
        listing_status TEXT DEFAULT 'registered',
        last_indexed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(chain_id, contract_address)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_dev_token_reg_user ON developer_token_registry(developer_user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_dev_token_reg_chain ON developer_token_registry(chain_id, listing_status)`,

      `CREATE TABLE IF NOT EXISTS admin_activity_logs (
        id TEXT PRIMARY KEY,
        admin_user_id TEXT,
        admin_email TEXT,
        action TEXT NOT NULL,
        entity_type TEXT,
        entity_id TEXT,
        details_json TEXT,
        ip_address TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_admin_activity_created ON admin_activity_logs(created_at DESC)`,

      `CREATE TABLE IF NOT EXISTS multichain_network_configs (
        chain_id TEXT PRIMARY KEY,
        network_key TEXT NOT NULL,
        name TEXT NOT NULL,
        family TEXT NOT NULL,
        native_symbol TEXT NOT NULL,
        rpc_url_override TEXT,
        explorer_url TEXT NOT NULL,
        token_standard TEXT NOT NULL,
        is_testnet INTEGER DEFAULT 0,
        is_active INTEGER DEFAULT 1,
        is_default INTEGER DEFAULT 0,
        updated_at TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS developer_treasury_wallets (
        chain_id TEXT PRIMARY KEY,
        network_key TEXT NOT NULL,
        network_name TEXT NOT NULL,
        family TEXT NOT NULL DEFAULT 'evm',
        is_testnet INTEGER NOT NULL DEFAULT 0,
        wallet_address TEXT,
        is_enabled INTEGER NOT NULL DEFAULT 0,
        fee_percent_override REAL,
        updated_by TEXT,
        updated_at TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS developer_fee_earnings (
        id TEXT PRIMARY KEY,
        trade_id TEXT,
        quote_id TEXT,
        tx_hash TEXT UNIQUE,
        fee_tx_hash TEXT UNIQUE,
        user_id TEXT,
        user_wallet_address TEXT NOT NULL,
        chain_id TEXT NOT NULL,
        network_name TEXT NOT NULL,
        token_in_address TEXT NOT NULL,
        token_in_symbol TEXT NOT NULL,
        token_purchased_address TEXT NOT NULL,
        token_purchased_symbol TEXT NOT NULL,
        gross_amount_in TEXT NOT NULL,
        developer_fee_percent REAL NOT NULL,
        fee_amount TEXT NOT NULL,
        fee_amount_wei TEXT,
        fee_token_symbol TEXT NOT NULL,
        fee_token_address TEXT NOT NULL,
        net_amount_in TEXT NOT NULL,
        fee_usd REAL DEFAULT 0,
        developer_receiving_address TEXT NOT NULL,
        fee_routing_mode TEXT NOT NULL,
        provider TEXT NOT NULL,
        payment_status TEXT NOT NULL DEFAULT 'pending',
        swap_status TEXT NOT NULL DEFAULT 'pending',
        fee_tx_status TEXT NOT NULL DEFAULT 'pending',
        verification_note TEXT,
        block_number TEXT,
        confirmed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_dev_fee_earnings_chain ON developer_fee_earnings(chain_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_dev_fee_earnings_status ON developer_fee_earnings(payment_status, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_dev_fee_earnings_wallet ON developer_fee_earnings(user_wallet_address, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_dev_fee_earnings_tx ON developer_fee_earnings(tx_hash)`,
      `CREATE INDEX IF NOT EXISTS idx_dev_fee_earnings_fee_tx ON developer_fee_earnings(fee_tx_hash)`,

      // Safe additive columns on existing tables (errors ignored if column already exists)
      `ALTER TABLE swap_quotes ADD COLUMN gross_amount_in TEXT`,
      `ALTER TABLE swap_quotes ADD COLUMN developer_fee_percent REAL DEFAULT 0`,
      `ALTER TABLE swap_quotes ADD COLUMN developer_fee_amount TEXT DEFAULT '0'`,
      `ALTER TABLE swap_quotes ADD COLUMN developer_fee_amount_wei TEXT DEFAULT '0'`,
      `ALTER TABLE swap_quotes ADD COLUMN net_amount_in TEXT`,
      `ALTER TABLE swap_quotes ADD COLUMN net_amount_in_wei TEXT`,
      `ALTER TABLE swap_quotes ADD COLUMN developer_wallet TEXT`,
      `ALTER TABLE swap_quotes ADD COLUMN fee_routing_mode TEXT DEFAULT 'none'`,
      `ALTER TABLE swap_quotes ADD COLUMN fee_token_symbol TEXT`,
      `ALTER TABLE swap_quotes ADD COLUMN fee_token_address TEXT`,
      `ALTER TABLE swap_quotes ADD COLUMN fee_token_decimals INTEGER DEFAULT 18`,
      `ALTER TABLE trade_transactions ADD COLUMN fee_tx_hash TEXT`,
      `ALTER TABLE trade_transactions ADD COLUMN developer_fee_percent REAL DEFAULT 0`,
      `ALTER TABLE trade_transactions ADD COLUMN developer_fee_amount TEXT DEFAULT '0'`,
      `ALTER TABLE trade_transactions ADD COLUMN developer_wallet TEXT`,
      `ALTER TABLE trade_transactions ADD COLUMN fee_routing_mode TEXT DEFAULT 'none'`,
      `ALTER TABLE trade_transactions ADD COLUMN fee_status TEXT DEFAULT 'none'`,
    ];

    for (const sql of statements) {
      await db.prepare(sql).run().catch(() => {});
    }

    // Seed all supported networks into multichain_network_configs idempotently
    const nowIso = new Date().toISOString();
    for (const net of ALL_SUPPORTED_NETWORKS) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO multichain_network_configs
           (chain_id, network_key, name, family, native_symbol, rpc_url_override, explorer_url, token_standard, is_testnet, is_active, is_default, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, 1, ?, ?)`
        )
        .bind(
          String(net.chainId),
          net.id,
          net.name,
          net.family,
          net.nativeCurrency.symbol,
          net.explorerUrl,
          net.tokenStandard,
          net.isTestnet ? 1 : 0,
          net.id === 'bsc' ? 1 : 0,
          nowIso
        )
        .run()
        .catch(() => {});
    }

    multichainSchemaReady = true;
  })();

  try {
    await multichainInitPromise;
  } finally {
    multichainInitPromise = null;
  }
}

export async function logAdminActivity(
  db: any,
  params: {
    adminUserId?: string | null;
    adminEmail?: string | null;
    action: string;
    entityType?: string;
    entityId?: string;
    details?: Record<string, any>;
    ipAddress?: string;
  }
): Promise<void> {
  if (!db) return;
  try {
    await ensureMultichainSchema(db);
    await db
      .prepare(
        `INSERT INTO admin_activity_logs
         (id, admin_user_id, admin_email, action, entity_type, entity_id, details_json, ip_address, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `aal_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        params.adminUserId || null,
        params.adminEmail || null,
        params.action,
        params.entityType || null,
        params.entityId || null,
        params.details ? JSON.stringify(params.details) : null,
        params.ipAddress || null,
        new Date().toISOString()
      )
      .run();
  } catch {}
}

export async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
