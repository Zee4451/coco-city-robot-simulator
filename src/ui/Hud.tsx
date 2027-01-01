import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Engine } from "../engine/engine";
import { useUI } from "../engine/store";
import { STAGE_TEXT } from "../gameplay/missions";
import { MapView } from "./MapView";
import { FppOverlay, ParkingGuides } from "./FppOverlay";
import { TouchControls } from "./TouchControls";
import { Btn, Label, Panel, fmtTime, keyName } from "./common";

const TRAINING = ["Drive forward 3 m (W)", "Rotate in place (A / D)", "Emergency brake (Space)", "Change camera (C)", "Toggle lights (F)", "Open the cargo lid (stop, then E)", "Show the LiDAR scan (V)", "Open the dashboard (Tab)", "Open the map (M) and click a destination", "Engage autonomy (Q)"];

export function MissionCard({ engine, compact = false }: { engine: Engine; compact?: boolean }) {
  const m = useUI((s) => s.mission), cargo = useUI((s) => s.cargo), mode = useUI((s) => s.mode);
  if (!m) {
    return (mode === "shift" || mode === "free") && !compact ? <Btn onClick={() => engine.offer()} className="pointer-events-auto bg-slate-950/75">＋ Request a delivery order</Btn> : null;
  }
  if (m.stage === "offer") {
    return (
      <Panel className="pointer-events-auto w-72">
        <Label>New order</Label>
        <div className="mt-1 text-lg font-bold leading-tight">{m.restaurant.name}</div>
        <div className="text-xs capitalize text-slate-400">{m.restaurant.sub}</div>
        <div className="mt-2 text-sm">{m.items} · {m.weight} kg</div>
        <div className="text-sm text-slate-300">To: <b>{m.customer.name}</b> ({m.customer.sub})</div>
        <div className="text-xs text-slate-400">{m.customer.instructions}</div>
        <div className="mt-2 flex justify-between text-sm"><span>~{Math.round(m.distance)} m · {fmtTime(m.limit)}</span><b className="text-emerald-300">${m.pay.toFixed(2)} + tip</b></div>
        <div className="mt-3 flex gap-2"><Btn tone="primary" className="flex-1" onClick={() => engine.accept()}>Accept</Btn><Btn onClick={() => engine.decline()}>Decline</Btn></div>
      </Panel>
    );
  }
  const pickup = ["to_pickup", "pickup", "preparing", "loading"].includes(m.stage);
  return (
    <Panel className="pointer-events-auto w-72">
      <Label>Current mission</Label>
      <div className="mt-1 font-bold text-pink-300">{STAGE_TEXT[m.stage]}</div>
      <div className="text-sm font-semibold">{pickup ? m.restaurant.name : m.customer.name}</div>
      <div className="text-xs text-slate-400">{pickup ? m.restaurant.instructions : m.customer.instructions}</div>
      <div className="mt-2 flex justify-between font-mono text-xs">
        <span className={m.elapsed > m.limit ? "text-red-300" : ""}>⏱ {fmtTime(m.elapsed)} / {fmtTime(m.limit)}</span>
        {cargo.loaded && <span>Food {Math.round(m.condition)}%</span>}
      </div>
      {(m.stage === "loading" || m.stage === "handoff") && (
        <div className="mt-2 grid grid-cols-3 gap-1">
          <Btn className="px-1 text-xs" disabled={!cargo.locked} onClick={() => engine.cargoAction("unlock")}>Unlock</Btn>
          <Btn className="px-1 text-xs" disabled={cargo.locked || cargo.open} onClick={() => engine.cargoAction("open")}>Open</Btn>
          {m.stage === "loading"
            ? <Btn className="px-1 text-xs" disabled={!cargo.open || cargo.loaded} onClick={() => engine.cargoAction("load")}>Load</Btn>
            : <Btn className="px-1 text-xs" disabled={!cargo.open || !cargo.loaded} onClick={() => engine.cargoAction("unload")}>Hand off</Btn>}
          <Btn className="px-1 text-xs" disabled={!cargo.open} onClick={() => engine.cargoAction("close")}>Close</Btn>
          <Btn className="px-1 text-xs" disabled={cargo.open || cargo.locked} onClick={() => engine.cargoAction("lock")}>Lock</Btn>
          <div className={`flex items-center justify-center text-[10px] font-bold ${cargo.locked && !cargo.open ? "text-emerald-300" : "text-amber-300"}`}>{cargo.locked && !cargo.open ? "SECURE" : "UNSECURED"}</div>
        </div>
      )}
    </Panel>
  );
}

