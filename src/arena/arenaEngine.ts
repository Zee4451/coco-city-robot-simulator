import * as THREE from "three";
import { AudioSystem } from "../engine/audio";
import { Input } from "../engine/input";
import { authClient } from "../engine/leaderboard";
import { useUI } from "../engine/store";
import { createArenaTextures, type ArenaTextures } from "./arenaTextures";
import { BattleNet, type BattleNetStatus } from "./battleNet";
import { createKartRig, KART_VISUAL_SCALE, type KartRig } from "./kartVisuals";
import {
  buildDistinctMapEnvironment,
  updateEnvironmentAnimations,
  type BuiltEnvironment,
} from "./mapEnvironments";
import {
  ArenaSim,
  DEFAULT_ROOM_CONFIG,
  getMap,
  stepSingleKart,
  type BattleEvent,
  type BattleSnapshot,
  type ItemKind,
  type KartInput,
  type KartState,
  type MapDef,
  type MapId,
  type RoomConfig,
} from "./shared";
import {
  buildMineMesh,
  buildProjectileMesh,
  createWeaponAssets,
  createWeaponRig,
  type WeaponAssets,
  type WeaponRig,
} from "./weaponModels";

export interface KillFeedEntry {
  id: number;
  text: string;
  at: number;
}

export interface SmashedBanner {
  killer: string;
  weapon: string;
  until: number;
}

export interface BattleUIState {
  mode: "idle" | "offline" | "online";
  netStatus: BattleNetStatus;
  roomCode: string;
  myId: string;
  mapId: MapId;
  rttMs: number;
  predErrM: number;
  interpDelayMs: number;
  hudEmitHz: number;
  snapshot: BattleSnapshot | null;
  killFeed: KillFeedEntry[];
  smashedBanner: SmashedBanner | null;
  error: string;
  camMode: "chase" | "overhead";
  scoreboardOpen: boolean;
  padConnected: boolean;
  fps: number;
}

interface KartVisual {
  rig: KartRig;
  weapons: WeaponRig;
  root: THREE.Group;
  tiltGroup: THREE.Group;
  shieldGroup: THREE.Group;
  shieldDome: THREE.Mesh;
  iceCube: THREE.Mesh;
  invAura: THREE.Mesh;
  spikesGroup: THREE.Group;
  label: THREE.Sprite;
  labelTex: THREE.CanvasTexture;
  labelKey: string;
  shadow: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  yaw: number;
  livery: number;
  lastItem: ItemKind | null;
  wheelSpin: number;
  hitFlash: number;
  roll: number;
  squash: number;
  wasGrounded: boolean;
  wasAlive: boolean;
  tumbleT: number;
  tumbleVx: number;
  tumbleVy: number;
  tumbleVz: number;
  tumbleRx: number;
  tumbleRz: number;
  prevWheelLX: number | null;
  prevWheelLZ: number | null;
  prevWheelRX: number | null;
  prevWheelRZ: number | null;
}

interface SpeedStreak {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  angle: number;
  radius: number;
  z: number;
  speed: number;
  len: number;
}

interface FxRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  dur: number;
  maxScale: number;
}

interface PuffParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  dur: number;
  vx: number;
  vy: number;
  vz: number;
  s0: number;
  s1: number;
}

interface ConfettiParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  dur: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
}

interface AmbientParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
  baseY: number;
}

interface SnapSample {
  timeMs: number;
  snap: BattleSnapshot;
}

interface PendingInput {
  seq: number;
  dt: number;
  input: KartInput;
}

interface MapTheme {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  wallColor: number;
  stripA: number;
  stripB: number;
  boxColor: number;
  boxTrim: number;
  platColor: number;
  platTrim: number;
  hemiSky: number;
  hemiGround: number;
  sunColor: number;
  sunInt: number;
  fogNear: number;
  fogFar: number;
  clouds: boolean;
  balloons?: boolean;
  embers?: boolean;
  snow?: boolean;
}

const FIXED_DT = 1 / 60;
const INTERP_DELAY_MS = 100;
const MAX_SNAPSHOTS = 12;
const HUD_EMIT_MS = 100;
const MAX_EXTRAP_MS = 80;
const SKID_POOL = 140;
const PUFF_POOL = 90;
const CONFETTI_POOL = 48;

const MAP_THEMES: Record<MapId, MapTheme> = {
  standard: {
    skyTop: "#4DB8FF", skyMid: "#9AD8FF", skyBot: "#E6F6FF",
    wallColor: 0x9a12d9, stripA: 0xff8a3d, stripB: 0xffffff,
    boxColor: 0xdf4ce8, boxTrim: 0xffe4f9, platColor: 0xdf4ce8, platTrim: 0xffffff,
    hemiSky: 0xffffff, hemiGround: 0x70d646, sunColor: 0xfff8dc, sunInt: 1.75,
    fogNear: 52, fogFar: 138, clouds: true,
  },
  lava: {
    skyTop: "#E64A00", skyMid: "#FF7812", skyBot: "#FFBF3F",
    wallColor: 0x2c3e42, stripA: 0xff7812, stripB: 0xfacc15,
    boxColor: 0x3b6263, boxTrim: 0xff7812, platColor: 0x3b6263, platTrim: 0xff4500,
    hemiSky: 0xffb86c, hemiGround: 0xff5a00, sunColor: 0xffe29e, sunInt: 1.65,
    fogNear: 40, fogFar: 112, clouds: false, embers: true,
  },
  graveyard: {
    skyTop: "#271F4F", skyMid: "#3C2F72", skyBot: "#4F7A70",
    wallColor: 0x3b4252, stripA: 0x4ade80, stripB: 0x94a3b8,
    boxColor: 0x4b5563, boxTrim: 0x6ee7b7, platColor: 0x3f4956, platTrim: 0x4ade80,
    hemiSky: 0xa7f3d0, hemiGround: 0x2e1f47, sunColor: 0xd1fae5, sunInt: 1.3,
    fogNear: 36, fogFar: 108, clouds: true,
  },
  sky: {
    skyTop: "#1F91E5", skyMid: "#66C4FF", skyBot: "#DDF5FF",
    wallColor: 0xf1f5f9, stripA: 0xff7a59, stripB: 0xfbbf24,
    boxColor: 0x38bdf8, boxTrim: 0xffffff, platColor: 0xf8fafc, platTrim: 0xff8a3d,
    hemiSky: 0xffffff, hemiGround: 0x7dd3fc, sunColor: 0xfffbeb, sunInt: 1.9,
    fogNear: 56, fogFar: 150, clouds: true, balloons: true,
  },
  desert: {
    skyTop: "#3BA5F5", skyMid: "#8BD4FF", skyBot: "#FFE6BA",
    wallColor: 0xc86d38, stripA: 0xfbbf24, stripB: 0xfff3d0,
    boxColor: 0xd97736, boxTrim: 0xfde68a, platColor: 0xe6ba6e, platTrim: 0xc86d38,
    hemiSky: 0xfff7ed, hemiGround: 0xd97706, sunColor: 0xfff3c4, sunInt: 1.95,
    fogNear: 58, fogFar: 155, clouds: true,
  },
  snow: {
    skyTop: "#5BB8F5", skyMid: "#B8E6FF", skyBot: "#F4FAFF",
    wallColor: 0xdc2626, stripA: 0x1e293b, stripB: 0xffffff,
    boxColor: 0xdc2626, boxTrim: 0xfef2f2, platColor: 0xeaf6ff, platTrim: 0x38bdf8,
    hemiSky: 0xffffff, hemiGround: 0x93c5fd, sunColor: 0xffffff, sunInt: 1.85,
    fogNear: 54, fogFar: 145, clouds: true, snow: true,
  },
  gears: {
    skyTop: "#2E4F61", skyMid: "#54788C", skyBot: "#94B3C4",
    wallColor: 0x334155, stripA: 0xf59e0b, stripB: 0x0f172a,
    boxColor: 0x475569, boxTrim: 0xf59e0b, platColor: 0x64748b, platTrim: 0xf97316,
    hemiSky: 0xe0f2fe, hemiGround: 0x334155, sunColor: 0xffedd5, sunInt: 1.65,
    fogNear: 50, fogFar: 138, clouds: true,
  },
  fort: {
    skyTop: "#3DA8F0", skyMid: "#8ED4FF", skyBot: "#E3F6FF",
    wallColor: 0x78716c, stripA: 0xfbbf24, stripB: 0xef4444,
    boxColor: 0x8a827a, boxTrim: 0xfde68a, platColor: 0xb45309, platTrim: 0xfef3c7,
    hemiSky: 0xffffff, hemiGround: 0x4ade80, sunColor: 0xfff8dc, sunInt: 1.85,
    fogNear: 60, fogFar: 160, clouds: true,
  },
};

