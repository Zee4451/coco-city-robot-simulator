// Instanced pedestrians with A* sidewalk navigation and a small behaviour state machine.
import * as THREE from "three";
import { HALF, hash } from "../world/district";
import { NRES, NW, Surf, heightAt, navCost, navIndex, navPos, reachable, surfaceAt } from "../world/raster";
import type { Nav, Pt } from "../nav/nav";
import { junctionNear, lightState } from "./signals";
import type { Vehicle } from "./traffic";
import { blobGeometry, blobMaterial, box, cyl, merge, part } from "../world/textures";

export type PedKind = "walker" | "couple" | "group" | "jogger" | "elderly" | "wheelchair" | "stroller" | "phone" | "shopper" | "dog";
const KINDS: PedKind[] = ["walker", "couple", "jogger", "phone", "shopper", "walker", "elderly", "stroller", "dog", "group", "wheelchair", "walker", "couple", "shopper"];
const SKIN = [0xf1c9a5, 0xc68e6a, 0x8d5a3b, 0xe0ac86, 0x5c3a28];
const SHIRT = [0xd9534f, 0x3d7ab8, 0xf0f0ea, 0x2f2f35, 0x5aa469, 0xe6b84a, 0x8e6bb5, 0x2f8f9d, 0xe98a5b, 0x9aa5b1];
const PANTS = [0x26354a, 0x3b3b3f, 0x6b5a48, 0x1d2230, 0x8a8f98, 0x4a5a3a];
const HAIR = [0x1a120d, 0x3b2416, 0x6e4a2a, 0xc8a25a, 0x8a8a8a];

export interface Ped {
  kind: PedKind; x: number; z: number; y: number; yaw: number; speed: number; base: number; phase: number;
  path: Pt[]; i: number; requesting: boolean; pause: number; blockedT: number; scale: number;
  skin: number; shirt: number; pants: number; hair: number;
  leader: Ped | null; slot: number; active: boolean; scripted: boolean; spawnGen: number; hasUmbrella: boolean;
}

type Part = "torso" | "head" | "hair" | "leg" | "arm" | "bag" | "phone" | "cane" | "stroller" | "wheelchair" | "dog" | "umbrella";

