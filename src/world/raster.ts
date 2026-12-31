// Surface raster: single source of truth for ground mesh, wheel contact, traction and navigation.
import { D, HALF, elevation } from "./district";

export const enum Surf { LOT, SIDEWALK, PLAZA, GRASS, PARKING, ROAD, CROSSING, BUILDING }
export const SURF_NAMES = ["Concrete lot", "Sidewalk", "Promenade pavers", "Grass", "Parking / alley", "Road asphalt", "Crosswalk", "Structure"];
export const SURF_MU = [0.85, 0.88, 0.82, 0.55, 0.85, 0.92, 0.88, 0.8];
export const SURF_ROLL = [0.025, 0.02, 0.025, 0.09, 0.022, 0.018, 0.02, 0.03];
const NAV_COST = [24, 10, 10, 40, 32, 220, 12, 0];

export const RES = 0.5;
export const W = Math.round((HALF * 2) / RES);
export const CURB = 0.14;

export const type = new Uint8Array(W * W);
/** height offset above terrain in cm */
export const off = new Uint8Array(W * W);

export const NRES = 1.5;
export const NW = Math.round((HALF * 2) / NRES);
export const navCost = new Uint8Array(NW * NW);
export const navLevel = new Uint8Array(NW * NW);
export const reachable = new Uint8Array(NW * NW);

const ci = (x: number) => Math.floor((x + HALF) / RES);
export const cellX = (i: number) => -HALF + (i + 0.5) * RES;

function fillPoly(p: number[], v: Surf, only?: (t: number) => boolean) {
  const n = p.length / 2;
  let minZ = 1e9, maxZ = -1e9;
  for (let i = 0; i < n; i++) { minZ = Math.min(minZ, p[i * 2 + 1]); maxZ = Math.max(maxZ, p[i * 2 + 1]); }
  const j0 = Math.max(0, ci(minZ)), j1 = Math.min(W - 1, ci(maxZ));
  for (let j = j0; j <= j1; j++) {
    const z = cellX(j);
    const xs: number[] = [];
    for (let a = 0, b = n - 1; a < n; b = a++) {
      const az = p[a * 2 + 1], bz = p[b * 2 + 1];
      if (az > z !== bz > z) xs.push(p[a * 2] + ((z - az) / (bz - az)) * (p[b * 2] - p[a * 2]));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.round((xs[k] + HALF) / RES)), i1 = Math.min(W - 1, Math.round((xs[k + 1] + HALF) / RES) - 1);
      for (let i = i0; i <= i1; i++) if (!only || only(type[j * W + i])) type[j * W + i] = v;
    }
  }
}

function fillLine(p: number[], width: number, v: Surf, only?: (t: number) => boolean) {
  const r = width / 2;
  for (let s = 0; s + 3 < p.length; s += 2) {
    const ax = p[s], az = p[s + 1], bx = p[s + 2], bz = p[s + 3];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-6;
    const i0 = Math.max(0, ci(Math.min(ax, bx) - r)), i1 = Math.min(W - 1, ci(Math.max(ax, bx) + r));
    const j0 = Math.max(0, ci(Math.min(az, bz) - r)), j1 = Math.min(W - 1, ci(Math.max(az, bz) + r));
    for (let j = j0; j <= j1; j++) {
      const z = cellX(j);
      for (let i = i0; i <= i1; i++) {
        const x = cellX(i);
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const ex = x - ax - dx * t, ez = z - az - dz * t;
        if (ex * ex + ez * ez <= r * r && (!only || only(type[j * W + i]))) type[j * W + i] = v;
      }
    }
  }
}

