-- Migration 0008: Web3 Wallet Connectivity, BEP-20 Token Metadata, Multi-Token Balances,
-- Swap Routing Columns, and Canonical Commission Transactions Ledger (Additive Only)

CREATE TABLE IF NOT EXISTS wallet_connections (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  wallet_address TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'metamask',
  chain_id INTEGER NOT NULL DEFAULT 56,
  network_name TEXT DEFAULT 'BNB Smart Chain Mainnet',
  status TEXT NOT NULL DEFAULT 'connected',
  is_dapp_browser INTEGER DEFAULT 0,
  user_agent TEXT,
  connected_at TEXT DEFAULT CURRENT_TIMESTAMP,
  disconnected_at TEXT,
  last_seen_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS wallet_balances (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  wallet_address TEXT NOT NULL,
  chain_id INTEGER NOT NULL DEFAULT 56,
  token_id TEXT,
  contract_address TEXT NOT NULL,
  symbol TEXT NOT NULL,
  decimals INTEGER DEFAULT 18,
  balance REAL NOT NULL DEFAULT 0,
  usd_value REAL DEFAULT 0,
  bnb_value REAL DEFAULT 0,
  source TEXT DEFAULT 'bsc_rpc',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(wallet_address, contract_address)
);

CREATE TABLE IF NOT EXISTS commission_transactions (
  id TEXT PRIMARY KEY,
  commission_id TEXT,
  order_id TEXT,
  reference TEXT UNIQUE NOT NULL,
  tx_hash TEXT,
  user_id TEXT,
  user_email TEXT,
  developer_email TEXT DEFAULT 'bunnysusanfabio@gmail.com',
  developer_wallet TEXT,
  source_type TEXT NOT NULL,
  commission_percent REAL NOT NULL DEFAULT 30,
  fee_basis TEXT NOT NULL DEFAULT '30% platform service commission',
  gross_bnb REAL NOT NULL DEFAULT 0,
  commission_bnb REAL NOT NULL DEFAULT 0,
  net_bnb REAL NOT NULL DEFAULT 0,
  gross_usd REAL DEFAULT 0,
  commission_usd REAL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'credited',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS token_metadata (
  id TEXT PRIMARY KEY,
  contract_address TEXT UNIQUE NOT NULL,
  token_id TEXT,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  decimals INTEGER DEFAULT 18,
  total_supply TEXT DEFAULT '0',
  has_bytecode INTEGER DEFAULT 0,
  is_verified_source INTEGER DEFAULT 0,
  pair_address TEXT,
  quote_token_symbol TEXT DEFAULT 'WBNB',
  liquidity_bnb REAL DEFAULT 0,
  liquidity_usd REAL DEFAULT 0,
  derived_price_bnb REAL DEFAULT 0,
  derived_price_usd REAL DEFAULT 0,
  has_liquidity INTEGER DEFAULT 0,
  routing_path TEXT,
  risk_flags TEXT,
  metadata_source TEXT DEFAULT 'bsc_rpc',
  last_checked_at TEXT DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE trade_orders ADD COLUMN commission_bnb REAL DEFAULT 0;
ALTER TABLE trade_orders ADD COLUMN developer_wallet TEXT;
ALTER TABLE trade_orders ADD COLUMN fee_basis TEXT;
ALTER TABLE trade_orders ADD COLUMN swap_route TEXT;
ALTER TABLE trade_orders ADD COLUMN dex_provider TEXT;

ALTER TABLE trade_history ADD COLUMN commission_bnb REAL DEFAULT 0;
ALTER TABLE trade_history ADD COLUMN developer_wallet TEXT;
ALTER TABLE trade_history ADD COLUMN fee_basis TEXT;
ALTER TABLE trade_history ADD COLUMN swap_route TEXT;
ALTER TABLE trade_history ADD COLUMN dex_provider TEXT;

ALTER TABLE developer_commissions ADD COLUMN developer_wallet TEXT;
ALTER TABLE developer_commissions ADD COLUMN fee_basis TEXT;

CREATE INDEX IF NOT EXISTS idx_wallet_conn_addr ON wallet_connections(wallet_address, status);
CREATE INDEX IF NOT EXISTS idx_wallet_conn_user ON wallet_connections(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_bal_addr ON wallet_balances(wallet_address);
CREATE INDEX IF NOT EXISTS idx_wallet_bal_user ON wallet_balances(user_id);
CREATE INDEX IF NOT EXISTS idx_comm_tx_ref ON commission_transactions(reference);
CREATE INDEX IF NOT EXISTS idx_comm_tx_created ON commission_transactions(created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tok_meta_addr ON token_metadata(contract_address);
CREATE INDEX IF NOT EXISTS idx_tok_meta_sym ON token_metadata(symbol);
