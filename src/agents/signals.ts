// Traffic-signal clusters derived from OSM highway=traffic_signals nodes.
import { D, hash } from "../world/district";

export type Light = "green" | "yellow" | "red";
export interface Junction { x: number; z: number; offset: number; rx: number; rz: number }

function buildJunctions(): Junction[] {
  const groups: { x: number; z: number; n: number }[] = [];
  for (let i = 0; i < D.signals.length; i += 2) {
    const x = D.signals[i], z = D.signals[i + 1];
    const g = groups.find((g) => Math.hypot(g.x / g.n - x, g.z / g.n - z) < 30);
    if (g) { g.x += x; g.z += z; g.n++; } else groups.push({ x, z, n: 1 });
  }
  // OSM node shared by two or more drivable ways = real intersection
  const use = new Map<number, { x: number; z: number; ways: Set<number>; wx: number; wz: number }>();
  D.roads.forEach((r, ri) => r.ids.forEach((id, k) => {
    const e = use.get(id) ?? { x: r.p[k * 2], z: r.p[k * 2 + 1], ways: new Set<number>(), wx: 0, wz: 0 };
    const a = Math.max(0, k - 1), b = Math.min(r.ids.length - 1, k + 1);
    const alongX = Math.abs(r.p[b * 2] - r.p[a * 2]) > Math.abs(r.p[b * 2 + 1] - r.p[a * 2 + 1]);
    if (alongX) e.wz = Math.max(e.wz, r.w); else e.wx = Math.max(e.wx, r.w);
    e.ways.add(ri);
    use.set(id, e);
  }));
  const crossings = [...use.values()].filter((v) => v.ways.size > 1 && v.wx && v.wz);
  const out: Junction[] = [];
  for (const g of groups) {
    const cx = g.x / g.n, cz = g.z / g.n;
    let best: (typeof crossings)[0] | null = null, bd = 30;
    for (const c of crossings) { const d = Math.hypot(c.x - cx, c.z - cz); if (d < bd) { bd = d; best = c; } }
    if (!best || out.some((o) => Math.hypot(o.x - best!.x, o.z - best!.z) < 20)) continue;
    out.push({ x: best.x, z: best.z, offset: hash(best.x, best.z) * 36, rx: best.wx / 2, rz: best.wz / 2 });
  }
  return out;
}

export const JUNCTIONS = buildJunctions();

/** axis 0 = travel along world x, axis 1 = along world z. 36 s cycle. */
export function lightState(j: Junction, axis: 0 | 1, t: number): Light {
  let p = (t + j.offset) % 36;
  if (axis === 1) p = (p + 18) % 36;
  return p < 14 ? "green" : p < 17 ? "yellow" : "red";
}

export function junctionNear(x: number, z: number, r: number) {
  for (const j of JUNCTIONS) if (Math.abs(j.x - x) < r && Math.abs(j.z - z) < r) return j;
  return null;
}
