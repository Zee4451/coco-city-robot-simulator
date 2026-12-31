// Street furniture, vegetation and temporary obstacle geometry.
import * as THREE from "three";
import { box, cyl, merge, part } from "./textures";
import { hash } from "./district";
import { bodyParts } from "../agents/traffic";

export type PropKind = "lamp" | "palm" | "tree" | "bench" | "trash" | "hydrant" | "shelter" | "bikerack" | "planter" | "cafe" | "parked" | "signalpole"
  | "barrier" | "cone" | "bags" | "scooter" | "boxes" | "roots" | "pothole" | "van" | "puddle";

/** collider half extents [hx, hy, hz]; null = drive-over / decorative */
export const PROP_COLLIDER: Record<PropKind, [number, number, number] | null> = {
  lamp: [0.14, 1, 0.14], palm: [0.22, 1, 0.22], tree: [0.2, 1, 0.2], bench: [0.85, 0.45, 0.3], trash: [0.3, 0.55, 0.3], hydrant: [0.18, 0.4, 0.18],
  shelter: [1.5, 1.2, 0.25], bikerack: [0.9, 0.5, 0.35], planter: [0.45, 0.35, 0.45], cafe: [0.55, 0.45, 0.55], parked: [0.95, 0.8, 2.2], signalpole: [0.14, 1.5, 0.14],
  barrier: [0.8, 0.5, 0.15], cone: [0.18, 0.35, 0.18], bags: [0.5, 0.3, 0.4], scooter: [0.6, 0.55, 0.18], boxes: [0.4, 0.45, 0.4], roots: null, pothole: null, van: [1.05, 1.2, 2.7], puddle: null,
};

function sphere(r: number, d = 0) { return new THREE.IcosahedronGeometry(r, d); }

