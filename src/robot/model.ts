// Coco 2 style delivery robot, modelled procedurally from public reference imagery.
// Local frame: +Z forward, +X = robot's left, origin at wheel-axle height.
import * as THREE from "three";
import { canvasTex } from "../world/textures";

export const WHEEL_R = 0.13;
export const WHEEL_X = 0.29;
export const WHEEL_Z = 0.25;

function roundedPrism(w: number, d: number, h: number, r: number, bevel: number, segs = 5) {
  const x = w / 2 - bevel, z = d / 2 - bevel, s = new THREE.Shape();
  s.moveTo(-x + r, -z); s.lineTo(x - r, -z); s.quadraticCurveTo(x, -z, x, -z + r); s.lineTo(x, z - r); s.quadraticCurveTo(x, z, x - r, z);
  s.lineTo(-x + r, z); s.quadraticCurveTo(-x, z, -x, z - r); s.lineTo(-x, -z + r); s.quadraticCurveTo(-x, -z, -x + r, -z);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: segs, steps: 8 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

/** keeps only the side walls of a prism so it forms a hollow band */
function openBand(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = g.attributes.normal;
  const pos: number[] = [], nor: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    if (Math.abs(n.getY(i)) > 0.7) continue;
    for (let k = i; k < i + 3; k++) { pos.push(p.getX(k), p.getY(k), p.getZ(k)); nor.push(n.getX(k), n.getY(k), n.getZ(k)); }
  }
  g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

function logoTex() {
  return canvasTex(256, 160, (g) => {
    g.strokeStyle = "#fff"; g.lineWidth = 17; g.lineCap = "round";
    for (const [x, y] of [[30, 70], [92, 100]]) {
      g.beginPath(); g.moveTo(x + 85, y - 34); g.lineTo(x + 12, y - 8); g.arc(x + 20, y + 10, 19, -2, 1.2, true); g.lineTo(x + 92, y - 2); g.stroke();
    }
    g.globalCompositeOperation = "destination-out";
    for (const x of [112, 172]) g.fillRect(x, 0, 14, 160);
  }, false);
}
const textTex = (text: string, size: number, w = 512, h = 128) =>
  canvasTex(w, h, (g) => {
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `800 ${size}px "Arial Rounded MT Bold", system-ui, sans-serif`;
    g.fillText(text, w / 2, h / 2);
  }, false);

export interface RobotModel {
  group: THREE.Group;
  lid: THREE.Group;
  wheels: { pivot: THREE.Group; spin: THREE.Group; spring: THREE.Mesh; side: number }[];
  ring: THREE.MeshBasicMaterial;
  headlight: THREE.SpotLight;
  head: THREE.MeshBasicMaterial;
  tail: THREE.MeshBasicMaterial;
  lidarSpin: THREE.Object3D;
  food: THREE.Group;
  batteries: THREE.Group;
  cams: Record<"front" | "rear" | "left" | "right" | "cargo", THREE.PerspectiveCamera>;
  setCargoLight: (on: boolean) => void;
  setLivery: (hex: number) => void;
  dispose: () => void;
}

export function buildRobot(lights = true, cargoBayLight = lights): RobotModel {
  const group = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.15 });
  const lidMat = new THREE.MeshPhysicalMaterial({ color: 0xe3268f, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 });
  const black = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.45, metalness: 0.2 });
  const gloss = new THREE.MeshStandardMaterial({ color: 0x07090d, roughness: 0.08, metalness: 0.7 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.92 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.3, metalness: 0.15 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.35, metalness: 0.85 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // chassis
  add(roundedPrism(0.44, 0.74, 0.13, 0.07, 0.025), black, 0, 0.02, 0);
  add(new THREE.BoxGeometry(0.5, 0.035, 0.34), black, 0, 0.0, 0);

  // cargo body: hollow shell so the compartment is visible when the lid opens
  const bodyH = 0.38;
  const shellGeo = roundedPrism(0.54, 0.72, bodyH, 0.1, 0.03, 8);
  // drop the top cap so the interior is open
  const keep: number[] = [];
  const sp = shellGeo.attributes.position, sn = shellGeo.attributes.normal;
  for (let i = 0; i < sp.count; i += 3) {
    const top = sp.getY(i) > bodyH - 0.035 && sp.getY(i + 1) > bodyH - 0.035 && sp.getY(i + 2) > bodyH - 0.035 && sn.getY(i) > 0.5;
    if (!top) for (let k = 0; k < 3; k++) keep.push(i + k);
  }
  const pos = new Float32Array(keep.length * 3), nor = new Float32Array(keep.length * 3), col = new Float32Array(keep.length * 3), ys = new Float32Array(keep.length);
  keep.forEach((i, k) => {
    pos.set([sp.getX(i), sp.getY(i), sp.getZ(i)], k * 3);
    nor.set([sn.getX(i), sn.getY(i), sn.getZ(i)], k * 3);
    ys[k] = sp.getY(i);
  });
  shellGeo.dispose();
  const paintShell = (hex: number) => {
    const cTop = new THREE.Color(hex), cMid = cTop.clone().lerp(new THREE.Color(0xffffff), 0.3), cBot = new THREE.Color(0xf1f0f3), c = new THREE.Color();
    for (let k = 0; k < ys.length; k++) {
      const t = ys[k] / bodyH;
      if (t < 0.55) c.copy(cBot).lerp(cMid, Math.max(0, (t - 0.2) / 0.35)); else c.copy(cMid).lerp(cTop, Math.min(1, (t - 0.55) / 0.3));
      col.set([c.r, c.g, c.b], k * 3);
    }
  };
  paintShell(0xe3268f);
  const shell = new THREE.BufferGeometry();
  shell.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  shell.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  shell.setAttribute("color", new THREE.BufferAttribute(col, 3));
  add(shell, paint, 0, 0.14, 0);
  // interior liner and dividers
  const liner = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.9, side: THREE.BackSide });
  add(new THREE.BoxGeometry(0.45, 0.34, 0.6), liner, 0, 0.34, -0.02);
  add(new THREE.BoxGeometry(0.45, 0.2, 0.012), black, 0, 0.27, -0.02);
  add(new THREE.BoxGeometry(0.012, 0.2, 0.6), black, 0, 0.27, -0.02);
  // interior LED strips mounted flush on the upper side walls (visible with lid closed or open)
  const cargoLedMat = new THREE.MeshStandardMaterial({ color: 0x2c2e33, emissive: 0xffe0b0, emissiveIntensity: 0, roughness: 0.3 });
  for (const s of [1, -1]) {
    const strip = add(new THREE.BoxGeometry(0.008, 0.014, 0.42), cargoLedMat, s * 0.219, 0.485, -0.02);
    strip.castShadow = false; strip.receiveShadow = false;
  }
  const cargoLight = new THREE.PointLight(0xffe6c2, 0, 1.5, 1.4);
  cargoLight.position.set(0, 0.485, 0.02);
  if (cargoBayLight) group.add(cargoLight);

  const food = new THREE.Group();
  const bagMat = new THREE.MeshStandardMaterial({ color: 0xc69c6d, roughness: 0.85 });
  [[0.11, 0.12], [-0.11, 0.12], [0.11, -0.16], [-0.11, -0.16]].forEach(([x, z], i) => {
    if (i < 3) {
      add(new THREE.BoxGeometry(0.16, 0.22, 0.2), bagMat, x, 0.3, z, food);
      add(new THREE.TorusGeometry(0.045, 0.006, 4, 10, Math.PI), black, x, 0.41, z, food);
      add(new THREE.PlaneGeometry(0.08, 0.05), new THREE.MeshBasicMaterial({ color: 0xe3268f }), x, 0.32, z + 0.101, food);
    } else for (let k = 0; k < 2; k++) add(new THREE.CylinderGeometry(0.035, 0.028, 0.14, 10), white, x - 0.04 + k * 0.08, 0.26, z, food);
  });
  food.visible = false;
  group.add(food);

  // lid, hinged at the rear
  const lid = new THREE.Group();
  lid.position.set(0, 0.535, -0.33);
  add(roundedPrism(0.55, 0.73, 0.085, 0.1, 0.035, 8), lidMat, 0, 0, 0.33, lid);
  add(new THREE.BoxGeometry(0.22, 0.012, 0.12), gloss, 0, 0.088, 0.14, lid);
  const keys = canvasTex(128, 64, (g) => { g.fillStyle = "#0a0b0e"; g.fillRect(0, 0, 128, 64); g.fillStyle = "#9aa3ad"; for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(30 + (i % 4) * 23, 14 + Math.floor(i / 4) * 18, 3.4, 0, 7); g.fill(); } }, false);
  const kp = add(new THREE.PlaneGeometry(0.19, 0.095), new THREE.MeshBasicMaterial({ map: keys }), 0, 0.0955, 0.14, lid);
  kp.rotation.x = -Math.PI / 2;
  group.add(lid);

  // 360 degree light ring at the lid seam
  const ring = new THREE.MeshBasicMaterial({ color: 0xff8ad0, toneMapped: false });
  add(openBand(roundedPrism(0.553, 0.733, 0.016, 0.105, 0.004, 8)), ring, 0, 0.516, 0);

  // front sensor fascia: headlamp, stereo cameras, depth window
  add(roundedPrism(0.44, 0.085, 0.16, 0.03, 0.012), black, 0, 0.34, 0.345);
  const head = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  add(new THREE.BoxGeometry(0.09, 0.075, 0.02), gloss, 0.1, 0.42, 0.385);
  const lamp = add(new THREE.CircleGeometry(0.026, 14), head, 0.1, 0.42, 0.3965);
  lamp.castShadow = false;
  for (const x of [-0.13, -0.05]) {
    const lens = add(new THREE.CylinderGeometry(0.022, 0.025, 0.02, 14), gloss, x, 0.42, 0.39);
    lens.rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(0.023, 0.005, 6, 16), steel, x, 0.42, 0.401);
  }
  add(new THREE.BoxGeometry(0.18, 0.028, 0.012), gloss, -0.05, 0.468, 0.388);
  // side cameras
  for (const s of [1, -1]) {
    add(new THREE.BoxGeometry(0.03, 0.09, 0.13), black, s * 0.272, 0.43, 0.22);
    add(new THREE.BoxGeometry(0.008, 0.05, 0.05), gloss, s * 0.29, 0.43, 0.23);
  }
  // rear camera and tail lamps
  add(roundedPrism(0.34, 0.03, 0.09, 0.012, 0.006), black, 0, 0.39, -0.36);
  add(new THREE.BoxGeometry(0.045, 0.04, 0.012), gloss, 0, 0.435, -0.378);
  const tail = new THREE.MeshBasicMaterial({ color: 0x7a0d14, toneMapped: false });
  for (const x of [-0.12, 0.12]) add(new THREE.BoxGeometry(0.07, 0.025, 0.012), tail, x, 0.435, -0.378);

  // low-profile LiDAR puck on the lid
  add(new THREE.CylinderGeometry(0.058, 0.064, 0.03, 18), black, 0, 0.1, 0.56, lid);
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 18), gloss, 0, 0.133, 0.56, lid);
  const lidarSpin = new THREE.Group();
  lidarSpin.position.set(0, 0.133, 0.56);
  add(new THREE.BoxGeometry(0.012, 0.022, 0.02), ring, 0, 0, 0.047, lidarSpin);
  add(new THREE.CylinderGeometry(0.054, 0.054, 0.012, 18), steel, 0, 0.027, 0, lidarSpin);
  lid.add(lidarSpin);

  // branding
  const decal = (tex: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -3 }));
    m.position.set(x, y, z); m.rotation.y = ry; group.add(m);
  };
  const coco = textTex("COCO", 104), logo = logoTex(), robotics = textTex("Coco Robotics", 58);
  for (const s of [1, -1]) {
    decal(coco, 0.38, 0.095, s * 0.2715, 0.43, -0.07, (s * Math.PI) / 2);
    decal(logo, 0.15, 0.094, s * 0.2715, 0.26, 0.12, (s * Math.PI) / 2);
    decal(robotics, 0.22, 0.055, s * 0.2225, 0.085, -0.02, (s * Math.PI) / 2);
  }
  decal(coco, 0.24, 0.06, 0, 0.29, -0.3615, Math.PI);

  // swappable battery packs
  const batteries = new THREE.Group();
  for (const x of [-0.09, 0.09]) {
    add(new THREE.BoxGeometry(0.14, 0.085, 0.3), black, x, 0.085, -0.22, batteries);
    add(new THREE.BoxGeometry(0.11, 0.06, 0.012), new THREE.MeshStandardMaterial({ color: 0xf28a1b, emissive: 0x5a2c00 }), x, 0.085, -0.376, batteries);
  }
  group.add(batteries);

  // wheels with suspension
  const coil = new THREE.CatmullRomCurve3(Array.from({ length: 60 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.9) * 0.026, (i / 59) * 0.12, Math.sin(i * 0.9) * 0.026)));
  const springGeo = new THREE.TubeGeometry(coil, 100, 0.0055, 5);
  const tyre = new THREE.TorusGeometry(WHEEL_R - 0.033, 0.033, 10, 26).rotateY(Math.PI / 2);
  const barrel = new THREE.CylinderGeometry(WHEEL_R - 0.035, WHEEL_R - 0.035, 0.066, 24).rotateZ(Math.PI / 2);
  const dome = new THREE.SphereGeometry(0.084, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.25, 1);
  const wheels: RobotModel["wheels"] = [];
  for (const side of [1, -1]) for (const z of [WHEEL_Z, -WHEEL_Z]) {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.position.set(side * WHEEL_X, 0, z);
    add(tyre, rubber, 0, 0, 0, spin);
    add(barrel, black, 0, 0, 0, spin);
    const cap = add(dome, white, side * 0.033, 0, 0, spin);
    cap.rotation.z = (-side * Math.PI) / 2;
    add(new THREE.BoxGeometry(0.008, 0.012, 0.07), steel, side * 0.056, 0.035, 0, spin);
    add(new THREE.BoxGeometry(0.1, 0.03, 0.05), black, -side * 0.06, 0, 0, pivot);
    pivot.add(spin);
    group.add(pivot);
    const spring = add(springGeo, steel, side * 0.21, 0.01, z);
    wheels.push({ pivot, spin, spring, side });
  }

  const headlight = new THREE.SpotLight(0xfff0d8, 0, 18, 0.62, 0.55, 1.4);
  headlight.position.set(0.1, 0.42, 0.41);
  headlight.target.position.set(0, 0, 4);
  if (lights) group.add(headlight, headlight.target);

  const cam = (x: number, y: number, z: number, yaw: number, fov: number) => {
    const c2 = new THREE.PerspectiveCamera(fov, 16 / 9, 0.05, 220);
    c2.position.set(x, y, z);
    c2.rotation.set(-0.12, yaw, 0, "YXZ");
    group.add(c2);
    return c2;
  };
  // three.js cameras look down -Z, so the forward camera is yawed by PI
  // cargo camera sits at the top-front interior corner looking down-back across both compartments (lid closed or open)
  const cargoCam = new THREE.PerspectiveCamera(92, 16 / 9, 0.03, 20);
  cargoCam.position.set(0, 0.502, 0.256);
  cargoCam.rotation.set(-Math.atan2(0.502 - 0.26, 0.256 - -0.05), 0, 0, "YXZ");
  group.add(cargoCam);
  const cams = { front: cam(0, 0.56, 0.42, Math.PI, 72), rear: cam(0, 0.56, -0.42, 0, 72), left: cam(0.33, 0.56, 0.1, -Math.PI / 2, 82), right: cam(-0.33, 0.56, 0.1, Math.PI / 2, 82), cargo: cargoCam };
  const setCargoLight = (on: boolean) => {
    cargoLight.intensity = on ? 2.2 : 0;
    cargoLedMat.emissiveIntensity = on ? 2.5 : 0;
  };
  let livery = 0xe3268f;
  const setLivery = (hex: number) => {
    if (hex === livery) return;
    livery = hex;
    paintShell(hex);
    shell.attributes.color.needsUpdate = true;
    lidMat.color.setHex(hex);
  };
  const dispose = () => {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    const texs = new Set<THREE.Texture>();
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) geos.add(mesh.geometry);
      if (mesh.material) {
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of list) {
          mats.add(m);
          const map = (m as THREE.MeshStandardMaterial).map;
          if (map) texs.add(map);
        }
      }
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    for (const t of texs) t.dispose();
  };
  return { group, lid, wheels, ring, headlight, head, tail, lidarSpin, food, batteries, cams, setCargoLight, setLivery, dispose };
}