function Alerts({ compact = false }: { compact?: boolean }) {
  const alerts = useUI((s) => s.alerts), now = useUI((s) => s.tel?.simTime ?? 0);
  return (
    <div className={`flex flex-col gap-1.5 ${compact ? "items-start sm:items-center" : "items-center"}`}>
      {alerts.filter((a) => now - a.at < 5).slice(-3).map((a) => (
        <div key={a.id} className={`rounded-full font-semibold shadow-lg ${compact ? "px-3 py-1 text-xs" : "px-4 py-1.5 text-sm"} ${a.level === "error" ? "bg-red-600 text-white" : a.level === "warn" ? "bg-amber-400 text-slate-950" : "bg-slate-950/80 text-white"}`}>{a.msg}</div>
      ))}
    </div>
  );
}

export function PerfOverlay() {
  const p = useUI((s) => s.tel?.perf);
  if (!p) return null;
  return (
    <div className="rounded-lg bg-black/75 p-2 font-mono text-[10px] leading-4 text-lime-300">
      <div>FPS {p.fps.toFixed(1)} · CPU {p.ms.toFixed(1)} ms · frame {p.fps ? (1000 / p.fps).toFixed(1) : "–"} ms</div>
      <div>Draw calls {p.calls} · tris {(p.tris / 1000).toFixed(0)}k</div>
      <div>Objects {p.objects} · chunks {p.chunks}</div>
      <div>Bodies {p.bodies} · colliders {p.colliders}</div>
      <div className="max-w-64 truncate">GPU {p.gpu}</div>
      <div>WebGL2 · WebGPU {p.webgpu ? "present (unused)" : "n/a"} · nav worker {p.worker ? "on" : "off"}</div>
    </div>
  );
}