export function propGeometry(kind: PropKind): THREE.BufferGeometry {
  const P: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, c: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => P.push(part(g, c, x, y, z, rx, ry, rz));
  switch (kind) {
    case "lamp":
      add(cyl(0.07, 0.11, 5.2), 0x32383d, 0, 2.6); add(cyl(0.17, 0.2, 0.35), 0x32383d, 0, 0.18);
      add(box(0.08, 0.08, 1.1), 0x32383d, 0, 5.15, 0.5); add(box(0.34, 0.14, 0.55), 0x23282c, 0, 5.12, 1.05); break;
    case "palm": {
      let x = 0;
      for (let i = 0; i < 9; i++) { x = Math.pow(i / 9, 2) * 0.5; add(cyl(0.15 - i * 0.006, 0.18 - i * 0.006, 0.82, 7), i % 2 ? 0x8a6f4f : 0x7a6145, x, 0.4 + i * 0.8); }
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        for (let s = 0; s < 3; s++) {
          const g = box(0.7 - s * 0.18, 0.03, 0.95); g.translate(0, 0, 0.45);
          g.applyMatrix4(new THREE.Matrix4().makeRotationX(-0.45 + s * 0.55));
          g.translate(0, s === 1 ? 0.4 : s === 2 ? 0.18 : 0, s * 0.8);
          add(g, s % 2 ? 0x4d7a32 : 0x5c8a38, x + Math.sin(a) * 0.1, 7.45, Math.cos(a) * 0.1, 0, a, 0);
        }
      }
      add(sphere(0.28), 0x6d7a30, x, 7.35); break;
    }
    case "tree":
      add(cyl(0.11, 0.18, 2.6, 7), 0x6b5442, 0, 1.3);
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4, r = i ? 0.55 + hash(i) * 0.6 : 0;
        add(sphere(0.72 + hash(i, 2) * 0.35, 1), [0x3f6b2f, 0x4c7c34, 0x5a8a3c][i % 3], Math.cos(a) * r, 3.2 + hash(i, 5) * 1.3, Math.sin(a) * r);
      }
      break;
    case "bench":
      for (let i = 0; i < 3; i++) { add(box(1.7, 0.05, 0.13), 0x9a6b42, 0, 0.45, -0.15 + i * 0.16); add(box(1.7, 0.1, 0.04), 0x9a6b42, 0, 0.62 + i * 0.13, -0.27); }
      for (const x of [-0.75, 0.75]) { add(box(0.07, 0.45, 0.45), 0x2e3236, x, 0.22); add(box(0.07, 0.55, 0.06), 0x2e3236, x, 0.7, -0.29); }
      break;
    case "trash":
      add(cyl(0.3, 0.26, 0.95, 10), 0x2f5d52, 0, 0.48); add(cyl(0.33, 0.33, 0.08, 10), 0x1f3f38, 0, 0.99); add(cyl(0.16, 0.2, 0.1), 0x111111, 0, 1.05); break;
    case "hydrant":
      add(cyl(0.12, 0.14, 0.55), 0xd8b12a, 0, 0.3); add(sphere(0.13, 1), 0xd8b12a, 0, 0.6); add(cyl(0.06, 0.06, 0.34, 6), 0xbf9a1e, 0, 0.4, 0, 0, 0, Math.PI / 2); break;
    case "shelter":
      for (const x of [-1.4, 1.4]) add(box(0.08, 2.4, 0.08), 0x394750, x, 1.2);
      add(box(3.2, 0.1, 1.3), 0x2a6f8f, 0, 2.45, 0.45); add(box(2.8, 1.5, 0.05), 0x9fc0cc, 0, 1.25); add(box(2.2, 0.07, 0.35), 0x55616a, 0, 0.5, 0.2);
      add(box(0.5, 0.9, 0.08), 0x1b63b5, 1.65, 2, 0); break;
    case "bikerack":
      for (let i = 0; i < 2; i++) {
        const z = -0.2 + i * 0.4, c = i ? 0xc0392b : 0x2471a3;
        for (const x of [-0.55, 0.55]) add(new THREE.TorusGeometry(0.33, 0.028, 5, 14), 0x1d1d1f, x, 0.34, z);
        add(box(0.75, 0.04, 0.04), c, 0, 0.6, z, 0, 0, 0.06); add(box(0.55, 0.04, 0.04), c, -0.2, 0.47, z, 0, 0, -0.7);
        add(box(0.55, 0.04, 0.04), c, 0.35, 0.5, z, 0, 0, 1.1); add(box(0.2, 0.05, 0.08), 0x111111, -0.33, 0.73, z);
        add(box(0.05, 0.05, 0.4), 0x222222, 0.5, 0.82, z);
      }
      break;
    case "planter":
      add(box(0.9, 0.55, 0.9), 0x8d8a84, 0, 0.28); add(box(0.78, 0.04, 0.78), 0x3b2b1f, 0, 0.57);
      for (let i = 0; i < 7; i++) add(sphere(0.19, 0), [0x4c7c34, 0x6b9440, 0xc4527a][i % 3], Math.cos(i * 2.3) * 0.22, 0.72 + hash(i) * 0.14, Math.sin(i * 2.3) * 0.22);
      break;
    case "cafe":
      add(cyl(0.38, 0.38, 0.04, 12), 0xd9d4ca, 0, 0.74); add(cyl(0.03, 0.03, 2.1), 0x777777, 0, 1.05); add(cyl(0.2, 0.22, 0.04), 0x444444, 0, 0.02);
      add(new THREE.ConeGeometry(1.05, 0.42, 8), 0xc8553d, 0, 2.2);
      for (const x of [-0.62, 0.62]) { add(box(0.38, 0.05, 0.38), 0x33383c, x, 0.45); add(box(0.04, 0.45, 0.36), 0x33383c, x * 1.3, 0.68); add(box(0.3, 0.44, 0.3), 0x22262a, x, 0.22); }
      break;
    case "parked": {
      const g = bodyParts("sedan");
      return merge([g.body, g.dark]);
    }
    case "van": {
      const L = 5.2, H = 1.7;
      add(box(1.85, H, L), 0xffffff, 0, 0.4 + H / 2);
      add(box(1.88, 0.55, 1.1), 0x25333f, 0, 1.7, L / 2 - 0.65); add(box(1.87, 0.5, 2.6), 0x6b3fa0, 0, 1.35, -0.7);
      for (const x of [-0.86, 0.86]) for (const z of [-L / 2 + 0.85, L / 2 - 0.85]) { add(cyl(0.34, 0.34, 0.24, 12), 0x141416, x, 0.34, z, 0, 0, Math.PI / 2); add(cyl(0.19, 0.19, 0.26, 8), 0xaab0b6, x, 0.34, z, 0, 0, Math.PI / 2); }
      add(box(1.5, 0.12, 0.05), 0xfff3cf, 0, 0.78, L / 2 + 0.01); add(box(1.6, 0.12, 0.05), 0xb31c1c, 0, 0.85, -L / 2 - 0.01);
      break;
    }
    case "signalpole":
      add(cyl(0.09, 0.13, 4.2), 0x2d3033, 0, 2.1); add(box(0.32, 0.95, 0.28), 0x17191b, 0, 4.4); add(box(0.24, 0.3, 0.16), 0x17191b, 0, 2.6, 0.14); break;
    case "barrier":
      for (const x of [-0.65, 0.65]) add(box(0.09, 0.85, 0.4), 0x333333, x, 0.43);
      for (let i = 0; i < 6; i++) { add(box(0.27, 0.22, 0.07), i % 2 ? 0xffffff : 0xf26a1b, -0.67 + i * 0.268, 0.82); add(box(0.27, 0.18, 0.07), i % 2 ? 0xf26a1b : 0xffffff, -0.67 + i * 0.268, 0.48); }
      add(sphere(0.07, 1), 0xffc400, -0.65, 0.93); add(sphere(0.07, 1), 0xffc400, 0.65, 0.93); break;
    case "cone":
      add(box(0.36, 0.05, 0.36), 0x222222, 0, 0.025); add(new THREE.ConeGeometry(0.14, 0.7, 10), 0xf26a1b, 0, 0.4); add(cyl(0.065, 0.085, 0.12, 10), 0xffffff, 0, 0.42); break;
    case "bags":
      for (let i = 0; i < 4; i++) { const g = sphere(0.27, 1); g.scale(1, 0.85, 1); add(g, i % 2 ? 0x1a1b1e : 0x25272c, (hash(i) - 0.5) * 0.6, 0.23 + (i === 3 ? 0.25 : 0), (hash(i, 3) - 0.5) * 0.4); }
      break;
    case "scooter":
      for (const x of [-0.45, 0.45]) add(new THREE.TorusGeometry(0.1, 0.04, 5, 12), 0x111111, x, 0.13);
      add(box(0.8, 0.07, 0.17), 0x23a55a, 0, 0.16); add(box(0.05, 0.95, 0.05), 0x9aa0a6, 0.46, 0.6, 0, 0, 0, -0.1); add(box(0.06, 0.05, 0.45), 0x111111, 0.52, 1.08); break;
    case "boxes":
      add(box(0.6, 0.45, 0.5), 0xb08a5a, 0, 0.23); add(box(0.45, 0.35, 0.4), 0xc39b68, 0.05, 0.63, 0.02, 0, 0.3, 0); add(box(0.35, 0.3, 0.35), 0xa17c4e, 0.45, 0.15, 0.1, 0, -0.4, 0); break;
    case "roots":
      for (let i = 0; i < 6; i++) add(cyl(0.025, 0.06, 1.3, 6), 0x6b5442, (i - 2.5) * 0.12, 0.015, (hash(i) - 0.5) * 0.5, Math.PI / 2, i * 0.55, 0);
      for (let i = 0; i < 5; i++) add(box(0.4, 0.04, 0.4), 0x9d9a92, (hash(i, 1) - 0.5) * 1.3, 0.03, (hash(i, 2) - 0.5) * 1.3, hash(i) * 0.14 - 0.07, i, 0.06);
      break;
    case "pothole": {
      const g = new THREE.CircleGeometry(0.5, 11); g.scale(1.2, 0.85, 1); add(g, 0x141416, 0, 0.012, 0, -Math.PI / 2);
      add(new THREE.RingGeometry(0.48, 0.62, 11), 0x6a6b6e, 0, 0.011, 0, -Math.PI / 2); break;
    }
    case "puddle": {
      const g = new THREE.CircleGeometry(0.9, 16); g.scale(1.3, 0.8, 1); add(g, 0x5c6c7c, 0, 0.016, 0, -Math.PI / 2); break;
    }
  }
  return merge(P);
}
