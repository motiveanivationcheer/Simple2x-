-- Migration 0004: Complete D1 Database Configuration for cdsuretasker_db
-- Ensures all 11 core tables, foreign keys, normalized columns, backfills, and indexes exist safely.

PRAGMA foreign_keys = ON;

-- 1. Align users columns
ALTER TABLE users ADD COLUMN firebase_uid TEXT;
ALTER TABLE users ADD COLUMN full_name TEXT;
ALTER TABLE users ADD COLUMN account_status TEXT DEFAULT 'pending';

UPDATE users
SET firebase_uid = COALESCE(NULLIF(firebase_uid, ''), id),
    full_name = COALESCE(NULLIF(full_name, ''), name),
    account_status = COALESCE(NULLIF(account_status, ''), status);

-- 2. Create wallets table and backfill from users.balance
CREATE TABLE IF NOT EXISTS wallets (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  balance REAL DEFAULT 0,
  currency TEXT DEFAULT 'NGN',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

INSERT OR IGNORE INTO wallets (id, user_id, balance, currency, updated_at)
SELECT 'wal_' || SUBSTR(id, 1, 24), id, COALESCE(balance, 0), 'NGN', COALESCE(updated_at, CURRENT_TIMESTAMP)
FROM users;

-- 3. Align transactions columns
ALTER TABLE transactions ADD COLUMN fee REAL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN payment_method TEXT DEFAULT 'paystack';
ALTER TABLE transactions ADD COLUMN description TEXT;

UPDATE transactions
SET fee = COALESCE(NULLIF(fee, 0), platform_fee, fee_amount, 0),
    payment_method = COALESCE(NULLIF(payment_method, ''), payment_gateway, 'paystack');

-- 4. Align deposits columns
ALTER TABLE deposits ADD COLUMN transaction_id TEXT;
ALTER TABLE deposits ADD COLUMN paystack_reference TEXT;
ALTER TABLE deposits ADD COLUMN payment_status TEXT DEFAULT 'pending';
ALTER TABLE deposits ADD COLUMN verified_at TEXT;

UPDATE deposits
SET paystack_reference = COALESCE(NULLIF(paystack_reference, ''), reference),
    payment_status = COALESCE(NULLIF(payment_status, ''), LOWER(status), 'pending'),
    verified_at = COALESCE(verified_at, completed_at);

-- 5. Align withdrawals columns
ALTER TABLE withdrawals ADD COLUMN fee REAL DEFAULT 0;
ALTER TABLE withdrawals ADD COLUMN updated_at TEXT DEFAULT CURRENT_TIMESTAMP;

UPDATE withdrawals
SET fee = COALESCE(NULLIF(fee, 0), platform_fee, 0),
    updated_at = COALESCE(updated_at, completed_at, reviewed_at, created_at);

-- 6. Align task_submissions columns
ALTER TABLE task_submissions ADD COLUMN user_id TEXT;
ALTER TABLE task_submissions ADD COLUMN screenshot_url TEXT;
ALTER TABLE task_submissions ADD COLUMN submission_text TEXT;
ALTER TABLE task_submissions ADD COLUMN admin_note TEXT;
ALTER TABLE task_submissions ADD COLUMN submitted_at TEXT DEFAULT CURRENT_TIMESTAMP;

UPDATE task_submissions
SET user_id = COALESCE(NULLIF(user_id, ''), earner_id),
    screenshot_url = COALESCE(NULLIF(screenshot_url, ''), proof_url),
    submission_text = COALESCE(NULLIF(submission_text, ''), proof_text),
    submitted_at = COALESCE(submitted_at, created_at);

-- 7. Create referrals table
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

-- 8. Create notifications table
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  notification_type TEXT DEFAULT 'info',
  is_read INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 9. Create worker_activations table & backfill paid users
CREATE TABLE IF NOT EXISTS worker_activations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  amount REAL NOT NULL,
  transaction_reference TEXT UNIQUE NOT NULL,
  status TEXT DEFAULT 'pending',
  activated_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

INSERT OR IGNORE INTO worker_activations (id, user_id, amount, transaction_reference, status, activated_at, created_at)
SELECT 'wact_' || SUBSTR(id, 1, 20), id, COALESCE(activation_amount, 5000), activation_reference, 'active', activation_paid_at, COALESCE(created_at, CURRENT_TIMESTAMP)
FROM users
WHERE is_activated = 1 AND activation_reference IS NOT NULL AND activation_reference != '';

-- 10. Create admin_logs table
CREATE TABLE IF NOT EXISTS admin_logs (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  action TEXT NOT NULL,
  description TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 11. Create bank_accounts table
CREATE TABLE IF NOT EXISTS bank_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_name TEXT NOT NULL,
  is_default INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, account_number),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 12. Indexes
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wallets_user_id ON wallets(user_id);
CREATE INDEX IF NOT EXISTS idx_deposits_paystack_ref ON deposits(paystack_reference);
CREATE INDEX IF NOT EXISTS idx_tasks_employer_id ON tasks(employer_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_task_submissions_task_id ON task_submissions(task_id);
CREATE INDEX IF NOT EXISTS idx_task_submissions_earner_id ON task_submissions(earner_id);
CREATE INDEX IF NOT EXISTS idx_task_submissions_user_id ON task_submissions(user_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer_id ON referrals(referrer_id);
CREATE INDEX IF NOT EXISTS idx_referrals_code ON referrals(referral_code);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_worker_activations_user_id ON worker_activations(user_id);
CREATE INDEX IF NOT EXISTS idx_admin_logs_admin_id ON admin_logs(admin_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bank_accounts_user_id ON bank_accounts(user_id);
