import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { ArenaEngine, type BattleUIState } from "../arena/arenaEngine";
import {
  DEFAULT_ROOM_CONFIG,
  MAP_IDS,
  MAP_LIST,
  getMap,
  type BattleStanding,
  type GameMode,
  type ItemKind,
  type KartState,
  type MapId,
  type MatchModifier,
  type RoomConfig,
  type RoundFormat,
  type WeaponFilter,
} from "../arena/shared";
import { storeSettings } from "../engine/settings";
import { useUI } from "../engine/store";
import { cn } from "../utils/cn";
import { fmtTime } from "./common";

const ITEM_META: Record<ItemKind, { icon: string; name: string; bg: string; auto?: boolean; hint: string }> = {
  machinegun: { icon: "🔫", name: "Machine Gun", bg: "from-[#ffe14d] to-[#e09b00]", auto: true, hint: "1 tap · auto-fires all 165" },
  bullets: { icon: "⚡", name: "Bullets", bg: "from-[#52e3ff] to-[#0094d4]", auto: true, hint: "1 tap · auto-fires all 27" },
  rockets: { icon: "🚀", name: "Rockets", bg: "from-[#ff9640] to-[#dc4405]", hint: "Hold or tap · 50 direct" },
  cannonballs: { icon: "⚫", name: "Cannonballs", bg: "from-[#7a89a8] to-[#36415c]", hint: "Hold or tap · 4× lob" },
  nuke: { icon: "☢️", name: "Nuke", bg: "from-[#c6ff3d] to-[#57a600]", hint: "100 direct · 11m blast" },
  grenuke: { icon: "💣", name: "Grenuke", bg: "from-[#67f27d] to-[#1a9c36]", hint: "Bouncing lob · 1.4s fuse" },
  snowball: { icon: "❄️", name: "Snowball", bg: "from-[#b8ecff] to-[#36a8e8]", auto: true, hint: "1 tap · 3× freeze burst" },
  mines: { icon: "💥", name: "Mines", bg: "from-[#ff6b8b] to-[#d41e49]", auto: true, hint: "1 tap · drops all 3 mines" },
  spikes: { icon: "⚔️", name: "Spikes", bg: "from-[#e2e8f0] to-[#9b2c4e]", hint: "6s +25% · contact KO" },
  invincible: { icon: "👑", name: "Invincible", bg: "from-[#fff06b] via-[#ffaa19] to-[#ff4d94]", hint: "5s immune · contact KO" },
  fakeloot: { icon: "🎁", name: "Fake Loot", bg: "from-[#ff6ec7] to-[#b8175d]", hint: "Hold or tap · 100 direct" },
};

const WEAPON_LABELS: Record<string, string> = {
  machinegun: "Machine Gun",
  mg: "Machine Gun",
  bullets: "Bullets",
  bullet: "Bullets",
  rockets: "Rocket",
  rocket: "Rocket",
  cannonballs: "Cannonball",
  cannonball: "Cannonball",
  nuke: "Nuke",
  grenuke: "Lob Grenuke",
  lobgrenuke: "Lob Grenuke",
  snowball: "Snowball",
  mines: "Mine",
  mine: "Mine",
  spikes: "Spikes",
  invincible: "Invincibility",
  fakeloot: "Fake Loot Box",
};

const OUTLINE: CSSProperties = {
  textShadow:
    "0 2px 0 rgba(8,22,58,0.92), -1px -1px 0 rgba(8,22,58,0.75), 1px -1px 0 rgba(8,22,58,0.75), -1px 1px 0 rgba(8,22,58,0.75), 1px 1px 0 rgba(8,22,58,0.75)",
};

const LOGO_SHADOW: CSSProperties = {
  textShadow:
    "0 5px 0 #0a2154, 0 10px 22px rgba(0,0,0,0.42), -2.5px -2.5px 0 #0a2154, 2.5px -2.5px 0 #0a2154, -2.5px 2.5px 0 #0a2154, 2.5px 2.5px 0 #0a2154",
};

const BLUE_PILL =
  "select-none rounded-full border-2 border-white/95 bg-gradient-to-b from-[#45adff] to-[#1d6fe0] font-black text-white shadow-[0_4px_0_rgba(10,33,84,0.72),0_6px_14px_rgba(0,0,0,0.28)] transition hover:brightness-110 active:translate-y-[2px] active:shadow-[0_2px_0_rgba(10,33,84,0.72)] disabled:opacity-50";

const PLAY_BTN =
  "select-none rounded-2xl border-[3px] border-white bg-gradient-to-b from-[#ffe94d] via-[#ffa612] to-[#ff6700] font-black uppercase tracking-wider text-white shadow-[0_6px_0_#9e3400,0_14px_30px_rgba(0,0,0,0.45)] transition hover:scale-[1.03] hover:brightness-105 active:translate-y-[3px] active:scale-[0.99] active:shadow-[0_3px_0_#9e3400]";

const CARTOON_MODAL =
  "rounded-3xl border-[3px] border-white/95 bg-gradient-to-b from-[#2586f7]/95 to-[#124aa3]/95 text-white shadow-[0_8px_0_rgba(9,24,62,0.75),0_20px_42px_rgba(0,0,0,0.5)]";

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

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function formatWeapon(raw: string): string {
  const key = raw.toLowerCase().replace(/[^a-z]/g, "");
  return WEAPON_LABELS[key] ?? raw;
}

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

type ExtendedUIState = BattleUIState & {
  mapId?: MapId;
  rttMs?: number;
  smashedBanner?: { killer: string; weapon: string; until: number } | null;
};

type ExtendedEngine = ArenaEngine & {
  setMap?: (id: MapId) => void;
  setRoomConfig?: (cfg: Partial<RoomConfig>) => void;
  drawMinimap?: (canvas: HTMLCanvasElement | null) => void;
  startPrivateRoom?: (config: Partial<RoomConfig>, mapId?: MapId, roomCode?: string) => void;
  startOffline: (botsCount?: number, mapId?: MapId) => void;
  startOnline: (opts: { room: string; quick?: boolean; botsEnabled?: boolean; mapId?: MapId }) => boolean;
};

const MODE_LABELS: Record<GameMode, string> = {
  ffa: "Free For All",
  showdown: "Showdown",
  tdm: "Team Deathmatch",
};
const MODE_LIST: readonly GameMode[] = ["ffa", "showdown", "tdm"];
const FORMAT_LIST: readonly RoundFormat[] = ["timer", "score"];
const TIMER_OPTS: readonly number[] = [60, 120, 180, 300];
const SCORE_OPTS: readonly number[] = [10, 15, 20, 30];
const MAXP_OPTS: readonly number[] = [2, 4, 6];
const WEAPON_OPTS: readonly { id: WeaponFilter; label: string; icon: string }[] = [
  { id: "all", label: "All", icon: "🎁" },
  { id: "machinegun", label: "Minigun", icon: "🔫" },
  { id: "rockets", label: "Rockets", icon: "🚀" },
  { id: "mines", label: "Mines", icon: "💥" },
  { id: "cannonballs", label: "Cannon", icon: "⚫" },
  { id: "nuke", label: "Nuke", icon: "☢️" },
];
const MOD_OPTS: readonly { id: MatchModifier; label: string }[] = [
  { id: "none", label: "None" },
  { id: "fast", label: "Turbo Speed" },
  { id: "one_hit", label: "One-Hit KO" },
];

function cycleVal<T>(list: readonly T[], cur: T, dir: -1 | 1): T {
  const idx = list.indexOf(cur);
  const next = ((idx < 0 ? 0 : idx) + dir + list.length) % list.length;
  return list[next];
}

