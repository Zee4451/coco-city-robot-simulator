import { useEffect, useRef, type ReactNode } from "react";
import type { Engine } from "../engine/engine";
import { useUI, type Telemetry } from "../engine/store";
import { LIDAR_RANGE } from "../robot/sensors";
import { MapView } from "./MapView";
import { MissionCard, PerfOverlay } from "./Hud";
import { Btn, Label, fmtTime } from "./common";

const Card = ({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) => (
  <section className={`flex min-h-0 flex-col rounded-xl bg-slate-900 p-3 ring-1 ring-white/8 ${className}`}><Label>{title}</Label>{children}</section>
);
const Stat = ({ k, v }: { k: string; v: ReactNode }) => (
  <div className="flex justify-between gap-2 border-b border-white/5 py-[3px] text-xs"><span className="text-slate-400">{k}</span><span className="text-right font-mono">{v}</span></div>
);

function Feed({ engine, name }: { engine: Engine; name: "front" | "rear" | "left" | "right" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { engine.registerFeed(name, ref.current); return () => engine.registerFeed(name, null); }, [engine, name]);
  return (
    <div className="relative overflow-hidden rounded-lg bg-black">
      <canvas ref={ref} width={384} height={216} className="block aspect-video w-full" />
      <div className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 text-[10px] font-bold uppercase">● {name}</div>
    </div>
  );
}

function Lidar({ engine }: { engine: Engine }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const c = ref.current;
      if (!c) return;
      const g = c.getContext("2d")!, R = c.width / 2, s = (R - 4) / LIDAR_RANGE;
      g.fillStyle = "#06110f"; g.fillRect(0, 0, c.width, c.height);
      g.strokeStyle = "rgba(56,247,200,.18)";
      for (const r of [3, 7, 11, 14]) { g.beginPath(); g.arc(R, R, r * s, 0, 7); g.stroke(); }
      const a = (now / 1000) * 5;
      const gr = g.createConicGradient(a - Math.PI / 2 - 0.9, R, R);
      gr.addColorStop(0, "rgba(56,247,200,0)"); gr.addColorStop(0.14, "rgba(56,247,200,.3)"); gr.addColorStop(0.145, "rgba(56,247,200,0)");
      g.fillStyle = gr; g.beginPath(); g.arc(R, R, R, 0, 7); g.fill();
      for (const h of engine.sensors.scan) {
        if (!h) continue;
        g.fillStyle = h.kind === "pedestrian" ? "#ffe66b" : h.kind === "vehicle" || h.kind === "parked car" ? "#9fb4ff" : h.kind === "building" ? "#38f7c8" : "#ff8a3d";
        g.fillRect(R - Math.sin(h.a) * h.d * s - 1.5, R - Math.cos(h.a) * h.d * s - 1.5, 3, 3);
      }
      g.fillStyle = "#ff3fae"; g.beginPath(); g.moveTo(R, R - 8); g.lineTo(R + 5, R + 6); g.lineTo(R - 5, R + 6); g.fill();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [engine]);
  return <canvas ref={ref} width={260} height={260} className="mx-auto mt-1 aspect-square w-full max-w-56 rounded-lg" />;
}

