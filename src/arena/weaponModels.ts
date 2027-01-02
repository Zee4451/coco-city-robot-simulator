// Refined Smash Karts mounted 3D weapons (all 11 ItemKinds) with beveled bodies,
// hollow dark muzzles, additive starburst muzzle flashes (ZERO opaque clipping cones!),
// recoil springs, and multi-part flying projectile & mine factories.
// Local kart frame: +Z forward, +X = left, -X = right.
import * as THREE from "three";
import { roundedBoxGeo } from "./arenaGeom";
import type { ArenaTextures } from "./arenaTextures";
import type { ItemKind, ProjectileKind } from "./shared";

export interface WeaponAssets {
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
  greenMat: THREE.MeshStandardMaterial;
  yellowMat: THREE.MeshStandardMaterial;
  orangeRedMat: THREE.MeshStandardMaterial;
  redMat: THREE.MeshStandardMaterial;
  darkSteelMat: THREE.MeshStandardMaterial;
  steelMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  whiteMat: THREE.MeshStandardMaterial;
  cyanGlowMat: THREE.MeshBasicMaterial;
  cyanMetalMat: THREE.MeshStandardMaterial;
  iceMat: THREE.MeshStandardMaterial;
  limeMat: THREE.MeshStandardMaterial;
  holeMat: THREE.MeshBasicMaterial;
  flashYellowMat: THREE.MeshBasicMaterial;
  flashCyanMat: THREE.MeshBasicMaterial;
  flashOrangeMat: THREE.MeshBasicMaterial;
  flashLimeMat: THREE.MeshBasicMaterial;
  plumeOrangeMat: THREE.MeshBasicMaterial;
  plumeYellowMat: THREE.MeshBasicMaterial;
  fakeCrateMat: THREE.MeshStandardMaterial;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  rocketBodyGeo: THREE.BufferGeometry;
  rocketNoseGeo: THREE.BufferGeometry;
  rocketFinGeo: THREE.BufferGeometry;
  plumeGeo: THREE.BufferGeometry;
  flashPlaneGeo: THREE.BufferGeometry;
  mgOuterGeo: THREE.BufferGeometry;
  mgCoreGeo: THREE.BufferGeometry;
  bulletCoreGeo: THREE.BufferGeometry;
  bulletCrossGeo: THREE.BufferGeometry;
  cannonSphereGeo: THREE.BufferGeometry;
  cannonRingGeo: THREE.BufferGeometry;
  nukeBodyGeo: THREE.BufferGeometry;
  nukeStripeGeo: THREE.BufferGeometry;
  nukeNoseGeo: THREE.BufferGeometry;
  grenukeBodyGeo: THREE.BufferGeometry;
  grenukeRingGeo: THREE.BufferGeometry;
  grenukeCapGeo: THREE.BufferGeometry;
  grenukeLedGeo: THREE.BufferGeometry;
  snowballGeo: THREE.BufferGeometry;
  rocketStripeGeo: THREE.BufferGeometry;
  mineBaseGeo: THREE.BufferGeometry;
  mineCollarGeo: THREE.BufferGeometry;
  mineLedGeo: THREE.BufferGeometry;
  mineLedMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createWeaponAssets(textures: ArenaTextures, fakeCrateTex: THREE.Texture): WeaponAssets {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { geometries.add(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { materials.add(m); return m; };

  const flashMat = (color: number) =>
    trackMat(new THREE.MeshBasicMaterial({
      map: textures.starburst, color, transparent: true, opacity: 0.98,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
  const plumeMat = (color: number) =>
    trackMat(new THREE.MeshBasicMaterial({
      map: textures.flamePlume, color, transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));

  const plumeGeo = trackGeo(new THREE.PlaneGeometry(0.32, 0.95).rotateX(-Math.PI / 2));
  plumeGeo.translate(0, 0, -0.46);

  return {
    geometries, materials,
    greenMat: trackMat(new THREE.MeshStandardMaterial({ color: 0x3ec92a, roughness: 0.34, metalness: 0.12 })),
    yellowMat: trackMat(new THREE.MeshStandardMaterial({ color: 0xffd52b, roughness: 0.3, metalness: 0.15 })),
    orangeRedMat: trackMat(new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.32, metalness: 0.15 })),
    redMat: trackMat(new THREE.MeshStandardMaterial({ color: 0xef233c, roughness: 0.32, metalness: 0.15 })),
    darkSteelMat: trackMat(new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.45, metalness: 0.55 })),
    steelMat: trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.85 })),
    brassMat: trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.72 })),
    whiteMat: trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.08 })),
    cyanGlowMat: trackMat(new THREE.MeshBasicMaterial({ color: 0x38f7ff })),
    cyanMetalMat: trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.28, metalness: 0.35 })),
    iceMat: trackMat(new THREE.MeshStandardMaterial({ map: textures.crackedIce, color: 0xe0f2fe, roughness: 0.18, metalness: 0.1 })),
    limeMat: trackMat(new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.36, metalness: 0.15 })),
    holeMat: trackMat(new THREE.MeshBasicMaterial({ color: 0x050608 })),
    flashYellowMat: flashMat(0xfff059),
    flashCyanMat: flashMat(0x52f2ff),
    flashOrangeMat: flashMat(0xff922b),
    flashLimeMat: flashMat(0xb6ff4d),
    plumeOrangeMat: plumeMat(0xff7b14),
    plumeYellowMat: plumeMat(0xfff078),
    fakeCrateMat: trackMat(new THREE.MeshStandardMaterial({ map: fakeCrateTex, roughness: 0.35 })),
    trackGeo, trackMat,
    rocketBodyGeo: trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.86, 12).rotateX(Math.PI / 2)),
    rocketNoseGeo: trackGeo(new THREE.ConeGeometry(0.17, 0.38, 12).rotateX(Math.PI / 2)),
    rocketFinGeo: trackGeo(new THREE.BoxGeometry(0.045, 0.22, 0.26)),
    plumeGeo,
    flashPlaneGeo: trackGeo(new THREE.PlaneGeometry(0.85, 0.85)),
    mgOuterGeo: trackGeo(new THREE.BoxGeometry(0.12, 0.12, 1.75)),
    mgCoreGeo: trackGeo(new THREE.BoxGeometry(0.055, 0.055, 1.55)),
    bulletCoreGeo: trackGeo(new THREE.BoxGeometry(0.15, 0.13, 1.45)),
    bulletCrossGeo: trackGeo(new THREE.BoxGeometry(0.28, 0.045, 1.1)),
    cannonSphereGeo: trackGeo(new THREE.SphereGeometry(0.38, 14, 12)),
    cannonRingGeo: trackGeo(new THREE.TorusGeometry(0.37, 0.036, 6, 14)),
    nukeBodyGeo: trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 1.4, 14).rotateX(Math.PI / 2)),
    nukeStripeGeo: trackGeo(new THREE.CylinderGeometry(0.35, 0.35, 0.34, 14).rotateX(Math.PI / 2)),
    nukeNoseGeo: trackGeo(new THREE.ConeGeometry(0.35, 0.65, 14).rotateX(Math.PI / 2)),
    grenukeBodyGeo: trackGeo(new THREE.SphereGeometry(0.38, 14, 12)),
    grenukeRingGeo: trackGeo(new THREE.TorusGeometry(0.37, 0.055, 6, 14)),
    grenukeCapGeo: trackGeo(new THREE.CylinderGeometry(0.16, 0.18, 0.16, 10)),
    grenukeLedGeo: trackGeo(new THREE.SphereGeometry(0.095, 8, 8)),
    snowballGeo: trackGeo(new THREE.SphereGeometry(0.36, 14, 12)),
    rocketStripeGeo: trackGeo(new THREE.CylinderGeometry(0.168, 0.168, 0.2, 12).rotateX(Math.PI / 2)),
    mineBaseGeo: trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 0.16, 14)),
    mineCollarGeo: trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.12, 14)),
    mineLedGeo: trackGeo(new THREE.SphereGeometry(0.13, 10, 8)),
    mineLedMat: trackMat(new THREE.MeshBasicMaterial({ color: 0xff2244 })),
    dispose: () => { for (const g of geometries) g.dispose(); for (const m of materials) m.dispose(); },
  };
}