function SettingRow({
  label,
  info,
  icon,
  value,
  onPrev,
  onNext,
}: {
  label: string;
  info?: boolean;
  icon?: string;
  value: string;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-1.5 text-sm font-black text-white sm:text-base" style={OUTLINE}>
        <span>{label}</span>
        {info && (
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white text-[11px] font-black text-[#1559c2]">
            i
          </span>
        )}
      </div>
      <div className="flex h-10 w-[185px] items-center justify-between rounded-xl border-2 border-white/95 bg-white px-2 text-[#1256b8] shadow-[0_3px_0_rgba(9,32,84,0.45)] sm:w-[220px]">
        <button
          type="button"
          onClick={onPrev}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-lg font-black text-[#1e78e8] transition hover:bg-sky-100 active:scale-90"
          aria-label={`Previous ${label}`}
        >
          ◀
        </button>
        <div className="flex min-w-0 items-center gap-1.5 truncate text-xs font-black sm:text-sm">
          {icon && <span className="text-base leading-none">{icon}</span>}
          <span className="truncate">{value}</span>
        </div>
        <button
          type="button"
          onClick={onNext}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-lg font-black text-[#1e78e8] transition hover:bg-sky-100 active:scale-90"
          aria-label={`Next ${label}`}
        >
          ▶
        </button>
      </div>
    </div>
  );
}

function SmashCheck({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2 text-sm font-black text-white sm:text-base"
      style={OUTLINE}
    >
      <span>{label}</span>
      <span
        className={cn(
          "flex h-8 w-8 items-center justify-center rounded-lg border-2 border-white bg-white text-lg font-black shadow-[0_3px_0_rgba(9,32,84,0.45)] transition",
          checked ? "text-[#1e78e8]" : "text-transparent",
        )}
      >
        ✓
      </span>
    </button>
  );
}

function RadarMinimap({
  engineRef,
  className = "",
}: {
  engineRef: RefObject<ExtendedEngine | null>;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 33) return;
      last = now;
      engineRef.current?.drawMinimap?.(ref.current);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engineRef]);

  return (
    <div
      className={cn(
        "pointer-events-none overflow-hidden rounded-full border-[3px] border-white/95 bg-[#124ea8]/78 shadow-[0_4px_0_rgba(9,24,62,0.65),0_10px_22px_rgba(0,0,0,0.38)]",
        className,
      )}
    >
      <canvas ref={ref} width={152} height={152} className="block h-full w-full" />
    </div>
  );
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
    <div className="grid max-h-[42vh] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-4">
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
              "flex flex-col rounded-2xl border-2 p-2.5 text-left transition",
              active
                ? "border-[#ffe14d] bg-[#0e3f8f]/95 shadow-[0_3px_0_#9e6c00]"
                : "border-white/35 bg-[#0f3f8f]/55 hover:border-white/80 hover:bg-[#1956ba]/75",
              disabled && !active && "opacity-60",
              disabled && "cursor-default",
            )}
          >
            <div className="mb-1.5 h-1.5 w-full rounded-full" style={{ backgroundColor: accent }} />
            <div className="flex items-start gap-1.5">
              <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/70" style={{ backgroundColor: accent }} />
              <span className="text-[11px] font-extrabold leading-tight text-white sm:text-xs" style={OUTLINE}>
                {m.name}
              </span>
            </div>
            <div className="mt-1 line-clamp-2 text-[10px] font-semibold leading-snug text-sky-100/90">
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
      className="pointer-events-auto relative flex h-[106px] w-[106px] touch-none select-none items-center justify-center rounded-full border-[3px] border-white/80 bg-[#1452b5]/55 shadow-[0_4px_0_rgba(9,24,62,0.55)]"
    >
      <div
        className={cn(
          "pointer-events-none absolute rounded-full bg-white/20",
          axis === "y" ? "h-[76%] w-3" : "h-3 w-[76%]",
        )}
      />
      <span
        className={cn(
          "pointer-events-none absolute text-[10px] font-black text-white/90",
          axis === "y" ? "top-1.5" : "left-2",
        )}
        style={OUTLINE}
      >
        {hintA}
      </span>
      <span
        className={cn(
          "pointer-events-none absolute text-[10px] font-black text-white/90",
          axis === "y" ? "bottom-1.5" : "right-2",
        )}
        style={OUTLINE}
      >
        {hintB}
      </span>
      <div
        className={cn(
          "pointer-events-none flex h-11 w-11 items-center justify-center rounded-full border-2 border-white shadow-[0_3px_8px_rgba(0,0,0,0.45)] transition-transform",
          knob === 0 ? "duration-100" : "duration-0",
          accentClass,
        )}
        style={{
          transform: axis === "y" ? `translateY(${knob * 28}px)` : `translateX(${knob * 28}px)`,
        }}
      >
        <span className="h-3 w-3 rounded-full bg-white/90" />
      </div>
    </div>
  );
}

