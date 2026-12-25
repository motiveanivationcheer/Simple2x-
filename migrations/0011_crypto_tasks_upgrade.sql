-- Migration 0011: Multichain Cryptocurrency Task Payments, Proof Versioning,
-- Developer Treasury Fees (30% once), Earner/Worker Wallets & Verified Crypto Payouts.
-- Strictly additive: preserves ALL existing users, tasks, submissions, and payment records.

CREATE TABLE IF NOT EXISTS task_proofs (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  submission_id TEXT NOT NULL,
  worker_id TEXT NOT NULL,
  proof_type TEXT NOT NULL DEFAULT 'screenshot',
  proof_url TEXT,
  view_url TEXT,
  public_id TEXT,
  format TEXT,
  bytes INTEGER DEFAULT 0,
  caption TEXT,
  attempt_number INTEGER DEFAULT 1,
  status TEXT DEFAULT 'submitted',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (submission_id) REFERENCES task_submissions(id) ON DELETE CASCADE,
  FOREIGN KEY (worker_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_task_proofs_sub ON task_proofs(submission_id);
CREATE INDEX IF NOT EXISTS idx_task_proofs_task ON task_proofs(task_id);

CREATE TABLE IF NOT EXISTS task_rewards (
  id TEXT PRIMARY KEY,
  task_id TEXT UNIQUE NOT NULL,
  chain_id INTEGER NOT NULL DEFAULT 56,
  network_key TEXT NOT NULL DEFAULT 'bsc',
  network_name TEXT NOT NULL DEFAULT 'BNB Smart Chain Mainnet',
  token_address TEXT NOT NULL DEFAULT 'native',
  token_symbol TEXT NOT NULL DEFAULT 'BNB',
  token_decimals INTEGER NOT NULL DEFAULT 18,
  is_testnet INTEGER DEFAULT 0,
  gross_reward_per_slot TEXT NOT NULL,
  gross_reward_per_slot_wei TEXT NOT NULL,
  fee_percent REAL NOT NULL DEFAULT 30,
  fee_per_slot TEXT NOT NULL,
  fee_per_slot_wei TEXT NOT NULL,
  net_reward_per_slot TEXT NOT NULL,
  net_reward_per_slot_wei TEXT NOT NULL,
  slots_total INTEGER NOT NULL DEFAULT 1,
  total_budget_crypto TEXT NOT NULL,
  total_budget_wei TEXT NOT NULL,
  treasury_address TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS worker_wallets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  chain_id INTEGER NOT NULL,
  network_key TEXT NOT NULL,
  wallet_address TEXT NOT NULL,
  provider TEXT DEFAULT 'evm',
  is_primary INTEGER DEFAULT 1,
  total_funded_count INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, chain_id, wallet_address),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS earner_wallets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  chain_id INTEGER NOT NULL,
  network_key TEXT NOT NULL,
  network_name TEXT NOT NULL,
  token_address TEXT NOT NULL,
  token_symbol TEXT NOT NULL,
  token_decimals INTEGER NOT NULL DEFAULT 18,
  is_testnet INTEGER DEFAULT 0,
  payout_address TEXT,
  available_balance TEXT NOT NULL DEFAULT '0',
  available_balance_wei TEXT NOT NULL DEFAULT '0',
  pending_balance TEXT NOT NULL DEFAULT '0',
  pending_balance_wei TEXT NOT NULL DEFAULT '0',
  withdrawn_balance TEXT NOT NULL DEFAULT '0',
  withdrawn_balance_wei TEXT NOT NULL DEFAULT '0',
  total_earned TEXT NOT NULL DEFAULT '0',
  total_earned_wei TEXT NOT NULL DEFAULT '0',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, chain_id, token_address),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS developer_fees (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  task_id TEXT,
  submission_id TEXT,
  chain_id INTEGER NOT NULL DEFAULT 56,
  network_key TEXT NOT NULL DEFAULT 'bsc',
  network_name TEXT NOT NULL DEFAULT 'BNB Smart Chain Mainnet',
  token_address TEXT NOT NULL DEFAULT 'native',
  token_symbol TEXT NOT NULL DEFAULT 'BNB',
  token_decimals INTEGER NOT NULL DEFAULT 18,
  is_testnet INTEGER DEFAULT 0,
  gross_amount TEXT NOT NULL,
  fee_percent REAL NOT NULL DEFAULT 30,
  fee_amount TEXT NOT NULL,
  fee_amount_wei TEXT NOT NULL,
  net_amount TEXT NOT NULL,
  treasury_address TEXT,
  payer_user_id TEXT,
  payer_wallet_address TEXT,
  tx_hash TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  verified_at TEXT,
  UNIQUE(source_type, source_id)
);
CREATE INDEX IF NOT EXISTS idx_developer_fees_task ON developer_fees(task_id);
CREATE INDEX IF NOT EXISTS idx_developer_fees_status ON developer_fees(status);

CREATE TABLE IF NOT EXISTS crypto_payouts (
  id TEXT PRIMARY KEY,
  payout_type TEXT NOT NULL DEFAULT 'task_reward',
  task_id TEXT,
  submission_id TEXT,
  user_id TEXT NOT NULL,
  user_email TEXT,
  chain_id INTEGER NOT NULL,
  network_key TEXT NOT NULL,
  network_name TEXT NOT NULL,
  token_address TEXT NOT NULL,
  token_symbol TEXT NOT NULL,
  token_decimals INTEGER NOT NULL DEFAULT 18,
  is_testnet INTEGER DEFAULT 0,
  recipient_address TEXT,
  gross_amount TEXT NOT NULL,
  fee_amount TEXT NOT NULL DEFAULT '0',
  net_amount TEXT NOT NULL,
  net_amount_wei TEXT NOT NULL,
  fee_recipient_address TEXT,
  payout_provider TEXT DEFAULT 'manual_authorized',
  thirdweb_tx_id TEXT,
  tx_hash TEXT,
  fee_tx_hash TEXT,
  confirmations INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_payout',
  error_message TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  submitted_at TEXT,
  confirmed_at TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_crypto_payouts_submission_unique
  ON crypto_payouts(submission_id) WHERE submission_id IS NOT NULL AND payout_type = 'task_reward';
CREATE UNIQUE INDEX IF NOT EXISTS idx_crypto_payouts_tx_hash_unique
  ON crypto_payouts(tx_hash) WHERE tx_hash IS NOT NULL AND tx_hash != '';
CREATE INDEX IF NOT EXISTS idx_crypto_payouts_user ON crypto_payouts(user_id);
CREATE INDEX IF NOT EXISTS idx_crypto_payouts_status ON crypto_payouts(status);

CREATE TABLE IF NOT EXISTS task_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  task_id TEXT,
  submission_id TEXT,
  type TEXT NOT NULL DEFAULT 'task_update',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_task_notifications_user ON task_notifications(user_id, created_at DESC);
