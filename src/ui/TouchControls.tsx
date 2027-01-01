import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Engine } from "../engine/engine";
import { useUI } from "../engine/store";
import { cn } from "../utils/cn";
import { MissionCard } from "./Hud";

function cycleCamera() {
  const code = useUI.getState().settings.keys.camera || "KeyC";
  window.dispatchEvent(new KeyboardEvent("keydown", { code }));
  window.dispatchEvent(new KeyboardEvent("keyup", { code }));
}

function Joystick({
  axis,
  label,
  hintA,
  hintB,
  onChange,
  accentClass = "bg-cyan-400/80",
}: {
  axis: "y" | "x";
  label: string;
  hintA: string;
  hintB: string;
  onChange: (value: number) => void;
  accentClass?: string;
}) {
  const padRef = useRef<HTMLDivElement>(null);
  const pointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState(0); // -1..1 visual offset

  const emitFromEvent = (e: ReactPointerEvent<HTMLDivElement>) => {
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
    // Y axis: up (-offset) => positive forward throttle (+1)
    onChange(axis === "y" ? -clamped : clamped);
  };

  const reset = () => {
    pointerId.current = null;
    setKnob(0);
    onChange(0);
  };

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (pointerId.current !== null) return;
    pointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    emitFromEvent(e);
  };

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerId.current !== e.pointerId) return;
    e.stopPropagation();
    emitFromEvent(e);
  };

  const onUpOrCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerId.current !== e.pointerId) return;
    e.stopPropagation();
    reset();
  };

  const offsetPx = knob * 34;

  return (
    <div
      ref={padRef}
      role="slider"
      aria-label={label}
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={Number((axis === "y" ? -knob : knob).toFixed(2))}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUpOrCancel}
      onPointerCancel={onUpOrCancel}
      className="pointer-events-auto relative flex h-[116px] w-[116px] touch-none select-none items-center justify-center rounded-full bg-slate-950/60 ring-2 ring-white/20 backdrop-blur-md"
    >
      {/* Track guide */}
      <div
        className={cn(
          "pointer-events-none absolute rounded-full bg-white/10",
          axis === "y" ? "h-[78%] w-3" : "h-3 w-[78%]",
        )}
      />
      {/* Directional hints */}
      <span
        className={cn(
          "pointer-events-none absolute text-[9px] font-bold uppercase tracking-wider text-slate-300/80",
          axis === "y" ? "top-2" : "left-2.5",
        )}
      >
        {hintA}
      </span>
      <span
        className={cn(
          "pointer-events-none absolute text-[9px] font-bold uppercase tracking-wider text-slate-300/80",
          axis === "y" ? "bottom-2" : "right-2.5",
        )}
      >
        {hintB}
      </span>
      {/* Thumb knob */}
      <div
        className={cn(
          "pointer-events-none flex h-12 w-12 items-center justify-center rounded-full shadow-lg shadow-black/60 ring-2 ring-white/40 transition-transform",
          knob === 0 ? "duration-100" : "duration-0",
          accentClass,
        )}
        style={{
          transform:
            axis === "y" ? `translateY(${offsetPx}px)` : `translateX(${offsetPx}px)`,
        }}
      >
        <span className="h-3 w-3 rounded-full bg-white/80" />
      </div>
    </div>
  );
}

