-- Additive D1 migration for Multichain Developer Treasury Wallets & Verified Fee Earnings Ledger
-- Preserves all existing tables, records, and platform_fee_percent configuration (30% default).
-- Stores ONLY public receiving wallet addresses — NEVER private keys or seed phrases.

CREATE TABLE IF NOT EXISTS developer_treasury_wallets (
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
);

CREATE TABLE IF NOT EXISTS developer_fee_earnings (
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
);

CREATE INDEX IF NOT EXISTS idx_dev_fee_earnings_chain ON developer_fee_earnings(chain_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dev_fee_earnings_status ON developer_fee_earnings(payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dev_fee_earnings_wallet ON developer_fee_earnings(user_wallet_address, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dev_fee_earnings_tx ON developer_fee_earnings(tx_hash);
CREATE INDEX IF NOT EXISTS idx_dev_fee_earnings_fee_tx ON developer_fee_earnings(fee_tx_hash);
