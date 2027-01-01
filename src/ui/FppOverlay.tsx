import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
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

export function ParkingGuides({ dist, className = "" }: { dist?: number; className?: string }) {
  const valid = typeof dist === "number" && Number.isFinite(dist);
  const danger = valid && dist < 0.8;
  const warn = valid && dist >= 0.8 && dist <= 1.5;
  const showDist = valid && dist < 12;

  return (
    <div className={cn("pointer-events-none absolute", className)}>
      <svg
        viewBox="0 0 400 180"
        preserveAspectRatio="none"
        className="h-full w-full opacity-85 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]"
      >
        {/* Subtle centerline tick */}
        <line x1="200" y1="54" x2="200" y2="174" stroke="rgba(255,255,255,0.28)" strokeWidth="2" strokeDasharray="6 8" />

        {/* Far zone (> 1.5 m) - green */}
        <line x1="115" y1="52" x2="90" y2="96" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="285" y1="52" x2="310" y2="96" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="115" y1="52" x2="285" y2="52" stroke="#34d399" strokeWidth="2.5" strokeDasharray="10 8" />

        {/* Mid zone (0.8..1.5 m) - amber */}
        <line x1="90" y1="96" x2="62" y2="138" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" />
        <line x1="310" y1="96" x2="338" y2="138" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" />
        <line x1="90" y1="96" x2="310" y2="96" stroke="#fbbf24" strokeWidth="3" strokeDasharray="12 6" />

        {/* Near danger zone (< 0.8 m) - red */}
        <line x1="62" y1="138" x2="34" y2="175" stroke="#f87171" strokeWidth="5" strokeLinecap="round" />
        <line x1="338" y1="138" x2="366" y2="175" stroke="#f87171" strokeWidth="5" strokeLinecap="round" />
        <line x1="62" y1="138" x2="338" y2="138" stroke="#f87171" strokeWidth="3.5" />
      </svg>

      <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold shadow-lg ring-1 backdrop-blur-sm",
            danger
              ? "animate-pulse bg-red-600/95 text-white ring-red-200/70"
              : warn
                ? "bg-amber-400/95 text-slate-950 ring-amber-200/70"
                : "bg-slate-950/80 text-emerald-300 ring-emerald-400/35",
          )}
        >
          {danger ? `STOP · ${dist!.toFixed(1)} m` : showDist ? `Rear: ${dist!.toFixed(1)} m` : "Rear: Clear"}
        </span>
      </div>
    </div>
  );
}

function CameraFrame({
  rect,
  label,
  highlight = false,
  borderClass,
  dotClass,
  labelOffsetClass = "left-3 top-3",
  badgeExtra,
}: {
  rect: FppRect;
  label: string;
  highlight?: boolean;
  borderClass?: string;
  dotClass?: string;
  labelOffsetClass?: string;
  badgeExtra?: ReactNode;
}) {
  return (
    <div className="pointer-events-none absolute overflow-hidden" style={rectStyle(rect)}>
      <div
        className={cn(
          "absolute inset-[2px] rounded-2xl",
          borderClass ?? (highlight ? "border-2 border-white/38" : "border border-white/20"),
        )}
        style={{ boxShadow: `0 0 0 28px ${BEZEL_COLOR}` }}
      />
      <div className={cn("absolute flex flex-wrap items-center gap-1.5", labelOffsetClass)}>
        <div className="flex items-center gap-1.5 rounded-full bg-slate-950/75 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-100 ring-1 ring-white/15 backdrop-blur-sm sm:px-2.5 sm:text-[10px] sm:tracking-[0.14em]">
          <span className={cn("h-1.5 w-1.5 rounded-full", dotClass ?? (highlight ? "bg-cyan-300" : "bg-emerald-400/90"))} />
          {label}
        </div>
        {badgeExtra}
      </div>
    </div>
  );
}

