import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ArenaEngine, type BattleUIState } from "../arena/arenaEngine";
import {
  MAP_LIST,
  getMap,
  type BattleStanding,
  type ItemKind,
  type KartState,
  type MapId,
} from "../arena/shared";
import { useUI } from "../engine/store";
import { cn } from "../utils/cn";
import { Btn, Label, Panel, fmtTime } from "./common";

const ITEM_META: Record<ItemKind, { icon: string; name: string; tone: string }> = {
  machinegun: { icon: "🔫", name: "Machine Gun", tone: "text-yellow-200 ring-yellow-400/55 bg-yellow-500/20" },
  bullets: { icon: "⚡", name: "Bullets", tone: "text-cyan-200 ring-cyan-400/55 bg-cyan-500/20" },
  rockets: { icon: "🚀", name: "Rockets", tone: "text-orange-200 ring-orange-400/55 bg-orange-500/20" },
  cannonballs: { icon: "⚫", name: "Cannonballs", tone: "text-indigo-200 ring-indigo-300/50 bg-indigo-500/25" },
  nuke: { icon: "☢️", name: "Nuke", tone: "text-lime-200 ring-lime-400/70 bg-lime-500/25" },
  grenuke: { icon: "💣", name: "Grenuke", tone: "text-emerald-200 ring-orange-400/60 bg-emerald-500/20" },
  snowball: { icon: "❄️", name: "Snowball", tone: "text-sky-100 ring-sky-300/60 bg-sky-400/25" },
  mines: { icon: "💥", name: "Mines", tone: "text-rose-200 ring-rose-400/55 bg-rose-500/20" },
  spikes: { icon: "⚔️", name: "Spikes", tone: "text-slate-100 ring-rose-300/60 bg-rose-500/25" },
  invincible: { icon: "👑", name: "Invincible", tone: "text-amber-100 ring-amber-300/80 bg-amber-400/30" },
  fakeloot: { icon: "🎁", name: "Fake Loot", tone: "text-pink-200 ring-pink-400/60 bg-pink-600/25" },
};

interface BattleTopRow {
  playerId: string;
  name: string;
  livery: number;
  wins: number;
  kills: number;
  deaths: number;
  matches: number;
}

const swatchHex = (hex: number) => `#${(hex & 0xffffff).toString(16).padStart(6, "0")}`;

function apiBase(): string {
  const raw = (import.meta.env as Record<string, string | undefined>).VITE_LEADERBOARD_API;
  if (!raw || typeof raw !== "string") return "";
  return raw.trim().replace(/\/+$/, "");
}

function makeRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function MapPickerGrid({
  selected,
  disabled = false,
  onSelect,
}: {
  selected: MapId;
  disabled?: boolean;
  onSelect: (id: MapId) => void;
}) {
  return (
    <div className="grid max-h-[34vh] grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-4">
      {MAP_LIST.map((m) => {
        const active = m.id === selected;
        const accent = swatchHex(m.accent);
        return (
          <button
            key={m.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(m.id)}
            className={cn(
              "flex flex-col rounded-xl border p-2 text-left transition",
              active
                ? "border-white/60 bg-white/14 shadow-md"
                : "border-white/10 bg-slate-950/75 hover:border-white/30 hover:bg-white/8",
              disabled && !active && "opacity-55",
              disabled && "cursor-default",
            )}
          >
            <div className="mb-1 h-1 w-full rounded-full" style={{ backgroundColor: accent }} />
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
              <span className="truncate text-[11px] font-black leading-tight text-white">
                {m.name}
              </span>
            </div>
            <div className="mt-0.5 line-clamp-2 text-[9px] leading-snug text-slate-400">
              {m.tip}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function BattleJoystick({
  axis,
  hintA,
  hintB,
  accentClass,
  onChange,
}: {
  axis: "y" | "x";
  hintA: string;
  hintB: string;
  accentClass: string;
  onChange: (value: number) => void;
}) {
  const padRef = useRef<HTMLDivElement>(null);
  const pointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState(0);

  const emit = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxR = (axis === "y" ? rect.height : rect.width) * 0.36;
    const raw =
      axis === "y"
        ? (e.clientY - (rect.top + rect.height / 2)) / maxR
        : (e.clientX - (rect.left + rect.width / 2)) / maxR;
    const clamped = Math.max(-1, Math.min(1, raw));
    setKnob(clamped);
    onChange(axis === "y" ? -clamped : clamped);
  };

  const reset = () => {
    pointerId.current = null;
    setKnob(0);
    onChange(0);
  };

  return (
    <div
      ref={padRef}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        if (pointerId.current !== null) return;
        pointerId.current = e.pointerId;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        emit(e);
      }}
      onPointerMove={(e) => {
        if (pointerId.current !== e.pointerId) return;
        e.stopPropagation();
        emit(e);
      }}
      onPointerUp={(e) => {
        if (pointerId.current !== e.pointerId) return;
        e.stopPropagation();
        reset();
      }}
      onPointerCancel={(e) => {
        if (pointerId.current !== e.pointerId) return;
        e.stopPropagation();
        reset();
      }}
      className="pointer-events-auto relative flex h-[108px] w-[108px] touch-none select-none items-center justify-center rounded-full bg-slate-950/65 ring-2 ring-white/20"
    >
      <div
        className={cn(
          "pointer-events-none absolute rounded-full bg-white/10",
          axis === "y" ? "h-[78%] w-3" : "h-3 w-[78%]",
        )}
      />
      <span
        className={cn(
          "pointer-events-none absolute text-[9px] font-bold text-slate-300/80",
          axis === "y" ? "top-2" : "left-2.5",
        )}
      >
        {hintA}
      </span>
      <span
        className={cn(
          "pointer-events-none absolute text-[9px] font-bold text-slate-300/80",
          axis === "y" ? "bottom-2" : "right-2.5",
        )}
      >
        {hintB}
      </span>
      <div
        className={cn(
          "pointer-events-none flex h-11 w-11 items-center justify-center rounded-full shadow-lg shadow-black/60 ring-2 ring-white/40 transition-transform",
          knob === 0 ? "duration-100" : "duration-0",
          accentClass,
        )}
        style={{
          transform: axis === "y" ? `translateY(${knob * 30}px)` : `translateX(${knob * 30}px)`,
        }}
      >
        <span className="h-2.5 w-2.5 rounded-full bg-white/80" />
      </div>
    </div>
  );
}

function StandingsTable({ rows, myId }: { rows: BattleStanding[]; myId: string }) {
  return (
    <div className="overflow-x-auto rounded-xl bg-slate-950/80 ring-1 ring-white/10">
      <table className="w-full min-w-[300px] border-collapse text-xs">
        <thead>
          <tr className="border-b border-white/10 bg-slate-950/60 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <th className="py-2 pl-2 text-center">#</th>
            <th className="py-2 pr-2 text-left">Operator</th>
            <th className="py-2 pr-2 text-right">KOs</th>
            <th className="py-2 pr-2 text-right">Deaths</th>
            <th className="py-2 pr-2 text-right">DMG</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isMe = r.id === myId;
            return (
              <tr
                key={r.id}
                className={cn(
                  "border-b border-white/6",
                  isMe ? "bg-pink-500/15 font-bold text-white" : "text-slate-200",
                )}
              >
                <td className="w-9 py-2 pl-2 text-center">
                  {r.rank === 1 ? "🥇" : r.rank === 2 ? "🥈" : r.rank === 3 ? "🥉" : `#${r.rank}`}
                </td>
                <td className="max-w-[140px] py-2 pr-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/25"
                      style={{ backgroundColor: swatchHex(r.livery) }}
                    />
                    <span className="truncate">{r.bot ? r.name : `@${r.name}`}</span>
                    {r.bot && (
                      <span className="rounded bg-white/10 px-1 py-px text-[9px] font-bold text-slate-300">
                        BOT
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-2 pr-2 text-right font-mono text-emerald-300">{r.kills}</td>
                <td className="py-2 pr-2 text-right font-mono text-rose-300">{r.deaths}</td>
                <td className="py-2 pr-2 text-right font-mono text-amber-200">{Math.round(r.damageDealt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function BattleToppersTab() {
  const [rows, setRows] = useState<BattleTopRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const base = apiBase();

  useEffect(() => {
    if (!base) {
      setLoading(false);
      setErr("Global battle leaderboard is offline.");
      return;
    }
    let alive = true;
    fetch(`${base}/api/battle/leaderboard?limit=50`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Request failed"))))
      .then((data: { rows?: BattleTopRow[] }) => {
        if (!alive) return;
        setRows(Array.isArray(data.rows) ? data.rows : []);
      })
      .catch(() => {
        if (!alive) return;
        setErr("Could not reach battle leaderboard.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [base]);

  if (loading) return <div className="py-6 text-center text-xs text-slate-400">Loading Battle Toppers…</div>;
  if (err) return <div className="py-6 text-center text-xs text-slate-400">{err}</div>;
  if (!rows.length) return <div className="py-6 text-center text-xs text-slate-400">No online arena matches yet.</div>;

  return (
    <div className="max-h-72 overflow-auto rounded-xl bg-slate-950/80 ring-1 ring-white/10">
      <table className="w-full min-w-[300px] border-collapse text-xs">
        <thead>
          <tr className="border-b border-white/10 bg-slate-950/60 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <th className="py-2 pl-2 text-center">#</th>
            <th className="py-2 pr-2 text-left">Operator</th>
            <th className="py-2 pr-2 text-right">Wins</th>
            <th className="py-2 pr-2 text-right">KOs</th>
            <th className="py-2 pr-2 text-right">Deaths</th>
            <th className="py-2 pr-2 text-right">Matches</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.playerId} className="border-b border-white/6 text-slate-200">
              <td className="w-9 py-2 pl-2 text-center">
                {i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`}
              </td>
              <td className="max-w-[130px] py-2 pr-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/25"
                    style={{ backgroundColor: swatchHex(r.livery) }}
                  />
                  <span className="truncate font-semibold">@{r.name}</span>
                </div>
              </td>
              <td className="py-2 pr-2 text-right font-mono font-bold text-amber-300">{r.wins}</td>
              <td className="py-2 pr-2 text-right font-mono text-emerald-300">{r.kills}</td>
              <td className="py-2 pr-2 text-right font-mono text-rose-300">{r.deaths}</td>
              <td className="py-2 pr-2 text-right font-mono text-slate-300">{r.matches}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type ExtendedUIState = BattleUIState & {
  mapId?: MapId;
  rttMs?: number;
};

type ExtendedEngine = ArenaEngine & {
  setMap?: (id: MapId) => void;
  startOffline: (botsCount?: number, mapId?: MapId) => void;
  startOnline: (opts: { room: string; quick?: boolean; botsEnabled?: boolean; mapId?: MapId }) => boolean;
};

export function BattleView({ onExit }: { onExit: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ExtendedEngine | null>(null);
  const [st, setSt] = useState<ExtendedUIState | null>(null);
  const [lobbyTab, setLobbyTab] = useState<"play" | "toppers">("play");
  const [selectedMap, setSelectedMap] = useState<MapId>("standard");
  const [joinCode, setJoinCode] = useState("");
  const [privateBots, setPrivateBots] = useState(true);
  const [copied, setCopied] = useState(false);
  const [steerBtn, setSteerBtn] = useState<-1 | 0 | 1>(0);

  const settings = useUI((s) => s.settings);
  const controls = useUI((s) => s.controls);
  const lb = useUI((s) => s.leaderboard);

  const onlineReady = !!apiBase() && lb.authenticated && !lb.offlineGuest;
  const touchMode =
    settings.controlMode === "touch" ||
    (settings.controlMode === "auto" && controls.isTouchDevice);

  useEffect(() => {
    let cancelled = false;
    let engine: ExtendedEngine | null = null;
    let unsub: (() => void) | null = null;
    const id = setTimeout(() => {
      if (!hostRef.current || cancelled) return;
      engine = new ArenaEngine(hostRef.current) as ExtendedEngine;
      engineRef.current = engine;
      setSt(engine.getState() as ExtendedUIState);
      unsub = engine.onState((next) => {
        if (!cancelled) setSt(next as ExtendedUIState);
      });
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
      unsub?.();
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  const snap = st?.snapshot ?? null;
  const phase = snap?.phase ?? "lobby";
  const inLobby = !st || st.mode === "idle" || phase === "lobby";
  const inMatch = !!st && st.mode !== "idle" && (phase === "countdown" || phase === "playing");
  const ended = !!st && st.mode !== "idle" && phase === "ended";
  const players = snap?.players ?? [];
  const me: KartState | undefined = players.find((p) => p.id === st?.myId);
  const isHost = !!snap && snap.hostId === st?.myId;
  const activeMapId: MapId = st?.mapId ?? snap?.mapId ?? selectedMap;
  const activeMap = getMap(activeMapId);
  const rttMs = Math.round(st?.rttMs ?? 0);

  const standings: BattleStanding[] = snap?.standings ??
    [...players]
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.damageDealt - a.damageDealt)
      .map((p, i) => ({
        id: p.id,
        name: p.name,
        livery: p.livery,
        bot: p.bot,
        kills: p.kills,
        deaths: p.deaths,
        damageDealt: p.damageDealt,
        rank: i + 1,
      }));

  const startQuick = () => {
    const e = engineRef.current;
    if (!e) return;
    if (onlineReady) e.startOnline({ room: "QUICK1", quick: true, botsEnabled: true });
    else e.startOffline(5, selectedMap);
  };

  const createPrivate = () => {
    const e = engineRef.current;
    if (!e) return;
    const code = makeRoomCode();
    if (onlineReady) e.startOnline({ room: code, quick: false, botsEnabled: privateBots, mapId: selectedMap });
    else e.startOffline(privateBots ? 5 : 1, selectedMap);
  };

  const joinPrivate = () => {
    const e = engineRef.current;
    const code = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    if (!e || code.length < 4) return;
    if (onlineReady) e.startOnline({ room: code, quick: false, botsEnabled: privateBots });
  };

  const handleLobbyMapPick = (id: MapId) => {
    setSelectedMap(id);
    if (st && st.mode !== "idle" && isHost) {
      engineRef.current?.setMap?.(id);
    }
  };

  const copyCode = () => {
    if (!st?.roomCode) return;
    void navigator.clipboard?.writeText(st.roomCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const hpPct = me ? Math.max(0, Math.min(100, (me.hp / Math.max(1, me.maxHp)) * 100)) : 100;
  const itemMeta = me?.item ? ITEM_META[me.item] : null;
  const scale = Math.max(0.8, Math.min(1.3, settings.touchScale ?? 1));
  const opacity = Math.max(0.3, Math.min(1, settings.touchOpacity ?? 0.85));
  const rttTone = rttMs <= 75 ? "text-emerald-300" : rttMs <= 140 ? "text-amber-300" : "text-rose-300";

  const setBtnSteer = (dir: -1 | 0 | 1) => {
    setSteerBtn(dir);
    // Engine yaw convention: +1 = turn left, -1 = turn right.
    engineRef.current?.setTouchSteer(-dir);
  };

  return (
    <main className="fixed inset-0 select-none overflow-hidden bg-slate-950 text-white">
      <div ref={hostRef} className="absolute inset-0 touch-none" />

      {/* Pre-match Lobby / Mode Chooser */}
      {inLobby && (
        <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-3 safe-top safe-bottom safe-x sm:p-4">
          <Panel noBlur className="my-auto max-h-[94dvh] w-full max-w-xl space-y-2.5 overflow-y-auto p-4 shadow-2xl sm:space-y-3 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Label>Multiplayer · Arena</Label>
                <h1 className="text-xl font-black leading-tight tracking-tight sm:text-2xl">
                  Coco <span className="bg-gradient-to-r from-pink-400 to-orange-400 bg-clip-text text-transparent">Smash Kart</span>
                </h1>
              </div>
              <Btn className="px-2.5 py-1 text-xs" onClick={onExit}>Exit to City</Btn>
            </div>

            {st?.mode === "idle" ? (
              <>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950/90 p-1 ring-1 ring-white/10">
                  <button
                    onClick={() => setLobbyTab("play")}
                    className={cn(
                      "rounded-lg py-1.5 text-xs font-bold transition",
                      lobbyTab === "play" ? "bg-pink-500 text-white" : "text-slate-300 hover:bg-white/8",
                    )}
                  >
                    Play Arena
                  </button>
                  <button
                    onClick={() => setLobbyTab("toppers")}
                    className={cn(
                      "rounded-lg py-1.5 text-xs font-bold transition",
                      lobbyTab === "toppers" ? "bg-pink-500 text-white" : "text-slate-300 hover:bg-white/8",
                    )}
                  >
                    Battle Toppers
                  </button>
                </div>

                {lobbyTab === "toppers" ? (
                  <BattleToppersTab />
                ) : (
                  <div className="space-y-2.5">
                    <button
                      onClick={startQuick}
                      className="w-full rounded-xl bg-gradient-to-r from-pink-600 via-rose-500 to-orange-500 px-4 py-2.5 text-left text-white shadow-lg shadow-pink-600/25 ring-1 ring-white/25 transition hover:brightness-110 active:scale-[0.99]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-black">
                          ⚡ Quick Match {onlineReady ? "(Online)" : "(Local Practice)"}
                        </span>
                        <span className="rounded-full bg-black/30 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-200 ring-1 ring-white/20">
                          Auto-Rotating 8 Maps
                        </span>
                      </div>
                      <div className="text-[11px] text-white/85">
                        {onlineReady ? "Live multiplayer rooms with AI fill & 11 weapons" : "Instant 6-kart battle against AI bots"}
                      </div>
                    </button>

                    {/* 8-Map Picker Grid */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label>Select Arena Map (8 Maps)</Label>
                        <span className="text-[10px] font-semibold text-slate-300">
                          {getMap(selectedMap).name}
                        </span>
                      </div>
                      <MapPickerGrid selected={selectedMap} onSelect={setSelectedMap} />
                    </div>

                    <div className="space-y-2 rounded-xl bg-white/6 p-2.5 ring-1 ring-white/10">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-200">Private Room</span>
                        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                          <input
                            type="checkbox"
                            className="accent-pink-500"
                            checked={privateBots}
                            onChange={(e) => setPrivateBots(e.target.checked)}
                          />
                          Bots {privateBots ? "ON" : "OFF"}
                        </label>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <Btn className="w-full text-xs" onClick={createPrivate}>
                          ＋ Create Private Room
                        </Btn>
                        <Btn className="w-full text-xs" onClick={() => engineRef.current?.startOffline(5, selectedMap)}>
                          🤖 Practice vs Bots (Offline)
                        </Btn>
                      </div>
                      {onlineReady && (
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            maxLength={8}
                            value={joinCode}
                            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                            onKeyDown={(e) => e.stopPropagation()}
                            placeholder="Room code (e.g. K7M2)"
                            autoComplete="off"
                            data-lpignore="true"
                            data-1p-ignore="true"
                            className="min-w-0 flex-1 rounded-lg bg-slate-950 px-2.5 py-1.5 font-mono text-xs uppercase text-white placeholder-slate-500 ring-1 ring-white/15 focus:outline-none focus:ring-pink-400"
                          />
                          <Btn tone="active" className="px-3 py-1.5 text-xs" disabled={joinCode.trim().length < 4} onClick={joinPrivate}>
                            Join
                          </Btn>
                        </div>
                      )}
                    </div>

                    {!onlineReady && (
                      <div className="text-center text-[10px] text-slate-400">
                        Sign in online to play live multiplayer rooms &amp; climb Battle Toppers.
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              /* Active Room Lobby Roster */
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 rounded-xl bg-white/6 px-3 py-2 ring-1 ring-white/10">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Room Code</div>
                    <div className="font-mono text-lg font-black tracking-widest text-cyan-300">
                      {st?.roomCode || "LOCAL"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {st?.roomCode && (
                      <Btn className="px-2.5 py-1 text-xs" onClick={copyCode}>
                        {copied ? "Copied!" : "Copy"}
                      </Btn>
                    )}
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ring-1",
                        st?.mode === "online"
                          ? "bg-emerald-500/15 text-emerald-300 ring-emerald-400/35"
                          : "bg-white/8 text-slate-300 ring-white/15",
                      )}
                    >
                      {st?.mode === "online" ? st.netStatus : "Offline"}
                    </span>
                  </div>
                </div>

                {st?.error && (
                  <div className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300 ring-1 ring-red-400/30">
                    {st.error}
                  </div>
                )}

                {/* Map Picker inside Private/Offline Lobby (host controls, non-host locked) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label>{isHost ? "Arena Map (Host Select)" : "Arena Map"}</Label>
                    <span className="flex items-center gap-1.5 text-[10px] font-bold text-slate-200">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: swatchHex(activeMap.accent) }} />
                      {activeMap.name}
                    </span>
                  </div>
                  <MapPickerGrid
                    selected={activeMapId}
                    disabled={!isHost}
                    onSelect={handleLobbyMapPick}
                  />
                </div>

                <div className="space-y-1">
                  <Label>Players ({players.length}/6)</Label>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {players.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg bg-slate-950/80 px-2.5 py-1.5 text-xs ring-1 ring-white/8"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/30"
                            style={{ backgroundColor: swatchHex(p.livery) }}
                          />
                          <span className="truncate font-semibold">{p.bot ? p.name : `@${p.name}`}</span>
                          {p.bot && <span className="rounded bg-white/10 px-1 text-[9px] font-bold text-slate-300">BOT</span>}
                          {snap?.hostId === p.id && <span className="rounded bg-amber-400/20 px-1 text-[9px] font-bold text-amber-200">HOST</span>}
                        </div>
                        <span className={cn("font-bold", p.ready || p.bot ? "text-emerald-300" : "text-slate-400")}>
                          {p.ready || p.bot ? "Ready" : "Wait"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {isHost && (
                  <label className="flex cursor-pointer items-center justify-between rounded-lg bg-white/6 px-3 py-1.5 text-xs ring-1 ring-white/10">
                    <span>Fill empty slots with AI bots</span>
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-pink-500"
                      checked={snap?.botsEnabled ?? true}
                      onChange={(e) => engineRef.current?.setBotsEnabled(e.target.checked)}
                    />
                  </label>
                )}

                <div className="flex gap-2">
                  {isHost ? (
                    <Btn tone="primary" className="flex-1" onClick={() => engineRef.current?.startMatch()}>
                      Start Match
                    </Btn>
                  ) : (
                    <Btn
                      tone={me?.ready ? "active" : "primary"}
                      className="flex-1"
                      onClick={() => engineRef.current?.setReady(!me?.ready)}
                    >
                      {me?.ready ? "✓ Ready" : "Ready Up"}
                    </Btn>
                  )}
                  <Btn onClick={() => engineRef.current?.leaveRoom()}>Leave Room</Btn>
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* In-Match HUD */}
      {inMatch && snap && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden safe-top safe-bottom safe-x">
          {/* Top-left: HP + Status Timers */}
          <div className="absolute left-2 top-2 flex flex-col items-start gap-1 sm:left-4 sm:top-3">
            <div className="w-32 rounded-xl bg-slate-950/82 px-2.5 py-1.5 ring-1 ring-white/15 sm:w-44 sm:py-2">
              <div className="flex justify-between font-mono text-[11px] font-bold">
                <span>HP</span>
                <span className={hpPct <= 25 ? "text-red-300" : hpPct <= 55 ? "text-amber-300" : "text-emerald-300"}>
                  {Math.round(me?.hp ?? 0)}
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className={cn(
                    "h-full transition-all duration-100",
                    hpPct <= 25 ? "bg-red-500" : hpPct <= 55 ? "bg-amber-400" : "bg-emerald-400",
                  )}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>

            <div className="flex max-w-[160px] flex-wrap gap-1 sm:max-w-[220px]">
              {me && me.invincibleTimer > 0 && (
                <span className="animate-pulse rounded-full bg-amber-300 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-slate-950 shadow-md shadow-amber-400/50 ring-1 ring-white/60">
                  👑 INVINCIBLE {me.invincibleTimer.toFixed(1)}s
                </span>
              )}
              {me && me.spikesTimer > 0 && (
                <span className="rounded-full bg-rose-500/95 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-white shadow-md shadow-rose-500/40 ring-1 ring-rose-200/50">
                  ⚔️ SPIKY {me.spikesTimer.toFixed(1)}s
                </span>
              )}
              {me && me.freezeTimer > 0 && (
                <span className="animate-pulse rounded-full bg-sky-300 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-slate-950 shadow-md shadow-sky-400/40 ring-1 ring-white/60">
                  ❄️ FROZEN {me.freezeTimer.toFixed(1)}s
                </span>
              )}
              {me && me.oilTimer > 0 && (
                <span className="rounded-full bg-amber-700/95 px-2 py-0.5 text-[10px] font-black uppercase text-amber-100 ring-1 ring-amber-300/50">
                  🛢️ OIL SLIP!
                </span>
              )}
              {me && me.turboTimer > 0 && (
                <span className="rounded-full bg-amber-400/95 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-slate-950">
                  🔥 TURBO
                </span>
              )}
              {me && (me.shieldTimer > 0 || me.shieldHits > 0) && (
                <span className="rounded-full bg-sky-500/90 px-2 py-0.5 text-[10px] font-black uppercase text-slate-950">
                  🛡️ SHIELD
                </span>
              )}
              {me && me.stunTimer > 0 && (
                <span className="rounded-full bg-fuchsia-500 px-2 py-0.5 text-[10px] font-black uppercase text-white">
                  ⚡ STUNNED
                </span>
              )}
            </div>
          </div>

          {/* Top-center: Timer + KOs/Deaths + Map badge + RTT */}
          <div className="absolute left-1/2 top-2 flex -translate-x-1/2 flex-col items-center gap-1 sm:top-3">
            <div className="flex items-center gap-2 rounded-full bg-slate-950/84 px-3 py-1 font-mono text-xs font-bold ring-1 ring-white/15 sm:gap-2.5 sm:px-4 sm:py-1.5 sm:text-sm">
              <span className={snap.timeLeft <= 20 ? "text-rose-300" : "text-white"}>
                {fmtTime(Math.max(0, snap.timeLeft))}
              </span>
              <span className="text-white/20">|</span>
              <span className="text-emerald-300">{me?.kills ?? 0} KO</span>
              <span className="text-rose-300">{me?.deaths ?? 0} D</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/75 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-200 ring-1 ring-white/12 sm:text-[10px]">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: swatchHex(activeMap.accent) }} />
                {activeMap.name}
              </span>
              {st?.mode === "online" && (
                <span className={cn("rounded-full bg-slate-950/75 px-2 py-0.5 font-mono text-[9px] font-bold ring-1 ring-white/12 sm:text-[10px]", rttTone)}>
                  {rttMs > 0 ? `${rttMs} ms` : "… ms"}
                </span>
              )}
            </div>
          </div>

          {/* Top-right: Controls + Kill Feed */}
          <div className="absolute right-2 top-2 flex flex-col items-end gap-1.5 sm:right-4 sm:top-3">
            <div className="pointer-events-auto flex gap-1">
              <Btn
                className="bg-slate-950/82 px-2 py-1 text-[11px] sm:px-2.5 sm:text-xs"
                onClick={() => engineRef.current?.toggleCam()}
              >
                Cam
              </Btn>
              <Btn
                className={cn(
                  "bg-slate-950/82 px-2 py-1 text-[11px] sm:px-2.5 sm:text-xs",
                  st?.scoreboardOpen && "bg-cyan-400 text-slate-950",
                )}
                onClick={() => engineRef.current?.setScoreboard(!st?.scoreboardOpen)}
              >
                Scores
              </Btn>
              <Btn
                tone="danger"
                className="px-2 py-1 text-[11px] sm:px-2.5 sm:text-xs"
                onClick={onExit}
              >
                Exit
              </Btn>
            </div>
            <div className="flex flex-col items-end gap-1">
              {(st?.killFeed ?? []).slice(-3).map((kf) => (
                <div
                  key={kf.id}
                  className="max-w-[180px] truncate rounded-full bg-slate-950/78 px-2.5 py-0.5 text-[10px] font-semibold text-slate-100 ring-1 ring-white/10 sm:max-w-[230px]"
                >
                  {kf.text}
                </div>
              ))}
            </div>
          </div>

          {/* Countdown overlay */}
          {phase === "countdown" && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="animate-pulse text-7xl font-black tracking-tight text-amber-300 drop-shadow-[0_6px_24px_rgba(0,0,0,0.9)] sm:text-8xl">
                {snap.timeLeft > 0.2 ? Math.ceil(snap.timeLeft) : "GO!"}
              </div>
            </div>
          )}

          {/* Respawn banner */}
          {phase === "playing" && me && !me.alive && (
            <div className="absolute left-1/2 top-1/3 -translate-x-1/2 rounded-2xl bg-slate-950/88 px-5 py-3 text-center ring-1 ring-rose-400/50">
              <div className="text-sm font-black uppercase tracking-wider text-rose-300">Knocked Out!</div>
              <div className="mt-0.5 font-mono text-xs text-slate-300">
                Respawning in {Math.max(0, me.respawnIn).toFixed(1)}s…
              </div>
            </div>
          )}

          {/* Desktop bottom-center active weapon + control hint */}
          {!touchMode && (
            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5">
              <div
                className={cn(
                  "flex items-center gap-2.5 rounded-2xl px-4 py-2 ring-1",
                  itemMeta ? itemMeta.tone : "bg-slate-950/82 text-slate-300 ring-white/15",
                )}
              >
                <span className="text-2xl leading-none">{itemMeta ? itemMeta.icon : "❓"}</span>
                <div className="leading-tight">
                  <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider">
                    <span>{itemMeta ? itemMeta.name : "No Weapon"}</span>
                    {itemMeta && me && me.ammo >= 1 && (
                      <span className="rounded bg-black/35 px-1.5 py-px font-mono text-[11px]">
                        ×{me.ammo}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] opacity-80">
                    {itemMeta ? "Space / RT to fire" : "Hit a ? crate"}
                  </div>
                </div>
              </div>
              <div className="rounded-full bg-slate-950/70 px-3 py-0.5 text-[10px] text-slate-400">
                Space / RT Fire · Shift / LT Boost · C Cam · Tab Scores
              </div>
            </div>
          )}

          {/* Mobile Touch Controls */}
          {touchMode && (
            <>
              <div
                className="pointer-events-none absolute bottom-0 left-0"
                style={{
                  paddingLeft: "max(0.625rem, env(safe-area-inset-left))",
                  paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))",
                  opacity,
                  transform: `scale(${scale})`,
                  transformOrigin: "bottom left",
                }}
              >
                <BattleJoystick
                  axis="y"
                  hintA="▲"
                  hintB="▼"
                  accentClass="bg-emerald-400/85"
                  onChange={(v) => engineRef.current?.setTouchThrottle(v)}
                />
              </div>

              <div
                className="pointer-events-none absolute bottom-0 right-0 flex flex-col items-end gap-1.5"
                style={{
                  paddingRight: "max(0.625rem, env(safe-area-inset-right))",
                  paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))",
                  opacity,
                  transform: `scale(${scale})`,
                  transformOrigin: "bottom right",
                }}
              >
                <div className="flex items-center gap-2">
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      engineRef.current?.setTouchBoost(true);
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      engineRef.current?.setTouchBoost(false);
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      engineRef.current?.setTouchBoost(false);
                    }}
                    className="pointer-events-auto flex h-11 min-w-[66px] touch-none items-center justify-center rounded-full bg-amber-500/30 px-3 text-[11px] font-black uppercase tracking-wider text-amber-200 ring-2 ring-amber-300/60 active:scale-95 active:bg-amber-400 active:text-slate-950"
                  >
                    Boost
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      engineRef.current?.setTouchFire(true);
                      engineRef.current?.triggerFire();
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      engineRef.current?.setTouchFire(false);
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      engineRef.current?.setTouchFire(false);
                    }}
                    className="pointer-events-auto relative flex h-[70px] w-[70px] touch-none flex-col items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-xl shadow-rose-600/45 ring-2 ring-white/40 active:scale-95"
                  >
                    <span className="text-xl leading-none">{itemMeta ? itemMeta.icon : "🎯"}</span>
                    <span className="text-[9px] font-black uppercase tracking-wider">
                      {itemMeta ? itemMeta.name.split(" ")[0] : "Fire"}
                    </span>
                    {itemMeta && me && me.ammo >= 1 && (
                      <span className="absolute -right-1 -top-1 rounded-full bg-slate-950 px-1.5 py-px font-mono text-[10px] font-black text-amber-200 ring-1 ring-white/30">
                        ×{me.ammo}
                      </span>
                    )}
                  </button>
                </div>

                {settings.touchSteerStyle === "buttons" ? (
                  <div className="flex items-center gap-2">
                    <button
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                        setBtnSteer(-1);
                      }}
                      onPointerUp={(e) => { e.stopPropagation(); setBtnSteer(0); }}
                      onPointerCancel={(e) => { e.stopPropagation(); setBtnSteer(0); }}
                      className={cn(
                        "pointer-events-auto flex h-[68px] w-[58px] touch-none items-center justify-center rounded-2xl text-2xl font-black ring-2",
                        steerBtn === -1 ? "bg-cyan-400 text-slate-950 ring-cyan-200" : "bg-slate-950/70 text-white ring-white/20",
                      )}
                    >
                      ◀
                    </button>
                    <button
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                        setBtnSteer(1);
                      }}
                      onPointerUp={(e) => { e.stopPropagation(); setBtnSteer(0); }}
                      onPointerCancel={(e) => { e.stopPropagation(); setBtnSteer(0); }}
                      className={cn(
                        "pointer-events-auto flex h-[68px] w-[58px] touch-none items-center justify-center rounded-2xl text-2xl font-black ring-2",
                        steerBtn === 1 ? "bg-cyan-400 text-slate-950 ring-cyan-200" : "bg-slate-950/70 text-white ring-white/20",
                      )}
                    >
                      ▶
                    </button>
                  </div>
                ) : (
                  <BattleJoystick
                    axis="x"
                    hintA="◀"
                    hintB="▶"
                    accentClass="bg-cyan-400/85"
                    onChange={(w) => engineRef.current?.setTouchSteer(-w)}
                  />
                )}
              </div>
            </>
          )}

          {/* Scoreboard Overlay */}
          {st?.scoreboardOpen && (
            <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-slate-950/65 p-3">
              <Panel noBlur className="max-h-[90dvh] w-full max-w-md space-y-3 overflow-y-auto">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <Label>Live Scoreboard</Label>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: swatchHex(activeMap.accent) }} />
                      {activeMap.name}
                    </div>
                  </div>
                  <Btn className="px-2 py-1 text-xs" onClick={() => engineRef.current?.setScoreboard(false)}>
                    Close
                  </Btn>
                </div>
                <StandingsTable rows={standings} myId={st.myId} />
              </Panel>
            </div>
          )}
        </div>
      )}

      {/* End-of-Match Podium */}
      {ended && (
        <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-slate-950/78 p-3">
          <Panel noBlur className="my-auto max-h-[92dvh] w-full max-w-md space-y-3 overflow-y-auto text-center shadow-2xl">
            <div>
              <Label>Match Finished · {activeMap.name}</Label>
              <h2 className="mt-0.5 text-2xl font-black sm:text-3xl">
                {standings[0]?.id === st?.myId ? "🏆 Victory!" : `${standings[0]?.bot ? standings[0]?.name : `@${standings[0]?.name ?? ""}`} Wins!`}
              </h2>
            </div>
            <StandingsTable rows={standings} myId={st?.myId ?? ""} />
            <div className="flex flex-wrap gap-2 pt-1">
              <Btn tone="primary" className="flex-1" onClick={() => engineRef.current?.playAgain()}>
                Play Again
              </Btn>
              <Btn onClick={() => engineRef.current?.leaveRoom()}>Lobby</Btn>
              <Btn onClick={onExit}>Exit to City</Btn>
            </div>
          </Panel>
        </div>
      )}
    </main>
  );
}
