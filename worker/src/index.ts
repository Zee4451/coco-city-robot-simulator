// Zero-dependency Cloudflare Worker + D1 backend for Coco City accounts, cloud saves, and Top Operators leaderboard.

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
  name: string;
  username_norm: string | null;
  password_hash: string | null;
  password_salt: string | null;
  password_iters: number;
  livery: number;
  deliveries: number;
  earnings: number;
  rating_sum: number;
  on_time_count: number;
  clean_runs: number;
  distance_m: number;
  save_json: string | null;
  save_updated_at: number;
  last_run_at: number;
  updated_at: number;
}

interface AuthAttemptRow {
  key: string;
  failures: number;
  window_start: number;
  locked_until: number;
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

interface SaveHistoryEntry {
  restaurant: string;
  customer: string;
  rating: number;
  pay: number;
  time: number;
}

interface CloudSave {
  earnings: number;
  deliveries: number;
  distance: number;
  battery: number;
  health: number;
  history: SaveHistoryEntry[];
  challenges: Record<string, number>;
}

interface PlayerStats {
  skillScore: number;
  avgRating: number;
  deliveries: number;
  earnings: number;
  onTimeRate: number;
  cleanRate: number;
  challengesWon: number;
}

interface LeaderboardRow extends PlayerStats {
  rank: number;
  playerId: string;
  name: string;
  livery: number;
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
const MAX_BODY_BYTES = 24 * 1024;
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/g;
const USERNAME_RE = /^[a-zA-Z0-9 _-]+$/;

// Safe PBKDF2-SHA256 parameters for Cloudflare Workers Free tier (10ms CPU budget, workerd 100k hard cap).
const PBKDF2_ITERATIONS = 50_000;
const PBKDF2_MAX_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const KEY_BYTES = 32;
const DUMMY_SALT_HEX = "00".repeat(SALT_BYTES);
const DUMMY_HASH_HEX = "00".repeat(KEY_BYTES);

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_LOCK_MS = 15 * 60 * 1000;
const AUTH_MAX_FAILURES = 5;

const MAX_HISTORY_ITEMS = 20;
const MAX_EARNINGS = 1_000_000;
const MAX_DELIVERIES = 100_000;
const MAX_DISTANCE = 10_000_000;

function corsHeaders(request: Request): Headers {
  const headers = new Headers();
  headers.set("Vary", "Origin");
  const origin = request.headers.get("Origin");
  if (origin && ALLOWED_ORIGIN_RE.test(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    headers.set("Access-Control-Expose-Headers", "Retry-After");
    headers.set("Access-Control-Max-Age", "86400");
  }
  return headers;
}

function jsonResponse(
  request: Request,
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  const headers = corsHeaders(request);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function errorResponse(
  request: Request,
  error: string,
  status: number,
  extra?: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): Response {
  return jsonResponse(request, { error, ...extra }, status, extraHeaders);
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

function sanitizeUsername(
  value: unknown
): { ok: true; username: string; usernameNorm: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "Username must be a string" };
  }
  const username = value.replace(CONTROL_CHARS_RE, "").trim().replace(/\s+/g, " ");
  if (username.length < 2) {
    return { ok: false, error: "Username must be at least 2 characters" };
  }
  if (username.length > 20) {
    return { ok: false, error: "Username must be at most 20 characters" };
  }
  if (!USERNAME_RE.test(username)) {
    return { ok: false, error: "Username may only contain letters, numbers, spaces, _ or -" };
  }
  return { ok: true, username, usernameNorm: username.toLowerCase() };
}

function validatePassword(value: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "Password must be a string" };
  }
  // Do NOT trim or modify passwords.
  if (value.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters" };
  }
  if (value.length > 128) {
    return { ok: false, error: "Password must be at most 128 characters" };
  }
  return { ok: true, value };
}

function sanitizeLivery(
  value: unknown,
  fallback = DEFAULT_LIVERY
): { ok: true; value: number } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return { ok: true, value: fallback };
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 0xffffff) {
    return { ok: false, error: "Livery must be an integer RGB color (0..16777215)" };
  }
  return { ok: true, value };
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function sanitizeSave(input: unknown): { ok: true; value: CloudSave; livery?: number } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "save must be an object" };
  }
  const s = input as Record<string, unknown>;

  const earnings = s.earnings === undefined ? 0 : s.earnings;
  if (typeof earnings !== "number" || !Number.isFinite(earnings) || earnings < 0 || earnings > MAX_EARNINGS) {
    return { ok: false, error: "Invalid save.earnings" };
  }

  const deliveries = s.deliveries === undefined ? 0 : s.deliveries;
  if (
    typeof deliveries !== "number" ||
    !Number.isInteger(deliveries) ||
    deliveries < 0 ||
    deliveries > MAX_DELIVERIES
  ) {
    return { ok: false, error: "Invalid save.deliveries" };
  }

  const distance = s.distance === undefined ? 0 : s.distance;
  if (typeof distance !== "number" || !Number.isFinite(distance) || distance < 0 || distance > MAX_DISTANCE) {
    return { ok: false, error: "Invalid save.distance" };
  }

  const battery = s.battery === undefined ? 1 : s.battery;
  if (typeof battery !== "number" || !Number.isFinite(battery) || battery < 0 || battery > 1) {
    return { ok: false, error: "Invalid save.battery" };
  }

  const health = s.health === undefined ? 1 : s.health;
  if (typeof health !== "number" || !Number.isFinite(health) || health < 0 || health > 1) {
    return { ok: false, error: "Invalid save.health" };
  }

  const history: SaveHistoryEntry[] = [];
  if (s.history !== undefined) {
    if (!Array.isArray(s.history)) {
      return { ok: false, error: "Invalid save.history" };
    }
    const slice = s.history.slice(0, MAX_HISTORY_ITEMS);
    for (const raw of slice) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return { ok: false, error: "Invalid save.history entry" };
      }
      const item = raw as Record<string, unknown>;
      const restaurant = sanitizeText(item.restaurant, 80);
      const customer = sanitizeText(item.customer, 80);
      const rating = item.rating;
      const pay = item.pay;
      const time = item.time;
      if (
        !restaurant ||
        !customer ||
        typeof rating !== "number" ||
        !Number.isFinite(rating) ||
        rating < 1 ||
        rating > 5 ||
        typeof pay !== "number" ||
        !Number.isFinite(pay) ||
        pay < 0 ||
        pay > 1000 ||
        typeof time !== "number" ||
        !Number.isFinite(time) ||
        time < 0 ||
        time > 36000
      ) {
        return { ok: false, error: "Invalid save.history entry values" };
      }
      history.push({
        restaurant,
        customer,
        rating: Math.round(rating * 10) / 10,
        pay: roundMoney(pay),
        time: Math.round(time * 10) / 10,
      });
    }
  }

  const challenges: Record<string, number> = {};
  if (s.challenges !== undefined) {
    if (!s.challenges || typeof s.challenges !== "object" || Array.isArray(s.challenges)) {
      return { ok: false, error: "Invalid save.challenges" };
    }
    for (const [k, v] of Object.entries(s.challenges as Record<string, unknown>)) {
      if (!CHALLENGE_IDS.has(k)) continue;
      if (typeof v !== "number" || !Number.isFinite(v) || v < 1 || v > 5) {
        return { ok: false, error: `Invalid save.challenges.${k}` };
      }
      challenges[k] = Math.round(v * 10) / 10;
    }
  }

  let livery: number | undefined;
  if ("livery" in s && s.livery !== undefined && s.livery !== null) {
    const livRes = sanitizeLivery(s.livery);
    if (!livRes.ok) return livRes;
    livery = livRes.value;
  }

  return {
    ok: true,
    value: {
      earnings: roundMoney(earnings),
      deliveries,
      distance: roundMoney(distance),
      battery: Math.round(battery * 10000) / 10000,
      health: Math.round(health * 10000) / 10000,
      history,
      challenges,
    },
    ...(livery !== undefined ? { livery } : {}),
  };
}

