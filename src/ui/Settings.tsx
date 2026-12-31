import { useEffect, useState } from "react";
import type { Engine } from "../engine/engine";
import { useUI } from "../engine/store";
import { ACTIONS, resetKeys, type Action, type Quality, type Settings } from "../engine/settings";
import { TIMES, WEATHERS } from "../world/environment";
import { Btn, Label, keyName } from "./common";

export function Controls() {
  const keys = useUI((s) => s.settings.keys);
  return (
    <div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
        {(Object.keys(ACTIONS) as Action[]).map((a) => (
          <div key={a} className="flex justify-between border-b border-white/8 py-1">
            <span className="text-slate-300">{ACTIONS[a][0]}</span>
            <kbd className="font-mono text-pink-300">{keyName(keys[a])}</kbd>
          </div>
        ))}
        <div className="flex justify-between border-b border-white/8 py-1"><span className="text-slate-300">Pause</span><kbd className="font-mono text-pink-300">Esc</kbd></div>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-slate-400">Drag to orbit, scroll to zoom. Arrow keys also drive. Gamepad: left stick / triggers drive, right stick orbits, A interact, B brake, X lights, Y camera, LB autonomy, RB assist, View dashboard, Menu pause, D-pad ↑ map, D-pad ↓ reset.</p>
    </div>
  );
}

export function SettingsPanel({ engine }: { engine: Engine }) {
  const s = useUI((x) => x.settings), time = useUI((x) => x.time), weather = useUI((x) => x.weather);
  const [rebind, setRebind] = useState<Action | null>(null);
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

  const Range = ({ label, k, min, max, step, fmt }: { label: string; k: "renderScale" | "volume" | "sensitivity" | "fov" | "uiScale"; min: number; max: number; step: number; fmt: (v: number) => string }) => (
    <label className="flex items-center gap-3 text-sm">
      <span className="w-36 text-slate-300">{label}</span>
      <input type="range" className="flex-1 accent-pink-500" min={min} max={max} step={step} value={s[k]} onChange={(e) => set({ [k]: Number(e.target.value) })} />
      <span className="w-12 text-right font-mono text-xs">{fmt(s[k])}</span>
    </label>
  );
  const select = "flex-1 rounded-lg bg-slate-800 px-2 py-1.5 text-sm ring-1 ring-white/10";
  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="flex items-center gap-3 text-sm"><span className="w-36 text-slate-300">{label}</span>{children}</label>;

  return (
    <div className="space-y-2.5">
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
      <Label>Audio & controls</Label>
      <Range label="Volume" k="volume" min={0} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} />
      <Range label="Camera sensitivity" k="sensitivity" min={0.3} max={2.5} step={0.1} fmt={(v) => `${v.toFixed(1)}x`} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-pink-500" checked={s.perf} onChange={(e) => set({ perf: e.target.checked })} /> Performance monitor (F3)</label>
      <Label>World</Label>
      <Row label="Time of day">
        <select className={select} value={time} onChange={(e) => engine.setEnvironment(e.target.value as typeof time, weather)}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select>
      </Row>
      <Row label="Weather">
        <select className={select} value={weather} onChange={(e) => engine.setEnvironment(time, e.target.value as typeof weather)}>{WEATHERS.map((t) => <option key={t}>{t}</option>)}</select>
      </Row>
      <Label>Key bindings</Label>
      <div className="grid grid-cols-2 gap-1.5">
        {(Object.keys(ACTIONS) as Action[]).map((a) => (
          <button key={a} onClick={() => setRebind(a)} className="flex justify-between rounded-md bg-white/6 px-2 py-1 text-xs hover:bg-white/12">
            <span>{ACTIONS[a][0]}</span><span className="font-mono text-pink-300">{rebind === a ? "press…" : keyName(s.keys[a])}</span>
          </button>
        ))}
      </div>
      <div className="flex gap-2 pt-1">
        <Btn onClick={() => set({ keys: resetKeys() })}>Reset keys</Btn>
        <Btn tone="danger" onClick={() => { if (confirm("Erase delivery history and earnings?")) engine.resetProgress(); }}>Erase progress</Btn>
      </div>
    </div>
  );
}
