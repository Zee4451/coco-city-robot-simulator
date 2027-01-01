import { freshSave, loadSettings, storeSave, storeSettings, type Save } from "./settings";
import type { GameMode } from "./store";

export type SaveData = Save;

export interface LeaderboardRow {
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
  isMe?: boolean;
}

export interface LeaderboardData {
  source: "online" | "offline";
  rows: LeaderboardRow[];
  me: LeaderboardRow | null;
  totalPlayers: number;
  updatedAt: number;
}

export interface AuthSession {
  token: string;
  playerId: string;
  username: string;
  livery: number;
  expiresAt: number;
}

export interface AuthResult {
  ok: boolean;
  error?: string;
  status?: number;
  offline?: boolean;
}

export type AuthStatus = "checking" | "ready" | "unauthenticated" | "offline";

export interface LeaderboardUIState {
  name: string;
  username: string;
  livery: number;
  registered: boolean;
  authenticated: boolean;
  offlineGuest: boolean;
  authStatus: AuthStatus;
  source: "online" | "offline";
  rank: number | null;
  totalPlayers: number;
  skillScore: number;
  status:
    | "idle"
    | "submitting"
    | "submitted"
    | "error"
    | "skipped-observe"
    | "skipped-offline"
    | "needs-name"
    | "queued-offline";
  message?: string;
}

export interface LeaderboardRunPayload {
  mode: GameMode;
  challengeId: string | null;
  restaurant: string;
  customer: string;
  distance: number;
  elapsed: number;
  limit: number;
  condition: number;
  collisions: number;
  rating: number;
  pay: number;
  tip: number;
  onTime: boolean;
}

interface LocalAgg {
  deliveries: number;
  earnings: number;
  ratingSum: number;
  onTimeCount: number;
  cleanRuns: number;
  challengesWon: string[];
}

interface StoredLeaderboard {
  livery: number;
  pending: LeaderboardRunPayload[];
  local: LocalAgg;
  cachedBoard: { rows: LeaderboardRow[]; me: LeaderboardRow | null; totalPlayers: number; updatedAt: number } | null;
  lastRank: number | null;
  lastTotalPlayers: number;
  lastSkillScore: number;
}

interface UIPatch {
  save?: Save;
  livery?: number;
  leaderboard?: LeaderboardUIState;
}

const AUTH_KEY = "cococity.auth.v1";
const LB_KEY = "cococity.leaderboard.v1";
const SAVE_KEY = "cococity.save.v1";
const MAX_PENDING = 50;
const FETCH_TIMEOUT_MS = 5000;
const CLOUD_SAVE_DEBOUNCE_MS = 2500;
const DEFAULT_LIVERY = 0xe3268f;
const USERNAME_RE = /^[a-zA-Z0-9 _-]+$/;

let uiUpdater: ((patch: UIPatch) => void) | null = null;
export function bindLeaderboardUI(fn: (patch: UIPatch) => void) {
  uiUpdater = fn;
}

export function computeSkillScore(agg: {
  deliveries: number;
  ratingSum: number;
  onTimeCount: number;
  cleanRuns: number;
  challengesWon: number;
}) {
  const { deliveries, ratingSum, onTimeCount, cleanRuns, challengesWon } = agg;
  if (deliveries <= 0) {
    return { skillScore: 0, avgRating: 0, onTimeRate: 0, cleanRate: 0 };
  }
  const avg = ratingSum / deliveries;
  const bayesian = (avg * deliveries + 3.5 * 2) / (deliveries + 2);
  const onTimeRate = onTimeCount / deliveries;
  const cleanRate = cleanRuns / deliveries;
  const chalBonus = Math.min(challengesWon, 6) * 10;
  const skillScore = Math.round((bayesian * 100 + onTimeRate * 60 + cleanRate * 40 + chalBonus) * 10) / 10;
  return {
    skillScore,
    avgRating: Math.round(avg * 100) / 100,
    onTimeRate: Math.round(onTimeRate * 1000) / 1000,
    cleanRate: Math.round(cleanRate * 1000) / 1000,
  };
}