function parseSaveJson(raw: string | null): CloudSave | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    const res = sanitizeSave(parsed);
    return res.ok ? res.value : null;
  } catch {
    return null;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[a-fA-F0-9]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return bytesToHex(new Uint8Array(digest));
}

function generateTokenHex(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function pbkdf2Derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    KEY_BYTES * 8
  );
  return new Uint8Array(bits);
}

async function hashPassword(password: string): Promise<{ hashHex: string; saltHex: string; iterations: number }> {
  const salt = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(salt);
  const derived = await pbkdf2Derive(password, salt, PBKDF2_ITERATIONS);
  return {
    hashHex: bytesToHex(derived),
    saltHex: bytesToHex(salt),
    iterations: PBKDF2_ITERATIONS,
  };
}

async function verifyPassword(
  password: string,
  saltHex: string,
  hashHex: string,
  iterations: number
): Promise<boolean> {
  const salt = hexToBytes(saltHex);
  const expected = hexToBytes(hashHex);
  if (!salt || !expected || iterations < 1 || iterations > PBKDF2_MAX_ITERATIONS) {
    return false;
  }
  const actual = await pbkdf2Derive(password, salt, iterations);
  return constantTimeEqual(actual, expected);
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("Authorization");
  if (!header) return null;
  const match = /^Bearer\s+([a-fA-F0-9]{64})$/.exec(header.trim());
  return match ? match[1].toLowerCase() : null;
}

