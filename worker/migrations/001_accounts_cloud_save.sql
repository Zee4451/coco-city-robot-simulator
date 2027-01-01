-- Non-destructive migration for unique username + password accounts & cloud save sync.
-- Existing legacy rows (e.g. archived players) remain intact with username_norm = NULL and password_hash = NULL.

ALTER TABLE players ADD COLUMN username_norm TEXT;
ALTER TABLE players ADD COLUMN password_hash TEXT;
ALTER TABLE players ADD COLUMN password_salt TEXT;
ALTER TABLE players ADD COLUMN password_iters INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN save_json TEXT;
ALTER TABLE players ADD COLUMN save_updated_at INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_players_username_norm
  ON players(username_norm)
  WHERE username_norm IS NOT NULL;

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_player ON sessions(player_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS auth_attempts (
  key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);
