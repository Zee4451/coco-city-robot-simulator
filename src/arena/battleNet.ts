import { authClient } from "../engine/leaderboard";
import type { BattleEvent, BattleSnapshot, KartInput, MapId, RoomConfig } from "./shared";

export type BattleNetStatus = "disconnected" | "connecting" | "connected" | "error";

export interface BattleConnectOpts {
  room: string;
  quick?: boolean;
  bots?: boolean;
  map?: MapId;
}

const INPUT_INTERVAL_MS = 1000 / 30; // 30 Hz input rate matching server tick
const PING_INTERVAL_MS = 2000;

function wsBaseUrl(): string {
  const raw = (import.meta.env as Record<string, string | undefined>).VITE_LEADERBOARD_API;
  if (!raw || typeof raw !== "string") return "";
  return raw.trim().replace(/\/+$/, "").replace(/^http/i, "ws");
}

export class BattleNet {
  private ws: WebSocket | null = null;
  private lastInputAt = 0;
  private lastSentInput = { throttle: 0, steer: 0, boost: false };
  private seq = 0;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private hasOffset = false;

  connected = false;
  roomCode = "";
  rttMs = 0;
  serverOffsetMs = 0;

  onSnapshot: (snap: BattleSnapshot, serverTimeMs: number) => void = () => {};
  onEvents: (events: BattleEvent[]) => void = () => {};
  onStatus: (status: BattleNetStatus, info?: string) => void = () => {};
  onError: (msg: string) => void = () => {};

  isConfigured(): boolean {
    return !!wsBaseUrl() && !!authClient.getStoredSession()?.token;
  }

  connect(opts: BattleConnectOpts): boolean {
    this.close();
    const base = wsBaseUrl();
    const token = authClient.getStoredSession()?.token;
    if (!base || !token) {
      this.onError("Sign in online to play multiplayer.");
      this.onStatus("error", "Offline");
      return false;
    }

    const code = (opts.room || "QUICK1").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "QUICK1";
    this.roomCode = code;
    const params = new URLSearchParams({
      room: code,
      quick: opts.quick ? "1" : "0",
      bots: opts.bots === false ? "0" : "1",
    });
    if (opts.map) params.set("map", opts.map);
    const url = `${base}/api/battle/ws?${params.toString()}`;

    this.onStatus("connecting", code);
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.onError("Could not open multiplayer connection.");
      this.onStatus("error", "Connection failed");
      return false;
    }
    this.ws = ws;

    ws.addEventListener("open", () => {
      this.send({ type: "auth", token });
      this.startPing();
    });

    ws.addEventListener("message", (ev) => {
      let msg: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(String(ev.data));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
        msg = parsed as Record<string, unknown>;
      } catch {
        return;
      }
      const type = msg.type;
      if (type === "authed" || type === "welcome") {
        this.connected = true;
        this.onStatus("connected", code);
        this.sendPing();
        return;
      }
      if (type === "pong") {
        const clientT = typeof msg.clientT === "number" ? msg.clientT : 0;
        const serverTime = typeof msg.serverTime === "number" ? msg.serverTime : Date.now();
        if (clientT > 0) {
          const now = performance.now();
          const sampleRtt = Math.max(1, now - clientT);
          this.rttMs = this.rttMs > 0 ? this.rttMs * 0.75 + sampleRtt * 0.25 : sampleRtt;
          const sampleOffset = serverTime - (Date.now() - sampleRtt * 0.5);
          this.serverOffsetMs = this.hasOffset ? this.serverOffsetMs * 0.8 + sampleOffset * 0.2 : sampleOffset;
          this.hasOffset = true;
        }
        return;
      }
      if (type === "snapshot" && msg.data && typeof msg.data === "object") {
        if (!this.connected) {
          this.connected = true;
          this.onStatus("connected", code);
        }
        const serverTime = typeof msg.serverTime === "number" ? msg.serverTime : Date.now() + this.serverOffsetMs;
        this.onSnapshot(msg.data as BattleSnapshot, serverTime);
        return;
      }
      if (type === "events" && Array.isArray(msg.events)) {
        this.onEvents(msg.events as BattleEvent[]);
        return;
      }
      if (type === "error" && typeof msg.error === "string") {
        this.onError(msg.error);
      }
    });

    ws.addEventListener("close", (ev) => {
      if (this.ws === ws) {
        this.stopPing();
        this.ws = null;
        this.connected = false;
        if (ev.code === 4001) {
          this.onError("Session expired — please sign in again.");
          this.onStatus("error", "Unauthorized");
        } else {
          this.onStatus("disconnected", ev.reason || "");
        }
      }
    });

    ws.addEventListener("error", () => {
      if (this.ws === ws) {
        this.onError("Connection error.");
        this.onStatus("error", "Connection error");
      }
    });

    return true;
  }

  private startPing() {
    this.stopPing();
    this.pingTimer = setInterval(() => this.sendPing(), PING_INTERVAL_MS);
  }

  private stopPing() {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private sendPing() {
    if (!this.connected) return;
    this.send({ type: "ping", clientT: performance.now() });
  }

  private send(payload: Record<string, unknown>) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      /* ignore transient close */
    }
  }

  /** Sends throttled input (30 Hz max, immediate on change, idle dedup) and returns monotonic seq or null if skipped. */
  sendInput(input: KartInput): number | null {
    if (!this.connected) return null;
    const now = performance.now();
    const throttle = Math.max(-1, Math.min(1, Math.round(input.throttle * 100) / 100));
    const steer = Math.max(-1, Math.min(1, Math.round(input.steer * 100) / 100));
    const boost = !!input.boost;

    const changed =
      throttle !== this.lastSentInput.throttle ||
      steer !== this.lastSentInput.steer ||
      boost !== this.lastSentInput.boost;

    const idle = throttle === 0 && steer === 0 && !boost;
    const prevIdle = this.lastSentInput.throttle === 0 && this.lastSentInput.steer === 0 && !this.lastSentInput.boost;

    if (idle && prevIdle) return null;
    if (!changed && now - this.lastInputAt < INPUT_INTERVAL_MS) return null;
    if (changed && now - this.lastInputAt < INPUT_INTERVAL_MS * 0.5) return null;

    this.lastInputAt = now;
    this.lastSentInput = { throttle, steer, boost };
    const seq = ++this.seq;
    this.send({ type: "input", seq, throttle, steer, boost, ct: now });
    return seq;
  }

  sendReady(ready: boolean) {
    this.send({ type: "ready", ready });
  }

  sendSetBots(enabled: boolean) {
    this.send({ type: "setBots", enabled });
  }

  sendSetMap(mapId: MapId) {
    this.send({ type: "setMap", mapId });
  }

  sendSetRoomConfig(config: Partial<RoomConfig>) {
    this.send({ type: "setRoomConfig", config });
  }

  sendStart() {
    this.send({ type: "start" });
  }

  /** Sends an immediate fire command with zero duplicate suppression so every tap registers. */
  sendFire() {
    this.send({ type: "fire" });
  }

  close() {
    this.stopPing();
    const ws = this.ws;
    this.ws = null;
    this.connected = false;
    this.hasOffset = false;
    this.rttMs = 0;
    this.serverOffsetMs = 0;
    this.lastSentInput = { throttle: 0, steer: 0, boost: false };
    if (ws) {
      try {
        ws.close(1000, "leave");
      } catch {
        /* ignore */
      }
    }
  }
}
