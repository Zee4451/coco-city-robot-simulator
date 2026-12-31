// Vehicles follow the OSM road graph in right-hand lanes, obey signals and keep their distance.
import * as THREE from "three";
import { D, HALF, elevation, hash } from "../world/district";
import { JUNCTIONS, lightState } from "./signals";
import { blobGeometry, blobMaterial, box, cyl, merge, part } from "../world/textures";

interface Edge { a: number; b: number; ax: number; az: number; dx: number; dz: number; len: number; w: number }
export type VType = "sedan" | "suv" | "van" | "bus" | "moto" | "bike" | "scooter";
const SPEC: Record<VType, { len: number; max: number }> = {
  sedan: { len: 4.4, max: 9 }, suv: { len: 4.5, max: 8.5 }, van: { len: 5.2, max: 8 }, bus: { len: 10.5, max: 7 },
  moto: { len: 2.1, max: 9.5 }, bike: { len: 1.8, max: 4.2 }, scooter: { len: 1.3, max: 4.5 },
};
const MIX: VType[] = ["sedan", "suv", "sedan", "bike", "van", "sedan", "bus", "suv", "scooter", "moto", "sedan", "bike", "suv", "sedan", "van"];
const COLORS = [0xe8eaec, 0x1d2024, 0x9ea4ab, 0xa3242c, 0x1f4e8c, 0x2f6d55, 0xd9b23c, 0x5d5f66];

export interface Vehicle {
  type: VType; edge: number; s: number; v: number; x: number; z: number; y: number; yaw: number; vx: number; vz: number;
  color: number; stopped: number; braking: boolean;
}

