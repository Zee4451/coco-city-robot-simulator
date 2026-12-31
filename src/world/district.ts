import raw from "../data/district.json";

export interface Road { t: string; w: number; ow: number; lanes: number; n?: string; ids: number[]; p: number[] }
export interface Building { p: number[]; h: number; n?: string; a?: string; k?: string }
export interface Poi { x: number; z: number; n: string; k: string; c?: string }
export interface District {
  origin: { lat: number; lon: number };
  theta: number;
  half: number;
  roads: Road[];
  paths: { t: string; w: number; p: number[] }[];
  crossings: { p: number[] }[];
  plazas: { area?: number[]; line?: number[]; w?: number; n?: string }[];
  parks: number[][];
  parking: number[][];
  buildings: Building[];
  pois: Poi[];
  trees: number[];
  signals: number[];
  busStops: number[];
  crossingNodes: { x: number; z: number; id: number }[];
  elev: { n: number; extent: number; base: number; v: number[] };
}

export const D = raw as unknown as District;
export const HALF = D.half;

const M_LAT = 110950;
const M_LON = 111320 * Math.cos((D.origin.lat * Math.PI) / 180);
const C = Math.cos(D.theta);
const S = Math.sin(D.theta);

/** World x/z (metres, street-grid aligned frame) -> WGS84 */
export function worldToGps(x: number, z: number) {
  const e = x * C - z * S;
  const s = x * S + z * C;
  return { lat: D.origin.lat - s / M_LAT, lon: D.origin.lon + e / M_LON };
}

/** Compass bearing (deg, 0 = true north) of a world-frame direction */
export function bearingOf(fx: number, fz: number) {
  const e = fx * C - fz * S;
  const s = fx * S + fz * C;
  return ((Math.atan2(e, -s) * 180) / Math.PI + 360) % 360;
}

/** Terrain elevation (m above district minimum), bilinear over NED samples */
export function elevation(x: number, z: number) {
  const { n, extent, v } = D.elev;
  const fx = Math.min(n - 1.001, Math.max(0, ((x + extent) / (2 * extent)) * (n - 1)));
  const fz = Math.min(n - 1.001, Math.max(0, ((z + extent) / (2 * extent)) * (n - 1)));
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j;
  const a = v[j * n + i], b = v[j * n + i + 1], c = v[(j + 1) * n + i], d = v[(j + 1) * n + i + 1];
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

/** Deterministic pseudo random in [0,1) */
export function hash(a: number, b = 0) {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function centroid(p: number[]) {
  let x = 0, z = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) { x += p[i * 2]; z += p[i * 2 + 1]; }
  return { x: x / n, z: z / n };
}
