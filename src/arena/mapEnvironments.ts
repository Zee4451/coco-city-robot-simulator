// Richly sculpted, textured Smash Karts v4 map environments for all 8 arenas.
// Uses cached painted textures (arenaTextures.ts) + beveled/curved geometry (arenaGeom.ts)
// with real shadow casting. Zero collision edits!
import * as THREE from "three";
import {
  archSpanGeo,
  balloonGeo,
  curvedPagodaRoofGeo,
  curvedPalmFrondGeo,
  displacedRockGeo,
  roundedBoxGeo,
  shipHullGeo,
} from "./arenaGeom";
import type { ArenaTextures } from "./arenaTextures";
import type { MapDef } from "./shared";

export interface AnimatedEnvItem {
  kind: "spinZ" | "spinY" | "bob" | "wave" | "pulse" | "steam" | "scrollMagma" | "scrollOcean";
  obj: THREE.Object3D;
  speed: number;
  phase: number;
  baseY: number;
  tex?: THREE.Texture;
}

export interface BuiltEnvironment {
  animated: AnimatedEnvItem[];
  disposables: { mats: Set<THREE.Material>; geos: Set<THREE.BufferGeometry>; textures: Set<THREE.Texture> };
}

export function buildDistinctMapEnvironment(
  map: MapDef,
  mapGroup: THREE.Group,
  textures: ArenaTextures,
): BuiltEnvironment {
  const animated: AnimatedEnvItem[] = [];
  const mats = new Set<THREE.Material>();
  const geos = new Set<THREE.BufferGeometry>();
  const texs = new Set<THREE.Texture>();
  const G = <T extends THREE.BufferGeometry>(g: T): T => { geos.add(g); return g; };
  const M = <T extends THREE.Material>(m: T): T => { mats.add(m); return m; };
  const std = (color: number, opts?: THREE.MeshStandardMaterialParameters) =>
    M(new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.04, ...opts }));
  const basic = (color: number, opts?: THREE.MeshBasicMaterialParameters) =>
    M(new THREE.MeshBasicMaterial({ color, ...opts }));
  const addM = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = mapGroup, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const dressCorners = (fn: (sx: number, sz: number, idx: number) => void) => {
    let idx = 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) fn(sx, sz, idx++);
  };

  const H = map.half;

  if (map.id === "standard") {
    // ── 1. RACING CIRCUIT PARK (glossy red barrel rows, pill orange bumpers, beveled pink barriers, bleachers, checkered truss) ──
    const redBarrel = std(0xef233c, { roughness: 0.34, metalness: 0.06 });
    const orangeBumper = std(0xff7d1a, { roughness: 0.38 });
    const whiteMat = std(0xffffff, { roughness: 0.4 });
    const blueMat = std(0x2563eb, { roughness: 0.38 });
    const darkMat = std(0x1e293b, { roughness: 0.55 });
    const purpleMat = std(0xa855f7, { roughness: 0.65 });
    const magentaMat = std(0xd946ef, { roughness: 0.55 });
    const pinkBarrier = std(0xffffff, { map: textures.pinkStripe, roughness: 0.4 });
    const trunkMat = std(0x7c3aed, { roughness: 0.85 });
    const hillMatA = std(0x52df24, { map: textures.grass, roughness: 0.85 });
    const checkerMat = std(0xffffff, { map: textures.checker, roughness: 0.4 });

    // Continuous hugging rows of glossy rounded red barrels + alternating white stripe!
    const barrelGeo = G(new THREE.CylinderGeometry(0.76, 0.8, 1.85, 14));
    const barrelCapGeo = G(new THREE.TorusGeometry(0.72, 0.14, 7, 14).rotateX(Math.PI / 2));
    for (const s of [-1, 1]) {
      for (let i = -14; i <= 14; i++) {
        if (Math.abs(i) < 3) continue; // open view of grand checkered arch
        const p = i * 1.68;
        const m1 = addM(barrelGeo, i % 5 === 0 ? whiteMat : redBarrel, p, 0.92, s * (H + 0.08));
        addM(barrelCapGeo, orangeBumper, p, 1.84, s * (H + 0.08), mapGroup, false);
        const m2 = addM(barrelGeo, i % 5 === 0 ? whiteMat : redBarrel, s * (H + 0.08), 0.92, p);
        addM(barrelCapGeo, orangeBumper, s * (H + 0.08), 1.84, p, mapGroup, false);
        void m1; void m2;
      }
    }
    // Rounded pill-shaped orange bumpers hugging corners (Ref 3!)
    const pillGeo = G(roundedBoxGeo(5.6, 1.9, 1.45, 0.65, 0.22, 6));
    dressCorners((sx, sz) => {
      addM(pillGeo, orangeBumper, sx * (H - 3.6), 0, sz * (H - 0.55));
      const side = addM(pillGeo, orangeBumper, sx * (H - 0.55), 0, sz * (H - 3.6));
      side.rotation.y = Math.PI / 2;
    });

    // Beveled padded magenta race barriers over cover boxes
    for (const b of map.boxes) {
      const yMin = b.yMin ?? 0;
      addM(G(roundedBoxGeo(b.hw * 2 + 0.08, b.h + 0.08, b.hd * 2 + 0.08, 0.55, 0.16, 4)), pinkBarrier, b.x, yMin, b.z);
      addM(G(roundedBoxGeo(b.hw * 2 + 0.18, 0.36, b.hd * 2 + 0.18, 0.52, 0.08, 4)), orangeBumper, b.x, yMin + 0.38, b.z, mapGroup, false);
    }

    // Curved orange terracotta race archways along East & West perimeter (clear of driving line!)
    for (const sx of [-1, 1]) {
      const oArch = addM(G(archSpanGeo(7.5, 1.15, 1.55)), orangeBumper, sx * (H + 0.85), 0, 0);
      oArch.rotation.y = Math.PI / 2;
    }

    // Checkered Start/Finish Gantry Truss with glowing start lights
    for (const z of [-H - 0.9, H + 0.9]) {
      const g = new THREE.Group();
      for (const sx of [-11.5, 11.5]) {
        addM(G(roundedBoxGeo(1.6, 9.2, 1.6, 0.3, 0.12, 3)), blueMat, sx, 0, 0, g);
        addM(G(roundedBoxGeo(2.2, 0.8, 2.2, 0.3, 0.12, 3)), whiteMat, sx, 9.1, 0, g);
      }
      addM(G(roundedBoxGeo(24.6, 2.1, 1.3, 0.25, 0.1, 3)), checkerMat, 0, 7.6, 0, g);
      addM(G(roundedBoxGeo(25.2, 0.55, 1.5, 0.2, 0.08, 3)), orangeBumper, 0, 9.6, 0, g);
      // Race start signal lights
      for (let li = -2; li <= 2; li++) {
        addM(G(new THREE.SphereGeometry(0.32, 10, 8)), basic(li === 0 ? 0x22c55e : 0xef4444), li * 1.4, 7.15, z > 0 ? -0.75 : 0.75, g, false);
      }
      g.position.set(0, 0, z);
      mapGroup.add(g);
    }

    // Terraced spectator grandstands flanking East & West
    for (const sx of [-1, 1]) {
      const stand = new THREE.Group();
      for (let tier = 0; tier < 3; tier++) {
        addM(G(roundedBoxGeo(2.5, 1.3 + tier * 1.15, 20, 0.25, 0.08, 3)), tier === 1 ? whiteMat : blueMat, tier * 2.2, 0, 0, stand);
      }
      const roof = addM(G(roundedBoxGeo(8.8, 0.65, 21.5, 0.3, 0.12, 3)), magentaMat, 2.4, 6.2, 0, stand);
      roof.rotation.z = sx * -0.14;
      for (const pz of [-9, 0, 9]) addM(G(new THREE.CylinderGeometry(0.22, 0.26, 6.2, 8)), darkMat, -0.4, 3.1, pz, stand);
      stand.position.set(sx * (H + 6.4), 0, 0);
      if (sx < 0) stand.rotation.y = Math.PI;
      mapGroup.add(stand);
    }

    // Multi-puff purple trees + rolling lush hills
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.18;
      const r = (H + 14.5 + (i % 2) * 5) / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const tg = new THREE.Group();
      addM(G(new THREE.CylinderGeometry(0.45, 0.85, 3.8, 9)), trunkMat, 0, 1.9, 0, tg);
      addM(G(new THREE.SphereGeometry(2.7, 12, 10)), i % 2 === 0 ? magentaMat : purpleMat, 0, 4.8, 0, tg);
      addM(G(new THREE.SphereGeometry(2.0, 10, 8)), purpleMat, 1.6, 4.1, 0.9, tg);
      addM(G(new THREE.SphereGeometry(1.8, 10, 8)), magentaMat, -1.5, 4.2, -0.6, tg);
      tg.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      mapGroup.add(tg);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const hill = addM(G(new THREE.SphereGeometry(15 + (i % 3) * 4, 16, 10)), hillMatA, Math.cos(a) * (H + 34), -1.8, Math.sin(a) * (H + 34), mapGroup, false);
      hill.scale.set(1.35, 0.45, 1.35);
    }
  } else if (map.id === "desert") {
    // ── 2. PIRATE COVE ISLAND (Ref 2!! Sparkling turquoise ocean, rounded sand beach, green oasis center,
    //       sculpted wooden pirate shipwreck w/ billowing sails & curved drooping palms!) ──
    const oceanMat = std(0xffffff, { map: textures.ocean, roughness: 0.22, metalness: 0.12 });
    const foamMat = basic(0xeefcff, { transparent: true, opacity: 0.85 });
    const sandMat = std(0xf2cb77, { map: textures.sandstone, roughness: 0.88 });
    const oasisGrass = std(0xffffff, { map: textures.grass, roughness: 0.82 });
    const woodMat = std(0xffffff, { map: textures.woodPlank, roughness: 0.78 });
    const darkWoodMat = std(0xffffff, { map: textures.darkWood, roughness: 0.82 });
    const sailMat = std(0xfef3c7, { roughness: 0.75, side: THREE.DoubleSide });
    const rockMat = std(0xffffff, { map: textures.sandstone, roughness: 0.85 });
    const palmLeaf = std(0x30c928, { roughness: 0.62, side: THREE.DoubleSide });
    const cactMat = std(0x16803d, { roughness: 0.7 });
    const lanternMat = basic(0xfde047);

    // Sparkling turquoise ocean surrounding the entire island!
    const ocean = addM(G(new THREE.PlaneGeometry(280, 280).rotateX(-Math.PI / 2)), oceanMat, 0, -1.65, 0, mapGroup, false);
    animated.push({ kind: "scrollOcean", obj: ocean, speed: 0.04, phase: 0, baseY: -1.65, tex: textures.ocean });

    // Rounded sandy beach island apron + layered shoreline foam ring (flush BELOW floor y=0!)
    const apron = addM(G(roundedBoxGeo(H * 2 + 18, 1.85, H * 2 + 22, 18, 0.8, 10)), sandMat, 0, -1.96, -4, mapGroup, false);
    void apron;
    const foam = addM(G(new THREE.RingGeometry(H + 10.5, H + 14.2, 40).rotateX(-Math.PI / 2)), foamMat, 0, -1.52, -3, mapGroup, false);
    animated.push({ kind: "pulse", obj: foam, speed: 1.6, phase: 0, baseY: -1.52 });

    // Lush green curved center island patch (matching Ref 2!)
    addM(G(new THREE.CircleGeometry(14.5, 32).rotateX(-Math.PI / 2)), oasisGrass, 0, 0.04, 0, mapGroup, false);
    addM(G(new THREE.RingGeometry(13.6, 14.9, 32).rotateX(-Math.PI / 2)), sandMat, 0, 0.05, 0, mapGroup, false);

    // Sculpted sandstone canyon pillars + beveled natural arches
    for (const b of map.boxes) {
      const yMin = b.yMin ?? 0;
      addM(G(roundedBoxGeo(b.hw * 2 + 0.06, b.h + 0.04, b.hd * 2 + 0.06, 0.45, 0.16, 4)), rockMat, b.x, yMin, b.z);
    }

    // ── HERO SCULPTED WOODEN PIRATE SHIPWRECK (Ref 2!) ──
    const shipZone = new THREE.Group();
    const lagoon = addM(G(new THREE.CircleGeometry(16, 36).rotateX(-Math.PI / 2)), oceanMat, 0, 0.08, 0, shipZone, false);
    addM(G(new THREE.RingGeometry(15.0, 16.6, 36).rotateX(-Math.PI / 2)), foamMat, 0, 0.1, 0, shipZone, false);
    void lagoon;

    const ship = new THREE.Group();
    addM(G(shipHullGeo()), woodMat, 0, 0, 0, ship);
    // Wooden deck railings & portholes
    for (const sz of [-2.45, 2.45]) {
      addM(G(roundedBoxGeo(11.5, 0.45, 0.3, 0.08, 0.04, 2)), darkWoodMat, -0.5, 3.8, sz, ship);
      for (const px of [-2, 0.5, 3]) {
        addM(G(new THREE.CircleGeometry(0.46, 12)), basic(0x161210), px, 2.5, sz + (sz > 0 ? 0.55 : -0.55), ship, false).rotation.y = sz > 0 ? 0 : Math.PI;
      }
    }
    // Stern lantern glowing warm gold!
    addM(G(new THREE.SphereGeometry(0.55, 10, 8)), lanternMat, -7.2, 6.2, 0, ship, false);
    // Sweeping bowsprit & dual masts with billowing curved sails
    const bowsprit = addM(G(new THREE.CylinderGeometry(0.18, 0.38, 8.2, 8).rotateZ(Math.PI / 2)), darkWoodMat, 10.6, 5.8, 0, ship);
    bowsprit.rotation.z = 0.38;
    const mastMain = addM(G(new THREE.CylinderGeometry(0.28, 0.46, 15.5, 10)), darkWoodMat, 0.6, 9.8, 0, ship);
    const mastFore = addM(G(new THREE.CylinderGeometry(0.2, 0.34, 10.5, 8)), darkWoodMat, 4.8, 7.6, 0, ship);
    void mastMain; void mastFore;
    // Crow's nest
    addM(G(new THREE.CylinderGeometry(1.15, 0.85, 1.0, 10)), darkWoodMat, 0.6, 13.8, 0, ship);
    // Curved billowing cream sails!
    const sailCurve = G(new THREE.CylinderGeometry(4.5, 4.5, 5.6, 12, 1, true, -0.65, 1.3));
    const s1 = addM(sailCurve, sailMat, -1.6, 10.6, 0, ship); s1.rotation.y = Math.PI / 2;
    const s2 = addM(sailCurve, sailMat, 2.8, 8.6, 0, ship); s2.rotation.y = Math.PI / 2; s2.scale.setScalar(0.68);
    // Flapping red pirate flag
    const flag = addM(G(new THREE.PlaneGeometry(3.8, 2.1)), basic(0xef233c, { side: THREE.DoubleSide }), -1.3, 16.5, 0, ship, false);
    ship.rotation.set(0.06, 0.18, -0.14);
    ship.scale.setScalar(1.32);
    ship.position.set(0, -1.2, 0);
    shipZone.add(ship);
    shipZone.position.set(0, 0, -(H + 17.5));
    mapGroup.add(shipZone);
    animated.push({ kind: "wave", obj: flag, speed: 4.5, phase: 0, baseY: 16.5 });

    // Curved leaning PALM TREES with arched drooping ribbon fronds (Ref 2!)
    const frondGeo = G(curvedPalmFrondGeo(4.8, 1.35));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.35;
      const cx = Math.cos(a), cz = Math.sin(a);
      if (cz < -0.78 && Math.abs(cx) < 0.48) continue; // wide clear pirate ship view!
      const r = (H + 8.5 + (i % 2) * 3.5) / Math.max(Math.abs(cx), Math.abs(cz));
      const palm = new THREE.Group();
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.9 * (i % 2 ? 1 : -1), 3.4, 0.3),
        new THREE.Vector3(1.6 * (i % 2 ? 1 : -1), 7.2, 0.5),
      ]);
      addM(G(new THREE.TubeGeometry(curve, 10, 0.42, 8, false)), woodMat, 0, 0, 0, palm);
      const top = new THREE.Group();
      top.position.set(1.6 * (i % 2 ? 1 : -1), 7.2, 0.5);
      for (let f = 0; f < 6; f++) {
        const fp = new THREE.Group();
        fp.rotation.y = (f / 6) * Math.PI * 2;
        addM(frondGeo, palmLeaf, 0, 0, 0, fp);
        top.add(fp);
      }
      palm.add(top);
      palm.position.set(cx * r, -0.2, cz * r);
      mapGroup.add(palm);
      animated.push({ kind: "wave", obj: top, speed: 1.6, phase: i, baseY: 7.2 });
    }

    // Displaced terracotta rock mesas + cacti
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.45;
      if (Math.sin(a) < -0.55) continue;
      addM(G(displacedRockGeo(9.5, 13 + (i % 2) * 4, i * 3 + 1, 9, 4)), rockMat, Math.cos(a) * (H + 22), -0.5, Math.sin(a) * (H + 22));
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.25;
      const cx = Math.cos(a), cz = Math.sin(a);
      if (cz < -0.7 && Math.abs(cx) < 0.4) continue;
      const r = (H + 5.8) / Math.max(Math.abs(cx), Math.abs(cz));
      const cg = new THREE.Group();
      addM(G(new THREE.CylinderGeometry(0.42, 0.52, 3.8, 8)), cactMat, 0, 1.9, 0, cg);
      const arm = addM(G(new THREE.CylinderGeometry(0.28, 0.3, 1.7, 7)), cactMat, 0.72, 2.3, 0, cg);
      arm.rotation.z = Math.PI / 2.6;
      cg.position.set(cx * r, 0, cz * r);
      mapGroup.add(cg);
    }
  } else if (map.id === "graveyard") {
    // ── 3. HAUNTED CRYPTS (mossy stone mausoleums, glowing windows, carved pumpkins, wrought-iron fence, fog mist) ──
    const stoneMat = std(0xffffff, { map: textures.mossyStone, roughness: 0.85 });
    const slateMat = std(0x232938, { roughness: 0.72 });
    const ironMat = std(0x161922, { roughness: 0.42, metalness: 0.65 });
    const glowGreen = basic(0x4ade80);
    const pumpkinMat = std(0xff7812, { roughness: 0.55 });
    const mistMat = basic(0x5eead4, { transparent: true, opacity: 0.22, depthWrite: false });
    const barkMat = std(0x3a2c40, { roughness: 0.9 });

    for (const b of map.boxes) {
      const yMin = b.yMin ?? 0;
      addM(G(roundedBoxGeo(b.hw * 2 + 0.08, b.h + 0.05, b.hd * 2 + 0.08, 0.35, 0.14, 3)), stoneMat, b.x, yMin, b.z);
      const roof = addM(G(curvedPagodaRoofGeo(Math.max(b.hw, b.hd) * 2.25, 1.55, 0.4)), slateMat, b.x, yMin + b.h + 0.78, b.z);
      roof.scale.set(b.hw / Math.max(b.hw, b.hd), 1, b.hd / Math.max(b.hw, b.hd));
      const win = addM(G(new THREE.BoxGeometry(0.6, 1.05, b.hd * 2 + 0.16)), glowGreen, b.x, yMin + b.h * 0.48, b.z, mapGroup, false);
      animated.push({ kind: "pulse", obj: win, speed: 2.2, phase: b.x * 0.3, baseY: win.position.y });
    }

    const spikeGeo = G(new THREE.ConeGeometry(0.18, 1.65, 6));
    for (const s of [-1, 1]) {
      for (let i = -8; i <= 8; i++) {
        const p = i * 3.4;
        addM(spikeGeo, ironMat, p, 3.1, s * (H + 0.85));
        addM(spikeGeo, ironMat, s * (H + 0.85), 3.1, p);
      }
    }
    dressCorners((sx, sz) => {
      addM(G(roundedBoxGeo(2.6, 5.2, 2.6, 0.3, 0.14, 3)), stoneMat, sx * (H + 1), 0, sz * (H + 1));
      addM(G(new THREE.SphereGeometry(0.7, 10, 8)), glowGreen, sx * (H + 1), 6.1, sz * (H + 1), mapGroup, false);
      // Glowing jack-o'-lantern pumpkins at corners
      addM(G(new THREE.SphereGeometry(0.85, 12, 8)), pumpkinMat, sx * (H - 1.5), 0.7, sz * (H - 1.5)).scale.set(1.15, 0.85, 1.15);
    });

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2;
      const r = (H + 7.5 + (i % 2) * 3) / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      if (i % 3 === 0) {
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.6, 2.8, 0.2), new THREE.Vector3(-0.5, 6.2, -0.2)]);
        addM(G(new THREE.TubeGeometry(curve, 8, 0.45, 7, false)), barkMat, Math.cos(a) * r, 0, Math.sin(a) * r);
      } else {
        const slab = addM(G(roundedBoxGeo(2.1, 3.8, 0.75, 0.35, 0.1, 3)), stoneMat, Math.cos(a) * r, 0, Math.sin(a) * r);
        slab.rotation.set(0.06, -a, 0.09 * (i % 2 ? 1 : -1));
      }
      // Drifting low green mist pools
      const mist = addM(G(new THREE.CircleGeometry(3.8, 16).rotateX(-Math.PI / 2)), mistMat, Math.cos(a) * (H + 4.5), 0.2, Math.sin(a) * (H + 4.5), mapGroup, false);
      animated.push({ kind: "bob", obj: mist, speed: 1.2, phase: i, baseY: 0.35 });
    }
  } else if (map.id === "sky") {
    // ── 4. CLOUDTOP SKY-KINGDOM (marble skybridges, gold balustrades, fluted temples, curved windmills, striped Lathe balloons!) ──
    const marbleMat = std(0xffffff, { map: textures.marble, roughness: 0.35 });
    const goldMat = std(0xfbbf24, { roughness: 0.28, metalness: 0.65 });
    const coralMat = std(0xff7a59, { roughness: 0.42 });
    const rockMat = std(0x94a3b8, { roughness: 0.85 });
    const cloudMat = std(0xffffff, { roughness: 0.92 });

    addM(G(displacedRockGeo(H * 1.15, 34, 9, 12, 5)).rotateX(Math.PI), rockMat, 0, -0.5, 0, mapGroup, false);

    // Golden circular "SKY ARENA" emblem decal painted on floor (Screenshot #8!)
    const emblemC = document.createElement("canvas");
    emblemC.width = 512; emblemC.height = 512;
    const eg = emblemC.getContext("2d")!;
    eg.strokeStyle = "rgba(255,220,65,0.85)";
    eg.lineWidth = 24;
    eg.beginPath(); eg.arc(256, 256, 224, 0, Math.PI * 2); eg.stroke();
    eg.setLineDash([28, 22]);
    eg.lineWidth = 14;
    eg.beginPath(); eg.arc(256, 256, 178, 0, Math.PI * 2); eg.stroke();
    eg.setLineDash([]);
    eg.fillStyle = "rgba(255,220,65,0.82)";
    eg.font = "900 58px system-ui, sans-serif";
    eg.textAlign = "center"; eg.textBaseline = "middle";
    eg.fillText("SKY ARENA", 256, 256);
    const embTex = new THREE.CanvasTexture(emblemC);
    embTex.colorSpace = THREE.SRGBColorSpace;
    texs.add(embTex);
    addM(
      G(new THREE.PlaneGeometry(18, 18).rotateX(-Math.PI / 2)),
      basic(0xffffff, { map: embTex, transparent: true, opacity: 0.72, depthWrite: false }),
      0, 0.045, 10, mapGroup, false,
    );

    for (const pl of map.platforms) {
      addM(G(roundedBoxGeo(pl.hw * 2, 0.55, pl.hd * 2, 0.4, 0.1, 3)), marbleMat, pl.x, pl.y - 0.55, pl.z);
      for (const sz of [-1, 1]) {
        addM(G(roundedBoxGeo(pl.hw * 2, 0.24, 0.24, 0.06, 0.04, 2)), goldMat, pl.x, pl.y + 0.66, pl.z + sz * (pl.hd - 0.12), mapGroup, false);
        const count = Math.max(2, Math.floor(pl.hw / 2.2));
        for (let i = -count; i <= count; i++) {
          addM(G(new THREE.CylinderGeometry(0.16, 0.2, 0.68, 8)), marbleMat, pl.x + (i / count) * (pl.hw - 0.5), pl.y + 0.34, pl.z + sz * (pl.hd - 0.12), mapGroup, false);
        }
      }
    }

    for (const z of [-H - 2.4, H + 2.4]) {
      const temple = new THREE.Group();
      for (const x of [-6.5, -3.2, 3.2, 6.5]) {
        addM(G(new THREE.CylinderGeometry(0.55, 0.68, 8.2, 12)), marbleMat, x, 4.1, 0, temple);
        addM(G(roundedBoxGeo(1.7, 0.7, 1.7, 0.15, 0.08, 3)), goldMat, x, 0, 0, temple);
      }
      addM(G(archSpanGeo(7.5, 1.2, 1.6)), marbleMat, 0, 8.0, 0, temple);
      addM(G(archSpanGeo(7.9, 0.45, 1.8)), coralMat, 0, 8.0, 0, temple);
      temple.position.set(0, 0, z);
      mapGroup.add(temple);
    }

    const balGeo = G(balloonGeo(3.2));
    const bCols = [0xf43f5e, 0xfbbf24, 0x38bdf8, 0xa855f7];
    dressCorners((sx, sz, idx) => {
      const isl = new THREE.Group();
      addM(G(displacedRockGeo(6.8, 12, idx + 4, 8, 4)).rotateX(Math.PI), rockMat, 0, 0, 0, isl, false);
      addM(G(new THREE.CylinderGeometry(7.0, 6.5, 1.4, 12)), marbleMat, 0, 0.7, 0, isl);
      if (idx % 2 === 0) {
        addM(G(new THREE.CylinderGeometry(1.1, 1.9, 9.5, 12)), marbleMat, 0, 6, 0, isl);
        addM(G(new THREE.ConeGeometry(1.8, 2.8, 12)), coralMat, 0, 11.8, 0, isl);
        const blades = new THREE.Group(); blades.position.set(0, 9.2, 1.4);
        for (let b = 0; b < 4; b++) {
          const pv = new THREE.Group(); pv.rotation.z = (b / 4) * Math.PI * 2;
          addM(G(roundedBoxGeo(0.95, 5.2, 0.16, 0.25, 0.04, 3)), goldMat, 0, 0.2, 0, pv);
          blades.add(pv);
        }
        isl.add(blades);
        animated.push({ kind: "spinZ", obj: blades, speed: 1.4, phase: idx, baseY: 0 });
      }
      isl.position.set(sx * (H + 14.5), 2.5 + idx * 1.1, sz * (H + 14.5));
      mapGroup.add(isl);

      // Teardrop hot-air balloon drifting beside island
      const bal = new THREE.Group();
      addM(balGeo, std(bCols[idx], { roughness: 0.48 }), 0, 0, 0, bal, false);
      addM(G(roundedBoxGeo(1.2, 0.9, 1.2, 0.18, 0.06, 3)), std(0x92400e), 0, -4.5, 0, bal, false);
      bal.position.set(sx * (H + 25), 14 + idx * 2.2, sz * (H + 18));
      mapGroup.add(bal);
      animated.push({ kind: "bob", obj: bal, speed: 0.9, phase: idx * 1.7, baseY: bal.position.y });
    });

    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = H + 22 + (i % 3) * 12;
      const cg = new THREE.Group();
      addM(G(new THREE.SphereGeometry(6.8, 12, 10)), cloudMat, 0, 0, 0, cg, false);
      addM(G(new THREE.SphereGeometry(5.0, 10, 8)), cloudMat, 4.8, -1, 0, cg, false);
      cg.position.set(Math.cos(a) * r, -6 + (i % 2) * 3, Math.sin(a) * r);
      mapGroup.add(cg);
    }
  } else if (map.id === "snow") {
    // ── 5. FROST PAGODA SHRINE (curved upturned eaves, cracked ice gloss, snow drifts, torii gates, pines) ──
    const redMat = std(0xdc2626, { roughness: 0.36 });
    const slateMat = std(0x1e293b, { roughness: 0.55 });
    const snowMat = std(0xffffff, { map: textures.snowDrift, roughness: 0.85 });
    const pineMat = std(0x0f766e, { roughness: 0.72 });
    const trunkMat = std(0x78350f, { roughness: 0.88 });
    const crystalMat = std(0x7dd3fc, { map: textures.crackedIce, roughness: 0.14, metalness: 0.15, transparent: true, opacity: 0.88 });
    const lanternGlow = basic(0xfde047);

    // Glistening cracked ice sheet over the frozen lake platform
    addM(G(new THREE.CircleGeometry(14.2, 32).rotateX(-Math.PI / 2)), std(0xffffff, { map: textures.crackedIce, roughness: 0.12, metalness: 0.15 }), 0, 0.06, 0, mapGroup, false);

    // Towering 3-tier Pagoda with CURVED upturned Japanese eaves!
    const pagoda = new THREE.Group();
    for (let t = 0; t < 3; t++) {
      const sc = 1 - t * 0.22;
      addM(G(roundedBoxGeo(8.2 * sc, 4.1, 8.2 * sc, 0.25, 0.1, 3)), redMat, 0, t * 5.2, 0, pagoda);
      addM(G(curvedPagodaRoofGeo(10.8 * sc, 2.35, 3.6 * sc)), slateMat, 0, 4.45 + t * 5.2, 0, pagoda);
      addM(G(curvedPagodaRoofGeo(10.1 * sc, 0.9, 3.8 * sc)), snowMat, 0, 5.25 + t * 5.2, 0, pagoda, false);
    }
    addM(G(new THREE.CylinderGeometry(0.18, 0.35, 5.2, 10)), lanternGlow, 0, 18.8, 0, pagoda, false);
    pagoda.position.set(0, 0, -(H + 12.5));
    mapGroup.add(pagoda);

    for (const [x, z, ry] of [[0, H + 2.2, 0], [-(H + 2.2), 0, Math.PI / 2], [H + 2.2, 0, Math.PI / 2]] as [number, number, number][]) {
      const gate = new THREE.Group();
      for (const px of [-4.5, 4.5]) addM(G(new THREE.CylinderGeometry(0.55, 0.65, 6.8, 12)), redMat, px, 3.4, 0, gate);
      addM(G(roundedBoxGeo(12.2, 0.85, 1.1, 0.2, 0.08, 3)), redMat, 0, 5.0, 0, gate);
      addM(G(roundedBoxGeo(14.4, 0.92, 1.4, 0.25, 0.1, 3)), redMat, 0, 6.4, 0, gate);
      addM(G(roundedBoxGeo(15.2, 0.5, 1.8, 0.25, 0.1, 3)), slateMat, 0, 7.25, 0, gate);
      gate.position.set(x, 0, z); gate.rotation.y = ry;
      mapGroup.add(gate);
    }

    dressCorners((sx, sz) => {
      const cluster = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const cr = addM(G(displacedRockGeo(1.3, 4.6 + k * 1.5, k + 2, 6, 3)), crystalMat, (k - 1) * 1.1, 0, (k % 2) * 0.8, cluster, false);
        cr.rotation.set(0.18 * (k - 1), k, 0.22 * (k - 1));
      }
      cluster.position.set(sx * (H - 0.3), 0, sz * (H - 0.3));
      mapGroup.add(cluster);
    });

    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.16;
      const cx = Math.cos(a), cz = Math.sin(a);
      if (cz < -0.82 && Math.abs(cx) < 0.45) continue;
      const r = (H + 9.5 + (i % 2) * 4.5) / Math.max(Math.abs(cx), Math.abs(cz));
      const pine = new THREE.Group();
      addM(G(new THREE.CylinderGeometry(0.42, 0.65, 2.4, 8)), trunkMat, 0, 1.2, 0, pine);
      for (let t = 0; t < 3; t++) {
        addM(G(new THREE.ConeGeometry(2.8 - t * 0.65, 3.0, 9)), pineMat, 0, 3.2 + t * 2.0, 0, pine);
        addM(G(new THREE.ConeGeometry(2.55 - t * 0.65, 1.0, 9)), snowMat, 0, 4.3 + t * 2.0, 0, pine, false);
      }
      pine.position.set(cx * r, 0, cz * r);
      mapGroup.add(pine);
    }
    for (const b of map.boxes) {
      addM(G(roundedBoxGeo(b.hw * 2 + 0.06, b.h, b.hd * 2 + 0.06, 0.3, 0.1, 3)), redMat, b.x, b.yMin ?? 0, b.z);
      if (b.hw < 1.5 && b.hd < 1.5) {
        addM(G(new THREE.BoxGeometry(0.85, 0.55, 0.85)), lanternGlow, b.x, (b.yMin ?? 0) + b.h + 0.28, b.z, mapGroup, false);
        addM(G(curvedPagodaRoofGeo(2.3, 0.9, 0.4)), slateMat, b.x, (b.yMin ?? 0) + b.h + 0.72, b.z);
      }
    }
  } else if (map.id === "lava") {
    // ── 6. VOLCANIC CALDERA (scrolling molten magma cracks, displaced obsidian cliffs, riveted steel bridge & waterfalls!) ──
    const obsidianMat = std(0x231d29, { roughness: 0.82 });
    const steelMat = std(0xffffff, { map: textures.steelPlate, roughness: 0.42, metalness: 0.55 });
    const hazardMat = std(0xffffff, { map: textures.hazardStripe, roughness: 0.42 });
    const magmaMat = basic(0xffffff, { map: textures.magma });
    const lavaCore = basic(0xffb703);

    // Scrolling molten magma sea beneath arena!
    const magmaSea = addM(G(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2)), magmaMat, 0, -1.35, 0, mapGroup, false);
    animated.push({ kind: "scrollMagma", obj: magmaSea, speed: 0.055, phase: 0, baseY: -1.35, tex: textures.magma });

    // Jagged displaced volcanic basalt cliff crags (no smooth plastic cones!)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.1;
      const r = (H + 9.5 + (i % 3) * 5.0) / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const spireH = 11 + (i % 4) * 5.5;
      addM(G(displacedRockGeo(4.8 + (i % 2) * 1.6, spireH, i * 2 + 5, 9, 5)), obsidianMat, Math.cos(a) * r, -1.8, Math.sin(a) * r);
    }

    // Animated cascading lava waterfalls flanked by basalt cliffs
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const fall = new THREE.Group();
      addM(G(new THREE.BoxGeometry(5.6, 16, 0.9)), magmaMat, 0, 6.5, 0, fall, false);
      const streak = addM(G(new THREE.BoxGeometry(2.1, 16.2, 1.05)), lavaCore, 0, 6.5, 0, fall, false);
      addM(G(displacedRockGeo(3.6, 18, i + 12, 8, 4)), obsidianMat, -4.4, -1, 0, fall, false);
      addM(G(displacedRockGeo(3.6, 18, i + 22, 8, 4)), obsidianMat, 4.4, -1, 0, fall, false);
      fall.position.set(Math.cos(a) * (H + 14), 0, Math.sin(a) * (H + 14));
      fall.lookAt(0, 0, 0);
      mapGroup.add(fall);
      animated.push({ kind: "pulse", obj: streak, speed: 4.5, phase: i, baseY: 6.5 });
    }

    // Riveted steel bridge arches with hazard stripe beams!
    for (const px of [-9.5, 0, 9.5]) {
      const arch = new THREE.Group();
      for (const sz of [-3.35, 3.35]) addM(G(roundedBoxGeo(0.7, 5.2, 0.7, 0.12, 0.05, 2)), steelMat, 0, 0, sz, arch);
      addM(G(roundedBoxGeo(0.85, 0.85, 7.6, 0.12, 0.06, 2)), px === 0 ? hazardMat : steelMat, 0, 5.0, 0, arch);
      arch.position.set(px, 2.6, 0);
      mapGroup.add(arch);
    }
    for (const b of map.boxes) {
      addM(G(roundedBoxGeo(b.hw * 2 + 0.08, b.h, b.hd * 2 + 0.08, 0.25, 0.1, 3)), steelMat, b.x, b.yMin ?? 0, b.z);
    }
    for (const hz of map.hazards) {
      if (hz.kind !== "lava") continue;
      addM(G(new THREE.CircleGeometry(hz.r, 24).rotateX(-Math.PI / 2)), magmaMat, hz.x, 0.055, hz.z, mapGroup, false);
      const bbl = addM(G(new THREE.SphereGeometry(hz.r * 0.24, 12, 8)), lavaCore, hz.x, 0.1, hz.z, mapGroup, false);
      bbl.scale.set(1, 0.5, 1);
      animated.push({ kind: "bob", obj: bbl, speed: 3.4, phase: hz.x * 0.5, baseY: 0.14 });
    }
  } else if (map.id === "gears") {
    // ── 7. CLOCKWORK FOUNDRY (riveted steel, hazard stripes, beveled brass wall cogs, yellow gantry crane, smokestacks!) ──
    const steelMat = std(0xffffff, { map: textures.steelPlate, roughness: 0.44, metalness: 0.55 });
    const steelDark = std(0x1e293b, { roughness: 0.5, metalness: 0.65 });
    const brassMat = std(0xd97706, { roughness: 0.3, metalness: 0.7 });
    const goldMat = std(0xfbbf24, { roughness: 0.28, metalness: 0.68 });
    const hazardMat = std(0xffffff, { map: textures.hazardStripe, roughness: 0.45 });
    const furnaceGlow = basic(0xff7812);
    const steamMat = basic(0xe2e8f0, { transparent: true, opacity: 0.55 });

    for (const b of map.boxes) {
      addM(G(roundedBoxGeo(b.hw * 2 + 0.08, b.h, b.hd * 2 + 0.08, 0.25, 0.1, 3)), steelMat, b.x, b.yMin ?? 0, b.z);
      addM(G(roundedBoxGeo(b.hw * 2 + 0.16, 0.35, b.hd * 2 + 0.16, 0.22, 0.05, 3)), hazardMat, b.x, (b.yMin ?? 0) + 0.22, b.z, mapGroup, false);
    }

    const gantry = new THREE.Group();
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) addM(G(roundedBoxGeo(1.5, 15.5, 1.5, 0.18, 0.08, 2)), steelDark, sx * (H + 1.2), 0, sz * 12, gantry);
      addM(G(roundedBoxGeo(1.3, 1.3, 28, 0.15, 0.08, 2)), goldMat, sx * (H + 1.2), 15.2, 0, gantry);
    }
    addM(G(roundedBoxGeo(H * 2 + 4, 1.5, 1.5, 0.18, 0.08, 2)), hazardMat, 0, 16.0, -4, gantry);
    addM(G(roundedBoxGeo(3.2, 1.8, 2.8, 0.25, 0.1, 3)), brassMat, 4, 14.3, -4, gantry);
    mapGroup.add(gantry);

    dressCorners((sx, sz, idx) => {
      const stack = new THREE.Group();
      addM(G(new THREE.CylinderGeometry(1.85, 2.9, 17, 14)), steelMat, 0, 8.5, 0, stack);
      addM(G(new THREE.CylinderGeometry(2.2, 2.3, 1.2, 14)), hazardMat, 0, 14.5, 0, stack);
      addM(G(new THREE.CylinderGeometry(2.0, 2.05, 0.9, 14)), steelDark, 0, 17.0, 0, stack);
      const puff = addM(G(new THREE.SphereGeometry(2.3, 12, 10)), steamMat, 0, 19.5, 0, stack, false);
      stack.position.set(sx * (H + 6.5), 0, sz * (H + 6.5));
      mapGroup.add(stack);
      animated.push({ kind: "steam", obj: puff, speed: 1.0, phase: idx * 1.5, baseY: 18.8 });
    });

    for (const [x, z, ry, dir] of [[0, -H - 2.6, 0, 1], [0, H + 2.6, 0, -1], [-H - 2.6, 0, Math.PI / 2, 1], [H + 2.6, 0, Math.PI / 2, -1]] as [number, number, number, number][]) {
      const cog = new THREE.Group();
      addM(G(new THREE.TorusGeometry(6.8, 1.1, 10, 20)), brassMat, 0, 0, 0, cog);
      addM(G(new THREE.CylinderGeometry(2.1, 2.1, 1.4, 14).rotateX(Math.PI / 2)), steelDark, 0, 0, 0, cog);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const tooth = addM(G(roundedBoxGeo(1.4, 1.8, 1.2, 0.15, 0.06, 2)), goldMat, Math.cos(a) * 8.1, Math.sin(a) * 8.1 - 0.9, 0, cog);
        tooth.rotation.z = a;
      }
      cog.position.set(x, 6.2, z); cog.rotation.y = ry;
      mapGroup.add(cog);
      animated.push({ kind: "spinZ", obj: cog, speed: 0.65 * dir, phase: 0, baseY: 6.2 });
    }
    for (const sx of [-1, 1]) for (const offset of [-16, 16]) {
      addM(G(roundedBoxGeo(4.2, 1.8, 0.4, 0.3, 0.06, 3)), furnaceGlow, offset, 0.5, sx * (H + 0.02), mapGroup, false);
    }
  } else {
    // ── 8. MEDIEVAL CASTLE FORTRESS (textured stone brick masonry, crenellations, conical bastions, waving banners, wood drawbridge!) ──
    const stoneMat = std(0xffffff, { map: textures.stoneBrick, roughness: 0.85 });
    const stoneLight = std(0xd6d3d1, { map: textures.stoneBrick, roughness: 0.8 });
    const roofRed = std(0xb91c1c, { roughness: 0.5 });
    const roofBlue = std(0x1d4ed8, { roughness: 0.5 });
    const woodMat = std(0xffffff, { map: textures.woodPlank, roughness: 0.78 });
    const goldMat = std(0xfbbf24, { roughness: 0.28, metalness: 0.65 });
    const hillMat = std(0xffffff, { map: textures.grass, roughness: 0.88 });

    const merlonGeo = G(roundedBoxGeo(2.3, 1.5, 1.8, 0.15, 0.08, 2));
    for (const s of [-1, 1]) {
      for (let i = -8; i <= 8; i++) {
        const p = i * 4.2;
        addM(merlonGeo, i % 2 === 0 ? stoneLight : stoneMat, p, 3.2, s * (H + 0.85));
        const m2 = addM(merlonGeo, i % 2 === 0 ? stoneMat : stoneLight, s * (H + 0.85), 3.2, p);
        m2.rotation.y = Math.PI / 2;
      }
    }

    const bannerColors = [0xef233c, 0x2563eb, 0xef233c, 0x2563eb];
    dressCorners((sx, sz, idx) => {
      const tower = new THREE.Group();
      addM(G(new THREE.CylinderGeometry(3.2, 3.7, 12.5, 14)), stoneMat, 0, 6.25, 0, tower);
      addM(G(new THREE.CylinderGeometry(3.75, 3.45, 1.2, 14)), stoneLight, 0, 12.4, 0, tower);
      addM(G(new THREE.ConeGeometry(4.2, 5.4, 14)), idx % 2 === 0 ? roofRed : roofBlue, 0, 15.6, 0, tower);
      addM(G(new THREE.CylinderGeometry(0.14, 0.14, 4.2, 8)), goldMat, 0, 19.2, 0, tower);
      const flag = addM(G(new THREE.PlaneGeometry(3.8, 2.0)), basic(bannerColors[idx], { side: THREE.DoubleSide }), 1.9, 20.1, 0, tower, false);
      tower.position.set(sx * (H + 2.2), 0, sz * (H + 2.2));
      mapGroup.add(tower);
      animated.push({ kind: "wave", obj: flag, speed: 3.8, phase: idx * 1.4, baseY: 20.1 });
    });

    for (const px of [-12, 12]) {
      const gate = new THREE.Group();
      for (const sz of [-3.6, 3.6]) addM(G(roundedBoxGeo(1.2, 6.2, 1.2, 0.15, 0.08, 2)), stoneLight, 0, 0, sz, gate);
      addM(G(roundedBoxGeo(1.3, 1.2, 8.6, 0.15, 0.08, 2)), woodMat, 0, 5.8, 0, gate);
      addM(G(new THREE.BoxGeometry(0.9, 1.5, 1.5)), goldMat, 0, 7.2, 0, gate).rotation.x = Math.PI / 4;
      gate.position.set(px, 2.8, 0);
      mapGroup.add(gate);
    }

    for (const pl of map.platforms) {
      if (pl.material === "wood") {
        addM(G(roundedBoxGeo(pl.hw * 2, 0.52, pl.hd * 2, 0.2, 0.06, 2)), woodMat, pl.x, pl.y - 0.52, pl.z);
      } else if (pl.material === "stone") {
        addM(G(roundedBoxGeo(pl.hw * 2, pl.thickness ?? 2.2, pl.hd * 2, 0.25, 0.08, 2)), stoneMat, pl.x, pl.y - (pl.thickness ?? 2.2), pl.z);
        for (let i = -3; i <= 3; i++) addM(G(roundedBoxGeo(1.1, 0.9, 1.6, 0.12, 0.06, 2)), stoneLight, pl.x + (pl.x < 0 ? -pl.hw : pl.hw), pl.y, pl.z + i * 2.8);
      }
    }
    for (const b of map.boxes) {
      addM(G(roundedBoxGeo(b.hw * 2 + 0.06, b.h, b.hd * 2 + 0.06, 0.25, 0.08, 2)), b.style === "wood" ? woodMat : stoneMat, b.x, b.yMin ?? 0, b.z);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.35;
      addM(G(new THREE.SphereGeometry(15 + (i % 2) * 5, 14, 10)), hillMat, Math.cos(a) * (H + 30), -1.8, Math.sin(a) * (H + 30), mapGroup, false).scale.set(1.2, 0.48, 1.2);
    }
  }

  return { animated, disposables: { mats, geos, textures: texs } };
}

