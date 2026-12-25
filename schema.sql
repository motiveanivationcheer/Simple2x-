-- Cloudflare D1 Database Schema for CDSure Tasker (cdsuretasker_db)
-- Apply: npx wrangler d1 execute cdsuretasker_db --remote --file=./schema.sql

PRAGMA foreign_keys = ON;

-- 1. Users Table
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,                    -- Firebase UID
  firebase_uid TEXT UNIQUE,
  name TEXT,
  full_name TEXT,
  email TEXT UNIQUE,
  phone TEXT,
  role TEXT DEFAULT 'pending',            -- 'pending' until paid -> 'earner' | 'employer'
  requested_role TEXT DEFAULT '',         -- 'earner' | 'employer' | ''
  payment_status TEXT DEFAULT 'unpaid',   -- 'unpaid' | 'paid'
  activation_reference TEXT,
  activation_amount REAL DEFAULT 0,
  activation_paid_at TEXT,
  status TEXT DEFAULT 'pending',          -- 'pending' | 'active'
  account_status TEXT DEFAULT 'pending',  -- 'pending' | 'active' | 'suspended'
  employer_approved INTEGER DEFAULT 0,    -- 1 when activated as employer
  employer_approved_at TEXT,
  employer_status TEXT DEFAULT 'none',
  employer_rejection_reason TEXT,
  activation_proof_url TEXT,
  avatar_url TEXT,
  balance REAL DEFAULT 0,
  total_deposited REAL DEFAULT 0,
  total_withdrawn REAL DEFAULT 0,
  total_earned REAL DEFAULT 0,
  total_fees_paid REAL DEFAULT 0,
  is_activated INTEGER DEFAULT 0,         -- 0 until Paystack activation payment verified
  subscription_tier TEXT DEFAULT 'free',
  subscription_expires_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 2. Wallets Table (Normalized D1 wallet ledger per user)
CREATE TABLE IF NOT EXISTS wallets (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  balance REAL DEFAULT 0,
  currency TEXT DEFAULT 'NGN',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 3. Transactions Table (Paystack & Financial Master Ledger)
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  reference TEXT UNIQUE NOT NULL,
  email TEXT,
  product_id TEXT,
  transaction_type TEXT NOT NULL,
  amount REAL NOT NULL,
  gross_amount REAL DEFAULT 0,
  fee REAL DEFAULT 0,
  fee_amount REAL DEFAULT 0,
  platform_fee REAL DEFAULT 0,
  net_amount REAL NOT NULL,
  currency TEXT DEFAULT 'NGN',
  payment_gateway TEXT DEFAULT 'paystack',
  payment_method TEXT DEFAULT 'paystack',
  status TEXT DEFAULT 'pending',
  description TEXT,
  gateway_response TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  verified_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 4. Deposits Table (Paystack Wallet Funding & Bank Transfer Deposits)
CREATE TABLE IF NOT EXISTS deposits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  transaction_id TEXT,
  email TEXT,
  user_email TEXT,
  user_name TEXT,
  amount REAL NOT NULL,
  gross_amount REAL DEFAULT 0,
  platform_fee REAL DEFAULT 0,
  net_amount REAL DEFAULT 0,
  transaction_type TEXT DEFAULT 'deposit',
  currency TEXT DEFAULT 'NGN',
  proof_url TEXT,
  reference TEXT UNIQUE,
  paystack_reference TEXT,
  payment_method TEXT DEFAULT 'paystack',
  payment_status TEXT DEFAULT 'pending',
  status TEXT DEFAULT 'Pending',          -- 'pending' | 'completed' | 'Pending' | 'Approved' | 'Rejected' | 'failed'
  admin_id TEXT,
  admin_note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  verified_at TEXT,
  completed_at TEXT,
  reviewed_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE SET NULL
);

-- 5. Withdrawals Table
CREATE TABLE IF NOT EXISTS withdrawals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_email TEXT,
  user_name TEXT,
  amount REAL NOT NULL,
  gross_amount REAL DEFAULT 0,
  fee REAL DEFAULT 0,
  platform_fee REAL DEFAULT 0,
  net_amount REAL DEFAULT 0,
  transaction_type TEXT DEFAULT 'withdrawal',
  reference TEXT UNIQUE,
  bank_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_name TEXT NOT NULL,
  status TEXT DEFAULT 'Pending',          -- 'Pending' | 'Paid' | 'Rejected' | 'Failed'
  funds_reserved INTEGER DEFAULT 0,
  restored_at TEXT,
  admin_id TEXT,
  admin_note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  reviewed_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 6. Tasks Table (Posted by Paid Employers)
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  employer_id TEXT NOT NULL,
  employer_name TEXT,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT DEFAULT 'Social Media',
  reward REAL DEFAULT 1000,
  workers_needed INTEGER DEFAULT 10,
  workers_completed INTEGER DEFAULT 0,
  deadline TEXT,
  proof_required TEXT,
  campaign_image_url TEXT,
  status TEXT DEFAULT 'open',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employer_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 7. Task Submissions Table