function makeAdditiveFlash(assets: WeaponAssets, flashMat: THREE.Material, plumeMat: THREE.Material, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(assets.flashPlaneGeo, flashMat);
  disc.scale.setScalar(scale * 0.92);
  const f1 = new THREE.Mesh(assets.plumeGeo, plumeMat);
  f1.rotation.y = Math.PI; f1.scale.set(scale * 0.95, scale * 0.95, scale * 0.85); f1.position.z = 0.02;
  const f2 = new THREE.Mesh(assets.plumeGeo, plumeMat);
  f2.rotation.y = Math.PI; f2.rotation.z = Math.PI / 2; f2.scale.set(scale * 0.95, scale * 0.95, scale * 0.85); f2.position.z = 0.02;
  g.add(disc, f1, f2);
  g.visible = false;
  return g;
}

export interface WeaponRig {
  group: THREE.Group;
  sync: (item: ItemKind | null, ammo: number, dt: number, time: number) => void;
  triggerFire: (item: ItemKind) => { backblast?: THREE.Vector3; muzzle?: THREE.Vector3 };
}

export function createWeaponRig(assets: WeaponAssets): WeaponRig {
  const group = new THREE.Group();
  const mounts = new Map<ItemKind, THREE.Group>();
  const register = (kind: ItemKind, g: THREE.Group) => { g.visible = false; group.add(g); mounts.set(kind, g); return g; };

  // 1. MACHINEGUN: Iconic hovering green HELICOPTER-ROTOR minigun drone (Screenshots #4-#5!)
  const mg = register("machinegun", new THREE.Group());
  mg.position.set(0, 1.68, 0.25);
  const mgGun = new THREE.Group();
  mg.add(mgGun);
  const mgBody = new THREE.Mesh(assets.trackGeo(new THREE.SphereGeometry(0.28, 12, 10)), assets.greenMat);
  mgBody.scale.set(0.95, 0.9, 1.28); mgBody.castShadow = true;
  const mgSideBox = new THREE.Mesh(assets.trackGeo(roundedBoxGeo(0.14, 0.2, 0.26, 0.03, 0.015, 2)), assets.yellowMat);
  mgSideBox.position.set(-0.26, -0.06, -0.02);
  const mgClamp = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 12).rotateX(Math.PI / 2)), assets.darkSteelMat);
  mgClamp.position.set(0, -0.02, 0.32);
  // Helicopter rotor mast + spinning blades!
  const mgMast = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.035, 0.045, 0.22, 8)), assets.darkSteelMat);
  mgMast.position.set(0, 0.28, 0);
  const mgRotor = new THREE.Group();
  mgRotor.position.set(0, 0.39, 0);
  for (let r = 0; r < 2; r++) {
    const blade = new THREE.Mesh(assets.trackGeo(new THREE.BoxGeometry(1.18, 0.022, 0.1)), assets.steelMat);
    blade.rotation.y = (r * Math.PI) / 2;
    mgRotor.add(blade);
  }
  const mgRotorHub = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 10)), assets.yellowMat);
  mgRotor.add(mgRotorHub);
  const mgSpin = new THREE.Group();
  mgSpin.position.set(0, -0.02, 0.34);
  const barrelGeo = assets.trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.78, 8).rotateX(Math.PI / 2));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const b = new THREE.Mesh(barrelGeo, assets.steelMat);
    b.position.set(Math.cos(a) * 0.084, Math.sin(a) * 0.084, 0.38); b.castShadow = true;
    mgSpin.add(b);
  }
  const ringMid = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.135, 0.135, 0.07, 12).rotateX(Math.PI / 2)), assets.darkSteelMat);
  ringMid.position.z = 0.5;
  const ringTip = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.135, 0.135, 0.065, 12).rotateX(Math.PI / 2)), assets.darkSteelMat);
  ringTip.position.z = 0.74;
  mgSpin.add(ringMid, ringTip);
  const mgFlash = makeAdditiveFlash(assets, assets.flashYellowMat, assets.plumeYellowMat, 1.15);
  mgFlash.position.set(0, -0.02, 1.12);
  mgGun.add(mgBody, mgSideBox, mgClamp, mgMast, mgRotor, mgSpin, mgFlash);

  // 2. BULLETS
  const bullets = register("bullets", new THREE.Group());
  const bulletRecs: { barrel: THREE.Group; flash: THREE.Group }[] = [];
  for (const sx of [-1, 1]) {
    const pod = new THREE.Group();
    pod.position.set(sx * 0.74, 0.56, 0.1);
    const base = new THREE.Mesh(assets.trackGeo(roundedBoxGeo(0.18, 0.18, 0.48, 0.04, 0.02, 3)), assets.darkSteelMat);
    base.position.y = -0.09;
    const rail = new THREE.Mesh(assets.trackGeo(roundedBoxGeo(0.12, 0.07, 0.3, 0.02, 0.01, 2)), assets.cyanMetalMat);
    rail.position.y = 0.08;
    const strut = new THREE.Mesh(assets.trackGeo(new THREE.BoxGeometry(0.24, 0.07, 0.12)), assets.darkSteelMat);
    strut.position.set(-sx * 0.14, -0.06, 0);
    const bGrp = new THREE.Group();
    const tube = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.056, 0.064, 0.58, 10).rotateX(Math.PI / 2)), assets.steelMat);
    tube.position.z = 0.34;
    const tip = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.068, 0.058, 0.1, 10).rotateX(Math.PI / 2)), assets.cyanGlowMat);
    tip.position.z = 0.62;
    const flash = makeAdditiveFlash(assets, assets.flashCyanMat, assets.flashCyanMat, 0.85);
    flash.position.z = 0.7;
    bGrp.add(tube, tip, flash);
    pod.add(base, rail, strut, bGrp);
    bullets.add(pod);
    bulletRecs.push({ barrel: bGrp, flash });
  }

  // 3. ROCKETS
  const rockets = register("rockets", new THREE.Group());
  rockets.position.set(0.76, 0.74, 0.12);
  const rkGun = new THREE.Group();
  rockets.add(rkGun);
  const rkTube = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.145, 0.145, 1.02, 14).rotateX(Math.PI / 2)), assets.orangeRedMat);
  rkTube.castShadow = true;
  const rkFrontRing = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.172, 0.172, 0.1, 14).rotateX(Math.PI / 2)), assets.darkSteelMat);
  rkFrontRing.position.z = 0.5;
  const rkRearBell = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.145, 0.2, 0.2, 14).rotateX(Math.PI / 2)), assets.darkSteelMat);
  rkRearBell.position.z = -0.54;
  const rkHole = new THREE.Mesh(assets.trackGeo(new THREE.CircleGeometry(0.12, 12).rotateY(Math.PI)), assets.holeMat);
  rkHole.position.z = -0.645;
  const rkBand = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.155, 0.155, 0.12, 14).rotateX(Math.PI / 2)), assets.yellowMat);
  rkBand.position.z = 0.12;
  const rkSight = new THREE.Mesh(assets.trackGeo(roundedBoxGeo(0.08, 0.13, 0.2, 0.02, 0.01, 2)), assets.darkSteelMat);
  rkSight.position.set(0, 0.14, 0.2);
  const rkStrut = new THREE.Mesh(assets.trackGeo(new THREE.BoxGeometry(0.16, 0.3, 0.12)), assets.darkSteelMat);
  rkStrut.position.set(-0.18, -0.2, 0);
  const rkPeek = new THREE.Mesh(assets.rocketNoseGeo, assets.redMat);
  rkPeek.scale.setScalar(0.76); rkPeek.position.z = 0.62;
  const rkFlash = makeAdditiveFlash(assets, assets.flashOrangeMat, assets.plumeOrangeMat, 1.0);
  rkFlash.position.z = 0.62;
  const rkBack = new THREE.Mesh(assets.flashPlaneGeo, assets.flashYellowMat);
  rkBack.scale.setScalar(0.68); rkBack.position.z = -0.68; rkBack.visible = false;
  rkGun.add(rkTube, rkFrontRing, rkRearBell, rkHole, rkBand, rkSight, rkStrut, rkPeek, rkFlash, rkBack);

  // 4. CANNONBALLS
  const cannon = register("cannonballs", new THREE.Group());
  cannon.position.set(-0.72, 0.72, 0.06);
  const cnGun = new THREE.Group();
  const cnBody = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.16, 0.21, 0.82, 14).rotateX(Math.PI / 2)), assets.darkSteelMat);
  cnBody.position.z = 0.16; cnBody.castShadow = true;
  const cnMouth = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.2, 0.17, 0.14, 14).rotateX(Math.PI / 2)), assets.brassMat);
  cnMouth.position.z = 0.56;
  const cnRear = new THREE.Mesh(assets.trackGeo(new THREE.SphereGeometry(0.21, 12, 10)), assets.darkSteelMat);
  cnRear.position.z = -0.24;
  const cnStrut = new THREE.Mesh(assets.trackGeo(new THREE.BoxGeometry(0.18, 0.24, 0.16)), assets.darkSteelMat);
  cnStrut.position.set(0.18, -0.18, 0.02);
  const cnFlash = makeAdditiveFlash(assets, assets.flashOrangeMat, assets.plumeOrangeMat, 1.15);
  cnFlash.position.z = 0.66;
  cnGun.add(cnBody, cnMouth, cnRear, cnStrut, cnFlash);
  cannon.add(cnGun);

  // 5. NUKE
  const nuke = register("nuke", new THREE.Group());
  nuke.position.set(0, 1.15, -0.2);
  const nkRack = new THREE.Mesh(assets.trackGeo(roundedBoxGeo(0.5, 0.12, 0.56, 0.04, 0.015, 3)), assets.darkSteelMat);
  nkRack.position.y = -0.18;
  const nkMissile = new THREE.Group();
  nkMissile.rotation.x = -0.16;
  const nkBody = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.17, 0.17, 0.78, 12).rotateX(Math.PI / 2)), assets.yellowMat);
  nkBody.castShadow = true;
  const nkStripe = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.178, 0.178, 0.2, 12).rotateX(Math.PI / 2)), assets.darkSteelMat);
  nkStripe.position.z = 0.08;
  const nkNose = new THREE.Mesh(assets.trackGeo(new THREE.ConeGeometry(0.175, 0.36, 12).rotateX(Math.PI / 2)), assets.redMat);
  nkNose.position.z = 0.56;
  const nkTipMat = assets.trackMat(new THREE.MeshBasicMaterial({ color: 0xff2244 }));
  const nkBeacon = new THREE.Mesh(assets.trackGeo(new THREE.SphereGeometry(0.065, 8, 8)), nkTipMat);
  nkBeacon.position.z = 0.76;
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(assets.rocketFinGeo, assets.redMat);
    f.scale.setScalar(0.8);
    const a = (i / 4) * Math.PI * 2;
    f.position.set(Math.sin(a) * 0.19, Math.cos(a) * 0.19, -0.32);
    f.rotation.z = -a;
    nkMissile.add(f);
  }
  const nkFlash = makeAdditiveFlash(assets, assets.flashOrangeMat, assets.plumeOrangeMat, 1.35);
  nkFlash.position.z = 0.8;
  nkMissile.add(nkBody, nkStripe, nkNose, nkBeacon, nkFlash);
  nuke.add(nkRack, nkMissile);

  // 6. GRENUKE
  const grenuke = register("grenuke", new THREE.Group());
  grenuke.position.set(-0.74, 0.64, 0.1);
  const gnGun = new THREE.Group();
  const gnBody = new THREE.Mesh(assets.trackGeo(roundedBoxGeo(0.22, 0.22, 0.5, 0.04, 0.02, 3)), assets.limeMat);
  gnBody.position.y = -0.11;
  const gnDrum = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.2, 12).rotateX(Math.PI / 2)), assets.yellowMat);
  gnDrum.position.set(0, 0, 0.02);
  const gnBarrel = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.115, 0.125, 0.54, 12).rotateX(Math.PI / 2)), assets.darkSteelMat);
  gnBarrel.position.set(0, 0.03, 0.4);
  const gnStrut = new THREE.Mesh(assets.trackGeo(new THREE.BoxGeometry(0.22, 0.09, 0.14)), assets.darkSteelMat);
  gnStrut.position.set(0.18, -0.1, -0.02);
  const gnFlash = makeAdditiveFlash(assets, assets.flashLimeMat, assets.flashLimeMat, 1.0);
  gnFlash.position.set(0, 0.03, 0.7);
  gnGun.add(gnBody, gnDrum, gnBarrel, gnStrut, gnFlash);
  grenuke.add(gnGun);

  // 7. SNOWBALL
  const snowball = register("snowball", new THREE.Group());
  snowball.position.set(0.74, 0.62, 0.1);
  const snGun = new THREE.Group();
  const snBody = new THREE.Mesh(assets.trackGeo(new THREE.CylinderGeometry(0.12, 0.16, 0.74, 12).rotateX(Math.PI / 2)), assets.cyanMetalMat);
  snBody.position.z = 0.12;
  const snCollar = new THREE.Mesh(assets.trackGeo(new THREE.TorusGeometry(0.15, 0.045, 8, 12)), assets.whiteMat);
  snCollar.position.z = 0.48;
  const snBall = new THREE.Mesh(assets.trackGeo(new THREE.SphereGeometry(0.13, 10, 8)), assets.iceMat);
  snBall.position.z = 0.52;
  const snStrut = new THREE.Mesh(assets.trackGeo(new THREE.BoxGeometry(0.2, 0.1, 0.12)), assets.darkSteelMat);
  snStrut.position.set(-0.18, -0.1, 0);
  const snFlash = makeAdditiveFlash(assets, assets.flashCyanMat, assets.flashCyanMat, 0.95);
  snFlash.position.z = 0.62;
  snGun.add(snBody, snCollar, snBall, snStrut, snFlash);
  snowball.add(snGun);

  // 8. MINES
  const mines = register("mines", new THREE.Group());
  mines.position.set(0, 1.05, -0.58);
  const mineRackMeshes: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const m = buildMineMesh(assets);
    m.scale.setScalar(0.76); m.position.set(0, i * 0.22, 0);
    mines.add(m); mineRackMeshes.push(m);
  }

  // 9. SPIKES
  const spikesCarry = register("spikes", new THREE.Group());
  spikesCarry.position.y = 0.36;
  const carryConeGeo = assets.trackGeo(new THREE.ConeGeometry(0.11, 0.36, 6).rotateX(Math.PI / 2));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const c = new THREE.Mesh(carryConeGeo, assets.steelMat);
    c.position.set(Math.sin(a) * 0.96, 0, Math.cos(a) * 0.96); c.rotation.y = a;
    spikesCarry.add(c);
  }

  // 10. INVINCIBLE
  const invCarry = register("invincible", new THREE.Group());
  invCarry.position.set(0, 1.48, 0);
  invCarry.add(
    new THREE.Mesh(assets.trackGeo(new THREE.OctahedronGeometry(0.28, 0)), assets.yellowMat),
    new THREE.Mesh(assets.trackGeo(new THREE.TorusGeometry(0.38, 0.048, 6, 16).rotateX(Math.PI / 2)), assets.flashYellowMat),
  );

  // 11. FAKELOOT
  const fakeCarry = register("fakeloot", new THREE.Group());
  fakeCarry.position.set(0, 1.15, -0.52);
  const fakeBox = new THREE.Mesh(assets.trackGeo(roundedBoxGeo(0.5, 0.5, 0.5, 0.06, 0.02, 3)), assets.fakeCrateMat);
  fakeBox.position.y = -0.25; fakeBox.rotation.set(0.12, 0.3, 0.1);
  fakeCarry.add(fakeBox);

  let recoilMg = 0, recoilBL = 0, recoilBR = 0, bAlt = 0;
  let recoilRk = 0, recoilCn = 0, recoilNk = 0, recoilGn = 0, recoilSn = 0;
  let mgSpinSpd = 0;
  let fMg = 0, fBL = 0, fBR = 0, fRk = 0, fCn = 0, fNk = 0, fGn = 0, fSn = 0;

  const triggerFire = (item: ItemKind): { backblast?: THREE.Vector3; muzzle?: THREE.Vector3 } => {
    if (item === "machinegun") { recoilMg = 1; fMg = 0.11; mgSpinSpd = 32; return { muzzle: new THREE.Vector3(0, 1.66, 1.35) }; }
    if (item === "bullets") {
      if (bAlt++ % 2 === 0) { recoilBL = 1; fBL = 0.1; } else { recoilBR = 1; fBR = 0.1; }
      return { muzzle: new THREE.Vector3(bAlt % 2 === 0 ? 0.74 : -0.74, 0.56, 0.9) };
    }
    if (item === "rockets") { recoilRk = 1; fRk = 0.2; return { muzzle: new THREE.Vector3(0.76, 0.74, 0.9), backblast: new THREE.Vector3(0.76, 0.74, -0.7) }; }
    if (item === "cannonballs") { recoilCn = 1; fCn = 0.22; return { muzzle: new THREE.Vector3(-0.72, 0.72, 0.85), backblast: new THREE.Vector3(-0.72, 0.72, -0.45) }; }
    if (item === "nuke") { recoilNk = 1; fNk = 0.26; return { muzzle: new THREE.Vector3(0, 1.15, 0.85), backblast: new THREE.Vector3(0, 1.15, -0.82) }; }
    if (item === "grenuke") { recoilGn = 1; fGn = 0.18; return { muzzle: new THREE.Vector3(-0.74, 0.68, 0.85) }; }
    if (item === "snowball") { recoilSn = 1; fSn = 0.16; return { muzzle: new THREE.Vector3(0.74, 0.62, 0.8) }; }
    return {};
  };

  const sync = (item: ItemKind | null, ammo: number, dt: number, time: number) => {
    for (const [k, g] of mounts) g.visible = k === item;
    if (item === "machinegun") {
      mg.position.y = 1.68 + Math.sin(time * 5.2) * 0.08;
      mgRotor.rotation.y += dt * 32;
      mgSpinSpd *= Math.exp(-dt * 4.5); mgSpin.rotation.z += (1.8 + mgSpinSpd) * dt;
      recoilMg *= Math.exp(-dt * 18); mgGun.position.z = -recoilMg * 0.14;
      fMg = Math.max(0, fMg - dt); mgFlash.visible = fMg > 0;
      if (mgFlash.visible) { mgFlash.rotation.z = time * 46; mgFlash.scale.setScalar(0.9 + Math.sin(time * 95) * 0.22); }
    } else if (item === "bullets") {
      recoilBL *= Math.exp(-dt * 18); recoilBR *= Math.exp(-dt * 18);
      bulletRecs[0].barrel.position.z = -recoilBL * 0.12; bulletRecs[1].barrel.position.z = -recoilBR * 0.12;
      fBL = Math.max(0, fBL - dt); fBR = Math.max(0, fBR - dt);
      bulletRecs[0].flash.visible = fBL > 0; bulletRecs[1].flash.visible = fBR > 0;
    } else if (item === "rockets") {
      recoilRk *= Math.exp(-dt * 11); rkGun.position.z = -recoilRk * 0.24;
      fRk = Math.max(0, fRk - dt); rkFlash.visible = fRk > 0; rkBack.visible = fRk > 0;
      rkPeek.visible = ammo > 0 && fRk <= 0.04;
    } else if (item === "cannonballs") {
      recoilCn *= Math.exp(-dt * 9); cnGun.position.z = -recoilCn * 0.24;
      fCn = Math.max(0, fCn - dt); cnFlash.visible = fCn > 0;
    } else if (item === "nuke") {
      recoilNk *= Math.exp(-dt * 8); nkMissile.position.z = -recoilNk * 0.24;
      nkTipMat.color.setHex(Math.sin(time * 16) > 0 ? 0xff2244 : 0x450a0a);
      fNk = Math.max(0, fNk - dt); nkFlash.visible = fNk > 0;
    } else if (item === "grenuke") {
      recoilGn *= Math.exp(-dt * 12); gnGun.position.z = -recoilGn * 0.18;
      fGn = Math.max(0, fGn - dt); gnFlash.visible = fGn > 0;
    } else if (item === "snowball") {
      recoilSn *= Math.exp(-dt * 12); snGun.position.z = -recoilSn * 0.18;
      fSn = Math.max(0, fSn - dt); snFlash.visible = fSn > 0;
    } else if (item === "mines") {
      for (let i = 0; i < mineRackMeshes.length; i++) mineRackMeshes[i].visible = i < Math.max(1, ammo);
      mines.rotation.y = Math.sin(time * 2.5) * 0.08;
    } else if (item === "spikes") {
      spikesCarry.rotation.y += dt * 1.5;
    } else if (item === "invincible") {
      invCarry.rotation.y += dt * 3.8; invCarry.position.y = 1.48 + Math.sin(time * 5) * 0.08;
    } else if (item === "fakeloot") {
      fakeCarry.rotation.y += dt * 1.6;
    }
  };

  return { group, sync, triggerFire };
}

