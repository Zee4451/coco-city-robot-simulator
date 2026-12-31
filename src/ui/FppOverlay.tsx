import { useEffect, useState, type CSSProperties } from "react";
import type { Engine } from "../engine/engine";
import { getFppLayout, type FppRect } from "../engine/fppLayout";
import { useUI } from "../engine/store";
import { cn } from "../utils/cn";
import { Btn, keyName } from "./common";

const BEZEL_COLOR = "#0a0e16";
const DETECT_RANGE_M = 5.5;
const CRITICAL_RANGE_M = 2.2;

const rectStyle = (r: FppRect): CSSProperties => ({
  left: `${r.x * 100}%`,
  top: `${r.y * 100}%`,
  width: `${r.w * 100}%`,
  height: `${r.h * 100}%`,
});

function CameraFrame({
  rect,
  label,
  highlight = false,
  labelOffsetClass = "left-3 top-3",
}: {
  rect: FppRect;
  label: string;
  highlight?: boolean;
  labelOffsetClass?: string;
}) {
  return (
    <div className="pointer-events-none absolute overflow-hidden" style={rectStyle(rect)}>
      <div
        className={cn(
          "absolute inset-[2px] rounded-2xl",
          highlight ? "border-2 border-white/38" : "border border-white/20",
        )}
        style={{ boxShadow: `0 0 0 28px ${BEZEL_COLOR}` }}
      />
      <div
        className={cn(
          "absolute flex items-center gap-1.5 rounded-full bg-slate-950/70 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-100 ring-1 ring-white/15 backdrop-blur-sm sm:px-2.5 sm:text-[10px] sm:tracking-[0.14em]",
          labelOffsetClass,
        )}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", highlight ? "bg-cyan-300" : "bg-emerald-400/90")} />
        {label}
      </div>
    </div>
  );
}

