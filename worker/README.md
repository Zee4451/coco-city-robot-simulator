# Coco City Leaderboard Worker

Zero-dependency Cloudflare Worker + D1 backend powering the **Top Operators** global leaderboard.

## 4-Step Deploy

1. **Create the D1 database** (from `worker/`):
   ```bash
   npx wrangler d1 create coco-city-leaderboard
   ```
   Copy the returned `database_id` into `worker/wrangler.toml`.

2. **Apply `schema.sql`**:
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

## Endpoints

- `POST /api/register` — `{ name, livery? }` → `{ playerId, token, name, livery }`
- `PATCH /api/profile` — `Bearer <token>`, `{ name?, livery? }` → `{ playerId, name, livery }`
- `POST /api/score` — `Bearer <token>`, `{ mode, challengeId?, restaurant, customer, distance, elapsed, limit, condition, collisions }`
- `GET /api/leaderboard?limit=50&playerId=...` — `{ rows, me, totalPlayers, updatedAt }`
- `GET /api/health` — `{ ok, time }`
