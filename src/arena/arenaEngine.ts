import * as THREE from "three";
import { AudioSystem } from "../engine/audio";
import { Input } from "../engine/input";
import { authClient } from "../engine/leaderboard";
import { useUI } from "../engine/store";
import { buildRobot, type RobotModel, WHEEL_R } from "../robot/model";
import { BattleNet, type BattleNetStatus } from "./battleNet";
import {
  ArenaSim,
  getMap,
  stepSingleKart,
  type BattleEvent,
  type BattleSnapshot,
  type KartInput,
  type KartState,
  type MapDef,
  type MapId,
  type ProjectileKind,
} from "./shared";

export interface KillFeedEntry {
  id: number;
  text: string;
  at: number;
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
  error: string;
  camMode: "chase" | "overhead";
  scoreboardOpen: boolean;
  padConnected: boolean;
  fps: number;
}

interface KartVisual {
  model: RobotModel;
  root: THREE.Group;
  shield: THREE.Mesh;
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
  wheelSpin: number;
  hitFlash: number;
}

interface FxRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  dur: number;
  maxScale: number;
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
  floorBg: string;
  tileA: string;
  tileB: string;
  gridA: string;
  gridB: string;
  wallColor: number;
  stripA: number;
  stripB: number;
  boxColor: number;
  boxEmissive: number;
  platColor: number;
  platTrim: number;
  hemiSky: number;
  hemiGround: number;
  sunColor: number;
  sunInt: number;
}

const FIXED_DT = 1 / 60;
const INTERP_DELAY_MS = 100;
const MAX_SNAPSHOTS = 12;
const HUD_EMIT_MS = 100; // <= 10 Hz during active match
const MAX_EXTRAP_MS = 80;

const MAP_THEMES: Record<MapId, MapTheme> = {
  standard: {
    floorBg: "#0b1020", tileA: "rgba(255,255,255,0.02)", tileB: "rgba(0,0,0,0.08)",
    gridA: "rgba(56,220,255,0.18)", gridB: "rgba(227,38,143,0.12)",
    wallColor: 0x161b2e, stripA: 0xe3268f, stripB: 0x22d3ee,
    boxColor: 0x2b3556, boxEmissive: 0x0e1528, platColor: 0x24304d, platTrim: 0x22d3ee,
    hemiSky: 0xc8dcff, hemiGround: 0x1a1030, sunColor: 0xffffff, sunInt: 1.5,
  },
  graveyard: {
    floorBg: "#131c1e", tileA: "rgba(110,160,150,0.05)", tileB: "rgba(0,0,0,0.12)",
    gridA: "rgba(74,222,128,0.12)", gridB: "rgba(148,163,184,0.09)",
    wallColor: 0x1e2529, stripA: 0x4ade80, stripB: 0x64748b,
    boxColor: 0x374151, boxEmissive: 0x0b1615, platColor: 0x2b3438, platTrim: 0x4ade80,
    hemiSky: 0x99d5c9, hemiGround: 0x11181c, sunColor: 0xcbe8e0, sunInt: 1.05,
  },
  sky: {
    floorBg: "#2563a8", tileA: "rgba(255,255,255,0.08)", tileB: "rgba(15,45,95,0.08)",
    gridA: "rgba(255,255,255,0.22)", gridB: "rgba(125,211,252,0.18)",
    wallColor: 0xdbeafe, stripA: 0x38bdf8, stripB: 0xf472b6,
    boxColor: 0x60a5fa, boxEmissive: 0x1e3a8a, platColor: 0xe0f2fe, platTrim: 0x0ea5e9,
    hemiSky: 0xf0f9ff, hemiGround: 0x38bdf8, sunColor: 0xfff8e7, sunInt: 1.9,
  },
  desert: {
    floorBg: "#b07d44", tileA: "rgba(255,235,190,0.12)", tileB: "rgba(120,70,25,0.1)",
    gridA: "rgba(251,191,36,0.2)", gridB: "rgba(146,64,14,0.12)",
    wallColor: 0x7c4a21, stripA: 0xf59e0b, stripB: 0xfcd34d,
    boxColor: 0x9a5e2c, boxEmissive: 0x3b1f0b, platColor: 0xc28d52, platTrim: 0xf59e0b,
    hemiSky: 0xffedd5, hemiGround: 0x78350f, sunColor: 0xfff3d0, sunInt: 2.0,
  },
  snow: {
    floorBg: "#b9d8ee", tileA: "rgba(255,255,255,0.2)", tileB: "rgba(100,150,200,0.08)",
    gridA: "rgba(56,189,248,0.24)", gridB: "rgba(255,255,255,0.28)",
    wallColor: 0xdbeafe, stripA: 0xef4444, stripB: 0x38bdf8,
    boxColor: 0xb91c1c, boxEmissive: 0x450a0a, platColor: 0xe0f2fe, platTrim: 0x7dd3fc,
    hemiSky: 0xf8fafc, hemiGround: 0x93c5fd, sunColor: 0xffffff, sunInt: 1.85,
  },
  lava: {
    floorBg: "#1b1416", tileA: "rgba(255,90,20,0.06)", tileB: "rgba(0,0,0,0.15)",
    gridA: "rgba(249,115,22,0.22)", gridB: "rgba(239,68,68,0.14)",
    wallColor: 0x261a1c, stripA: 0xf97316, stripB: 0xef4444,
    boxColor: 0x3a2626, boxEmissive: 0x2c0e06, platColor: 0x362a2a, platTrim: 0xf97316,
    hemiSky: 0xfdba74, hemiGround: 0x450a0a, sunColor: 0xffc899, sunInt: 1.35,
  },
  gears: {
    floorBg: "#1c2029", tileA: "rgba(217,119,6,0.06)", tileB: "rgba(0,0,0,0.12)",
    gridA: "rgba(245,158,11,0.18)", gridB: "rgba(148,163,184,0.14)",
    wallColor: 0x272d3a, stripA: 0xf59e0b, stripB: 0x94a3b8,
    boxColor: 0x3f4759, boxEmissive: 0x1c1917, platColor: 0x475569, platTrim: 0xf59e0b,
    hemiSky: 0xfef3c7, hemiGround: 0x1e293b, sunColor: 0xffe8b6, sunInt: 1.6,
  },
  fort: {
    floorBg: "#2e4b30", tileA: "rgba(255,255,255,0.05)", tileB: "rgba(0,0,0,0.1)",
    gridA: "rgba(134,239,172,0.16)", gridB: "rgba(203,213,225,0.1)",
    wallColor: 0x57534e, stripA: 0xfbbf24, stripB: 0x38bdf8,
    boxColor: 0x78716c, boxEmissive: 0x1c1917, platColor: 0x92400e, platTrim: 0xfbbf24,
    hemiSky: 0xe0f2fe, hemiGround: 0x365314, sunColor: 0xfff5db, sunInt: 1.85,
  },
};

