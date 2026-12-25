-- D1 Migration: Ensure deposits & wallet_transactions support complete cdsure wallet funding & receipts
-- Preserves all existing data; safe to apply onto existing cds-ure-task-asker-db.

ALTER TABLE deposits ADD COLUMN email TEXT;
ALTER TABLE deposits ADD COLUMN currency TEXT DEFAULT 'NGN';
ALTER TABLE deposits ADD COLUMN completed_at TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_reference ON deposits(reference);
CREATE INDEX IF NOT EXISTS idx_deposits_user_id ON deposits(user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_transactions_reference ON wallet_transactions(reference);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_id ON wallet_transactions(user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_reference ON transactions(reference);
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_events_reference ON payment_events(reference);
