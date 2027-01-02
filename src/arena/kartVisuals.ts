// True low-slung open-wheel Smash Karts racing chassis with exposed steering tires,
// rounded side pods, rear chrome engine bay, 4 angled anodized blue/red exhaust pipes,
// additive jet flame plumes, and a cute sculpted Coco mini driver head in the cockpit!
import * as THREE from "three";
import { kartSidePodGeo, roundedBoxGeo } from "./arenaGeom";
import type { ArenaTextures } from "./arenaTextures";

export const KART_VISUAL_SCALE = 1.62;
const WHEEL_R = 0.165;
const FRONT_WHEEL_R = 0.145;

export interface KartRig {
  root: THREE.Group;
  yawGroup: THREE.Group;
  lidarSpin: THREE.Object3D;
  wheelSpins: THREE.Object3D[];
  frontPivots: THREE.Object3D[];
  steerWheel: THREE.Object3D;
  exhaustFlames: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  setLivery: (hex: number) => void;
  setSteer: (steer: number) => void;
  setFlameState: (intensity: number, turbo: boolean, invincible: boolean, time: number) => void;
  dispose: () => void;
}

export function createKartRig(livery: number, textures: ArenaTextures): KartRig {
  const root = new THREE.Group();
  const yawGroup = new THREE.Group();
  const rig = new THREE.Group();
  rig.scale.setScalar(KART_VISUAL_SCALE);
  yawGroup.add(rig);
  root.add(yawGroup);

  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const G = <T extends THREE.BufferGeometry>(g: T): T => { geos.add(g); return g; };
  const M = <T extends THREE.Material>(m: T): T => { mats.add(m); return m; };
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = rig, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Glossy Smash Karts PBR materials
  const liveryMat = M(new THREE.MeshStandardMaterial({ color: livery, roughness: 0.28, metalness: 0.08 }));
  const stripeWhite = M(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.05 }));
  const darkFrame = M(new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.52, metalness: 0.32 }));
  const chrome = M(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.88 }));
  const engineMetal = M(new THREE.MeshStandardMaterial({ color: 0x7b8594, roughness: 0.36, metalness: 0.78 }));
  const tipBlue = M(new THREE.MeshStandardMaterial({ color: 0x1d8bff, roughness: 0.26, metalness: 0.52 }));
  const tipRed = M(new THREE.MeshStandardMaterial({ color: 0xff2b45, roughness: 0.26, metalness: 0.52 }));
  const tireMat = M(new THREE.MeshStandardMaterial({ map: textures.tireTread, color: 0x1e222b, roughness: 0.86, metalness: 0.05 }));
  const rimAccent = M(new THREE.MeshStandardMaterial({ color: livery, roughness: 0.3, metalness: 0.25 }));
  const visorMat = M(new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.08, metalness: 0.85 }));
  const eyeMat = M(new THREE.MeshBasicMaterial({ color: 0x52f2ff }));
  const ringMat = M(new THREE.MeshBasicMaterial({ color: livery }));
  const seatMat = M(new THREE.MeshStandardMaterial({ color: 0x262b36, roughness: 0.75 }));
  const holeMat = M(new THREE.MeshBasicMaterial({ color: 0x050608 }));

  // ── 1. LOW-SLUNG FLOORPAN + FRONT & REAR BUMPERS ──
  add(G(roundedBoxGeo(0.54, 0.065, 0.86, 0.09, 0.015, 3)), darkFrame, 0, 0.08, 0.0);
  // Front rounded nerf bumper bar
  add(G(roundedBoxGeo(0.76, 0.08, 0.14, 0.06, 0.02, 4)), darkFrame, 0, 0.11, 0.48);
  add(G(roundedBoxGeo(0.58, 0.04, 0.04, 0.02, 0.01, 2)), liveryMat, 0, 0.115, 0.545);
  // Rear curved nerf bumper bar
  add(G(roundedBoxGeo(0.84, 0.09, 0.12, 0.05, 0.02, 4)), darkFrame, 0, 0.12, -0.47);
  add(G(roundedBoxGeo(0.68, 0.045, 0.04, 0.02, 0.01, 2)), tipBlue, 0, 0.12, -0.525);

  // ── 2. SLOPED AERODYNAMIC FRONT NOSE CONE + WHITE RACING STRIPE ──
  const nose = add(G(roundedBoxGeo(0.32, 0.18, 0.44, 0.1, 0.035, 4)), liveryMat, 0, 0.15, 0.28);
  nose.rotation.x = 0.28;
  const noseStripe = add(G(new THREE.BoxGeometry(0.085, 0.02, 0.42)), stripeWhite, 0, 0.34, 0.28, rig, false);
  noseStripe.rotation.x = 0.28;
  const plate = add(G(roundedBoxGeo(0.18, 0.11, 0.03, 0.03, 0.01, 3)), stripeWhite, 0, 0.26, 0.46);
  plate.rotation.x = -0.35;

  // ── 3. SCULPTED ROUNDED SIDE PODS (classic Smash Karts silhouette!) ──
  const podGeo = G(kartSidePodGeo());
  for (const s of [-1, 1]) {
    add(podGeo, liveryMat, s * 0.27, 0.13, -0.02);
    add(G(roundedBoxGeo(0.025, 0.05, 0.42, 0.02, 0.008, 2)), stripeWhite, s * 0.385, 0.2, 0.01, rig, false);
  }

  // ── 4. COCKPIT SEAT, STEERING COLUMN & STEERING WHEEL ──
  add(G(roundedBoxGeo(0.34, 0.24, 0.1, 0.04, 0.02, 3)), seatMat, 0, 0.16, -0.14);
  add(G(roundedBoxGeo(0.34, 0.07, 0.26, 0.04, 0.015, 3)), seatMat, 0, 0.14, -0.02);
  const col = add(G(new THREE.CylinderGeometry(0.022, 0.025, 0.24, 8)), darkFrame, 0, 0.28, 0.22);
  col.rotation.x = -0.45;
  const steerWheel = new THREE.Group();
  steerWheel.position.set(0, 0.35, 0.15);
  steerWheel.rotation.x = -0.45;
  add(G(new THREE.TorusGeometry(0.095, 0.018, 7, 14)), darkFrame, 0, 0, 0, steerWheel);
  add(G(new THREE.BoxGeometry(0.16, 0.02, 0.02)), chrome, 0, 0, 0, steerWheel);
  rig.add(steerWheel);

  // ── 5. EXPOSED WIDE OPEN WHEELS (Front wheels physically steer!) ──
  const rearTireGeo = G(new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.21, 18).rotateZ(Math.PI / 2));
  const rearRimGeo = G(new THREE.CylinderGeometry(WHEEL_R * 0.62, WHEEL_R * 0.62, 0.222, 12).rotateZ(Math.PI / 2));
  const rearCollarGeo = G(new THREE.TorusGeometry(WHEEL_R * 0.62, 0.018, 6, 16).rotateY(Math.PI / 2));
  const frontTireGeo = G(new THREE.CylinderGeometry(FRONT_WHEEL_R, FRONT_WHEEL_R, 0.155, 16).rotateZ(Math.PI / 2));
  const frontRimGeo = G(new THREE.CylinderGeometry(FRONT_WHEEL_R * 0.62, FRONT_WHEEL_R * 0.62, 0.168, 12).rotateZ(Math.PI / 2));
  const frontCollarGeo = G(new THREE.TorusGeometry(FRONT_WHEEL_R * 0.62, 0.016, 6, 14).rotateY(Math.PI / 2));
  const spokeGeo = G(new THREE.BoxGeometry(0.02, FRONT_WHEEL_R * 1.15, 0.032));
  add(G(new THREE.CylinderGeometry(0.026, 0.026, 0.88, 8).rotateZ(Math.PI / 2)), chrome, 0, WHEEL_R, -0.28);
  add(G(new THREE.CylinderGeometry(0.022, 0.022, 0.82, 8).rotateZ(Math.PI / 2)), chrome, 0, FRONT_WHEEL_R, 0.31);

  const wheelSpins: THREE.Object3D[] = [];
  const frontPivots: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const spin = new THREE.Group();
    spin.position.set(s * 0.44, WHEEL_R, -0.28);
    add(rearTireGeo, tireMat, 0, 0, 0, spin);
    add(rearRimGeo, chrome, 0, 0, 0, spin);
    add(rearCollarGeo, rimAccent, s * 0.105, 0, 0, spin);
    for (let k = 0; k < 2; k++) {
      const sp = add(spokeGeo, darkFrame, s * 0.115, 0, 0, spin, false);
      sp.rotation.x = (k * Math.PI) / 2;
    }
    rig.add(spin);
    wheelSpins.push(spin);
  }
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.4, FRONT_WHEEL_R, 0.31);
    const spin = new THREE.Group();
    add(frontTireGeo, tireMat, 0, 0, 0, spin);
    add(frontRimGeo, chrome, 0, 0, 0, spin);
    add(frontCollarGeo, rimAccent, s * 0.078, 0, 0, spin);
    for (let k = 0; k < 2; k++) {
      const sp = add(spokeGeo, darkFrame, s * 0.088, 0, 0, spin, false);
      sp.rotation.x = (k * Math.PI) / 2;
      sp.scale.setScalar(0.86);
    }
    pivot.add(spin);
    rig.add(pivot);
    frontPivots.push(pivot);
    wheelSpins.push(spin);
  }

  // ── 6. EXPOSED REAR CHROME ENGINE BAY + ROLL BAR + 4 ANODIZED EXHAUSTS! ──
  add(G(roundedBoxGeo(0.32, 0.25, 0.28, 0.04, 0.02, 3)), engineMetal, 0, 0.14, -0.34);
  for (let i = 0; i < 4; i++) {
    add(G(new THREE.BoxGeometry(0.34, 0.018, 0.22)), chrome, 0, 0.2 + i * 0.042, -0.34, rig, false);
  }
  add(G(new THREE.TorusGeometry(0.22, 0.026, 7, 14, Math.PI)), darkFrame, 0, 0.38, -0.22);

  const pipeGeo = G(new THREE.CylinderGeometry(0.044, 0.038, 0.32, 10).rotateX(Math.PI / 2));
  const collarGeo = G(new THREE.TorusGeometry(0.046, 0.012, 6, 12));
  const tipGeo = G(new THREE.CylinderGeometry(0.056, 0.046, 0.085, 10).rotateX(Math.PI / 2));
  const holeGeo = G(new THREE.CircleGeometry(0.04, 10).rotateY(Math.PI));

  const outerFlameMat = M(new THREE.MeshBasicMaterial({
    map: textures.flamePlume,
    color: 0xff9a1a,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  const innerFlameMat = M(new THREE.MeshBasicMaterial({
    map: textures.flamePlume,
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  const plumeGeo = G(new THREE.PlaneGeometry(0.16, 0.56).rotateX(-Math.PI / 2));
  plumeGeo.translate(0, 0, -0.28);

  const exhaustFlames = new THREE.Group();
  rig.add(exhaustFlames);

  const buildPipe = (px: number, py: number, pz: number, rx: number, ry: number, tipMat: THREE.Material, sc = 1) => {
    const pg = new THREE.Group();
    pg.position.set(px, py, pz);
    pg.rotation.set(rx, ry, 0);
    pg.scale.setScalar(sc);
    add(pipeGeo, chrome, 0, 0, 0, pg);
    add(collarGeo, darkFrame, 0, 0, -0.07, pg, false);
    add(tipGeo, tipMat, 0, 0, -0.17, pg);
    add(holeGeo, holeMat, 0, 0, -0.215, pg, false);
    rig.add(pg);

    const fg = new THREE.Group();
    fg.position.set(px, py, pz);
    fg.rotation.set(rx, ry, 0);
    fg.scale.setScalar(sc);
    const holder = new THREE.Group();
    holder.position.z = -0.21;
    const p1 = new THREE.Mesh(plumeGeo, outerFlameMat);
    const p2 = new THREE.Mesh(plumeGeo, outerFlameMat); p2.rotation.z = Math.PI / 2;
    const c1 = new THREE.Mesh(plumeGeo, innerFlameMat); c1.scale.set(0.55, 0.55, 0.65);
    holder.add(p1, p2, c1);
    fg.add(holder);
    exhaustFlames.add(fg);
  };

  buildPipe(0.24, 0.22, -0.41, 0.24, -0.2, tipBlue, 1.05);
  buildPipe(-0.24, 0.22, -0.41, 0.24, 0.2, tipRed, 1.05);
  buildPipe(0.15, 0.39, -0.4, 0.42, -0.14, tipRed, 0.85);
  buildPipe(-0.15, 0.39, -0.4, 0.42, 0.14, tipBlue, 0.85);

  // ── 7. CUTE SCULPTED COCO DRIVER HEAD + GLOWING VISOR & SPINNING LIDAR HAT! ──
  const driver = new THREE.Group();
  driver.position.set(0, 0.38, -0.03);
  add(G(roundedBoxGeo(0.28, 0.14, 0.26, 0.08, 0.02, 4)), stripeWhite, 0, -0.06, 0, driver);
  add(G(roundedBoxGeo(0.32, 0.24, 0.3, 0.11, 0.045, 5)), stripeWhite, 0, 0.06, 0, driver);
  add(G(roundedBoxGeo(0.33, 0.065, 0.31, 0.1, 0.022, 5)), liveryMat, 0, 0.25, 0, driver);
  add(G(roundedBoxGeo(0.336, 0.018, 0.316, 0.1, 0.005, 4)), ringMat, 0, 0.24, 0, driver, false);
  add(G(roundedBoxGeo(0.23, 0.105, 0.055, 0.04, 0.014, 4)), visorMat, 0, 0.12, 0.135, driver);
  const eyeGeo = G(new THREE.SphereGeometry(0.028, 8, 6));
  const eL = add(eyeGeo, eyeMat, 0.058, 0.168, 0.162, driver, false); eL.scale.set(1, 1.25, 0.45);
  const eR = add(eyeGeo, eyeMat, -0.058, 0.168, 0.162, driver, false); eR.scale.set(1, 1.25, 0.45);
  const handGeo = G(new THREE.SphereGeometry(0.044, 8, 6));
  add(handGeo, darkFrame, 0.11, 0.02, 0.16, driver);
  add(handGeo, darkFrame, -0.11, 0.02, 0.16, driver);
  add(G(new THREE.CylinderGeometry(0.048, 0.056, 0.036, 12)), darkFrame, 0, 0.33, 0.02, driver);
  const lidarSpin = new THREE.Group();
  lidarSpin.position.set(0, 0.36, 0.02);
  add(G(new THREE.CylinderGeometry(0.046, 0.046, 0.026, 12)), visorMat, 0, 0, 0, lidarSpin);
  add(G(new THREE.BoxGeometry(0.014, 0.022, 0.022)), ringMat, 0, 0, 0.04, lidarSpin, false);
  driver.add(lidarSpin);
  rig.add(driver);

  const setLivery = (hex: number) => {
    liveryMat.color.setHex(hex);
    rimAccent.color.setHex(hex);
    ringMat.color.setHex(hex);
  };

  const setSteer = (steer: number) => {
    const ang = Math.max(-0.5, Math.min(0.5, steer * 0.48));
    for (const p of frontPivots) p.rotation.y = ang;
    steerWheel.rotation.z = -steer * 0.8;
    driver.rotation.y = steer * 0.22;
  };

  const setFlameState = (intensity: number, turbo: boolean, invincible: boolean, time: number) => {
    const visible = intensity > 0.34;
    exhaustFlames.visible = visible;
    if (!visible) return;
    if (invincible) outerFlameMat.color.setHSL((time * 3.2) % 1, 1, 0.62);
    else if (turbo) outerFlameMat.color.setHex(0x38e8ff);
    else outerFlameMat.color.setHex(0xff8c1a);
    const flicker = 0.84 + Math.sin(time * 52) * 0.22 + Math.cos(time * 33) * 0.12;
    const len = Math.max(0.42, intensity * 1.15) * flicker;
    const wid = 0.78 + Math.min(0.48, intensity * 0.32);
    for (const fg of exhaustFlames.children) {
      const holder = fg.children[0];
      if (holder) holder.scale.set(wid, wid, len);
    }
  };

  return {
    root, yawGroup, lidarSpin, wheelSpins, frontPivots, steerWheel, exhaustFlames, ringMat,
    setLivery, setSteer, setFlameState,
    dispose: () => { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); },
  };
}
