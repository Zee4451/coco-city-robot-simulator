// Zero-dependency Cloudflare Worker + D1 backend for Coco City's Top Operators leaderboard.

interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta: {
    changes: number;
    duration?: number;
    last_row_id?: number;
  };
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result<unknown>>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface Env {
  DB: D1Database;
}

interface PlayerRow {
  id: string;
  token_hash: string;
  name: string;
  livery: number;
  deliveries: number;
  earnings: number;
  rating_sum: number;
  on_time_count: number;
  clean_runs: number;
  distance_m: number;
  last_run_at: number;
  updated_at: number;
}

interface RankedPlayerDbRow {
  id: string;
  name: string;
  livery: number;
  deliveries: number;
  earnings: number;
  rating_sum: number;
  on_time_count: number;
  clean_runs: number;
  updated_at: number;
  challenges_won: number;
}

interface LeaderboardRow {
  rank: number;
  playerId: string;
  name: string;
  livery: number;
  skillScore: number;
  avgRating: number;
  deliveries: number;
  earnings: number;
  onTimeRate: number;
  cleanRate: number;
  challengesWon: number;
}

interface InternalRankedRow extends LeaderboardRow {
  _rawAvg: number;
  _updatedAt: number;
}

const DEFAULT_LIVERY = 0xe3268f;
const MIN_RUN_INTERVAL_MS = 7000;
const CHALLENGE_WIN_RATING = 3.5;
const CHALLENGE_IDS = new Set(["crowd", "rain", "blocked", "battery", "narrow", "surprise"]);
const RANKED_MODES = new Set(["shift", "free", "challenge"]);
const ALLOWED_ORIGIN_RE = /^https:\/\/zee4451\.github\.io$|^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
const MAX_BODY_BYTES = 16 * 1024;
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/g;

function corsHeaders(request: Request): Headers {
  const headers = new Headers();
  headers.set("Vary", "Origin");
  const origin = request.headers.get("Origin");
  if (origin && ALLOWED_ORIGIN_RE.test(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    headers.set("Access-Control-Max-Age", "86400");
  }
  return headers;
}

function jsonResponse(request: Request, body: unknown, status = 200): Response {
  const headers = corsHeaders(request);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
}

function errorResponse(request: Request, error: string, status: number, extra?: Record<string, unknown>): Response {
  return jsonResponse(request, { error, ...extra }, status);
}

async function parseJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const raw = await request.text();
  if (!raw || raw.length > MAX_BODY_BYTES) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL_CHARS_RE, "").trim().replace(/\s+/g, " ").slice(0, maxLen);
}

function sanitizeName(value: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "Name must be a string" };
  }
  const cleaned = value.replace(CONTROL_CHARS_RE, "").trim().replace(/\s+/g, " ");
  if (cleaned.length < 2) {
    return { ok: false, error: "Name must be at least 2 characters" };
  }
  if (cleaned.length > 20) {
    return { ok: false, error: "Name must be at most 20 characters" };
  }
  return { ok: true, value: cleaned };
}

function sanitizeLivery(value: unknown, fallback = DEFAULT_LIVERY): { ok: true; value: number } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return { ok: true, value: fallback };
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 0xffffff) {
    return { ok: false, error: "Livery must be an integer RGB color (0..16777215)" };
  }
  return { ok: true, value };
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function generateTokenHex(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("Authorization");
  if (!header) return null;
  const match = /^Bearer\s+([a-fA-F0-9]{64})$/.exec(header.trim());
  return match ? match[1].toLowerCase() : null;
}