function geometries(): Record<Part, THREE.BufferGeometry> {
  const torso = new THREE.CapsuleGeometry(0.17, 0.36, 4, 10); torso.scale(1.24, 1, 0.74); torso.translate(0, 1.17, 0);
  const head = new THREE.SphereGeometry(0.128, 12, 10); head.translate(0, 1.62, 0);
  const hair = new THREE.SphereGeometry(0.138, 12, 8, 0, Math.PI * 2, 0, 1.75); hair.rotateX(-0.35); hair.translate(0, 1.64, -0.01);
  const leg = merge([part(new THREE.CapsuleGeometry(0.072, 0.68, 3, 8), 0xffffff, 0, -0.4, 0), part(box(0.13, 0.08, 0.25), 0x333333, 0, -0.82, 0.05)]);
  const arm = merge([part(new THREE.CapsuleGeometry(0.05, 0.48, 3, 6), 0xffffff, 0, -0.27, 0), part(new THREE.SphereGeometry(0.048, 6, 5), 0xc89878, 0, -0.58, 0)]);
  const wheel = (x: number, y: number, z: number, r: number) => part(new THREE.TorusGeometry(r, 0.025, 5, 14), 0x1a1a1c, x, y, z, 0, Math.PI / 2);
  const stroller = merge([part(box(0.46, 0.26, 0.6), 0x3a4a66, 0, 0.68, 0.68), part(new THREE.SphereGeometry(0.27, 10, 6, 0, 6.3, 0, 1.4), 0x2c3a52, 0, 0.82, 0.52),
    part(box(0.03, 0.6, 0.03), 0x777777, -0.2, 0.62, 0.34, 0.7), part(box(0.03, 0.6, 0.03), 0x777777, 0.2, 0.62, 0.34, 0.7), part(box(0.44, 0.04, 0.04), 0x222222, 0, 0.99, 0.3),
    wheel(-0.23, 0.14, 0.45, 0.12), wheel(0.23, 0.14, 0.45, 0.12), wheel(-0.23, 0.14, 0.95, 0.12), wheel(0.23, 0.14, 0.95, 0.12)]);
  const wheelchair = merge([wheel(-0.3, 0.3, -0.06, 0.28), wheel(0.3, 0.3, -0.06, 0.28), wheel(-0.22, 0.09, 0.45, 0.07), wheel(0.22, 0.09, 0.45, 0.07),
    part(box(0.48, 0.06, 0.45), 0x1f2937, 0, 0.5, 0.05), part(box(0.48, 0.5, 0.05), 0x1f2937, 0, 0.77, -0.18), part(box(0.36, 0.03, 0.18), 0x555555, 0, 0.14, 0.5)]);
  const dog = merge([part(new THREE.CapsuleGeometry(0.12, 0.3, 3, 8), 0xb07b46, 0.55, 0.34, 0.45, Math.PI / 2), part(new THREE.SphereGeometry(0.11, 8, 6), 0xb07b46, 0.55, 0.49, 0.75),
    part(box(0.07, 0.07, 0.1), 0x3a281a, 0.55, 0.47, 0.86), part(box(0.04, 0.2, 0.04), 0xb07b46, 0.55, 0.5, 0.16, -0.6), part(box(0.06, 0.26, 0.06), 0x8c5f34, 0.49, 0.13, 0.3), part(box(0.06, 0.26, 0.06), 0x8c5f34, 0.61, 0.13, 0.3),
    part(box(0.06, 0.26, 0.06), 0x8c5f34, 0.49, 0.13, 0.62), part(box(0.06, 0.26, 0.06), 0x8c5f34, 0.61, 0.13, 0.62), part(box(0.012, 0.012, 0.7), 0xcc2222, 0.42, 0.68, 0.4, 0.65, 0.35)]);
  const bag = new THREE.BoxGeometry(0.1, 0.3, 0.26); bag.translate(0.31, 0.62, 0);
  const phone = new THREE.BoxGeometry(0.07, 0.13, 0.015); phone.translate(-0.06, 1.3, 0.3);
  const cane = cyl(0.014, 0.014, 0.9, 5); cane.translate(-0.33, 0.45, 0.12);
  const umbrella = merge([part(new THREE.ConeGeometry(0.62, 0.24, 10), 0xffffff, -0.1, 2.12, 0.05), part(cyl(0.012, 0.012, 0.9, 5), 0x333333, -0.1, 1.62, 0.14)]);
  return { umbrella, torso, head, hair, leg, arm, bag, phone, cane, stroller, wheelchair, dog };
}

export class Pedestrians {
  peds: Ped[] = [];
  group = new THREE.Group();
  private mesh = {} as Record<Part, THREE.InstancedMesh>;
  private walkable: number[] = [];
  private pendingPaths = 0;
  private spawnT = 0;
  private raining = false;
  private blobs: THREE.InstancedMesh | null = null;

  constructor(private nav: Nav, count: number, shadows: boolean, extra = 24) {
    for (let k = 0; k < NW * NW; k++) if (navCost[k] && navCost[k] <= 12 && reachable[k]) this.walkable.push(k);
    const geos = geometries();
    const max = count + extra;
    for (const key of Object.keys(geos) as Part[]) {
      const vc = key === "leg" || key === "arm" || key === "stroller" || key === "wheelchair" || key === "dog" || key === "umbrella";
      const mat = new THREE.MeshStandardMaterial({ vertexColors: vc, roughness: 0.8, color: key === "phone" ? 0x111318 : key === "cane" ? 0x5a4632 : 0xffffff });
      const m = new THREE.InstancedMesh(geos[key], mat, key === "leg" || key === "arm" ? max * 2 : max);
      m.frustumCulled = false;
      m.castShadow = shadows && (key === "torso" || key === "leg" || key === "head");
      this.mesh[key] = m;
      this.group.add(m);
    }
    if (!shadows) {
      this.blobs = new THREE.InstancedMesh(blobGeometry(0.85, 0.85), blobMaterial(), max);
      this.blobs.frustumCulled = false;
      this.group.add(this.blobs);
    }
    for (let i = 0; i < count; i++) this.peds.push(this.make(i));
  }