export function updateEnvironmentAnimations(env: BuiltEnvironment | null, dt: number, time: number) {
  if (!env) return;
  for (const item of env.animated) {
    if (item.kind === "spinZ") item.obj.rotation.z += item.speed * dt;
    else if (item.kind === "spinY") item.obj.rotation.y += item.speed * dt;
    else if (item.kind === "bob") item.obj.position.y = item.baseY + Math.sin(time * item.speed + item.phase) * 0.45;
    else if (item.kind === "wave") item.obj.rotation.y = Math.sin(time * item.speed + item.phase) * 0.24;
    else if (item.kind === "pulse") { const s = 0.92 + Math.sin(time * item.speed + item.phase) * 0.08; item.obj.scale.set(s, s, 1); }
    else if (item.kind === "scrollMagma" && item.tex) { item.tex.offset.x += item.speed * dt; item.tex.offset.y += item.speed * 0.5 * dt; }
    else if (item.kind === "scrollOcean" && item.tex) { item.tex.offset.x += item.speed * dt; item.tex.offset.y += item.speed * 0.35 * dt; }
    else if (item.kind === "steam") {
      const t = (time * 0.45 + item.phase) % 1;
      item.obj.position.y = item.baseY + t * 9.5;
      item.obj.scale.setScalar(0.75 + t * 1.85);
      const m = (item.obj as THREE.Mesh).material as THREE.MeshBasicMaterial;
      if (m && "opacity" in m) m.opacity = (1 - t) * 0.55;
    }
  }
}