async function authenticatePlayer(request: Request, db: D1Database): Promise<PlayerRow | null> {
  const token = extractBearerToken(request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  return db
    .prepare(
      `SELECT id, token_hash, name, livery, deliveries, earnings, rating_sum, on_time_count, clean_runs, distance_m, last_run_at, updated_at
       FROM players WHERE token_hash = ?`
    )
    .bind(tokenHash)
    .first<PlayerRow>();
}

function computeSkillStats(row: {
  deliveries: number;
  rating_sum: number;
  on_time_count: number;
  clean_runs: number;
  challenges_won: number;
}) {
  const deliveries = Number(row.deliveries) || 0;
  const challengesWon = Number(row.challenges_won) || 0;
  if (deliveries <= 0) {
    return {
      skillScore: 0,
      avgRating: 0,
      rawAvg: 0,
      onTimeRate: 0,
      cleanRate: 0,
      challengesWon,
    };
  }
  const avg = row.rating_sum / deliveries;
  const bayesian = (avg * deliveries + 3.5 * 2) / (deliveries + 2);
  const onTimeRate = row.on_time_count / deliveries;
  const cleanRate = row.clean_runs / deliveries;
  const chalBonus = Math.min(challengesWon, 6) * 10;
  const skillScore = Math.round((bayesian * 100 + onTimeRate * 60 + cleanRate * 40 + chalBonus) * 10) / 10;
  return {
    skillScore,
    avgRating: Math.round(avg * 100) / 100,
    rawAvg: avg,
    onTimeRate: Math.round(onTimeRate * 1000) / 1000,
    cleanRate: Math.round(cleanRate * 1000) / 1000,
    challengesWon,
  };
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

async function fetchRankedPlayers(db: D1Database): Promise<InternalRankedRow[]> {
  const res = await db
    .prepare(
      `SELECT
         p.id,
         p.name,
         p.livery,
         p.deliveries,
         p.earnings,
         p.rating_sum,
         p.on_time_count,
         p.clean_runs,
         p.updated_at,
         COUNT(CASE WHEN pc.best_rating >= ? THEN 1 END) AS challenges_won
       FROM players p
       LEFT JOIN player_challenges pc ON pc.player_id = p.id
       WHERE p.deliveries > 0
       GROUP BY p.id`
    )
    .bind(CHALLENGE_WIN_RATING)
    .all<RankedPlayerDbRow>();

  const rows: InternalRankedRow[] = res.results.map((r) => {
    const s = computeSkillStats(r);
    return {
      rank: 0,
      playerId: r.id,
      name: r.name,
      livery: r.livery,
      skillScore: s.skillScore,
      avgRating: s.avgRating,
      deliveries: r.deliveries,
      earnings: roundMoney(r.earnings),
      onTimeRate: s.onTimeRate,
      cleanRate: s.cleanRate,
      challengesWon: s.challengesWon,
      _rawAvg: s.rawAvg,
      _updatedAt: r.updated_at,
    };
  });

  rows.sort((a, b) => {
    if (b.skillScore !== a.skillScore) return b.skillScore - a.skillScore;
    if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
    if (b._rawAvg !== a._rawAvg) return b._rawAvg - a._rawAvg;
    if (b.deliveries !== a.deliveries) return b.deliveries - a.deliveries;
    return a._updatedAt - b._updatedAt;
  });

  for (let i = 0; i < rows.length; i++) {
    rows[i].rank = i + 1;
  }
  return rows;
}

function toPublicRow(row: InternalRankedRow): LeaderboardRow {
  return {
    rank: row.rank,
    playerId: row.playerId,
    name: row.name,
    livery: row.livery,
    skillScore: row.skillScore,
    avgRating: row.avgRating,
    deliveries: row.deliveries,
    earnings: row.earnings,
    onTimeRate: row.onTimeRate,
    cleanRate: row.cleanRate,
    challengesWon: row.challengesWon,
  };
}

async function handleRegister(request: Request, env: Env): Promise<Response> {
  const body = await parseJsonBody(request);
  if (!body) return errorResponse(request, "Invalid JSON body", 400);

  const nameRes = sanitizeName(body.name);
  if (!nameRes.ok) return errorResponse(request, nameRes.error, 400);

  const liveryRes = sanitizeLivery(body.livery, DEFAULT_LIVERY);
  if (!liveryRes.ok) return errorResponse(request, liveryRes.error, 400);

  const playerId = crypto.randomUUID();
  const token = generateTokenHex();
  const tokenHash = await sha256Hex(token);
  const now = Date.now();

  await env.DB.prepare(
    `INSERT INTO players (id, token_hash, name, livery, deliveries, earnings, rating_sum, on_time_count, clean_runs, distance_m, last_run_at, updated_at)
     VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 0, ?)`
  )
    .bind(playerId, tokenHash, nameRes.value, liveryRes.value, now)
    .run();

  return jsonResponse(
    request,
    {
      playerId,
      token,
      name: nameRes.value,
      livery: liveryRes.value,
    },
    201
  );
}

async function handleProfile(request: Request, env: Env): Promise<Response> {
  const player = await authenticatePlayer(request, env.DB);
  if (!player) return errorResponse(request, "Unauthorized", 401);

  const body = await parseJsonBody(request);
  if (!body) return errorResponse(request, "Invalid JSON body", 400);

  let nextName = player.name;
  let nextLivery = player.livery;
  let changed = false;

  if ("name" in body && body.name !== undefined) {
    const nameRes = sanitizeName(body.name);
    if (!nameRes.ok) return errorResponse(request, nameRes.error, 400);
    nextName = nameRes.value;
    changed = true;
  }

  if ("livery" in body && body.livery !== undefined) {
    const liveryRes = sanitizeLivery(body.livery, player.livery);
    if (!liveryRes.ok) return errorResponse(request, liveryRes.error, 400);
    nextLivery = liveryRes.value;
    changed = true;
  }

  if (!changed) {
    return errorResponse(request, "Provide name or livery to update", 400);
  }

  await env.DB.prepare(`UPDATE players SET name = ?, livery = ?, updated_at = ? WHERE id = ?`)
    .bind(nextName, nextLivery, Date.now(), player.id)
    .run();

  return jsonResponse(request, {
    playerId: player.id,
    name: nextName,
    livery: nextLivery,
  });
}

async function handleScore(request: Request, env: Env): Promise<Response> {
  const player = await authenticatePlayer(request, env.DB);
  if (!player) return errorResponse(request, "Unauthorized", 401);

  const body = await parseJsonBody(request);
  if (!body) return errorResponse(request, "Invalid JSON body", 400);

  const mode = body.mode;
  if (mode === "observe") {
    return errorResponse(request, "Observe mode is unranked", 400);
  }
  if (mode === "training") {
    return errorResponse(request, "Training mode is unranked", 400);
  }
  if (typeof mode !== "string" || !RANKED_MODES.has(mode)) {
    return errorResponse(request, "Invalid mode", 400);
  }

  const rawChallenge = body.challengeId;
  let challengeId: string | null = null;
  if (rawChallenge !== undefined && rawChallenge !== null && rawChallenge !== "") {
    if (typeof rawChallenge !== "string" || !CHALLENGE_IDS.has(rawChallenge)) {
      return errorResponse(request, "Invalid challengeId", 400);
    }
    challengeId = rawChallenge;
  }

  const restaurant = sanitizeText(body.restaurant, 80);
  const customer = sanitizeText(body.customer, 80);
  if (!restaurant || !customer) {
    return errorResponse(request, "restaurant and customer are required", 400);
  }

  const distance = body.distance;
  const elapsed = body.elapsed;
  const limit = body.limit;
  const condition = body.condition;
  const collisions = body.collisions;

  if (typeof distance !== "number" || !Number.isFinite(distance) || distance < 0 || distance > 2020) {
    return errorResponse(request, "Invalid distance (must be 0..2020)", 400);
  }
  const minElapsed = 7.2 + distance / 5.0;
  if (typeof elapsed !== "number" || !Number.isFinite(elapsed) || elapsed < minElapsed || elapsed > 3600) {
    return errorResponse(request, "Invalid elapsed time", 400);
  }
  if (typeof limit !== "number" || !Number.isFinite(limit) || limit < 60 || limit > 4000) {
    return errorResponse(request, "Invalid limit (must be 60..4000)", 400);
  }
  if (typeof condition !== "number" || !Number.isInteger(condition) || condition < 0 || condition > 100) {
    return errorResponse(request, "Invalid condition (must be integer 0..100)", 400);
  }
  if (typeof collisions !== "number" || !Number.isInteger(collisions) || collisions < 0 || collisions > 500) {
    return errorResponse(request, "Invalid collisions (must be integer 0..500)", 400);
  }

  const now = Date.now();
  const minAllowedLastRun = now - MIN_RUN_INTERVAL_MS;
  if (player.last_run_at > minAllowedLastRun) {
    return errorResponse(request, "Rate limit exceeded; wait before submitting another run", 429, {
      retryAfterMs: player.last_run_at - minAllowedLastRun,
    });
  }

  // Server-side recomputation matching src/gameplay/missions.ts score() and makeMission()
  const onTime = elapsed <= limit;
  const late = onTime ? 0 : Math.min(2, (elapsed - limit) / 60 + 0.5);
  const rating = Math.round(Math.max(1, Math.min(5, 5 - (100 - condition) / 22 - collisions * 0.25 - late)) * 10) / 10;
  const pay = roundMoney(3.5 + distance * 0.018);
  const tip = roundMoney(Math.max(0, rating - 3) * 2);
  const totalPay = roundMoney(pay + tip);
  const isClean = collisions === 0;
  const runId = crypto.randomUUID();

  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO runs (id, player_id, mode, challenge_id, distance_m, elapsed_s, limit_s, condition, collisions, rating, pay, tip, on_time, created_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM players WHERE id = ? AND last_run_at <= ?)`
    ).bind(
      runId,
      player.id,
      mode,
      challengeId,
      distance,
      elapsed,
      limit,
      condition,
      collisions,
      rating,
      pay,
      tip,
      onTime ? 1 : 0,
      now,
      player.id,
      minAllowedLastRun
    ),
  ];

  if (challengeId !== null && rating >= CHALLENGE_WIN_RATING) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO player_challenges (player_id, challenge_id, best_rating, best_time_s)
         SELECT ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM players WHERE id = ? AND last_run_at <= ?)
         ON CONFLICT(player_id, challenge_id) DO UPDATE SET
           best_time_s = CASE
             WHEN excluded.best_rating > player_challenges.best_rating THEN excluded.best_time_s
             WHEN excluded.best_rating = player_challenges.best_rating AND excluded.best_time_s < player_challenges.best_time_s THEN excluded.best_time_s
             ELSE player_challenges.best_time_s
           END,
           best_rating = MAX(player_challenges.best_rating, excluded.best_rating)`
      ).bind(player.id, challengeId, rating, elapsed, player.id, minAllowedLastRun)
    );
  }

  statements.push(
    env.DB.prepare(
      `UPDATE players SET
         deliveries = deliveries + 1,
         earnings = ROUND(earnings + ?, 2),
         rating_sum = rating_sum + ?,
         on_time_count = on_time_count + ?,
         clean_runs = clean_runs + ?,
         distance_m = distance_m + ?,
         last_run_at = ?,
         updated_at = ?
       WHERE id = ? AND last_run_at <= ?`
    ).bind(
      totalPay,
      rating,
      onTime ? 1 : 0,
      isClean ? 1 : 0,
      distance,
      now,
      now,
      player.id,
      minAllowedLastRun
    )
  );

  const batchResults = await env.DB.batch(statements);
  const updateResult = batchResults[batchResults.length - 1];
  if (!updateResult || updateResult.meta.changes === 0) {
    return errorResponse(request, "Rate limit exceeded; wait before submitting another run", 429);
  }

  const ranked = await fetchRankedPlayers(env.DB);
  const me = ranked.find((r) => r.playerId === player.id);

  return jsonResponse(request, {
    accepted: true,
    rank: me ? me.rank : 1,
    totalPlayers: ranked.length,
    skillScore: me ? me.skillScore : 0,
    avgRating: me ? me.avgRating : rating,
    deliveries: me ? me.deliveries : player.deliveries + 1,
    earnings: me ? me.earnings : roundMoney(player.earnings + totalPay),
    onTimeRate: me ? me.onTimeRate : onTime ? 1 : 0,
    cleanRate: me ? me.cleanRate : isClean ? 1 : 0,
    challengesWon: me ? me.challengesWon : 0,
    run: {
      rating,
      pay,
      tip,
      onTime,
    },
  });
}

