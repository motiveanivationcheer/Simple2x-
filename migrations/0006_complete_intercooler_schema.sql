-- Additive non-destructive D1 migration 0006 for INTERCOOLER & SERVICE
-- Ensures all 17 canonical production tables and failure tracking columns exist safely.
-- Apply remotely: npx wrangler d1 migrations apply intercooler_service_db --remote

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  firebase_uid TEXT,
  name TEXT,
  full_name TEXT,
  business_name TEXT,
  email TEXT UNIQUE,
  phone TEXT,
  role TEXT DEFAULT 'earner',
  requested_role TEXT DEFAULT 'earner',
  payment_status TEXT DEFAULT 'unpaid',
  status TEXT DEFAULT 'active',
  account_status TEXT DEFAULT 'active',
  avatar_url TEXT,
  wallet_address TEXT,
  balance REAL DEFAULT 0,
  bnb_balance REAL DEFAULT 0,
  total_deposited REAL DEFAULT 0,
  total_withdrawn REAL DEFAULT 0,
  total_earned REAL DEFAULT 0,
  total_fees_paid REAL DEFAULT 0,
  pending_balance REAL DEFAULT 0,
  locked_budget_balance REAL DEFAULT 0,
  country TEXT DEFAULT 'NG',
  currency TEXT DEFAULT 'NGN',
  referral_code TEXT,
  referred_by TEXT,
  email_verified INTEGER DEFAULT 0,
  is_activated INTEGER DEFAULT 0,
  activated_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  full_name TEXT,
  business_name TEXT,
  email TEXT,
  phone TEXT,
  country TEXT DEFAULT 'NG',
  currency TEXT DEFAULT 'NGN',
  referral_code TEXT,
  referred_by TEXT,
  email_verified INTEGER DEFAULT 0,
  is_activated INTEGER DEFAULT 0,
  activation_paid_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS earners (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  email TEXT,
  full_name TEXT,
  phone TEXT,
  country TEXT DEFAULT 'NG',
  currency TEXT DEFAULT 'NGN',
  referral_code TEXT,
  referred_by TEXT,
  is_activated INTEGER DEFAULT 0,
  activated_at TEXT,
  total_earned_bnb REAL DEFAULT 0,
  tasks_completed INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS employers (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  email TEXT,
  contact_name TEXT,
  business_name TEXT,
  phone TEXT,
  country TEXT DEFAULT 'NG',
  currency TEXT DEFAULT 'NGN',
  is_activated INTEGER DEFAULT 0,
  activated_at TEXT,
  total_funded_bnb REAL DEFAULT 0,
  total_escrowed_bnb REAL DEFAULT 0,
  campaigns_created INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS wallets (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  balance REAL DEFAULT 0,
  bnb_balance REAL DEFAULT 0,
  wallet_address TEXT,
  currency TEXT DEFAULT 'BNB',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  reference TEXT UNIQUE NOT NULL,
  tx_hash TEXT,
  amount REAL NOT NULL,
  gross_amount REAL DEFAULT 0,
  fee_amount REAL DEFAULT 0,
  platform_fee REAL DEFAULT 0,
  net_amount REAL NOT NULL,
  type TEXT NOT NULL,
  transaction_type TEXT,
  description TEXT,
  status TEXT DEFAULT 'Pending',
  admin_id TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS deposits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  transaction_id TEXT,
  tx_hash TEXT UNIQUE,
  from_address TEXT,
  to_address TEXT,
  email TEXT,
  user_email TEXT,
  user_name TEXT,
  amount REAL NOT NULL,
  gross_amount REAL DEFAULT 0,
  platform_fee REAL DEFAULT 0,
  fee REAL DEFAULT 0,
  net_amount REAL DEFAULT 0,
  transaction_type TEXT DEFAULT 'bnb_deposit',
  currency TEXT DEFAULT 'BNB',
  chain_id INTEGER DEFAULT 56,
  block_number INTEGER DEFAULT 0,
  confirmations INTEGER DEFAULT 0,
  reference TEXT UNIQUE,
  payment_method TEXT DEFAULT 'bnb_onchain',
  status TEXT DEFAULT 'pending',
  payment_status TEXT DEFAULT 'pending',
  failure_reason TEXT,
  verified_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  reviewed_at TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS withdrawals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_email TEXT,
  user_name TEXT,
  amount REAL NOT NULL,
  gross_amount REAL DEFAULT 0,
  platform_fee REAL DEFAULT 0,
  fee REAL DEFAULT 0,
  net_amount REAL DEFAULT 0,
  currency TEXT DEFAULT 'BNB',
  destination_address TEXT,
  network TEXT DEFAULT 'BNB Smart Chain Mainnet',
  tx_hash TEXT UNIQUE,
  transaction_type TEXT DEFAULT 'bnb_withdrawal',
  reference TEXT UNIQUE,
  bank_name TEXT DEFAULT 'BNB Smart Chain Mainnet',
  account_number TEXT DEFAULT '',
  account_name TEXT DEFAULT '',
  status TEXT DEFAULT 'Pending',
  funds_reserved INTEGER DEFAULT 0,
  restored_at TEXT,
  admin_id TEXT,
  admin_note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  reviewed_at TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  creator_email TEXT,
  creator_name TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Social & Engagement',
  instructions TEXT NOT NULL,
  evidence_requirements TEXT NOT NULL,
  task_image_url TEXT,
  workers_required INTEGER NOT NULL DEFAULT 1,
  completed_workers INTEGER NOT NULL DEFAULT 0,
  reward_ngn REAL NOT NULL DEFAULT 0,
  reward_bnb REAL NOT NULL DEFAULT 0,
  total_budget_ngn REAL NOT NULL DEFAULT 0,
  total_budget_bnb REAL NOT NULL DEFAULT 0,
  currency TEXT DEFAULT 'NGN',
  local_reward_amount REAL DEFAULT 0,
  local_budget_amount REAL DEFAULT 0,
  deadline TEXT,
  funding_method TEXT DEFAULT 'wallet_balance',
  funding_tx_hash TEXT,
  funding_reference TEXT UNIQUE,
  escrow_budget_bnb REAL DEFAULT 0,
  commission_bnb REAL DEFAULT 0,
  net_worker_reward_bnb REAL DEFAULT 0,
  net_worker_reward_ngn REAL DEFAULT 0,
  status TEXT DEFAULT 'active',
  admin_note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_submissions (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  worker_id TEXT NOT NULL,
  worker_email TEXT,
  worker_name TEXT,
  proof_text TEXT,
  proof_url TEXT,
  evidence_image_url TEXT,
  reward_ngn REAL DEFAULT 0,
  reward_bnb REAL DEFAULT 0,
  commission_bnb REAL DEFAULT 0,
  net_worker_bnb REAL DEFAULT 0,
  status TEXT DEFAULT 'started',
  review_note TEXT,
  reviewer_id TEXT,
  started_at TEXT DEFAULT CURRENT_TIMESTAMP,
  submitted_at TEXT,
  reviewed_at TEXT,
  UNIQUE(task_id, worker_id),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (worker_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_evidence (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  submission_id TEXT,
  user_id TEXT NOT NULL,
  cloudinary_public_id TEXT NOT NULL,
  asset_url TEXT NOT NULL,
  format TEXT,
  bytes INTEGER DEFAULT 0,
  width INTEGER DEFAULT 0,
  height INTEGER DEFAULT 0,
  source_mode TEXT DEFAULT 'cloudinary_signed',
  status TEXT DEFAULT 'attached',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  replaced_at TEXT,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (submission_id) REFERENCES task_submissions(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS developer_commissions (
  id TEXT PRIMARY KEY,
  developer_email TEXT DEFAULT 'bunnysusanfabio@gmail.com',
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_reference TEXT UNIQUE NOT NULL,
  payer_user_id TEXT,
  payer_email TEXT,
  currency TEXT DEFAULT 'BNB',
  gross_amount REAL NOT NULL,
  commission_percent REAL DEFAULT 30,
  commission_amount REAL NOT NULL,
  net_amount REAL NOT NULL,
  gross_ngn REAL DEFAULT 0,
  commission_ngn REAL DEFAULT 0,
  net_ngn REAL DEFAULT 0,
  tx_hash TEXT,
  status TEXT DEFAULT 'credited',
  description TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS crypto_tokens (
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

CREATE TABLE IF NOT EXISTS crypto_transactions (
  id TEXT PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  tx_hash TEXT UNIQUE,
  user_id TEXT NOT NULL,
  email TEXT,
  side TEXT DEFAULT 'buy',
  token_id TEXT,
  contract_address TEXT,
  token_symbol TEXT,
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
  verified_at TEXT
);

CREATE TABLE IF NOT EXISTS location_permissions (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  country TEXT DEFAULT '',
  state TEXT DEFAULT '',
  city TEXT DEFAULT '',
  latitude REAL,
  longitude REAL,
  accuracy REAL,
  permission_status TEXT NOT NULL DEFAULT 'pending',
  verification_status TEXT NOT NULL DEFAULT 'Verification pending',
  verification_method TEXT NOT NULL DEFAULT 'pending',
  consent_granted INTEGER NOT NULL DEFAULT 0,
  consent_text TEXT,
  granted_at TEXT,
  revoked_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_locations (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  country TEXT DEFAULT '',
  country_code TEXT DEFAULT '',
  state TEXT DEFAULT '',
  city TEXT DEFAULT '',
  formatted_address TEXT,
  latitude REAL,
  longitude REAL,
  accuracy REAL,
  permission_status TEXT NOT NULL DEFAULT 'pending',
  verification_status TEXT NOT NULL DEFAULT 'Verification pending',
  verification_method TEXT NOT NULL DEFAULT 'pending',
  consent_granted INTEGER NOT NULL DEFAULT 0,
  consent_version TEXT DEFAULT '2026-v1',
  place_id TEXT,
  retention_expires_at TEXT,
  revoked_at TEXT,
  last_verified_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  actor_email TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  ip_address TEXT,
  tx_hash TEXT,
  details TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_employers_user ON employers(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_earners_user ON earners(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_crypto_tokens_contract ON crypto_tokens(contract_address);
CREATE INDEX IF NOT EXISTS idx_crypto_tokens_symbol ON crypto_tokens(symbol);
CREATE INDEX IF NOT EXISTS idx_crypto_tx_user ON crypto_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crypto_tx_token ON crypto_transactions(token_id);