function makeToonGradient(): THREE.DataTexture {
  const data = new Uint8Array([
    115, 115, 115, 255,
    196, 196, 196, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeSkyTexture(top: string, mid: string, bot: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, top);
  grad.addColorStop(0.5, mid);
  grad.addColorStop(0.68, bot);
  grad.addColorStop(1, bot);
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLobbyFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d")!;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? "#4280E8" : "#528EF2";
      g.fillRect(x * 64, y * 64, 64, 64);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMapFloorTexture(mapId: MapId): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext("2d")!;
  const tiles = 16;
  const ts = 1024 / tiles;

  if (mapId === "standard") {
    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? "#47DC18" : "#38C20F";
        g.fillRect(x * ts, y * ts, ts, ts);
      }
    }
    // Warm grey asphalt oval track + white lane lines + red/white racing curbs
    g.save();
    g.translate(512, 512);
    g.lineWidth = 230;
    g.strokeStyle = "#dc2626";
    g.beginPath();
    g.roundRect(-340, -340, 680, 680, 210);
    g.stroke();

    g.setLineDash([42, 42]);
    g.strokeStyle = "#ffffff";
    g.beginPath();
    g.roundRect(-340, -340, 680, 680, 210);
    g.stroke();
    g.setLineDash([]);

    g.lineWidth = 196;
    g.strokeStyle = "#B8B3AA";
    g.beginPath();
    g.roundRect(-340, -340, 680, 680, 210);
    g.stroke();

    g.lineWidth = 10;
    g.setLineDash([36, 32]);
    g.strokeStyle = "rgba(255,255,255,0.88)";
    g.beginPath();
    g.roundRect(-340, -340, 680, 680, 210);
    g.stroke();
    g.setLineDash([]);

    // Zebra crossing strips on North & South straights
    for (const sy of [-340, 340]) {
      g.fillStyle = "#ffffff";
      for (let i = -3; i <= 3; i++) {
        g.fillRect(-16 + i * 2, sy - 66 + (i + 3) * 20, 32, 12);
      }
    }
    g.restore();
  } else if (mapId === "lava") {
    // Glowing molten magma base + hexagonal teal-slate metal tiles
    g.fillStyle = "#FF6A00";
    g.fillRect(0, 0, 1024, 1024);
    const hexR = 46;
    const dx = hexR * 1.5;
    const dy = hexR * Math.sqrt(3);
    for (let col = -1; col < 1024 / dx + 2; col++) {
      for (let row = -1; row < 1024 / dy + 2; row++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const px = cx + Math.cos(a) * (hexR - 4);
          const py = cy + Math.sin(a) * (hexR - 4);
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fillStyle = (col + row) % 3 === 0 ? "#446D6E" : "#3B6263";
        g.fill();
        g.strokeStyle = "#FFA928";
        g.lineWidth = 2.5;
        g.stroke();
      }
    }
  } else if (mapId === "snow") {
    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? "#EAF6FF" : "#D6ECFA";
        g.fillRect(x * ts, y * ts, ts, ts);
      }
    }
    // Glistening cyan ice lake center
    g.fillStyle = "#8CE4FF";
    g.beginPath();
    g.arc(512, 512, 290, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#ffffff";
    g.lineWidth = 14;
    g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.65)";
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(350, 380); g.lineTo(480, 310); g.stroke();
    g.beginPath(); g.moveTo(540, 620); g.lineTo(680, 560); g.stroke();
  } else if (mapId === "desert") {
    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? "#E6BA6E" : "#D8A858";
        g.fillRect(x * ts, y * ts, ts, ts);
      }
    }
    g.strokeStyle = "rgba(180,95,40,0.22)";
    g.lineWidth = 28;
    g.beginPath();
    g.arc(512, 512, 340, 0, Math.PI * 2);
    g.stroke();
  } else if (mapId === "graveyard") {
    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? "#484D61" : "#3E4357";
        g.fillRect(x * ts, y * ts, ts, ts);
      }
    }
    // Cobbled slate path cross
    g.fillStyle = "#5B6478";
    g.fillRect(420, 0, 184, 1024);
    g.fillRect(0, 420, 1024, 184);
    g.strokeStyle = "rgba(74,222,128,0.25)";
    g.lineWidth = 8;
    g.strokeRect(420, 420, 184, 184);
  } else if (mapId === "sky") {
    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? "#66C4FF" : "#51B4F5";
        g.fillRect(x * ts, y * ts, ts, ts);
      }
    }
    g.strokeStyle = "rgba(255,255,255,0.45)";
    g.lineWidth = 10;
    g.strokeRect(40, 40, 944, 944);
  } else if (mapId === "gears") {
    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? "#64748B" : "#556378";
        g.fillRect(x * ts, y * ts, ts, ts);
      }
    }
    // Yellow-black hazard border stripes
    g.fillStyle = "#F59E0B";
    g.fillRect(0, 0, 1024, 28); g.fillRect(0, 996, 1024, 28);
    g.fillRect(0, 0, 28, 1024); g.fillRect(996, 0, 28, 1024);
    g.fillStyle = "#0F172A";
    for (let i = 0; i < 1024; i += 64) {
      g.fillRect(i, 0, 32, 28); g.fillRect(i + 32, 996, 32, 28);
      g.fillRect(0, i, 28, 32); g.fillRect(996, i + 32, 28, 32);
    }
  } else {
    // fort
    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? "#47B844" : "#3CA33A";
        g.fillRect(x * ts, y * ts, ts, ts);
      }
    }
    // Stone courtyard loop
    g.strokeStyle = "#A8A29E";
    g.lineWidth = 120;
    g.strokeRect(180, 180, 664, 664);
    g.strokeStyle = "#D6D3D1";
    g.lineWidth = 10;
    g.strokeRect(180, 180, 664, 664);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCrateTexture(fake = false): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  // Chunky beveled red-orange-blue mystery box (fake uses crimson hue shift)
  g.fillStyle = fake ? "#7f1d1d" : "#1d4ed8";
  g.fillRect(0, 0, 128, 128);
  const grad = g.createLinearGradient(0, 0, 128, 128);
  if (fake) {
    grad.addColorStop(0, "#ef4444");
    grad.addColorStop(0.55, "#b91c1c");
    grad.addColorStop(1, "#7f1d1d");
  } else {
    grad.addColorStop(0, "#ff5c26");
    grad.addColorStop(0.55, "#ff9900");
    grad.addColorStop(1, "#2563eb");
  }
  g.fillStyle = grad;
  g.fillRect(10, 10, 108, 108);
  g.strokeStyle = "#ffffff";
  g.lineWidth = 6;
  g.strokeRect(12, 12, 104, 104);
  g.strokeStyle = "#0f172a";
  g.lineWidth = 5;
  g.strokeRect(3, 3, 122, 122);
  g.font = "900 84px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 11;
  g.strokeStyle = "#0f172a";
  g.strokeText("?", 64, 69);
  g.fillStyle = "#ffffff";
  g.fillText("?", 64, 69);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePadTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(34,211,238,0.28)";
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#ffffff";
  g.lineWidth = 6;
  g.stroke();
  g.strokeStyle = "#fde047";
  g.lineWidth = 10;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const dy of [-18, 10, 38]) {
    g.beginPath();
    g.moveTo(34, 48 + dy - 10);
    g.lineTo(64, 24 + dy - 10);
    g.lineTo(94, 48 + dy - 10);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Preserve exact upward chevron direction from d1574bb (y-14 -> y+12 -> y-14)!
function makeRampTexture(accentHex: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = `#${(accentHex & 0xffffff).toString(16).padStart(6, "0")}`;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "rgba(15,23,42,0.34)";
  g.fillRect(8, 0, 112, 128);
  g.strokeStyle = "#ffffff";
  g.lineWidth = 10;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const y of [28, 64, 100]) {
    g.beginPath();
    g.moveTo(24, y - 14);
    g.lineTo(64, y + 12);
    g.lineTo(104, y - 14);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSparkleTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.moveTo(32, 2); g.lineTo(40, 24); g.lineTo(62, 32); g.lineTo(40, 40);
  g.lineTo(32, 62); g.lineTo(24, 40); g.lineTo(2, 32); g.lineTo(24, 24);
  g.closePath();
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawLabelCanvas(canvas: HTMLCanvasElement, name: string, hp: number, maxHp: number, bot: boolean) {
  const g = canvas.getContext("2d")!;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = "rgba(15,35,90,0.82)";
  g.strokeStyle = "#ffffff";
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(8, 6, canvas.width - 16, canvas.height - 12, 16);
  g.fill();
  g.stroke();
  g.font = "900 23px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = bot ? "#e0f2fe" : "#fef08a";
  const label = bot ? name : `@${name}`;
  g.fillText(label.slice(0, 14), canvas.width / 2, 28);
  const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0));
  g.fillStyle = "rgba(15,23,42,0.55)";
  g.fillRect(22, 46, canvas.width - 44, 11);
  g.fillStyle = ratio > 0.55 ? "#4ade80" : ratio > 0.28 ? "#fbbf24" : "#fb7185";
  g.fillRect(22, 46, (canvas.width - 44) * ratio, 11);
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function weaponLabel(item?: string): string {
  if (item === "machinegun") return "Machine Gun";
  if (item === "bullets") return "Twin Blaster";
  if (item === "rockets") return "Rockets";
  if (item === "cannonballs") return "Cannonballs";
  if (item === "nuke") return "Nuke";
  if (item === "grenuke") return "Lob Grenuke";
  if (item === "snowball") return "Snowball";
  if (item === "mines") return "Mines";
  if (item === "spikes") return "Spikes";
  if (item === "invincible") return "Invincibility";
  if (item === "fakeloot") return "Fake Loot";
  return "Weapon";
}

function disposeGroup(group: THREE.Group) {
  const mats = new Set<THREE.Material>();
  const geos = new Set<THREE.BufferGeometry>();
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      geos.add(m.geometry);
      if (Array.isArray(m.material)) m.material.forEach((mm) => mats.add(mm));
      else mats.add(m.material);
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  group.clear();
}

export class ArenaEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(66, 1, 0.1, 240);
  private audio = new AudioSystem();
  private input: Input;
  private net = new BattleNet();
  private sim: ArenaSim | null = null;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private hudEmitAt = 0;
  private hudEmitCount = 0;
  private hudEmitWindowT = 0;
  hudEmitHz = 0;
  private frames = 0;
  private fpsT = 0;
  private fps = 0;
  private time = 0;
  private disposed = false;

  private mode: "idle" | "offline" | "online" = "idle";
  private netStatus: BattleNetStatus = "disconnected";
  private roomCode = "";
  private myId = "";
  private activeMapId: MapId = "standard";
  private map: MapDef = getMap("standard");
  private snapshot: BattleSnapshot | null = null;
  private snapBuffer: SnapSample[] = [];
  private killFeed: KillFeedEntry[] = [];
  private smashedBanner: SmashedBanner | null = null;
  private lastHitBy = new Map<string, string>();
  private feedSeq = 0;
  private error = "";
  private camMode: "chase" | "overhead" = "chase";
  private scoreboardOpen = false;
  private trauma = 0;
  private hitstopT = 0;

  // Client-side prediction & reconciliation state (online)
  private predKart: KartState | null = null;
  private pendingInputs: PendingInput[] = [];
  private predDtAcc = 0;
  private errX = 0;
  private errY = 0;
  private errZ = 0;
  predErrM = 0;

  private keys = new Set<string>();
  private touchThrottle = 0;
  private touchSteer = 0;
  private touchFire = false;
  private touchBoost = false;
  private onlineFireCd = 0;
  private padPrevFire = false;
  private padPrevCam = false;
  private padPrevHorn = false;
  private padPrevPause = false;

  private lastEmitPhase = "";
  private lastEmitItem = "";
  private lastEmitAmmo = -1;
  private lastEmitMode = "";
  private lastEmitNet = "";
  private lastEmitMap = "";

  private toonGrad = makeToonGradient();
  private textures: ArenaTextures;
  private skyMat: THREE.MeshBasicMaterial;
  private skyDome: THREE.Mesh;
  private skyTex: THREE.CanvasTexture | null = null;
  private lobbyGroup = new THREE.Group();
  private lobbyRig: KartRig;
  private lobbyFloorTex: THREE.CanvasTexture;
  private mapGroup = new THREE.Group();
  private builtEnv: BuiltEnvironment | null = null;
  private ambientParticles: AmbientParticle[] = [];

  private hemiLight = new THREE.HemisphereLight(0xffffff, 0x8cc8ff, 1.55);
  private sunLight = new THREE.DirectionalLight(0xfff8dc, 1.75);
  private rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.75);

  private karts = new Map<string, KartVisual>();
  private crates: THREE.Mesh[] = [];
  private gearMeshes: { mesh: THREE.Group; omega: number; phase: number }[] = [];
  private boostPads: THREE.Mesh[] = [];
  private projMeshes = new Map<number, THREE.Group>();
  private mineMeshes = new Map<number, THREE.Group>();
  private fakeCrateMeshes = new Map<number, THREE.Mesh>();
  private rings: FxRing[] = [];
  private mapFloorTex: THREE.CanvasTexture | null = null;
  private mapRampTex: THREE.CanvasTexture | null = null;

  // Zero-alloc VFX pools & speed streaks
  private skids: THREE.Mesh[] = [];
  private skidIdx = 0;
  private puffs: PuffParticle[] = [];
  private confetti: ConfettiParticle[] = [];
  private speedStreakGroup = new THREE.Group();
  private speedStreaks: SpeedStreak[] = [];
  private speedStreakGeo = new THREE.PlaneGeometry(0.018, 1);
  private trailCd = 0;
  private exhaustPuffCd = 0;

  private weaponAssets: WeaponAssets;
  private shadowGeo = new THREE.CircleGeometry(1.08, 18).rotateX(-Math.PI / 2);
  private shadowMat = new THREE.MeshBasicMaterial({ color: 0x0b1530, transparent: true, opacity: 0.22, depthWrite: false });
  private shieldGeo = new THREE.SphereGeometry(1.38, 18, 14);
  private iceCubeGeo = new THREE.BoxGeometry(1.85, 1.65, 2.02);
  private invAuraGeo = new THREE.SphereGeometry(1.52, 18, 14);
  private spikeConeGeo = new THREE.ConeGeometry(0.22, 0.78, 6).rotateX(Math.PI / 2);
  private spikeMat = new THREE.MeshToonMaterial({ color: 0xe2e8f0, gradientMap: this.toonGrad });
  private ringGeo = new THREE.RingGeometry(0.55, 0.85, 32).rotateX(-Math.PI / 2);
  private skidGeo = new THREE.PlaneGeometry(0.19, 1).rotateX(-Math.PI / 2);
  private skidMat = new THREE.MeshBasicMaterial({ color: 0x161b26, transparent: true, opacity: 0.42, depthWrite: false });
  private puffGeo = new THREE.SphereGeometry(0.4, 10, 8);
  private confettiGeo = new THREE.PlaneGeometry(0.26, 0.26);

  private crateGeo = new THREE.BoxGeometry(1.12, 1.12, 1.12);
  private crateTex = makeCrateTexture(false);
  private fakeCrateTex = makeCrateTexture(true);
  private padTex = makePadTexture();
  private sparkleTex = makeSparkleTexture();
  private crateMat: THREE.MeshToonMaterial;
  private fakeCrateMat: THREE.MeshToonMaterial;

  private camPos = new THREE.Vector3(0, 1.95, 5.15);
  private camLook = new THREE.Vector3(0, 0.72, 0);
  private listeners = new Set<(state: BattleUIState) => void>();
  private cleanup: (() => void)[] = [];
  private lobbyLivery = 0;

  onPause?: () => void;

  constructor(container: HTMLElement) {
    const settings = useUI.getState().settings;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.domElement.className = "absolute inset-0 h-full w-full touch-none";
    container.appendChild(this.renderer.domElement);

    this.textures = createArenaTextures();
    this.crateMat = new THREE.MeshToonMaterial({ map: this.crateTex, gradientMap: this.toonGrad });
    this.fakeCrateMat = new THREE.MeshToonMaterial({ map: this.fakeCrateTex, gradientMap: this.toonGrad });
    this.weaponAssets = createWeaponAssets(this.textures, this.fakeCrateTex);

    this.skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(165, 24, 14), this.skyMat);
    this.scene.add(this.skyDome);

    // Attach camera to scene so camera-local 3D speed streaks render with zero React overhead
    this.camera.add(this.speedStreakGroup);
    this.scene.add(this.camera);

    this.sunLight.position.set(28, 48, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 140;
    const sc = this.sunLight.shadow.camera;
    sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42;
    this.sunLight.shadow.bias = -0.0005;
    this.rimLight.position.set(-24, 18, -26);
    this.scene.add(this.hemiLight, this.sunLight, this.sunLight.target, this.rimLight, this.mapGroup, this.lobbyGroup);

    // Build royal-blue checkerboard lobby studio + rotating sculpted open-wheel Coco Kart!
    this.lobbyFloorTex = makeLobbyFloorTexture();
    const lobbyFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(76, 76).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: this.lobbyFloorTex, roughness: 0.72 }),
    );
    lobbyFloor.receiveShadow = true;
    const pedestal = new THREE.Mesh(
      new THREE.CircleGeometry(1.75, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28 }),
    );
    pedestal.position.y = 0.02;
    this.lobbyLivery = this.meProfile().livery;
    this.lobbyRig = createKartRig(this.lobbyLivery, this.textures);
    this.lobbyRig.root.rotation.y = 2.45;
    this.lobbyRig.setFlameState(0, false, false, 0);
    this.lobbyGroup.add(lobbyFloor, pedestal, this.lobbyRig.root);

    this.initPools();

    this.audio.setVolume(settings.volume);
    this.input = new Input(
      this.renderer.domElement,
      () => useUI.getState().settings,
      () => false,
      () => false,
    );

    this.rebuildMap("standard");
    this.syncLobbyVisibility();
    this.bindEvents();
    this.resize();

    this.net.onSnapshot = (snap, serverTimeMs) => this.handleServerSnapshot(snap, serverTimeMs);
    this.net.onEvents = (events) => this.handleEvents(events);
    this.net.onStatus = (status, info) => {
      this.netStatus = status;
      if (info) this.roomCode = info;
      this.emitState(true);
    };
    this.net.onError = (msg) => {
      this.error = msg;
      this.emitState(true);
    };

    (window as unknown as { cocoArena?: ArenaEngine }).cocoArena = this;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.emitState(true);
  }

  private initPools() {
    for (let i = 0; i < SKID_POOL; i++) {
      const m = new THREE.Mesh(this.skidGeo, this.skidMat);
      m.visible = false;
      this.scene.add(m);
      this.skids.push(m);
    }
    for (let i = 0; i < PUFF_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.9 });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.puffs.push({ mesh, mat, active: false, age: 0, dur: 0.5, vx: 0, vy: 0, vz: 0, s0: 0.5, s1: 1.5 });
    }
    for (let i = 0; i < CONFETTI_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xff8c00, side: THREE.DoubleSide, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(this.confettiGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.confetti.push({ mesh, mat, active: false, age: 0, dur: 0.6, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0 });
    }
    // Zero-alloc camera-local speed streaks for high-speed Smash Karts rush!
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0x7dd3fc : 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.speedStreakGeo, mat);
      const angle = (i / 28) * Math.PI * 2 + (i % 3) * 0.17;
      const radius = 1.45 + (i % 5) * 0.22;
      mesh.rotation.x = Math.PI / 2;
      mesh.rotation.z = angle;
      mesh.visible = false;
      this.speedStreakGroup.add(mesh);
      this.speedStreaks.push({
        mesh,
        mat,
        angle,
        radius,
        z: -1.5 - (i % 7) * 0.85,
        speed: 14 + (i % 4) * 3.5,
        len: 0.65 + (i % 3) * 0.35,
      });
    }
  }

  private spawnPuff(x: number, y: number, z: number, color: number, s0: number, s1: number, dur: number, vx = 0, vy = 1.6, vz = 0) {
    const p = this.puffs.find((q) => !q.active);
    if (!p) return;
    p.active = true;
    p.age = 0;
    p.dur = dur;
    p.s0 = s0;
    p.s1 = s1;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.mat.color.setHex(color);
    p.mat.opacity = 0.92;
    p.mesh.position.set(x, y, z);
    p.mesh.scale.setScalar(s0);
    p.mesh.visible = true;
  }

  private spawnExplosionPuffs(x: number, y: number, z: number, count: number, scale: number, colors: number[]) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (1.5 + Math.random() * 4.5) * scale;
      const col = colors[i % colors.length];
      this.spawnPuff(
        x + (Math.random() - 0.5) * scale,
        y + 0.3 + Math.random() * 0.4,
        z + (Math.random() - 0.5) * scale,
        col,
        0.5 * scale,
        (1.6 + Math.random() * 0.9) * scale,
        0.42 + Math.random() * 0.32,
        Math.cos(a) * spd,
        2.2 + Math.random() * 3.8 * scale,
        Math.sin(a) * spd,
      );
    }
    const cCount = Math.min(12, Math.ceil(count * 0.7));
    for (let i = 0; i < cCount; i++) {
      const c = this.confetti.find((q) => !q.active);
      if (!c) break;
      const a = Math.random() * Math.PI * 2;
      const spd = (3.5 + Math.random() * 7) * scale;
      c.active = true;
      c.age = 0;
      c.dur = 0.55 + Math.random() * 0.25;
      c.vx = Math.cos(a) * spd;
      c.vy = 4.5 + Math.random() * 5.5;
      c.vz = Math.sin(a) * spd;
      c.rx = (Math.random() - 0.5) * 14;
      c.ry = (Math.random() - 0.5) * 14;
      c.mat.color.setHex(colors[i % colors.length]);
      c.mat.opacity = 1;
      c.mesh.position.set(x, y + 0.4, z);
      c.mesh.scale.setScalar(0.85 + Math.random() * 0.5);
      c.mesh.visible = true;
    }
  }

  private clearSkidTrail(kv: KartVisual) {
    kv.prevWheelLX = null;
    kv.prevWheelLZ = null;
    kv.prevWheelRX = null;
    kv.prevWheelRZ = null;
  }

  private stampSkidSeg(prevX: number | null, prevZ: number | null, curX: number, curZ: number, y: number): [number, number] {
    if (prevX === null || prevZ === null) return [curX, curZ];
    const dx = curX - prevX;
    const dz = curZ - prevZ;
    const dist = Math.hypot(dx, dz);
    if (dist > 2.2) return [curX, curZ];
    if (dist < 0.08) return [prevX, prevZ];
    const m = this.skids[this.skidIdx++ % SKID_POOL];
    m.position.set((prevX + curX) * 0.5, y + 0.032, (prevZ + curZ) * 0.5);
    m.rotation.set(0, Math.atan2(dx, dz), 0);
    m.scale.set(1, 1, dist + 0.14);
    m.visible = true;
    return [curX, curZ];
  }

  private stampSkid(kv: KartVisual, x: number, y: number, z: number, yaw: number) {
    const spread = 0.29 * KART_VISUAL_SCALE;
    const rearOff = 0.26 * KART_VISUAL_SCALE;
    const rightX = Math.cos(yaw) * spread;
    const rightZ = -Math.sin(yaw) * spread;
    const backX = -Math.sin(yaw) * rearOff;
    const backZ = -Math.cos(yaw) * rearOff;
    const [nlx, nlz] = this.stampSkidSeg(kv.prevWheelLX, kv.prevWheelLZ, x + backX - rightX, z + backZ - rightZ, y);
    const [nrx, nrz] = this.stampSkidSeg(kv.prevWheelRX, kv.prevWheelRZ, x + backX + rightX, z + backZ + rightZ, y);
    kv.prevWheelLX = nlx;
    kv.prevWheelLZ = nlz;
    kv.prevWheelRX = nrx;
    kv.prevWheelRZ = nrz;
  }

  private syncLobbyVisibility() {
    const inLobby = this.mode === "idle";
    this.lobbyGroup.visible = inLobby;
    this.mapGroup.visible = !inLobby;
    if (inLobby) {
      this.skyTex?.dispose();
      this.skyTex = makeSkyTexture("#3A7BE8", "#5A9BF6", "#A4D0FF");
      this.skyMat.map = this.skyTex;
      this.skyMat.needsUpdate = true;
      this.scene.fog = null;
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0x4f89f0);
      this.hemiLight.intensity = 1.65;
      this.sunLight.intensity = 1.8;
      this.camPos.set(0, 1.95, 5.15);
      this.camLook.set(0, 0.72, 0);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.lobbyRig.root.rotation.y = 2.55;
      for (const s of this.skids) s.visible = false;
      for (const st of this.speedStreaks) st.mesh.visible = false;
    } else {
      const theme = MAP_THEMES[this.activeMapId] ?? MAP_THEMES.standard;
      this.skyTex?.dispose();
      this.skyTex = makeSkyTexture(theme.skyTop, theme.skyMid, theme.skyBot);
      this.skyMat.map = this.skyTex;
      this.skyMat.needsUpdate = true;
      this.scene.fog = new THREE.Fog(theme.skyBot, theme.fogNear, theme.fogFar);
      this.hemiLight.color.setHex(theme.hemiSky);
      this.hemiLight.groundColor.setHex(theme.hemiGround);
      this.sunLight.color.setHex(theme.sunColor);
      this.sunLight.intensity = theme.sunInt;
    }
  }

  /** Lightweight zero-allocation 2D radar minimap renderer called by BattleView on rAF. */
  drawMinimap(canvas: HTMLCanvasElement | null) {
    if (!canvas) return;
    const w = canvas.width;
    const h = canvas.height;
    if (w <= 0 || h <= 0) return;
    const g = canvas.getContext("2d");
    if (!g) return;
    const snap = this.snapshot;
    const half = this.map.half;
    const pad = 6;
    const scale = (Math.min(w, h) - pad * 2) / (half * 2);
    const cx = w / 2;
    const cy = h / 2;
    const tx = (x: number) => cx + x * scale;
    const tz = (z: number) => cy + z * scale;

    g.clearRect(0, 0, w, h);
    g.save();
    g.beginPath();
    g.arc(cx, cy, Math.min(w, h) / 2 - 2, 0, Math.PI * 2);
    g.clip();

    g.fillStyle = "rgba(18, 86, 198, 0.72)";
    g.fillRect(0, 0, w, h);

    // Subtle grid crosshair
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, h); g.moveTo(0, cy); g.lineTo(w, cy); g.stroke();

    // Platforms & boxes
    g.fillStyle = "rgba(255,255,255,0.28)";
    for (const pl of this.map.platforms) {
      g.fillRect(tx(pl.x - pl.hw), tz(pl.z - pl.hd), pl.hw * 2 * scale, pl.hd * 2 * scale);
    }
    g.fillStyle = "rgba(15,23,42,0.52)";
    for (const b of this.map.boxes) {
      g.fillRect(tx(b.x - b.hw), tz(b.z - b.hd), b.hw * 2 * scale, b.hd * 2 * scale);
    }
    // Hazards
    for (const hz of this.map.hazards) {
      g.fillStyle = hz.kind === "lava" ? "#ff5a00" : hz.kind === "oil" ? "#0f172a" : "#f43f5e";
      g.beginPath();
      g.arc(tx(hz.x), tz(hz.z), Math.max(2.5, hz.r * scale), 0, Math.PI * 2);
      g.fill();
    }
    // Active crates
    if (snap) {
      g.fillStyle = "#fbbf24";
      for (const c of snap.crates) {
        if (!c.active) continue;
        g.fillRect(tx(c.x) - 2.5, tz(c.z) - 2.5, 5, 5);
      }
      // Rivals
      for (const p of snap.players) {
        if (!p.alive || p.id === this.myId) continue;
        const kv = this.karts.get(p.id);
        const px = kv ? kv.x : p.x;
        const pz = kv ? kv.z : p.z;
        g.fillStyle = `#${(p.livery & 0xffffff).toString(16).padStart(6, "0")}`;
        g.strokeStyle = "#ffffff";
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(tx(px), tz(pz), 4, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      // Local player directional arrow
      const me = this.predKart ?? snap.players.find((p) => p.id === this.myId);
      if (me && me.alive) {
        const kv = this.karts.get(this.myId);
        const mx = tx(kv ? kv.x : me.x);
        const mz = tz(kv ? kv.z : me.z);
        const yaw = kv ? kv.yaw : me.yaw;
        g.save();
        g.translate(mx, mz);
        g.rotate(-yaw + Math.PI);
        g.fillStyle = "#38f7ff";
        g.strokeStyle = "#0f172a";
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(0, -6.5);
        g.lineTo(4.8, 5.2);
        g.lineTo(0, 2.5);
        g.lineTo(-4.8, 5.2);
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();
      }
    }
    g.restore();
  }

  private handleServerSnapshot(snap: BattleSnapshot, serverTimeMs: number) {
    if (snap.mapId && snap.mapId !== this.activeMapId) {
      this.rebuildMap(snap.mapId);
    }
    this.snapshot = snap;
    this.snapBuffer.push({ timeMs: serverTimeMs, snap });
    if (this.snapBuffer.length > MAX_SNAPSHOTS) this.snapBuffer.shift();

    const serverMe = snap.players.find((p) => p.id === this.myId);
    if (!serverMe) {
      this.predKart = null;
      this.pendingInputs = [];
      return;
    }
    if (!serverMe.alive || snap.phase !== "playing" || !this.predKart) {
      this.predKart = { ...serverMe };
      this.pendingInputs = [];
      this.errX = this.errY = this.errZ = 0;
      this.predErrM = 0;
    } else {
      const oldX = this.predKart.x;
      const oldY = this.predKart.y;
      const oldZ = this.predKart.z;
      const reconciled: KartState = { ...serverMe };
      const modScale = snap.roomConfig?.modifiers === "fast" ? 1.25 : 1;
      const gravScale = snap.roomConfig?.modifiers === "low_grav" ? 0.48 : 1;
      this.pendingInputs = this.pendingInputs.filter((p) => p.seq > serverMe.lastAckSeq);
      for (const p of this.pendingInputs) {
        stepSingleKart(reconciled, p.input, p.dt, this.map, snap.gearTime, modScale, gravScale);
      }
      const dx = oldX - reconciled.x;
      const dy = oldY - reconciled.y;
      const dz = oldZ - reconciled.z;
      const errDist = Math.hypot(dx, dy, dz);
      this.predErrM = errDist;
      if (errDist > 3.5) {
        this.errX = this.errY = this.errZ = 0;
      } else {
        this.errX += dx;
        this.errY += dy;
        this.errZ += dz;
      }
      this.predKart = reconciled;
    }

    if (snap.phase !== this.lastEmitPhase || snap.mapId !== this.lastEmitMap) {
      this.emitState(true);
    }
  }

  private addCloud(x: number, y: number, z: number, scale = 1, tint = 0xffffff) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: tint, fog: false });
    const parts: [number, number, number, number][] = [
      [0, 0, 0, 3.2], [-2.8, -0.5, 0.2, 2.3], [2.9, -0.4, -0.2, 2.5], [0.8, 0.9, 0.5, 2.1],
    ];
    for (const [px, py, pz, r] of parts) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
      m.position.set(px, py, pz);
      g.add(m);
    }
    g.position.set(x, y, z);
    g.scale.setScalar(scale);
    this.mapGroup.add(g);
  }

  private rebuildMap(mapId: MapId) {
    const map = getMap(mapId);
    this.map = map;
    this.activeMapId = map.id;
    const theme = MAP_THEMES[map.id] ?? MAP_THEMES.standard;

    if (this.builtEnv) {
      for (const g of this.builtEnv.disposables.geos) g.dispose();
      for (const m of this.builtEnv.disposables.mats) m.dispose();
      for (const t of this.builtEnv.disposables.textures) t.dispose();
      this.builtEnv = null;
    }
    disposeGroup(this.mapGroup);
    this.mapFloorTex?.dispose();
    this.mapRampTex?.dispose();
    this.crates = [];
    this.gearMeshes = [];
    this.boostPads = [];
    this.ambientParticles = [];
    for (const s of this.skids) s.visible = false;

    this.mapFloorTex = makeMapFloorTexture(map.id);
    this.mapRampTex = makeRampTexture(map.accent);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(map.half * 2, map.half * 2).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: this.mapFloorTex, roughness: map.id === "snow" ? 0.35 : 0.85, metalness: 0.04 }),
    );
    floor.receiveShadow = true;
    this.mapGroup.add(floor);

    // Outer world skirt (skip on desert & lava where animated ocean/magma seas render!)
    if (map.id !== "desert" && map.id !== "lava") {
      const skirtColor =
        map.id === "standard" ? 0x38c20f
        : map.id === "sky" ? 0xcceeff
        : map.id === "snow" ? 0xeaf6ff
        : map.id === "fort" ? 0x3ca33a
        : map.id === "graveyard" ? 0x2f3644
        : 0x334155;
      const skirt = new THREE.Mesh(
        new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: skirtColor, roughness: 0.9 }),
      );
      skirt.position.y = map.id === "sky" ? -18 : -0.15;
      skirt.receiveShadow = true;
      this.mapGroup.add(skirt);
    }

    // Perimeter walls (textured per map theme!)
    const wallTex =
      map.id === "fort" ? this.textures.stoneBrick
      : map.id === "graveyard" ? this.textures.mossyStone
      : map.id === "desert" ? this.textures.sandstone
      : map.id === "gears" || map.id === "lava" ? this.textures.steelPlate
      : map.id === "sky" ? this.textures.marble
      : undefined;
    const wallMat = new THREE.MeshStandardMaterial({
      color: wallTex ? 0xffffff : theme.wallColor,
      map: wallTex,
      roughness: 0.72,
      metalness: map.id === "gears" ? 0.45 : 0.05,
    });
    const stripAMat = new THREE.MeshBasicMaterial({ color: theme.stripA });
    const stripBMat = new THREE.MeshBasicMaterial({ color: theme.stripB });
    const span = map.half * 2 + 2.0;
    const wallH = map.id === "fort" ? 3.2 : 2.3;
    const walls: [number, number, number, number, THREE.Material][] = [
      [0, map.half + 0.85, span, 1.7, stripAMat],
      [0, -map.half - 0.85, span, 1.7, stripBMat],
      [map.half + 0.85, 0, 1.7, span, stripBMat],
      [-map.half - 0.85, 0, 1.7, span, stripAMat],
    ];
    for (const [x, z, w, d, strip] of walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
      m.position.set(x, wallH / 2, z);
      m.receiveShadow = true;
      m.castShadow = true;
      this.mapGroup.add(m);
      const s = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.24, d + 0.08), strip);
      s.position.set(x, wallH + 0.12, z);
      this.mapGroup.add(s);
    }

    // Cover boxes are built with sculpted beveled roundedBoxGeo inside buildDistinctMapEnvironment()!
    // Skip duplicate flat BoxGeometry here to avoid Z-fighting.

    // Elevated platforms / bridges (skip maps styled directly in mapEnvironments.ts)
    if (map.id !== "sky" && map.id !== "fort") {
      const platTex =
        map.id === "lava" ? this.textures.steelPlate
        : map.id === "snow" ? this.textures.crackedIce
        : map.id === "standard" ? this.textures.pinkStripe
        : undefined;
      const platMat = new THREE.MeshStandardMaterial({
        color: platTex ? 0xffffff : theme.platColor,
        map: platTex,
        roughness: map.id === "snow" ? 0.2 : 0.6,
      });
      const platTrimMat = new THREE.MeshBasicMaterial({ color: theme.platTrim });
      for (const pl of map.platforms) {
        const thick = pl.thickness ?? 0.4;
        const m = new THREE.Mesh(new THREE.BoxGeometry(pl.hw * 2, thick, pl.hd * 2), platMat);
        m.position.set(pl.x, pl.y - thick / 2, pl.z);
        m.receiveShadow = true; m.castShadow = true;
        this.mapGroup.add(m);
        const edge = new THREE.Mesh(new THREE.BoxGeometry(pl.hw * 2 + 0.16, 0.12, pl.hd * 2 + 0.16), platTrimMat);
        edge.position.set(pl.x, pl.y - 0.02, pl.z);
        this.mapGroup.add(edge);
      }
    }

    // Ramps (exact upward chevron orientation preserved + solid grounded wedge/supports!)
    const rampMat = new THREE.MeshToonMaterial({ map: this.mapRampTex, gradientMap: this.toonGrad });
    const rampBaseColor = new THREE.Color(map.accent).multiplyScalar(0.72);
    const rampBaseMat = new THREE.MeshToonMaterial({ color: rampBaseColor, gradientMap: this.toonGrad });
    const rampRailMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: this.toonGrad });
    for (const rm of map.ramps) {
      const alongX = rm.dir === "+x" || rm.dir === "-x";
      const run = alongX ? rm.hw * 2 : rm.hd * 2;
      const rise = rm.yHigh - rm.yLow;
      const len = Math.hypot(run, rise);
      const slope = Math.atan2(rise, run);
      const g = new THREE.Group();
      g.position.set(rm.x, (rm.yLow + rm.yHigh) / 2, rm.z);
      if (rm.dir === "+x") g.rotation.y = Math.PI / 2;
      else if (rm.dir === "-x") g.rotation.y = -Math.PI / 2;
      else if (rm.dir === "+z") g.rotation.y = 0;
      else g.rotation.y = Math.PI;
      const w = alongX ? rm.hd * 2 : rm.hw * 2;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, len), rampMat);
      slab.rotation.x = -slope;
      slab.position.y = -0.09;
      slab.castShadow = true;
      slab.receiveShadow = true;
      g.add(slab);
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, len), rampRailMat);
        rail.position.set(sx * (w / 2 - 0.06), 0.06, 0);
        rail.rotation.x = -slope;
        g.add(rail);
      }
      if (rise > 0.05 && rm.yLow <= 0.05) {
        const yBot = -(rm.yLow + rm.yHigh) / 2;
        const yLo = -rise / 2;
        const yHi = rise / 2;
        const shape = new THREE.Shape();
        shape.moveTo(-run / 2, yBot);
        shape.lineTo(run / 2, yBot);
        shape.lineTo(run / 2, Math.max(yBot + 0.05, yHi - 0.12));
        shape.lineTo(-run / 2, Math.max(yBot + 0.05, yLo - 0.12));
        shape.closePath();
        const wedgeGeo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.2, w - 0.08), bevelEnabled: false });
        wedgeGeo.translate(0, 0, -Math.max(0.2, w - 0.08) / 2);
        wedgeGeo.rotateY(-Math.PI / 2);
        const wedge = new THREE.Mesh(wedgeGeo, rampBaseMat);
        wedge.castShadow = true;
        wedge.receiveShadow = true;
        g.add(wedge);
      } else if (rise > 0.05 && rm.yLow > 0.05) {
        const yBot = -(rm.yLow + rm.yHigh) / 2;
        const beamH = Math.max(0.2, rise);
        const under = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, beamH * 0.45, len * 0.96), rampBaseMat);
        under.rotation.x = -slope;
        under.position.y = -0.25;
        g.add(under);
        const legH = Math.max(0.2, rm.yLow - 0.1);
        for (const sx of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, legH, 0.45), rampBaseMat);
          leg.position.set(sx * (w / 2 - 0.3), yBot + legH / 2, -run / 2 + 0.35);
          g.add(leg);
        }
      }
      this.mapGroup.add(g);
    }

    // Rotating bronze/copper gears
    const gearMat = new THREE.MeshToonMaterial({ color: 0xb45309, gradientMap: this.toonGrad });
    const gearCapMat = new THREE.MeshToonMaterial({ color: 0xfbbf24, gradientMap: this.toonGrad });
    for (const gr of map.gears) {
      const g = new THREE.Group();
      g.position.set(gr.x, gr.y, gr.z);
      const disk = new THREE.Mesh(new THREE.CylinderGeometry(gr.r, gr.r, 0.3, 24), gearMat);
      disk.position.y = -0.15;
      g.add(disk);
      const teeth = gr.teeth ?? 10;
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.95), gearCapMat);
        tooth.position.set(Math.cos(a) * (gr.r + 0.16), -0.15, Math.sin(a) * (gr.r + 0.16));
        tooth.rotation.y = -a;
        g.add(tooth);
      }
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(gr.r * 1.5, 0.08, 0.48), gearCapMat);
      spoke.position.y = 0.02;
      g.add(spoke);
      this.mapGroup.add(g);
      this.gearMeshes.push({ mesh: g, omega: gr.omega, phase: gr.phase ?? 0 });
    }

    // Hazards
    for (const hz of map.hazards) {
      if (hz.kind === "oil") {
        const m = new THREE.Mesh(
          new THREE.CircleGeometry(hz.r, 22).rotateX(-Math.PI / 2),
          new THREE.MeshStandardMaterial({ color: 0x0b101b, roughness: 0.06, metalness: 0.9, transparent: true, opacity: 0.9 }),
        );
        m.position.set(hz.x, 0.04, hz.z);
        this.mapGroup.add(m);
      } else if (hz.kind === "lava") {
        const m = new THREE.Mesh(new THREE.CircleGeometry(hz.r, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5a00 }));
        m.position.set(hz.x, 0.04, hz.z);
        const core = new THREE.Mesh(new THREE.CircleGeometry(hz.r * 0.62, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
        core.position.set(hz.x, 0.05, hz.z);
        this.mapGroup.add(m, core);
      } else {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(hz.r * 0.72, hz.r * 0.85, 1.05, 12),
          new THREE.MeshToonMaterial({ color: 0xe11d48, gradientMap: this.toonGrad }),
        );
        post.position.set(hz.x, 0.52, hz.z);
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(hz.r * 0.78, 0.12, 8, 16).rotateX(Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xfde047 }),
        );
        ring.position.set(hz.x, 0.72, hz.z);
        this.mapGroup.add(post, ring);
      }
    }

    // Bespoke authored 3D map environment (zero collision interference!)
    this.builtEnv = buildDistinctMapEnvironment(map, this.mapGroup, this.textures);

    // Clouds & ambient atmosphere
    if (theme.clouds) {
      const tint = map.id === "graveyard" ? 0x6b7280 : 0xffffff;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const r = map.half + 24 + (i % 3) * 14;
        this.addCloud(Math.cos(a) * r, 18 + (i % 4) * 4, Math.sin(a) * r, 0.8 + (i % 3) * 0.45, tint);
      }
    }
    if (theme.balloons) {
      const bCols = [0xf43f5e, 0xfbbf24, 0x38bdf8, 0xa855f7, 0x22c55e];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        const r = map.half + 28 + (i % 2) * 10;
        const bg = new THREE.Group();
        const ball = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 10), new THREE.MeshToonMaterial({ color: bCols[i], gradientMap: this.toonGrad }));
        const basket = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.1), new THREE.MeshToonMaterial({ color: 0x92400e, gradientMap: this.toonGrad }));
        basket.position.y = -4.2;
        bg.add(ball, basket);
        bg.position.set(Math.cos(a) * r, 14 + i * 2, Math.sin(a) * r);
        this.mapGroup.add(bg);
      }
    }
    if (theme.embers) {
      const eMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
      const eGeo = new THREE.SphereGeometry(0.18, 6, 6);
      for (let i = 0; i < 28; i++) {
        const m = new THREE.Mesh(eGeo, eMat);
        m.position.set((Math.random() - 0.5) * map.half * 2.2, Math.random() * 14, (Math.random() - 0.5) * map.half * 2.2);
        this.mapGroup.add(m);
        this.ambientParticles.push({ mesh: m, vx: (Math.random() - 0.5) * 0.8, vy: 2.2 + Math.random() * 2.6, vz: (Math.random() - 0.5) * 0.8, phase: Math.random() * 6, baseY: 0 });
      }
    }
    if (theme.snow) {
      const sMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const sGeo = new THREE.SphereGeometry(0.14, 6, 6);
      for (let i = 0; i < 36; i++) {
        const m = new THREE.Mesh(sGeo, sMat);
        m.position.set((Math.random() - 0.5) * map.half * 2.2, 1 + Math.random() * 16, (Math.random() - 0.5) * map.half * 2.2);
        this.mapGroup.add(m);
        this.ambientParticles.push({ mesh: m, vx: 0.6, vy: -(1.4 + Math.random() * 1.4), vz: 0.3, phase: Math.random() * 6, baseY: 16 });
      }
    }

    // Boost pads
    const padMat = new THREE.MeshBasicMaterial({ map: this.padTex, transparent: true, opacity: 0.94, depthWrite: false });
    for (const p of map.boostPads) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(p.r * 2, p.r * 2).rotateX(-Math.PI / 2), padMat);
      m.position.set(p.x, (p.y ?? 0) + 0.05, p.z);
      this.mapGroup.add(m);
      this.boostPads.push(m);
    }

    // Mystery crates
    for (const c of map.crates) {
      const m = new THREE.Mesh(this.crateGeo, this.crateMat);
      m.position.set(c.x, (c.y ?? 0) + 0.85, c.z);
      this.mapGroup.add(m);
      this.crates.push(m);
    }

    this.syncLobbyVisibility();
  }

  private bindEvents() {
    const on = (t: Window | Document, ev: string, fn: EventListener) => {
      t.addEventListener(ev, fn);
      this.cleanup.push(() => t.removeEventListener(ev, fn));
    };
    on(window, "resize", () => this.resize());
    on(document, "visibilitychange", () => {
      if (document.hidden) {
        this.keys.clear();
        this.clearTouch();
        this.input.stopRumble();
      }
    });
    on(window, "keydown", (raw) => {
      const e = raw as KeyboardEvent;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === "KeyC" && !e.repeat) this.toggleCam();
      if (e.code === "Tab") {
        this.scoreboardOpen = true;
        this.emitState(true);
      }
      if ((e.code === "Space" || e.code === "Enter" || e.code === "KeyE") && !e.repeat) {
        // In private room waiting lobby, Space immediately starts the round! (Screenshot #9!)
        if (this.mode !== "idle" && this.snapshot?.phase === "lobby" && this.snapshot.hostId === this.myId && e.code === "Space") {
          this.startMatch();
        } else {
          this.triggerFire();
        }
      }
      if (e.code === "Escape" && !e.repeat) this.onPause?.();
      this.keys.add(e.code);
    });
    on(window, "keyup", (raw) => {
      const e = raw as KeyboardEvent;
      this.keys.delete(e.code);
      if (e.code === "Tab") {
        this.scoreboardOpen = false;
        this.emitState(true);
      }
    });
    on(window, "blur", () => {
      this.keys.clear();
      this.clearTouch();
      this.scoreboardOpen = false;
      this.input.stopRumble();
    });
  }

  private resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  onState(cb: (state: BattleUIState) => void): () => void {
    this.listeners.add(cb);
    cb(this.getState());
    return () => {
      this.listeners.delete(cb);
    };
  }

  getState(): BattleUIState {
    const banner = this.smashedBanner && Date.now() < this.smashedBanner.until ? this.smashedBanner : null;
    return {
      mode: this.mode,
      netStatus: this.netStatus,
      roomCode: this.roomCode,
      myId: this.myId,
      mapId: this.activeMapId,
      rttMs: Math.round(this.net.rttMs),
      predErrM: Math.round(this.predErrM * 100) / 100,
      interpDelayMs: INTERP_DELAY_MS,
      hudEmitHz: Math.round(this.hudEmitHz * 10) / 10,
      snapshot: this.snapshot,
      killFeed: this.killFeed,
      smashedBanner: banner,
      error: this.error,
      camMode: this.camMode,
      scoreboardOpen: this.scoreboardOpen,
      padConnected: this.input.padConnected,
      fps: this.fps,
    };
  }

  private emitState(force = false) {
    const now = performance.now();
    const playing = this.snapshot?.phase === "playing";
    if (!force && playing && now - this.hudEmitAt < HUD_EMIT_MS) return;
    this.hudEmitAt = now;
    this.hudEmitCount++;
    const me = this.snapshot?.players.find((p) => p.id === this.myId);
    this.lastEmitMode = this.mode;
    this.lastEmitNet = this.netStatus;
    this.lastEmitPhase = this.snapshot?.phase ?? "";
    this.lastEmitMap = this.activeMapId;
    this.lastEmitItem = me?.item ?? "";
    this.lastEmitAmmo = me?.ammo ?? -1;
    const st = this.getState();
    for (const cb of this.listeners) cb(st);
  }

  private meProfile() {
    const session = authClient.getStoredSession();
    const s = useUI.getState().settings;
    return {
      id: session?.playerId ?? "local-player",
      name: session?.username || "You",
      livery: session?.livery ?? s.livery,
    };
  }

  setMap(mapId: MapId) {
    const valid = getMap(mapId).id;
    if (this.mode === "online") {
      this.net.sendSetMap(valid);
    } else if (this.mode === "offline" && this.sim) {
      if (this.sim.setMap(valid)) {
        this.rebuildMap(valid);
        this.snapshot = this.sim.getSnapshot();
        this.emitState(true);
      }
    } else {
      this.rebuildMap(valid);
      this.emitState(true);
    }
  }

  /** Create a private room waiting in lobby with live aerial map background! */
  startPrivateRoom(config: Partial<RoomConfig>, mapId: MapId = this.activeMapId, roomCode?: string) {
    this.audio.start();
    this.audio.setVolume(useUI.getState().settings.volume);
    this.net.close();
    this.clearDynamicMeshes();
    this.snapBuffer = [];
    this.pendingInputs = [];
    this.predDtAcc = 0;
    this.predKart = null;
    this.killFeed = [];
    this.smashedBanner = null;
    this.error = "";
    const me = this.meProfile();
    this.myId = me.id;
    this.mode = "offline";
    this.netStatus = "disconnected";
    this.roomCode = (roomCode || Math.random().toString(36).slice(2, 8)).toUpperCase();
    const cfg: RoomConfig = { ...DEFAULT_ROOM_CONFIG, ...config };
    this.rebuildMap(mapId);
    this.sim = new ArenaSim({ botsEnabled: cfg.bots, mapId: this.activeMapId, roomConfig: cfg });
    this.sim.addPlayer(me.id, me.name, me.livery, false);
    if (cfg.bots) this.sim.fillBots(Math.max(2, Math.min(6, cfg.maxPlayers)));
    // Stay in phase === "lobby" so user sees live 3D arena + Players panel + "Press Space to start round"!
    this.snapshot = this.sim.getSnapshot();
    this.syncLobbyVisibility();
    this.emitState(true);
  }

  startOffline(botsCount = 5, mapId: MapId = this.activeMapId) {
    this.audio.start();
    this.audio.setVolume(useUI.getState().settings.volume);
    this.net.close();
    this.clearDynamicMeshes();
    this.snapBuffer = [];
    this.pendingInputs = [];
    this.predDtAcc = 0;
    this.predKart = null;
    this.killFeed = [];
    this.smashedBanner = null;
    this.error = "";
    const me = this.meProfile();
    this.myId = me.id;
    this.mode = "offline";
    this.netStatus = "disconnected";
    this.roomCode = "LOCAL";
    this.rebuildMap(mapId);
    const target = Math.max(2, Math.min(6, botsCount + 1));
    this.sim = new ArenaSim({ botsEnabled: true, mapId: this.activeMapId });
    this.sim.addPlayer(me.id, me.name, me.livery, false);
    this.sim.fillBots(target);
    this.sim.startMatch();
    this.snapshot = this.sim.getSnapshot();
    this.syncLobbyVisibility();
    this.emitState(true);
  }

  startOnline(opts: { room: string; quick?: boolean; botsEnabled?: boolean; mapId?: MapId }): boolean {
    this.audio.start();
    this.audio.setVolume(useUI.getState().settings.volume);
    this.sim = null;
    this.clearDynamicMeshes();
    this.snapBuffer = [];
    this.pendingInputs = [];
    this.predDtAcc = 0;
    this.predKart = null;
    this.killFeed = [];
    this.smashedBanner = null;
    this.error = "";
    const me = this.meProfile();
    this.myId = me.id;
    this.mode = "online";
    this.roomCode = opts.room.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "QUICK1";
    this.snapshot = null;
    if (opts.mapId) this.rebuildMap(opts.mapId);
    this.syncLobbyVisibility();
    const ok = this.net.connect({
      room: this.roomCode,
      quick: opts.quick,
      bots: opts.botsEnabled,
      map: opts.mapId,
    });
    if (!ok) {
      this.mode = "idle";
      this.syncLobbyVisibility();
      this.emitState(true);
      return false;
    }
    this.emitState(true);
    return true;
  }

  setReady(ready: boolean) {
    if (this.mode === "online") this.net.sendReady(ready);
    else if (this.sim) this.sim.setReady(this.myId, ready);
  }

  setBotsEnabled(enabled: boolean) {
    if (this.mode === "online") this.net.sendSetBots(enabled);
    else if (this.sim) this.sim.setBotsEnabled(enabled, 6);
  }

  setRoomConfig(cfg: Partial<RoomConfig>) {
    if (this.mode === "online") {
      this.net.sendSetRoomConfig(cfg);
    } else if (this.sim) {
      this.sim.setRoomConfig(cfg);
      this.sim.setBotsEnabled(this.sim.botsEnabled, this.sim.roomConfig.maxPlayers);
      this.snapshot = this.sim.getSnapshot();
      this.emitState(true);
    }
  }

  startMatch() {
    if (this.mode === "online") this.net.sendStart();
    else if (this.sim) {
      this.killFeed = [];
      this.smashedBanner = null;
      this.sim.startMatch();
      this.snapshot = this.sim.getSnapshot();
      this.emitState(true);
    }
  }

  playAgain() {
    if (this.mode === "offline") {
      this.startOffline(5, this.activeMapId);
    } else if (this.mode === "online") {
      this.killFeed = [];
      this.smashedBanner = null;
      this.net.sendReady(true);
      this.net.sendStart();
    }
  }

  leaveRoom() {
    this.net.close();
    this.sim = null;
    this.mode = "idle";
    this.netStatus = "disconnected";
    this.roomCode = "";
    this.snapshot = null;
    this.snapBuffer = [];
    this.pendingInputs = [];
    this.predDtAcc = 0;
    this.predKart = null;
    this.killFeed = [];
    this.smashedBanner = null;
    this.error = "";
    this.scoreboardOpen = false;
    this.clearDynamicMeshes();
    this.input.stopRumble();
    this.syncLobbyVisibility();
    this.emitState(true);
  }

  toggleCam() {
    this.camMode = this.camMode === "chase" ? "overhead" : "chase";
    this.emitState(true);
  }

  setScoreboard(open: boolean) {
    this.scoreboardOpen = open;
    this.emitState(true);
  }

  setTouchThrottle(v: number) {
    this.touchThrottle = Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
  }

  setTouchSteer(w: number) {
    this.touchSteer = Math.max(-1, Math.min(1, Number.isFinite(w) ? w : 0));
  }

  setTouchFire(on: boolean) {
    if (on && !this.touchFire) this.triggerFire();
    this.touchFire = on;
  }

  setTouchBoost(on: boolean) {
    this.touchBoost = on;
  }

  private clearTouch() {
    this.touchThrottle = 0;
    this.touchSteer = 0;
    this.touchFire = false;
    this.touchBoost = false;
  }

  triggerFire() {
    this.audio.start();
    if (this.mode === "offline" && this.sim) {
      const evs = this.sim.fire(this.myId);
      if (evs.length) this.handleEvents(evs);
    } else if (this.mode === "online") {
      this.net.sendFire();
    }
  }

  private addTrauma(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  private handleEvents(events: BattleEvent[]) {
    const me = this.predKart ?? this.snapshot?.players.find((p) => p.id === this.myId);
    for (const ev of events) {
      const dist = me && ev.x !== undefined && ev.z !== undefined ? Math.hypot(ev.x - me.x, ev.z - me.z) : 99;
      if (ev.type === "fire") {
        // Trigger visible mounted weapon muzzle flash, recoil, spin & backblast puffs on ANY kart!
        if (ev.actorId && ev.item) {
          const kv = this.karts.get(ev.actorId);
          if (kv) {
            const fx = kv.weapons.triggerFire(ev.item);
            if (fx.backblast) {
              const bx = kv.x + fx.backblast.x * Math.cos(kv.yaw) + fx.backblast.z * Math.sin(kv.yaw);
              const bz = kv.z - fx.backblast.x * Math.sin(kv.yaw) + fx.backblast.z * Math.cos(kv.yaw);
              this.spawnExplosionPuffs(bx, kv.y + fx.backblast.y, bz, 5, 0.65, [0xfff8c2, 0xd1d5db, 0xff9f1c]);
            }
          }
        }
        if (ev.actorId === this.myId || dist < 18) {
          const sfx =
            ev.item === "machinegun" ? "mg"
            : ev.item === "cannonballs" ? "cannon"
            : ev.item === "nuke" ? "nuke"
            : ev.item === "snowball" ? "freeze"
            : ev.item === "spikes" ? "spikes"
            : ev.item === "invincible" ? "invincible"
            : ev.item === "fakeloot" ? "fakeloot"
            : "fire";
          this.audio.sfx(sfx);
        }
        if (ev.actorId === this.myId) {
          const dur = ev.item === "machinegun" ? 28 : ev.item === "nuke" ? 160 : 50;
          this.input.rumble({ duration: dur, strong: ev.item === "nuke" ? 0.7 : 0.3, weak: 0.55, priority: 2 });
        }
      } else if (ev.type === "pickup") {
        if (ev.actorId === this.myId) {
          this.audio.sfx(ev.item === "invincible" ? "invincible" : ev.item === "spikes" ? "spikes" : "pickup");
          this.addTrauma(0.12);
          this.input.rumble({ duration: 60, strong: 0.15, weak: 0.45, priority: 2 });
        }
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnExplosionPuffs(ev.x, ev.y ?? 0.6, ev.z, 5, 0.55, [0xfef08a, 0xff9900, 0x38bdf8]);
        }
      } else if (ev.type === "hit") {
        if (ev.targetId && ev.item) this.lastHitBy.set(ev.targetId, weaponLabel(ev.item));
        if (ev.targetId === this.myId) {
          this.audio.sfx("bump");
          this.addTrauma(0.38);
          const kv = this.karts.get(this.myId);
          if (kv) kv.hitFlash = 0.28;
          this.input.rumble({ duration: 140, strong: 0.7, weak: 0.6, priority: 4 });
        } else if (ev.targetId) {
          const kv = this.karts.get(ev.targetId);
          if (kv) kv.hitFlash = 0.22;
        }
      } else if (ev.type === "freeze") {
        if (ev.targetId) this.lastHitBy.set(ev.targetId, "Snowball");
        if (ev.targetId === this.myId || dist < 16) this.audio.sfx("freeze");
        if (ev.targetId === this.myId) {
          this.input.rumble({ duration: 150, strong: 0.3, weak: 0.75, priority: 4 });
        }
      } else if (ev.type === "shield_break") {
        if (ev.targetId === this.myId || dist < 14) this.audio.sfx("shield");
        if (ev.targetId === this.myId) {
          this.input.rumble({ duration: 110, strong: 0.45, weak: 0.75, priority: 4 });
        }
      } else if (ev.type === "nuke") {
        this.audio.sfx("nuke");
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnRing(ev.x, ev.z, ev.y ?? 0.2, 0xff5a00, 11.5, 0.75);
          this.spawnRing(ev.x, ev.z, (ev.y ?? 0.2) + 0.15, 0xffffff, 7.2, 0.45);
          this.spawnExplosionPuffs(ev.x, ev.y ?? 0.4, ev.z, 22, 2.2, [0xfff3b0, 0xffa500, 0xff4500, 0xfff8e7]);
        }
        this.addTrauma(dist < 18 ? 1.0 : 0.6);
        this.input.rumble({ duration: 360, strong: 1.0, weak: 0.85, priority: 5 });
      } else if (ev.type === "fakeloot_boom") {
        if (dist < 26) this.audio.sfx("fakeloot");
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnRing(ev.x, ev.z, ev.y ?? 0.2, 0xf43f5e, 4.2, 0.48);
          this.spawnExplosionPuffs(ev.x, ev.y ?? 0.4, ev.z, 12, 1.1, [0xfef08a, 0xf97316, 0xef4444]);
        }
        if (dist < 8) {
          this.addTrauma(0.55);
          this.input.rumble({ duration: 180, strong: 0.75, weak: 0.5, priority: 4 });
        }
      } else if (ev.type === "explosion") {
        if (dist < 28) this.audio.sfx("boom");
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnRing(ev.x, ev.z, ev.y ?? 0.16, 0xff7812, 3.8, 0.42);
          this.spawnExplosionPuffs(ev.x, ev.y ?? 0.35, ev.z, 10, 1.0, [0xfff066, 0xff8c00, 0xff4500, 0xfff3d0]);
        }
        if (dist < 12) {
          const k = 1 - dist / 12;
          this.addTrauma(0.68 * k);
          this.input.rumble({ duration: 160, strong: 0.65 * k, weak: 0.45 * k, priority: 4 });
        }
      } else if (ev.type === "emp") {
        if (dist < 24) this.audio.sfx("emp");
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnRing(ev.x, ev.z, ev.y ?? 0.16, 0x38f7ff, 5.8, 0.5);
          this.spawnExplosionPuffs(ev.x, ev.y ?? 0.35, ev.z, 8, 0.9, [0x38f7ff, 0xe0f2fe, 0x0ea5e9]);
        }
        if (ev.targetId === this.myId || dist < 6) {
          this.addTrauma(0.42);
          this.input.rumble({ duration: 180, strong: 0.5, weak: 0.8, priority: 4 });
        }
      } else if (ev.type === "boost_pad" || ev.type === "ramp_jump") {
        if (ev.actorId === this.myId) {
          this.audio.sfx("boost");
          this.input.rumble({ duration: 80, strong: 0.25, weak: 0.5, priority: 2, key: ev.type, cooldownMs: 250 });
        }
      } else if (ev.type === "oil_slip") {
        if (ev.actorId === this.myId) {
          this.input.rumble({ duration: 90, strong: 0.2, weak: 0.55, priority: 2, key: "oil", cooldownMs: 320 });
        }
      } else if (ev.type === "lava_burn" || ev.type === "bumper_hit") {
        if (ev.actorId === this.myId || ev.targetId === this.myId) {
          this.audio.sfx("bump");
          this.addTrauma(0.42);
          this.input.rumble({ duration: 160, strong: 0.75, weak: 0.55, priority: 4, key: ev.type, cooldownMs: 220 });
        }
      } else if (ev.type === "wall_bounce") {
        if (ev.actorId === this.myId) {
          this.input.rumble({ duration: 70, strong: 0.3, weak: 0.4, priority: 2, key: "wb", cooldownMs: 180 });
        }
      } else if (ev.type === "ko" || ev.type === "spikes_ko" || ev.type === "invincible_ko") {
        const verb = ev.type === "spikes_ko" ? "skewered" : ev.type === "invincible_ko" ? "smashed" : "KO'd";
        const killer = ev.actorName || "Bot";
        const text = `${killer} ${verb} ${ev.targetName || "Bot"}!`;
        this.killFeed = [{ id: ++this.feedSeq, text, at: this.time }, ...this.killFeed].slice(0, 4);

        // Start dramatic 1.2s KO tumble for target kart visual
        if (ev.targetId) {
          const kv = this.karts.get(ev.targetId);
          if (kv) {
            kv.tumbleT = 1.2;
            const ang = Math.random() * Math.PI * 2;
            kv.tumbleVx = Math.cos(ang) * 4.5;
            kv.tumbleVy = 9.5;
            kv.tumbleVz = Math.sin(ang) * 4.5;
            kv.tumbleRx = (Math.random() > 0.5 ? 1 : -1) * 9.5;
            kv.tumbleRz = (Math.random() - 0.5) * 11;
            this.spawnExplosionPuffs(kv.x, kv.y + 0.5, kv.z, 12, 1.15, [0xfff066, 0xff9900, 0xfff8e7]);
          }
        }

        if (ev.actorId === this.myId) {
          this.audio.sfx("ko");
          this.hitstopT = 0.045;
          this.addTrauma(0.5);
          this.input.rumblePattern([
            { delayMs: 0, opts: { duration: 90, strong: 0.45, weak: 0.7, priority: 5 } },
            { delayMs: 130, opts: { duration: 140, strong: 0.65, weak: 0.85, priority: 5 } },
          ]);
        } else if (ev.targetId === this.myId) {
          this.audio.sfx("boom");
          this.addTrauma(0.75);
          const weapon =
            ev.type === "spikes_ko" ? "Spikes"
            : ev.type === "invincible_ko" ? "Invincibility"
            : ev.item ? weaponLabel(ev.item)
            : this.lastHitBy.get(this.myId) || "Weapon";
          this.smashedBanner = { killer, weapon, until: Date.now() + 2600 };
          this.input.rumble({ duration: 240, strong: 0.9, weak: 0.6, priority: 5 });
        }
        this.emitState(true);
      } else if (ev.type === "end") {
        this.audio.sfx("success");
        this.emitState(true);
      }
    }
  }

  private spawnRing(x: number, z: number, y: number, color: number, maxScale: number, dur: number) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y + 0.14, z);
    mesh.scale.setScalar(0.3);
    this.scene.add(mesh);
    this.rings.push({ mesh, mat, age: 0, dur, maxScale });
  }

  private readInput(): KartInput {
    const s = useUI.getState().settings;
    const pads = navigator.getGamepads?.();
    const pad = pads
      ? Array.from(pads).find((p): p is Gamepad => !!p && p.connected && p.mapping === "standard") ??
        Array.from(pads).find((p): p is Gamepad => !!p && p.connected)
      : null;
    this.input.padConnected = !!pad;

    let padTh = 0;
    let padSt = 0;
    let padFire = false;
    let padBoost = false;
    if (pad && s.controlMode !== "keyboard") {
      const dz = s.stickDeadzone;
      const ly = pad.axes[1] ?? 0;
      padTh = Math.abs(ly) < dz ? 0 : -Math.sign(ly) * ((Math.abs(ly) - dz) / Math.max(0.001, 1 - dz));
      const rx = pad.axes[2] ?? 0;
      if (Math.abs(rx) >= dz) {
        const d = Math.sign(rx) * ((Math.abs(rx) - dz) / Math.max(0.001, 1 - dz));
        const curved = Math.sign(d) * Math.pow(Math.abs(d), 1.35) * s.steerSensitivity;
        padSt = -Math.max(-1, Math.min(1, s.invertSteer ? -curved : curved));
      }
      padFire = (pad.buttons[7]?.value ?? 0) > 0.35 || !!pad.buttons[0]?.pressed;
      padBoost = (pad.buttons[6]?.value ?? 0) > 0.35 || !!pad.buttons[1]?.pressed;
      const camPressed = !!pad.buttons[2]?.pressed;
      const hornPressed = !!pad.buttons[3]?.pressed;
      const pausePressed = !!pad.buttons[9]?.pressed;
      if (padFire && !this.padPrevFire) this.triggerFire();
      if (camPressed && !this.padPrevCam) this.toggleCam();
      if (hornPressed && !this.padPrevHorn) {
        this.audio.start();
        this.audio.sfx("horn");
        this.input.rumble({ duration: 180, strong: 0.25, weak: 0.5, priority: 2 });
      }
      if (pausePressed && !this.padPrevPause) this.onPause?.();
      this.padPrevFire = padFire;
      this.padPrevCam = camPressed;
      this.padPrevHorn = hornPressed;
      this.padPrevPause = pausePressed;
    } else {
      this.padPrevFire = this.padPrevCam = this.padPrevHorn = this.padPrevPause = false;
    }

    const kbTh = (this.keys.has("KeyW") || this.keys.has("ArrowUp") ? 1 : 0) - (this.keys.has("KeyS") || this.keys.has("ArrowDown") ? 1 : 0);
    const kbSt = (this.keys.has("KeyA") || this.keys.has("ArrowLeft") ? 1 : 0) - (this.keys.has("KeyD") || this.keys.has("ArrowRight") ? 1 : 0);
    const kbBoost = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");

    this.input.setTouchSteer(this.touchSteer);
    const throttle = Math.max(-1, Math.min(1, kbTh + padTh + this.touchThrottle));
    const steer = Math.max(-1, Math.min(1, kbSt + padSt + this.input.getShapedTouchSteer()));
    const boost = kbBoost || padBoost || this.touchBoost;
    return { throttle, steer, boost };
  }

  private getOrCreateKart(p: KartState): KartVisual {
    let kv = this.karts.get(p.id);
    if (kv) return kv;
    const rig = createKartRig(p.livery, this.textures);
    const weapons = createWeaponRig(this.weaponAssets);
    const root = new THREE.Group();
    const tiltGroup = new THREE.Group();
    const yawGroup = new THREE.Group();
    yawGroup.add(rig.root, weapons.group);
    tiltGroup.add(yawGroup);

    // Green sparkling spawn-shield bubble (sized for 1.72x battle rig!)
    const shieldGroup = new THREE.Group();
    shieldGroup.position.y = 0.66;
    const shieldDome = new THREE.Mesh(
      this.shieldGeo,
      new THREE.MeshBasicMaterial({ color: 0x38ff7a, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }),
    );
    shieldGroup.add(shieldDome);
    const spMat = new THREE.SpriteMaterial({ map: this.sparkleTex, color: 0xffffff, transparent: true, depthWrite: false });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = new THREE.Sprite(spMat);
      sp.scale.set(0.45, 0.45, 1);
      sp.position.set(Math.cos(a) * 1.44, ((i % 3) - 1) * 0.42, Math.sin(a) * 1.44);
      shieldGroup.add(sp);
    }
    shieldGroup.visible = false;

    const iceCube = new THREE.Mesh(
      this.iceCubeGeo,
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.48, depthWrite: false }),
    );
    iceCube.position.y = 0.72;
    iceCube.visible = false;

    const invAura = new THREE.Mesh(
      this.invAuraGeo,
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.36, depthWrite: false, side: THREE.DoubleSide }),
    );
    invAura.position.y = 0.66;
    invAura.visible = false;

    // Chunky orbiting spiked sea-mine balls (matching Smash Karts Screenshots #6 & #7!)
    const spikesGroup = new THREE.Group();
    spikesGroup.position.y = 0.68;
    const spikeBallGeo = new THREE.SphereGeometry(0.28, 10, 8);
    const spikeBallMat = new THREE.MeshStandardMaterial({ color: 0x1a1e28, roughness: 0.48, metalness: 0.55 });
    const miniSpikeGeo = new THREE.ConeGeometry(0.085, 0.34, 6);
    const miniSpikeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.32, metalness: 0.35 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const orb = new THREE.Group();
      orb.position.set(Math.cos(a) * 1.62, Math.sin(i * 1.8) * 0.14, Math.sin(a) * 1.62);
      const ball = new THREE.Mesh(spikeBallGeo, spikeBallMat);
      ball.castShadow = true;
      orb.add(ball);
      const dirs = [
        [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
      ];
      for (const [dx, dy, dz] of dirs) {
        const sp = new THREE.Mesh(miniSpikeGeo, miniSpikeMat);
        sp.position.set(dx * 0.28, dy * 0.28, dz * 0.28);
        if (dy < 0) sp.rotation.x = Math.PI;
        else if (dx > 0) sp.rotation.z = -Math.PI / 2;
        else if (dx < 0) sp.rotation.z = Math.PI / 2;
        else if (dz > 0) sp.rotation.x = Math.PI / 2;
        else if (dz < 0) sp.rotation.x = -Math.PI / 2;
        orb.add(sp);
      }
      spikesGroup.add(orb);
    }
    spikesGroup.visible = false;

    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 68;
    const labelTex = new THREE.CanvasTexture(canvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: false }));
    label.scale.set(2.55, 0.68, 1);
    label.position.set(0, 2.25, 0);

    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.position.y = 0.025;

    root.add(shadow, tiltGroup, shieldGroup, iceCube, invAura, spikesGroup, label);
    this.scene.add(root);
    kv = {
      rig, weapons, root, tiltGroup, shieldGroup, shieldDome, iceCube, invAura, spikesGroup, label, labelTex, labelKey: "", shadow,
      x: p.x, y: p.y ?? 0, z: p.z, yaw: p.yaw, livery: p.livery, lastItem: p.item, wheelSpin: 0, hitFlash: 0,
      roll: 0, squash: 1, wasGrounded: true, wasAlive: p.alive,
      tumbleT: 0, tumbleVx: 0, tumbleVy: 0, tumbleVz: 0, tumbleRx: 0, tumbleRz: 0,
      prevWheelLX: null, prevWheelLZ: null, prevWheelRX: null, prevWheelRZ: null,
    };
    this.karts.set(p.id, kv);
    return kv;
  }

  private clearDynamicMeshes() {
    for (const kv of this.karts.values()) {
      this.scene.remove(kv.root);
      kv.rig.dispose();
      kv.labelTex.dispose();
      (kv.label.material as THREE.SpriteMaterial).dispose();
      (kv.shieldDome.material as THREE.Material).dispose();
      (kv.iceCube.material as THREE.Material).dispose();
      (kv.invAura.material as THREE.Material).dispose();
    }
    this.karts.clear();
    for (const m of this.projMeshes.values()) this.scene.remove(m);
    this.projMeshes.clear();
    for (const m of this.mineMeshes.values()) this.scene.remove(m);
    this.mineMeshes.clear();
    for (const m of this.fakeCrateMeshes.values()) this.scene.remove(m);
    this.fakeCrateMeshes.clear();
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mat.dispose();
    }
    this.rings = [];
    for (const s of this.skids) s.visible = false;
    for (const p of this.puffs) { p.active = false; p.mesh.visible = false; }
    for (const c of this.confetti) { c.active = false; c.mesh.visible = false; }
    for (const st of this.speedStreaks) st.mesh.visible = false;
    this.lastHitBy.clear();
  }

  private getRenderState(): { snap: BattleSnapshot; gearTime: number; interpPlayers: Map<string, { x: number; y: number; z: number; yaw: number; speed: number }>; interpProj: Map<number, { x: number; y: number; z: number }> } | null {
    const latest = this.snapshot;
    if (!latest) return null;
    const interpPlayers = new Map<string, { x: number; y: number; z: number; yaw: number; speed: number }>();
    const interpProj = new Map<number, { x: number; y: number; z: number }>();

    if (this.mode !== "online" || this.snapBuffer.length < 2) {
      return { snap: latest, gearTime: latest.gearTime ?? this.time, interpPlayers, interpProj };
    }

    const renderTimeMs = Date.now() + this.net.serverOffsetMs - INTERP_DELAY_MS;
    let a = this.snapBuffer[0];
    let b = this.snapBuffer[this.snapBuffer.length - 1];

    if (renderTimeMs <= a.timeMs) {
      b = a;
    } else if (renderTimeMs >= b.timeMs) {
      const extrapS = Math.min(MAX_EXTRAP_MS, renderTimeMs - b.timeMs) / 1000;
      for (const pr of b.snap.projectiles) {
        interpProj.set(pr.id, { x: pr.x + pr.vx * extrapS, y: (pr.y ?? 0.5) + (pr.vy ?? 0) * extrapS, z: pr.z + pr.vz * extrapS });
      }
      return { snap: b.snap, gearTime: (b.snap.gearTime ?? 0) + extrapS, interpPlayers, interpProj };
    } else {
      for (let i = 0; i < this.snapBuffer.length - 1; i++) {
        if (this.snapBuffer[i].timeMs <= renderTimeMs && renderTimeMs <= this.snapBuffer[i + 1].timeMs) {
          a = this.snapBuffer[i];
          b = this.snapBuffer[i + 1];
          break;
        }
      }
    }

    const span = Math.max(1, b.timeMs - a.timeMs);
    const f = Math.max(0, Math.min(1, (renderTimeMs - a.timeMs) / span));
    const mapA = new Map(a.snap.players.map((p) => [p.id, p]));
    for (const pb of b.snap.players) {
      const pa = mapA.get(pb.id);
      if (pa && pa.alive && pb.alive && Math.hypot(pb.x - pa.x, pb.z - pa.z) < 8) {
        interpPlayers.set(pb.id, {
          x: pa.x + (pb.x - pa.x) * f,
          y: (pa.y ?? 0) + ((pb.y ?? 0) - (pa.y ?? 0)) * f,
          z: pa.z + (pb.z - pa.z) * f,
          yaw: pa.yaw + wrapAngle(pb.yaw - pa.yaw) * f,
          speed: pa.speed + (pb.speed - pa.speed) * f,
        });
      }
    }
    const projA = new Map(a.snap.projectiles.map((p) => [p.id, p]));
    for (const pb of b.snap.projectiles) {
      const pa = projA.get(pb.id);
      if (pa && Math.hypot(pb.x - pa.x, pb.z - pa.z) < 10) {
        interpProj.set(pb.id, {
          x: pa.x + (pb.x - pa.x) * f,
          y: (pa.y ?? 0.5) + ((pb.y ?? 0.5) - (pa.y ?? 0.5)) * f,
          z: pa.z + (pb.z - pa.z) * f,
        });
      }
    }
    const gt = (a.snap.gearTime ?? 0) + ((b.snap.gearTime ?? 0) - (a.snap.gearTime ?? 0)) * f;
    return { snap: b.snap, gearTime: gt, interpPlayers, interpProj };
  }

  private syncVisuals(dt: number, localInp: KartInput) {
    // Animate bespoke environment landmarks (windmills, wall cogs, banners, steam, lava geysers)
    updateEnvironmentAnimations(this.builtEnv, dt, this.time);

    // Animate ambient embers / snowflakes
    for (const ap of this.ambientParticles) {
      ap.mesh.position.x += (ap.vx + Math.sin(this.time + ap.phase) * 0.4) * dt;
      ap.mesh.position.y += ap.vy * dt;
      ap.mesh.position.z += ap.vz * dt;
      if (ap.vy > 0 && ap.mesh.position.y > 16) ap.mesh.position.y = 0.2;
      if (ap.vy < 0 && ap.mesh.position.y < 0.2) ap.mesh.position.y = ap.baseY;
    }

    const rs = this.getRenderState();
    if (!rs) return;
    const { snap, gearTime, interpPlayers, interpProj } = rs;

    for (const gr of this.gearMeshes) {
      gr.mesh.rotation.y = -(gr.omega * gearTime + gr.phase);
    }

    const liveIds = new Set<string>();
    const errDecay = Math.exp(-14 * dt);
    this.errX *= errDecay;
    this.errY *= errDecay;
    this.errZ *= errDecay;
    this.trailCd = Math.max(0, this.trailCd - dt);
    this.exhaustPuffCd = Math.max(0, this.exhaustPuffCd - dt);
    const doExhaustPuff = this.exhaustPuffCd <= 0;
    if (doExhaustPuff) this.exhaustPuffCd = 0.065;

    for (const p of snap.players) {
      liveIds.add(p.id);
      const kv = this.getOrCreateKart(p);
      if (kv.livery !== p.livery) {
        kv.livery = p.livery;
        kv.rig.setLivery(p.livery);
      }

      // Dramatic 1.2s KO tumble animation
      if (!p.alive) {
        if (kv.wasAlive && kv.tumbleT <= 0) {
          kv.tumbleT = 1.2;
          kv.tumbleVy = 8.5;
          kv.tumbleRx = 9;
          kv.tumbleRz = 6;
        }
        kv.wasAlive = false;
        if (kv.tumbleT > 0) {
          kv.tumbleT -= dt;
          kv.root.visible = true;
          kv.x += kv.tumbleVx * dt;
          kv.y = Math.max(0.2, kv.y + kv.tumbleVy * dt);
          kv.z += kv.tumbleVz * dt;
          kv.tumbleVy -= 22 * dt;
          kv.root.position.set(kv.x, kv.y, kv.z);
          kv.tiltGroup.rotation.x += kv.tumbleRx * dt;
          kv.tiltGroup.rotation.z += kv.tumbleRz * dt;
          kv.label.visible = false;
          kv.shieldGroup.visible = false;
          kv.rig.setFlameState(0, false, false, this.time);
          kv.weapons.sync(null, 0, dt, this.time);
          if (Math.random() < dt * 12) {
            this.spawnPuff(kv.x, kv.y + 0.4, kv.z, 0xffe066, 0.42, 1.15, 0.4, 0, 1.4, 0);
          }
        } else {
          kv.root.visible = false;
        }
        continue;
      }

      // Respawn reset
      if (!kv.wasAlive) {
        kv.wasAlive = true;
        kv.tumbleT = 0;
        kv.tiltGroup.rotation.set(0, 0, 0);
      }
      kv.root.visible = true;

      if (p.id === this.myId && this.mode === "online" && this.predKart && this.predKart.alive) {
        kv.x = this.predKart.x + this.errX;
        kv.y = this.predKart.y + this.errY;
        kv.z = this.predKart.z + this.errZ;
        kv.yaw = this.predKart.yaw;
      } else {
        const ip = interpPlayers.get(p.id);
        if (ip) {
          kv.x = ip.x;
          kv.y = ip.y;
          kv.z = ip.z;
          kv.yaw = ip.yaw;
        } else {
          const alpha = Math.min(1, dt * 16);
          if (Math.hypot(p.x - kv.x, p.z - kv.z) > 6) {
            kv.x = p.x; kv.y = p.y ?? 0; kv.z = p.z; kv.yaw = p.yaw;
          } else {
            kv.x += (p.x - kv.x) * alpha;
            kv.y += ((p.y ?? 0) - kv.y) * alpha;
            kv.z += (p.z - kv.z) * alpha;
            kv.yaw += wrapAngle(p.yaw - kv.yaw) * alpha;
          }
        }
      }

      // Punchy drift roll & landing squash-and-stretch
      const targetRoll = p.id === this.myId ? -localInp.steer * 0.19 * Math.min(1, Math.abs(p.speed) / 5) : 0;
      kv.roll += (targetRoll - kv.roll) * Math.min(1, dt * 13);
      if (!kv.wasGrounded && p.grounded) kv.squash = 0.76;
      kv.wasGrounded = !!p.grounded;
      kv.squash += (1 - kv.squash) * Math.min(1, dt * 14);

      kv.root.position.set(kv.x, kv.y, kv.z);
      kv.tiltGroup.rotation.set(0, 0, kv.roll);
      kv.tiltGroup.scale.set(1 + (1 - kv.squash) * 0.35, kv.squash, 1 + (1 - kv.squash) * 0.35);
      const yawGroup = kv.tiltGroup.children[0] as THREE.Group;
      yawGroup.rotation.y = kv.yaw;

      kv.wheelSpin += (p.speed * dt) / (0.165 * KART_VISUAL_SCALE);
      for (const w of kv.rig.wheelSpins) w.rotation.x = kv.wheelSpin;
      kv.rig.lidarSpin.rotation.y += dt * 16;
      kv.rig.setSteer(p.id === this.myId ? localInp.steer : 0);

      // Sync visible mounted 3D weapon directly to p.item & p.ammo!
      kv.lastItem = p.item;
      kv.weapons.sync(p.item, p.ammo, dt, this.time);

      // Reactive layered exhaust flames (throttle, boost, turbo, invincible)
      const isInv = (p.invincibleTimer ?? 0) > 0;
      const isTurbo = p.turboTimer > 0 || (p.id === this.myId && !!localInp.boost && Math.abs(p.speed) > 2);
      const spdFrac = Math.min(1, Math.abs(p.speed) / 11.5);
      const flameInt = isInv ? 1.55 : isTurbo ? 1.45 : spdFrac > 0.2 ? 0.5 + spdFrac * 0.6 : 0;
      kv.rig.setFlameState(flameInt, isTurbo, isInv, this.time);

      // Exhaust smoke puffs behind twin angled pipes when moving fast or boosting!
      if (doExhaustPuff && (isTurbo || isInv || spdFrac > 0.45)) {
        const bx = kv.x - Math.sin(kv.yaw) * 1.15;
        const bz = kv.z - Math.cos(kv.yaw) * 1.15;
        const rx = Math.cos(kv.yaw) * 0.4;
        const rz = -Math.sin(kv.yaw) * 0.4;
        const puffCol = isInv ? 0xfde047 : isTurbo ? 0x38bdf8 : 0xe5e7eb;
        this.spawnPuff(bx + rx, kv.y + 0.52, bz + rz, puffCol, 0.22, isTurbo ? 0.72 : 0.52, 0.28, 0, 0.85, 0);
        this.spawnPuff(bx - rx, kv.y + 0.52, bz - rz, puffCol, 0.22, isTurbo ? 0.72 : 0.52, 0.28, 0, 0.85, 0);
      }

      // Continuous wide tire drift skid ribbons & blue-grey drift smoke puffs (Screenshot #3!)
      if (p.id === this.myId) {
        const drifting = p.alive && p.grounded && Math.abs(p.speed) > 4.0 && (Math.abs(localInp.steer) > 0.32 || (p.oilTimer ?? 0) > 0);
        if (drifting) {
          this.stampSkid(kv, kv.x, kv.y, kv.z, kv.yaw);
          if (doExhaustPuff) {
            const dx = kv.x - Math.sin(kv.yaw) * 0.86;
            const dz = kv.z - Math.cos(kv.yaw) * 0.86;
            const rx = Math.cos(kv.yaw) * 0.48;
            const rz = -Math.sin(kv.yaw) * 0.48;
            this.spawnPuff(dx + rx, kv.y + 0.16, dz + rz, 0x9cb4cf, 0.28, 0.88, 0.45, 0, 0.85, 0);
            this.spawnPuff(dx - rx, kv.y + 0.16, dz - rz, 0x9cb4cf, 0.28, 0.88, 0.45, 0, 0.85, 0);
          }
        } else {
          this.clearSkidTrail(kv);
        }
      }

      kv.shieldGroup.visible = p.shieldTimer > 0 && !isInv;
      if (kv.shieldGroup.visible) {
        kv.shieldGroup.rotation.y += dt * 2.8;
        kv.shieldDome.scale.setScalar(1 + Math.sin(this.time * 8) * 0.04);
      }
      kv.iceCube.visible = (p.freezeTimer ?? 0) > 0;
      kv.invAura.visible = isInv;
      if (kv.invAura.visible) {
        (kv.invAura.material as THREE.MeshBasicMaterial).color.setHSL((this.time * 2.5) % 1, 1, 0.6);
        kv.invAura.scale.setScalar(1 + Math.sin(this.time * 16) * 0.08);
      }
      kv.spikesGroup.visible = (p.spikesTimer ?? 0) > 0;
      if (kv.spikesGroup.visible) kv.spikesGroup.rotation.y += dt * 8.2;

      if (kv.hitFlash > 0) kv.hitFlash = Math.max(0, kv.hitFlash - dt);
      kv.rig.ringMat.color.setHex(
        kv.hitFlash > 0 ? 0xff2244
        : isInv ? 0xfde047
        : (p.freezeTimer ?? 0) > 0 ? 0x7dd3fc
        : p.shieldTimer > 0 ? 0x38ff7a
        : p.turboTimer > 0 ? 0xfbbf24
        : p.stunTimer > 0 ? 0x818cf8
        : p.livery,
      );

      const showLabel = p.id !== this.myId || this.camMode === "overhead";
      kv.label.visible = showLabel;
      if (showLabel) {
        const key = `${p.name}|${Math.round(p.hp)}|${p.bot}`;
        if (key !== kv.labelKey) {
          kv.labelKey = key;
          drawLabelCanvas(kv.labelTex.image as HTMLCanvasElement, p.name, p.hp, p.maxHp, p.bot);
          kv.labelTex.needsUpdate = true;
        }
      }
    }
    for (const [id, kv] of this.karts) {
      if (!liveIds.has(id)) {
        this.scene.remove(kv.root);
        kv.rig.dispose();
        kv.labelTex.dispose();
        (kv.label.material as THREE.SpriteMaterial).dispose();
        (kv.shieldDome.material as THREE.Material).dispose();
        (kv.iceCube.material as THREE.Material).dispose();
        (kv.invAura.material as THREE.Material).dispose();
        this.karts.delete(id);
      }
    }

    // Crates
    snap.crates.forEach((c, i) => {
      const m = this.crates[i];
      if (!m) return;
      m.visible = c.active;
      if (c.active) {
        m.position.y = (c.y ?? 0) + 0.78 + Math.sin(this.time * 3 + i) * 0.16;
        m.rotation.y += dt * 2.0;
      }
    });

    // Fake decoy crates
    const fakeIds = new Set<number>();
    for (const fc of snap.fakeCrates ?? []) {
      fakeIds.add(fc.id);
      let m = this.fakeCrateMeshes.get(fc.id);
      if (!m) {
        m = new THREE.Mesh(this.crateGeo, this.fakeCrateMat);
        this.scene.add(m);
        this.fakeCrateMeshes.set(fc.id, m);
      }
      m.position.set(
        fc.x + Math.sin(this.time * 24 + fc.id) * 0.035,
        (fc.y ?? 0) + 0.78 + Math.sin(this.time * 3.4 + fc.id) * 0.16,
        fc.z + Math.cos(this.time * 22 + fc.id) * 0.035,
      );
      m.rotation.y += dt * 2.2;
    }
    for (const [id, m] of this.fakeCrateMeshes) {
      if (!fakeIds.has(id)) {
        this.scene.remove(m);
        this.fakeCrateMeshes.delete(id);
      }
    }

    this.boostPads.forEach((m, i) => { m.rotation.z = Math.sin(this.time * 2.4 + i) * 0.05; });

    // Oversized multi-part flying projectiles + dense smoke/frost trails
    const projIds = new Set<number>();
    const spawnTrail = this.trailCd <= 0;
    if (spawnTrail) this.trailCd = 0.032;
    for (const pr of snap.projectiles) {
      projIds.add(pr.id);
      let m = this.projMeshes.get(pr.id);
      if (!m) {
        m = buildProjectileMesh(pr.kind, this.weaponAssets);
        this.scene.add(m);
        this.projMeshes.set(pr.id, m);
      }
      const ip = interpProj.get(pr.id);
      const px = ip ? ip.x : pr.x;
      const py = ip ? ip.y : (pr.y ?? 0.72);
      const pz = ip ? ip.z : pr.z;
      m.position.set(px, py + 0.16, pz);
      m.rotation.y = Math.atan2(pr.vx, pr.vz);
      if (pr.kind === "grenuke") m.rotation.x += dt * 10;
      if (pr.kind === "snowball") m.rotation.z += dt * 7;
      if (spawnTrail) {
        if (pr.kind === "rocket" || pr.kind === "nuke" || pr.kind === "grenuke") {
          this.spawnPuff(
            px,
            py + 0.16,
            pz,
            pr.kind === "nuke" ? 0xff7b00 : pr.kind === "grenuke" ? 0xa3e635 : 0xffe8c2,
            pr.kind === "nuke" ? 0.55 : 0.34,
            pr.kind === "nuke" ? 1.55 : 0.92,
            0.38,
            0,
            0.9,
            0,
          );
        } else if (pr.kind === "cannonball") {
          this.spawnPuff(px, py + 0.16, pz, 0x9ca3af, 0.24, 0.66, 0.3, 0, 0.6, 0);
        } else if (pr.kind === "snowball") {
          this.spawnPuff(px, py + 0.16, pz, 0xe0f2fe, 0.22, 0.58, 0.25, 0, 0.3, 0);
        }
      }
    }
    for (const [id, m] of this.projMeshes) {
      if (!projIds.has(id)) {
        this.scene.remove(m);
        this.projMeshes.delete(id);
      }
    }

    // Chunky red-ringed mines (Reference 3)
    const mineIds = new Set<number>();
    for (const mn of snap.mines) {
      mineIds.add(mn.id);
      let g = this.mineMeshes.get(mn.id);
      if (!g) {
        g = buildMineMesh(this.weaponAssets);
        this.scene.add(g);
        this.mineMeshes.set(mn.id, g);
      }
      g.position.set(mn.x, mn.y ?? 0, mn.z);
      const led = g.children[2] as THREE.Mesh;
      const blink = mn.armIn > 0 ? Math.sin(this.time * 6) > 0 : Math.sin(this.time * 18) > 0;
      (led.material as THREE.MeshBasicMaterial).color.setHex(blink ? 0xff2244 : 0x450a0a);
    }
    for (const [id, g] of this.mineMeshes) {
      if (!mineIds.has(id)) {
        this.scene.remove(g);
        ((g.children[2] as THREE.Mesh).material as THREE.Material).dispose();
        this.mineMeshes.delete(id);
      }
    }

    // Step VFX pools (zero allocations!)
    for (const p of this.puffs) {
      if (!p.active) continue;
      p.age += dt;
      const t = p.age / p.dur;
      if (t >= 1) { p.active = false; p.mesh.visible = false; continue; }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vx *= 0.94; p.vz *= 0.94;
      p.mesh.scale.setScalar(p.s0 + (p.s1 - p.s0) * t);
      p.mat.opacity = 0.92 * (1 - t);
    }
    for (const c of this.confetti) {
      if (!c.active) continue;
      c.age += dt;
      const t = c.age / c.dur;
      if (t >= 1) { c.active = false; c.mesh.visible = false; continue; }
      c.mesh.position.x += c.vx * dt;
      c.mesh.position.y += c.vy * dt;
      c.mesh.position.z += c.vz * dt;
      c.vy -= 18 * dt;
      c.mesh.rotation.x += c.rx * dt;
      c.mesh.rotation.y += c.ry * dt;
      c.mat.opacity = 1 - t;
    }
    this.rings = this.rings.filter((r) => {
      r.age += dt;
      const t = r.age / r.dur;
      if (t >= 1) { this.scene.remove(r.mesh); r.mat.dispose(); return false; }
      r.mesh.scale.setScalar(0.3 + t * r.maxScale);
      r.mat.opacity = 0.9 * (1 - t);
      return true;
    });
  }

  private updateCamera(dt: number, localInp: KartInput) {
    const me = this.predKart ?? this.snapshot?.players.find((p) => p.id === this.myId);
    const kv = this.karts.get(this.myId);
    const desired = new THREE.Vector3();
    const look = new THREE.Vector3();
    let targetFov = 72;
    let streakStrength = 0;

    if (this.mode === "idle") {
      desired.set(0, 1.95 + Math.sin(this.time * 1.4) * 0.07, 5.15);
      look.set(0, 0.72, 0);
      this.lobbyRig.root.rotation.y += dt * 0.65;
      this.lobbyRig.lidarSpin.rotation.y += dt * 12;
      this.lobbyRig.setFlameState(0, false, false, this.time);
      const curLiv = this.meProfile().livery;
      if (curLiv !== this.lobbyLivery) {
        this.lobbyLivery = curLiv;
        this.lobbyRig.setLivery(curLiv);
      }
    } else if (!me || this.snapshot?.phase === "lobby") {
      const a = this.time * 0.25;
      const r = this.map.half * 0.88;
      desired.set(Math.sin(a) * r, 16, Math.cos(a) * r);
      look.set(0, 1.5, 0);
    } else if (this.camMode === "overhead") {
      const x = kv ? kv.x : me.x;
      const y = kv ? kv.y : me.y ?? 0;
      const z = kv ? kv.z : me.z;
      desired.set(x, y + 25, z - 8);
      look.set(x, y + 0.5, z);
    } else {
      const x = kv ? kv.x : me.x;
      const y = kv ? kv.y : me.y ?? 0;
      const z = kv ? kv.z : me.z;
      const yaw = kv ? kv.yaw : me.yaw;
      const underBridge = this.map.platforms.some(
        (pl) => Math.abs(x - pl.x) <= pl.hw + 0.8 && Math.abs(z - pl.z) <= pl.hd + 0.8 && y < pl.y - 0.9,
      );
      const absSpd = Math.abs(me.speed);
      const isBoost = me.turboTimer > 0 || (me.invincibleTimer ?? 0) > 0 || (localInp.boost && absSpd > 3.5);
      // Authentic Smash Karts chase framing (Screenshots #1-#8!): crisp speed + wide forward sightline
      targetFov = isBoost ? 84 : 70 + Math.min(7, Math.max(0, (absSpd - 8) * 1.0));
      const dist = underBridge ? 3.8 : isBoost ? 5.3 : 4.9;
      const camH = underBridge ? 1.48 : isBoost ? 2.22 : 2.35;
      let dx = x - Math.sin(yaw) * dist;
      let dy = y + camH;
      let dz = z - Math.cos(yaw) * dist;
      // Anti-occlusion: lift chase camera smoothly above any cover box behind the kart!
      for (const b of this.map.boxes) {
        const yMin = b.yMin ?? 0;
        const yMax = yMin + b.h;
        if (Math.abs(dx - b.x) <= b.hw + 0.55 && Math.abs(dz - b.z) <= b.hd + 0.55 && dy >= yMin - 0.3 && dy <= yMax + 0.85) {
          dy = Math.max(dy, yMax + 1.15);
        }
      }
      desired.set(dx, dy, dz);
      look.set(x + Math.sin(yaw) * 4.8, y + 0.85, z + Math.cos(yaw) * 4.8);
      streakStrength = isBoost ? 0.95 : Math.max(0, Math.min(0.6, (absSpd - 12.5) / 8));
    }

    // Animate camera-local 3D speed streaks at high speed / boost
    for (const st of this.speedStreaks) {
      if (streakStrength <= 0.04) {
        st.mesh.visible = false;
        continue;
      }
      st.mesh.visible = true;
      st.z += st.speed * (0.7 + streakStrength * 0.9) * dt;
      if (st.z > -0.6) st.z = -5.8 - Math.random() * 1.5;
      const r = st.radius * (1 + (st.z + 5.8) * 0.04);
      st.mesh.position.set(Math.cos(st.angle) * r, Math.sin(st.angle) * r * 0.65, st.z);
      st.mesh.scale.set(1, st.len * (0.8 + streakStrength * 0.9), 1);
      st.mat.opacity = streakStrength * 0.42;
    }

    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }

    const k = 1 - Math.exp(-dt * (this.mode === "idle" ? 6 : 10));
    this.camPos.lerp(desired, k);
    this.camLook.lerp(look, 1 - Math.exp(-dt * 14));
    this.camera.position.copy(this.camPos);

    // Trauma-squared screenshake
    if (this.trauma > 0.004) {
      const shake = this.trauma * this.trauma * 0.72;
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.7;
      this.trauma = Math.max(0, this.trauma - dt * 2.1);
    }
    this.camera.lookAt(this.camLook);
    // Keep directional sun shadow frustum centered near active action for crisp shadows everywhere
    if (this.mode !== "idle" && me) {
      this.sunLight.position.set(me.x + 26, 46, me.z + 20);
      this.sunLight.target.position.set(me.x, 0, me.z);
    } else {
      this.sunLight.position.set(16, 30, 14);
      this.sunLight.target.position.set(0, 0, 0);
    }
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const real = (now - this.last) / 1000;
    const dt = Math.min(0.1, Math.max(0.001, real));
    this.last = now;
    this.time += dt;

    // Brief visual hitstop on local KO (does not pause online sim!)
    if (this.hitstopT > 0) {
      this.hitstopT = Math.max(0, this.hitstopT - dt);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const inp = this.readInput();
    // Single-tap autoFire runs via sub-tick accumulator in ArenaSim.step() for MG/Bullets/Snowball/Mines.
    // Holding fire smoothly repeats non-auto weapons (Rockets/Cannonballs/Fake Loot) without spamming autoFireItem.
    const fireHeld = this.keys.has("Space") || this.keys.has("Enter") || this.keys.has("KeyE") || this.touchFire || this.padPrevFire;
    if (this.onlineFireCd > 0) this.onlineFireCd = Math.max(0, this.onlineFireCd - dt);
    if (this.mode === "offline" && this.sim) {
      this.sim.setInput(this.myId, inp);
      this.acc += dt;
      let steps = 0;
      while (this.acc >= FIXED_DT && steps < 5) {
        if (fireHeld && this.sim.phase === "playing") {
          const meSnap = this.snapshot?.players.find((p) => p.id === this.myId);
          if (!meSnap || (meSnap.item && meSnap.ammo > 0 && meSnap.autoFireItem !== meSnap.item)) {
            const fevs = this.sim.fire(this.myId);
            if (fevs.length) this.handleEvents(fevs);
          }
        }
        const evs = this.sim.step(FIXED_DT);
        if (evs.length) this.handleEvents(evs);
        this.acc -= FIXED_DT;
        steps++;
      }
      this.snapshot = this.sim.getSnapshot();
    } else if (this.mode === "online" && this.snapshot?.phase === "playing") {
      if (fireHeld && this.onlineFireCd <= 0) {
        const me = this.predKart ?? this.snapshot.players.find((p) => p.id === this.myId);
        if (me && me.item && me.ammo > 0 && me.autoFireItem !== me.item) {
          this.onlineFireCd = 0.11;
          this.net.sendFire();
        }
      }
      this.predDtAcc += dt;
      const seq = this.net.sendInput(inp);
      if (this.predKart && this.predKart.alive) {
        const modScale = this.snapshot.roomConfig?.modifiers === "fast" ? 1.25 : 1;
        const gravScale = this.snapshot.roomConfig?.modifiers === "low_grav" ? 0.48 : 1;
        stepSingleKart(this.predKart, inp, dt, this.map, this.snapshot.gearTime ?? this.time, modScale, gravScale);
        if (seq !== null) {
          this.pendingInputs.push({ seq, dt: Math.min(0.1, this.predDtAcc), input: inp });
          this.predDtAcc = 0;
          if (this.pendingInputs.length > 60) this.pendingInputs.shift();
        }
      }
    }

    if (this.mode !== "idle") this.syncVisuals(dt, inp);
    this.updateCamera(dt, inp);
    this.renderer.render(this.scene, this.camera);

    this.frames++;
    this.fpsT += real;
    if (this.fpsT >= 0.5) {
      this.fps = this.frames / this.fpsT;
      this.frames = 0;
      this.fpsT = 0;
    }

    this.hudEmitWindowT += real;
    if (this.hudEmitWindowT >= 1.0) {
      this.hudEmitHz = this.hudEmitCount / this.hudEmitWindowT;
      this.hudEmitCount = 0;
      this.hudEmitWindowT = 0;
    }

    const prevFeedLen = this.killFeed.length;
    this.killFeed = this.killFeed.filter((k) => this.time - k.at < 5.5);

    const me = this.snapshot?.players.find((p) => p.id === this.myId);
    const discrete =
      this.mode !== this.lastEmitMode ||
      this.netStatus !== this.lastEmitNet ||
      (this.snapshot?.phase ?? "") !== this.lastEmitPhase ||
      this.activeMapId !== this.lastEmitMap ||
      (me?.item ?? "") !== this.lastEmitItem ||
      (me?.ammo ?? -1) !== this.lastEmitAmmo ||
      this.killFeed.length !== prevFeedLen;

    this.emitState(discrete);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.net.close();
    this.clearDynamicMeshes();
    if (this.builtEnv) {
      for (const g of this.builtEnv.disposables.geos) g.dispose();
      for (const m of this.builtEnv.disposables.mats) m.dispose();
      for (const t of this.builtEnv.disposables.textures) t.dispose();
      this.builtEnv = null;
    }
    disposeGroup(this.mapGroup);
    this.lobbyRig.dispose();
    disposeGroup(this.lobbyGroup);
    this.mapFloorTex?.dispose();
    this.mapRampTex?.dispose();
    this.lobbyFloorTex.dispose();
    this.skyTex?.dispose();
    this.skyMat.dispose();
    this.toonGrad.dispose();
    this.input.dispose();
    this.audio.dispose();
    for (const fn of this.cleanup) fn();
    this.cleanup = [];
    this.weaponAssets.dispose();
    this.textures.dispose();
    this.speedStreakGeo.dispose();
    for (const st of this.speedStreaks) st.mat.dispose();
    this.shadowGeo.dispose(); this.shadowMat.dispose();
    this.shieldGeo.dispose(); this.iceCubeGeo.dispose(); this.invAuraGeo.dispose();
    this.spikeConeGeo.dispose(); this.spikeMat.dispose();
    this.ringGeo.dispose(); this.skidGeo.dispose(); this.skidMat.dispose();
    this.puffGeo.dispose(); this.confettiGeo.dispose();
    this.crateGeo.dispose(); this.crateMat.dispose(); this.fakeCrateMat.dispose();
    this.crateTex.dispose(); this.fakeCrateTex.dispose();
    this.padTex.dispose(); this.sparkleTex.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    if ((window as unknown as { cocoArena?: ArenaEngine }).cocoArena === this) {
      delete (window as unknown as { cocoArena?: ArenaEngine }).cocoArena;
    }
  }
}