export function buildProjectileMesh(kind: ProjectileKind, assets: WeaponAssets): THREE.Group {
  const g = new THREE.Group();
  if (kind === "mg") {
    g.add(
      new THREE.Mesh(assets.mgOuterGeo, assets.flashYellowMat),
      new THREE.Mesh(assets.mgCoreGeo, assets.whiteMat),
    );
  } else if (kind === "bullet") {
    g.add(
      new THREE.Mesh(assets.bulletCoreGeo, assets.cyanGlowMat),
      new THREE.Mesh(assets.bulletCrossGeo, assets.flashCyanMat),
    );
  } else if (kind === "cannonball") {
    const fuse = new THREE.Mesh(assets.flashPlaneGeo, assets.flashOrangeMat);
    fuse.scale.setScalar(0.45); fuse.position.set(0, 0.4, 0);
    g.add(
      new THREE.Mesh(assets.cannonSphereGeo, assets.darkSteelMat),
      new THREE.Mesh(assets.cannonRingGeo, assets.brassMat),
      fuse,
    );
  } else if (kind === "nuke") {
    const body = new THREE.Mesh(assets.nukeBodyGeo, assets.yellowMat);
    const stripe = new THREE.Mesh(assets.nukeStripeGeo, assets.darkSteelMat);
    stripe.position.z = 0.12;
    const nose = new THREE.Mesh(assets.nukeNoseGeo, assets.redMat);
    nose.position.z = 1.02;
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(assets.rocketFinGeo, assets.redMat);
      f.scale.set(1.4, 1.5, 1.5);
      const a = (i / 4) * Math.PI * 2;
      f.position.set(Math.sin(a) * 0.38, Math.cos(a) * 0.38, -0.54); f.rotation.z = -a;
      g.add(f);
    }
    const p1 = new THREE.Mesh(assets.plumeGeo, assets.plumeOrangeMat); p1.scale.set(2.1, 2.1, 1.9); p1.position.z = -0.7;
    const p2 = new THREE.Mesh(assets.plumeGeo, assets.plumeOrangeMat); p2.rotation.z = Math.PI / 2; p2.scale.set(2.1, 2.1, 1.9); p2.position.z = -0.7;
    g.add(body, stripe, nose, p1, p2);
  } else if (kind === "grenuke") {
    const cap = new THREE.Mesh(assets.grenukeCapGeo, assets.darkSteelMat);
    cap.position.y = 0.38;
    const led = new THREE.Mesh(assets.grenukeLedGeo, assets.redMat);
    led.position.y = 0.5;
    g.add(
      new THREE.Mesh(assets.grenukeBodyGeo, assets.greenMat),
      new THREE.Mesh(assets.grenukeRingGeo, assets.yellowMat),
      cap, led,
    );
  } else if (kind === "snowball") {
    g.add(
      new THREE.Mesh(assets.snowballGeo, assets.iceMat),
      new THREE.Mesh(assets.flashPlaneGeo, assets.flashCyanMat),
    );
  } else {
    const body = new THREE.Mesh(assets.rocketBodyGeo, assets.whiteMat);
    const stripe = new THREE.Mesh(assets.rocketStripeGeo, assets.orangeRedMat);
    stripe.position.z = -0.1;
    const nose = new THREE.Mesh(assets.rocketNoseGeo, assets.redMat);
    nose.position.z = 0.62;
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(assets.rocketFinGeo, assets.redMat);
      const a = (i / 4) * Math.PI * 2;
      fin.position.set(Math.sin(a) * 0.19, Math.cos(a) * 0.19, -0.32); fin.rotation.z = -a;
      g.add(fin);
    }
    const p1 = new THREE.Mesh(assets.plumeGeo, assets.plumeOrangeMat); p1.position.z = -0.42; p1.scale.set(1.2, 1.2, 1.15);
    const p2 = new THREE.Mesh(assets.plumeGeo, assets.plumeYellowMat); p2.rotation.z = Math.PI / 2; p2.position.z = -0.42; p2.scale.set(0.95, 0.95, 0.9);
    g.add(body, stripe, nose, p1, p2);
  }
  return g;
}

export function buildMineMesh(assets: WeaponAssets): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(assets.mineBaseGeo, assets.redMat);
  base.position.y = 0.08; base.castShadow = true;
  const collar = new THREE.Mesh(assets.mineCollarGeo, assets.darkSteelMat);
  collar.position.y = 0.17;
  const led = new THREE.Mesh(assets.mineLedGeo, assets.mineLedMat);
  led.position.y = 0.25;
  g.add(base, collar, led);
  return g;
}
