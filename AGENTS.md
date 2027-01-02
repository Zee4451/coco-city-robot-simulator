# Coco City Robot Simulator — Workspace Rules

## Realtime Multiplayer & Arena Physics (`src/arena/`, `worker/`)
- **Always ship smooth netcode:** client-side prediction at 60 Hz using the exact shared `stepSingleKart()` helper, monotonic `seq` + server `lastAckSeq` reconciliation, `100 ms` snapshot interpolation buffer for remote karts/projectiles, and React HUD `emitState()` throttled to `<= 10 Hz` during active matches.
- **Avoid constructor bot pre-fill before adding humans:** construct `ArenaSim` without `targetPlayers` when adding a human first, then call `fillBots(MAX_ROOM_PLAYERS)` after `addPlayer(human)`.
- **Keep `src/arena/shared.ts` and `src/arena/maps.ts` pure zero-DOM** (no `window`, `document`, or Three.js imports) so both Vite client and Cloudflare Durable Object share identical physics.
- **Never pollute live D1** with leftover test accounts; delete temporary players/sessions/runs/battle_stats/auth_attempts after any live API or WebSocket verification.

## Cloudflare Worker Deploy & D1
- Deploy Worker ES modules via `cloudflare_cloudflare` `execute` using plain module source strings (never hand-pasted base64) with exact `.length` assertions before `PUT`.
- When running D1 REST queries via `/d1/database/{id}/query`, send **one statement per request** when using `params` (multi-statement parameterized queries return HTTP 400 code 7400).
- Preserve all existing bindings (`DB` D1 + `BATTLE_ROOM` SQLite DO) and `subdomain.enabled = true`.

## Windows PowerShell 5.1 & Verification
- Do not use complex quoted `node -e` one-liners or `&&`/`||` in PowerShell 5.1 — write short scratch `.mjs` files instead and separate independent commands with `;`.
- `git push` writes progress to stderr (PS 5.1 may print `NativeCommandError` even on success); verify pushes via commit range output or `git log -1`.
- Use system Google Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`) for Playwright scripts; verify exact screenshot paths reported by subagents before reading them.

## Security & Browser Safety
- Keep `autoComplete="off"` and `noBlur` on modal/gate inputs/panels (`PasswordGate`, `PlayerAuthGate`, `Panel`) to prevent Brave autofill/GPU crashes; never commit plaintext passwords or secrets (`coco2026` stays salted SHA-256).
- Preserve `window.coco`, `window.cocoArena`, and existing `localStorage` keys (`cococity.save.v1`, `cococity.settings.v1`, `cococity.auth.v1`, `cococity.access.v1`).