function sanitizeUsername(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function apiBase(): string {
  const raw = (import.meta.env as Record<string, string | undefined>).VITE_LEADERBOARD_API;
  if (!raw || typeof raw !== "string") return "";
  return raw.trim().replace(/\/+$/, "");
}

function sanitizeSave(raw: unknown): Save {
  const base = freshSave();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const s = raw as Partial<Save>;
  const num = (v: unknown, fallback: number, min = 0, max = Infinity) =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  const history = Array.isArray(s.history)
    ? s.history
        .filter((h): h is Save["history"][number] => !!h && typeof h === "object")
        .slice(0, 20)
        .map((h) => ({
          restaurant: typeof h.restaurant === "string" ? h.restaurant.slice(0, 80) : "",
          customer: typeof h.customer === "string" ? h.customer.slice(0, 80) : "",
          rating: num(h.rating, 1, 1, 5),
          pay: num(h.pay, 0, 0, 100),
          time: num(h.time, 0, 0, 86400),
        }))
    : [];
  const challenges: Record<string, number> = {};
  if (s.challenges && typeof s.challenges === "object" && !Array.isArray(s.challenges)) {
    for (const [k, v] of Object.entries(s.challenges)) {
      if (typeof v === "number" && Number.isFinite(v)) challenges[k] = Math.max(1, Math.min(5, v));
    }
  }
  return {
    earnings: Math.round(num(s.earnings, 0, 0, 1e9) * 100) / 100,
    deliveries: Math.floor(num(s.deliveries, 0, 0, 1e7)),
    distance: num(s.distance, 0, 0, 1e9),
    battery: num(s.battery, 1, 0, 1),
    health: num(s.health, 1, 0, 1),
    history,
    challenges,
  };
}

function loadAuthSession(): AuthSession | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const s = raw as Partial<AuthSession>;
    if (
      typeof s.token !== "string" || !s.token ||
      typeof s.playerId !== "string" || !s.playerId ||
      typeof s.username !== "string" || !s.username
    ) {
      return null;
    }
    return {
      token: s.token,
      playerId: s.playerId,
      username: sanitizeUsername(s.username).slice(0, 20),
      livery: typeof s.livery === "number" && Number.isFinite(s.livery) ? s.livery : DEFAULT_LIVERY,
      expiresAt: typeof s.expiresAt === "number" && Number.isFinite(s.expiresAt) ? s.expiresAt : 0,
    };
  } catch {
    return null;
  }
}

function saveAuthSession(session: AuthSession | null) {
  try {
    if (session) localStorage.setItem(AUTH_KEY, JSON.stringify(session));
    else localStorage.removeItem(AUTH_KEY);
  } catch {
    /* storage unavailable */
  }
}

function freshStored(livery = DEFAULT_LIVERY): StoredLeaderboard {
  return {
    livery,
    pending: [],
    local: { deliveries: 0, earnings: 0, ratingSum: 0, onTimeCount: 0, cleanRuns: 0, challengesWon: [] },
    cachedBoard: null,
    lastRank: null,
    lastTotalPlayers: 0,
    lastSkillScore: 0,
  };
}

