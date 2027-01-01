# Coco City Leaderboard Worker

Zero-dependency Cloudflare Worker + D1 backend powering unique username/password accounts, cross-device cloud saves, and the **Top Operators** global leaderboard.

## Fresh Deploy (4 Steps)

1. **Create the D1 database** (from `worker/`):
   ```bash
   npx wrangler d1 create coco-city-leaderboard
   ```
   Copy the returned `database_id` into `worker/wrangler.toml`.

2. **Apply `schema.sql`** (or for an existing live DB, apply `migrations/001_accounts_cloud_save.sql` instead):
   ```bash
   npx wrangler d1 execute coco-city-leaderboard --remote --file=./schema.sql
   ```

3. **Deploy the Worker**:
   ```bash
   npx wrangler deploy
   ```
   Note the deployed URL (e.g. `https://coco-city-leaderboard.<subdomain>.workers.dev`).

4. **Configure GitHub Pages build variable**:
   In GitHub repo **Settings → Secrets and variables → Actions → Variables**, add:
   - Name: `VITE_LEADERBOARD_API`
   - Value: your Worker URL (no trailing slash)

   Re-run the **Deploy to GitHub Pages** workflow (or push to `main`). When `VITE_LEADERBOARD_API` is unset, the app stays in local preview mode without errors.

## Existing Live DB Migration

To upgrade an existing v1 D1 database without dropping tables (preserving archived legacy players safely with `password_hash IS NULL`):

```bash
npx wrangler d1 execute coco-city-leaderboard --remote --file=./migrations/001_accounts_cloud_save.sql
npx wrangler d1 execute coco-city-leaderboard --remote --file=./migrations/002_battle_stats.sql
```

## Endpoints

- `POST /api/auth/register` — `{ username, password, livery?, initialSave? }` → `201 { playerId, token, expiresAt, username, livery, save, saveUpdatedAt, stats, rank, totalPlayers }`
- `POST /api/auth/login` — `{ username, password }` → `200` (same shape as register) or `401` / `429`
- `POST /api/auth/logout` — `Bearer <token>` → `200 { ok: true }`
- `GET /api/auth/me` — `Bearer <token>` → `{ playerId, username, name, livery, save, saveUpdatedAt, stats, rank, totalPlayers }`
- `PUT /api/save` — `Bearer <token>`, `{ save, updatedAt? }` → `{ ok, save, saveUpdatedAt, livery }` (`409` if stale)
- `PATCH /api/profile` — `Bearer <token>`, `{ livery }` (username is locked)
- `POST /api/score` — `Bearer <token>`, `{ mode, challengeId?, restaurant, customer, distance, elapsed, limit, condition, collisions }`
- `GET /api/leaderboard?limit=50&playerId=...` — `{ rows, me, totalPlayers, updatedAt }` (verified password accounts only)
- `GET /api/battle/ws?room=<code>&quick=<0|1>&bots=<0|1>` — WebSocket upgrade to SQLite Durable Object `BattleRoom` (first message `{ type: "auth", token }`)
- `GET /api/battle/leaderboard?limit=50` — `{ rows, totalPlayers, updatedAt }` (Battle Arena standings sorted by `wins DESC, kills DESC, kdDiff DESC`)
- `POST /api/register` — `410 Gone` (retired)
- `GET /api/health` — `{ ok, time }`