export function bodyParts(t: VType) {
  const body: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  const profile = (pts: [number, number][], w: number, color: number, out: THREE.BufferGeometry[]) => {
    const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: w - 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
    g.translate(0, 0, -(w - 0.12) / 2);
    g.rotateY(-Math.PI / 2);
    out.push(part(g, color));
  };
  const wheels = (L: number, r: number, w: number) => {
    for (const x of [-w, w]) for (const z of [-L, L]) {
      dark.push(part(cyl(r, r, 0.24, 12), 0x151517, x, r, z, 0, 0, Math.PI / 2));
      dark.push(part(cyl(r * 0.58, r * 0.58, 0.26, 10), 0xb6bcc2, x, r, z, 0, 0, Math.PI / 2));
    }
  };
  const lights = (L: number, y: number, w: number) => {
    for (const x of [-w, w]) { dark.push(part(box(0.34, 0.12, 0.06), 0xfff6d6, x, y, L)); dark.push(part(box(0.34, 0.12, 0.06), 0xd11f1f, x, y + 0.04, -L)); }
  };
  if (t === "sedan") {
    profile([[-2.2, 0.35], [2.2, 0.35], [2.22, 0.72], [1.95, 0.86], [1.0, 0.95], [-1.45, 0.98], [-2.18, 0.88]], 1.82, 0xffffff, body);
    profile([[-1.5, 0.95], [1.05, 0.93], [0.35, 1.42], [-0.8, 1.45]], 1.68, 0x1c2a36, dark);
    body.push(part(box(1.56, 0.06, 1.12), 0xffffff, 0, 1.46, -0.22));
    wheels(1.42, 0.33, 0.84); lights(2.24, 0.66, 0.62);
  } else if (t === "suv") {
    profile([[-2.2, 0.42], [2.2, 0.42], [2.22, 0.98], [1.2, 1.12], [-2.22, 1.14]], 1.9, 0xffffff, body);
    profile([[-2.15, 1.12], [1.15, 1.1], [0.65, 1.7], [-2.05, 1.72]], 1.76, 0x1c2a36, dark);
    body.push(part(box(1.68, 0.1, 2.7), 0xffffff, 0, 1.76, -0.7));
    for (const z of [-2.05, -0.55]) body.push(part(box(1.82, 0.6, 0.09), 0xffffff, 0, 1.42, z));
    wheels(1.45, 0.38, 0.88); lights(2.24, 0.85, 0.66);
  } else if (t === "van") {
    profile([[-2.6, 0.45], [2.6, 0.45], [2.62, 1.15], [1.9, 1.4], [1.35, 2.25], [-2.6, 2.28]], 2.0, 0xffffff, body);
    profile([[1.42, 1.45], [1.86, 1.43], [1.42, 2.12]], 2.02, 0x1c2a36, dark);
    wheels(1.75, 0.37, 0.93); lights(2.64, 0.82, 0.7);
  } else if (t === "bus") {
    profile([[-5.2, 0.5], [5.2, 0.5], [5.25, 2.9], [4.9, 3.15], [-5.2, 3.15]], 2.5, 0x2a6fd6, body);
    dark.push(part(box(2.54, 0.95, 8.9), 0x17242f, 0, 2.05, -0.4));
    dark.push(part(box(2.3, 1.4, 0.1), 0x17242f, 0, 1.95, 5.27));
    for (let z = -4.6; z < 4; z += 1.45) body.push(part(box(2.57, 1.0, 0.08), 0xffffff, 0, 2.05, z));
    dark.push(part(box(1.7, 0.28, 0.06), 0xffa81f, 0, 2.95, 5.28));
    wheels(3.6, 0.48, 1.14); lights(5.28, 0.85, 0.85);
  } else {
    const wr = t === "scooter" ? 0.12 : 0.34, wz = t === "scooter" ? 0.5 : 0.62;
    for (const z of [-wz, wz]) dark.push(part(new THREE.TorusGeometry(wr, t === "bike" ? 0.03 : 0.07, 6, 16), 0x151517, 0, wr, z, 0, Math.PI / 2));
    if (t === "moto") { body.push(part(box(0.34, 0.34, 1.0), 0xffffff, 0, 0.6, 0)); dark.push(part(box(0.3, 0.1, 0.55), 0x1a1a1a, 0, 0.82, -0.25)); }
    else if (t === "bike") { for (const [y, z, l, r] of [[0.62, 0, 0.9, 0], [0.48, -0.3, 0.6, 0.75], [0.5, 0.25, 0.7, -0.9]]) body.push(part(box(0.05, 0.05, l), 0xffffff, 0, y, z, r)); }
    else body.push(part(box(0.2, 0.07, 0.8), 0xffffff, 0, 0.16, 0));
    dark.push(part(box(0.05, 0.75, 0.05), 0x777d84, 0, t === "scooter" ? 0.55 : 0.68, wz - 0.06, -0.2));
    dark.push(part(box(0.55, 0.05, 0.05), 0x222222, 0, t === "scooter" ? 0.95 : 1.02, wz - 0.14));
    // rider
    const sit = t === "scooter" ? 0 : 1;
    const hip = sit ? 0.92 : 1.0, lean = sit ? 0.45 : 0.08;
    body.push(part(new THREE.CapsuleGeometry(0.17, 0.4, 3, 8), 0xffffff, 0, hip + 0.33, -0.12 + lean * 0.3, lean));
    dark.push(part(new THREE.SphereGeometry(0.14, 10, 8), 0xc68e6a, 0, hip + 0.76, lean * 0.6 - 0.1));
    dark.push(part(new THREE.SphereGeometry(0.155, 10, 6, 0, 6.3, 0, 1.5), 0x22262b, 0, hip + 0.8, lean * 0.6 - 0.11));
    for (const x of [-0.1, 0.1]) {
      dark.push(part(box(0.11, sit ? 0.62 : 0.95, 0.13), 0x26354a, x, sit ? 0.66 : 0.66, sit ? 0.0 : -0.08, sit ? -0.55 : 0));
      body.push(part(box(0.08, 0.08, 0.55), 0xffffff, x * 1.9, hip + 0.36, 0.24, 0.35));
    }
  }
  return { body: merge(body), dark: merge(dark) };
}

export class Traffic {
  private edges: Edge[] = [];
  private out = new Map<number, number[]>();
  vehicles: Vehicle[] = [];
  group = new THREE.Group();
  private meshes = new Map<VType, { body: THREE.InstancedMesh; dark: THREE.InstancedMesh }>();
  private dirty = true;
  private blobs: THREE.InstancedMesh | null = null;

