-- Coco City Top Operators Leaderboard (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  livery INTEGER NOT NULL DEFAULT 14886543,
  deliveries INTEGER NOT NULL DEFAULT 0,
  earnings REAL NOT NULL DEFAULT 0,
  rating_sum REAL NOT NULL DEFAULT 0,
  on_time_count INTEGER NOT NULL DEFAULT 0,
  clean_runs INTEGER NOT NULL DEFAULT 0,
  distance_m REAL NOT NULL DEFAULT 0,
  last_run_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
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

CREATE INDEX IF NOT EXISTS idx_players_deliveries ON players(deliveries);
CREATE INDEX IF NOT EXISTS idx_runs_player_created ON runs(player_id, created_at);
