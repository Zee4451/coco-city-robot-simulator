-- Coco City Top Operators Leaderboard + Accounts + Cloud Save (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  username_norm TEXT,
  password_hash TEXT,
  password_salt TEXT,
  password_iters INTEGER NOT NULL DEFAULT 0,
  livery INTEGER NOT NULL DEFAULT 14886543,
  deliveries INTEGER NOT NULL DEFAULT 0,
  earnings REAL NOT NULL DEFAULT 0,
  rating_sum REAL NOT NULL DEFAULT 0,
  on_time_count INTEGER NOT NULL DEFAULT 0,
  clean_runs INTEGER NOT NULL DEFAULT 0,
  distance_m REAL NOT NULL DEFAULT 0,
  save_json TEXT,
  save_updated_at INTEGER NOT NULL DEFAULT 0,
  last_run_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_attempts (
  key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  challenge_id TEXT,
  distance_m REAL NOT NULL,
  elapsed_s REAL NOT NULL,
  limit_s REAL NOT NULL,
  condition INTEGER NOT NULL,
  collisions INTEGER NOT NULL,
  rating REAL NOT NULL,
  pay REAL NOT NULL,
  tip REAL NOT NULL,
  on_time INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS player_challenges (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  challenge_id TEXT NOT NULL,
  best_rating REAL NOT NULL,
  best_time_s REAL NOT NULL,
  PRIMARY KEY (player_id, challenge_id)
);

CREATE TABLE IF NOT EXISTS battle_stats (
  player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  wins INTEGER NOT NULL DEFAULT 0,
  kills INTEGER NOT NULL DEFAULT 0,
  deaths INTEGER NOT NULL DEFAULT 0,
  matches INTEGER NOT NULL DEFAULT 0,
  damage_dealt INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_players_username_norm
  ON players(username_norm)
  WHERE username_norm IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_players_deliveries ON players(deliveries);
CREATE INDEX IF NOT EXISTS idx_sessions_player ON sessions(player_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_runs_player_created ON runs(player_id, created_at);
CREATE INDEX IF NOT EXISTS idx_battle_stats_rank ON battle_stats(wins DESC, kills DESC);