export function FppOverlay({ engine }: { engine: Engine }) {
  const t = useUI((s) => s.tel);
  const k = useUI((s) => s.settings.keys);
  const weather = useUI((s) => s.weather);
  const controls = useUI((s) => s.controls);
  const [vp, setVp] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1280,
    h: typeof window !== "undefined" ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  const layout = getFppLayout(vp.w, vp.h);
  const isPortrait = vp.h > vp.w;
  const speedKmh = Math.abs(t?.speed ?? 0) * 3.6;
  const compactLandscape = !isPortrait && vp.w < 960;

  const nearestDet = (t?.detections ?? []).reduce<{ kind: string; d: number; a: number } | null>(
    (best, det) => (det && det.d <= DETECT_RANGE_M && (!best || det.d < best.d) ? det : best),
    null,
  );
  const frontHit =
    typeof t?.frontClearance === "number" &&
    Number.isFinite(t.frontClearance) &&
    t.frontClearance <= DETECT_RANGE_M
      ? t.frontClearance
      : null;

  const hasDetection = nearestDet !== null || frontHit !== null;
  const closestDist =
    nearestDet && frontHit !== null
      ? Math.min(nearestDet.d, frontHit)
      : nearestDet
        ? nearestDet.d
        : frontHit;
  const isCritical = closestDist !== null && closestDist < CRITICAL_RANGE_M;
  const detectDetail = nearestDet
    ? `${nearestDet.kind} · ${nearestDet.d.toFixed(1)}m`
    : frontHit !== null
      ? `front · ${frontHit.toFixed(1)}m`
      : "No nearby obstacle";

  const fppKey = keyName(k.fpp ?? "KeyP");
  const dashKey = keyName(k.dashboard);

  const speedBar = (
    <div
      className={cn(
        "flex items-center justify-between gap-2 rounded-xl bg-[#0a0e16]/85 shadow-lg shadow-black/50 ring-1 ring-white/15 backdrop-blur-md",
        compactLandscape ? "px-2.5 py-1.5" : "gap-3 px-3.5 py-2.5",
      )}
    >
      <div className="flex shrink-0 items-baseline gap-1">
        <span
          className={cn(
            "font-mono font-black leading-none tabular-nums text-white",
            compactLandscape ? "text-xl" : "text-2xl sm:text-3xl",
          )}
        >
          {speedKmh.toFixed(1)}
        </span>
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          km/h
        </span>
      </div>

      <div className="h-6 w-px shrink-0 bg-white/15" />

      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
        <span className="relative flex h-2.5 w-2.5 shrink-0">
          {hasDetection && (
            <span
              className={cn(
                "absolute inline-flex h-full w-full animate-ping rounded-full opacity-75",
                isCritical ? "bg-red-400" : "bg-amber-400",
              )}
            />
          )}
          <span
            className={cn(
              "relative inline-flex h-2.5 w-2.5 rounded-full",
              hasDetection
                ? isCritical
                  ? "bg-red-500"
                  : "bg-amber-400"
                : "bg-emerald-400",
            )}
          />
        </span>
        <div className="min-w-0 text-right leading-tight">
          <div
            className={cn(
              "truncate font-bold",
              compactLandscape ? "text-[11px]" : "text-xs",
              hasDetection
                ? isCritical
                  ? "text-red-300"
                  : "text-amber-300"
                : "text-emerald-300",
            )}
          >
            {hasDetection ? "Object detected" : "Clear"}
          </div>
          <div className="truncate text-[10px] capitalize text-slate-400">
            {detectDetail}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden select-none text-white">
      {weather.includes("rain") && (
        <div
          className="absolute inset-0 opacity-45"
          style={{
            backgroundImage:
              "radial-gradient(circle at 28% 36%, rgba(220,235,255,.32) 0 5px, transparent 8px), radial-gradient(circle at 72% 24%, rgba(220,235,255,.26) 0 8px, transparent 12px), radial-gradient(circle at 52% 68%, rgba(220,235,255,.22) 0 4px, transparent 7px)",
            backgroundSize: "300px 260px, 420px 360px, 190px 220px",
          }}
        />
      )}

      {/* Main 3-panel bezel frames */}
      <CameraFrame
        rect={layout.left}
        label={isPortrait ? "Left" : "Left Camera"}
        labelOffsetClass={
          isPortrait
            ? "left-2 top-2"
            : controls.touchActive
              ? "left-3 top-12"
              : "left-3 top-3"
        }
      />
      <CameraFrame
        rect={layout.center}
        label={isPortrait ? "Center" : "Center Camera"}
        highlight
        labelOffsetClass={controls.touchActive && isPortrait ? "left-3 top-12" : "left-3 top-3"}
      />
      <CameraFrame
        rect={layout.right}
        label={isPortrait ? "Right" : "Right Camera"}
        labelOffsetClass={
          isPortrait
            ? "left-2 top-2"
            : controls.touchActive
              ? "left-3 top-[38%]"
              : compactLandscape
                ? "left-2.5 bottom-[54px]"
                : "left-3 bottom-[72px]"
        }
      />

      {/* Outer drop shadow for the floating Back Camera PiP */}
      <div
        className="pointer-events-none absolute rounded-2xl"
        style={{
          ...rectStyle(layout.back),
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.7), 0 2px 8px rgba(0, 0, 0, 0.55)",
        }}
      />

      {/* Floating Back Camera PiP bezel + rounded corner mask */}
      <div className="pointer-events-none absolute overflow-hidden" style={rectStyle(layout.back)}>
        <div
          className="absolute inset-0 rounded-2xl border-[2px] border-[#0a0e16]"
          style={{
            boxShadow: `inset 0 0 0 1px rgba(255, 255, 255, 0.32), 0 0 0 28px ${BEZEL_COLOR}`,
          }}
        />
        <div className="absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-slate-950/75 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-100 ring-1 ring-white/15 backdrop-blur-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
          {isPortrait ? "Back" : "Back Camera"}
        </div>
      </div>

      {/* Status chips inside FPP when BOT OFF / OVERRIDE active */}
      {(controls.botOff || controls.overrideActive) && (
        <div
          className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5"
          style={{ top: isPortrait ? "44%" : "auto", bottom: isPortrait ? "auto" : "12px" }}
        >
          {controls.botOff && (
            <span className="rounded-full bg-red-600/95 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white shadow-lg">
              BOT OFF
            </span>
          )}
          {controls.overrideActive && (
            <span className="rounded-full bg-amber-400/95 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950 shadow-lg">
              OVERRIDE
            </span>
          )}
        </div>
      )}

      {/* Upper-right action bar (desktop / non-touch only; TouchControls supplies its own top bar) */}
      {!controls.touchActive && (
        <div
          className="pointer-events-none absolute right-0 top-0 flex items-center justify-end gap-1.5 px-2 sm:px-3"
          style={{
            width: isPortrait ? "100%" : `${layout.right.w * 100}%`,
            height: `${layout.back.y * 100}%`,
          }}
        >
          <Btn
            tone="active"
            className="pointer-events-auto whitespace-nowrap px-2.5 py-1 text-xs font-bold shadow-lg shadow-cyan-500/20"
            title={`Exit FPP view (${fppKey})`}
            onClick={() => engine.toggleFpp()}
          >
            TPP ({fppKey})
          </Btn>
          <Btn
            className="pointer-events-auto whitespace-nowrap bg-slate-950/80 px-2.5 py-1 text-xs ring-1 ring-white/15 backdrop-blur-sm"
            title={`Operations dashboard (${dashKey})`}
            onClick={() => useUI.setState({ panel: "dashboard" })}
          >
            Dashboard
          </Btn>
          <Btn
            className="pointer-events-auto whitespace-nowrap bg-slate-950/80 px-2 py-1 text-xs ring-1 ring-white/15 backdrop-blur-sm"
            title="Pause"
            aria-label="Pause"
            onClick={() => engine.pause(true)}
          >
            ❚❚
          </Btn>
        </div>
      )}

      {/* Speed meter + Object detected bar */}
      {isPortrait ? (
        <div
          className="pointer-events-none absolute inset-x-0 px-3"
          style={{
            top: controls.touchActive ? "calc(50% - 58px)" : "85%",
          }}
        >
          {speedBar}
        </div>
      ) : (
        !controls.touchActive && (
          <div
            className={cn(
              "pointer-events-none absolute bottom-3",
              compactLandscape ? "px-2" : "px-3",
            )}
            style={{
              left: `${layout.right.x * 100}%`,
              width: `${layout.right.w * 100}%`,
            }}
          >
            {speedBar}
          </div>
        )
      )}

      {/* Bottom dark bezel strip in portrait so lower 16% frames cleanly */}
      {isPortrait && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0"
          style={{ top: "84%", backgroundColor: BEZEL_COLOR }}
        />
      )}
    </div>
  );
}