let built = false;
export function buildRaster() {
  if (built) return;
  built = true;
  type.fill(Surf.LOT);
  for (const p of D.parks) fillPoly(p, Surf.GRASS);
  for (const p of D.parking) fillPoly(p, Surf.PARKING);
  for (const r of D.roads) fillLine(r.p, r.w + 7, Surf.SIDEWALK);
  for (const p of D.paths) if (p.t === "foot") fillLine(p.p, p.w, Surf.SIDEWALK);
  for (const p of D.plazas) if (p.line) fillLine(p.line, p.w!, Surf.PLAZA); else if (p.area) fillPoly(p.area, Surf.PLAZA);
  for (const p of D.paths) if (p.t === "service") fillLine(p.p, p.w, Surf.PARKING);
  for (const r of D.roads) fillLine(r.p, r.w, Surf.ROAD);
  const onRoad = (t: number) => t === Surf.ROAD || t === Surf.PARKING;
  for (const c of D.crossings) {
    fillLine(c.p, 3.2, Surf.CROSSING, onRoad);
  }
  // Tagged crossing nodes without a mapped crossing way: synthesise a band across the road
  for (const n of D.crossingNodes) {
    for (const r of D.roads) {
      const k = r.ids.indexOf(n.id);
      if (k < 0) continue;
      const a = Math.max(0, k - 1), b = Math.min(r.ids.length - 1, k + 1);
      const dx = r.p[b * 2] - r.p[a * 2], dz = r.p[b * 2 + 1] - r.p[a * 2 + 1], l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l, h = r.w / 2 + 0.6;
      fillLine([n.x - nx * h, n.z - nz * h, n.x + nx * h, n.z + nz * h], 3, Surf.CROSSING, onRoad);
    }
  }
  for (const b of D.buildings) fillPoly(b.p, Surf.BUILDING);

  // Heights: raised surfaces sit one curb above the carriageway; curb ramps next to crossings/driveways
  const raised = (t: number) => t !== Surf.ROAD && t !== Surf.PARKING && t !== Surf.CROSSING;
  for (let k = 0; k < W * W; k++) off[k] = raised(type[k]) ? 14 : 0;
  let front: number[] = [];
  for (let j = 1; j < W - 1; j++) for (let i = 1; i < W - 1; i++) {
    const k = j * W + i;
    if (type[k] === Surf.CROSSING || type[k] === Surf.PARKING) front.push(k);
  }
  for (let d = 1; d <= 3; d++) {
    const next: number[] = [];
    for (const k of front) {
      const x = k % W, y = (k / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= W || ny < 0 || ny >= W) continue;
        const m = ny * W + nx;
        if (off[m] === 14 && raised(type[m])) { off[m] = d === 1 ? 4 : d === 2 ? 8 : 12; next.push(m); }
      }
    }
    front = next;
  }

  // Navigation grid (1.5 m): worst surface inside each cell
  const f = NRES / RES;
  for (let j = 0; j < NW; j++) for (let i = 0; i < NW; i++) {
    let worst = 0, blocked = false, lvl = 0;
    for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) {
      const k = (j * f + b) * W + i * f + a;
      const c = NAV_COST[type[k]];
      if (c === 0) blocked = true;
      // A crossing cell beside road asphalt stays a crossing when its centre is on the stripes
      worst = Math.max(worst, c);
      lvl += off[k];
    }
    const centre = type[(j * f + 1) * W + i * f + 1];
    if (centre === Surf.CROSSING) worst = 12;
    navCost[j * NW + i] = blocked || i < 2 || j < 2 || i > NW - 3 || j > NW - 3 ? 0 : worst;
    navLevel[j * NW + i] = Math.round(lvl / (f * f));
  }
}

export function surfaceAt(x: number, z: number): Surf {
  const i = ci(x), j = ci(z);
  if (i < 0 || j < 0 || i >= W || j >= W) return Surf.LOT;
  return type[j * W + i];
}

/** Ground height including curbs and ramps (bilinear between cell centres) */
export function heightAt(x: number, z: number) {
  const fx = Math.max(0, Math.min(W - 1.001, (x + HALF) / RES - 0.5));
  const fz = Math.max(0, Math.min(W - 1.001, (z + HALF) / RES - 0.5));
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * W + i;
  const h = (off[k] * (1 - tx) + off[k + 1] * tx) * (1 - tz) + (off[k + W] * (1 - tx) + off[k + W + 1] * tx) * tz;
  return elevation(x, z) + h / 100;
}

export const navIndex = (x: number, z: number) => {
  const i = Math.max(0, Math.min(NW - 1, Math.floor((x + HALF) / NRES)));
  const j = Math.max(0, Math.min(NW - 1, Math.floor((z + HALF) / NRES)));
  return j * NW + i;
};
export const navPos = (k: number) => ({ x: -HALF + ((k % NW) + 0.5) * NRES, z: -HALF + (Math.floor(k / NW) + 0.5) * NRES });

export function computeReachable(x: number, z: number) {
  reachable.fill(0);
  const q = [navIndex(x, z)];
  reachable[q[0]] = 1;
  while (q.length) {
    const k = q.pop()!;
    for (const o of [1, -1, NW, -NW]) {
      const m = k + o;
      if (m >= 0 && m < NW * NW && !reachable[m] && navCost[m]) { reachable[m] = 1; q.push(m); }
    }
  }
}

/** Nearest reachable nav cell with cost <= maxCost, searched in expanding rings */
export function nearestWalkable(x: number, z: number, maxCost = 12, maxR = 20): { x: number; z: number } | null {
  const k = navIndex(x, z), ci0 = k % NW, cj0 = Math.floor(k / NW);
  for (let r = 0; r <= maxR; r++) {
    let best = -1, bd = 1e9;
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const i = ci0 + di, j = cj0 + dj;
      if (i < 0 || j < 0 || i >= NW || j >= NW) continue;
      const m = j * NW + i;
      if (navCost[m] && navCost[m] <= maxCost && reachable[m] && di * di + dj * dj < bd) { bd = di * di + dj * dj; best = m; }
    }
    if (best >= 0) return navPos(best);
  }
  return null;
}
