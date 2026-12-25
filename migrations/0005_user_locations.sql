-- Migration: User Location Verification, Permissions, Verifications & History Tables
PRAGMA foreign_keys = ON;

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