function loadStored(fallbackLivery = DEFAULT_LIVERY): StoredLeaderboard {
  const base = freshStored(fallbackLivery);
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LB_KEY) || "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
    const s = raw as Partial<StoredLeaderboard>;
    const l = s.local && typeof s.local === "object" ? s.local : base.local;
    return {
      ...base,
      livery: typeof s.livery === "number" && Number.isFinite(s.livery) ? s.livery : fallbackLivery,
      pending: Array.isArray(s.pending) ? s.pending.slice(-MAX_PENDING) : [],
      local: {
        deliveries: Number.isFinite(l.deliveries) ? l.deliveries : 0,
        earnings: Number.isFinite(l.earnings) ? l.earnings : 0,
        ratingSum: Number.isFinite(l.ratingSum) ? l.ratingSum : 0,
        onTimeCount: Number.isFinite(l.onTimeCount) ? l.onTimeCount : 0,
        cleanRuns: Number.isFinite(l.cleanRuns) ? l.cleanRuns : 0,
        challengesWon: Array.isArray(l.challengesWon) ? l.challengesWon.filter((c): c is string => typeof c === "string") : [],
      },
      cachedBoard: s.cachedBoard && typeof s.cachedBoard === "object" && Array.isArray(s.cachedBoard.rows) ? s.cachedBoard : null,
      lastRank: typeof s.lastRank === "number" && Number.isFinite(s.lastRank) ? s.lastRank : null,
      lastTotalPlayers: typeof s.lastTotalPlayers === "number" && Number.isFinite(s.lastTotalPlayers) ? s.lastTotalPlayers : 0,
      lastSkillScore: typeof s.lastSkillScore === "number" && Number.isFinite(s.lastSkillScore) ? s.lastSkillScore : 0,
    };
  } catch {
    return base;
  }
}