  constructor(count: number, shadows: boolean) {
    for (const r of D.roads) for (let i = 1; i < r.ids.length; i++) {
      const add = (a: number, b: number, ia: number, ib: number) => {
        const ax = r.p[ia * 2], az = r.p[ia * 2 + 1], bx = r.p[ib * 2], bz = r.p[ib * 2 + 1], len = Math.hypot(bx - ax, bz - az);
        if (len < 0.3 || Math.max(Math.abs(ax), Math.abs(az), Math.abs(bx), Math.abs(bz)) > HALF + 25) return;
        const k = this.edges.push({ a, b, ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, w: r.w }) - 1;
        let o = this.out.get(a);
        if (!o) this.out.set(a, (o = []));
        o.push(k);
      };
      add(r.ids[i - 1], r.ids[i], i - 1, i);
      if (!r.ow) add(r.ids[i], r.ids[i - 1], i, i - 1);
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.35 });
    const dmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.3 });
    const types = Array.from({ length: count }, (_, i) => MIX[i % MIX.length]);
    for (const t of new Set(types)) {
      const n = types.filter((x) => x === t).length, g = bodyParts(t);
      const body = new THREE.InstancedMesh(g.body, mat, n), dark = new THREE.InstancedMesh(g.dark, dmat, n);
      body.frustumCulled = dark.frustumCulled = false;
      body.castShadow = dark.castShadow = shadows;
      this.meshes.set(t, { body, dark });
      this.group.add(body, dark);
    }
    if (!shadows) {
      this.blobs = new THREE.InstancedMesh(blobGeometry(1, 1), blobMaterial(), count);
      this.blobs.frustumCulled = false;
      this.group.add(this.blobs);
    }
    types.forEach((type, i) => {
      const v: Vehicle = { type, edge: 0, s: 0, v: 0, x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, color: COLORS[Math.floor(hash(i, 3) * COLORS.length)], stopped: 0, braking: false };
      this.vehicles.push(v);
      this.respawn(v, null);
    });
  }

  private respawn(v: Vehicle, avoid: { x: number; z: number } | null) {
    for (let tries = 0; tries < 60; tries++) {
      v.edge = Math.floor(Math.random() * this.edges.length);
      const e = this.edges[v.edge];
      v.s = Math.random() * e.len;
      this.place(v, true);
      if ((!avoid || Math.hypot(v.x - avoid.x, v.z - avoid.z) > 45) && !this.vehicles.some((o) => o !== v && Math.hypot(o.x - v.x, o.z - v.z) < 14) && !JUNCTIONS.some((j) => Math.hypot(j.x - v.x, j.z - v.z) < 12)) break;
    }
    v.v = SPEC[v.type].max * 0.6; v.stopped = 0; this.dirty = true;
  }

  private place(v: Vehicle, snap: boolean, dt = 0) {
    const e = this.edges[v.edge];
    const small = v.type === "bike" || v.type === "scooter";
    const off = small ? Math.max(1, e.w / 2 - 2.2) : Math.min(e.w / 4, 3);
    const tx = e.ax + e.dx * v.s - e.dz * off, tz = e.az + e.dz * v.s + e.dx * off;
    const yaw = Math.atan2(e.dx, e.dz);
    if (snap) { v.x = tx; v.z = tz; v.vx = 0; v.vz = 0; v.yaw = yaw; }
    else {
      const k = Math.min(1, dt * 7);
      const px = v.x, pz = v.z;
      v.x += (tx - v.x) * k + e.dx * v.v * dt * (1 - k); v.z += (tz - v.z) * k + e.dz * v.v * dt * (1 - k);
      if (dt > 0) { v.vx = (v.x - px) / dt; v.vz = (v.z - pz) / dt; }
      else { v.vx = 0; v.vz = 0; }
      v.yaw += Math.atan2(Math.sin(yaw - v.yaw), Math.cos(yaw - v.yaw)) * Math.min(1, dt * 5);
    }
    v.y = elevation(v.x, v.z);
  }

  update(dt: number, time: number, obstacles: { x: number; z: number }[], focus: { x: number; z: number }, wet: number) {
    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const v = this.vehicles[vi];
      const e = this.edges[v.edge], spec = SPEC[v.type];
      const fx = e.dx, fz = e.dz, front = spec.len / 2;
      let gap = 1e9;
      // signals
      for (const j of JUNCTIONS) {
        const dx = j.x - v.x, dz = j.z - v.z;
        if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue;
        const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        const axis = Math.abs(fx) > Math.abs(fz) ? 0 : 1;
        const stop = along - (axis ? j.rz : j.rx) - 3.4 - front;
        if (side < 9 && stop > -1.2 && stop < gap) {
          const s = lightState(j, axis, time);
          if (s === "red" || (s === "yellow" && stop > v.v * 1.2)) gap = Math.max(0, stop);
        }
      }
      // vehicles ahead
      for (let oi = 0; oi < this.vehicles.length; oi++) {
        if (oi === vi) continue;
        const o = this.vehicles[oi];
        const dx = o.x - v.x, dz = o.z - v.z;
        if (Math.abs(dx) > 25 || Math.abs(dz) > 25) continue;
        const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        const heading = Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz;
        // lead vehicle, or crossing traffic already inside our path (break symmetric standoffs by index, with 6s deadlock fallback)
        const crossing = heading <= 0.5;
        const shouldYield = !crossing || o.v > 0.2 || (v.stopped < 6 && (oi < vi || o.stopped < 2.5));
        if (along > 0 && side < (crossing ? 2.2 : 1.6) && heading > -0.5 && shouldYield)
          gap = Math.min(gap, along - front - SPEC[o.type].len / 2 - 1.4);
      }
      // people and the delivery robot
      for (const o of obstacles) {
        const dx = o.x - v.x, dz = o.z - v.z;
        if (Math.abs(dx) > 20 || Math.abs(dz) > 20) continue;
        const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (along > 0 && side < (v.type === "bus" ? 1.8 : 1.4)) gap = Math.min(gap, along - front - 1.2);
      }
      const cruise = spec.max * (1 - wet * 0.25);
      const want = gap < 1e8 ? Math.min(cruise, Math.sqrt(Math.max(0, gap) * 5)) : cruise;
      v.braking = want < v.v - 0.4;
      v.v += Math.max(-9 * dt, Math.min(2.4 * dt, want - v.v));
      v.stopped = v.v < 0.2 ? v.stopped + dt : 0;
      v.s += v.v * dt;
      while (v.s > this.edges[v.edge].len) {
        const cur = this.edges[v.edge];
        v.s -= cur.len;
        const next = (this.out.get(cur.b) ?? []).filter((k) => this.edges[k].b !== cur.a);
        if (!next.length) { this.respawn(v, focus); break; }
        let total = 0;
        const weights = next.map((k) => { const n = this.edges[k]; const w = Math.pow(Math.max(0.05, n.dx * cur.dx + n.dz * cur.dz + 0.2), 3); total += w; return w; });
        let r = Math.random() * total, pick = 0;
        while (r > weights[pick] && pick < next.length - 1) r -= weights[pick++];
        v.edge = next[pick];
      }
      if (v.stopped > 45) this.respawn(v, focus);
      this.place(v, false, dt);
    }
  }

  render() {
    const idx = new Map<VType, number>();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const v = this.vehicles[vi];
      const i = idx.get(v.type) ?? 0;
      idx.set(v.type, i + 1);
      const ms = this.meshes.get(v.type)!;
      q.setFromAxisAngle(up, v.yaw);
      m.compose(p.set(v.x, v.y, v.z), q, one);
      ms.body.setMatrixAt(i, m); ms.dark.setMatrixAt(i, m);
      if (this.blobs) {
        const two = SPEC[v.type].len < 2.5;
        this.blobs.setMatrixAt(vi, m.compose(p.set(v.x, v.y + 0.025, v.z), q, sc.set(two ? 0.9 : 2.9, 1, SPEC[v.type].len * 1.2)));
      }
      if (this.dirty) ms.body.setColorAt(i, c.setHex(v.type === "bus" ? 0xffffff : v.color));
    }
    if (this.blobs) this.blobs.instanceMatrix.needsUpdate = true;
    for (const ms of this.meshes.values()) {
      ms.body.instanceMatrix.needsUpdate = ms.dark.instanceMatrix.needsUpdate = true;
      if (this.dirty && ms.body.instanceColor) ms.body.instanceColor.needsUpdate = true;
    }
    this.dirty = false;
  }
}