function Telem({ t }: { t: Telemetry }) {
  const lb = useUI((s) => s.leaderboard);
  return (
    <>
      <Stat k="Robot ID" v="COCO2-SM-0427" />
      {lb.rank != null && <Stat k="Toppers Rank" v={<span className="text-amber-300">#{lb.rank} / {lb.totalPlayers}</span>} />}
      <Stat k="Operational state" v={<span className="capitalize text-cyan-300">{t.state}</span>} />
      <Stat k="Driving mode" v={<span className="capitalize">{t.mode}</span>} />
      <Stat k="Speed" v={`${Math.abs(t.speed).toFixed(2)} m/s`} />
      <Stat k="Battery" v={`${(t.battery * 100).toFixed(1)} % ${t.charging ? "⚡" : ""}`} />
      <Stat k="Power draw" v={`${Math.round(t.power)} W`} />
      <Stat k="Est. range" v={`${(t.range / 1000).toFixed(2)} km`} />
      <Stat k="GPS" v={`${t.lat.toFixed(5)}, ${t.lon.toFixed(5)}`} />
      <Stat k="Heading" v={`${Math.round(t.heading)}°`} />
      <Stat k="Total distance" v={`${(t.distance / 1000).toFixed(3)} km`} />
      <Stat k="Odometry (session)" v={`${t.odom.toFixed(1)} m`} />
      <Stat k="Cargo mass" v={`${t.cargoKg.toFixed(1)} kg`} />
      <Stat k="Surface" v={t.surface} />
      <Stat k="Zone speed limit" v={`${t.speedLimit.toFixed(1)} m/s`} />
      <Stat k="Destination" v={<span className="inline-block max-w-36 truncate">{t.destination}</span>} />
      <Stat k="Distance / ETA" v={t.destDist ? `${Math.round(t.destDist)} m · ${fmtTime(t.eta)}` : "–"} />
      <Stat k="Link (simulated)" v={`${t.connectivity}% · ${t.latency} ms`} />
      <Stat k="Mechanical health" v={`${Math.round(t.health * 100)}%`} />
    </>
  );
}

export function Dashboard({ engine }: { engine: Engine }) {
  const t = useUI((s) => s.tel), alerts = useUI((s) => s.alerts), cargo = useUI((s) => s.cargo), perf = useUI((s) => s.settings.perf);
  if (!t) return null;
  return (
    <div className="absolute inset-0 overflow-auto bg-slate-950 p-2 text-slate-100 sm:p-3">
      <header className="mb-2 flex flex-wrap items-center gap-1.5 sm:mb-3 sm:gap-2">
        <div className="mr-auto min-w-[180px]"><div className="text-base font-black sm:text-lg">Coco<span className="text-pink-400">Ops</span> · Remote Operations</div><div className="text-[11px] text-slate-400">Downtown Santa Monica fleet · simulation</div></div>
        <div className="flex flex-wrap gap-1">{(["manual", "assisted", "autonomous"] as const).map((m) => <Btn key={m} tone={t.mode === m ? "active" : "ghost"} className="px-2 py-1 text-xs capitalize sm:px-3 sm:py-2" onClick={() => engine.setDriveMode(m)}>{m === "manual" ? "Manual" : m}</Btn>)}</div>
        <Btn className="px-2 py-1 text-xs sm:px-3 sm:py-2" onClick={() => engine.toggleLights()}>Lights {t.lights ? "on" : "off"}</Btn>
        <Btn className="px-2 py-1 text-xs sm:px-3 sm:py-2" onClick={() => engine.toggleLidar()}>3D LiDAR</Btn>
        <Btn className="px-2 py-1 text-xs sm:px-3 sm:py-2" disabled={!engine.atHub() || Math.abs(t.speed) >= 0.2} onClick={() => engine.swapBattery()}>Swap battery</Btn>
        <Btn className="px-2 py-1 text-xs sm:px-3 sm:py-2" disabled={!engine.atHub()} onClick={() => engine.maintenance()}>Maintenance</Btn>
        <Btn className="px-2 py-1 text-xs sm:px-3 sm:py-2" onClick={() => engine.routeToCharger()}>Charger</Btn>
        <Btn tone="danger" className="px-2 py-1 text-xs sm:px-3 sm:py-2" onClick={() => engine.recover()}>Recovery</Btn>
        <Btn tone="primary" className="px-2.5 py-1 text-xs sm:px-3 sm:py-2 sm:text-sm" onClick={() => useUI.setState({ panel: "none" })}>Back ✕</Btn>
      </header>
      <div className="grid gap-3 md:grid-cols-[210px_minmax(0,1fr)_230px] xl:grid-cols-[250px_minmax(0,1fr)_290px]">
        <Card title="Live telemetry"><Telem t={t} /></Card>
        <div className="flex min-w-0 flex-col gap-3">
          <Card title="Camera feeds (robot-mounted, live render)">
            <div className="mt-2 grid grid-cols-2 gap-2 xl:grid-cols-4">{(["front", "rear", "left", "right"] as const).map((n) => <Feed key={n} engine={engine} name={n} />)}</div>
          </Card>
          <Card title="Navigation map · click to set destination" className="h-[46vh] min-h-48 sm:min-h-72">
            <div className="mt-2 min-h-0 flex-1 overflow-hidden rounded-lg"><MapView engine={engine} range={170} interactive /></div>
            <div className="mt-1 flex flex-wrap gap-3 text-[10px] text-slate-400"><span className="text-cyan-300">━ planned</span><span>━ completed</span><span className="text-orange-400">┅ abandoned route</span><span className="text-red-400">■ blocked cells</span><span className="text-orange-400">● obstacles</span><span className="text-yellow-200">● people</span><span className="text-emerald-300">● chargers</span></div>
          </Card>
        </div>
        <div className="flex flex-col gap-3">
          <Card title="LiDAR 360°"><Lidar engine={engine} /></Card>
          <Card title="Detections">
            {t.detections.length ? t.detections.slice(0, 5).map((d, i) => <Stat key={i} k={d.kind} v={`${d.d.toFixed(1)} m · ${Math.abs(d.a) < 0.5 ? "front" : Math.abs(d.a) > 2.4 ? "rear" : d.a > 0 ? "left" : "right"}`} />) : <div className="text-xs text-slate-500">Clear</div>}
          </Card>
          <Card title="Sensor health">
            {Object.entries(t.sensors).map(([k, v]) => <Stat key={k} k={k} v={<span className={v === "OK" ? "text-emerald-300" : "text-amber-300"}>● {v}</span>} />)}
            <Stat k="IMU accel / yaw" v={`${t.imu.ax.toFixed(1)} m/s² · ${t.imu.yawRate.toFixed(2)} r/s`} />
            <Stat k="Pitch / roll" v={`${t.imu.pitch.toFixed(1)}° / ${t.imu.roll.toFixed(1)}°`} />
            <Stat k="Wheels grounded" v={`${t.grounded}/4`} />
          </Card>
          <Card title="Mission & cargo">
            <Stat k="Lid" v={cargo.open ? "Open" : "Closed"} /><Stat k="Lock" v={cargo.locked ? "Locked" : "Unlocked"} /><Stat k="Payload" v={cargo.loaded ? "On board" : "Empty"} />
            <div className="mt-2"><MissionCard engine={engine} compact /></div>
          </Card>
          <Card title="Alert log">
            <div className="max-h-44 overflow-y-auto">
              {[...alerts].reverse().map((a) => <div key={a.id} className={`border-b border-white/5 py-1 text-xs ${a.level === "error" ? "text-red-300" : a.level === "warn" ? "text-amber-200" : "text-slate-300"}`}><span className="mr-2 font-mono text-slate-500">{fmtTime(a.at)}</span>{a.msg}</div>)}
            </div>
          </Card>
          {perf && <PerfOverlay />}
        </div>
      </div>
    </div>
  );
}