function ResultRankStrip({ engine }: { engine: Engine }) {
  const lb = useUI((s) => s.leaderboard);
  const [name, setName] = useState(lb.name);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { setName(lb.name); }, [lb.name]);

  if (lb.status === "idle") return null;

  if (lb.status === "skipped-observe") {
    return (
      <div className="mt-3 rounded-lg bg-white/6 px-3 py-1.5 text-xs text-slate-400 ring-1 ring-white/10">
        Observe mode is unranked
      </div>
    );
  }

  if (lb.status === "submitting") {
    return (
      <div className="mt-3 rounded-lg bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-200 ring-1 ring-cyan-400/25">
        Submitting to Table Toppers…
      </div>
    );
  }

  if (lb.status === "submitted" || lb.status === "queued-offline") {
    return (
      <div className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-emerald-500/12 px-3 py-1.5 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/30">
        <span className="font-mono">
          {lb.rank != null ? `Rank #${lb.rank} of ${lb.totalPlayers}` : "Recorded"} · Skill {lb.skillScore.toFixed(1)}
        </span>
        {lb.status === "queued-offline" && <span className="text-[10px] font-normal text-slate-300">(queued offline)</span>}
      </div>
    );
  }

  if (lb.status === "error") {
    return (
      <div className="mt-3 rounded-lg bg-amber-500/12 px-3 py-1.5 text-xs text-amber-200 ring-1 ring-amber-400/30">
        {lb.message || "Could not submit score"}
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (cleaned.length < 2 || cleaned.length > 20) {
      setErr("Use 2–20 characters.");
      return;
    }
    setSaving(true);
    setErr("");
    try {
      const res = await engine.leaderboard.setNickname(cleaned);
      if (!res.ok) setErr(res.error ?? "Could not save nickname.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-3 rounded-lg bg-white/6 p-2 text-left ring-1 ring-white/10">
      <div className="flex gap-1.5">
        <input
          type="text"
          maxLength={20}
          value={name}
          placeholder="Nickname (2–20 chars)"
          onChange={(e) => { setName(e.target.value); if (err) setErr(""); }}
          onKeyDown={(e) => e.stopPropagation()}
          className="min-w-0 flex-1 rounded-md bg-slate-900/90 px-2 py-1 text-xs text-white placeholder-slate-500 ring-1 ring-white/15 focus:outline-none focus:ring-pink-400/70"
        />
        <Btn tone="active" type="submit" disabled={saving} className="px-2.5 py-1 text-xs">
          {saving ? "…" : "Join Toppers"}
        </Btn>
      </div>
      {err && <div className="mt-1 text-[10px] text-rose-300">{err}</div>}
    </form>
  );
}

export function Hud({ engine }: { engine: Engine }) {
  const t = useUI((s) => s.tel), cargo = useUI((s) => s.cargo), mode = useUI((s) => s.mode), training = useUI((s) => s.training);
  const panel = useUI((s) => s.panel), settings = useUI((s) => s.settings), result = useUI((s) => s.result), challenge = useUI((s) => s.challenge);
  const time = useUI((s) => s.time), weather = useUI((s) => s.weather), fpp = useUI((s) => s.fpp), controls = useUI((s) => s.controls);
  const [help, setHelp] = useState(true);
  const helpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    helpTimer.current = setTimeout(() => { helpTimer.current = null; setHelp(false); }, 14000);
    return () => { if (helpTimer.current) clearTimeout(helpTimer.current); };
  }, []);
  const toggleHelp = () => {
    if (helpTimer.current) { clearTimeout(helpTimer.current); helpTimer.current = null; }
    setHelp((h) => !h);
  };
  if (!t) return null;
  const k = settings.keys;
  const batt = Math.round(t.battery * 100);

  const touchMode = controls.touchActive;
  const viewMode = controls.viewMode ?? (controls.parcelCam ? "parcel" : "normal");
  const viewLabel =
    viewMode === "zoom"
      ? "zoom 2.5×"
      : viewMode === "parcel"
        ? "cargo bay"
        : viewMode === "rear"
          ? "reverse cam"
          : t.camera;
  const interactBadge = controls.padConnected ? "A" : touchMode ? "Tap" : keyName(k.interact);

  return (
    <div className="pointer-events-none absolute inset-0 select-none text-white">
      {fpp ? (
        <>
          <FppOverlay engine={engine} />
          <div className={`absolute flex flex-col gap-2 ${touchMode ? "left-2 top-[76px] max-w-[56vw] items-start text-left sm:left-1/2 sm:top-11 sm:max-w-[42vw] sm:-translate-x-1/2 sm:items-center sm:text-center" : "left-1/2 top-11 max-w-[42vw] -translate-x-1/2 items-center text-center"}`}>
            <Alerts compact={touchMode} />
          </div>
          {touchMode && <TouchControls engine={engine} />}
          {settings.perf && !touchMode && (
            <div className="absolute bottom-3 left-3">
              <PerfOverlay />
            </div>
          )}
        </>
      ) : touchMode ? (
        <>
          {t.camera === "front camera" && viewMode === "normal" && weather.includes("rain") && <div className="absolute inset-0 opacity-70" style={{ backgroundImage: "radial-gradient(circle at 30% 40%, rgba(220,235,255,.35) 0 6px, transparent 9px), radial-gradient(circle at 70% 25%, rgba(220,235,255,.3) 0 10px, transparent 14px), radial-gradient(circle at 55% 70%, rgba(220,235,255,.25) 0 4px, transparent 7px)", backgroundSize: "310px 270px, 430px 380px, 190px 230px" }} />}
          {viewMode === "rear" && (
            <ParkingGuides
              dist={t.rearClearance}
              className="inset-x-0 bottom-2 mx-auto h-[34vh] w-[min(86vw,520px)]"
            />
          )}
          <TouchControls engine={engine} />
          <div className="absolute left-1/2 top-14 flex max-w-[82vw] -translate-x-1/2 flex-col items-center gap-1.5 text-center">
            {viewMode === "zoom" && (
              <button
                onClick={() => engine.setViewMode("normal")}
                className="pointer-events-auto rounded-full bg-cyan-400/90 px-3 py-1 text-xs font-bold text-slate-950 shadow-lg"
              >
                ZOOM 2.5× · Tap to exit
              </button>
            )}
            {viewMode === "parcel" && (
              <button
                onClick={() => engine.setViewMode("normal")}
                className="pointer-events-auto rounded-full bg-amber-300/95 px-3 py-1 text-xs font-bold text-slate-950 shadow-lg"
              >
                CARGO BAY · {cargo.loaded ? "LOADED" : "EMPTY"} · Tap to exit
              </button>
            )}
            {viewMode === "rear" && (
              <button
                onClick={() => engine.setViewMode("normal")}
                className="pointer-events-auto rounded-full bg-rose-500/95 px-3 py-1 text-xs font-bold text-white shadow-lg"
              >
                BACK CAMERA (REVERSE) · Tap to exit
              </button>
            )}
            <Alerts />
          </div>
          {settings.perf && (
            <div className="absolute left-3 top-24">
              <PerfOverlay />
            </div>
          )}
        </>
      ) : (
        <>
          {t.camera === "front camera" && viewMode === "normal" && weather.includes("rain") && <div className="absolute inset-0 opacity-70" style={{ backgroundImage: "radial-gradient(circle at 30% 40%, rgba(220,235,255,.35) 0 6px, transparent 9px), radial-gradient(circle at 70% 25%, rgba(220,235,255,.3) 0 10px, transparent 14px), radial-gradient(circle at 55% 70%, rgba(220,235,255,.25) 0 4px, transparent 7px)", backgroundSize: "310px 270px, 430px 380px, 190px 230px" }} />}
          {viewMode === "rear" && (
            <ParkingGuides
              dist={t.rearClearance}
              className="inset-x-0 bottom-0 mx-auto h-[36vh] w-[min(92vw,720px)]"
            />
          )}
          <div className="absolute left-4 top-4 hidden flex-col items-start gap-2 sm:flex">
            <MissionCard engine={engine} />
            {mode === "training" && (
              <Panel className="w-72">
                <Label>Training {Math.min(training, TRAINING.length)}/{TRAINING.length}</Label>
                {TRAINING.map((x, i) => (i >= training - 1 && i < training + 3 ? <div key={x} className={`text-sm ${i < training ? "text-emerald-300 line-through" : i === training ? "font-bold" : "text-slate-400"}`}>{i < training ? "✓" : "○"} {x}</div> : null))}
                {training >= TRAINING.length && <div className="mt-1 font-bold text-emerald-300">Certified operator ✓</div>}
              </Panel>
            )}
            {challenge && <Panel className="py-2 text-sm">Challenge: <b className={challenge.status === "won" ? "text-emerald-300" : challenge.status === "lost" ? "text-red-300" : "text-amber-300"}>{challenge.status.toUpperCase()}</b></Panel>}
          </div>

          <div className="absolute left-1/2 top-4 flex -translate-x-1/2 flex-col items-center gap-2">
            {t.destDist > 0 && (
              <div className="flex items-center gap-3 rounded-full bg-slate-950/78 px-4 py-2 ring-1 ring-white/10">
                <span className="inline-block text-xl text-cyan-300" style={{ transform: `rotate(${t.bearingRel}rad)` }}>▲</span>
                <span className="max-w-52 truncate text-sm font-semibold">{t.destination}</span>
                <span className="font-mono text-sm">{Math.round(t.destDist)} m</span>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {controls.botOff && (
                <div className="rounded-full bg-red-600 px-3 py-1 text-xs font-black uppercase tracking-wider text-white shadow-lg">
                  BOT OFF (E-Stop)
                </div>
              )}
              {controls.overrideActive && (
                <div className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg">
                  OVERRIDE ACTIVE
                </div>
              )}
              {viewMode === "zoom" && (
                <button
                  onClick={() => engine.setViewMode("normal")}
                  className="pointer-events-auto rounded-full bg-cyan-400 px-3 py-1 text-xs font-bold text-slate-950 shadow-lg"
                >
                  ZOOM 2.5× · ← / → to switch
                </button>
              )}
              {viewMode === "parcel" && (
                <button
                  onClick={() => engine.setViewMode("normal")}
                  className="pointer-events-auto rounded-full bg-amber-300 px-3 py-1 text-xs font-bold text-slate-950 shadow-lg"
                >
                  CARGO BAY · {cargo.loaded ? "LOADED" : "EMPTY"} · ← / → to switch
                </button>
              )}
              {viewMode === "rear" && (
                <button
                  onClick={() => engine.setViewMode("normal")}
                  className="pointer-events-auto rounded-full bg-rose-500 px-3 py-1 text-xs font-bold text-white shadow-lg"
                >
                  BACK CAMERA (REVERSE) · → to exit
                </button>
              )}
              {controls.speedCap < 4.49 && (
                <div className="rounded-full bg-slate-950/80 px-2.5 py-1 font-mono text-[11px] font-bold text-cyan-200 ring-1 ring-white/15">
                  Cap {controls.speedCap.toFixed(1)} m/s
                </div>
              )}
            </div>
            <Alerts />
          </div>

          <div className="absolute right-4 top-4 flex flex-col items-end gap-2">
            <div className="pointer-events-auto hidden h-48 w-48 overflow-hidden rounded-2xl ring-2 ring-white/15 sm:block" onClick={() => useUI.setState({ panel: "map" })}>
              {panel === "none" && <MapView engine={engine} range={110} />}
            </div>
            <div className="flex items-center gap-1.5">
              {controls.padConnected && (
                <div
                  title={controls.padName || "Xbox controller connected"}
                  className="flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 ring-1 ring-emerald-400/40"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Xbox
                </div>
              )}
              <div className="rounded-full bg-slate-950/75 px-3 py-1 text-xs capitalize">{time} · {weather} · {viewLabel}</div>
            </div>
            <div className="pointer-events-auto flex flex-wrap justify-end gap-1">
              <Btn className="bg-slate-950/75 text-xs" title="Controls help" aria-label="Toggle controls help" onClick={toggleHelp}>?</Btn>
              <Btn className="bg-slate-950/75 text-xs" title={`Toggle FPP multi-camera view (${keyName(k.fpp ?? "KeyP")})`} onClick={() => engine.toggleFpp()}>FPP ({keyName(k.fpp ?? "KeyP")})</Btn>
              <Btn className="bg-slate-950/75 text-xs" onClick={() => useUI.setState({ panel: "dashboard" })}>Dashboard ({keyName(k.dashboard)})</Btn>
              <Btn className="bg-slate-950/75 text-xs" onClick={() => engine.pause(true)}>❚❚</Btn>
            </div>
            {settings.perf && <PerfOverlay />}
          </div>

          <div className="absolute bottom-4 left-4">
            <Panel className="flex items-end gap-4 p-3 sm:gap-5 sm:p-4">
              <div>
                <div className="font-mono text-3xl font-black leading-none sm:text-4xl">{(Math.abs(t.speed) * 2.237).toFixed(1)}</div>
                <Label>mph · {Math.abs(t.speed).toFixed(1)} m/s</Label>
              </div>
              <div className="w-24 sm:w-32">
                <div className="flex justify-between text-xs font-bold"><span>{t.charging ? "⚡ Charging" : "Battery"}</span><span>{batt}%</span></div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/10"><div className={`h-full ${batt < 20 ? "bg-red-500" : batt < 45 ? "bg-amber-400" : "bg-emerald-400"} ${t.charging ? "animate-pulse" : ""}`} style={{ width: `${batt}%` }} /></div>
                <div className="mt-1 text-[10px] text-slate-400">Range ≈ {(t.range / 1000).toFixed(2)} km</div>
              </div>
              <div className="hidden text-xs sm:block">
                <div>Cargo: <b className={cargo.open ? "text-amber-300" : "text-emerald-300"}>{cargo.open ? "OPEN" : cargo.loaded ? "LOADED" : "EMPTY"} {cargo.locked ? "🔒" : "🔓"}</b></div>
                <div>State: <b className="capitalize">{t.state}</b></div>
                <div className="text-slate-400">{t.surface}</div>
              </div>
            </Panel>
          </div>

          <div className="absolute bottom-4 right-4 hidden flex-col items-end gap-2 sm:flex">
            {help && !(settings.hideKbHelpOnTouch && controls.isTouchDevice) && (
              <Panel className="text-xs leading-5">
                <b>W/S</b> drive · <b>A/D</b> turn · <b>Space</b> brake · <b>E</b> interact<br />
                <b>C</b> camera · <b>{keyName(k.fpp ?? "KeyP")}</b> FPP · <b>F</b> lights · <b>M</b> map · <b>Tab</b> dashboard<br />
                <b>Q</b> autonomy · <b>G</b> assist · <b>V</b> LiDAR · <b>R</b> reset
              </Panel>
            )}
            {t.atHub && Math.abs(t.speed) < 0.2 && (
              <div className="pointer-events-auto flex gap-1 rounded-xl bg-slate-950/78 p-1 ring-1 ring-emerald-400/40">
                <Btn className="text-xs" onClick={() => engine.swapBattery()}>⇄ Swap battery</Btn>
                <Btn className="text-xs" onClick={() => engine.maintenance()}>🛠 Maintenance check</Btn>
              </div>
            )}
            <div className="pointer-events-auto flex gap-1 rounded-xl bg-slate-950/78 p-1 ring-1 ring-white/10">
              {(["manual", "assisted", "autonomous"] as const).map((m) => <Btn key={m} tone={t.mode === m ? "active" : "ghost"} className="text-xs capitalize" onClick={() => engine.setDriveMode(m)}>{m}</Btn>)}
            </div>
          </div>
        </>
      )}

      {t.prompt && !result && panel === "none" && (
        <div className={`absolute left-1/2 -translate-x-1/2 ${touchMode ? "bottom-24 z-20" : fpp ? "bottom-8" : "bottom-32"}`}>
          <button onClick={() => engine.interact()} className={`pointer-events-auto flex items-center gap-3 whitespace-nowrap rounded-full bg-slate-950/85 py-2 pl-2 pr-5 text-sm font-bold ring-1 ring-pink-400/60 ${touchMode ? "min-h-[44px]" : ""}`}>
            <kbd className="rounded-full bg-pink-500 px-3 py-1">{interactBadge}</kbd>{t.prompt}
          </button>
        </div>
      )}

      {result && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/40 p-3">
          <Panel className="pointer-events-auto max-h-[92vh] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto text-center">
            <Label>Delivery completed</Label>
            <div className="my-2 text-4xl text-amber-300">{"★".repeat(Math.round(result.rating))}<span className="text-white/20">{"★".repeat(5 - Math.round(result.rating))}</span></div>
            <div className="font-bold">{result.restaurant} → {result.customer}</div>
            <div className="mt-3 grid grid-cols-2 gap-y-1 text-left text-sm">
              <span className="text-slate-400">Rating</span><span className="text-right">{result.rating} / 5</span>
              <span className="text-slate-400">Time</span><span className="text-right">{fmtTime(result.time)} {result.onTime ? "(on time)" : "(late)"}</span>
              <span className="text-slate-400">Food condition</span><span className="text-right">{result.condition}%</span>
              <span className="text-slate-400">Collisions</span><span className="text-right">{result.collisions}</span>
              <span className="text-slate-400">Fee + tip</span><span className="text-right font-bold text-emerald-300">${result.pay.toFixed(2)} + ${result.tip.toFixed(2)}</span>
            </div>
            <ResultRankStrip engine={engine} />
            <div className="mt-4 flex gap-2">
              <Btn tone="primary" className="flex-1" onClick={() => { useUI.setState({ result: null }); engine.offer(); }}>Next order</Btn>
              <Btn onClick={() => { useUI.setState({ result: null }); engine.navigateTo(engine.hub.x, engine.hub.z); }}>Return to hub</Btn>
              <Btn onClick={() => useUI.setState({ result: null })}>Close</Btn>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