CREATE TABLE IF NOT EXISTS task_submissions (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  task_id TEXT NOT NULL,
  task_title TEXT,
  employer_id TEXT,
  earner_id TEXT NOT NULL,
  earner_name TEXT,
  earner_email TEXT,
  screenshot_url TEXT,
  submission_text TEXT,
  proof_url TEXT,
  proof_link TEXT,
  proof_text TEXT,
  reward REAL DEFAULT 0,
  status TEXT DEFAULT 'pending',
  admin_note TEXT,
  submitted_at TEXT DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (earner_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 8. Referrals Table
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

-- 9. Notifications Table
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

-- 10. Worker Activations Table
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

-- 11. Admin Logs Table
CREATE TABLE IF NOT EXISTS admin_logs (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  action TEXT NOT NULL,
  description TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 12. Bank Accounts Table (Saved user payout accounts)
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

-- Auxiliary Platform Tables (Settings, Wallet Ledger, Idempotency, Marketplace, Cloudinary)
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO app_settings (key, value) VALUES
  ('earner_activation_fee', '5000'),
  ('employer_activation_fee', '5000'),
  ('activation_bonus_earner', '0'),
  ('activation_bonus_employer', '0');

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  reference TEXT UNIQUE NOT NULL,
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
  completed_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_applications (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  earner_id TEXT NOT NULL,
  status TEXT DEFAULT 'accepted',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(task_id, earner_id),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (earner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payment_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  reference TEXT UNIQUE NOT NULL,
  user_id TEXT,
  amount REAL NOT NULL,
  payload TEXT,
  processed_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS activation_payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT,
  role TEXT DEFAULT 'earner',
  amount REAL NOT NULL,
  method TEXT DEFAULT 'paystack',
  reference TEXT UNIQUE,
  proof_image TEXT,
  sender_name TEXT,
  sender_number TEXT,
  status TEXT DEFAULT 'pending',
  admin_note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cloudinary_assets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_email TEXT,
  folder TEXT NOT NULL,
  asset_type TEXT NOT NULL,
  public_id TEXT UNIQUE NOT NULL,
  secure_url TEXT NOT NULL,
  resource_type TEXT DEFAULT 'image',
  format TEXT,
  bytes INTEGER DEFAULT 0,
  width INTEGER DEFAULT 0,
  height INTEGER DEFAULT 0,
  reference_id TEXT,
  review_status TEXT DEFAULT 'pending',
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS marketplace_products (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  price_ngn REAL NOT NULL,
  vendor_id TEXT NOT NULL,
  vendor_name TEXT NOT NULL,
  commission_rate REAL DEFAULT 0.30,
  r2_file_key TEXT,
  delivery_type TEXT DEFAULT 'download',
  badge TEXT,
  is_active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS marketplace_orders (
  id TEXT PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL,
  email TEXT,
  product_id TEXT NOT NULL,
  product_title TEXT NOT NULL,
  category TEXT NOT NULL,
  amount REAL NOT NULL,
  platform_fee REAL DEFAULT 0,
  vendor_amount REAL DEFAULT 0,
  vendor_id TEXT,
  status TEXT DEFAULT 'pending',
  delivery_unlocked INTEGER DEFAULT 0,
  download_url TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  verified_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  role TEXT DEFAULT 'superadmin',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

DELETE FROM admin_users WHERE LOWER(email) != 'bunnysusanfabio@gmail.com';
INSERT OR IGNORE INTO admin_users (id, email, role)
VALUES ('admin_primary', 'bunnysusanfabio@gmail.com', 'superadmin');

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wallets_user_id ON wallets(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_reference ON transactions(reference);
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_reference ON deposits(reference);
CREATE INDEX IF NOT EXISTS idx_deposits_paystack_ref ON deposits(paystack_reference);
CREATE INDEX IF NOT EXISTS idx_deposits_user_id ON deposits(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_withdrawals_reference ON withdrawals(reference);
CREATE INDEX IF NOT EXISTS idx_withdrawals_user_id ON withdrawals(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_transactions_reference ON wallet_transactions(reference);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_id ON wallet_transactions(user_id);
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
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_events_reference ON payment_events(reference);

-- Location Verification & Permission Tables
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

CREATE TABLE IF NOT EXISTS location_verifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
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
  provider TEXT DEFAULT 'google_geocoding',
  place_id TEXT,
  verified_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS location_update_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  country TEXT DEFAULT '',
  state TEXT DEFAULT '',
  city TEXT DEFAULT '',
  latitude REAL,
  longitude REAL,
  accuracy REAL,
  permission_status TEXT NOT NULL DEFAULT 'pending',
  verification_status TEXT NOT NULL DEFAULT 'Verification pending',
  verification_method TEXT NOT NULL DEFAULT 'pending',
  action TEXT NOT NULL DEFAULT 'location_updated',
  actor_user_id TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_locations_user ON user_locations(user_id);
CREATE INDEX IF NOT EXISTS idx_user_locations_status ON user_locations(verification_status, permission_status);
CREATE INDEX IF NOT EXISTS idx_user_locations_geo ON user_locations(country, state, city);
CREATE UNIQUE INDEX IF NOT EXISTS idx_location_perm_user ON location_permissions(user_id);
CREATE INDEX IF NOT EXISTS idx_location_ver_user ON location_verifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_location_hist_user ON location_update_history(user_id, created_at DESC);