async function createSession(db: D1Database, playerId: string, now: number): Promise<{ token: string; expiresAt: number }> {
  const sessionId = crypto.randomUUID();
  const token = generateTokenHex();
  const tokenHash = await sha256Hex(token);
  const expiresAt = now + SESSION_TTL_MS;

  await db
    .prepare(
      `INSERT INTO sessions (id, token_hash, player_id, created_at, expires_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(sessionId, tokenHash, playerId, now, expiresAt, now)
    .run();

  return { token, expiresAt };
}

async function authenticatePlayer(
  request: Request,
  db: D1Database
): Promise<{ player: PlayerRow; tokenHash: string } | null> {
  const token = extractBearerToken(request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const player = await db
    .prepare(
      `SELECT
         p.id, p.name, p.username_norm, p.password_hash, p.password_salt, p.password_iters,
         p.livery, p.deliveries, p.earnings, p.rating_sum, p.on_time_count, p.clean_runs,
         p.distance_m, p.save_json, p.save_updated_at, p.last_run_at, p.updated_at
       FROM sessions s
       INNER JOIN players p ON p.id = s.player_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND p.password_hash IS NOT NULL`
    )
    .bind(tokenHash, now)
    .first<PlayerRow>();

  if (!player) return null;
  return { player, tokenHash };
}

async function getClientIpKey(request: Request): Promise<string> {
  const ip =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "unknown";
  return `ip:${await sha256Hex(ip)}`;
}

async function checkAuthLockout(db: D1Database, keys: string[], now: number): Promise<number> {
  let maxRetryMs = 0;
  for (const key of keys) {
    const row = await db
      .prepare(`SELECT key, failures, window_start, locked_until FROM auth_attempts WHERE key = ?`)
      .bind(key)
      .first<AuthAttemptRow>();
    if (row && row.locked_until > now) {
      maxRetryMs = Math.max(maxRetryMs, row.locked_until - now);
    }
  }
  return maxRetryMs;
}

async function recordAuthFailure(db: D1Database, keys: string[], now: number): Promise<number> {
  let maxRetryMs = 0;
  for (const key of keys) {
    const existing = await db
      .prepare(`SELECT key, failures, window_start, locked_until FROM auth_attempts WHERE key = ?`)
      .bind(key)
      .first<AuthAttemptRow>();

    if (!existing || now - existing.window_start >= AUTH_WINDOW_MS) {
      await db
        .prepare(
          `INSERT INTO auth_attempts (key, failures, window_start, locked_until)
           VALUES (?, 1, ?, 0)
           ON CONFLICT(key) DO UPDATE SET failures = 1, window_start = excluded.window_start, locked_until = 0`
        )
        .bind(key, now)
        .run();
      continue;
    }

    const nextFailures = existing.failures + 1;
    const lockedUntil = nextFailures >= AUTH_MAX_FAILURES ? now + AUTH_LOCK_MS : 0;
    await db
      .prepare(`UPDATE auth_attempts SET failures = ?, locked_until = ? WHERE key = ?`)
      .bind(nextFailures, lockedUntil, key)
      .run();

    if (lockedUntil > now) {
      maxRetryMs = Math.max(maxRetryMs, lockedUntil - now);
    }
  }
  return maxRetryMs;
}

async function clearAuthAttempt(db: D1Database, key: string): Promise<void> {
  await db.prepare(`DELETE FROM auth_attempts WHERE key = ?`).bind(key).run();
}

async function maybePruneAuthTables(db: D1Database, now: number): Promise<void> {
  if (Math.random() >= 0.05) return;
  await db.batch([
    db.prepare(`DELETE FROM sessions WHERE expires_at <= ?`).bind(now),
    db
      .prepare(`DELETE FROM auth_attempts WHERE window_start < ? AND locked_until <= ?`)
      .bind(now - AUTH_WINDOW_MS, now),
  ]);
}

function isUniqueConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /UNIQUE constraint failed/i.test(msg);
}

function computeSkillStats(row: {
  deliveries: number;
  rating_sum: number;
  on_time_count: number;
  clean_runs: number;
  challenges_won: number;
}): PlayerStats & { rawAvg: number } {
  const deliveries = Number(row.deliveries) || 0;
  const challengesWon = Number(row.challenges_won) || 0;
  if (deliveries <= 0) {
    return {
      skillScore: 0,
      avgRating: 0,
      rawAvg: 0,
      deliveries: 0,
      earnings: 0,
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
    deliveries,
    earnings: 0,
    onTimeRate: Math.round(onTimeRate * 1000) / 1000,
    cleanRate: Math.round(cleanRate * 1000) / 1000,
    challengesWon,
  };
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
       WHERE p.deliveries > 0 AND p.password_hash IS NOT NULL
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

async function buildAccountSnapshot(db: D1Database, player: PlayerRow) {
  const ranked = await fetchRankedPlayers(db);
  const me = ranked.find((r) => r.playerId === player.id) ?? null;
  const stats: PlayerStats = me
    ? {
        skillScore: me.skillScore,
        avgRating: me.avgRating,
        deliveries: me.deliveries,
        earnings: me.earnings,
        onTimeRate: me.onTimeRate,
        cleanRate: me.cleanRate,
        challengesWon: me.challengesWon,
      }
    : {
        skillScore: 0,
        avgRating: 0,
        deliveries: 0,
        earnings: 0,
        onTimeRate: 0,
        cleanRate: 0,
        challengesWon: 0,
      };
  return {
    save: parseSaveJson(player.save_json),
    saveUpdatedAt: player.save_updated_at || 0,
    stats,
    rank: me ? me.rank : null,
    totalPlayers: ranked.length,
  };
}

async function handleAuthRegister(request: Request, env: Env): Promise<Response> {
  const body = await parseJsonBody(request);
  if (!body) return errorResponse(request, "Invalid JSON body", 400);

  const now = Date.now();
  const ipKey = await getClientIpKey(request);
  const lockedMs = await checkAuthLockout(env.DB, [ipKey], now);
  if (lockedMs > 0) {
    return errorResponse(
      request,
      "Too many attempts; please try again later",
      429,
      { retryAfterMs: lockedMs },
      { "Retry-After": String(Math.ceil(lockedMs / 1000)) }
    );
  }

  const userRes = sanitizeUsername(body.username);
  if (!userRes.ok) return errorResponse(request, userRes.error, 400);

  const passRes = validatePassword(body.password);
  if (!passRes.ok) return errorResponse(request, passRes.error, 400);

  const liveryRes = sanitizeLivery(body.livery, DEFAULT_LIVERY);
  if (!liveryRes.ok) return errorResponse(request, liveryRes.error, 400);

  let initialSaveJson: string | null = null;
  let initialSaveUpdatedAt = 0;
  let nextLivery = liveryRes.value;
  if (body.initialSave !== undefined && body.initialSave !== null) {
    const saveRes = sanitizeSave(body.initialSave);
    if (!saveRes.ok) return errorResponse(request, saveRes.error, 400);
    initialSaveJson = JSON.stringify(saveRes.value);
    initialSaveUpdatedAt = now;
    if (body.livery === undefined && saveRes.livery !== undefined) {
      nextLivery = saveRes.livery;
    }
  }

  // Fast pre-check before expensive PBKDF2 hashing (partial UNIQUE index guards races).
  const dup = await env.DB.prepare(`SELECT id FROM players WHERE username_norm = ?`)
    .bind(userRes.usernameNorm)
    .first<{ id: string }>();
  if (dup) {
    return errorResponse(request, "Username is already taken", 409);
  }

  const playerId = crypto.randomUUID();
  const placeholderTokenHash = await sha256Hex(generateTokenHex());
  const { hashHex, saltHex, iterations } = await hashPassword(passRes.value);

  try {
    await env.DB.prepare(
      `INSERT INTO players (
         id, token_hash, name, username_norm, password_hash, password_salt, password_iters,
         livery, deliveries, earnings, rating_sum, on_time_count, clean_runs, distance_m,
         save_json, save_updated_at, last_run_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, ?, ?, 0, ?)`
    )
      .bind(
        playerId,
        placeholderTokenHash,
        userRes.username,
        userRes.usernameNorm,
        hashHex,
        saltHex,
        iterations,
        nextLivery,
        initialSaveJson,
        initialSaveUpdatedAt,
        now
      )
      .run();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return errorResponse(request, "Username is already taken", 409);
    }
    throw err;
  }

  const session = await createSession(env.DB, playerId, now);
  const ranked = await fetchRankedPlayers(env.DB);
  await maybePruneAuthTables(env.DB, now);

  return jsonResponse(
    request,
    {
      playerId,
      token: session.token,
      expiresAt: session.expiresAt,
      username: userRes.username,
      livery: nextLivery,
      save: parseSaveJson(initialSaveJson),
      saveUpdatedAt: initialSaveUpdatedAt,
      stats: {
        skillScore: 0,
        avgRating: 0,
        deliveries: 0,
        earnings: 0,
        onTimeRate: 0,
        cleanRate: 0,
        challengesWon: 0,
      },
      rank: null,
      totalPlayers: ranked.length,
    },
    201
  );
}

async function handleAuthLogin(request: Request, env: Env): Promise<Response> {
  const body = await parseJsonBody(request);
  if (!body) return errorResponse(request, "Invalid JSON body", 400);

  const now = Date.now();
  const userRes = sanitizeUsername(body.username);
  const passRes = validatePassword(body.password);
  const ipKey = await getClientIpKey(request);
  const userKey = userRes.ok ? `user:${userRes.usernameNorm}` : null;
  const lockKeys = userKey ? [userKey, ipKey] : [ipKey];

  const lockedMs = await checkAuthLockout(env.DB, lockKeys, now);
  if (lockedMs > 0) {
    return errorResponse(
      request,
      "Too many failed login attempts; please try again later",
      429,
      { retryAfterMs: lockedMs },
      { "Retry-After": String(Math.ceil(lockedMs / 1000)) }
    );
  }

  if (!userRes.ok || !passRes.ok) {
    return errorResponse(request, "Invalid username or password", 401);
  }

  const player = await env.DB.prepare(
    `SELECT
       id, name, username_norm, password_hash, password_salt, password_iters,
       livery, deliveries, earnings, rating_sum, on_time_count, clean_runs,
       distance_m, save_json, save_updated_at, last_run_at, updated_at
     FROM players
     WHERE username_norm = ? AND password_hash IS NOT NULL`
  )
    .bind(userRes.usernameNorm)
    .first<PlayerRow>();

  let valid = false;
  if (!player || !player.password_hash || !player.password_salt) {
    // Dummy PBKDF2 derivation to equalize timing and avoid user enumeration.
    await verifyPassword(passRes.value, DUMMY_SALT_HEX, DUMMY_HASH_HEX, PBKDF2_ITERATIONS);
  } else {
    valid = await verifyPassword(passRes.value, player.password_salt, player.password_hash, player.password_iters);
  }

  if (!valid || !player) {
    const retryAfterMs = await recordAuthFailure(env.DB, lockKeys, now);
    if (retryAfterMs > 0) {
      return errorResponse(
        request,
        "Too many failed login attempts; please try again later",
        429,
        { retryAfterMs },
        { "Retry-After": String(Math.ceil(retryAfterMs / 1000)) }
      );
    }
    return errorResponse(request, "Invalid username or password", 401);
  }

  if (userKey) {
    await clearAuthAttempt(env.DB, userKey);
  }

  const session = await createSession(env.DB, player.id, now);
  const snapshot = await buildAccountSnapshot(env.DB, player);
  await maybePruneAuthTables(env.DB, now);

  return jsonResponse(request, {
    playerId: player.id,
    token: session.token,
    expiresAt: session.expiresAt,
    username: player.name,
    livery: player.livery,
    ...snapshot,
  });
}

async function handleAuthLogout(request: Request, env: Env): Promise<Response> {
  const token = extractBearerToken(request);
  if (token) {
    const tokenHash = await sha256Hex(token);
    await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
  }
  await maybePruneAuthTables(env.DB, Date.now());
  return jsonResponse(request, { ok: true });
}

async function handleAuthMe(request: Request, env: Env): Promise<Response> {
  const auth = await authenticatePlayer(request, env.DB);
  if (!auth) return errorResponse(request, "Unauthorized", 401);

  const snapshot = await buildAccountSnapshot(env.DB, auth.player);
  return jsonResponse(request, {
    playerId: auth.player.id,
    username: auth.player.name,
    name: auth.player.name,
    livery: auth.player.livery,
    ...snapshot,
  });
}

async function handleSavePut(request: Request, env: Env): Promise<Response> {
  const auth = await authenticatePlayer(request, env.DB);
  if (!auth) return errorResponse(request, "Unauthorized", 401);

  const body = await parseJsonBody(request);
  if (!body) return errorResponse(request, "Invalid JSON body", 400);

  const saveRes = sanitizeSave(body.save);
  if (!saveRes.ok) return errorResponse(request, saveRes.error, 400);

  let nextLivery = auth.player.livery;
  if ("livery" in body && body.livery !== undefined && body.livery !== null) {
    const livRes = sanitizeLivery(body.livery, auth.player.livery);
    if (!livRes.ok) return errorResponse(request, livRes.error, 400);
    nextLivery = livRes.value;
  } else if (saveRes.livery !== undefined) {
    nextLivery = saveRes.livery;
  }

  if (body.updatedAt !== undefined) {
    if (typeof body.updatedAt !== "number" || !Number.isFinite(body.updatedAt) || body.updatedAt < 0) {
      return errorResponse(request, "Invalid updatedAt", 400);
    }
    if (body.updatedAt < auth.player.save_updated_at) {
      return errorResponse(request, "Cloud save is newer than this snapshot", 409, {
        save: parseSaveJson(auth.player.save_json),
        saveUpdatedAt: auth.player.save_updated_at,
      });
    }
  }

  const now = Date.now();
  const saveJson = JSON.stringify(saveRes.value);
  await env.DB.prepare(`UPDATE players SET save_json = ?, save_updated_at = ?, livery = ? WHERE id = ?`)
    .bind(saveJson, now, nextLivery, auth.player.id)
    .run();

  return jsonResponse(request, {
    ok: true,
    save: saveRes.value,
    saveUpdatedAt: now,
    livery: nextLivery,
  });
}

async function handleProfile(request: Request, env: Env): Promise<Response> {
  const auth = await authenticatePlayer(request, env.DB);
  if (!auth) return errorResponse(request, "Unauthorized", 401);

  const body = await parseJsonBody(request);
  if (!body) return errorResponse(request, "Invalid JSON body", 400);

  if (("name" in body && body.name !== undefined) || ("username" in body && body.username !== undefined)) {
    return errorResponse(request, "Username is locked and cannot be renamed", 400);
  }

  if (!("livery" in body) || body.livery === undefined) {
    return errorResponse(request, "Provide livery to update", 400);
  }

  const liveryRes = sanitizeLivery(body.livery, auth.player.livery);
  if (!liveryRes.ok) return errorResponse(request, liveryRes.error, 400);

  await env.DB.prepare(`UPDATE players SET livery = ?, updated_at = ? WHERE id = ?`)
    .bind(liveryRes.value, Date.now(), auth.player.id)
    .run();

  return jsonResponse(request, {
    playerId: auth.player.id,
    username: auth.player.name,
    name: auth.player.name,
    livery: liveryRes.value,
  });
}

async function handleScore(request: Request, env: Env): Promise<Response> {
  const auth = await authenticatePlayer(request, env.DB);
  if (!auth) return errorResponse(request, "Unauthorized", 401);
  const player = auth.player;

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
      if (path === "/api/auth/register" && request.method === "POST") {
        return await handleAuthRegister(request, env);
      }
      if (path === "/api/auth/login" && request.method === "POST") {
        return await handleAuthLogin(request, env);
      }
      if (path === "/api/auth/logout" && request.method === "POST") {
        return await handleAuthLogout(request, env);
      }
      if (path === "/api/auth/me" && request.method === "GET") {
        return await handleAuthMe(request, env);
      }
      if (path === "/api/save" && request.method === "PUT") {
        return await handleSavePut(request, env);
      }
      if (path === "/api/register" && request.method === "POST") {
        return errorResponse(request, "Legacy registration is retired; use POST /api/auth/register", 410);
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