  private make(i: number): Ped {
    const prev = this.peds[i - 1];
    // companions follow a leader (couples and groups)
    let leader: Ped | null = null, slot = 0;
    if (prev?.kind === "couple" && !prev.leader) { leader = prev; slot = 1; }
    else if (prev?.kind === "group" && prev.slot < 2) { leader = prev.leader ?? prev; slot = prev.slot + 1; }
    const kind = leader ? leader.kind : KINDS[i % KINDS.length];
    const base = kind === "jogger" ? 2.9 : kind === "elderly" ? 0.7 : kind === "phone" ? 0.85 : kind === "wheelchair" ? 1.0 : 1.15 + hash(i) * 0.35;
    const pick = (a: number[], s: number) => a[Math.floor(hash(i, s) * a.length)];
    return { kind, x: 0, z: 0, y: 0, yaw: 0, speed: 0, base, phase: i, path: [], i: 0, requesting: false, pause: 0, blockedT: 0, scale: 0.93 + hash(i, 9) * 0.13,
      skin: pick(SKIN, 1), shirt: pick(SHIRT, 2), pants: pick(PANTS, 3), hair: kind === "elderly" ? 0xc9c9c9 : pick(HAIR, 4), leader, slot, active: false, scripted: false,
      spawnGen: 0, hasUmbrella: hash(i, 11) > 0.2 };
  }

  private randomNear(x: number, z: number, min: number, max: number): Pt | null {
    for (let t = 0; t < 40; t++) {
      const a = Math.random() * 6.283, r = min + Math.random() * (max - min);
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (Math.abs(px) > HALF - 5 || Math.abs(pz) > HALF - 5) continue;
      const k = navIndex(px, pz);
      if (navCost[k] && navCost[k] <= 12 && reachable[k]) return navPos(k);
    }
    return null;
  }

  private spawn(p: Ped, x: number, z: number, min: number, max: number) {
    if (p.leader) {
      if (!p.leader.active) return;
      p.spawnGen++; p.requesting = false;
      p.x = p.leader.x + p.slot * 0.3; p.z = p.leader.z - p.slot * 0.4; p.active = true; return;
    }
    const at = this.randomNear(x, z, min, max) ?? (this.walkable.length ? navPos(this.walkable[Math.floor(Math.random() * this.walkable.length)]) : null);
    if (!at) return;
    p.spawnGen++; p.requesting = false;
    p.x = at.x + (Math.random() - 0.5) * NRES * 0.5; p.z = at.z + (Math.random() - 0.5) * NRES * 0.5;
    p.path = []; p.i = 0; p.active = true; p.pause = 0; p.yaw = Math.random() * 6.28;
  }

  /** A pedestrian with a fixed route (challenge events / temporary blockers) */
  scripted(kind: PedKind, from: Pt, to: Pt, speed: number) {
    if (this.peds.length >= this.mesh.torso.instanceMatrix.count) return;
    const p = this.make(this.peds.length);
    Object.assign(p, { kind, leader: null, x: from.x, z: from.z, path: [from, to], base: speed, active: true, scripted: true });
    this.peds.push(p);
  }
  clearScripted() { this.peds = this.peds.filter((p) => !p.scripted); }