export function TouchControls({ engine }: { engine: Engine }) {
  const t = useUI((s) => s.tel);
  const cargo = useUI((s) => s.cargo);
  const mission = useUI((s) => s.mission);
  const fpp = useUI((s) => s.fpp);
  const panel = useUI((s) => s.panel);
  const controls = useUI((s) => s.controls);
  const settings = useUI((s) => s.settings);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [missionOpen, setMissionOpen] = useState(false);
  const [steerBtn, setSteerBtn] = useState<-1 | 0 | 1>(0);

  // Reset active touch axes cleanly on unmount / panel open so nothing gets stuck.
  useEffect(() => {
    return () => {
      engine.setTouchThrottle(0);
      engine.setTouchSteer(0);
      engine.setTouchOverride(false);
    };
  }, [engine]);

  useEffect(() => {
    if (panel !== "none") {
      engine.setTouchThrottle(0);
      engine.setTouchSteer(0);
      engine.setTouchOverride(false);
      setSteerBtn(0);
    }
  }, [panel, engine]);

  if (!t || panel !== "none") return null;

  const speedKmh = (Math.abs(t.speed) * 3.6).toFixed(1);
  const batt = Math.round(t.battery * 100);
  const scale = Math.max(0.8, Math.min(1.3, settings.touchScale ?? 1));
  const opacity = Math.max(0.3, Math.min(1, settings.touchOpacity ?? 0.85));
  const viewMode = controls.viewMode ?? (controls.parcelCam ? "parcel" : "normal");

  const tap = (fn: () => void, ms = 14) => {
    engine.haptic(ms);
    fn();
  };

  const setBtnSteer = (dir: -1 | 0 | 1) => {
    setSteerBtn(dir);
    // Engine yaw convention: +1 = turn left, -1 = turn right.
    engine.setTouchSteer(-dir);
  };

  const chipBtn = cn(
    "pointer-events-auto flex touch-none select-none items-center justify-center rounded-xl bg-slate-950/75 text-xs font-bold text-slate-100 ring-1 ring-white/18 backdrop-blur-md active:scale-95",
    fpp
      ? "h-8 min-h-[32px] min-w-[32px] px-2 py-0 text-[11px] [@media(pointer:coarse)]:min-h-[32px]"
      : "min-h-[34px] min-w-[34px] px-2 [@media(pointer:coarse)]:min-h-[34px] sm:min-h-[38px] sm:min-w-[38px] sm:px-2.5",
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none overflow-hidden text-white">
      {/* Slim top mobile utility bar */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 px-2 pt-1"
        style={{
          paddingTop: "max(0.25rem, env(safe-area-inset-top))",
          paddingLeft: "max(0.5rem, env(safe-area-inset-left))",
          paddingRight: "max(0.5rem, env(safe-area-inset-right))",
        }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="flex shrink-0 items-center gap-2 rounded-full bg-slate-950/75 px-3 py-1.5 font-mono text-[11px] font-bold ring-1 ring-white/15 backdrop-blur-md">
            <span>{speedKmh} <span className="font-sans text-[10px] text-slate-400">km/h</span></span>
            <span className="text-white/20">|</span>
            <span className={batt < 20 ? "text-red-300" : batt < 45 ? "text-amber-300" : "text-emerald-300"}>{batt}%</span>
            {controls.botOff && (
              <span className="rounded bg-red-600 px-1.5 py-px font-sans text-[9px] text-white">OFF</span>
            )}
            {controls.overrideActive && (
              <span className="rounded bg-amber-400 px-1.5 py-px font-sans text-[9px] text-slate-950">OVR</span>
            )}
            {viewMode !== "normal" && (
              <button
                onClick={() => tap(() => engine.setViewMode("normal"))}
                className={cn(
                  "pointer-events-auto rounded px-1.5 py-px font-sans text-[9px] font-black uppercase",
                  viewMode === "rear"
                    ? "bg-rose-500 text-white"
                    : viewMode === "parcel"
                      ? "bg-amber-300 text-slate-950"
                      : "bg-cyan-400 text-slate-950",
                )}
              >
                {viewMode === "zoom" ? "ZOOM" : viewMode === "parcel" ? "CARGO" : "BACK"}
              </button>
            )}
          </div>
          {mission && (
            <button
              onClick={() => tap(() => setMissionOpen((v) => !v))}
              className={cn(
                chipBtn,
                "max-w-[140px] truncate rounded-full px-2.5 py-1 text-[11px]",
                missionOpen && "bg-pink-500/80 ring-pink-300/60",
              )}
            >
              {mission.stage === "offer" ? "New Order" : "Mission"}
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            className={cn(chipBtn, fpp && "bg-cyan-400 text-slate-950 ring-cyan-200/70")}
            onClick={() => tap(() => engine.toggleFpp())}
            aria-label={fpp ? "Switch to TPP view" : "Switch to FPP view"}
          >
            {fpp ? "TPP" : "FPP"}
          </button>
          <button
            className={cn(chipBtn, controls.lightsOn && "bg-amber-400/25 text-amber-200 ring-amber-300/50")}
            onClick={() => tap(() => engine.setLights(!controls.lightsOn))}
            aria-label="Toggle lights"
            title="Lights"
          >
            💡
          </button>
          <button
            className={cn(chipBtn, t.mode === "autonomous" && "bg-cyan-400 text-slate-950 ring-cyan-200/70")}
            onClick={() =>
              tap(() => engine.setDriveMode(t.mode === "autonomous" ? "manual" : "autonomous"))
            }
            aria-label="Toggle autopilot"
          >
            Auto
          </button>
          <button
            className={cn(chipBtn, drawerOpen && "bg-white/25 ring-white/40")}
            onClick={() => tap(() => setDrawerOpen((v) => !v))}
            aria-label="Bot controls menu"
          >
            ···
          </button>
          <button
            className={chipBtn}
            onClick={() => tap(() => engine.pause(true))}
            aria-label="Pause"
          >
            ❚❚
          </button>
        </div>
      </div>

      {/* Collapsible Mission popover */}
      {missionOpen && mission && (
        <div
          className="pointer-events-auto absolute left-3 top-14 z-20 max-h-[65vh] overflow-y-auto"
          style={{ top: "calc(max(0.5rem, env(safe-area-inset-top)) + 44px)" }}
        >
          <MissionCard engine={engine} />
        </div>
      )}

      {/* Collapsible Bot controls drawer */}
      {drawerOpen && (
        <div
          className="pointer-events-auto absolute right-3 z-20 flex flex-wrap justify-end gap-1.5 rounded-2xl bg-slate-950/88 p-2 ring-1 ring-white/18 backdrop-blur-md"
          style={{
            top: "calc(max(0.5rem, env(safe-area-inset-top)) + 44px)",
            maxWidth: "min(92vw, 360px)",
          }}
        >
          <button
            className={cn(chipBtn, cargo.open && "bg-amber-400/25 text-amber-200 ring-amber-300/50")}
            onClick={() => tap(() => engine.toggleLid())}
          >
            {cargo.open ? "Close Lid" : "Open Lid"}
          </button>
          <button
            className={cn(chipBtn, viewMode === "parcel" && "bg-amber-300 text-slate-950")}
            onClick={() => tap(() => engine.setViewMode(viewMode === "parcel" ? "normal" : "parcel"))}
          >
            Parcel
          </button>
          <button
            className={cn(chipBtn, viewMode === "rear" && "bg-rose-500 text-white")}
            onClick={() => tap(() => engine.setViewMode(viewMode === "rear" ? "normal" : "rear"))}
          >
            Back
          </button>
          <button className={chipBtn} onClick={() => tap(() => engine.zoomBy(-0.25))}>
            Zoom +
          </button>
          <button className={chipBtn} onClick={() => tap(() => engine.zoomBy(0.25))}>
            Zoom −
          </button>
          <button className={chipBtn} onClick={() => tap(cycleCamera)}>
            Cam
          </button>
          <button className={chipBtn} onClick={() => tap(() => useUI.setState({ panel: "map" }))}>
            Map
          </button>
          <button
            className={chipBtn}
            onClick={() => tap(() => useUI.setState({ panel: "dashboard" }))}
          >
            Ops
          </button>
          <button className={chipBtn} onClick={() => tap(() => engine.toggleLidar())}>
            LiDAR
          </button>
        </div>
      )}

      {/* Bottom-left thumb cluster: Horn stacked above Speed Cap + Vertical Throttle Joystick */}
      <div
        className="pointer-events-none absolute bottom-0 left-0 flex flex-col items-start gap-1.5"
        style={{
          paddingLeft: "max(0.625rem, env(safe-area-inset-left))",
          paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))",
          opacity,
          transform: `scale(${scale})`,
          transformOrigin: "bottom left",
        }}
      >
        <button
          onClick={() => tap(() => engine.triggerHorn(), 25)}
          aria-label="Horn"
          className="pointer-events-auto flex h-9 items-center gap-1 rounded-full bg-amber-500/25 px-3 text-[11px] font-bold text-amber-200 ring-1 ring-amber-300/45 backdrop-blur-md active:scale-95 active:bg-amber-400/50"
        >
          📣 Horn
        </button>

        <div className="flex items-center gap-1">
          <button
            onClick={() => tap(() => engine.adjustSpeedCap(-0.5), 10)}
            aria-label="Decrease speed cap"
            className="pointer-events-auto flex h-9 w-9 touch-none items-center justify-center rounded-full bg-slate-950/75 text-base font-black ring-1 ring-white/20 backdrop-blur-md active:scale-95"
          >
            −
          </button>
          <div className="rounded-full bg-slate-950/75 px-2 py-1 font-mono text-[10px] font-bold text-slate-200 ring-1 ring-white/15 backdrop-blur-md">
            {controls.speedCap.toFixed(1)} m/s
          </div>
          <button
            onClick={() => tap(() => engine.adjustSpeedCap(0.5), 10)}
            aria-label="Increase speed cap"
            className="pointer-events-auto flex h-9 w-9 touch-none items-center justify-center rounded-full bg-slate-950/75 text-base font-black ring-1 ring-white/20 backdrop-blur-md active:scale-95"
          >
            +
          </button>
        </div>

        <Joystick
          axis="y"
          label="Throttle and reverse"
          hintA="▲"
          hintB="▼"
          accentClass="bg-emerald-400/85"
          onChange={(v) => engine.setTouchThrottle(v)}
        />
      </div>

      {/* Bottom-right thumb cluster: Override, Bot Off/On E-Stop, Steering Joystick or Buttons */}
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
        <div className="flex items-center gap-1.5">
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              engine.haptic(18);
              engine.setTouchOverride(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              engine.setTouchOverride(false);
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              engine.setTouchOverride(false);
            }}
            onPointerLeave={() => {
              if (controls.overrideActive) engine.setTouchOverride(false);
            }}
            aria-label="Hold to override"
            className={cn(
              "pointer-events-auto flex h-10 min-w-[68px] touch-none items-center justify-center rounded-full px-2.5 text-[11px] font-black uppercase tracking-wider ring-2 backdrop-blur-md transition active:scale-95",
              controls.overrideActive
                ? "bg-amber-400 text-slate-950 ring-amber-200 shadow-lg shadow-amber-500/40"
                : "bg-amber-500/25 text-amber-200 ring-amber-300/50",
            )}
          >
            A · OVR
          </button>

          <button
            onClick={() => tap(() => engine.toggleBotOff(), 30)}
            aria-label={controls.botOff ? "Turn bot back on" : "Emergency stop bot off"}
            className={cn(
              "pointer-events-auto flex h-10 min-w-[58px] touch-none items-center justify-center rounded-full px-2.5 text-[11px] font-black uppercase tracking-wider ring-2 backdrop-blur-md transition active:scale-95",
              controls.botOff
                ? "animate-pulse bg-red-600 text-white ring-red-200 shadow-lg shadow-red-600/50"
                : "bg-red-500/25 text-red-200 ring-red-400/50",
            )}
          >
            {controls.botOff ? "ON" : "OFF"}
          </button>
        </div>

        {settings.touchSteerStyle === "buttons" ? (
          <div className="flex items-center gap-2">
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                engine.haptic(10);
                setBtnSteer(-1);
              }}
              onPointerUp={(e) => { e.stopPropagation(); setBtnSteer(0); }}
              onPointerCancel={(e) => { e.stopPropagation(); setBtnSteer(0); }}
              aria-label="Steer left"
              className={cn(
                "pointer-events-auto flex h-[76px] w-[66px] touch-none items-center justify-center rounded-2xl text-2xl font-black ring-2 backdrop-blur-md",
                steerBtn === -1
                  ? "bg-cyan-400 text-slate-950 ring-cyan-200"
                  : "bg-slate-950/65 text-white ring-white/20",
              )}
            >
              ◀
            </button>
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                engine.haptic(10);
                setBtnSteer(1);
              }}
              onPointerUp={(e) => { e.stopPropagation(); setBtnSteer(0); }}
              onPointerCancel={(e) => { e.stopPropagation(); setBtnSteer(0); }}
              aria-label="Steer right"
              className={cn(
                "pointer-events-auto flex h-[76px] w-[66px] touch-none items-center justify-center rounded-2xl text-2xl font-black ring-2 backdrop-blur-md",
                steerBtn === 1
                  ? "bg-cyan-400 text-slate-950 ring-cyan-200"
                  : "bg-slate-950/65 text-white ring-white/20",
              )}
            >
              ▶
            </button>
          </div>
        ) : (
          <Joystick
            axis="x"
            label="Steering"
            hintA="◀"
            hintB="▶"
            accentClass="bg-cyan-400/85"
            onChange={(w) => engine.setTouchSteer(-w)}
          />
        )}
      </div>
    </div>
  );
}
