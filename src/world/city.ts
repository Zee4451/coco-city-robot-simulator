// Chunk-streamed city built from the real district data.
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { D, HALF, centroid, elevation, hash, type Building } from "./district";
import { CURB, RES, Surf, W, navCost, navIndex, off, surfaceAt, type, heightAt } from "./raster";
import { canvasTex, facadeAtlas, groundTex, storefront } from "./textures";
import { PROP_COLLIDER, propGeometry, type PropKind } from "./props";
import { JUNCTIONS, lightState } from "../agents/signals";
import type { Profile } from "../engine/settings";

export const CHUNK = 90;
const NC = Math.ceil((HALF * 2) / CHUNK);

export interface PropInst { kind: PropKind; x: number; z: number; yaw: number; color?: number; s?: number }
export interface SignSpot { x: number; y: number; z: number; yaw: number; name: string; sub: string }

interface Chunk {
  cx: number; cz: number; x: number; z: number;
  group: THREE.Group | null; detail: THREE.Group | null; far: THREE.Object3D | null;
  buildings: Building[]; props: PropInst[]; roads: { ax: number; az: number; bx: number; bz: number; w: number; ow: number; lanes: number }[];
  crossings: number[][]; signs: SignSpot[];
  colliders: RAPIER.Collider[];
}

/** Accumulates quads/triangles for one material */
class Builder {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = [];
  tri(a: number[], b: number[], c: number[], n: number[], uva: number[], uvb: number[], uvc: number[], color: THREE.Color) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    const v = d >= 0 ? [a, b, c] : [a, c, b], t = d >= 0 ? [uva, uvb, uvc] : [uva, uvc, uvb];
    for (let i = 0; i < 3; i++) {
      this.pos.push(v[i][0], v[i][1], v[i][2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(t[i][0], t[i][1]); this.col.push(color.r, color.g, color.b);
    }
  }
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], color: THREE.Color, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    this.tri(a, b, c, n, [u0, v0], [u1, v0], [u1, v1], color);
    this.tri(a, c, d, n, [u0, v0], [u1, v1], [u0, v1], color);
  }
  /** axis-aligned box rotated about y */
  box(cx: number, cy: number, cz: number, w: number, h: number, d: number, yaw: number, color: THREE.Color) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const p = (x: number, y: number, z: number) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const x = w / 2, y = h / 2, z = d / 2;
    this.quad(p(-x, -y, z), p(x, -y, z), p(x, y, z), p(-x, y, z), [s, 0, c], color);
    this.quad(p(x, -y, -z), p(-x, -y, -z), p(-x, y, -z), p(x, y, -z), [-s, 0, -c], color);
    this.quad(p(x, -y, z), p(x, -y, -z), p(x, y, -z), p(x, y, z), [c, 0, -s], color);
    this.quad(p(-x, -y, -z), p(-x, -y, z), p(-x, y, z), p(-x, y, -z), [-c, 0, s], color);
    this.quad(p(-x, y, z), p(x, y, z), p(x, y, -z), p(-x, y, -z), [0, 1, 0], color);
  }
  mesh(mat: THREE.Material, shadows = true) {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = shadows; m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    return m;
  }
}

const AWNING = [0xb03a2e, 0x1f6f5f, 0x2c3e70, 0xd08c2e, 0x222222, 0x7d3c98];
const TINTS = [0xffffff, 0xf3e2c7, 0xdfe8ee, 0xf1d6cc, 0xe3ead8, 0xfff3d6, 0xd9d9d9, 0xe8c9a8];

