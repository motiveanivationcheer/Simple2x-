-- Migration 0003: Mandatory 30% Platform Fee Accounting, Withdrawal Reservation & Unified Transaction Ledger
-- Preserves all existing tables and records.

-- 1. Enforce ₦5,000 worker activation fee (upgrading default 2000 if unmodified)
UPDATE app_settings
SET value = '5000', updated_at = CURRENT_TIMESTAMP
WHERE key = 'earner_activation_fee' AND value = '2000';

INSERT OR IGNORE INTO app_settings (key, value) VALUES
  ('earner_activation_fee', '5000'),
  ('employer_activation_fee', '5000'),
  ('activation_bonus_earner', '0'),
  ('activation_bonus_employer', '0');

-- 2. Extend deposits with gross/fee/net accounting columns
ALTER TABLE deposits ADD COLUMN gross_amount REAL DEFAULT 0;
ALTER TABLE deposits ADD COLUMN platform_fee REAL DEFAULT 0;
ALTER TABLE deposits ADD COLUMN net_amount REAL DEFAULT 0;
ALTER TABLE deposits ADD COLUMN transaction_type TEXT DEFAULT 'deposit';

UPDATE deposits
SET gross_amount = COALESCE(NULLIF(gross_amount, 0), amount),
    platform_fee = COALESCE(platform_fee, 0),
    net_amount = COALESCE(NULLIF(net_amount, 0), amount),
    transaction_type = COALESCE(NULLIF(transaction_type, ''), 'deposit');

-- 3. Extend withdrawals with gross/fee/net + reservation/restoration guards
ALTER TABLE withdrawals ADD COLUMN gross_amount REAL DEFAULT 0;
ALTER TABLE withdrawals ADD COLUMN platform_fee REAL DEFAULT 0;
ALTER TABLE withdrawals ADD COLUMN net_amount REAL DEFAULT 0;
ALTER TABLE withdrawals ADD COLUMN transaction_type TEXT DEFAULT 'withdrawal';
ALTER TABLE withdrawals ADD COLUMN reference TEXT;
ALTER TABLE withdrawals ADD COLUMN completed_at TEXT;
ALTER TABLE withdrawals ADD COLUMN funds_reserved INTEGER DEFAULT 0;
ALTER TABLE withdrawals ADD COLUMN restored_at TEXT;

UPDATE withdrawals
SET gross_amount = COALESCE(NULLIF(gross_amount, 0), amount),
    platform_fee = COALESCE(platform_fee, 0),
    net_amount = COALESCE(NULLIF(net_amount, 0), amount),
    transaction_type = COALESCE(NULLIF(transaction_type, ''), 'withdrawal'),
    reference = COALESCE(NULLIF(reference, ''), id);

-- 4. Extend wallet_transactions with normalized columns
ALTER TABLE wallet_transactions ADD COLUMN gross_amount REAL DEFAULT 0;
ALTER TABLE wallet_transactions ADD COLUMN platform_fee REAL DEFAULT 0;
ALTER TABLE wallet_transactions ADD COLUMN transaction_type TEXT;
ALTER TABLE wallet_transactions ADD COLUMN completed_at TEXT;

UPDATE wallet_transactions
SET gross_amount = COALESCE(NULLIF(gross_amount, 0), amount),
    platform_fee = COALESCE(NULLIF(platform_fee, 0), fee_amount, 0),
    transaction_type = COALESCE(NULLIF(transaction_type, ''), type);

-- 5. Extend transactions with gross/fee/completed_at columns
ALTER TABLE transactions ADD COLUMN gross_amount REAL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN platform_fee REAL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN completed_at TEXT;

UPDATE transactions
SET gross_amount = COALESCE(NULLIF(gross_amount, 0), amount),
    platform_fee = COALESCE(NULLIF(platform_fee, 0), fee_amount, 0),
    completed_at = COALESCE(completed_at, verified_at);

-- 6. Supporting indexes for fast lookups and duplicate protection
CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_reference ON deposits(reference);
CREATE UNIQUE INDEX IF NOT EXISTS idx_withdrawals_reference ON withdrawals(reference);
CREATE INDEX IF NOT EXISTS idx_withdrawals_user_id ON withdrawals(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_transactions_reference ON wallet_transactions(reference);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_id ON wallet_transactions(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_reference ON transactions(reference);
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id);
