import { useEffect, useRef } from "react";
import type { Engine } from "../engine/engine";
import { D, HALF } from "../world/district";
import { NRES, navPos } from "../world/raster";

/** Live navigation map drawn from simulation state */
export function MapView({ engine, range, follow = true, interactive = false, className = "" }: { engine: Engine; range: number; follow?: boolean; interactive?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useRef({ cx: 0, cz: 0, s: 1 });

  useEffect(() => {
    const draw = () => {
      const c = ref.current;
      if (!c) return;
      const w = c.clientWidth, h = c.clientHeight;
      if (!w) return;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const g = c.getContext("2d")!, m = engine.mapData();
      const s = Math.min(w, h) / range;
      const cx = follow ? m.robot.x : 0, cz = follow ? m.robot.z : 0;
      view.current = { cx, cz, s };
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = "#0b1017"; g.fillRect(0, 0, w, h);
      g.setTransform(s, 0, 0, s, w / 2 - cx * s, h / 2 - cz * s);
      g.filter = "brightness(.62) saturate(.8)";
      g.drawImage(m.canvas, -HALF, -HALF, HALF * 2, HALF * 2);
      g.filter = "none";
      const dot = (x: number, z: number, r: number, color: string) => { g.fillStyle = color; g.beginPath(); g.arc(x, z, r, 0, 7); g.fill(); };
      const line = (pts: { x: number; z: number }[], color: string, width: number, dash: number[] = []) => {
        if (pts.length < 2) return;
        g.strokeStyle = color; g.lineWidth = width; g.lineCap = g.lineJoin = "round"; g.setLineDash(dash);
        g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z))); g.stroke(); g.setLineDash([]);
      };
      const px = 1 / s;
      if (range > 250 || interactive) for (const p of m.restaurants) dot(p.x, p.z, 3 * px, "#ffb454");
      for (const p of m.chargers) dot(p.x, p.z, 5 * px, "#2bff9a");
      line(m.oldPath, "rgba(255,120,80,.8)", 2 * px, [6 * px, 5 * px]);
      line(m.path.slice(0, m.index + 1), "rgba(150,160,175,.9)", 3 * px);
      line(m.path.length ? [m.robot, ...m.path.slice(m.index + 1)] : [], "#41d8ff", 4 * px);
      for (const o of m.obstacles) dot(o.x, o.z, Math.max(0.7, 2.5 * px), "#ff7a1a");
      g.fillStyle = "rgba(255,50,50,.65)";
      for (const k of m.blocked) { const p = navPos(k); g.fillRect(p.x - NRES / 2, p.z - NRES / 2, NRES, NRES); }
      for (const car of m.cars) dot(car.x, car.z, Math.max(1.1, 2.5 * px), "#9fb4ff");
      if (range < 200) {
        for (const p of m.peds) if (p.active) dot(p.x, p.z, Math.max(0.35, 2 * px), "#ffe66b");
        for (const hit of m.lidar) if (hit) dot(hit.x, hit.z, Math.max(0.15, px), "#38f7c8");
      }
      if (range < 420) {
        g.font = `${11 * px}px system-ui`; g.fillStyle = "rgba(235,240,250,.85)"; g.textAlign = "center";
        const seen = new Set<string>();
        for (const r of m.roads) {
          if (!r.n || seen.has(r.n)) continue;
          let best = -1, bd = 1e9;
          for (let i = 0; i + 1 < r.p.length; i += 2) { const d = Math.hypot(r.p[i] - cx - 18, r.p[i + 1] - cz - 18); if (d < bd) { bd = d; best = i; } }
          if (bd < range / 2.5) { g.fillText(r.n, r.p[best], r.p[best + 1]); seen.add(r.n); }
        }
      }
      dot(m.hub.x, m.hub.z, 6 * px, "#e3268f");
      if (m.dest) { dot(m.dest.x, m.dest.z, 7 * px, "#ff3fae"); dot(m.dest.x, m.dest.z, 3 * px, "#fff"); }
      g.save(); g.translate(m.robot.x, m.robot.z); g.rotate(-m.robot.yaw); g.scale(px, px);
      g.fillStyle = "#ff3fae"; g.strokeStyle = "#fff"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, 11); g.lineTo(7, -7); g.lineTo(0, -3); g.lineTo(-7, -7); g.closePath(); g.fill(); g.stroke(); g.restore();
      // true-north indicator (the map is aligned with the street grid)
      g.setTransform(1, 0, 0, 1, w - 22, 24);
      g.rotate(Math.atan2(-Math.sin(D.theta), Math.cos(D.theta)));
      g.fillStyle = "#fff"; g.beginPath(); g.moveTo(0, -13); g.lineTo(5, 2); g.lineTo(-5, 2); g.fill();
      g.font = "10px system-ui"; g.textAlign = "center"; g.fillText("N", 0, 13);
    };
    draw();
    const id = setInterval(draw, 120);
    return () => clearInterval(id);
  }, [engine, range, follow, interactive]);

  return (
    <canvas
      ref={ref}
      className={`block h-full w-full touch-none ${interactive ? "cursor-crosshair" : ""} ${className}`}
      onClick={(e) => {
        if (!interactive) return;
        const b = e.currentTarget.getBoundingClientRect(), v = view.current;
        const scale = b.width / e.currentTarget.clientWidth || 1;
        engine.navigateTo(v.cx + ((e.clientX - b.left) / scale - e.currentTarget.clientWidth / 2) / v.s, v.cz + ((e.clientY - b.top) / scale - e.currentTarget.clientHeight / 2) / v.s, true);
      }}
    />
  );
}
