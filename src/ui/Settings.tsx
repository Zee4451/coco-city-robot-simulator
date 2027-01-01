import { useEffect, useState } from "react";
import type { Engine } from "../engine/engine";
import { useUI } from "../engine/store";
import { ACTIONS, resetKeys, type Action, type Quality, type Settings } from "../engine/settings";
import { TIMES, WEATHERS } from "../world/environment";
import { Btn, Label, keyName } from "./common";

const XBOX_MAP: [string, string][] = [
  ["LT / RT", "Speed cap − / +"],
  ["LB / RB", "Toggle Bot Off / On (E-Stop)"],
  ["LS ↑ / ↓", "Drive forward / reverse"],
  ["RS ← / →", "Steer left / right"],
  ["Y", "Horn"],
  ["X", "Toggle cargo lid"],
  ["B", "Toggle auto-pilot"],
  ["A", "Tap: close / interact · Hold: override"],
  ["D-Pad ↑ / ↓", "Lights ON / OFF"],
  ["D-Pad ←", "Step view: Zoom → Cargo Bay → Back Camera (Reverse)"],
  ["D-Pad →", "Step view back: Back → Cargo → Zoom → Normal"],
  ["RS Click (R3)", "Toggle FPP / TPP view"],
  ["START / BACK", "Pause / Operations dashboard"],
];