function saveStored(s: StoredLeaderboard) {
  try {
    localStorage.setItem(LB_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

function clearLocalSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* storage unavailable */
  }
}

function toUIState(
  session: AuthSession | null,
  s: StoredLeaderboard,
  authStatus: AuthStatus,
  offlineGuest: boolean,
  source: "online" | "offline",
  status: LeaderboardUIState["status"],
  message?: string,
): LeaderboardUIState {
  const localStats = computeSkillScore({
    deliveries: s.local.deliveries,
    ratingSum: s.local.ratingSum,
    onTimeCount: s.local.onTimeCount,
    cleanRuns: s.local.cleanRuns,
    challengesWon: s.local.challengesWon.length,
  });
  const authenticated = !!session && authStatus === "ready";
  const useOnline = authenticated && source === "online" && s.lastRank !== null;
  const username = session?.username ?? "";
  return {
    name: username,
    username,
    livery: session?.livery ?? s.livery,
    registered: !!session,
    authenticated,
    offlineGuest,
    authStatus,
    source,
    rank: useOnline ? s.lastRank : s.local.deliveries > 0 ? 1 : null,
    totalPlayers: useOnline ? s.lastTotalPlayers : s.local.deliveries > 0 ? 1 : 0,
    skillScore: useOnline ? s.lastSkillScore : localStats.skillScore,
    status,
    ...(message ? { message } : {}),
  };
}

export function loadInitialLeaderboardUI(fallbackLivery = DEFAULT_LIVERY): LeaderboardUIState {
  const session = loadAuthSession();
  const s = loadStored(fallbackLivery);
  const authStatus: AuthStatus = session ? "checking" : apiBase() ? "unauthenticated" : "offline";
  return toUIState(session, s, authStatus, false, "offline", "idle");
}

async function fetchJson(url: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    let data: Record<string, unknown> = {};
    try {
      const parsed: unknown = await res.json();
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
    } catch {
      /* empty/non-json response */
    }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

export class LeaderboardClient {
  private session: AuthSession | null;
  private data: StoredLeaderboard;
  private authStatus: AuthStatus;
  private offlineGuest = false;
  private source: "online" | "offline" = "offline";
  private status: LeaderboardUIState["status"] = "idle";
  private message?: string;
  private syncing = false;
  private liveryTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingCloudSave: { save: Save; livery: number; updatedAt: number } | null = null;
  private cloudUpdatedAt = 0;

  constructor(
    private onChange?: (state: LeaderboardUIState) => void,
    fallbackLivery = DEFAULT_LIVERY,
  ) {
    this.session = loadAuthSession();
    this.data = loadStored(this.session?.livery ?? fallbackLivery);
    this.authStatus = this.session ? "checking" : apiBase() ? "unauthenticated" : "offline";
  }

  attach(onChange: (state: LeaderboardUIState) => void, fallbackLivery?: number) {
    this.onChange = onChange;
    if (fallbackLivery !== undefined && !this.session) {
      this.data.livery = fallbackLivery;
    }
    this.emit();
  }

  isConfigured(): boolean {
    return !!apiBase();
  }

  getStoredSession(): AuthSession | null {
    return this.session ? { ...this.session } : null;
  }

  private emit(patch: Omit<UIPatch, "leaderboard"> = {}) {
    const leaderboard = toUIState(
      this.session,
      this.data,
      this.authStatus,
      this.offlineGuest,
      this.source,
      this.status,
      this.message,
    );
    this.onChange?.(leaderboard);
    uiUpdater?.({ ...patch, leaderboard });
  }

  private setStatus(status: LeaderboardUIState["status"], message?: string, source?: "online" | "offline") {
    this.status = status;
    this.message = message;
    if (source) this.source = source;
    this.emit();
  }

  private persist() {
    saveStored(this.data);
  }

  private hydrateAccount(data: Record<string, unknown>, tokenOverride?: string): {
    session: AuthSession;
    save: Save;
    livery: number;
    rank: number | null;
    totalPlayers: number;
    skillScore: number;
  } | null {
    const token = tokenOverride ?? (typeof data.token === "string" ? data.token : this.session?.token ?? "");
    const playerId = typeof data.playerId === "string" ? data.playerId : "";
    const username = typeof data.username === "string"
      ? sanitizeUsername(data.username).slice(0, 20)
      : typeof data.name === "string"
        ? sanitizeUsername(data.name).slice(0, 20)
        : "";
    if (!token || !playerId || !username) return null;

    const livery = typeof data.livery === "number" && Number.isFinite(data.livery)
      ? data.livery
      : this.session?.livery ?? this.data.livery;
    const expiresAt = typeof data.expiresAt === "number" && Number.isFinite(data.expiresAt)
      ? data.expiresAt
      : this.session?.expiresAt || Date.now() + 30 * 86400 * 1000;

    const session: AuthSession = { token, playerId, username, livery, expiresAt };
    this.session = session;
    saveAuthSession(session);

    const save = sanitizeSave(data.save);
    storeSave(save);

    const currentSettings = loadSettings();
    storeSettings({ ...currentSettings, livery });

    this.data.livery = livery;
    if (typeof data.saveUpdatedAt === "number" && Number.isFinite(data.saveUpdatedAt)) {
      this.cloudUpdatedAt = data.saveUpdatedAt;
    }

    const stats = data.stats && typeof data.stats === "object" ? (data.stats as Record<string, unknown>) : {};
    const rank = typeof data.rank === "number" && Number.isFinite(data.rank) ? data.rank : null;
    const totalPlayers = typeof data.totalPlayers === "number" && Number.isFinite(data.totalPlayers) ? data.totalPlayers : 0;
    const skillScore = typeof stats.skillScore === "number" && Number.isFinite(stats.skillScore)
      ? stats.skillScore
      : typeof data.skillScore === "number" && Number.isFinite(data.skillScore)
        ? data.skillScore
        : 0;

    this.data.lastRank = rank;
    this.data.lastTotalPlayers = totalPlayers;
    this.data.lastSkillScore = skillScore;
    this.persist();

    this.authStatus = "ready";
    this.offlineGuest = false;
    this.source = "online";
    this.status = "idle";
    this.message = undefined;
    this.emit({ save, livery });

    return { session, save, livery, rank, totalPlayers, skillScore };
  }

  async restoreSession(): Promise<{
    state: "authenticated" | "unauthenticated" | "offline";
    session?: AuthSession;
    save?: Save;
    livery?: number;
    rank?: number | null;
    totalPlayers?: number;
    skillScore?: number;
    message?: string;
  }> {
    this.authStatus = "checking";
    this.emit();

    const base = apiBase();
    if (!base) {
      this.authStatus = "offline";
      this.source = "offline";
      this.emit();
      return { state: "offline", message: "Leaderboard server is not configured." };
    }

    const saved = loadAuthSession();
    if (!saved) {
      this.session = null;
      this.authStatus = "unauthenticated";
      this.emit();
      return { state: "unauthenticated" };
    }

    if (saved.expiresAt > 0 && saved.expiresAt <= Date.now()) {
      this.session = null;
      saveAuthSession(null);
      this.authStatus = "unauthenticated";
      this.emit();
      return { state: "unauthenticated", message: "Session expired – please sign in." };
    }

    this.session = saved;
    try {
      const res = await fetchJson(`${base}/api/auth/me`, {
        headers: { Authorization: `Bearer ${saved.token}` },
      });
      if (res.ok) {
        const hydrated = this.hydrateAccount(res.data, saved.token);
        if (hydrated) {
          return { state: "authenticated", ...hydrated };
        }
      }
      if (res.status === 401) {
        this.session = null;
        saveAuthSession(null);
        this.authStatus = "unauthenticated";
        this.emit();
        return { state: "unauthenticated", message: "Session expired – please sign in." };
      }
      this.authStatus = "offline";
      this.source = "offline";
      this.emit();
      return { state: "offline", message: "Could not reach server – check your connection." };
    } catch {
      this.authStatus = "offline";
      this.source = "offline";
      this.emit();
      return { state: "offline", message: "Could not reach server – check your connection." };
    }
  }

  async register(rawUsername: string, password: string, livery?: number): Promise<AuthResult> {
    const username = sanitizeUsername(rawUsername);
    if (username.length < 2 || username.length > 20 || !USERNAME_RE.test(username)) {
      return { ok: false, status: 400, error: "Username must be 2–20 letters, numbers, spaces, _ or -." };
    }
    if (password.length < 6 || password.length > 128) {
      return { ok: false, status: 400, error: "Password must be 6–128 characters." };
    }
    const base = apiBase();
    if (!base) {
      return { ok: false, offline: true, error: "Leaderboard server is not configured." };
    }
    try {
      const res = await fetchJson(`${base}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          livery: typeof livery === "number" && Number.isFinite(livery) ? livery : loadSettings().livery,
        }),
      });
      if (!res.ok) {
        const serverErr = typeof res.data.error === "string" ? res.data.error : "";
        if (res.status === 409) return { ok: false, status: 409, error: serverErr || "That username is already taken." };
        if (res.status === 429) return { ok: false, status: 429, error: serverErr || "Too many attempts. Please wait and try again." };
        return { ok: false, status: res.status, error: serverErr || "Could not create account." };
      }
      this.data.pending = [];
      this.data.local = freshStored().local;
      const hydrated = this.hydrateAccount(res.data);
      if (!hydrated) return { ok: false, status: 500, error: "Invalid server response." };
      return { ok: true, status: res.status };
    } catch {
      return { ok: false, offline: true, error: "Could not reach server. Try again or play offline." };
    }
  }

  async login(rawUsername: string, password: string): Promise<AuthResult> {
    const username = sanitizeUsername(rawUsername);
    if (username.length < 2 || username.length > 20 || !password) {
      return { ok: false, status: 400, error: "Enter your username and password." };
    }
    const base = apiBase();
    if (!base) {
      return { ok: false, offline: true, error: "Leaderboard server is not configured." };
    }
    try {
      const res = await fetchJson(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const serverErr = typeof res.data.error === "string" ? res.data.error : "";
        if (res.status === 401) return { ok: false, status: 401, error: "Invalid username or password." };
        if (res.status === 429) return { ok: false, status: 429, error: serverErr || "Too many attempts. Please wait and try again." };
        return { ok: false, status: res.status, error: serverErr || "Sign in failed." };
      }
      this.data.pending = [];
      this.data.local = freshStored().local;
      const hydrated = this.hydrateAccount(res.data);
      if (!hydrated) return { ok: false, status: 500, error: "Invalid server response." };
      return { ok: true, status: res.status };
    } catch {
      return { ok: false, offline: true, error: "Could not reach server. Try again or play offline." };
    }
  }

  enterOfflineGuest(): void {
    this.session = null;
    this.offlineGuest = true;
    this.authStatus = "offline";
    this.source = "offline";
    this.status = "skipped-offline";
    this.message = "Offline mode · unranked";
    this.emit();
  }

  async logout(): Promise<void> {
    if (this.session && this.isConfigured() && !this.offlineGuest) {
      try {
        await this.flushCloudSave();
      } catch {
        /* best effort */
      }
      const base = apiBase();
      const token = this.session.token;
      try {
        await fetchJson(`${base}/api/auth/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        /* best effort */
      }
    }
    if (this.saveTimer !== null) { clearTimeout(this.saveTimer); this.saveTimer = null; }
    if (this.liveryTimer !== null) { clearTimeout(this.liveryTimer); this.liveryTimer = null; }
    this.pendingCloudSave = null;
    this.session = null;
    this.offlineGuest = false;
    this.cloudUpdatedAt = 0;
    this.authStatus = apiBase() ? "unauthenticated" : "offline";
    this.source = "offline";
    this.status = "idle";
    this.message = undefined;
    this.data = freshStored(loadSettings().livery);
    saveAuthSession(null);
    clearLocalSave();
    saveStored(this.data);
    this.emit({ save: freshSave() });
  }

  saveCloud(save: Save, livery: number, immediate = false): void {
    if (!this.isConfigured() || !this.session || this.offlineGuest) return;
    this.pendingCloudSave = { save, livery, updatedAt: Math.max(Date.now(), this.cloudUpdatedAt + 1) };
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (immediate) {
      void this.flushCloudSave();
      return;
    }
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flushCloudSave();
    }, CLOUD_SAVE_DEBOUNCE_MS);
  }

  async flushCloudSave(): Promise<void> {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    const pending = this.pendingCloudSave;
    const base = apiBase();
    if (!pending || !base || !this.session || this.offlineGuest) return;
    this.pendingCloudSave = null;
    try {
      const res = await fetchJson(`${base}/api/save`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.session.token}`,
        },
        body: JSON.stringify({
          save: {
            earnings: Math.round(pending.save.earnings * 100) / 100,
            deliveries: Math.max(0, Math.floor(pending.save.deliveries)),
            distance: Math.max(0, Math.round(pending.save.distance * 100) / 100),
            battery: Math.max(0, Math.min(1, pending.save.battery)),
            health: Math.max(0, Math.min(1, pending.save.health)),
            history: pending.save.history.slice(0, 20),
            challenges: pending.save.challenges,
            livery: pending.livery,
          },
          updatedAt: pending.updatedAt,
        }),
      });
      if (res.ok && typeof res.data.saveUpdatedAt === "number") {
        this.cloudUpdatedAt = res.data.saveUpdatedAt;
      } else if (res.status === 409 && typeof res.data.saveUpdatedAt === "number") {
        this.cloudUpdatedAt = res.data.saveUpdatedAt;
      } else if (res.status === 401) {
        this.source = "offline";
        this.emit();
      } else if (!res.ok) {
        this.pendingCloudSave = pending;
      }
    } catch {
      this.pendingCloudSave = pending;
    }
  }

  private localRow(): LeaderboardRow | null {
    const l = this.data.local;
    if (l.deliveries <= 0 && !this.session) return null;
    const stats = computeSkillScore({
      deliveries: l.deliveries,
      ratingSum: l.ratingSum,
      onTimeCount: l.onTimeCount,
      cleanRuns: l.cleanRuns,
      challengesWon: l.challengesWon.length,
    });
    return {
      rank: 1,
      playerId: this.session?.playerId ?? "local",
      name: this.session?.username || "Offline Guest",
      livery: this.session?.livery ?? this.data.livery,
      skillScore: stats.skillScore,
      avgRating: stats.avgRating,
      deliveries: l.deliveries,
      earnings: Math.round(l.earnings * 100) / 100,
      onTimeRate: stats.onTimeRate,
      cleanRate: stats.cleanRate,
      challengesWon: l.challengesWon.length,
      isMe: true,
    };
  }

  private buildOfflineBoard(): LeaderboardData {
    if (this.data.cachedBoard) {
      const pid = this.session?.playerId ?? null;
      const rows = this.data.cachedBoard.rows.map((r) => ({ ...r, isMe: !!pid && r.playerId === pid }));
      return {
        source: "offline",
        rows,
        me: this.data.cachedBoard.me ? { ...this.data.cachedBoard.me, isMe: true } : this.localRow(),
        totalPlayers: this.data.cachedBoard.totalPlayers,
        updatedAt: this.data.cachedBoard.updatedAt,
      };
    }
    const me = this.localRow();
    return {
      source: "offline",
      rows: me && me.deliveries > 0 ? [me] : [],
      me: me && me.deliveries > 0 ? me : null,
      totalPlayers: me && me.deliveries > 0 ? 1 : 0,
      updatedAt: Date.now(),
    };
  }

  /** Kept for compatibility; unique account usernames cannot be renamed arbitrarily. */
  async setNickname(_rawName: string, livery?: number): Promise<{ ok: boolean; error?: string }> {
    if (this.session) {
      if (typeof livery === "number" && Number.isFinite(livery)) this.updateLivery(livery);
      return { ok: false, error: "Username is locked to your account" };
    }
    return { ok: false, error: "Sign in to claim a unique username" };
  }

  updateLivery(livery: number) {
    if (!Number.isFinite(livery)) return;
    if (this.session && this.session.livery === livery && this.data.livery === livery) return;
    this.data.livery = livery;
    if (this.session) {
      this.session = { ...this.session, livery };
      saveAuthSession(this.session);
    }
    this.persist();
    this.emit();
    if (!this.isConfigured() || !this.session || this.offlineGuest) return;
    if (this.liveryTimer !== null) clearTimeout(this.liveryTimer);
    this.liveryTimer = setTimeout(() => {
      this.liveryTimer = null;
      const base = apiBase();
      if (!base || !this.session) return;
      void fetchJson(`${base}/api/profile`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.session.token}`,
        },
        body: JSON.stringify({ livery: this.data.livery }),
      }).catch(() => { /* best effort */ });
    }, 600);
  }

  async fetchBoard(limit = 50): Promise<LeaderboardData> {
    const base = apiBase();
    if (!base) {
      this.source = "offline";
      this.emit();
      return this.buildOfflineBoard();
    }
    try {
      const params = new URLSearchParams({ limit: String(limit) });
      if (this.session?.playerId) params.set("playerId", this.session.playerId);
      const res = await fetchJson(`${base}/api/leaderboard?${params.toString()}`);
      if (!res.ok || !Array.isArray(res.data.rows)) {
        this.source = "offline";
        this.emit();
        return this.buildOfflineBoard();
      }
      const pid = this.session?.playerId ?? null;
      const rows = (res.data.rows as LeaderboardRow[]).map((r) => ({
        ...r,
        isMe: !!pid && r.playerId === pid,
      }));
      const rawMe = res.data.me && typeof res.data.me === "object" ? (res.data.me as LeaderboardRow) : null;
      const me = rawMe ? { ...rawMe, isMe: true } : rows.find((r) => r.isMe) ?? null;
      const totalPlayers = typeof res.data.totalPlayers === "number" ? res.data.totalPlayers : rows.length;
      const updatedAt = typeof res.data.updatedAt === "number" ? res.data.updatedAt : Date.now();
      this.data.cachedBoard = { rows, me, totalPlayers, updatedAt };
      if (me) {
        this.data.lastRank = me.rank;
        this.data.lastTotalPlayers = totalPlayers;
        this.data.lastSkillScore = me.skillScore;
      }
      this.persist();
      this.source = "online";
      this.emit();
      return { source: "online", rows, me, totalPlayers, updatedAt };
    } catch {
      this.source = "offline";
      this.emit();
      return this.buildOfflineBoard();
    }
  }

  private enqueue(run: LeaderboardRunPayload) {
    this.data.pending.push(run);
    if (this.data.pending.length > MAX_PENDING) {
      this.data.pending = this.data.pending.slice(-MAX_PENDING);
    }
    this.persist();
  }

  private applyLocalRun(run: LeaderboardRunPayload) {
    const l = this.data.local;
    l.deliveries += 1;
    l.earnings += run.pay + run.tip;
    l.ratingSum += run.rating;
    if (run.onTime) l.onTimeCount += 1;
    if (run.collisions === 0) l.cleanRuns += 1;
    if (run.challengeId && run.rating >= 3.5 && !l.challengesWon.includes(run.challengeId)) {
      l.challengesWon.push(run.challengeId);
    }
    this.persist();
  }

  private applyScoreResponse(data: Record<string, unknown>) {
    if (typeof data.rank === "number") this.data.lastRank = data.rank;
    if (typeof data.totalPlayers === "number") this.data.lastTotalPlayers = data.totalPlayers;
    if (typeof data.skillScore === "number") this.data.lastSkillScore = data.skillScore;
    this.persist();
  }

  private async submitOne(run: LeaderboardRunPayload): Promise<"ok" | "retry" | "unauth" | "drop"> {
    const base = apiBase();
    if (!base || !this.session?.token) return "retry";
    try {
      const res = await fetchJson(`${base}/api/score`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.session.token}`,
        },
        body: JSON.stringify({
          mode: run.mode,
          challengeId: run.challengeId,
          restaurant: run.restaurant,
          customer: run.customer,
          distance: run.distance,
          elapsed: run.elapsed,
          limit: run.limit,
          condition: run.condition,
          collisions: run.collisions,
        }),
      });
      if (res.ok) {
        this.applyScoreResponse(res.data);
        return "ok";
      }
      if (res.status === 401) return "unauth";
      if (res.status === 429 || res.status >= 500) return "retry";
      return "drop";
    } catch {
      return "retry";
    }
  }

  async recordRun(run: LeaderboardRunPayload): Promise<void> {
    if (run.mode === "observe") {
      this.setStatus("skipped-observe", "Observe mode is unranked");
      return;
    }
    if (run.mode === "training") {
      this.setStatus("skipped-observe", "Training mode is unranked");
      return;
    }
    if (this.offlineGuest || !this.session) {
      this.applyLocalRun(run);
      this.setStatus("skipped-offline", "Offline mode · unranked", "offline");
      return;
    }
    this.applyLocalRun(run);
    if (!this.isConfigured()) {
      this.setStatus("queued-offline", "Offline preview · unranked", "offline");
      return;
    }
    this.setStatus("submitting", "Submitting to Table Toppers…");
    const outcome = await this.submitOne(run);
    if (outcome === "ok") {
      this.setStatus("submitted", undefined, "online");
      if (this.data.pending.length > 0) void this.sync();
    } else if (outcome === "unauth") {
      this.enqueue(run);
      this.setStatus("error", "Session expired – sign in to sync", "offline");
    } else if (outcome === "retry") {
      this.enqueue(run);
      this.setStatus("queued-offline", "Offline – queued for sync", "offline");
    } else {
      this.setStatus("error", "Run rejected by leaderboard validation");
    }
  }

  async sync(): Promise<void> {
    if (this.syncing || !this.isConfigured() || !this.session || this.offlineGuest || this.data.pending.length === 0) return;
    this.syncing = true;
    try {
      let sent = 0;
      while (this.data.pending.length > 0) {
        const next = this.data.pending[0];
        const outcome = await this.submitOne(next);
        if (outcome === "ok") {
          this.data.pending.shift();
          sent++;
          this.persist();
        } else if (outcome === "drop") {
          this.data.pending.shift();
          this.persist();
        } else if (outcome === "unauth") {
          this.source = "offline";
          this.emit();
          return;
        } else {
          this.source = "offline";
          this.emit();
          return;
        }
      }
      if (sent > 0) {
        this.setStatus("submitted", undefined, "online");
      }
    } finally {
      this.syncing = false;
    }
  }

  dispose() {
    if (this.liveryTimer !== null) {
      clearTimeout(this.liveryTimer);
      this.liveryTimer = null;
    }
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }
}

/** Shared singleton used by PlayerAuthGate (pre-mount) and Engine. */
export const authClient = new LeaderboardClient();
