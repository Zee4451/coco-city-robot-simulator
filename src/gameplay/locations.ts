// Delivery locations derived from real OSM points of interest and building footprints.
import { D, centroid, hash, elevation } from "../world/district";
import { Surf, nearestWalkable, surfaceAt } from "../world/raster";
import type { SignSpot } from "../world/city";

export interface Place {
  name: string; sub: string; x: number; z: number; // kerbside stop point
  doorX: number; doorZ: number; yaw: number; instructions: string;
}

function wallNear(x: number, z: number, maxD: number) {
  let best: { x: number; z: number; nx: number; nz: number; d: number; l: number } | null = null;
  for (const b of D.buildings) {
    const n = b.p.length / 2;
    let area = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += b.p[i * 2] * b.p[j * 2 + 1] - b.p[j * 2] * b.p[i * 2 + 1]; }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = b.p[i * 2], az = b.p[i * 2 + 1], dx = b.p[j * 2] - ax, dz = b.p[j * 2 + 1] - az, l = Math.hypot(dx, dz);
      if (l < 3) continue;
      const t = Math.max(2 / l, Math.min(1 - 2 / l, ((x - ax) * dx + (z - az) * dz) / (l * l)));
      const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z);
      if (d > maxD || (best && d >= best.d)) continue;
      const s = area > 0 ? 1 : -1, nx = (dz / l) * s, nz = (-dx / l) * s;
      const out = surfaceAt(px + nx * 1.8, pz + nz * 1.8);
      if (out === Surf.BUILDING || out === Surf.ROAD) continue;
      best = { x: px, z: pz, nx, nz, d, l };
    }
  }
  return best;
}

function placeAt(x: number, z: number, maxD: number, name: string, sub: string, instructions: string): Place | null {
  const w = wallNear(x, z, maxD);
  if (!w) return null;
  const stop = nearestWalkable(w.x + w.nx * 2.2, w.z + w.nz * 2.2, 24, 3);
  if (!stop || Math.hypot(stop.x - w.x, stop.z - w.z) > 6) return null;
  return { name, sub, x: stop.x, z: stop.z, doorX: w.x + w.nx * 0.5, doorZ: w.z + w.nz * 0.5, yaw: Math.atan2(w.nx, w.nz), instructions };
}

const spaced = (list: Place[], p: Place, d: number) => list.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > d);

export function buildLocations() {
  const restaurants: Place[] = [], customers: Place[] = [], signs: SignSpot[] = [];
  const sign = (p: Place, sub: string) => signs.push({ x: p.doorX - Math.sin(p.yaw) * 0.3, y: elevation(p.doorX, p.doorZ) + 3.85, z: p.doorZ - Math.cos(p.yaw) * 0.3, yaw: p.yaw, name: p.name, sub });
  const food = ["restaurant", "cafe", "fast_food", "ice_cream"];
  for (const poi of D.pois) {
    if (!food.includes(poi.k)) continue;
    const sub = (poi.c || poi.k).split(";")[0].replace(/_/g, " ");
    const p = placeAt(poi.x, poi.z, 20, poi.n, sub, "Stop inside the pickup zone by the door.");
    if (p && spaced(restaurants, p, 6)) { restaurants.push(p); sign(p, sub.toUpperCase()); }
  }
  // decorative signage for other real businesses
  for (const poi of D.pois) {
    if (food.includes(poi.k) || signs.length > 110) continue;
    const p = placeAt(poi.x, poi.z, 14, poi.n, poi.k, "");
    if (p && signs.every((s) => Math.hypot(s.x - p.doorX, s.z - p.doorZ) > 5)) sign(p, (poi.c || poi.k).replace(/_/g, " ").toUpperCase());
  }
  const notes = ["Ring the buzzer and wait by the entrance.", "Customer will meet you at the front door.", "Office delivery – ask for reception.", "Leave at the lobby; customer has the unlock code.", "Please do not block the doorway.", "Gate code 4821. Meet at the steps."];
  D.buildings.forEach((b, i) => {
    const c = centroid(b.p);
    const type = b.k === "apartments" || b.k === "residential" ? "Apartments" : b.k === "house" ? "House" : b.k === "office" || b.k === "commercial" ? "Office" : b.k === "retail" ? "Shop" : hash(i) < 0.3 ? "Office" : hash(i) < 0.6 ? "Shop" : "Residence";
    const name = b.a || b.n || `${type} #${100 + ((i * 37) % 900)}`;
    const p = placeAt(c.x, c.z, 45, name, type, notes[i % notes.length]);
    if (p && spaced(customers, p, 25) && spaced(restaurants, p, 15)) customers.push(p);
  });
  return { restaurants, customers, signs };
}