function XboxDiagramCard() {
  const c = useUI((s) => s.controls);
  return (
    <div className="rounded-xl bg-slate-900/75 p-3 ring-1 ring-white/10">
      <div className="mb-2 flex items-center justify-between gap-2">
        <Label>Xbox Controller Mapping</Label>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ring-1 ${
            c.padConnected
              ? "bg-emerald-500/15 text-emerald-300 ring-emerald-400/35"
              : "bg-white/8 text-slate-400 ring-white/15"
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${c.padConnected ? "bg-emerald-400" : "bg-slate-500"}`} />
          {c.padConnected ? "Connected" : "No controller"}
        </span>
      </div>
      {c.padConnected && c.padName && (
        <div className="mb-2 truncate text-[10px] text-emerald-200/80">{c.padName}</div>
      )}
      <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
        {XBOX_MAP.map(([btn, desc]) => (
          <div key={btn} className="flex items-start justify-between gap-2 border-b border-white/6 py-1">
            <kbd className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200">
              {btn}
            </kbd>
            <span className="text-right text-[11px] leading-tight text-slate-300">{desc}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] leading-snug text-slate-400">
        Zoom is optical telephoto for traffic lights · Cargo Bay works on/off delivery with interior light · Back Camera swaps to center with parking guide lines.
      </p>
    </div>
  );
}

export function Controls() {
  const keys = useUI((s) => s.settings.keys);
  return (
    <div className="space-y-4">
      <XboxDiagramCard />
      <div>
        <Label>Keyboard</Label>
        <div className="mt-1 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {(Object.keys(ACTIONS) as Action[]).map((a) => (
            <div key={a} className="flex justify-between border-b border-white/8 py-1">
              <span className="text-slate-300">{ACTIONS[a][0]}</span>
              <kbd className="font-mono text-pink-300">{keyName(keys[a])}</kbd>
            </div>
          ))}
          <div className="flex justify-between border-b border-white/8 py-1">
            <span className="text-slate-300">Pause</span>
            <kbd className="font-mono text-pink-300">Esc</kbd>
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-400">
          Drag to orbit, scroll to zoom. Arrow keys also drive. On phones &amp; tablets, set Control mode to Auto or Mobile Touch for on-screen joysticks and action buttons.
        </p>
      </div>
    </div>
  );
}

export function SettingsPanel({ engine }: { engine: Engine }) {
  const s = useUI((x) => x.settings), time = useUI((x) => x.time), weather = useUI((x) => x.weather), controls = useUI((x) => x.controls), lb = useUI((x) => x.leaderboard);
  const [rebind, setRebind] = useState<Action | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const set = (patch: Partial<Settings>) => engine.applySettings({ ...useUI.getState().settings, ...patch });

  useEffect(() => {
    if (!rebind) return;
    document.body.dataset.rebinding = "1";
    const h = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.code !== "Escape") {
        const keys = { ...useUI.getState().settings.keys };
        const clash = (Object.keys(keys) as Action[]).find((a) => keys[a] === e.code);
        if (clash) keys[clash] = keys[rebind];
        keys[rebind] = e.code;
        engine.applySettings({ ...useUI.getState().settings, keys });
      }
      setRebind(null);
    };
    window.addEventListener("keydown", h, true);
    return () => { window.removeEventListener("keydown", h, true); delete document.body.dataset.rebinding; };
  }, [rebind, engine]);

  const Range = ({
    label,
    k,
    min,
    max,
    step,
    fmt,
    disabled = false,
  }: {
    label: string;
    k: "renderScale" | "volume" | "sensitivity" | "fov" | "uiScale" | "steerSensitivity" | "stickDeadzone" | "touchScale" | "touchOpacity" | "rumbleStrength";
    min: number;
    max: number;
    step: number;
    fmt: (v: number) => string;
    disabled?: boolean;
  }) => (
    <label className={`flex items-center gap-2 text-sm sm:gap-3 ${disabled ? "opacity-45" : ""}`}>
      <span className="w-28 shrink-0 text-xs text-slate-300 sm:w-36 sm:text-sm">{label}</span>
      <input type="range" className="min-w-0 flex-1 accent-pink-500" min={min} max={max} step={step} disabled={disabled} value={s[k]} onChange={(e) => set({ [k]: Number(e.target.value) })} />
      <span className="w-12 shrink-0 text-right font-mono text-xs">{fmt(s[k])}</span>
    </label>
  );
  const select = "min-w-0 flex-1 rounded-lg bg-slate-800 px-2 py-1.5 text-sm ring-1 ring-white/10";
  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <label className="flex items-center gap-2 text-sm sm:gap-3">
      <span className="w-28 shrink-0 text-xs text-slate-300 sm:w-36 sm:text-sm">{label}</span>
      {children}
    </label>
  );

  const keyGrid = (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
      {(Object.keys(ACTIONS) as Action[]).map((a) => (
        <button key={a} onClick={() => setRebind(a)} className="flex justify-between rounded-md bg-white/6 px-2 py-1.5 text-xs hover:bg-white/12">
          <span>{ACTIONS[a][0]}</span><span className="font-mono text-pink-300">{rebind === a ? "press…" : keyName(s.keys[a])}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-2.5">
      <Label>Account</Label>
      <div className="flex items-center justify-between gap-2 rounded-xl bg-white/6 px-3 py-2 ring-1 ring-white/10">
        <div className="min-w-0 text-sm">
          {lb.authenticated && lb.username ? (
            <span className="font-bold text-white">@{lb.username}</span>
          ) : (
            <span className="text-slate-300">Offline Guest</span>
          )}
        </div>
        <Btn
          className="shrink-0 px-2.5 py-1 text-xs"
          disabled={loggingOut}
          onClick={() => {
            if (loggingOut) return;
            setLoggingOut(true);
            void engine.logout();
          }}
        >
          {loggingOut ? "Signing out…" : lb.authenticated ? "Switch Account / Log out" : "Sign in"}
        </Btn>
      </div>

      <Label>Graphics</Label>
      <Row label="Quality profile">
        <select className={select} value={s.quality} onChange={(e) => set({ quality: e.target.value as Quality })}>
          {["low", "medium", "high", "ultra"].map((q) => <option key={q} value={q}>{q.toUpperCase()}</option>)}
        </select>
      </Row>
      {s.quality !== engine.bootedQuality && <Btn tone="primary" className="w-full" onClick={() => location.reload()}>Reload to apply quality profile</Btn>}
      <Row label="Max resolution">
        <select className={select} value={s.resolution} onChange={(e) => set({ resolution: Number(e.target.value) })}>
          <option value={0}>Native</option><option value={1080}>1080p</option><option value={900}>900p</option><option value={720}>720p</option><option value={540}>540p</option>
        </select>
      </Row>
      <Row label="Frame rate limit">
        <select className={select} value={s.fpsLimit} onChange={(e) => set({ fpsLimit: Number(e.target.value) })}>
          <option value={0}>Display refresh</option><option value={60}>60 FPS</option><option value={30}>30 FPS</option>
        </select>
      </Row>
      <Range label="Render scale" k="renderScale" min={0.5} max={1.25} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} />
      <Range label="Field of view" k="fov" min={45} max={90} step={1} fmt={(v) => `${v}°`} />
      <Range label="UI scaling" k="uiScale" min={0.75} max={1.3} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} />

      <Label>Audio &amp; Controls</Label>
      <Range label="Volume" k="volume" min={0} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} />
      <Range label="Camera sensitivity" k="sensitivity" min={0.3} max={2.5} step={0.1} fmt={(v) => `${v.toFixed(1)}x`} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-pink-500" checked={s.perf} onChange={(e) => set({ perf: e.target.checked })} /> Performance monitor (F3)</label>

      <Label>Controls &amp; Mobile</Label>
      <Row label="Control mode">
        <select className={select} value={s.controlMode} onChange={(e) => set({ controlMode: e.target.value as Settings["controlMode"] })}>
          <option value="auto">Auto ({controls.isTouchDevice ? "Touch" : "Desktop"})</option>
          <option value="touch">Mobile Touch</option>
          <option value="xbox">Xbox Controller</option>
          <option value="keyboard">Keyboard</option>
        </select>
      </Row>
      <Row label="Touch steer style">
        <select className={select} value={s.touchSteerStyle} onChange={(e) => set({ touchSteerStyle: e.target.value as Settings["touchSteerStyle"] })}>
          <option value="joystick">Joystick</option>
          <option value="buttons">Buttons (◀ / ▶)</option>
        </select>
      </Row>
      <Range label="Steer sensitivity" k="steerSensitivity" min={0.3} max={2.5} step={0.1} fmt={(v) => `${v.toFixed(1)}x`} />
      <Range label="Stick deadzone" k="stickDeadzone" min={0.05} max={0.3} step={0.01} fmt={(v) => v.toFixed(2)} />
      <Range label="Touch size" k="touchScale" min={0.8} max={1.3} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} />
      <Range label="Touch opacity" k="touchOpacity" min={0.3} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} />
      <div className="grid grid-cols-1 gap-1.5 text-sm sm:grid-cols-2">
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-pink-500" checked={s.invertSteer} onChange={(e) => set({ invertSteer: e.target.checked })} /> Invert steering</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-pink-500" checked={s.haptics} onChange={(e) => set({ haptics: e.target.checked })} /> Haptics / vibrate</label>
      </div>
      <Range label="Rumble strength" k="rumbleStrength" min={0} max={1} step={0.05} disabled={!s.haptics} fmt={(v) => `${Math.round(v * 100)}%`} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-slate-400">Crash, curbs, grass, brakes, parking &amp; missions vibrate on Xbox</span>
        <Btn
          className="shrink-0 px-2.5 py-1 text-xs"
          disabled={!s.haptics || s.rumbleStrength <= 0}
          onClick={() => engine.testRumble()}
        >
          Test vibration
        </Btn>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-pink-500" checked={s.hideKbHelpOnTouch} onChange={(e) => set({ hideKbHelpOnTouch: e.target.checked })} /> Hide keyboard help on touch</label>
      <XboxDiagramCard />

      <Label>World</Label>
      <Row label="Time of day">
        <select className={select} value={time} onChange={(e) => engine.setEnvironment(e.target.value as typeof time, weather)}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select>
      </Row>
      <Row label="Weather">
        <select className={select} value={weather} onChange={(e) => engine.setEnvironment(time, e.target.value as typeof weather)}>{WEATHERS.map((t) => <option key={t}>{t}</option>)}</select>
      </Row>

      {controls.touchActive ? (
        <details className="rounded-lg bg-white/4 p-2 ring-1 ring-white/10">
          <summary className="cursor-pointer text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Key bindings</summary>
          <div className="mt-2">{keyGrid}</div>
        </details>
      ) : (
        <>
          <Label>Key bindings</Label>
          {keyGrid}
        </>
      )}

      <div className="flex gap-2 pt-1">
        <Btn onClick={() => set({ keys: resetKeys() })}>Reset keys</Btn>
        <Btn tone="danger" onClick={() => { if (confirm("Erase delivery history and earnings?")) engine.resetProgress(); }}>Erase progress</Btn>
      </div>
    </div>
  );
}