function makeFloorTexture(theme: MapTheme): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = theme.floorBg;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 === 0 ? theme.tileA : theme.tileB;
      g.fillRect(i * 128, j * 128, 128, 128);
    }
  }
  g.strokeStyle = theme.gridA;
  g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i * 128); g.lineTo(512, i * 128); g.stroke();
  }
  g.strokeStyle = theme.gridB;
  g.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    g.beginPath(); g.moveTo(i * 128 + 64, 0); g.lineTo(i * 128 + 64, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i * 128 + 64); g.lineTo(512, i * 128 + 64); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCrateTexture(fake = false): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = fake ? "#dc2626" : "#f59e0b";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = fake ? "#f87171" : "#fbbf24";
  g.fillRect(10, 10, 108, 108);
  g.strokeStyle = fake ? "#450a0a" : "#78350f";
  g.lineWidth = 8;
  g.strokeRect(6, 6, 116, 116);
  g.fillStyle = fake ? "#450a0a" : "#1e1b4b";
  g.font = "bold 78px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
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
  g.fillStyle = "rgba(16,185,129,0.22)";
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#34d399";
  g.lineWidth = 6;
  g.stroke();
  g.strokeStyle = "#6ee7b7";
  g.lineWidth = 8;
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

function makeRampTexture(accentHex: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1f2937";
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = `#${(accentHex & 0xffffff).toString(16).padStart(6, "0")}`;
  g.lineWidth = 8;
  g.lineCap = "round";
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

function drawLabelCanvas(canvas: HTMLCanvasElement, name: string, hp: number, maxHp: number, bot: boolean) {
  const g = canvas.getContext("2d")!;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = "rgba(2,6,23,0.78)";
  g.beginPath();
  g.roundRect(8, 6, canvas.width - 16, canvas.height - 12, 14);
  g.fill();
  g.font = "bold 24px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = bot ? "#cbd5e1" : "#f8fafc";
  const label = bot ? name : `@${name}`;
  g.fillText(label.slice(0, 14), canvas.width / 2, 29);
  const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0));
  g.fillStyle = "rgba(255,255,255,0.16)";
  g.fillRect(22, 48, canvas.width - 44, 10);
  g.fillStyle = ratio > 0.55 ? "#34d399" : ratio > 0.28 ? "#fbbf24" : "#f43f5e";
  g.fillRect(22, 48, (canvas.width - 44) * ratio, 10);
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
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
  private camera = new THREE.PerspectiveCamera(64, 1, 0.1, 220);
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
  private feedSeq = 0;
  private error = "";
  private camMode: "chase" | "overhead" = "chase";
  private scoreboardOpen = false;
  private shake = 0;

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

  private mapGroup = new THREE.Group();
  private hemiLight = new THREE.HemisphereLight(0xc8dcff, 0x1a1030, 1.35);
  private sunLight = new THREE.DirectionalLight(0xffffff, 1.5);
  private accentA = new THREE.PointLight(0xe3268f, 38, 48, 1.4);
  private accentB = new THREE.PointLight(0x22d3ee, 38, 48, 1.4);

  private karts = new Map<string, KartVisual>();
  private crates: THREE.Mesh[] = [];
  private gearMeshes: { mesh: THREE.Group; omega: number; phase: number }[] = [];
  private boostPads: THREE.Mesh[] = [];
  private projMeshes = new Map<number, THREE.Mesh>();
  private mineMeshes = new Map<number, THREE.Group>();
  private fakeCrateMeshes = new Map<number, THREE.Mesh>();
  private rings: FxRing[] = [];
  private mapFloorTex: THREE.CanvasTexture | null = null;
  private mapRampTex: THREE.CanvasTexture | null = null;

  private mgGeo = new THREE.BoxGeometry(0.08, 0.08, 0.55);
  private mgMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  private blasterGeo = new THREE.BoxGeometry(0.12, 0.1, 0.65);
  private blasterMat = new THREE.MeshBasicMaterial({ color: 0x38f7ff });
  private rocketGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.62, 10).rotateX(Math.PI / 2);
  private rocketMat = new THREE.MeshBasicMaterial({ color: 0xff5a36 });
  private cannonGeo = new THREE.SphereGeometry(0.24, 12, 10);
  private cannonMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.85 });
  private nukeGeo = new THREE.CylinderGeometry(0.24, 0.32, 1.15, 12).rotateX(Math.PI / 2);
  private nukeMat = new THREE.MeshBasicMaterial({ color: 0xff2e00 });
  private grenukeGeo = new THREE.SphereGeometry(0.26, 12, 10);
  private grenukeMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
  private snowballGeo = new THREE.SphereGeometry(0.26, 12, 10);
  private snowballMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });

  private mineBaseGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.12, 16);
  private mineBaseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.6 });
  private mineLedGeo = new THREE.SphereGeometry(0.1, 10, 8);
  private shadowGeo = new THREE.CircleGeometry(0.62, 18).rotateX(-Math.PI / 2);
  private shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false });
  private shieldGeo = new THREE.SphereGeometry(0.76, 18, 12);
  private iceCubeGeo = new THREE.BoxGeometry(1.15, 1.05, 1.25);
  private invAuraGeo = new THREE.SphereGeometry(0.92, 18, 14);
  private spikeConeGeo = new THREE.ConeGeometry(0.13, 0.48, 6).rotateX(Math.PI / 2);
  private spikeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 });
  private ringGeo = new THREE.RingGeometry(0.55, 0.82, 32).rotateX(-Math.PI / 2);
  private crateGeo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
  private crateTex = makeCrateTexture(false);
  private fakeCrateTex = makeCrateTexture(true);
  private padTex = makePadTexture();
  private crateMat: THREE.MeshStandardMaterial;
  private fakeCrateMat: THREE.MeshStandardMaterial;

  private camPos = new THREE.Vector3(0, 12, -20);
  private camLook = new THREE.Vector3(0, 0.4, 0);
  private listeners = new Set<(state: BattleUIState) => void>();
  private cleanup: (() => void)[] = [];

  onPause?: () => void;

  constructor(container: HTMLElement) {
    const settings = useUI.getState().settings;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.domElement.className = "absolute inset-0 h-full w-full touch-none";
    container.appendChild(this.renderer.domElement);

    this.crateMat = new THREE.MeshStandardMaterial({
      map: this.crateTex,
      emissive: 0xd97706,
      emissiveIntensity: 0.28,
      roughness: 0.3,
      metalness: 0.2,
    });
    this.fakeCrateMat = new THREE.MeshStandardMaterial({
      map: this.fakeCrateTex,
      emissive: 0x991b1b,
      emissiveIntensity: 0.35,
      roughness: 0.32,
      metalness: 0.2,
    });

    this.sunLight.position.set(22, 36, 18);
    this.scene.add(this.hemiLight, this.sunLight, this.accentA, this.accentB, this.mapGroup);

    this.audio.setVolume(settings.volume);
    this.input = new Input(
      this.renderer.domElement,
      () => useUI.getState().settings,
      () => false,
      () => false,
    );

    this.rebuildMap("standard");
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

  private handleServerSnapshot(snap: BattleSnapshot, serverTimeMs: number) {
    if (snap.mapId && snap.mapId !== this.activeMapId) {
      this.rebuildMap(snap.mapId);
    }
    this.snapshot = snap;
    this.snapBuffer.push({ timeMs: serverTimeMs, snap });
    if (this.snapBuffer.length > MAX_SNAPSHOTS) {
      this.snapBuffer.shift();
    }

    // Reconcile local client-side prediction against server authoritative kart state.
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
      this.pendingInputs = this.pendingInputs.filter((p) => p.seq > serverMe.lastAckSeq);
      for (const p of this.pendingInputs) {
        stepSingleKart(reconciled, p.input, p.dt, this.map, snap.gearTime);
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

  private rebuildMap(mapId: MapId) {
    const map = getMap(mapId);
    this.map = map;
    this.activeMapId = map.id;
    const theme = MAP_THEMES[map.id] ?? MAP_THEMES.standard;

    disposeGroup(this.mapGroup);
    this.mapFloorTex?.dispose();
    this.mapRampTex?.dispose();
    this.crates = [];
    this.gearMeshes = [];
    this.boostPads = [];

    this.scene.background = new THREE.Color(map.skyHex);
    this.scene.fog = new THREE.Fog(map.fogHex, map.half * 1.35, map.half * 3.4);
    this.hemiLight.color.setHex(theme.hemiSky);
    this.hemiLight.groundColor.setHex(theme.hemiGround);
    this.sunLight.color.setHex(theme.sunColor);
    this.sunLight.intensity = theme.sunInt;
    this.accentA.color.setHex(theme.stripA);
    this.accentB.color.setHex(theme.stripB);
    this.accentA.position.set(-map.half + 5, 7, -map.half + 5);
    this.accentB.position.set(map.half - 5, 7, map.half - 5);

    this.mapFloorTex = makeFloorTexture(theme);
    this.mapRampTex = makeRampTexture(map.accent);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(map.half * 2, map.half * 2).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: this.mapFloorTex, roughness: map.id === "snow" ? 0.25 : 0.72, metalness: map.id === "snow" ? 0.12 : 0.15 }),
    );
    this.mapGroup.add(floor);

    // Center accent ring
    const centerRing = new THREE.Mesh(
      new THREE.RingGeometry(4.6, 5.0, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: map.accent, transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
    );
    centerRing.position.y = 0.025;
    this.mapGroup.add(centerRing);

    // Perimeter walls
    const wallMat = new THREE.MeshStandardMaterial({ color: theme.wallColor, roughness: 0.55, metalness: 0.25 });
    const stripA = new THREE.MeshBasicMaterial({ color: theme.stripA });
    const stripB = new THREE.MeshBasicMaterial({ color: theme.stripB });
    const span = map.half * 2 + 1.8;
    const walls: [number, number, number, number, THREE.Material][] = [
      [0, map.half + 0.65, span, 1.3, stripA],
      [0, -map.half - 0.65, span, 1.3, stripB],
      [map.half + 0.65, 0, 1.3, span, stripB],
      [-map.half - 0.65, 0, 1.3, span, stripA],
    ];
    for (const [x, z, w, d, strip] of walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.5, d), wallMat);
      m.position.set(x, 1.25, z);
      this.mapGroup.add(m);
      const s = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.16, d + 0.05), strip);
      s.position.set(x, 2.55, z);
      this.mapGroup.add(s);
    }

    // Cover boxes (honoring yMin for elevated piers/arches)
    const boxMat = new THREE.MeshStandardMaterial({ color: theme.boxColor, emissive: theme.boxEmissive, emissiveIntensity: 0.42, roughness: 0.5, metalness: 0.22 });
    const trimMat = new THREE.MeshBasicMaterial({ color: theme.platTrim });
    for (const b of map.boxes) {
      const yMin = b.yMin ?? 0;
      const height = Math.max(0.2, b.h - yMin);
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.hw * 2, height, b.hd * 2), boxMat);
      m.position.set(b.x, yMin + height / 2, b.z);
      this.mapGroup.add(m);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(b.hw * 2 + 0.08, 0.1, b.hd * 2 + 0.08), trimMat);
      trim.position.set(b.x, yMin + height + 0.04, b.z);
      this.mapGroup.add(trim);
    }

    // Elevated platforms / bridges (thick slab so under-bridge clearance reads clearly)
    const platMat = new THREE.MeshStandardMaterial({ color: theme.platColor, roughness: 0.55, metalness: 0.22 });
    for (const pl of map.platforms) {
      const thick = pl.thickness ?? 0.36;
      const m = new THREE.Mesh(new THREE.BoxGeometry(pl.hw * 2, thick, pl.hd * 2), platMat);
      m.position.set(pl.x, pl.y - thick / 2, pl.z);
      this.mapGroup.add(m);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(pl.hw * 2 + 0.12, 0.08, pl.hd * 2 + 0.12), trimMat);
      edge.position.set(pl.x, pl.y - 0.02, pl.z);
      this.mapGroup.add(edge);
    }

    // Ramps (tilted box matching yLow -> yHigh along dir)
    const rampMat = new THREE.MeshStandardMaterial({ map: this.mapRampTex, roughness: 0.45, metalness: 0.2 });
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
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, len), rampMat);
      slab.rotation.x = -slope;
      slab.position.y = -0.08;
      g.add(slab);
      this.mapGroup.add(g);
    }

    // Rotating gears
    const gearMat = new THREE.MeshStandardMaterial({ color: 0xb45309, emissive: 0x451a03, emissiveIntensity: 0.3, roughness: 0.38, metalness: 0.72 });
    const gearCapMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.8 });
    for (const gr of map.gears) {
      const g = new THREE.Group();
      g.position.set(gr.x, gr.y, gr.z);
      const disk = new THREE.Mesh(new THREE.CylinderGeometry(gr.r, gr.r, 0.28, 24), gearMat);
      disk.position.y = -0.14;
      g.add(disk);
      const teeth = gr.teeth ?? 10;
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.26, 0.9), gearCapMat);
        tooth.position.set(Math.cos(a) * (gr.r + 0.15), -0.14, Math.sin(a) * (gr.r + 0.15));
        tooth.rotation.y = -a;
        g.add(tooth);
      }
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(gr.r * 1.5, 0.06, 0.4), gearCapMat);
      spoke.position.y = 0.02;
      g.add(spoke);
      this.mapGroup.add(g);
      this.gearMeshes.push({ mesh: g, omega: gr.omega, phase: gr.phase ?? 0 });
    }

    // Hazards (oil, lava, spike_bumper)
    for (const hz of map.hazards) {
      if (hz.kind === "oil") {
        const m = new THREE.Mesh(
          new THREE.CircleGeometry(hz.r, 22).rotateX(-Math.PI / 2),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.9, transparent: true, opacity: 0.88 }),
        );
        m.position.set(hz.x, 0.04, hz.z);
        this.mapGroup.add(m);
      } else if (hz.kind === "lava") {
        const m = new THREE.Mesh(
          new THREE.CircleGeometry(hz.r, 24).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xff4d00 }),
        );
        m.position.set(hz.x, 0.04, hz.z);
        const rim = new THREE.Mesh(
          new THREE.RingGeometry(hz.r * 0.88, hz.r * 1.05, 24).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
        );
        rim.position.set(hz.x, 0.05, hz.z);
        this.mapGroup.add(m, rim);
      } else {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(hz.r * 0.72, hz.r * 0.85, 1.0, 12),
          new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0x7f1d1d, emissiveIntensity: 0.5, metalness: 0.5, roughness: 0.3 }),
        );
        post.position.set(hz.x, 0.5, hz.z);
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(hz.r * 0.78, 0.1, 8, 16).rotateX(Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
        );
        ring.position.set(hz.x, 0.65, hz.z);
        this.mapGroup.add(post, ring);
      }
    }

    // Boost pads
    const padMat = new THREE.MeshBasicMaterial({ map: this.padTex, transparent: true, opacity: 0.9, depthWrite: false });
    for (const p of map.boostPads) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(p.r * 2, p.r * 2).rotateX(-Math.PI / 2), padMat);
      m.position.set(p.x, (p.y ?? 0) + 0.04, p.z);
      this.mapGroup.add(m);
      this.boostPads.push(m);
    }

    // Mystery crates
    for (const c of map.crates) {
      const m = new THREE.Mesh(this.crateGeo, this.crateMat);
      m.position.set(c.x, (c.y ?? 0) + 0.72, c.z);
      this.mapGroup.add(m);
      this.crates.push(m);
    }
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
        this.triggerFire();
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
    this.error = "";
    const me = this.meProfile();
    this.myId = me.id;
    this.mode = "offline";
    this.netStatus = "disconnected";
    this.roomCode = "LOCAL";
    this.rebuildMap(mapId);
    const target = Math.max(2, Math.min(6, botsCount + 1));
    // Construct without targetPlayers so human gets added before fillBots().
    this.sim = new ArenaSim({ botsEnabled: true, mapId: this.activeMapId });
    this.sim.addPlayer(me.id, me.name, me.livery, false);
    this.sim.fillBots(target);
    this.sim.startMatch();
    this.snapshot = this.sim.getSnapshot();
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
    this.error = "";
    const me = this.meProfile();
    this.myId = me.id;
    this.mode = "online";
    this.roomCode = opts.room.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "QUICK1";
    this.snapshot = null;
    if (opts.mapId) this.rebuildMap(opts.mapId);
    const ok = this.net.connect({
      room: this.roomCode,
      quick: opts.quick,
      bots: opts.botsEnabled,
      map: opts.mapId,
    });
    if (!ok) {
      this.mode = "idle";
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

  startMatch() {
    if (this.mode === "online") this.net.sendStart();
    else if (this.sim) {
      this.killFeed = [];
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
    this.error = "";
    this.scoreboardOpen = false;
    this.clearDynamicMeshes();
    this.input.stopRumble();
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

  private handleEvents(events: BattleEvent[]) {
    const me = this.predKart ?? this.snapshot?.players.find((p) => p.id === this.myId);
    for (const ev of events) {
      const dist = me && ev.x !== undefined && ev.z !== undefined ? Math.hypot(ev.x - me.x, ev.z - me.z) : 99;
      if (ev.type === "fire") {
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
          this.input.rumble({ duration: 60, strong: 0.15, weak: 0.45, priority: 2 });
        }
      } else if (ev.type === "hit") {
        if (ev.targetId === this.myId) {
          this.audio.sfx("bump");
          this.shake = Math.max(this.shake, 0.32);
          const kv = this.karts.get(this.myId);
          if (kv) kv.hitFlash = 0.25;
          this.input.rumble({ duration: 140, strong: 0.7, weak: 0.6, priority: 4 });
        } else if (ev.targetId) {
          const kv = this.karts.get(ev.targetId);
          if (kv) kv.hitFlash = 0.22;
        }
      } else if (ev.type === "freeze") {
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
        }
        this.shake = Math.max(this.shake, dist < 18 ? 0.9 : 0.45);
        this.input.rumble({ duration: 360, strong: 1.0, weak: 0.85, priority: 5 });
      } else if (ev.type === "fakeloot_boom") {
        if (dist < 26) this.audio.sfx("fakeloot");
        if (ev.x !== undefined && ev.z !== undefined) this.spawnRing(ev.x, ev.z, ev.y ?? 0.2, 0xf43f5e, 4.2, 0.48);
        if (dist < 8) {
          this.shake = Math.max(this.shake, 0.4);
          this.input.rumble({ duration: 180, strong: 0.75, weak: 0.5, priority: 4 });
        }
      } else if (ev.type === "explosion") {
        if (dist < 28) this.audio.sfx("boom");
        if (ev.x !== undefined && ev.z !== undefined) this.spawnRing(ev.x, ev.z, ev.y ?? 0.16, 0xff5a36, 3.6, 0.42);
        if (dist < 11) {
          const k = 1 - dist / 11;
          this.shake = Math.max(this.shake, 0.45 * k);
          this.input.rumble({ duration: 160, strong: 0.65 * k, weak: 0.45 * k, priority: 4 });
        }
      } else if (ev.type === "emp") {
        if (dist < 24) this.audio.sfx("emp");
        if (ev.x !== undefined && ev.z !== undefined) this.spawnRing(ev.x, ev.z, ev.y ?? 0.16, 0x38f7ff, 5.8, 0.5);
        if (ev.targetId === this.myId || dist < 6) {
          this.shake = Math.max(this.shake, 0.35);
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
          this.shake = Math.max(this.shake, 0.35);
          this.input.rumble({ duration: 160, strong: 0.75, weak: 0.55, priority: 4, key: ev.type, cooldownMs: 220 });
        }
      } else if (ev.type === "wall_bounce") {
        if (ev.actorId === this.myId) {
          this.input.rumble({ duration: 70, strong: 0.3, weak: 0.4, priority: 2, key: "wb", cooldownMs: 180 });
        }
      } else if (ev.type === "ko" || ev.type === "spikes_ko" || ev.type === "invincible_ko") {
        const verb = ev.type === "spikes_ko" ? "skewered" : ev.type === "invincible_ko" ? "smashed" : "KO'd";
        const text = `${ev.actorName || "Bot"} ${verb} ${ev.targetName || "Bot"}!`;
        this.killFeed = [{ id: ++this.feedSeq, text, at: this.time }, ...this.killFeed].slice(0, 4);
        if (ev.actorId === this.myId) {
          this.audio.sfx("ko");
          this.input.rumblePattern([
            { delayMs: 0, opts: { duration: 90, strong: 0.45, weak: 0.7, priority: 5 } },
            { delayMs: 130, opts: { duration: 140, strong: 0.65, weak: 0.85, priority: 5 } },
          ]);
        } else if (ev.targetId === this.myId) {
          this.audio.sfx("boom");
          this.shake = Math.max(this.shake, 0.55);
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
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y + 0.12, z);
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
    const model = buildRobot(false, false);
    model.setLivery(p.livery);
    const root = new THREE.Group();

    const shield = new THREE.Mesh(
      this.shieldGeo,
      new THREE.MeshBasicMaterial({ color: 0x38f7ff, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
    );
    shield.position.y = 0.28;
    shield.visible = false;

    const iceCube = new THREE.Mesh(
      this.iceCubeGeo,
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    iceCube.position.y = 0.42;
    iceCube.visible = false;

    const invAura = new THREE.Mesh(
      this.invAuraGeo,
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.36, depthWrite: false, side: THREE.DoubleSide }),
    );
    invAura.position.y = 0.35;
    invAura.visible = false;

    const spikesGroup = new THREE.Group();
    spikesGroup.position.y = 0.36;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const cone = new THREE.Mesh(this.spikeConeGeo, this.spikeMat);
      cone.position.set(Math.cos(a) * 1.12, 0, Math.sin(a) * 1.12);
      cone.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
      spikesGroup.add(cone);
    }
    spikesGroup.visible = false;

    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 68;
    const labelTex = new THREE.CanvasTexture(canvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: false }));
    label.scale.set(2.1, 0.56, 1);
    label.position.set(0, 1.32, 0);

    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.position.y = 0.025;

    root.add(shadow, model.group, shield, iceCube, invAura, spikesGroup, label);
    this.scene.add(root);
    kv = {
      model, root, shield, iceCube, invAura, spikesGroup, label, labelTex, labelKey: "", shadow,
      x: p.x, y: p.y ?? 0, z: p.z, yaw: p.yaw, livery: p.livery, wheelSpin: 0, hitFlash: 0,
    };
    this.karts.set(p.id, kv);
    return kv;
  }

  private clearDynamicMeshes() {
    for (const kv of this.karts.values()) {
      this.scene.remove(kv.root);
      kv.model.dispose();
      kv.labelTex.dispose();
      (kv.label.material as THREE.SpriteMaterial).dispose();
      (kv.shield.material as THREE.Material).dispose();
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
  }

  private getProjGeoMat(kind: ProjectileKind): [THREE.BufferGeometry, THREE.Material] {
    if (kind === "mg") return [this.mgGeo, this.mgMat];
    if (kind === "bullet") return [this.blasterGeo, this.blasterMat];
    if (kind === "cannonball") return [this.cannonGeo, this.cannonMat];
    if (kind === "nuke") return [this.nukeGeo, this.nukeMat];
    if (kind === "grenuke") return [this.grenukeGeo, this.grenukeMat];
    if (kind === "snowball") return [this.snowballGeo, this.snowballMat];
    return [this.rocketGeo, this.rocketMat];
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

  private syncVisuals(dt: number) {
    const rs = this.getRenderState();
    if (!rs) return;
    const { snap, gearTime, interpPlayers, interpProj } = rs;

    // Rotate gears cleanly in sync with shared gearTime.
    for (const gr of this.gearMeshes) {
      gr.mesh.rotation.y = -(gr.omega * gearTime + gr.phase);
    }

    const liveIds = new Set<string>();
    const errDecay = Math.exp(-14 * dt);
    this.errX *= errDecay;
    this.errY *= errDecay;
    this.errZ *= errDecay;

    for (const p of snap.players) {
      liveIds.add(p.id);
      const kv = this.getOrCreateKart(p);
      kv.root.visible = p.alive;
      if (!p.alive) continue;
      if (kv.livery !== p.livery) {
        kv.livery = p.livery;
        kv.model.setLivery(p.livery);
      }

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
            kv.x = p.x;
            kv.y = p.y ?? 0;
            kv.z = p.z;
            kv.yaw = p.yaw;
          } else {
            kv.x += (p.x - kv.x) * alpha;
            kv.y += ((p.y ?? 0) - kv.y) * alpha;
            kv.z += (p.z - kv.z) * alpha;
            kv.yaw += wrapAngle(p.yaw - kv.yaw) * alpha;
          }
        }
      }

      kv.root.position.set(kv.x, kv.y, kv.z);
      kv.model.group.position.y = WHEEL_R;
      kv.model.group.rotation.y = kv.yaw;
      kv.wheelSpin += (p.speed * dt) / WHEEL_R;
      for (const w of kv.model.wheels) w.spin.rotation.x = kv.wheelSpin;
      kv.model.lidarSpin.rotation.y += dt * 14;

      kv.shield.visible = p.shieldTimer > 0 && p.invincibleTimer <= 0;
      if (kv.shield.visible) kv.shield.rotation.y += dt * 2.2;
      kv.iceCube.visible = (p.freezeTimer ?? 0) > 0;
      kv.invAura.visible = (p.invincibleTimer ?? 0) > 0;
      if (kv.invAura.visible) {
        const hue = (this.time * 2.5) % 1;
        (kv.invAura.material as THREE.MeshBasicMaterial).color.setHSL(hue, 1, 0.6);
        kv.invAura.scale.setScalar(1 + Math.sin(this.time * 16) * 0.08);
      }
      kv.spikesGroup.visible = (p.spikesTimer ?? 0) > 0;
      if (kv.spikesGroup.visible) kv.spikesGroup.rotation.y += dt * 7.5;

      if (kv.hitFlash > 0) kv.hitFlash = Math.max(0, kv.hitFlash - dt);
      kv.model.ring.color.setHex(
        kv.hitFlash > 0 ? 0xff2244
        : (p.invincibleTimer ?? 0) > 0 ? 0xfde047
        : (p.freezeTimer ?? 0) > 0 ? 0x7dd3fc
        : p.shieldTimer > 0 ? 0x38f7ff
        : p.turboTimer > 0 ? 0xfbbf24
        : p.stunTimer > 0 ? 0x818cf8
        : p.livery,
      );
      kv.model.head.color.setHex(0xffffff);
      kv.model.tail.color.setHex(p.turboTimer > 0 ? 0xfbbf24 : 0xff2244);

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
        kv.model.dispose();
        kv.labelTex.dispose();
        (kv.label.material as THREE.SpriteMaterial).dispose();
        (kv.shield.material as THREE.Material).dispose();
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
        m.position.y = (c.y ?? 0) + 0.72 + Math.sin(this.time * 3 + i) * 0.14;
        m.rotation.y += dt * 1.9;
      }
    });

    // Fake decoy crates (subtle jitter!)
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
        fc.x + Math.sin(this.time * 24 + fc.id) * 0.03,
        (fc.y ?? 0) + 0.72 + Math.sin(this.time * 3.4 + fc.id) * 0.14,
        fc.z + Math.cos(this.time * 22 + fc.id) * 0.03,
      );
      m.rotation.y += dt * 2.1;
    }
    for (const [id, m] of this.fakeCrateMeshes) {
      if (!fakeIds.has(id)) {
        this.scene.remove(m);
        this.fakeCrateMeshes.delete(id);
      }
    }

    // Boost pads pulse
    this.boostPads.forEach((m, i) => {
      m.rotation.z = Math.sin(this.time * 2 + i) * 0.04;
    });

    // Projectiles
    const projIds = new Set<number>();
    for (const pr of snap.projectiles) {
      projIds.add(pr.id);
      let m = this.projMeshes.get(pr.id);
      if (!m) {
        const [geo, mat] = this.getProjGeoMat(pr.kind);
        m = new THREE.Mesh(geo, mat);
        this.scene.add(m);
        this.projMeshes.set(pr.id, m);
      }
      const ip = interpProj.get(pr.id);
      m.position.set(ip ? ip.x : pr.x, ip ? ip.y : (pr.y ?? 0.52), ip ? ip.z : pr.z);
      m.rotation.y = Math.atan2(pr.vx, pr.vz);
      if (pr.kind === "grenuke") m.rotation.x += dt * 8;
    }
    for (const [id, m] of this.projMeshes) {
      if (!projIds.has(id)) {
        this.scene.remove(m);
        this.projMeshes.delete(id);
      }
    }

    // Mines
    const mineIds = new Set<number>();
    for (const mn of snap.mines) {
      mineIds.add(mn.id);
      let g = this.mineMeshes.get(mn.id);
      if (!g) {
        g = new THREE.Group();
        const base = new THREE.Mesh(this.mineBaseGeo, this.mineBaseMat);
        base.position.y = 0.06;
        const led = new THREE.Mesh(this.mineLedGeo, new THREE.MeshBasicMaterial({ color: 0xff2244 }));
        led.position.y = 0.16;
        g.add(base, led);
        this.scene.add(g);
        this.mineMeshes.set(mn.id, g);
      }
      g.position.set(mn.x, mn.y ?? 0, mn.z);
      const led = g.children[1] as THREE.Mesh;
      const blink = mn.armIn > 0 ? Math.sin(this.time * 6) > 0 : Math.sin(this.time * 18) > 0;
      (led.material as THREE.MeshBasicMaterial).color.setHex(blink ? 0xff2244 : 0x450a0a);
    }
    for (const [id, g] of this.mineMeshes) {
      if (!mineIds.has(id)) {
        this.scene.remove(g);
        ((g.children[1] as THREE.Mesh).material as THREE.Material).dispose();
        this.mineMeshes.delete(id);
      }
    }

    // Expanding VFX rings
    this.rings = this.rings.filter((r) => {
      r.age += dt;
      const t = r.age / r.dur;
      if (t >= 1) {
        this.scene.remove(r.mesh);
        r.mat.dispose();
        return false;
      }
      r.mesh.scale.setScalar(0.3 + t * r.maxScale);
      r.mat.opacity = 0.9 * (1 - t);
      return true;
    });
  }

  private updateCamera(dt: number) {
    const me = this.predKart ?? this.snapshot?.players.find((p) => p.id === this.myId);
    const kv = this.karts.get(this.myId);
    const desired = new THREE.Vector3();
    const look = new THREE.Vector3();

    if (!me || this.mode === "idle" || this.snapshot?.phase === "lobby") {
      const a = this.time * 0.25;
      const r = this.map.half * 0.92;
      desired.set(Math.sin(a) * r, 16, Math.cos(a) * r);
      look.set(0, 1.0, 0);
    } else if (this.camMode === "overhead") {
      const x = kv ? kv.x : me.x;
      const y = kv ? kv.y : me.y ?? 0;
      const z = kv ? kv.z : me.z;
      desired.set(x, y + 23, z - 8);
      look.set(x, y + 0.3, z);
    } else {
      const x = kv ? kv.x : me.x;
      const y = kv ? kv.y : me.y ?? 0;
      const z = kv ? kv.z : me.z;
      const yaw = kv ? kv.yaw : me.yaw;
      const underBridge = this.map.platforms.some(
        (pl) => Math.abs(x - pl.x) <= pl.hw + 0.8 && Math.abs(z - pl.z) <= pl.hd + 0.8 && y < pl.y - 0.9,
      );
      const dist = underBridge ? 4.8 : me.turboTimer > 0 || (me.invincibleTimer ?? 0) > 0 ? 7.8 : 6.6;
      const camH = underBridge ? 1.55 : 3.5;
      desired.set(x - Math.sin(yaw) * dist, y + camH, z - Math.cos(yaw) * dist);
      look.set(x + Math.sin(yaw) * 3.5, y + 0.85, z + Math.cos(yaw) * 3.5);
    }

    const k = 1 - Math.exp(-dt * 9);
    this.camPos.lerp(desired, k);
    this.camLook.lerp(look, 1 - Math.exp(-dt * 12));
    this.camera.position.copy(this.camPos);
    if (this.shake > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.7;
      this.shake *= Math.exp(-dt * 9);
    }
    this.camera.lookAt(this.camLook);
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const real = (now - this.last) / 1000;
    const dt = Math.min(0.1, Math.max(0.001, real));
    this.last = now;
    this.time += dt;

    const inp = this.readInput();
    if (this.mode === "offline" && this.sim) {
      this.sim.setInput(this.myId, inp);
      this.acc += dt;
      let steps = 0;
      while (this.acc >= FIXED_DT && steps < 5) {
        const evs = this.sim.step(FIXED_DT);
        if (evs.length) this.handleEvents(evs);
        this.acc -= FIXED_DT;
        steps++;
      }
      this.snapshot = this.sim.getSnapshot();
    } else if (this.mode === "online" && this.snapshot?.phase === "playing") {
      this.predDtAcc += dt;
      const seq = this.net.sendInput(inp);
      if (this.predKart && this.predKart.alive) {
        stepSingleKart(this.predKart, inp, dt, this.map, this.snapshot.gearTime ?? this.time);
        if (seq !== null) {
          this.pendingInputs.push({ seq, dt: Math.min(0.1, this.predDtAcc), input: inp });
          this.predDtAcc = 0;
          if (this.pendingInputs.length > 60) this.pendingInputs.shift();
        }
      }
    }

    this.syncVisuals(dt);
    this.updateCamera(dt);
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
    disposeGroup(this.mapGroup);
    this.mapFloorTex?.dispose();
    this.mapRampTex?.dispose();
    this.input.dispose();
    this.audio.dispose();
    for (const fn of this.cleanup) fn();
    this.cleanup = [];
    this.mgGeo.dispose();
    this.mgMat.dispose();
    this.blasterGeo.dispose();
    this.blasterMat.dispose();
    this.rocketGeo.dispose();
    this.rocketMat.dispose();
    this.cannonGeo.dispose();
    this.cannonMat.dispose();
    this.nukeGeo.dispose();
    this.nukeMat.dispose();
    this.grenukeGeo.dispose();
    this.grenukeMat.dispose();
    this.snowballGeo.dispose();
    this.snowballMat.dispose();
    this.mineBaseGeo.dispose();
    this.mineBaseMat.dispose();
    this.mineLedGeo.dispose();
    this.shadowGeo.dispose();
    this.shadowMat.dispose();
    this.shieldGeo.dispose();
    this.iceCubeGeo.dispose();
    this.invAuraGeo.dispose();
    this.spikeConeGeo.dispose();
    this.spikeMat.dispose();
    this.ringGeo.dispose();
    this.crateGeo.dispose();
    this.crateMat.dispose();
    this.fakeCrateMat.dispose();
    this.crateTex.dispose();
    this.fakeCrateTex.dispose();
    this.padTex.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    if ((window as unknown as { cocoArena?: ArenaEngine }).cocoArena === this) {
      delete (window as unknown as { cocoArena?: ArenaEngine }).cocoArena;
    }
  }
}
