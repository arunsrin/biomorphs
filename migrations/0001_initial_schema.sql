-- Biomorphs D1 Initial Schema (v1)
-- Supports guest-free local accounts, extensible auth identities (future Google/Passkey),
-- Cryo-Vault specimens, public read-only share links (/s/<slug>), R2 snapshot keys,
-- branching lineages, Species Codex unlocks, Daily Biome progress, and user settings.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_subject TEXT NOT NULL,
  password_hash TEXT,
  password_salt TEXT,
  password_iterations INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (provider, provider_subject)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS recovery_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  used_at INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_recovery_codes_user_id ON recovery_codes(user_id);

CREATE TABLE IF NOT EXISTS specimens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  genome_json TEXT NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1,
  generation INTEGER NOT NULL DEFAULT 0,
  fitness INTEGER NOT NULL DEFAULT 0,
  biome_json TEXT NOT NULL,
  parent_specimen_id TEXT,
  share_slug TEXT UNIQUE,
  is_public INTEGER NOT NULL DEFAULT 0,
  snapshot_r2_key TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (parent_specimen_id) REFERENCES specimens(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_specimens_user_created ON specimens(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_specimens_public_slug ON specimens(is_public, share_slug);

CREATE TABLE IF NOT EXISTS lineage_nodes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  parent_node_id TEXT,
  generation INTEGER NOT NULL,
  genome_json TEXT NOT NULL,
  biome_json TEXT NOT NULL,
  fitness INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (parent_node_id) REFERENCES lineage_nodes(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_lineage_user_run ON lineage_nodes(user_id, run_id, generation);

CREATE TABLE IF NOT EXISTS codex_unlocks (
  user_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  unlocked_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, entry_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS daily_progress (
  user_id TEXT NOT NULL,
  date_utc TEXT NOT NULL,
  biome_seed TEXT NOT NULL,
  best_fitness INTEGER NOT NULL,
  generations_used INTEGER NOT NULL,
  completed_at INTEGER,
  PRIMARY KEY (user_id, date_utc),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
