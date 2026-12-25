-- Non-destructive D1 migration 0007 for INTERCOOLER & SERVICE
-- Adds activation_proof_url to users and ensures all 15 canonical tables exist with proper keys, indexes, and backfills.
-- Apply remotely: npx wrangler d1 migrations apply intercooler_service_db --remote

PRAGMA foreign_keys = ON;

ALTER TABLE users ADD COLUMN activation_proof_url TEXT;

CREATE TABLE IF NOT EXISTS marketplace_tokens (
  id TEXT PRIMARY KEY,
  contract_address TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  decimals INTEGER DEFAULT 18,
  logo_url TEXT,
  description TEXT,
  category TEXT DEFAULT 'BEP-20',
  price_usd REAL DEFAULT 0,
  price_bnb REAL DEFAULT 0,
  market_cap_usd REAL DEFAULT 0,
  change_24h REAL DEFAULT 0,
  volume_24h_usd REAL DEFAULT 0,
  is_verified INTEGER DEFAULT 0,
  tradable INTEGER DEFAULT 1,
  sellable INTEGER DEFAULT 1,
  source TEXT DEFAULT 'bsc_verified',
  created_by_user_id TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS trading_pairs (
  id TEXT PRIMARY KEY,
  pair_symbol TEXT UNIQUE NOT NULL,
  base_symbol TEXT NOT NULL,
  quote_symbol TEXT NOT NULL,
  base_token_id TEXT,
  quote_token_id TEXT,
  base_contract TEXT NOT NULL,
  quote_contract TEXT NOT NULL,
  dex_name TEXT DEFAULT 'PancakeSwap V2',
  router_address TEXT DEFAULT '0x10ED43C718714eb63d5aA57B78B54704E256024E',
  factory_address TEXT DEFAULT '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73',
  pair_address TEXT,
  liquidity_bnb REAL DEFAULT 0,
  liquidity_usd REAL DEFAULT 0,
  last_price_bnb REAL DEFAULT 0,
  last_price_usd REAL DEFAULT 0,
  fee_bps INTEGER DEFAULT 25,
  is_active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS trade_orders (
  id TEXT PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  tx_hash TEXT UNIQUE,
  user_id TEXT NOT NULL,
  email TEXT,
  order_side TEXT NOT NULL DEFAULT 'buy',
  pair_symbol TEXT,
  token_id TEXT,
  contract_address TEXT,
  token_sold TEXT NOT NULL,
  token_purchased TEXT NOT NULL,
  token_amount REAL DEFAULT 0,
  bnb_amount REAL DEFAULT 0,
  fee_bnb REAL DEFAULT 0,
  net_bnb REAL DEFAULT 0,
  price_bnb REAL DEFAULT 0,
  slippage_pct REAL DEFAULT 2,
  price_impact_pct REAL DEFAULT 0,
  gas_fee_bnb REAL DEFAULT 0,
  execution_mode TEXT DEFAULT 'pancakeswap_v2',
  status TEXT DEFAULT 'pending',
  failure_reason TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  verified_at TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS trade_history (
  id TEXT PRIMARY KEY,
  order_id TEXT,
  reference TEXT UNIQUE NOT NULL,
  tx_hash TEXT,
  user_id TEXT NOT NULL,
  email TEXT,
  side TEXT NOT NULL DEFAULT 'buy',
  pair_symbol TEXT,
  token_id TEXT,
  contract_address TEXT,
  token_symbol TEXT,
  token_sold TEXT,
  token_purchased TEXT,
  token_amount REAL DEFAULT 0,
  bnb_amount REAL DEFAULT 0,
  fee_bnb REAL DEFAULT 0,
  net_bnb REAL DEFAULT 0,
  price_bnb REAL DEFAULT 0,
  slippage_pct REAL DEFAULT 2,
  price_impact_pct REAL DEFAULT 0,
  gas_fee_bnb REAL DEFAULT 0,
  execution_mode TEXT DEFAULT 'pancakeswap_v2',
  status TEXT DEFAULT 'pending',
  failure_reason TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  settled_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS screenshot_submissions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_email TEXT,
  user_name TEXT,
  category TEXT NOT NULL DEFAULT 'task-evidence',
  folder TEXT NOT NULL,
  cloudinary_image_id TEXT,
  task_id TEXT,
  submission_id TEXT,
  public_id TEXT UNIQUE NOT NULL,
  secure_url TEXT NOT NULL,
  app_url TEXT,
  format TEXT,
  bytes INTEGER DEFAULT 0,
  width INTEGER DEFAULT 0,
  height INTEGER DEFAULT 0,
  source_mode TEXT DEFAULT 'cloudinary_signed',
  status TEXT DEFAULT 'pending',
  review_note TEXT,
  reviewed_by TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY,
  referrer_id TEXT NOT NULL,
  referred_user_id TEXT UNIQUE NOT NULL,
  referral_code TEXT NOT NULL,
  reward REAL DEFAULT 0,
  status TEXT DEFAULT 'pending',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (referrer_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (referred_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_mkt_tokens_contract ON marketplace_tokens(contract_address);
CREATE INDEX IF NOT EXISTS idx_mkt_tokens_symbol ON marketplace_tokens(symbol);
CREATE UNIQUE INDEX IF NOT EXISTS idx_trading_pairs_symbol ON trading_pairs(pair_symbol);
CREATE INDEX IF NOT EXISTS idx_trading_pairs_base ON trading_pairs(base_token_id);
CREATE INDEX IF NOT EXISTS idx_trade_orders_user ON trade_orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trade_orders_status ON trade_orders(status);
CREATE INDEX IF NOT EXISTS idx_trade_history_user ON trade_history(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trade_history_token ON trade_history(token_id);
CREATE INDEX IF NOT EXISTS idx_screenshot_sub_user ON screenshot_submissions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_screenshot_sub_task ON screenshot_submissions(task_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer_id ON referrals(referrer_id);
CREATE INDEX IF NOT EXISTS idx_referrals_code ON referrals(referral_code);

INSERT OR IGNORE INTO marketplace_tokens (
  id, contract_address, name, symbol, decimals, logo_url, description, category,
  price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified,
  tradable, sellable, source, created_by_user_id, created_at, updated_at
)
SELECT
  id, contract_address, name, symbol, decimals, logo_url, description, category,
  price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified,
  tradable, sellable, source, created_by_user_id, created_at, updated_at
FROM tokens;

INSERT OR IGNORE INTO trade_orders (
  id, reference, tx_hash, user_id, email, order_side, pair_symbol, token_id, contract_address,
  token_sold, token_purchased, token_amount, bnb_amount, fee_bnb, net_bnb, price_bnb,
  gas_fee_bnb, execution_mode, status, created_at, verified_at, updated_at
)
SELECT
  id, reference, tx_hash, user_id, email, COALESCE(order_side, 'buy'),
  COALESCE(token_symbol, 'TOKEN') || '/BNB',
  token_id, contract_address,
  CASE WHEN LOWER(COALESCE(order_side, 'buy')) = 'sell' THEN COALESCE(token_symbol, 'TOKEN') ELSE 'BNB' END,
  CASE WHEN LOWER(COALESCE(order_side, 'buy')) = 'sell' THEN 'BNB' ELSE COALESCE(token_symbol, 'TOKEN') END,
  token_amount, bnb_amount, fee_bnb, net_bnb, price_bnb,
  gas_fee_bnb, execution_mode,
  CASE
    WHEN LOWER(COALESCE(status, '')) IN ('completed', 'verified', 'successful', 'settled') THEN 'successful'
    WHEN LOWER(COALESCE(status, '')) IN ('failed', 'reverted') THEN 'failed'
    ELSE 'pending'
  END,
  created_at, verified_at, COALESCE(verified_at, created_at)
FROM marketplace_orders
WHERE token_id IS NOT NULL;

INSERT OR IGNORE INTO trade_history (
  id, order_id, reference, tx_hash, user_id, email, side, pair_symbol, token_id, contract_address,
  token_symbol, token_sold, token_purchased, token_amount, bnb_amount, fee_bnb, net_bnb,
  price_bnb, gas_fee_bnb, execution_mode, status, created_at, settled_at
)
SELECT
  'hist_' || SUBSTR(id, 1, 20), id, reference, tx_hash, user_id, email, COALESCE(order_side, 'buy'),
  COALESCE(token_symbol, 'TOKEN') || '/BNB',
  token_id, contract_address, token_symbol,
  CASE WHEN LOWER(COALESCE(order_side, 'buy')) = 'sell' THEN COALESCE(token_symbol, 'TOKEN') ELSE 'BNB' END,
  CASE WHEN LOWER(COALESCE(order_side, 'buy')) = 'sell' THEN 'BNB' ELSE COALESCE(token_symbol, 'TOKEN') END,
  token_amount, bnb_amount, fee_bnb, net_bnb,
  price_bnb, gas_fee_bnb, execution_mode,
  CASE
    WHEN LOWER(COALESCE(status, '')) IN ('completed', 'verified', 'successful', 'settled') THEN 'successful'
    WHEN LOWER(COALESCE(status, '')) IN ('failed', 'reverted') THEN 'failed'
    ELSE 'pending'
  END,
  created_at, verified_at
FROM marketplace_orders
WHERE token_id IS NOT NULL;

INSERT OR IGNORE INTO screenshot_submissions (
  id, user_id, user_email, user_name, category, folder, cloudinary_image_id,
  task_id, public_id, secure_url, app_url, format, bytes, width, height,
  status, review_note, created_at, reviewed_at, updated_at
)
SELECT
  'ss_' || SUBSTR(id, 1, 20), user_id, user_email, user_name, category, folder, id,
  related_id, public_id, secure_url, '/api/image/' || id, format, bytes, width, height,
  status, review_note, created_at, reviewed_at, COALESCE(reviewed_at, created_at)
FROM cloudinary_images;