export class City {
  root = new THREE.Group();
  chunks: Chunk[] = [];
  props: PropInst[] = [];
  signSpots: SignSpot[] = [];
  mapCanvas!: HTMLCanvasElement;
  mats!: ReturnType<City["makeMaterials"]>;
  private propGeos = new Map<PropKind, THREE.BufferGeometry>();
  private poolGeo = new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2);
  private lampHead = new THREE.BoxGeometry(0.28, 0.04, 0.45);
  private signalLamp = new THREE.SphereGeometry(0.1, 8, 6);
  private signalMeshes: { mesh: THREE.InstancedMesh; items: { j: (typeof JUNCTIONS)[0]; axis: 0 | 1; slot: number }[] }[] = [];
  private queue: Chunk[] = [];
  private signTextures = new Map<Chunk, THREE.Texture>();
  loaded = 0;
  lamps: { x: number; y: number; z: number }[] = [];

  constructor(private profile: Profile, private world: RAPIER.World, private kinds: Map<number, string>) {
    this.mats = this.makeMaterials();
    for (let cz = 0; cz < NC; cz++) for (let cx = 0; cx < NC; cx++)
      this.chunks.push({ cx, cz, x: -HALF + (cx + 0.5) * CHUNK, z: -HALF + (cz + 0.5) * CHUNK, group: null, detail: null, far: null, buildings: [], props: [], roads: [], crossings: [], signs: [], colliders: [] });
  }

  private chunkAt(x: number, z: number) {
    const cx = Math.floor((x + HALF) / CHUNK), cz = Math.floor((z + HALF) / CHUNK);
    return cx < 0 || cz < 0 || cx >= NC || cz >= NC ? null : this.chunks[cz * NC + cx];
  }

  private makeMaterials() {
    const simple = this.profile.simple;
    const mat = (o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial => {
      if (!simple) return new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });
      const { roughness: _r, metalness: _m, envMapIntensity: _e, ...rest } = o;
      return new THREE.MeshLambertMaterial(rest);
    };
    const fa = facadeAtlas();
    const facade = mat({ map: fa.map, emissiveMap: fa.emissive, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: 0.6, metalness: 0.12 });
    const sf = storefront();
    return {
      facade,
      store: mat({ map: sf.map, emissiveMap: sf.emissive, emissive: 0xffffff, emissiveIntensity: 0.05, vertexColors: true, roughness: 0.45, metalness: 0.1 }),
      roof: mat({ map: groundTex.lot(), vertexColors: true, roughness: 0.95 }),
      trim: mat({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }),
      asphalt: mat({ map: groundTex.asphalt(), vertexColors: true, roughness: 0.93 }),
      concrete: mat({ map: groundTex.concrete(), vertexColors: true, roughness: 0.9 }),
      lot: mat({ map: groundTex.lot(), vertexColors: true, roughness: 0.95 }),
      pavers: mat({ map: groundTex.pavers(), vertexColors: true, roughness: 0.85 }),
      grass: mat({ map: groundTex.grass(), vertexColors: true, roughness: 1 }),
      paint: mat({ vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }),
      prop: mat({ vertexColors: true, roughness: 0.65, metalness: 0.1 }),
      puddle: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.04, metalness: 0.85, transparent: true, opacity: 0, depthWrite: false }),
      lampHead: new THREE.MeshBasicMaterial({ color: 0x777777 }),
      pool: new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,210,140,.55)"); r.addColorStop(1, "rgba(255,210,140,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }, false), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
      far: new THREE.MeshLambertMaterial({ vertexColors: true }),
    };
  }

  // ---------------- one-time layout ----------------
  private addProp(kind: PropKind, x: number, z: number, yaw: number, o: Partial<PropInst> = {}) {
    if (Math.abs(x) > HALF - 2 || Math.abs(z) > HALF - 2 || surfaceAt(x, z) === Surf.BUILDING) return false;
    const c = this.chunkAt(x, z);
    if (!c) return false;
    const p = { kind, x, z, yaw, ...o };
    c.props.push(p); this.props.push(p);
    const col = PROP_COLLIDER[kind];
    if (col) {
      const r = Math.max(col[0], col[2]);
      for (let a = -r; a <= r; a += 0.7) {
        const k = navIndex(x + (col[0] >= col[2] ? Math.cos(yaw) * a : Math.sin(yaw) * a), z + (col[0] >= col[2] ? -Math.sin(yaw) * a : Math.cos(yaw) * a));
        if (kind === "parked") navCost[k] = 0;
        else if (navCost[k]) navCost[k] = Math.max(navCost[k], 60);
      }
    }
    if (kind === "lamp") this.lamps.push({ x: x + Math.sin(yaw), y: heightAt(x, z) + 5, z: z + Math.cos(yaw) });
    return true;
  }

  layout(keepClear: { x: number; z: number }[]) {
    const clear = (x: number, z: number, r = 7) => keepClear.every((k) => Math.hypot(k.x - x, k.z - z) > r);
    const walk = (x: number, z: number) => { const s = surfaceAt(x, z); return (s === Surf.SIDEWALK || s === Surf.LOT || s === Surf.PLAZA) && clear(x, z); };
    // street furniture along real road centre lines
    D.roads.forEach((r, ri) => {
      let dist = 0;
      for (let s = 0; s + 3 < r.p.length; s += 2) {
        const ax = r.p[s], az = r.p[s + 1], bx = r.p[s + 2], bz = r.p[s + 3];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.1) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len, nx = -dz, nz = dx;
        const c = this.chunkAt((ax + bx) / 2, (az + bz) / 2);
        c?.roads.push({ ax, az, bx, bz, w: r.w, ow: r.ow, lanes: r.lanes });
        const palms = /Ocean|2nd|4th|Colorado/.test(r.n || "");
        for (let t = 3 - (dist % 3); t < len; t += 3, dist += 3) {
          const step = Math.round(dist / 3), x = ax + dx * t, z = az + dz * t;
          for (const side of [-1, 1]) {
            const at = (o: number): [number, number] => [x + nx * o * side, z + nz * o * side];
            const face = Math.atan2(-nx * side, -nz * side);
            const edge = at(r.w / 2 + 0.55);
            const h = hash(ri * 13 + step, side);
            if (walk(...edge)) {
              if (step % 10 === (side > 0 ? 0 : 5)) this.addProp("lamp", ...edge, face);
              else if (step % 6 === 2) this.addProp(palms || h < 0.25 ? "palm" : "tree", ...edge, h * 6.3, { s: 0.85 + h * 0.3 });
              else if (step % 17 === 7 && h < 0.6) this.addProp("trash", ...edge, face);
              else if (step % 29 === 9 && h < 0.5) this.addProp("hydrant", ...edge, face);
              else if (step % 23 === 4 && h < 0.45) this.addProp("bench", ...edge, face + Math.PI);
              else if (step % 31 === 15 && h < 0.5) this.addProp("bikerack", ...edge, face + Math.PI / 2);
            }
            const park = at(r.w / 2 - 1.05);
            if (r.w >= 9 && step % 3 === (side > 0 ? 0 : 1) && h > 0.62 && surfaceAt(...park) === Surf.ROAD && !JUNCTIONS.some((j) => Math.hypot(j.x - park[0], j.z - park[1]) < 22) && clear(...park, 9)) {
              const clearRoad = [-4, -2, 2, 4].every((o) => surfaceAt(park[0] + dx * o, park[1] + dz * o) === Surf.ROAD);
              if (clearRoad) this.addProp("parked", ...park, Math.atan2(dx * side, dz * side), { color: [0xdfe3e6, 0x22262b, 0x8c1f28, 0x2b4f7e, 0x9aa1a8, 0x3d6b52][Math.floor(hash(step, ri) * 6)] });
            }
          }
        }
      }
    });
    for (let i = 0; i < D.trees.length; i += 2) {
      const x = D.trees[i], z = D.trees[i + 1], s = surfaceAt(x, z);
      if (s !== Surf.ROAD && clear(x, z, 4)) this.addProp(hash(x, z) < 0.35 ? "palm" : "tree", x, z, hash(z, x) * 6, { s: 0.8 + hash(x) * 0.4 });
    }
    for (const p of D.plazas) {
      if (!p.line) continue;
      for (let s = 0; s + 3 < p.line.length; s += 2) {
        const ax = p.line[s], az = p.line[s + 1], bx = p.line[s + 2], bz = p.line[s + 3], len = Math.hypot(bx - ax, bz - az);
        if (len < 1e-4) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        for (let t = 4; t < len; t += 6) for (const side of [-1, 1]) {
          const o = (p.w! / 2 - 3.5) * side, x = ax + dx * t - dz * o, z = az + dz * t + dx * o, k = Math.floor(t / 6 + s) % 5;
          if (surfaceAt(x, z) !== Surf.PLAZA || !clear(x, z)) continue;
          this.addProp((["palm", "planter", "bench", "tree", "cafe"] as const)[k], x, z, Math.atan2(dz * side, -dx * side), { s: 0.9 });
        }
      }
    }
    for (let i = 0; i < D.busStops.length; i += 2) {
      const x = D.busStops[i], z = D.busStops[i + 1];
      // shift onto the nearest sidewalk cell
      search: for (let r = 1; r < 12; r += 0.5) for (let a = 0; a < 6.28; a += 0.4) {
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (surfaceAt(px, pz) === Surf.SIDEWALK && clear(px, pz) && !this.props.some((o) => o.kind === "shelter" && Math.hypot(o.x - px, o.z - pz) < 20)) { this.addProp("shelter", px, pz, Math.atan2(x - px, z - pz)); break search; }
      }
    }
    // parked cars inside mapped surface parking lots
    for (const p of D.parking) {
      const c = centroid(p);
      for (let gx = -24; gx <= 24; gx += 3) for (let gz = -18; gz <= 18; gz += 9) {
        const x = c.x + gx, z = c.z + gz;
        if (hash(x, z) > 0.45 || !clear(x, z, 9)) continue;
        if ([[0, -2.4], [0, 2.4], [1.2, 0], [-1.2, 0]].every(([ox, oz]) => surfaceAt(x + ox, z + oz) === Surf.PARKING)) this.addProp("parked", x, z, 0, { color: [0xdfe3e6, 0x22262b, 0x8c1f28, 0x2b4f7e, 0x9aa1a8][Math.floor(hash(z, x) * 5)] });
      }
    }
    // permanent pavement defects
    for (let i = 0; i < 260; i++) {
      const x = (hash(i, 7) - 0.5) * HALF * 1.8, z = (hash(i, 11) - 0.5) * HALF * 1.8, s = surfaceAt(x, z);
      if (s === Surf.SIDEWALK && i % 2) this.addProp("roots", x, z, i);
      else if (s === Surf.ROAD || s === Surf.PARKING) this.addProp("pothole", x, z, i);
      if (s === Surf.ROAD || s === Surf.SIDEWALK) this.addProp("puddle", x + 2.2, z + 1.4, i * 1.7, { s: 0.6 + hash(i) });
    }
    for (const b of D.buildings) { const c = centroid(b.p); this.chunkAt(c.x, c.z)?.buildings.push(b); }
    for (const c of D.crossings) this.chunkAt(c.p[0], c.p[1])?.crossings.push(c.p);
    for (const s of this.signSpots) this.chunkAt(s.x, s.z)?.signs.push(s);
    this.buildBase();
    this.buildSignals();
    this.buildFar();
  }

  private buildBase() {
    const cv = document.createElement("canvas");
    cv.width = cv.height = W;
    const g = cv.getContext("2d")!, img = g.createImageData(W, W);
    const cols = [[148, 145, 138], [186, 182, 172], [196, 150, 122], [96, 132, 70], [112, 114, 120], [78, 80, 86], [190, 190, 196], [120, 104, 96]];
    for (let k = 0; k < W * W; k++) { const c = cols[type[k]]; img.data[k * 4] = c[0]; img.data[k * 4 + 1] = c[1]; img.data[k * 4 + 2] = c[2]; img.data[k * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    this.mapCanvas = cv;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
    const geo = new THREE.PlaneGeometry(HALF * 2, HALF * 2, 120, 120).rotateX(-Math.PI / 2);
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) { p.setY(i, elevation(p.getX(i), p.getZ(i)) - 0.35); uv.setXY(i, (p.getX(i) + HALF) / (HALF * 2), (p.getZ(i) + HALF) / (HALF * 2)); }
    geo.computeVertexNormals();
    this.root.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex })));
    // surrounding terrain skirt matching edge elevation outward to the horizon
    const skirtBd = new Builder(), skirtCol = new THREE.Color(0x8b877e);
    const SEG = 60, OUTER = 2600 / HALF;
    const edgePt = (px: number, pz: number, out: boolean) => {
      const e = elevation(px, pz);
      return out ? [px * OUTER, Math.max(-0.6, e - 0.6), pz * OUTER] : [px, e - 0.35, pz];
    };
    const sides: [number, number, number, number][] = [
      [-HALF, -HALF, HALF, -HALF],
      [HALF, -HALF, HALF, HALF],
      [HALF, HALF, -HALF, HALF],
      [-HALF, HALF, -HALF, -HALF],
    ];
    for (const [ax, az, bx, bz] of sides) {
      for (let i = 0; i < SEG; i++) {
        const t0 = i / SEG, t1 = (i + 1) / SEG;
        const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0;
        const x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
        skirtBd.quad(edgePt(x0, z0, false), edgePt(x1, z1, false), edgePt(x1, z1, true), edgePt(x0, z0, true), [0, 1, 0], skirtCol);
      }
    }
    const skirt = skirtBd.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }), false);
    if (skirt) this.root.add(skirt);
    const oe = -Math.SQRT1_2 * Math.cos(D.theta) + Math.SQRT1_2 * Math.sin(D.theta), oz = Math.SQRT1_2 * Math.sin(D.theta) + Math.SQRT1_2 * Math.cos(D.theta);
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(2400, 1500).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1f5f7a, roughness: 0.18, metalness: 0.5 }));
    ocean.position.set(oe * 1300, -0.3, oz * 1300);
    ocean.rotation.y = Math.atan2(oe, oz);
    this.root.add(ocean);
  }

  private buildingShape(b: Building) {
    const n = b.p.length / 2;
    const pts: number[][] = [];
    for (let i = 0; i < n; i++) {
      const x = b.p[i * 2], z = b.p[i * 2 + 1];
      const l = pts[pts.length - 1];
      if (!l || Math.hypot(l[0] - x, l[1] - z) > 0.05) pts.push([x, z]);
    }
    if (pts.length > 2 && Math.hypot(pts[0][0] - pts.at(-1)![0], pts[0][1] - pts.at(-1)![1]) < 0.05) pts.pop();
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], c = pts[(i + 1) % pts.length]; area += a[0] * c[1] - c[0] * a[1]; }
    const seed = hash(pts[0]?.[0] ?? 0, pts[0]?.[1] ?? 0);
    const floors = Math.abs(area / 2) > 900 ? 2 + Math.floor(seed * 4) : 1 + Math.floor(seed * 3);
    const height = b.h || 4.2 + (floors - 1) * 3.5;
    const base = Math.min(...pts.map((p) => elevation(p[0], p[1])));
    const top = Math.max(...pts.map((p) => elevation(p[0], p[1]))) + CURB + height;
    return { pts, ccw: area > 0, seed, base, top, height };
  }

  private buildFar() {
    const color = new THREE.Color();
    for (const c of this.chunks) {
      const bd = new Builder();
      for (const b of c.buildings) {
        const s = this.buildingShape(b);
        if (s.pts.length < 3) continue;
        color.setHex(TINTS[Math.floor(s.seed * 8)]).multiplyScalar(0.55);
        s.pts.forEach((a, i) => {
          const e = s.pts[(i + 1) % s.pts.length];
          const l = Math.hypot(e[0] - a[0], e[1] - a[1]), sg = s.ccw ? 1 : -1;
          bd.quad([a[0], s.base, a[1]], [e[0], s.base, e[1]], [e[0], s.top, e[1]], [a[0], s.top, a[1]], [((e[1] - a[1]) / l) * sg, 0, (-(e[0] - a[0]) / l) * sg], color);
        });
        for (const t of THREE.ShapeUtils.triangulateShape(s.pts.map((p) => new THREE.Vector2(p[0], p[1])), []))
          bd.tri([s.pts[t[0]][0], s.top, s.pts[t[0]][1]], [s.pts[t[1]][0], s.top, s.pts[t[1]][1]], [s.pts[t[2]][0], s.top, s.pts[t[2]][1]], [0, 1, 0], [0, 0], [0, 0], [0, 0], color);
      }
      c.far = bd.mesh(this.mats.far, false);
      if (c.far) this.root.add(c.far);
    }
  }

  private buildSignals() {
    const pole = this.geo("signalpole");
    const items: { j: (typeof JUNCTIONS)[0]; axis: 0 | 1; slot: number }[] = [];
    const poles = new THREE.InstancedMesh(pole, this.mats.prop, JUNCTIONS.length * 4);
    const lamps = new THREE.InstancedMesh(this.signalLamp, new THREE.MeshBasicMaterial(), JUNCTIONS.length * 4);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    let k = 0;
    for (const j of JUNCTIONS) {
      const corners: [number, number, number, 0 | 1][] = [[1, 1, 0, 1], [-1, -1, Math.PI, 1], [-1, 1, -Math.PI / 2, 0], [1, -1, Math.PI / 2, 0]];
      for (const [sx, sz, yaw, axis] of corners) {
        const x = j.x + sx * (j.rx + 1.1), z = j.z + sz * (j.rz + 1.1), y = heightAt(x, z);
        q.setFromAxisAngle(up, yaw);
        m.compose(new THREE.Vector3(x, y, z), q, one); poles.setMatrixAt(k, m);
        m.compose(new THREE.Vector3(x + Math.sin(yaw) * 0.17, y + 4.4, z + Math.cos(yaw) * 0.17), q, one); lamps.setMatrixAt(k, m);
        lamps.setColorAt(k, new THREE.Color(0x550000));
        const nk = navIndex(x, z);
        if (navCost[nk]) navCost[nk] = Math.max(navCost[nk], 50);
        items.push({ j, axis, slot: k++ });
      }
    }
    poles.castShadow = true;
    this.root.add(poles, lamps);
    this.signalMeshes.push({ mesh: lamps, items });
  }

  updateSignals(t: number) {
    const c = new THREE.Color();
    for (const s of this.signalMeshes) {
      for (const it of s.items) {
        const st = lightState(it.j, it.axis, t);
        s.mesh.setColorAt(it.slot, c.setHex(st === "green" ? 0x22ff66 : st === "yellow" ? 0xffc400 : 0xff2a2a));
      }
      if (s.mesh.instanceColor) s.mesh.instanceColor.needsUpdate = true;
    }
  }

  private geo(kind: PropKind) {
    let g = this.propGeos.get(kind);
    if (!g) this.propGeos.set(kind, (g = propGeometry(kind)));
    return g;
  }

  // ---------------- streaming ----------------
  private buildGround(c: Chunk, group: THREE.Group) {
    const m = this.mats;
    const builders = { asphalt: new Builder(), concrete: new Builder(), lot: new Builder(), pavers: new Builder(), grass: new Builder() };
    const matOf = [builders.lot, builders.concrete, builders.pavers, builders.grass, builders.asphalt, builders.asphalt, builders.asphalt, builders.lot];
    const shade = [1, 1, 1, 1, 1.22, 1, 1, 0.8].map((v) => new THREE.Color(v, v, v));
    const curbCol = new THREE.Color(1.15, 1.12, 1.05);
    const n = CHUNK / RES, i0 = c.cx * n, j0 = c.cz * n;
    const used = new Uint8Array(n * n);
    const flat = (k: number) => off[k] === 0 || off[k] === 14;
    const vert = (gi: number, gj: number, o: number | null) => {
      const x = -HALF + gi * RES, z = -HALF + gj * RES;
      return [x, o === null ? heightAt(x, z) : elevation(x, z) + o / 100, z];
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const gi = i0 + i, gj = j0 + j;
      if (used[j * n + i] || gi >= W || gj >= W) continue;
      const k = gj * W + gi, t = type[k], o = off[k];
      let w = 1, h = 1;
      if (flat(k)) {
        const same = (a: number, b: number) => i0 + a < W && j0 + b < W && !used[b * n + a] && type[(j0 + b) * W + i0 + a] === t && off[(j0 + b) * W + i0 + a] === o;
        while (w < 8 && i + w < n && same(i + w, j)) w++;
        grow: while (h < 8 && j + h < n) { for (let a = 0; a < w; a++) if (!same(i + a, j + h)) break grow; h++; }
      }
      for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) used[(j + b) * n + i + a] = 1;
      const hv = flat(k) ? o : null;
      const p0 = vert(gi, gj, hv), p1 = vert(gi + w, gj, hv), p2 = vert(gi + w, gj + h, hv), p3 = vert(gi, gj + h, hv);
      const b = matOf[t], uvs = (p: number[]) => [p[0] / 3, p[2] / 3];
      b.tri(p0, p1, p2, [0, 1, 0], uvs(p0), uvs(p1), uvs(p2), shade[t]);
      b.tri(p0, p2, p3, [0, 1, 0], uvs(p0), uvs(p2), uvs(p3), shade[t]);
    }
    // vertical curb faces (runs merged along each axis)
    for (const axis of [0, 1]) for (let a = 0; a < n; a++) {
      let start = -1, dir = 0;
      for (let b = 0; b <= n; b++) {
        let d = 0;
        if (b < n) {
          const gi = i0 + (axis ? a : b), gj = j0 + (axis ? b : a);
          const k = gj * W + gi, k2 = axis ? k + 1 : k + W;
          if ((axis ? gi < W - 1 && gj < W : gi < W && gj < W - 1) && Math.abs(off[k] - off[k2]) > 8) d = off[k] > off[k2] ? 1 : -1;
        }
        if (start >= 0 && (d !== dir || b - start >= 8)) {
          const line = -HALF + ((axis ? i0 : j0) + a + 1) * RES, s0 = -HALF + ((axis ? j0 : i0) + start) * RES, s1 = -HALF + ((axis ? j0 : i0) + b) * RES;
          const pt = (s: number, y: number) => (axis ? [line, elevation(line, s) + y, s] : [s, elevation(s, line) + y, line]);
          builders.concrete.quad(pt(s0, 0), pt(s1, 0), pt(s1, CURB), pt(s0, CURB), axis ? [dir, 0, 0] : [0, 0, dir], curbCol, s0 / 3, 0, s1 / 3, 0.05);
          start = -1;
        }
        if (start < 0 && d) { start = b; dir = d; }
      }
    }
    for (const [key, b] of Object.entries(builders)) { const mesh = b.mesh(m[key as "asphalt"], false); if (mesh) group.add(mesh); }

    // road markings & crosswalk stripes
    const paint = new Builder();
    const white = new THREE.Color(0.78, 0.78, 0.76), yellow = new THREE.Color(0.85, 0.6, 0.08);
    const stripe = (x: number, z: number, dx: number, dz: number, len: number, wid: number, col: THREE.Color) => {
      const hx = (dx * len) / 2, hz = (dz * len) / 2, nx = (-dz * wid) / 2, nz = (dx * wid) / 2;
      const p = (px: number, pz: number) => [px, elevation(px, pz) + 0.014, pz];
      paint.quad(p(x - hx - nx, z - hz - nz), p(x + hx - nx, z + hz - nz), p(x + hx + nx, z + hz + nz), p(x - hx + nx, z - hz + nz), [0, 1, 0], col);
    };
    for (const r of c.roads) {
      const len = Math.hypot(r.bx - r.ax, r.bz - r.az);
      if (len < 1) continue;
      const dx = (r.bx - r.ax) / len, dz = (r.bz - r.az) / len;
      for (let t = 1.5; t < len; t += 3) {
        const x = r.ax + dx * t, z = r.az + dz * t;
        if (surfaceAt(x, z) !== Surf.ROAD || JUNCTIONS.some((j) => Math.abs(j.x - x) < j.rx + 5 && Math.abs(j.z - z) < j.rz + 5)) continue;
        if (!r.ow) for (const o of [-0.14, 0.14]) stripe(x - dz * o, z + dx * o, dx, dz, 3, 0.11, yellow);
        const lanes = r.w > 12 ? 2 : 1;
        if (Math.floor(t / 3) % 2 === 0) for (let l = 1; l <= lanes; l++) for (const s of [-1, 1]) {
          const o = (l === 1 && lanes === 2 ? r.w / 4 : r.w / 2 - 2.3) * s;
          stripe(x - dz * o, z + dx * o, dx, dz, 2, 0.11, white);
        }
      }
    }
    for (const p of c.crossings) for (let s = 0; s + 3 < p.length; s += 2) {
      const len = Math.hypot(p[s + 2] - p[s], p[s + 3] - p[s + 1]), dx = (p[s + 2] - p[s]) / len, dz = (p[s + 3] - p[s + 1]) / len;
      for (let t = 0.5; t < len; t += 1) {
        const x = p[s] + dx * t, z = p[s + 1] + dz * t;
        if (surfaceAt(x, z) === Surf.CROSSING) stripe(x, z, -dz, dx, 2.8, 0.45, white);
      }
    }
    const pm = paint.mesh(m.paint, false);
    if (pm) group.add(pm);
  }

  private buildBuildings(c: Chunk, group: THREE.Group, detail: THREE.Group) {
    const m = this.mats;
    const fac = new Builder(), store = new Builder(), roof = new Builder(), trim = new Builder(), det = new Builder();
    const col = new THREE.Color(), dark = new THREE.Color(), tmp = new THREE.Color(), white = new THREE.Color(1, 1, 1);
    for (const b of c.buildings) {
      const s = this.buildingShape(b);
      if (s.pts.length < 3) continue;
      const style = b.k === "hotel" || b.k === "apartments" || b.k === "residential" ? 4 : s.height > 18 ? 2 : Math.floor(hash(s.seed * 91) * 6);
      col.setHex(TINTS[Math.floor(s.seed * 8)]);
      dark.copy(col).multiplyScalar(0.45);
      const ground = Math.min(4.2, s.height);
      const gy = s.base;
      const floorTop = s.top - s.height + ground;
      s.pts.forEach((a, i) => {
        const e = s.pts[(i + 1) % s.pts.length];
        const l = Math.hypot(e[0] - a[0], e[1] - a[1]);
        if (l < 0.3) return;
        const sg = s.ccw ? 1 : -1, nx = ((e[1] - a[1]) / l) * sg, nz = (-(e[0] - a[0]) / l) * sg;
        const at = (t: number, y: number, o = 0) => [a[0] + (e[0] - a[0]) * t + nx * o, y, a[1] + (e[1] - a[1]) * t + nz * o];
        const su = Math.floor(hash(i, s.seed) * 8) / 8;
        const e0 = elevation(a[0], a[1]), e1 = elevation(e[0], e[1]);
        const storeBot = Math.min(floorTop - ground, Math.max(gy, Math.min(e0, e1)));
        if (storeBot - gy > 0.5) trim.quad(at(0, gy), at(1, gy), at(1, storeBot), at(0, storeBot), [nx, 0, nz], dark);
        store.quad(at(0, storeBot), at(1, storeBot), at(1, floorTop), at(0, floorTop), [nx, 0, nz], tmp.copy(col).lerp(white, 0.6), su, 0, su + Math.max(1, Math.round(l / 3)) / 8, 1);
        // upper floors: split into atlas-sized tiles (12 m x 14 m)
        const u0 = Math.floor(hash(i, s.seed * 5) * 4) / 4, ac = style % 3, ar = Math.floor(style / 3);
        const U = (f: number) => (ac + Math.min(0.997, Math.max(0.003, f))) / 3;
        const V = (f: number) => (1 - ar + Math.min(0.997, Math.max(0.003, f))) / 2;
        for (let y = floorTop; y < s.top - 0.2; y += 14) {
          const y1 = Math.min(s.top, y + 14);
          for (let t = 0, cu = u0; t < 0.999; ) {
            const step = Math.min(1 - (cu % 1), ((1 - t) * l) / 12);
            const t1 = t + (step * 12) / l;
            fac.quad(at(t, y), at(t1, y), at(t1, y1), at(t, y1), [nx, 0, nz], col, U(cu % 1), V(0), U((cu % 1) + step), V((y1 - y) / 14));
            t = t1; cu = Math.round((cu + step) * 1000) / 1000;
          }
        }
        trim.quad(at(0, s.top), at(1, s.top), at(1, s.top + 0.55), at(0, s.top + 0.55), [nx, 0, nz], dark);
        const mid = at(0.5, 0);
        const yaw = Math.atan2(nx, nz);
        det.box(mid[0] + nx * 0.08, floorTop, mid[2] + nz * 0.08, l + 0.15, 0.22, 0.16, yaw, tmp.setHex(0xd9d2c4));
        det.box(mid[0] + nx * 0.06, s.top + 0.55, mid[2] + nz * 0.06, l + 0.1, 0.12, 0.22, yaw, tmp.setHex(0xc9c2b4));
        const front = surfaceAt(mid[0] + nx * 2.5, mid[2] + nz * 2.5);
        if (l > 5 && s.height >= 4 && (front === Surf.SIDEWALK || front === Surf.PLAZA)) {
          const bays = Math.max(1, Math.floor(l / 3));
          for (let k = 0; k < bays; k++) {
            if (hash(k + i * 7, s.seed) > 0.5) continue;
            const t0 = (k + 0.1) / bays, t1 = (k + 0.9) / bays;
            const b0 = elevation(a[0] + (e[0] - a[0]) * t0, a[1] + (e[1] - a[1]) * t0);
            const b1 = elevation(a[0] + (e[0] - a[0]) * t1, a[1] + (e[1] - a[1]) * t1);
            const y = Math.min(floorTop - 0.3, Math.max(gy, b0, b1) + 3.45);
            tmp.setHex(AWNING[Math.floor(hash(i, s.seed * 3) * AWNING.length)]);
            det.quad(at(t0, y, 0.03), at(t1, y, 0.03), at(t1, y - 0.45, 0.95), at(t0, y - 0.45, 0.95), [nx * 0.45, 0.89, nz * 0.45], tmp);
            det.quad(at(t0, y - 0.45, 0.95), at(t1, y - 0.45, 0.95), at(t1, y - 0.65, 0.95), at(t0, y - 0.65, 0.95), [nx, 0, nz], tmp);
          }
        }
        // balconies on residential styles
        if (style === 4 && l > 6 && s.height > 7) for (let y = floorTop + 3.5; y < s.top - 2; y += 7) {
          det.box(mid[0] + nx * 0.45, y, mid[2] + nz * 0.45, l * 0.6, 0.12, 0.9, yaw, tmp.setHex(0xd8d4cb));
          det.box(mid[0] + nx * 0.88, y + 0.5, mid[2] + nz * 0.88, l * 0.6, 0.9, 0.05, yaw, tmp.setHex(0x40464c));
        }
      });
      const tris = THREE.ShapeUtils.triangulateShape(s.pts.map((p) => new THREE.Vector2(p[0], p[1])), []);
      tmp.setHex([0xc9c9c9, 0xb89a88, 0xe6e2da, 0x9aa0a6][Math.floor(hash(s.seed * 17) * 4)]);
      for (const t of tris) {
        const [p, q, r] = t.map((k) => s.pts[k]);
        roof.tri([p[0], s.top, p[1]], [q[0], s.top, q[1]], [r[0], s.top, r[1]], [0, 1, 0], [p[0] / 5, p[1] / 5], [q[0] / 5, q[1] / 5], [r[0] / 5, r[1] / 5], tmp);
      }
      const mid = centroid(b.p);
      for (let k = 0; k < 4; k++) {
        const x = mid.x + (hash(k, s.seed) - 0.5) * 9, z = mid.z + (hash(s.seed, k) - 0.5) * 9;
        if (surfaceAt(x, z) !== Surf.BUILDING) continue;
        if (k === 0) det.box(x, s.top + 1.1, z, 2.4, 2.2, 2.8, 0, tmp.copy(col).multiplyScalar(0.8));
        else { det.box(x, s.top + 0.4, z, 1.3, 0.8, 1.0, k, tmp.setHex(0xaeb3b6)); det.box(x, s.top + 0.84, z, 0.6, 0.08, 0.6, k, tmp.setHex(0x44484c)); }
      }
    }
    for (const [b, mat] of [[fac, m.facade], [store, m.store], [roof, m.roof], [trim, m.trim]] as const) { const mesh = b.mesh(mat); if (mesh) group.add(mesh); }
    const d = det.mesh(m.trim);
    if (d) detail.add(d);
    if (c.signs.length) this.buildSigns(c, group);
  }

  /** All storefront signs of a chunk share one atlas texture and one draw call */
  private buildSigns(c: Chunk, group: THREE.Group) {
    const rows = Math.ceil(c.signs.length / 2);
    let tex = this.signTextures.get(c);
    if (!tex) {
      tex = canvasTex(1024, rows * 128, (g) => c.signs.forEach((sp, i) => {
        const x = (i % 2) * 512, y = Math.floor(i / 2) * 128;
        g.fillStyle = ["#7a1f2b", "#123f3a", "#1d2b4f", "#2b2b2b", "#9a4a12"][Math.floor(hash(sp.x) * 5)]; g.fillRect(x, y, 512, 128);
        g.strokeStyle = g.fillStyle = "#fff6e0"; g.lineWidth = 4; g.strokeRect(x + 8, y + 8, 496, 112);
        g.textAlign = "center"; g.textBaseline = "middle";
        let size = 60;
        do { g.font = `800 ${size}px system-ui, sans-serif`; size -= 3; } while (g.measureText(sp.name).width > 470 && size > 18);
        g.fillText(sp.name, x + 256, y + 52);
        g.font = "600 22px system-ui, sans-serif"; g.fillText(sp.sub.slice(0, 34), x + 256, y + 98);
      }), false);
      this.signTextures.set(c, tex);
    }
    const bd = new Builder(), white = new THREE.Color(1, 1, 1);
    c.signs.forEach((sp, i) => {
      const nx = Math.sin(sp.yaw), nz = Math.cos(sp.yaw), rx = nz * 1.8, rz = -nx * 1.8;
      const u = (i % 2) * 0.5, v = 1 - (Math.floor(i / 2) + 1) / rows;
      bd.quad([sp.x - rx, sp.y - 0.45, sp.z - rz], [sp.x + rx, sp.y - 0.45, sp.z + rz], [sp.x + rx, sp.y + 0.45, sp.z + rz], [sp.x - rx, sp.y + 0.45, sp.z - rz], [nx, 0, nz], white, u, v, u + 0.5, v + 1 / rows);
    });
    const mesh = bd.mesh(new THREE.MeshBasicMaterial({ map: tex }), false);
    if (mesh) group.add(mesh);
  }

  private buildProps(c: Chunk, group: THREE.Group, detail: THREE.Group) {
    const by = new Map<PropKind, PropInst[]>();
    for (const p of c.props) { let a = by.get(p.kind); if (!a) by.set(p.kind, (a = [])); a.push(p); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3(), color = new THREE.Color();
    for (const [kind, list] of by) {
      const mesh = new THREE.InstancedMesh(this.geo(kind), kind === "puddle" ? this.mats.puddle : this.mats.prop, list.length);
      list.forEach((p, i) => {
        q.setFromAxisAngle(up, p.yaw);
        m.compose(v.set(p.x, heightAt(p.x, p.z), p.z), q, sc.setScalar(p.s ?? 1));
        mesh.setMatrixAt(i, m);
        if (kind === "parked") mesh.setColorAt(i, color.setHex(p.color ?? 0xffffff));
      });
      mesh.castShadow = kind !== "puddle" && kind !== "pothole"; mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      (["trash", "hydrant", "bikerack", "roots", "pothole", "puddle", "cafe"].includes(kind) ? detail : group).add(mesh);
      if (kind === "lamp") {
        const heads = new THREE.InstancedMesh(this.lampHead, this.mats.lampHead, list.length);
        const pools = new THREE.InstancedMesh(this.poolGeo, this.mats.pool, list.length);
        list.forEach((p, i) => {
          q.setFromAxisAngle(up, p.yaw);
          const x = p.x + Math.sin(p.yaw) * 1.05, z = p.z + Math.cos(p.yaw) * 1.05;
          m.compose(v.set(x, heightAt(p.x, p.z) + 5.03, z), q, sc.setScalar(1)); heads.setMatrixAt(i, m);
          m.compose(v.set(x, heightAt(x, z) + 0.05, z), q, sc); pools.setMatrixAt(i, m);
        });
        heads.computeBoundingSphere(); pools.computeBoundingSphere();
        group.add(heads, pools);
      }
    }
  }

  private addColliders(c: Chunk) {
    for (const b of c.buildings) {
      const s = this.buildingShape(b);
      s.pts.forEach((a, i) => {
        const e = s.pts[(i + 1) % s.pts.length], l = Math.hypot(e[0] - a[0], e[1] - a[1]);
        if (l < 0.3) return;
        const yaw = Math.atan2(e[0] - a[0], e[1] - a[1]);
        const col = this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.08, (s.top - s.base) / 2 + 0.5, l / 2).setTranslation((a[0] + e[0]) / 2, (s.top + s.base) / 2 - 0.5, (a[1] + e[1]) / 2).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }));
        this.kinds.set(col.handle, "building"); c.colliders.push(col);
      });
    }
    for (const p of c.props) {
      const h = PROP_COLLIDER[p.kind];
      if (!h) continue;
      const k = p.s ?? 1;
      const col = this.world.createCollider(RAPIER.ColliderDesc.cuboid(h[0] * k, h[1], h[2] * k).setTranslation(p.x, heightAt(p.x, p.z) + h[1], p.z).setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }));
      this.kinds.set(col.handle, p.kind === "parked" ? "parked car" : p.kind); c.colliders.push(col);
    }
  }

  private load(c: Chunk) {
    const group = new THREE.Group(), detail = new THREE.Group();
    this.buildGround(c, group);
    this.buildBuildings(c, group, detail);
    this.buildProps(c, group, detail);
    group.add(detail);
    c.group = group; c.detail = detail;
    this.root.add(group);
    this.addColliders(c);
    if (c.far) c.far.visible = false;
    this.loaded++;
  }

  private unload(c: Chunk) {
    this.root.remove(c.group!);
    const shared = new Set<THREE.BufferGeometry>([...this.propGeos.values(), this.lampHead, this.poolGeo]);
    c.group!.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && !shared.has(m.geometry)) m.geometry.dispose();
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      if (m.material instanceof THREE.MeshBasicMaterial && m.material !== this.mats.pool && m.material !== this.mats.lampHead) m.material.dispose();
    });
    for (const col of c.colliders) { this.kinds.delete(col.handle); this.world.removeCollider(col, false); }
    c.colliders = []; c.group = c.detail = null;
    if (c.far) c.far.visible = true;
    this.loaded--;
  }

  /** Load/unload around the focus point. `budget` chunks are built per call. */
  update(x: number, z: number, budget = 1) {
    const R = this.profile.radius;
    this.queue.length = 0;
    for (const c of this.chunks) {
      const d = Math.max(0, Math.hypot(c.x - x, c.z - z) - CHUNK * 0.71);
      if (!c.group && d < R) this.queue.push(c);
      else if (c.group && d > R + 45) this.unload(c);
      if (c.detail) c.detail.visible = d < R * 0.55 + 20;
      const near = d < 30;
      if (c.group && c.group.userData.near !== near) {
        c.group.userData.near = near;
        c.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.userData.cast ??= o.castShadow; o.castShadow = near && o.userData.cast; } });
      }
    }
    this.queue.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    for (let i = 0; i < Math.min(budget, this.queue.length); i++) this.load(this.queue[i]);
    return this.queue.length;
  }
}
