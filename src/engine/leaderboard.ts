import type { GameMode } from "./store";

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

export interface LeaderboardUIState {
  name: string;
  livery: number;
  registered: boolean;
  source: "online" | "offline";
  rank: number | null;
  totalPlayers: number;
  skillScore: number;
  status: "idle" | "submitting" | "submitted" | "error" | "skipped-observe" | "needs-name" | "queued-offline";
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
  playerId: string | null;
  token: string | null;
  name: string;
  livery: number;
  pending: LeaderboardRunPayload[];
  local: LocalAgg;
  cachedBoard: { rows: LeaderboardRow[]; me: LeaderboardRow | null; totalPlayers: number; updatedAt: number } | null;
  lastRank: number | null;
  lastTotalPlayers: number;
  lastSkillScore: number;
}

const KEY = "cococity.leaderboard.v1";
const MAX_PENDING = 50;
const FETCH_TIMEOUT_MS = 5000;
const DEFAULT_LIVERY = 0xe3268f;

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

function sanitizeName(raw: string): string {
  return raw
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function apiBase(): string {
  const raw = (import.meta.env as Record<string, string | undefined>).VITE_LEADERBOARD_API;
  if (!raw || typeof raw !== "string") return "";
  return raw.trim().replace(/\/+$/, "");
}

function freshStored(livery = DEFAULT_LIVERY): StoredLeaderboard {
  return {
    playerId: null,
    token: null,
    name: "",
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
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) || "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
    const s = raw as Partial<StoredLeaderboard>;
    const l = s.local && typeof s.local === "object" ? s.local : base.local;
    return {
      ...base,
      ...s,
      playerId: typeof s.playerId === "string" ? s.playerId : null,
      token: typeof s.token === "string" ? s.token : null,
      name: typeof s.name === "string" ? sanitizeName(s.name).slice(0, 20) : "",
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
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

function toUIState(
  s: StoredLeaderboard,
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
  const useOnline = source === "online" && s.lastRank !== null;
  return {
    name: s.name,
    livery: s.livery,
    registered: !!s.token && !!s.playerId,
    source,
    rank: useOnline ? s.lastRank : s.local.deliveries > 0 ? 1 : null,
    totalPlayers: useOnline ? s.lastTotalPlayers : s.local.deliveries > 0 ? 1 : 0,
    skillScore: useOnline ? s.lastSkillScore : localStats.skillScore,
    status,
    ...(message ? { message } : {}),
  };
}

export function loadInitialLeaderboardUI(fallbackLivery = DEFAULT_LIVERY): LeaderboardUIState {
  const s = loadStored(fallbackLivery);
  const online = !!apiBase() && !!s.token && !!s.cachedBoard;
  return toUIState(s, online ? "online" : "offline", "idle");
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
  private data: StoredLeaderboard;
  private source: "online" | "offline" = "offline";
  private status: LeaderboardUIState["status"] = "idle";
  private message?: string;
  private syncing = false;
  private liveryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private onChange: (state: LeaderboardUIState) => void,
    fallbackLivery = DEFAULT_LIVERY,
  ) {
    this.data = loadStored(fallbackLivery);
    this.emit();
  }

  isConfigured(): boolean {
    return !!apiBase();
  }

  private emit() {
    this.onChange(toUIState(this.data, this.source, this.status, this.message));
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

  private localRow(): LeaderboardRow | null {
    const l = this.data.local;
    if (l.deliveries <= 0 && !this.data.name) return null;
    const stats = computeSkillScore({
      deliveries: l.deliveries,
      ratingSum: l.ratingSum,
      onTimeCount: l.onTimeCount,
      cleanRuns: l.cleanRuns,
      challengesWon: l.challengesWon.length,
    });
    return {
      rank: 1,
      playerId: this.data.playerId ?? "local",
      name: this.data.name || "You",
      livery: this.data.livery,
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
      const pid = this.data.playerId;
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

  private async ensureRegistered(): Promise<boolean> {
    const base = apiBase();
    if (!base || !this.data.name) return false;
    if (this.data.token && this.data.playerId) return true;
    try {
      const res = await fetchJson(`${base}/api/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: this.data.name, livery: this.data.livery }),
      });
      if (!res.ok) return false;
      const playerId = typeof res.data.playerId === "string" ? res.data.playerId : null;
      const token = typeof res.data.token === "string" ? res.data.token : null;
      if (!playerId || !token) return false;
      this.data.playerId = playerId;
      this.data.token = token;
      if (typeof res.data.name === "string") this.data.name = sanitizeName(res.data.name).slice(0, 20);
      this.persist();
      return true;
    } catch {
      return false;
    }
  }

  async setNickname(rawName: string, livery?: number): Promise<{ ok: boolean; error?: string }> {
    const name = sanitizeName(rawName);
    if (name.length < 2 || name.length > 20) {
      return { ok: false, error: "Nickname must be 2–20 characters" };
    }
    this.data.name = name;
    if (typeof livery === "number" && Number.isFinite(livery)) this.data.livery = livery;
    this.persist();
    if (this.status === "needs-name") {
      this.status = "idle";
      this.message = undefined;
    }
    this.emit();

    const base = apiBase();
    if (!base) {
      this.setStatus(this.data.local.deliveries > 0 ? "queued-offline" : "idle", undefined, "offline");
      return { ok: true };
    }

    try {
      if (!this.data.token || !this.data.playerId) {
        const ok = await this.ensureRegistered();
        if (ok) {
          this.source = "online";
          this.emit();
          await this.sync();
        } else {
          this.setStatus("queued-offline", "Saved locally – will sync when online", "offline");
        }
      } else {
        const res = await fetchJson(`${base}/api/profile`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.data.token}`,
          },
          body: JSON.stringify({ name: this.data.name, livery: this.data.livery }),
        });
        if (res.ok) {
          this.source = "online";
          this.emit();
          await this.sync();
        } else if (res.status === 401) {
          this.data.token = null;
          this.data.playerId = null;
          this.persist();
          if (await this.ensureRegistered()) {
            this.source = "online";
            this.emit();
            await this.sync();
          }
        } else {
          this.setStatus("offline" === this.source ? "queued-offline" : "idle", undefined);
        }
      }
    } catch {
      this.setStatus("queued-offline", "Saved locally – will sync when online", "offline");
    }
    return { ok: true };
  }

  updateLivery(livery: number) {
    if (!Number.isFinite(livery) || this.data.livery === livery) return;
    this.data.livery = livery;
    this.persist();
    this.emit();
    if (!this.isConfigured() || !this.data.token || !this.data.name) return;
    if (this.liveryTimer !== null) clearTimeout(this.liveryTimer);
    this.liveryTimer = setTimeout(() => {
      this.liveryTimer = null;
      const base = apiBase();
      if (!base || !this.data.token) return;
      void fetchJson(`${base}/api/profile`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.data.token}`,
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
      if (this.data.playerId) params.set("playerId", this.data.playerId);
      const res = await fetchJson(`${base}/api/leaderboard?${params.toString()}`);
      if (!res.ok || !Array.isArray(res.data.rows)) {
        this.source = "offline";
        this.emit();
        return this.buildOfflineBoard();
      }
      const pid = this.data.playerId;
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

  private async submitOne(run: LeaderboardRunPayload): Promise<"ok" | "retry" | "reauth" | "drop"> {
    const base = apiBase();
    if (!base || !this.data.token) return "retry";
    try {
      const res = await fetchJson(`${base}/api/score`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.data.token}`,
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
      if (res.status === 401) return "reauth";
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
    this.applyLocalRun(run);
    if (!this.data.name) {
      this.enqueue(run);
      this.setStatus("needs-name", "Set a nickname to join Table Toppers", this.isConfigured() ? this.source : "offline");
      return;
    }
    if (!this.isConfigured()) {
      this.setStatus("queued-offline", "Saved locally (local preview)", "offline");
      return;
    }
    this.setStatus("submitting", "Submitting to Table Toppers…");
    const reg = await this.ensureRegistered();
    if (!reg) {
      this.enqueue(run);
      this.setStatus("queued-offline", "Offline – queued for sync", "offline");
      return;
    }
    const outcome = await this.submitOne(run);
    if (outcome === "ok") {
      this.setStatus("submitted", undefined, "online");
      if (this.data.pending.length > 0) void this.sync();
    } else if (outcome === "reauth") {
      this.data.token = null;
      this.data.playerId = null;
      this.enqueue(run);
      this.setStatus("queued-offline", "Offline – queued for sync", "offline");
    } else if (outcome === "retry") {
      this.enqueue(run);
      this.setStatus("queued-offline", "Offline – queued for sync", "offline");
    } else {
      this.setStatus("error", "Run rejected by leaderboard validation");
    }
  }

  async sync(): Promise<void> {
    if (this.syncing || !this.isConfigured() || !this.data.name || this.data.pending.length === 0) return;
    this.syncing = true;
    try {
      const reg = await this.ensureRegistered();
      if (!reg) {
        this.source = "offline";
        this.emit();
        return;
      }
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
        } else if (outcome === "reauth") {
          this.data.token = null;
          this.data.playerId = null;
          this.persist();
          break;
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
  }
}