export function FppOverlay({ engine }: { engine: Engine }) {
  const t = useUI((s) => s.tel);
  const cargo = useUI((s) => s.cargo);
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
  const viewMode = controls.viewMode ?? (controls.parcelCam ? "parcel" : "normal");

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

  const centerLabel =
    viewMode === "parcel"
      ? isPortrait ? "Cargo Bay" : "Cargo Bay · Interior"
      : viewMode === "rear"
        ? isPortrait ? "Back (Reverse)" : "Back Camera (Reverse)"
        : isPortrait ? "Center" : "Center Camera";

  const centerDot =
    viewMode === "rear"
      ? "bg-rose-400"
      : viewMode === "parcel"
        ? "bg-amber-300"
        : "bg-cyan-300";

  const centerBorder =
    viewMode === "rear"
      ? "border-2 border-rose-400/65"
      : viewMode === "parcel"
        ? "border-2 border-amber-300/55"
        : viewMode === "zoom"
          ? "border-2 border-cyan-300/65"
          : "border-2 border-white/38";

  const centerExtra =
    viewMode === "zoom" ? (
      <span className="rounded-full bg-cyan-400/90 px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-slate-950 shadow-sm sm:text-[10px]">
        ZOOM 2.5×
      </span>
    ) : viewMode === "parcel" ? (
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider shadow-sm sm:text-[10px]",
          cargo.loaded
            ? "bg-emerald-400/90 text-slate-950"
            : "bg-slate-800/90 text-slate-300 ring-1 ring-white/20",
        )}
      >
        {cargo.loaded ? "Loaded" : "Empty"}
      </span>
    ) : null;

  const pipLabel = viewMode === "rear" ? (isPortrait ? "Front" : "Front Camera") : isPortrait ? "Back" : "Back Camera";
  const pipDot = viewMode === "rear" ? "bg-cyan-300" : "bg-rose-400";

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
        label={centerLabel}
        highlight
        borderClass={centerBorder}
        dotClass={centerDot}
        badgeExtra={centerExtra}
        labelOffsetClass={controls.touchActive && isPortrait ? "left-3 top-12 max-w-[56vw]" : "left-3 top-3"}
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

      {/* Subtle crosshair inside Center pane when optical Traffic-Light Zoom is active */}
      {viewMode === "zoom" && (
        <div
          className="pointer-events-none absolute flex items-center justify-center"
          style={rectStyle(layout.center)}
        >
          <div className="relative h-7 w-7 opacity-60">
            <span className="absolute left-1/2 top-0 h-2 w-px -translate-x-1/2 bg-cyan-300" />
            <span className="absolute bottom-0 left-1/2 h-2 w-px -translate-x-1/2 bg-cyan-300" />
            <span className="absolute left-0 top-1/2 h-px w-2 -translate-y-1/2 bg-cyan-300" />
            <span className="absolute right-0 top-1/2 h-px w-2 -translate-y-1/2 bg-cyan-300" />
            <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-200" />
          </div>
        </div>
      )}

      {/* Reverse parking guide lines inside Center pane when Back Camera is swapped in */}
      {viewMode === "rear" && (
        <div className="pointer-events-none absolute overflow-hidden" style={rectStyle(layout.center)}>
          <ParkingGuides
            dist={t?.rearClearance}
            className={cn(
              "inset-x-4",
              isPortrait
                ? controls.touchActive ? "bottom-14 h-[38%]" : "bottom-2 h-[42%]"
                : "bottom-2 h-[34%]",
            )}
          />
        </div>
      )}

      {/* Outer drop shadow for the floating PiP (Back or Front when reversed) */}
      <div
        className="pointer-events-none absolute rounded-2xl"
        style={{
          ...rectStyle(layout.back),
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.7), 0 2px 8px rgba(0, 0, 0, 0.55)",
        }}
      />

      {/* Floating PiP bezel + rounded corner mask */}
      <div className="pointer-events-none absolute overflow-hidden" style={rectStyle(layout.back)}>
        <div
          className="absolute inset-0 rounded-2xl border-[2px] border-[#0a0e16]"
          style={{
            boxShadow: `inset 0 0 0 1px rgba(255, 255, 255, 0.32), 0 0 0 28px ${BEZEL_COLOR}`,
          }}
        />
        <div className="absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-slate-950/75 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-100 ring-1 ring-white/15 backdrop-blur-sm">
          <span className={cn("h-1.5 w-1.5 rounded-full", pipDot)} />
          {pipLabel}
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