function StandingsTable({ rows, myId }: { rows: BattleStanding[]; myId: string }) {
  return (
    <div className="overflow-x-auto rounded-2xl border-2 border-white/60 bg-[#0d3b8a]/85">
      <table className="w-full min-w-[300px] border-collapse text-xs">
        <thead>
          <tr className="border-b-2 border-white/25 bg-[#0a2b6b]/80 text-[10px] font-black uppercase tracking-wider text-sky-100">
            <th className="py-2 pl-2 text-center">#</th>
            <th className="py-2 pr-2 text-left">Driver</th>
            <th className="py-2 pr-2 text-right">KOs</th>
            <th className="py-2 pr-2 text-right">D</th>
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
                  "border-b border-white/15 font-bold",
                  isMe ? "bg-[#ffe14d] text-[#10234d]" : "text-white",
                )}
              >
                <td className="w-9 py-2 pl-2 text-center">
                  {r.rank === 1 ? "🥇" : r.rank === 2 ? "🥈" : r.rank === 3 ? "🥉" : r.rank}
                </td>
                <td className="max-w-[140px] py-2 pr-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "h-3 w-3 shrink-0 rounded-full ring-2",
                        isMe ? "ring-[#10234d]/60" : "ring-white/80",
                      )}
                      style={{ backgroundColor: swatchHex(r.livery) }}
                    />
                    <span className="truncate">{r.bot ? r.name : `@${r.name}`}</span>
                    {r.bot && (
                      <span
                        className={cn(
                          "rounded px-1 py-px text-[9px] font-black",
                          isMe ? "bg-[#10234d]/20 text-[#10234d]" : "bg-white/20 text-sky-100",
                        )}
                      >
                        BOT
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-2 pr-2 text-right font-mono">{r.kills}</td>
                <td className="py-2 pr-2 text-right font-mono">{r.deaths}</td>
                <td className="py-2 pr-2 text-right font-mono">{Math.round(r.damageDealt)}</td>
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

  if (loading) return <div className="py-6 text-center text-xs font-bold text-sky-100">Loading Battle Toppers…</div>;
  if (err) return <div className="py-6 text-center text-xs font-bold text-sky-100">{err}</div>;
  if (!rows.length) return <div className="py-6 text-center text-xs font-bold text-sky-100">No online arena matches yet.</div>;

  return (
    <div className="max-h-72 overflow-auto rounded-2xl border-2 border-white/60 bg-[#0d3b8a]/85">
      <table className="w-full min-w-[300px] border-collapse text-xs">
        <thead>
          <tr className="border-b-2 border-white/25 bg-[#0a2b6b]/80 text-[10px] font-black uppercase tracking-wider text-sky-100">
            <th className="py-2 pl-2 text-center">#</th>
            <th className="py-2 pr-2 text-left">Driver</th>
            <th className="py-2 pr-2 text-right">Wins</th>
            <th className="py-2 pr-2 text-right">KOs</th>
            <th className="py-2 pr-2 text-right">D</th>
            <th className="py-2 pr-2 text-right">Matches</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.playerId} className="border-b border-white/15 font-bold text-white">
              <td className="w-9 py-2 pl-2 text-center">
                {i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : i + 1}
              </td>
              <td className="max-w-[130px] py-2 pr-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white/80"
                    style={{ backgroundColor: swatchHex(r.livery) }}
                  />
                  <span className="truncate">@{r.name}</span>
                </div>
              </td>
              <td className="py-2 pr-2 text-right font-mono text-[#ffe14d]">{r.wins}</td>
              <td className="py-2 pr-2 text-right font-mono text-emerald-200">{r.kills}</td>
              <td className="py-2 pr-2 text-right font-mono text-rose-200">{r.deaths}</td>
              <td className="py-2 pr-2 text-right font-mono text-sky-100">{r.matches}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BattleView({ onExit }: { onExit: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ExtendedEngine | null>(null);
  const lastVolRef = useRef(0.6);

  const [st, setSt] = useState<ExtendedUIState | null>(null);
  const [modal, setModal] = useState<"none" | "maps" | "toppers" | "create" | "join">("none");
  const [selectedMap, setSelectedMap] = useState<MapId>("standard");
  const [joinCode, setJoinCode] = useState("");
  const [privateBots, setPrivateBots] = useState(true);
  const [privateCfg, setPrivateCfg] = useState<RoomConfig>({ ...DEFAULT_ROOM_CONFIG, mode: "showdown", roundFormat: "score", scoreTarget: 20 });
  const [arenaChoice, setArenaChoice] = useState<MapId | "random">("random");
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [steerBtn, setSteerBtn] = useState<-1 | 0 | 1>(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const settings = useUI((s) => s.settings);
  const controls = useUI((s) => s.controls);
  const lb = useUI((s) => s.leaderboard);

  const onlineReady = !!apiBase() && lb.authenticated && !lb.offlineGuest;
  const touchMode =
    settings.controlMode === "touch" ||
    (settings.controlMode === "auto" && controls.isTouchDevice);

  useEffect(() => {
    if (settings.volume > 0) lastVolRef.current = settings.volume;
  }, [settings.volume]);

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
        if (!cancelled) {
          setSt(next as ExtendedUIState);
          setNowMs(Date.now());
        }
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

  // Expire smashed banner automatically without polling when none is active.
  useEffect(() => {
    const until = st?.smashedBanner?.until ?? 0;
    if (!until) return;
    const rem = until - Date.now();
    if (rem <= 0) return;
    const t = setTimeout(() => setNowMs(Date.now()), rem + 40);
    return () => clearTimeout(t);
  }, [st?.smashedBanner?.until]);

  const snap = st?.snapshot ?? null;
  const phase = snap?.phase ?? "lobby";
  const isIdle = !st || st.mode === "idle";
  const inRoomLobby = !!st && st.mode !== "idle" && phase === "lobby";
  const inMatch = !!st && st.mode !== "idle" && (phase === "countdown" || phase === "playing");
  const ended = !!st && st.mode !== "idle" && phase === "ended";
  const players = snap?.players ?? [];
  const me: KartState | undefined = players.find((p) => p.id === st?.myId);
  const isHost = !!snap && snap.hostId === st?.myId;
  const activeMapId: MapId = st?.mapId ?? snap?.mapId ?? selectedMap;
  const activeMap = getMap(activeMapId);
  const rttMs = Math.round(st?.rttMs ?? 0);
  const fps = Math.round(st?.fps ?? 0);
  const muted = settings.volume <= 0.001;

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

  const myStandingRank = standings.find((r) => r.id === st?.myId)?.rank ?? 1;
  const smashed =
    st?.smashedBanner && nowMs < st.smashedBanner.until ? st.smashedBanner : null;

  const toggleMute = () => {
    const nextVol = muted ? Math.max(0.2, lastVolRef.current || 0.6) : 0;
    const next = { ...useUI.getState().settings, volume: nextVol };
    useUI.setState({ settings: next });
    storeSettings(next);
  };

  const startQuick = () => {
    const e = engineRef.current;
    if (!e) return;
    setModal("none");
    if (onlineReady) e.startOnline({ room: "QUICK1", quick: true, botsEnabled: true });
    else e.startOffline(5, selectedMap);
  };

  const createPrivate = () => {
    const e = engineRef.current;
    if (!e) return;
    setModal("none");
    setShareOpen(false);
    const chosenMap: MapId = arenaChoice === "random" ? MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)] : arenaChoice;
    setSelectedMap(chosenMap);
    const code = makeRoomCode().toLowerCase() + Math.floor(10 + Math.random() * 89);
    if (onlineReady) e.startOnline({ room: code.toUpperCase(), quick: false, botsEnabled: privateCfg.bots, mapId: chosenMap });
    else if (e.startPrivateRoom) e.startPrivateRoom(privateCfg, chosenMap, code);
    else e.startOffline(privateCfg.bots ? Math.max(1, privateCfg.maxPlayers - 1) : 1, chosenMap);
  };

  const joinPrivate = () => {
    const e = engineRef.current;
    const code = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    if (!e || code.length < 4) return;
    setModal("none");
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
    const shareText = `${window.location.origin}${window.location.pathname}?room=${st.roomCode}`;
    void navigator.clipboard?.writeText(shareText).catch(() => {
      void navigator.clipboard?.writeText(st.roomCode).catch(() => {});
    });
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const hpPct = me ? Math.max(0, Math.min(100, (me.hp / Math.max(1, me.maxHp)) * 100)) : 100;
  const hpFillClass =
    hpPct <= 25
      ? "from-[#ff6b6b] to-[#dc2626]"
      : hpPct <= 55
        ? "from-[#ffe14d] to-[#f59e0b]"
        : "from-[#7de2ff] to-[#1ea7ff]";
  const itemMeta = me?.item ? ITEM_META[me.item] : null;
  const isAutoFiring = !!(me && me.item && me.autoFireItem === me.item && me.ammo > 0);
  const scale = Math.max(0.8, Math.min(1.3, settings.touchScale ?? 1));
  const opacity = Math.max(0.3, Math.min(1, settings.touchOpacity ?? 0.85));

  const setBtnSteer = (dir: -1 | 0 | 1) => {
    setSteerBtn(dir);
    // Engine yaw convention: +1 = turn left, -1 = turn right.
    engineRef.current?.setTouchSteer(-dir);
  };

  return (
    <main className="fixed inset-0 select-none overflow-hidden bg-[#2b6be0] text-white">
      <div ref={hostRef} className="absolute inset-0 touch-none" />

      {/* ================================================================ */}
      {/* 1. TRANSPARENT LOBBY OVERLAY (shows live rotating 3D Coco!)      */}
      {/* ================================================================ */}
      {isIdle && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-3 safe-top safe-bottom safe-x sm:p-5">
          {/* Top Row: Left utility pills | Center Logo | Right Exit + Sound */}
          <div className="flex items-start justify-between gap-2">
            <div className="pointer-events-auto flex flex-col gap-2 sm:flex-row">
              <button
                onClick={() => setModal("maps")}
                className={cn(BLUE_PILL, "flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm")}
              >
                <span>🗺️</span>
                <span style={OUTLINE}>Maps</span>
                <span
                  className="h-2.5 w-2.5 rounded-full ring-1 ring-white/80"
                  style={{ backgroundColor: swatchHex(getMap(selectedMap).accent) }}
                />
              </button>
              <button
                onClick={() => setModal("toppers")}
                className={cn(BLUE_PILL, "flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm")}
              >
                <span>🏆</span>
                <span style={OUTLINE}>Toppers</span>
              </button>
            </div>

            {/* Chunky Glossy Logo */}
            <div className="pointer-events-none flex flex-col items-center text-center">
              <div className="flex items-baseline gap-1.5 text-3xl font-black italic tracking-tight sm:text-5xl md:text-6xl">
                <span className="text-[#45beff]" style={LOGO_SHADOW}>COCO</span>
                <span className="text-[#ff6a1a]" style={LOGO_SHADOW}>SMASH</span>
              </div>
              <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-white/75 bg-[#124ca6]/75 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#ffe14d] shadow-md sm:text-[11px]">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: swatchHex(getMap(selectedMap).accent) }} />
                {onlineReady ? "Online · Auto-Rotate 8 Maps" : `Local · ${getMap(selectedMap).name}`}
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                onClick={toggleMute}
                aria-label={muted ? "Unmute sound" : "Mute sound"}
                className={cn(BLUE_PILL, "flex h-9 w-9 items-center justify-center text-sm sm:h-10 sm:w-10")}
              >
                {muted ? "🔇" : "🔊"}
              </button>
              <button
                onClick={onExit}
                className={cn(BLUE_PILL, "whitespace-nowrap px-3 py-2 text-xs sm:px-3.5 sm:text-sm")}
              >
                <span style={OUTLINE}>
                  <span className="sm:hidden">Exit</span>
                  <span className="hidden sm:inline">Exit to City</span>
                </span>
              </button>
            </div>
          </div>

          {/* Bottom-Center: Huge Yellow-Orange PLAY + Twin Blue Create / Join */}
          <div className="pointer-events-auto mx-auto flex w-full max-w-xs flex-col items-center gap-2.5 pb-1 sm:max-w-sm sm:gap-3 sm:pb-3">
            <button
              onClick={startQuick}
              className={cn(PLAY_BTN, "w-full py-3.5 text-2xl sm:py-4 sm:text-3xl")}
              style={LOGO_SHADOW}
            >
              PLAY
            </button>

            <div className="grid w-full grid-cols-2 gap-2.5">
              <button
                onClick={() => setModal("create")}
                className={cn(BLUE_PILL, "px-4 py-2 text-sm sm:py-2.5 sm:text-base")}
              >
                <span style={OUTLINE}>Create</span>
              </button>
              <button
                onClick={() => setModal("join")}
                className={cn(BLUE_PILL, "px-4 py-2 text-sm sm:py-2.5 sm:text-base")}
              >
                <span style={OUTLINE}>Join</span>
              </button>
            </div>

            <button
              onClick={() => engineRef.current?.startOffline(5, selectedMap)}
              className="rounded-full border border-white/60 bg-[#0d3b8a]/70 px-3.5 py-1 text-[11px] font-bold text-sky-100 shadow hover:bg-[#1750b3]/85"
            >
              Practice vs Bots ({getMap(selectedMap).name})
            </button>
          </div>
        </div>
      )}

      {/* Lobby Popover Modals: Maps / Toppers / Create / Join (noBlur safe!) */}
      {isIdle && modal !== "none" && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#071c4a]/65 p-3 safe-top safe-bottom safe-x"
          onClick={() => setModal("none")}
        >
          <div
            className={cn(
              CARTOON_MODAL,
              "relative my-auto max-h-[94dvh] w-full space-y-3 overflow-y-auto p-4 sm:p-5",
              modal === "maps" ? "max-w-[700px]" : modal === "create" ? "max-w-[500px] border-[4px] bg-gradient-to-b from-[#0b6fe0] to-[#0854bd]" : "max-w-xl",
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={cn("flex items-center gap-2", modal === "create" ? "justify-center" : "justify-between")}>
              <h2 className="text-xl font-black tracking-wide text-white sm:text-2xl" style={OUTLINE}>
                {modal === "maps"
                  ? "Select Arena Map"
                  : modal === "toppers"
                    ? "Battle Toppers"
                    : modal === "create"
                      ? "Create Private Game"
                      : "Join Room"}
              </h2>
              <button
                onClick={() => setModal("none")}
                className={cn(BLUE_PILL, modal === "create" && "absolute right-3 top-3", "flex h-9 w-9 items-center justify-center text-sm")}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {modal === "maps" && (
              <>
                <div className="flex items-center justify-between rounded-2xl border border-white/30 bg-[#0d3b8a]/65 px-3 py-1.5 text-xs font-bold">
                  <span className="text-sky-100">Quick Match: Auto-Rotate 8 Maps</span>
                  <span className="text-[#ffe14d]">Pick: {getMap(selectedMap).name}</span>
                </div>
                <MapPickerGrid selected={selectedMap} onSelect={setSelectedMap} />
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setModal("none");
                      engineRef.current?.startOffline(5, selectedMap);
                    }}
                    className={cn(PLAY_BTN, "flex-1 py-2.5 text-base")}
                    style={OUTLINE}
                  >
                    Play {getMap(selectedMap).name}
                  </button>
                  <button onClick={() => setModal("none")} className={cn(BLUE_PILL, "px-4 py-2 text-xs")}>
                    Done
                  </button>
                </div>
              </>
            )}

            {modal === "toppers" && <BattleToppersTab />}

            {modal === "create" && (
              <div className="space-y-3">
                <div className="-mt-2 text-center text-xs font-bold text-white/95" style={OUTLINE}>
                  Private games do <span className="underline">NOT</span> award XP
                </div>

                <div className="space-y-2.5">
                  <SettingRow
                    label="Mode"
                    info
                    value={MODE_LABELS[privateCfg.mode]}
                    onPrev={() => setPrivateCfg((c) => ({ ...c, mode: cycleVal(MODE_LIST, c.mode, -1) }))}
                    onNext={() => setPrivateCfg((c) => ({ ...c, mode: cycleVal(MODE_LIST, c.mode, 1) }))}
                  />
                  <SettingRow
                    label="Round Format"
                    value={privateCfg.roundFormat === "score" ? "Score Target" : "Timer"}
                    onPrev={() => setPrivateCfg((c) => ({ ...c, roundFormat: cycleVal(FORMAT_LIST, c.roundFormat, -1) }))}
                    onNext={() => setPrivateCfg((c) => ({ ...c, roundFormat: cycleVal(FORMAT_LIST, c.roundFormat, 1) }))}
                  />
                  {privateCfg.roundFormat === "timer" ? (
                    <SettingRow
                      label="Round Timer"
                      value={`${Math.round(privateCfg.roundTimerSec / 60)} Min`}
                      onPrev={() => setPrivateCfg((c) => ({ ...c, roundTimerSec: cycleVal(TIMER_OPTS, c.roundTimerSec, -1) }))}
                      onNext={() => setPrivateCfg((c) => ({ ...c, roundTimerSec: cycleVal(TIMER_OPTS, c.roundTimerSec, 1) }))}
                    />
                  ) : (
                    <SettingRow
                      label="Score Target"
                      value={`${privateCfg.scoreTarget} KOs`}
                      onPrev={() => setPrivateCfg((c) => ({ ...c, scoreTarget: cycleVal(SCORE_OPTS, c.scoreTarget, -1) }))}
                      onNext={() => setPrivateCfg((c) => ({ ...c, scoreTarget: cycleVal(SCORE_OPTS, c.scoreTarget, 1) }))}
                    />
                  )}
                  <SettingRow
                    label="Max Players"
                    value={String(privateCfg.maxPlayers)}
                    onPrev={() => setPrivateCfg((c) => ({ ...c, maxPlayers: cycleVal(MAXP_OPTS, c.maxPlayers, -1) }))}
                    onNext={() => setPrivateCfg((c) => ({ ...c, maxPlayers: cycleVal(MAXP_OPTS, c.maxPlayers, 1) }))}
                  />
                  <SettingRow
                    label="Weapons"
                    icon={WEAPON_OPTS.find((w) => w.id === privateCfg.weapons)?.icon}
                    value={WEAPON_OPTS.find((w) => w.id === privateCfg.weapons)?.label ?? "All"}
                    onPrev={() => {
                      const ids = WEAPON_OPTS.map((w) => w.id);
                      setPrivateCfg((c) => ({ ...c, weapons: cycleVal(ids, c.weapons, -1) }));
                    }}
                    onNext={() => {
                      const ids = WEAPON_OPTS.map((w) => w.id);
                      setPrivateCfg((c) => ({ ...c, weapons: cycleVal(ids, c.weapons, 1) }));
                    }}
                  />
                  <SettingRow
                    label="Arena"
                    icon={arenaChoice === "random" ? "❓" : "🏁"}
                    value={arenaChoice === "random" ? "Random" : getMap(arenaChoice).name}
                    onPrev={() => {
                      const opts: (MapId | "random")[] = ["random", ...MAP_IDS];
                      setArenaChoice((cur) => cycleVal(opts, cur, -1));
                    }}
                    onNext={() => {
                      const opts: (MapId | "random")[] = ["random", ...MAP_IDS];
                      setArenaChoice((cur) => cycleVal(opts, cur, 1));
                    }}
                  />
                  <SettingRow
                    label="Modifiers"
                    icon="⚙️"
                    value={MOD_OPTS.find((m) => m.id === privateCfg.modifiers)?.label ?? "None"}
                    onPrev={() => {
                      const ids = MOD_OPTS.map((m) => m.id);
                      setPrivateCfg((c) => ({ ...c, modifiers: cycleVal(ids, c.modifiers, -1) }));
                    }}
                    onNext={() => {
                      const ids = MOD_OPTS.map((m) => m.id);
                      setPrivateCfg((c) => ({ ...c, modifiers: cycleVal(ids, c.modifiers, 1) }));
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-center gap-4 pt-1 sm:gap-6">
                  <SmashCheck
                    label="Teams"
                    checked={privateCfg.teams}
                    onChange={(v) => setPrivateCfg((c) => ({ ...c, teams: v }))}
                  />
                  <SmashCheck
                    label="Bots"
                    checked={privateCfg.bots}
                    onChange={(v) => {
                      setPrivateCfg((c) => ({ ...c, bots: v }));
                      setPrivateBots(v);
                    }}
                  />
                  <SmashCheck
                    label="Spectate"
                    checked={privateCfg.spectate}
                    onChange={(v) => setPrivateCfg((c) => ({ ...c, spectate: v }))}
                  />
                </div>

                <div className="flex justify-center pt-1">
                  <button
                    onClick={createPrivate}
                    className={cn(PLAY_BTN, "min-w-[170px] rounded-full px-8 py-2.5 text-xl")}
                    style={OUTLINE}
                  >
                    Play
                  </button>
                </div>
              </div>
            )}

            {modal === "join" && (
              <div className="space-y-3">
                {onlineReady ? (
                  <>
                    <input
                      type="text"
                      maxLength={8}
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      onKeyDown={(e) => e.stopPropagation()}
                      placeholder="Enter room code (e.g. K7M2)"
                      autoComplete="off"
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      data-lpignore="true"
                      data-1p-ignore="true"
                      data-form-type="other"
                      className="w-full rounded-2xl border-2 border-white/80 bg-[#0b2f70] px-4 py-3 text-center font-mono text-lg font-black uppercase tracking-widest text-white placeholder-sky-200/60 focus:border-[#ffe14d] focus:outline-none"
                    />
                    <button
                      disabled={joinCode.trim().length < 4}
                      onClick={joinPrivate}
                      className={cn(PLAY_BTN, "w-full py-3 text-lg disabled:opacity-50")}
                      style={OUTLINE}
                    >
                      Join Room
                    </button>
                  </>
                ) : (
                  <div className="space-y-2.5 text-center">
                    <div className="rounded-2xl border border-white/30 bg-[#0d3b8a]/70 p-3 text-xs font-semibold text-sky-100">
                      Sign in with an online account to join friends&apos; private rooms.
                    </div>
                    <button
                      onClick={() => {
                        setModal("none");
                        engineRef.current?.startOffline(5, selectedMap);
                      }}
                      className={cn(PLAY_BTN, "w-full py-3 text-base")}
                      style={OUTLINE}
                    >
                      Play Local Practice Instead
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* 2. LIVE ARENA WAITING ROOM OVERLAY (Screenshots #9 & #10!)       */}
      {/* ================================================================ */}
      {inRoomLobby && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-3 safe-top safe-bottom safe-x sm:p-4">
          {/* Top-Center Room Summary Pill + Top-Right Share/Leave Buttons */}
          <div className="relative flex w-full items-start justify-center">
            <div className="flex items-center gap-4 rounded-2xl border-2 border-white/80 bg-[#0c3f7a]/88 px-5 py-2.5 shadow-[0_6px_18px_rgba(0,0,0,0.35)]">
              <div className="text-base font-black text-white sm:text-xl" style={OUTLINE}>
                {activeMap.name} - {MODE_LABELS[snap?.roomConfig?.mode ?? privateCfg.mode]}
              </div>
              <div className="text-right text-[11px] font-black leading-tight text-[#ffe14d] sm:text-xs" style={OUTLINE}>
                <div>{(snap?.roomConfig?.roundFormat ?? privateCfg.roundFormat) === "score" ? "Score Target" : "Round Timer"}</div>
                <div>
                  {(snap?.roomConfig?.roundFormat ?? privateCfg.roundFormat) === "score"
                    ? `Target ${snap?.roomConfig?.scoreTarget ?? privateCfg.scoreTarget}`
                    : `${Math.round((snap?.roomConfig?.roundTimerSec ?? privateCfg.roundTimerSec) / 60)} Min`}
                </div>
              </div>
            </div>

            <div className="pointer-events-auto absolute right-0 top-0 flex items-center gap-1.5">
              <button
                onClick={() => setShareOpen(true)}
                className={cn(BLUE_PILL, "flex h-10 w-10 items-center justify-center text-base")}
                title="Share Room Name"
                aria-label="Share Room Name"
              >
                👤+
              </button>
              <button
                onClick={() => {
                  setShareOpen(false);
                  engineRef.current?.leaveRoom();
                }}
                className={cn(BLUE_PILL, "flex h-10 w-10 items-center justify-center text-base")}
                title="Leave Room"
                aria-label="Leave Room"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Center Translucent Tabbed Players Panel (Screenshot #9!) */}
          <div className="pointer-events-auto mx-auto my-auto w-full max-w-2xl">
            <div className="flex items-end gap-1 pl-2">
              <div className="relative rounded-t-xl border-2 border-b-0 border-white/85 bg-[#0e5eb5]/92 px-6 py-1.5 text-sm font-black text-white" style={OUTLINE}>
                Players
                <span className="absolute -right-2 -top-2 flex h-5 min-w-[20px] items-center justify-center rounded-full border border-white bg-[#1d78e8] px-1 text-[10px] font-black text-white">
                  {players.length}
                </span>
              </div>
              {isHost && (
                <button
                  onClick={() => {
                    const nextIdx = (MAP_IDS.indexOf(activeMapId) + 1) % MAP_IDS.length;
                    handleLobbyMapPick(MAP_IDS[nextIdx]);
                  }}
                  className="mb-1 ml-2 rounded-full border border-white/75 bg-[#0c3f7a]/85 px-3 py-0.5 text-[11px] font-bold text-sky-100 hover:bg-[#1758a3]"
                >
                  Change Map ↻
                </button>
              )}
            </div>

            {/* Room Config Sync Bar (host edits call setRoomConfig; non-hosts see synced values) */}
            {(() => {
              const rc = snap?.roomConfig ?? privateCfg;
              const patchCfg = (patch: Partial<RoomConfig>) => {
                setPrivateCfg((prev) => ({ ...prev, ...patch }));
                engineRef.current?.setRoomConfig?.(patch);
              };
              return (
                <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-white/35 bg-[#0c3f7a]/78 px-2.5 py-1.5 text-[11px] font-bold text-white">
                  {isHost ? (
                    <>
                      <button
                        onClick={() => {
                          const next = MODE_LIST[(MODE_LIST.indexOf(rc.mode) + 1) % MODE_LIST.length];
                          patchCfg({ mode: next });
                        }}
                        className="rounded-full border border-white/60 bg-[#1868cc] px-2.5 py-0.5 hover:bg-[#227ae8]"
                      >
                        Mode: {MODE_LABELS[rc.mode]}
                      </button>
                      <button
                        onClick={() =>
                          patchCfg({ roundFormat: rc.roundFormat === "score" ? "timer" : "score" })
                        }
                        className="rounded-full border border-white/60 bg-[#1868cc] px-2.5 py-0.5 hover:bg-[#227ae8]"
                      >
                        {rc.roundFormat === "score" ? `Target: ${rc.scoreTarget}` : `Timer: ${Math.round(rc.roundTimerSec / 60)}m`}
                      </button>
                      <button
                        onClick={() =>
                          patchCfg(
                            rc.roundFormat === "score"
                              ? { scoreTarget: rc.scoreTarget >= 40 ? 10 : rc.scoreTarget + 5 }
                              : { roundTimerSec: rc.roundTimerSec >= 300 ? 120 : rc.roundTimerSec + 60 },
                          )
                        }
                        className="rounded-full border border-white/60 bg-[#0e51a6] px-2.5 py-0.5 hover:bg-[#1965c4]"
                      >
                        +
                      </button>
                      <button
                        onClick={() => {
                          const nextBots = !(snap?.botsEnabled ?? privateBots);
                          setPrivateBots(nextBots);
                          engineRef.current?.setBotsEnabled(nextBots);
                        }}
                        className={cn(
                          "rounded-full border px-2.5 py-0.5",
                          (snap?.botsEnabled ?? privateBots)
                            ? "border-emerald-200 bg-emerald-600/85"
                            : "border-white/40 bg-slate-700/70",
                        )}
                      >
                        Bots {(snap?.botsEnabled ?? privateBots) ? "ON" : "OFF"}
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="rounded-full border border-white/35 bg-[#0a2f66] px-2.5 py-0.5">
                        {MODE_LABELS[rc.mode]}
                      </span>
                      <span className="rounded-full border border-white/35 bg-[#0a2f66] px-2.5 py-0.5">
                        {rc.roundFormat === "score" ? `Target ${rc.scoreTarget}` : `${Math.round(rc.roundTimerSec / 60)} Min`}
                      </span>
                      <span className="rounded-full border border-white/35 bg-[#0a2f66] px-2.5 py-0.5">
                        Bots {(snap?.botsEnabled ?? privateBots) ? "ON" : "OFF"}
                      </span>
                      {rc.modifiers !== "none" && (
                        <span className="rounded-full border border-amber-200/70 bg-amber-500/80 px-2.5 py-0.5 text-[#10234d]">
                          {rc.modifiers.replace("_", " ")}
                        </span>
                      )}
                    </>
                  )}
                </div>
              );
            })()}

            <div className="rounded-2xl border-2 border-white/85 bg-[#0c4a94]/72 p-3 shadow-[0_12px_32px_rgba(0,0,0,0.42)]">
              <div className="space-y-1.5">
                {Array.from({ length: Math.max(players.length, snap?.roomConfig?.maxPlayers ?? 6) }).map((_, idx) => {
                  const p = players[idx];
                  if (!p) {
                    return (
                      <div key={`empty-${idx}`} className="h-8 rounded-lg border border-white/10 bg-[#072a5c]/45" />
                    );
                  }
                  const isMe = p.id === st?.myId;
                  return (
                    <div
                      key={p.id}
                      className={cn(
                        "flex h-9 items-center justify-between rounded-lg border px-3 text-sm font-black",
                        isMe
                          ? "border-[#fff2b2] bg-gradient-to-b from-[#ffab2e] to-[#f08300] text-white shadow"
                          : "border-white/25 bg-[#0d3b7d]/80 text-white",
                      )}
                      style={OUTLINE}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white bg-[#2388ff] text-[10px] font-black">
                          {idx + 1}
                        </span>
                        <span className="truncate">{p.bot ? p.name : p.name}</span>
                        {p.bot && <span className="rounded bg-black/30 px-1.5 text-[9px] font-black">BOT</span>}
                      </div>
                      <span className="text-xs font-extrabold opacity-90">
                        {p.ready || p.bot ? "Ready" : "Waiting"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bottom Centered "Press Space to start round" Prompt (clickable for touch!) */}
          <div className="pointer-events-auto flex justify-center pb-1">
            {isHost ? (
              <button
                onClick={() => engineRef.current?.startMatch()}
                className="text-2xl font-black tracking-wide text-white transition hover:scale-105 sm:text-3xl"
                style={LOGO_SHADOW}
              >
                Press Space to start round
              </button>
            ) : (
              <button
                onClick={() => engineRef.current?.setReady(!me?.ready)}
                className={cn(me?.ready ? BLUE_PILL : PLAY_BTN, "px-8 py-2.5 text-lg")}
                style={OUTLINE}
              >
                {me?.ready ? "✓ Ready — Waiting for Host" : "Ready Up"}
              </button>
            )}
          </div>

          {/* Share Room Name Popup (Screenshot #10!) */}
          {shareOpen && (
            <div
              className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#06183a]/45 p-3"
              onClick={() => setShareOpen(false)}
            >
              <div
                className="relative flex w-full max-w-md flex-col items-center gap-4 rounded-3xl border-[3px] border-white bg-[#0a63d6] px-6 py-7 text-center shadow-[0_14px_40px_rgba(0,0,0,0.5)]"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={() => setShareOpen(false)}
                  className={cn(BLUE_PILL, "absolute right-3 top-3 flex h-9 w-9 items-center justify-center text-sm")}
                  aria-label="Close"
                >
                  ✕
                </button>
                <div className="text-2xl font-black text-white sm:text-3xl" style={OUTLINE}>
                  Share Room Name
                </div>
                <div className="font-mono text-xl font-black tracking-wide text-white sm:text-2xl" style={OUTLINE}>
                  Name: {st?.roomCode || "LOCAL"}
                </div>
                <button
                  onClick={copyCode}
                  className={cn(BLUE_PILL, "rounded-2xl border-2 px-7 py-2.5 text-base")}
                  style={OUTLINE}
                >
                  {copied ? "Copied!" : "Copy Link"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* 3. IN-MATCH GLOSSY CARTOON BLUE HUD                              */}
      {/* ================================================================ */}
      {inMatch && snap && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden safe-top safe-bottom safe-x">
          {/* Top-Left: Rank Pill (1st / 6) + Compact Live Scoreboard */}
          <div className="absolute left-2 top-2 flex flex-col items-start gap-1.5 sm:left-3.5 sm:top-3">
            <div className="flex items-center gap-1.5">
              <div className="rounded-full border-2 border-white/95 bg-gradient-to-b from-[#45adff] to-[#1d6fe0] px-3 py-1 text-xs font-black shadow-[0_3px_0_rgba(10,33,84,0.7)] sm:px-3.5 sm:text-sm" style={OUTLINE}>
                {ordinal(myStandingRank)} / {players.length}
              </div>
              <span className="hidden items-center gap-1 rounded-full border border-white/70 bg-[#124ea8]/78 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white sm:inline-flex" style={OUTLINE}>
                <span className="h-2 w-2 rounded-full ring-1 ring-white/70" style={{ backgroundColor: swatchHex(activeMap.accent) }} />
                {activeMap.name}
              </span>
            </div>

            {/* Compact Live Scoreboard (desktop / larger screens to avoid mobile clutter) */}
            <div className="hidden w-48 overflow-hidden rounded-2xl border-2 border-white/85 bg-[#1d6fe0]/72 shadow-[0_4px_0_rgba(9,24,62,0.55)] md:block">
              {standings.slice(0, 6).map((r) => {
                const isMe = r.id === st?.myId;
                return (
                  <div
                    key={r.id}
                    className={cn(
                      "flex items-center justify-between gap-1.5 border-b border-white/20 px-2 py-1 text-[11px] font-black last:border-b-0",
                      isMe ? "bg-[#ffe14d] text-[#10234d]" : "text-white",
                    )}
                    style={isMe ? undefined : OUTLINE}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={cn(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-black",
                          isMe ? "bg-[#10234d] text-[#ffe14d]" : "bg-white text-[#154ca3]",
                        )}
                      >
                        {r.rank}
                      </span>
                      <span className="truncate">{r.bot ? r.name : r.name}</span>
                    </div>
                    <span className="shrink-0 font-mono">{r.kills}</span>
                  </div>
                );
              })}
            </div>

            {/* Active Status Timer Pills */}
            <div className="flex max-w-[175px] flex-wrap gap-1 sm:max-w-[230px]">
              {me && me.invincibleTimer > 0 && (
                <span className="animate-pulse rounded-full border-2 border-white bg-gradient-to-b from-[#fff06b] to-[#ff9800] px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-[#10234d] shadow-md">
                  👑 INVINCIBLE {me.invincibleTimer.toFixed(1)}s
                </span>
              )}
              {me && me.spikesTimer > 0 && (
                <span className="rounded-full border-2 border-white bg-gradient-to-b from-[#ff6b8b] to-[#b91c3a] px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-white shadow-md" style={OUTLINE}>
                  ⚔️ SPIKY {me.spikesTimer.toFixed(1)}s
                </span>
              )}
              {me && me.freezeTimer > 0 && (
                <span className="animate-pulse rounded-full border-2 border-white bg-gradient-to-b from-[#c4f1ff] to-[#38bdf8] px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-[#0a2154] shadow-md">
                  ❄️ FROZEN {me.freezeTimer.toFixed(1)}s
                </span>
              )}
              {me && me.oilTimer > 0 && (
                <span className="rounded-full border-2 border-white/90 bg-[#3b2d1f] px-2.5 py-0.5 text-[10px] font-black uppercase text-[#ffe14d] shadow-md">
                  🛢️ OIL SLIP!
                </span>
              )}
              {me && me.turboTimer > 0 && (
                <span className="rounded-full border-2 border-white bg-gradient-to-b from-[#ffcf40] to-[#ff5e00] px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-white shadow-md" style={OUTLINE}>
                  🔥 TURBO
                </span>
              )}
              {me && (me.shieldTimer > 0 || me.shieldHits > 0) && (
                <span className="rounded-full border-2 border-white bg-gradient-to-b from-[#69f0ae] to-[#00b050] px-2.5 py-0.5 text-[10px] font-black uppercase text-white shadow-md" style={OUTLINE}>
                  🛡️ SHIELD
                </span>
              )}
              {me && me.stunTimer > 0 && (
                <span className="rounded-full border-2 border-white bg-fuchsia-600 px-2.5 py-0.5 text-[10px] font-black uppercase text-white shadow-md" style={OUTLINE}>
                  ⚡ STUNNED
                </span>
              )}
            </div>
          </div>

          {/* Top-Center: Chunky Heart HP Bar + Clock Timer Pill */}
          <div className="absolute left-1/2 top-2 flex -translate-x-1/2 flex-col items-center gap-1.5 sm:top-3">
            {/* Heart HP Bar */}
            <div className="relative flex items-center">
              <span
                className="z-10 -mr-2.5 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-gradient-to-b from-[#ff6b8b] to-[#e11d48] text-sm shadow-[0_3px_0_rgba(10,33,84,0.65)] sm:h-9 sm:w-9 sm:text-base"
              >
                ❤
              </span>
              <div className="h-5 w-28 overflow-hidden rounded-full border-[2.5px] border-white bg-[#0d357a]/85 shadow-[0_3px_0_rgba(10,33,84,0.65)] sm:h-6 sm:w-44">
                <div
                  className={cn("h-full rounded-full bg-gradient-to-b transition-all duration-100", hpFillClass)}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <span
                className="absolute inset-0 left-5 flex items-center justify-center font-mono text-[11px] font-black text-white sm:text-xs"
                style={OUTLINE}
              >
                {Math.round(me?.hp ?? 0)}
              </span>
            </div>

            {/* Clock Timer Pill OR Score Target Medal Badge (Screenshots #1-#8!) */}
            {snap.roomConfig?.roundFormat === "score" ? (
              <div
                className="flex items-center gap-1.5 rounded-full border-2 border-white/95 bg-gradient-to-b from-[#45adff] to-[#1d6fe0] px-3 py-0.5 font-mono text-xs font-black shadow-[0_3px_0_rgba(10,33,84,0.7)] sm:px-3.5 sm:text-sm"
                style={OUTLINE}
              >
                <span>🏅</span>
                <span>{me?.kills ?? 0} / {snap.roomConfig.scoreTarget}</span>
              </div>
            ) : (
              <div
                className={cn(
                  "flex items-center gap-1.5 rounded-full border-2 border-white/95 bg-gradient-to-b from-[#45adff] to-[#1d6fe0] px-3 py-0.5 font-mono text-xs font-black shadow-[0_3px_0_rgba(10,33,84,0.7)] sm:px-3.5 sm:text-sm",
                  snap.timeLeft <= 20 && "from-[#ff6b6b] to-[#dc2626]",
                )}
                style={OUTLINE}
              >
                <span>⏱</span>
                <span>{Math.ceil(Math.max(0, snap.timeLeft))}</span>
              </div>
            )}
          </div>

          {/* Top-Right: FPS/PING + Round Glossy Buttons + Kill Feed */}
          <div className="absolute right-2 top-2 flex flex-col items-end gap-1.5 sm:right-3.5 sm:top-3">
            <div className="flex items-center gap-2 font-mono text-[10px] font-black text-white sm:text-[11px]" style={OUTLINE}>
              <span>FPS: {fps || 60}</span>
              {st?.mode === "online" && (
                <span className={rttMs > 140 ? "text-rose-200" : rttMs > 75 ? "text-[#ffe14d]" : "text-emerald-200"}>
                  PING: {rttMs > 0 ? rttMs : "…"}
                </span>
              )}
            </div>
            <div className="pointer-events-auto flex items-center gap-1">
              <button
                onClick={() => engineRef.current?.toggleCam()}
                className={cn(BLUE_PILL, "flex h-8 w-8 items-center justify-center text-xs sm:h-9 sm:w-9")}
                title="Switch camera (C)"
                aria-label="Switch camera"
              >
                🎥
              </button>
              <button
                onClick={() => engineRef.current?.setScoreboard(!st?.scoreboardOpen)}
                className={cn(
                  BLUE_PILL,
                  "flex h-8 w-8 items-center justify-center text-xs sm:h-9 sm:w-9",
                  st?.scoreboardOpen && "from-[#ffe14d] to-[#f59e0b]",
                )}
                title="Scoreboard (Tab)"
                aria-label="Scoreboard"
              >
                🏆
              </button>
              <button
                onClick={toggleMute}
                className={cn(BLUE_PILL, "flex h-8 w-8 items-center justify-center text-xs sm:h-9 sm:w-9")}
                title={muted ? "Unmute" : "Mute"}
                aria-label={muted ? "Unmute" : "Mute"}
              >
                {muted ? "🔇" : "🔊"}
              </button>
              <button
                onClick={onExit}
                className={cn(
                  BLUE_PILL,
                  "from-[#ff6b8b] to-[#dc2626] px-2.5 py-1 text-[11px] sm:px-3 sm:py-1.5 sm:text-xs",
                )}
              >
                <span style={OUTLINE}>Exit</span>
              </button>
            </div>

            {/* Compact Kill Feed */}
            <div className="hidden flex-col items-end gap-1 sm:flex">
              {(st?.killFeed ?? []).slice(-3).map((kf) => (
                <div
                  key={kf.id}
                  className="max-w-[220px] truncate rounded-full border border-white/75 bg-[#124ea8]/80 px-2.5 py-0.5 text-[10px] font-black text-white shadow"
                  style={OUTLINE}
                >
                  {kf.text}
                </div>
              ))}
            </div>
          </div>

          {/* Circular Translucent Blue Radar Minimap */}
          <RadarMinimap
            engineRef={engineRef}
            className={cn(
              "absolute",
              touchMode
                ? "right-2.5 top-[82px] h-20 w-20 sm:h-[88px] sm:w-[88px]"
                : "bottom-4 right-4 h-32 w-32 sm:h-36 sm:w-36",
            )}
          />

          {/* Countdown overlay */}
          {phase === "countdown" && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="animate-pulse text-7xl font-black italic text-[#ffe14d] sm:text-9xl" style={LOGO_SHADOW}>
                {snap.timeLeft > 0.2 ? Math.ceil(snap.timeLeft) : "GO!"}
              </div>
            </div>
          )}

          {/* Smashed Banner (exact Smash Karts center arcade callout) */}
          {smashed ? (
            <div className="absolute left-1/2 top-[34%] w-[90vw] max-w-lg -translate-x-1/2 text-center">
              <div className="text-xl font-black leading-tight text-white sm:text-3xl" style={LOGO_SHADOW}>
                You were smashed by{" "}
                <span className="text-[#45d9ff]">{smashed.killer}</span>
                &apos;s {formatWeapon(smashed.weapon)}
              </div>
              {me && !me.alive && (
                <div className="mt-2 inline-block rounded-full border-2 border-white/85 bg-[#124ea8]/85 px-3 py-0.5 font-mono text-xs font-black text-[#ffe14d]" style={OUTLINE}>
                  Respawning in {Math.max(0, me.respawnIn).toFixed(1)}s…
                </div>
              )}
            </div>
          ) : (
            phase === "playing" &&
            me &&
            !me.alive && (
              <div className="absolute left-1/2 top-1/3 -translate-x-1/2 rounded-3xl border-[3px] border-white bg-[#124ea8]/90 px-6 py-3 text-center shadow-xl">
                <div className="text-lg font-black uppercase text-[#ffe14d]" style={OUTLINE}>
                  Smashed!
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold text-white" style={OUTLINE}>
                  Respawning in {Math.max(0, me.respawnIn).toFixed(1)}s…
                </div>
              </div>
            )
          )}

          {/* Desktop Bottom-Center Glossy Weapon Crate Slot */}
          {!touchMode && (
            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5">
              <div className="relative flex items-center gap-3">
                <div
                  className={cn(
                    "relative flex h-16 w-16 items-center justify-center rounded-2xl border-[3px] border-white bg-gradient-to-b shadow-[0_5px_0_rgba(10,33,84,0.75),0_10px_24px_rgba(0,0,0,0.4)]",
                    itemMeta ? itemMeta.bg : "from-[#45adff] to-[#1d6fe0] opacity-85",
                    isAutoFiring && "ring-4 ring-[#ffe14d]/85 animate-pulse",
                  )}
                >
                  <span className="text-3xl leading-none drop-shadow">{itemMeta ? itemMeta.icon : "❓"}</span>
                  {itemMeta && me && me.ammo >= 1 && (
                    <span className="absolute -bottom-2 -right-2 rounded-full border-2 border-white bg-[#ff6700] px-2 py-0.5 font-mono text-[11px] font-black text-white shadow">
                      ×{me.ammo}
                    </span>
                  )}
                </div>
                <div className="rounded-2xl border-2 border-white/85 bg-[#124ea8]/85 px-3 py-1.5 shadow-[0_3px_0_rgba(10,33,84,0.65)]">
                  <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-white" style={OUTLINE}>
                    <span>{itemMeta ? itemMeta.name : "No Weapon"}</span>
                    {itemMeta?.auto && (
                      <span className="rounded-full bg-[#ffe14d] px-1.5 py-px text-[9px] font-black text-[#10234d]">
                        AUTO
                      </span>
                    )}
                    {isAutoFiring && (
                      <span className="animate-pulse rounded-full bg-rose-500 px-1.5 py-px text-[9px] font-black text-white ring-1 ring-white">
                        FIRING
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-bold text-sky-100">
                    {itemMeta ? itemMeta.hint : "Drive into a ? Crate"}
                  </div>
                </div>
              </div>
              <div className="rounded-full border border-white/50 bg-[#0d357a]/75 px-3 py-0.5 text-[10px] font-bold text-sky-100">
                Space / RT Fire (1-Tap Auto MG/Bullets/Snowball/Mines) · Shift Boost · C Cam · Tab Scores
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
                  accentClass="bg-gradient-to-b from-[#6ef07a] to-[#1aa832]"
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
                    className={cn(
                      BLUE_PILL,
                      "pointer-events-auto flex h-11 min-w-[66px] touch-none items-center justify-center from-[#ffe14d] to-[#f59e0b] px-3 text-[11px] uppercase",
                    )}
                    style={OUTLINE}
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
                    className={cn(
                      "pointer-events-auto relative flex h-[70px] w-[70px] touch-none flex-col items-center justify-center rounded-full border-[3px] border-white bg-gradient-to-b text-white shadow-[0_5px_0_rgba(120,24,10,0.8),0_10px_22px_rgba(0,0,0,0.45)] active:translate-y-[2px]",
                      itemMeta ? itemMeta.bg : "from-[#ff7847] to-[#dc2626]",
                      isAutoFiring && "ring-4 ring-[#ffe14d]/85 animate-pulse",
                    )}
                  >
                    <span className="text-xl leading-none">{itemMeta ? itemMeta.icon : "🎯"}</span>
                    <span className="text-[9px] font-black uppercase tracking-wider" style={OUTLINE}>
                      {isAutoFiring ? "FIRING" : itemMeta ? itemMeta.name.split(" ")[0] : "Fire"}
                    </span>
                    {itemMeta?.auto && !isAutoFiring && (
                      <span className="absolute -left-1 -top-1 rounded-full border border-white bg-[#ffe14d] px-1 py-px text-[8px] font-black text-[#10234d]">
                        AUTO
                      </span>
                    )}
                    {itemMeta && me && me.ammo >= 1 && (
                      <span className="absolute -right-1 -top-1 rounded-full border-2 border-white bg-[#ff6700] px-1.5 py-px font-mono text-[10px] font-black text-white">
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
                        "pointer-events-auto flex h-[66px] w-[56px] touch-none items-center justify-center rounded-2xl border-[3px] border-white text-2xl font-black shadow-[0_4px_0_rgba(10,33,84,0.7)]",
                        steerBtn === -1 ? "bg-[#ffe14d] text-[#10234d]" : "bg-[#1d6fe0]/85 text-white",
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
                        "pointer-events-auto flex h-[66px] w-[56px] touch-none items-center justify-center rounded-2xl border-[3px] border-white text-2xl font-black shadow-[0_4px_0_rgba(10,33,84,0.7)]",
                        steerBtn === 1 ? "bg-[#ffe14d] text-[#10234d]" : "bg-[#1d6fe0]/85 text-white",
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
                    accentClass="bg-gradient-to-b from-[#45d9ff] to-[#1474e0]"
                    onChange={(w) => engineRef.current?.setTouchSteer(-w)}
                  />
                )}
              </div>
            </>
          )}

          {/* Tab Scoreboard Overlay */}
          {st?.scoreboardOpen && (
            <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#071c4a]/60 p-3">
              <div className={cn(CARTOON_MODAL, "max-h-[90dvh] w-full max-w-md space-y-3 overflow-y-auto p-4 sm:p-5")}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-black uppercase tracking-wide" style={OUTLINE}>
                      Scoreboard
                    </h2>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#ffe14d]">
                      <span className="h-2 w-2 rounded-full ring-1 ring-white/80" style={{ backgroundColor: swatchHex(activeMap.accent) }} />
                      {activeMap.name} · {fmtTime(Math.max(0, snap.timeLeft))} left
                    </div>
                  </div>
                  <button
                    onClick={() => engineRef.current?.setScoreboard(false)}
                    className={cn(BLUE_PILL, "h-8 w-8 text-xs")}
                    aria-label="Close scoreboard"
                  >
                    ✕
                  </button>
                </div>
                <StandingsTable rows={standings} myId={st.myId} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* 4. END-OF-MATCH GLOSSY PODIUM                                    */}
      {/* ================================================================ */}
      {ended && (
        <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-[#071c4a]/70 p-3">
          <div className={cn(CARTOON_MODAL, "my-auto max-h-[92dvh] w-full max-w-md space-y-3 overflow-y-auto p-4 text-center sm:p-5")}>
            <div>
              <div className="text-[11px] font-black uppercase tracking-widest text-[#ffe14d]" style={OUTLINE}>
                Match Finished · {activeMap.name}
              </div>
              <h2 className="mt-1 text-2xl font-black sm:text-3xl" style={LOGO_SHADOW}>
                {standings[0]?.id === st?.myId
                  ? "🏆 VICTORY!"
                  : `${standings[0]?.bot ? standings[0]?.name : `@${standings[0]?.name ?? ""}`} Wins!`}
              </h2>
            </div>
            <StandingsTable rows={standings} myId={st?.myId ?? ""} />
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={() => engineRef.current?.playAgain()}
                className={cn(PLAY_BTN, "flex-1 py-2.5 text-base")}
                style={OUTLINE}
              >
                Play Again
              </button>
              <button onClick={() => engineRef.current?.leaveRoom()} className={cn(BLUE_PILL, "px-4 py-2 text-xs")}>
                Lobby
              </button>
              <button onClick={onExit} className={cn(BLUE_PILL, "from-[#ff6b8b] to-[#dc2626] px-4 py-2 text-xs")}>
                Exit to City
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
