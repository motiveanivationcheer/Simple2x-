import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { VERIFIED_BSC_SEED_TOKENS } from '../lib/database';
import { PLATFORM_FEE_PERCENT, DEFAULT_COIN_CREATION_FEE_BNB } from '../utils/fees';
import {
  DEFAULT_TELEGRAM_COMMUNITY_URL,
  DEFAULT_WHATSAPP_COMMUNITY_URL,
} from '../utils/communityLinks';

const DB_FILE = path.resolve('./.cdsure-dev.sqlite');

let dbInstance: DatabaseSync | null = null;

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string) {
  try {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (cols.length > 0 && !cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  } catch {
    // Ignore if table not yet created
  }
}

export function getLocalDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  let db = new DatabaseSync(DB_FILE);
  try {
    const check = db.prepare('PRAGMA quick_check').get() as { quick_check?: string } | undefined;
    if (check?.quick_check !== 'ok') {
      throw new Error('Malformed local SQLite');
    }
  } catch {
    try {
      db.close();
    } catch {}
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.rmSync(`${DB_FILE}${suffix}`, { force: true });
      } catch {}
    }
    db = new DatabaseSync(DB_FILE);
  }
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      firebase_uid TEXT,
      name TEXT,
      full_name TEXT,
      email TEXT UNIQUE,
      phone TEXT,
      role TEXT DEFAULT 'trader',
      requested_role TEXT DEFAULT 'trader',
      payment_status TEXT DEFAULT 'active',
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
      is_activated INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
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

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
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
      proof_url TEXT,
      reference TEXT UNIQUE,
      payment_method TEXT DEFAULT 'bnb_onchain',
      status TEXT DEFAULT 'pending',
      payment_status TEXT DEFAULT 'pending',
      failure_reason TEXT,
      admin_id TEXT,
      admin_note TEXT,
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

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      reference TEXT UNIQUE NOT NULL,
      tx_hash TEXT,
      user_id TEXT NOT NULL,
      email TEXT,
      product_id TEXT,
      amount REAL NOT NULL,
      gross_amount REAL DEFAULT 0,
      fee_amount REAL DEFAULT 0,
      platform_fee REAL DEFAULT 0,
      fee REAL DEFAULT 0,
      net_amount REAL NOT NULL,
      currency TEXT DEFAULT 'BNB',
      chain_id INTEGER DEFAULT 56,
      payment_gateway TEXT DEFAULT 'bnb_chain',
      payment_method TEXT DEFAULT 'bnb_onchain',
      description TEXT,
      status TEXT DEFAULT 'pending',
      transaction_type TEXT NOT NULL,
      gateway_response TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      completed_at TEXT,
      verified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS tokens (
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

    CREATE TABLE IF NOT EXISTS token_holdings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_id TEXT NOT NULL,
      contract_address TEXT NOT NULL,
      symbol TEXT NOT NULL,
      balance REAL DEFAULT 0,
      avg_buy_price_bnb REAL DEFAULT 0,
      total_cost_bnb REAL DEFAULT 0,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, contract_address),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS coin_creations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT,
      name TEXT NOT NULL,
      symbol TEXT NOT NULL,
      description TEXT,
      logo_url TEXT,
      total_supply TEXT NOT NULL,
      decimals INTEGER DEFAULT 18,
      token_type TEXT DEFAULT 'standard',
      contract_address TEXT UNIQUE,
      deploy_tx_hash TEXT UNIQUE,
      fee_tx_hash TEXT UNIQUE,
      fee_bnb REAL DEFAULT 0,
      gas_estimate_bnb REAL DEFAULT 0,
      deployer_address TEXT,
      approval_status TEXT DEFAULT 'pending',
      deploy_status TEXT DEFAULT 'awaiting_payment',
      source_verified INTEGER DEFAULT 1,
      admin_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      deployed_at TEXT,
      approved_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS marketplace_orders (
      id TEXT PRIMARY KEY,
      reference TEXT UNIQUE NOT NULL,
      tx_hash TEXT UNIQUE,
      user_id TEXT NOT NULL,
      email TEXT,
      order_side TEXT DEFAULT 'buy',
      token_id TEXT,
      contract_address TEXT,
      token_symbol TEXT,
      token_amount REAL DEFAULT 0,
      bnb_amount REAL DEFAULT 0,
      fee_bnb REAL DEFAULT 0,
      net_bnb REAL DEFAULT 0,
      price_bnb REAL DEFAULT 0,
      gas_fee_bnb REAL DEFAULT 0,
      execution_mode TEXT DEFAULT 'pancakeswap_v2',
      product_id TEXT,
      product_title TEXT,
      category TEXT,
      amount REAL DEFAULT 0,
      platform_fee REAL DEFAULT 0,
      vendor_amount REAL DEFAULT 0,
      vendor_id TEXT,
      status TEXT DEFAULT 'pending',
      delivery_unlocked INTEGER DEFAULT 0,
      download_url TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      verified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS supported_networks (
      id TEXT PRIMARY KEY,
      chain_id INTEGER UNIQUE NOT NULL,
      name TEXT NOT NULL,
      native_currency TEXT NOT NULL,
      symbol TEXT NOT NULL,
      rpc_url TEXT NOT NULL,
      explorer_url TEXT NOT NULL,
      required_confirmations INTEGER DEFAULT 2,
      is_active INTEGER DEFAULT 1,
      is_default INTEGER DEFAULT 1,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS watchlists (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_id TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, token_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS security_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      user_email TEXT,
      event_type TEXT NOT NULL,
      severity TEXT DEFAULT 'info',
      ip_address TEXT,
      tx_hash TEXT,
      details TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      role TEXT DEFAULT 'superadmin',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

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

    CREATE TABLE IF NOT EXISTS cloudinary_images (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT,
      user_name TEXT,
      category TEXT NOT NULL,
      folder TEXT NOT NULL,
      public_id TEXT UNIQUE NOT NULL,
      secure_url TEXT NOT NULL,
      format TEXT,
      bytes INTEGER DEFAULT 0,
      width INTEGER DEFAULT 0,
      height INTEGER DEFAULT 0,
      status TEXT DEFAULT 'approved',
      related_id TEXT,
      review_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      reviewed_at TEXT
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
  `);

  // Additive migrations for existing local SQLite databases
  ensureColumn(db, 'users', 'firebase_uid', 'TEXT');
  ensureColumn(db, 'users', 'full_name', 'TEXT');
  ensureColumn(db, 'users', 'activation_proof_url', 'TEXT');
  ensureColumn(db, 'users', 'account_status', "TEXT DEFAULT 'active'");
  ensureColumn(db, 'users', 'wallet_address', 'TEXT');
  ensureColumn(db, 'users', 'bnb_balance', 'REAL DEFAULT 0');
  ensureColumn(db, 'users', 'avatar_url', 'TEXT');
  ensureColumn(db, 'wallets', 'bnb_balance', 'REAL DEFAULT 0');
  ensureColumn(db, 'wallets', 'wallet_address', 'TEXT');
  ensureColumn(db, 'deposits', 'tx_hash', 'TEXT');
  ensureColumn(db, 'deposits', 'from_address', 'TEXT');
  ensureColumn(db, 'deposits', 'to_address', 'TEXT');
  ensureColumn(db, 'deposits', 'chain_id', 'INTEGER DEFAULT 56');
  ensureColumn(db, 'deposits', 'block_number', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'deposits', 'confirmations', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'deposits', 'fee', 'REAL DEFAULT 0');
  ensureColumn(db, 'deposits', 'payment_status', "TEXT DEFAULT 'pending'");
  ensureColumn(db, 'deposits', 'failure_reason', 'TEXT');
  ensureColumn(db, 'deposits', 'verified_at', 'TEXT');
  ensureColumn(db, 'deposits', 'completed_at', 'TEXT');
  ensureColumn(db, 'deposits', 'updated_at', 'TEXT');
  ensureColumn(db, 'withdrawals', 'currency', "TEXT DEFAULT 'BNB'");
  ensureColumn(db, 'withdrawals', 'destination_address', 'TEXT');
  ensureColumn(db, 'withdrawals', 'network', "TEXT DEFAULT 'BNB Smart Chain Mainnet'");
  ensureColumn(db, 'withdrawals', 'tx_hash', 'TEXT');
  ensureColumn(db, 'withdrawals', 'fee', 'REAL DEFAULT 0');
  ensureColumn(db, 'withdrawals', 'funds_reserved', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'withdrawals', 'restored_at', 'TEXT');
  ensureColumn(db, 'withdrawals', 'updated_at', 'TEXT');
  ensureColumn(db, 'transactions', 'tx_hash', 'TEXT');
  ensureColumn(db, 'transactions', 'chain_id', 'INTEGER DEFAULT 56');
  ensureColumn(db, 'transactions', 'fee', 'REAL DEFAULT 0');
  ensureColumn(db, 'transactions', 'payment_method', "TEXT DEFAULT 'bnb_onchain'");
  ensureColumn(db, 'transactions', 'description', 'TEXT');
  ensureColumn(db, 'transactions', 'completed_at', 'TEXT');
  ensureColumn(db, 'wallet_transactions', 'tx_hash', 'TEXT');
  ensureColumn(db, 'marketplace_orders', 'tx_hash', 'TEXT');
  ensureColumn(db, 'marketplace_orders', 'order_side', "TEXT DEFAULT 'buy'");
  ensureColumn(db, 'marketplace_orders', 'token_id', 'TEXT');
  ensureColumn(db, 'marketplace_orders', 'contract_address', 'TEXT');
  ensureColumn(db, 'marketplace_orders', 'token_symbol', 'TEXT');
  ensureColumn(db, 'marketplace_orders', 'token_amount', 'REAL DEFAULT 0');
  ensureColumn(db, 'marketplace_orders', 'bnb_amount', 'REAL DEFAULT 0');
  ensureColumn(db, 'marketplace_orders', 'fee_bnb', 'REAL DEFAULT 0');
  ensureColumn(db, 'marketplace_orders', 'net_bnb', 'REAL DEFAULT 0');
  ensureColumn(db, 'marketplace_orders', 'price_bnb', 'REAL DEFAULT 0');
  ensureColumn(db, 'marketplace_orders', 'gas_fee_bnb', 'REAL DEFAULT 0');
  ensureColumn(db, 'marketplace_orders', 'execution_mode', "TEXT DEFAULT 'pancakeswap_v2'");

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid);
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_wallet_address ON users(wallet_address);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_wallets_user_id ON wallets(user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_tx_hash ON deposits(tx_hash);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_reference ON deposits(reference);
    CREATE INDEX IF NOT EXISTS idx_deposits_user_id ON deposits(user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_withdrawals_reference ON withdrawals(reference);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_withdrawals_tx_hash ON withdrawals(tx_hash);
    CREATE INDEX IF NOT EXISTS idx_withdrawals_user_id ON withdrawals(user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_reference ON transactions(reference);
    CREATE INDEX IF NOT EXISTS idx_transactions_tx_hash ON transactions(tx_hash);
    CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_reference ON wallet_transactions(reference);
    CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_id ON wallet_transactions(user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tokens_contract ON tokens(contract_address);
    CREATE INDEX IF NOT EXISTS idx_tokens_symbol ON tokens(symbol);
    CREATE INDEX IF NOT EXISTS idx_token_holdings_user ON token_holdings(user_id);
    CREATE INDEX IF NOT EXISTS idx_coin_creations_user ON coin_creations(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON marketplace_orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_security_logs_created ON security_logs(created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_user_locations_user ON user_locations(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_locations_status ON user_locations(verification_status, permission_status);
    CREATE INDEX IF NOT EXISTS idx_user_locations_geo ON user_locations(country, state, city);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_location_perm_user ON location_permissions(user_id);
    CREATE INDEX IF NOT EXISTS idx_location_ver_user ON location_verifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_location_hist_user ON location_update_history(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_mkt_tokens_contract ON marketplace_tokens(contract_address);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_trading_pairs_symbol ON trading_pairs(pair_symbol);
    CREATE INDEX IF NOT EXISTS idx_trade_orders_user ON trade_orders(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_trade_history_user ON trade_history(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_screenshot_sub_user ON screenshot_submissions(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_referrals_referrer_id ON referrals(referrer_id);
  `);

  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO supported_networks (id, chain_id, name, native_currency, symbol, rpc_url, explorer_url, required_confirmations, is_active, is_default, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`
  ).run(
    'net_bsc_mainnet',
    56,
    'BNB Smart Chain Mainnet',
    'BNB',
    'BNB',
    'https://bsc-dataseed.binance.org/',
    'https://bscscan.com',
    2,
    nowIso
  );

  const insertToken = db.prepare(
    `INSERT OR IGNORE INTO tokens (id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertCryptoToken = db.prepare(
    `INSERT OR IGNORE INTO crypto_tokens (id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertMarketplaceToken = db.prepare(
    `INSERT OR IGNORE INTO marketplace_tokens (id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertPair = db.prepare(
    `INSERT OR IGNORE INTO trading_pairs (id, pair_symbol, base_symbol, quote_symbol, base_token_id, quote_token_id, base_contract, quote_contract, dex_name, last_price_bnb, last_price_usd, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PancakeSwap V2', ?, ?, 1, ?, ?)`
  );
  for (const t of VERIFIED_BSC_SEED_TOKENS) {
    const addrLower = t.contract_address.toLowerCase();
    for (const stmt of [insertToken, insertCryptoToken, insertMarketplaceToken]) {
      stmt.run(
        t.id,
        addrLower,
        t.name,
        t.symbol,
        t.decimals,
        t.logo_url,
        t.description,
        t.category,
        t.price_usd,
        t.price_bnb,
        t.market_cap_usd,
        t.change_24h,
        t.volume_24h_usd,
        t.is_verified,
        t.tradable,
        t.sellable,
        t.source,
        nowIso,
        nowIso
      );
    }
    if (t.symbol !== 'WBNB') {
      insertPair.run(
        `pair_${t.symbol.toLowerCase()}_bnb`,
        `${t.symbol}/BNB`,
        t.symbol,
        'BNB',
        t.id,
        'tok_bnb_native',
        addrLower,
        '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c',
        t.price_bnb,
        t.price_usd,
        nowIso,
        nowIso
      );
    }
    if (t.symbol !== 'USDT') {
      insertPair.run(
        `pair_${t.symbol.toLowerCase()}_usdt`,
        `${t.symbol}/USDT`,
        t.symbol,
        'USDT',
        t.id,
        'tok_usdt_bsc',
        addrLower,
        '0x55d398326f99059ff775485246999027b3197955',
        t.price_bnb,
        t.price_usd,
        nowIso,
        nowIso
      );
    }
  }

  const insertSetting = db.prepare(`INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)`);
  insertSetting.run('platform_fee_percent', String(PLATFORM_FEE_PERCENT), nowIso);
  insertSetting.run('coin_creation_fee_bnb', String(DEFAULT_COIN_CREATION_FEE_BNB), nowIso);
  insertSetting.run('required_confirmations', '2', nowIso);
  insertSetting.run('bnb_chain_id', '56', nowIso);
  insertSetting.run('bnb_rpc_url', 'https://bsc-dataseed.binance.org/', nowIso);
  insertSetting.run('bnb_receiving_wallet', '', nowIso);
  insertSetting.run('telegram_community_url', DEFAULT_TELEGRAM_COMMUNITY_URL, nowIso);
  insertSetting.run('whatsapp_community_url', DEFAULT_WHATSAPP_COMMUNITY_URL, nowIso);

  db.exec(`DELETE FROM admin_users WHERE LOWER(email) != 'bunnysusanfabio@gmail.com'`);
  db.prepare(`INSERT OR IGNORE INTO admin_users (id, email, role) VALUES (?, ?, ?)`).run(
    'admin_primary',
    'bunnysusanfabio@gmail.com',
    'superadmin'
  );

  dbInstance = db;
  return dbInstance;
}

export function getActivationFeeSettings(db: DatabaseSync) {
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return {
    platform_fee_percent: Number(map.platform_fee_percent ?? PLATFORM_FEE_PERCENT),
    coin_creation_fee_bnb: Number(map.coin_creation_fee_bnb ?? DEFAULT_COIN_CREATION_FEE_BNB),
    required_confirmations: Number(map.required_confirmations ?? 2),
  };
}