  update(dt: number, time: number, robot: { x: number; z: number; v: number; fx: number; fz: number }, cars: Vehicle[], rain: number) {
    this.spawnT -= dt;
    this.raining = rain > 0;
    const respawn = this.spawnT <= 0;
    if (respawn) this.spawnT = 0.5;
    for (const p of this.peds) {
      const far = Math.hypot(p.x - robot.x, p.z - robot.z);
      if (!p.active || (respawn && far > 95 && !p.scripted)) { this.spawn(p, robot.x, robot.z, p.active ? 38 : 6, p.active ? 80 : 70); continue; }
      let tx = p.x, tz = p.z, want = p.base * (rain && p.kind !== "jogger" ? 1 + rain * 0.35 : 1);
      if (p.leader) {
        const l = p.leader, side = p.slot === 1 ? 0.62 : -0.62;
        tx = l.x + Math.cos(l.yaw) * side; tz = l.z - Math.sin(l.yaw) * side;
        const d = Math.hypot(tx - p.x, tz - p.z);
        want = d > 0.25 ? Math.min(l.base * 1.4, d * 2) : 0;
        if (l.speed > 0.2 && d < 1) { tx += Math.sin(l.yaw); tz += Math.cos(l.yaw); want = l.speed; }
        if (d > 15) { p.x = l.x; p.z = l.z; }
      } else if (p.i < p.path.length) {
        tx = p.path[p.i].x; tz = p.path[p.i].z;
        if (Math.hypot(tx - p.x, tz - p.z) < 0.6) {
          p.i++;
          if (p.i < p.path.length) { tx = p.path[p.i].x; tz = p.path[p.i].z; }
          else { want = 0; if (Math.random() < 0.3) p.pause = 1 + Math.random() * 4; }
        }
      } else {
        want = 0;
        if (p.scripted) p.path.reverse(), (p.i = 1);
        else if (p.pause <= 0 && !p.requesting && this.pendingPaths < 2) {
          const goal = this.randomNear(p.x, p.z, 20, 55);
          if (goal) {
            const gen = p.spawnGen;
            p.requesting = true; this.pendingPaths++;
            void this.nav.route({ x: p.x, z: p.z }, goal, [], 8000).then((r) => {
              this.pendingPaths--;
              if (p.spawnGen !== gen) return;
              p.requesting = false; p.path = r ?? []; p.i = 1;
              if (!r) p.pause = 2;
            });
          }
        }
      }
      if (p.pause > 0) { p.pause -= dt; want = 0; }
      let dx = tx - p.x, dz = tz - p.z;
      const d = Math.hypot(dx, dz) || 1;
      dx /= d; dz /= d;

      // wait at the kerb for a walk signal / gap in traffic
      const here = surfaceAt(p.x, p.z);
      if (want > 0 && here !== Surf.ROAD && here !== Surf.CROSSING) {
        const s = surfaceAt(p.x + dx * 1.1, p.z + dz * 1.1);
        if (s === Surf.CROSSING || s === Surf.ROAD) {
          const j = junctionNear(p.x, p.z, 18);
          if (j) { if (lightState(j, Math.abs(dx) > Math.abs(dz) ? 0 : 1, time) !== "green") want = 0; }
          else if (cars.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 11 && c.v > 1.5 && (p.x - c.x) * c.vx + (p.z - c.z) * c.vz > 0)) want = 0;
        }
      }
      // react to the robot: slow, sidestep, or stop (phone users notice late)
      const rx = robot.x - p.x, rz = robot.z - p.z, rd = Math.hypot(rx, rz);
      const notice = p.kind === "phone" ? 0.9 : 1.9;
      if (rd < notice && (rx * dx + rz * dz) / (rd || 1) > 0.3) {
        const side = rx * dz - rz * dx > 0 ? 1 : -1; // steer away from the robot
        const nx = dx - dz * side * 1.3, nz = dz + dx * side * 1.3, n = Math.hypot(nx, nz);
        dx = nx / n; dz = nz / n;
        p.blockedT += dt;
        want = rd < 0.85 && p.blockedT < 3 ? 0 : want * 0.7;
      } else p.blockedT = Math.max(0, p.blockedT - dt);
      // separation
      for (const o of this.peds) {
        if (o === p || !o.active) continue;
        const ox = p.x - o.x, oz = p.z - o.z;
        if (Math.abs(ox) > 0.7 || Math.abs(oz) > 0.7) continue;
        const od = Math.hypot(ox, oz) || 0.01;
        if (od < 0.55) { p.x += (ox / od) * dt * 0.6; p.z += (oz / od) * dt * 0.6; }
      }
      if (rd < 0.62) { p.x -= (rx / (rd || 1)) * (0.62 - rd); p.z -= (rz / (rd || 1)) * (0.62 - rd); }

      p.speed += (want - p.speed) * Math.min(1, dt * 5);
      if (p.speed > 0.05) {
        const nx = p.x + dx * p.speed * dt, nz = p.z + dz * p.speed * dt;
        if (surfaceAt(nx, nz) !== Surf.BUILDING) { p.x = nx; p.z = nz; }
        else { p.path = []; p.pause = 0.5; }
        const yaw = Math.atan2(dx, dz);
        p.yaw += Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)) * Math.min(1, dt * 8);
        p.phase += dt * p.speed * (p.kind === "jogger" ? 3.4 : 4.4);
      }
      p.y = heightAt(p.x, p.z);
    }
  }

  render() {
    const counts = {} as Record<Part, number>;
    for (const k of Object.keys(this.mesh) as Part[]) counts[k] = 0;
    const base = new THREE.Matrix4(), m = new THREE.Matrix4(), l = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    const put = (k: Part, mat: THREE.Matrix4, color?: number) => {
      const i = counts[k]++;
      this.mesh[k].setMatrixAt(i, mat);
      if (color !== undefined) this.mesh[k].setColorAt(i, c.setHex(color));
    };
    for (const p of this.peds) {
      if (!p.active) continue;
      const sit = p.kind === "wheelchair";
      const bob = p.speed > 0.1 ? Math.abs(Math.sin(p.phase)) * (p.kind === "jogger" ? 0.07 : 0.025) : 0;
      q.setFromAxisAngle(up, p.yaw);
      base.compose(v.set(p.x, p.y + bob, p.z), q, s.setScalar(p.scale));
      const lean = p.kind === "elderly" ? 0.22 : p.kind === "jogger" ? 0.14 : 0;
      m.copy(base);
      if (sit) m.multiply(l.makeTranslation(0, -0.32, -0.05));
      if (lean) m.multiply(l.makeTranslation(0, 0.9, 0)).multiply(l.makeRotationX(lean)).multiply(l.makeTranslation(0, -0.9, 0));
      put("torso", m, p.shirt); put("head", m, p.skin); put("hair", m, p.hair);
      const swing = p.speed > 0.1 ? Math.sin(p.phase) * (p.kind === "jogger" ? 0.85 : 0.5) : 0;
      for (const side of [-1, 1]) {
        const lm = m.clone().multiply(l.makeTranslation(side * 0.1, 0.86, 0));
        lm.multiply(l.makeRotationX(sit ? -1.45 : swing * side));
        put("leg", lm, p.pants);
        const am = m.clone().multiply(l.makeTranslation(side * 0.235, 1.4, 0));
        const armX = p.kind === "stroller" || sit ? -0.9 : p.kind === "phone" && side < 0 ? -1.15 : -swing * side;
        am.multiply(l.makeRotationX(armX)).multiply(l.makeRotationZ(side * 0.08));
        put("arm", am, p.shirt);
      }
      if (p.kind === "shopper") put("bag", base, [0xf4efe2, 0xe3268f, 0x2c8a5a][p.slot % 3 || Math.floor(p.shirt % 3)]);
      if (p.kind === "phone") put("phone", base);
      if (p.kind === "elderly") put("cane", base);
      if (p.kind === "stroller") put("stroller", base);
      if (sit) put("wheelchair", base);
      if (p.kind === "dog") put("dog", base);
      if (this.raining && p.kind !== "jogger" && p.kind !== "phone" && p.hasUmbrella) put("umbrella", base, p.pants === PANTS[0] ? 0x222a33 : p.shirt);
      if (this.blobs) this.blobs.setMatrixAt(counts.torso - 1, l.makeTranslation(p.x, p.y + 0.02, p.z));
    }
    if (this.blobs) { this.blobs.count = counts.torso; this.blobs.instanceMatrix.needsUpdate = true; }
    for (const k of Object.keys(this.mesh) as Part[]) {
      const im = this.mesh[k];
      im.count = counts[k];
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }
}