async function handleLeaderboard(request: Request, env: Env, url: URL): Promise<Response> {
  const limitParam = url.searchParams.get("limit");
  let limit = 50;
  if (limitParam !== null) {
    const parsed = Number.parseInt(limitParam, 10);
    if (Number.isFinite(parsed)) {
      limit = Math.max(1, Math.min(100, parsed));
    }
  }
  const playerId = url.searchParams.get("playerId")?.trim() || null;

  const ranked = await fetchRankedPlayers(env.DB);
  const rows = ranked.slice(0, limit).map(toPublicRow);
  const meRow = playerId ? ranked.find((r) => r.playerId === playerId) : undefined;

  return jsonResponse(request, {
    rows,
    me: meRow ? toPublicRow(meRow) : null,
    totalPlayers: ranked.length,
    updatedAt: Date.now(),
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    try {
      if (path === "/api/health" && request.method === "GET") {
        return jsonResponse(request, { ok: true, time: Date.now() });
      }
      if (path === "/api/register" && request.method === "POST") {
        return await handleRegister(request, env);
      }
      if (path === "/api/profile" && request.method === "PATCH") {
        return await handleProfile(request, env);
      }
      if (path === "/api/score" && request.method === "POST") {
        return await handleScore(request, env);
      }
      if (path === "/api/leaderboard" && request.method === "GET") {
        return await handleLeaderboard(request, env, url);
      }
      return errorResponse(request, "Not found", 404);
    } catch (err) {
      console.error("Worker error:", err);
      return errorResponse(request, "Internal server error", 500);
    }
  },
};
