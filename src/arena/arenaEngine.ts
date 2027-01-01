import * as THREE from "three";
import { AudioSystem } from "../engine/audio";
import { Input } from "../engine/input";
import { authClient } from "../engine/leaderboard";
import { useUI } from "../engine/store";
import { buildRobot, type RobotModel, WHEEL_R } from "../robot/model";
import { BattleNet, type BattleNetStatus } from "./battleNet";
import {
  ARENA_HALF,
  ArenaSim,
  BOOST_PADS,
  COVER_BOXES,
  CRATE_POSITIONS,
  type BattleEvent,
  type BattleSnapshot,
  type KartState,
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
  label: THREE.Sprite;
  labelTex: THREE.CanvasTexture;
  labelKey: string;
  shadow: THREE.Mesh;
  x: number;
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

const FIXED_DT = 1 / 20;

function makeFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#0b1020";
  g.fillRect(0, 0, 512, 512);
  // subtle tile shading
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 === 0 ? "rgba(255,255,255,0.018)" : "rgba(0,0,0,0.08)";
      g.fillRect(i * 128, j * 128, 128, 128);
    }
  }
  g.strokeStyle = "rgba(56,220,255,0.16)";
  g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i * 128); g.lineTo(512, i * 128); g.stroke();
  }
  g.strokeStyle = "rgba(227,38,143,0.12)";
  g.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    g.beginPath(); g.moveTo(i * 128 + 64, 0); g.lineTo(i * 128 + 64, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i * 128 + 64); g.lineTo(512, i * 128 + 64); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCrateTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f59e0b";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#fbbf24";
  g.fillRect(10, 10, 108, 108);
  g.strokeStyle = "#78350f";
  g.lineWidth = 8;
  g.strokeRect(6, 6, 116, 116);
  g.fillStyle = "#1e1b4b";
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

export class ArenaEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(64, 1, 0.1, 200);
  private audio = new AudioSystem();
  private input: Input;
  private net = new BattleNet();
  private sim: ArenaSim | null = null;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private hudT = 0;
  private frames = 0;
  private fpsT = 0;
  private fps = 0;
  private time = 0;
  private disposed = false;

  private mode: "idle" | "offline" | "online" = "idle";
  private netStatus: BattleNetStatus = "disconnected";
  private roomCode = "";
  private myId = "";
  private snapshot: BattleSnapshot | null = null;
  private killFeed: KillFeedEntry[] = [];
  private feedSeq = 0;
  private error = "";
  private camMode: "chase" | "overhead" = "chase";
  private scoreboardOpen = false;
  private shake = 0;

  private keys = new Set<string>();
  private touchThrottle = 0;
  private touchSteer = 0;
  private touchFire = false;
  private touchBoost = false;
  private padPrevFire = false;
  private padPrevCam = false;
  private padPrevHorn = false;
  private padPrevPause = false;

  private karts = new Map<string, KartVisual>();
  private crates: THREE.Mesh[] = [];
  private projMeshes = new Map<number, THREE.Mesh>();
  private mineMeshes = new Map<number, THREE.Group>();
  private rings: FxRing[] = [];
  private boostPads: THREE.Mesh[] = [];

  private rocketGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.56, 10).rotateX(Math.PI / 2);
  private rocketMat = new THREE.MeshBasicMaterial({ color: 0xff5a36 });
  private blasterGeo = new THREE.BoxGeometry(0.12, 0.1, 0.65);
  private blasterMat = new THREE.MeshBasicMaterial({ color: 0x38f7ff });
  private mineBaseGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.12, 16);
  private mineBaseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.6 });
  private mineLedGeo = new THREE.SphereGeometry(0.1, 10, 8);
  private shadowGeo = new THREE.CircleGeometry(0.62, 18).rotateX(-Math.PI / 2);
  private shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false });
  private shieldGeo = new THREE.SphereGeometry(0.76, 18, 12);
  private ringGeo = new THREE.RingGeometry(0.55, 0.82, 28).rotateX(-Math.PI / 2);
  private crateGeo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
  private crateMat: THREE.MeshStandardMaterial;
  private floorTex: THREE.CanvasTexture;
  private crateTex: THREE.CanvasTexture;
  private padTex: THREE.CanvasTexture;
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

    this.floorTex = makeFloorTexture();
    this.crateTex = makeCrateTexture();
    this.padTex = makePadTexture();
    this.crateMat = new THREE.MeshStandardMaterial({
      map: this.crateTex,
      emissive: 0xd97706,
      emissiveIntensity: 0.28,
      roughness: 0.3,
      metalness: 0.2,
    });

    this.audio.setVolume(settings.volume);
    this.input = new Input(
      this.renderer.domElement,
      () => useUI.getState().settings,
      () => false,
      () => false,
    );

    this.buildArena();
    this.bindEvents();
    this.resize();
    this.net.onSnapshot = (snap) => {
      this.snapshot = snap;
      this.emitState();
    };
    this.net.onEvents = (events) => this.handleEvents(events);
    this.net.onStatus = (status, info) => {
      this.netStatus = status;
      if (info) this.roomCode = info;
      this.emitState();
    };
    this.net.onError = (msg) => {
      this.error = msg;
      this.emitState();
    };

    (window as unknown as { cocoArena?: ArenaEngine }).cocoArena = this;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.emitState();
  }

  private buildArena() {
    this.scene.background = new THREE.Color(0x070a14);
    this.scene.fog = new THREE.Fog(0x070a14, 38, 96);

    const hemi = new THREE.HemisphereLight(0xc8dcff, 0x1a1030, 1.35);
    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
    sun.position.set(22, 34, 18);
    const pink = new THREE.PointLight(0xe3268f, 38, 45, 1.4);
    pink.position.set(-ARENA_HALF + 4, 6, -ARENA_HALF + 4);
    const cyan = new THREE.PointLight(0x22d3ee, 38, 45, 1.4);
    cyan.position.set(ARENA_HALF - 4, 6, ARENA_HALF - 4);
    this.scene.add(hemi, sun, pink, cyan);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: this.floorTex, roughness: 0.72, metalness: 0.15 }),
    );
    this.scene.add(floor);

    // Center neon circle
    const centerRing = new THREE.Mesh(
      new THREE.RingGeometry(4.6, 5.0, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xe3268f, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    centerRing.position.y = 0.02;
    this.scene.add(centerRing);

    // Perimeter walls
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x161b2e, roughness: 0.55, metalness: 0.35 });
    const stripPink = new THREE.MeshBasicMaterial({ color: 0xe3268f });
    const stripCyan = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const span = ARENA_HALF * 2 + 1.6;
    const walls: [number, number, number, number, THREE.Material][] = [
      [0, ARENA_HALF + 0.6, span, 1.2, stripPink],
      [0, -ARENA_HALF - 0.6, span, 1.2, stripCyan],
      [ARENA_HALF + 0.6, 0, 1.2, span, stripCyan],
      [-ARENA_HALF - 0.6, 0, 1.2, span, stripPink],
    ];
    for (const [x, z, w, d, strip] of walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, d), wallMat);
      m.position.set(x, 1.2, z);
      this.scene.add(m);
      const s = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.14, d + 0.04), strip);
      s.position.set(x, 2.45, z);
      this.scene.add(s);
    }

    // Cover blocks
    const coverMat = new THREE.MeshStandardMaterial({ color: 0x2b3556, emissive: 0x0e1528, emissiveIntensity: 0.45, roughness: 0.48, metalness: 0.25 });
    for (const b of COVER_BOXES) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.hw * 2, b.h, b.hd * 2), coverMat);
      m.position.set(b.x, b.h / 2, b.z);
      this.scene.add(m);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(b.hw * 2 + 0.08, 0.1, b.hd * 2 + 0.08), Math.abs(b.x) < 1 && Math.abs(b.z) < 1 ? stripPink : stripCyan);
      trim.position.set(b.x, b.h + 0.04, b.z);
      this.scene.add(trim);
    }

    // Boost pads
    const padMat = new THREE.MeshBasicMaterial({ map: this.padTex, transparent: true, opacity: 0.9, depthWrite: false });
    for (const p of BOOST_PADS) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(p.r * 2, p.r * 2).rotateX(-Math.PI / 2), padMat);
      m.position.set(p.x, 0.03, p.z);
      this.scene.add(m);
      this.boostPads.push(m);
    }

    // Mystery crates
    for (const c of CRATE_POSITIONS) {
      const m = new THREE.Mesh(this.crateGeo, this.crateMat);
      m.position.set(c.x, 0.72, c.z);
      this.scene.add(m);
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
      if (e.code === "KeyC" && !e.repeat) {
        this.toggleCam();
      }
      if (e.code === "Tab") {
        this.scoreboardOpen = true;
        this.emitState();
      }
      if ((e.code === "Space" || e.code === "Enter" || e.code === "KeyE") && !e.repeat) {
        this.triggerFire();
      }
      if (e.code === "Escape" && !e.repeat) {
        this.onPause?.();
      }
      this.keys.add(e.code);
    });
    on(window, "keyup", (raw) => {
      const e = raw as KeyboardEvent;
      this.keys.delete(e.code);
      if (e.code === "Tab") {
        this.scoreboardOpen = false;
        this.emitState();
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
      snapshot: this.snapshot,
      killFeed: this.killFeed,
      error: this.error,
      camMode: this.camMode,
      scoreboardOpen: this.scoreboardOpen,
      padConnected: this.input.padConnected,
      fps: this.fps,
    };
  }

  private emitState() {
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

  startOffline(botsCount = 5) {
    this.audio.start();
    this.audio.setVolume(useUI.getState().settings.volume);
    this.net.close();
    this.clearDynamicMeshes();
    this.killFeed = [];
    this.error = "";
    const me = this.meProfile();
    this.myId = me.id;
    this.mode = "offline";
    this.netStatus = "disconnected";
    this.roomCode = "LOCAL";
    const target = Math.max(2, Math.min(6, botsCount + 1));
    this.sim = new ArenaSim({ botsEnabled: true });
    this.sim.addPlayer(me.id, me.name, me.livery, false);
    this.sim.fillBots(target);
    this.sim.startMatch();
    this.snapshot = this.sim.getSnapshot();
    this.emitState();
  }

  startOnline(opts: { room: string; quick?: boolean; botsEnabled?: boolean }): boolean {
    this.audio.start();
    this.audio.setVolume(useUI.getState().settings.volume);
    this.sim = null;
    this.clearDynamicMeshes();
    this.killFeed = [];
    this.error = "";
    const me = this.meProfile();
    this.myId = me.id;
    this.mode = "online";
    this.roomCode = opts.room.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "QUICK1";
    this.snapshot = null;
    const ok = this.net.connect({ room: this.roomCode, quick: opts.quick, bots: opts.botsEnabled });
    if (!ok) {
      this.mode = "idle";
      this.emitState();
      return false;
    }
    this.emitState();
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
      this.emitState();
    }
  }

  playAgain() {
    if (this.mode === "offline") {
      this.startOffline(5);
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
    this.killFeed = [];
    this.error = "";
    this.scoreboardOpen = false;
    this.clearDynamicMeshes();
    this.input.stopRumble();
    this.emitState();
  }

  toggleCam() {
    this.camMode = this.camMode === "chase" ? "overhead" : "chase";
    this.emitState();
  }

  setScoreboard(open: boolean) {
    this.scoreboardOpen = open;
    this.emitState();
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
    const me = this.snapshot?.players.find((p) => p.id === this.myId);
    for (const ev of events) {
      const dist = me && ev.x !== undefined && ev.z !== undefined ? Math.hypot(ev.x - me.x, ev.z - me.z) : 99;
      if (ev.type === "fire") {
        if (ev.actorId === this.myId || dist < 16) this.audio.sfx("fire");
        if (ev.actorId === this.myId) this.input.rumble({ duration: 45, strong: 0.35, weak: 0.55, priority: 2 });
      } else if (ev.type === "pickup") {
        if (ev.actorId === this.myId) {
          this.audio.sfx(ev.item === "shield" ? "shield" : ev.item === "turbo" ? "boost" : "pickup");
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
      } else if (ev.type === "shield_break") {
        if (ev.targetId === this.myId || dist < 14) this.audio.sfx("shield");
        if (ev.targetId === this.myId) {
          this.input.rumble({ duration: 110, strong: 0.45, weak: 0.75, priority: 4 });
        }
      } else if (ev.type === "explosion") {
        if (dist < 28) this.audio.sfx("boom");
        if (ev.x !== undefined && ev.z !== undefined) this.spawnRing(ev.x, ev.z, 0xff5a36, 3.2, 0.42);
        if (dist < 10) {
          const k = 1 - dist / 10;
          this.shake = Math.max(this.shake, 0.45 * k);
          this.input.rumble({ duration: 160, strong: 0.65 * k, weak: 0.45 * k, priority: 4 });
        }
      } else if (ev.type === "emp") {
        if (dist < 24) this.audio.sfx("emp");
        if (ev.x !== undefined && ev.z !== undefined) this.spawnRing(ev.x, ev.z, 0x38f7ff, 5.8, 0.5);
        if (ev.targetId === this.myId || dist < 6) {
          this.shake = Math.max(this.shake, 0.35);
          this.input.rumble({ duration: 180, strong: 0.5, weak: 0.8, priority: 4 });
        }
      } else if (ev.type === "boost_pad") {
        if (ev.actorId === this.myId) {
          this.audio.sfx("boost");
          this.input.rumble({ duration: 80, strong: 0.25, weak: 0.5, priority: 2, key: "bpad", cooldownMs: 250 });
        }
      } else if (ev.type === "wall_bounce") {
        if (ev.actorId === this.myId) {
          this.input.rumble({ duration: 70, strong: 0.3, weak: 0.4, priority: 2, key: "wb", cooldownMs: 180 });
        }
      } else if (ev.type === "ko") {
        const text = `${ev.actorName || "Bot"} KO'd ${ev.targetName || "Bot"}!`;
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
        this.emitState();
      } else if (ev.type === "end") {
        this.audio.sfx("success");
        this.emitState();
      }
    }
  }

  private spawnRing(x: number, z: number, color: number, maxScale: number, dur: number) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, 0.14, z);
    mesh.scale.setScalar(0.3);
    this.scene.add(mesh);
    this.rings.push({ mesh, mat, age: 0, dur, maxScale });
  }

  private readInput() {
    const s = useUI.getState().settings;
    const pads = navigator.getGamepads?.();
    const pad = pads ? Array.from(pads).find((p): p is Gamepad => !!p && p.connected && p.mapping === "standard") ?? Array.from(pads).find((p): p is Gamepad => !!p && p.connected) : null;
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
      const rtPressed = (pad.buttons[7]?.value ?? 0) > 0.35 || !!pad.buttons[0]?.pressed;
      padFire = rtPressed;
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
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0x38f7ff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shield = new THREE.Mesh(this.shieldGeo, shieldMat);
    shield.position.y = 0.28;
    shield.visible = false;

    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 68;
    const labelTex = new THREE.CanvasTexture(canvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: false }));
    label.scale.set(2.1, 0.56, 1);
    label.position.set(0, 1.28, 0);

    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.position.y = 0.025;

    root.add(shadow, model.group, shield, label);
    this.scene.add(root);
    kv = {
      model,
      root,
      shield,
      label,
      labelTex,
      labelKey: "",
      shadow,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      livery: p.livery,
      wheelSpin: 0,
      hitFlash: 0,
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
    }
    this.karts.clear();
    for (const m of this.projMeshes.values()) this.scene.remove(m);
    this.projMeshes.clear();
    for (const m of this.mineMeshes.values()) this.scene.remove(m);
    this.mineMeshes.clear();
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mat.dispose();
    }
    this.rings = [];
  }

  private syncVisuals(dt: number) {
    const snap = this.snapshot;
    if (!snap) return;

    // Players / Karts
    const liveIds = new Set<string>();
    const alpha = Math.min(1, dt * 14);
    for (const p of snap.players) {
      liveIds.add(p.id);
      const kv = this.getOrCreateKart(p);
      kv.root.visible = p.alive;
      if (!p.alive) continue;
      if (kv.livery !== p.livery) {
        kv.livery = p.livery;
        kv.model.setLivery(p.livery);
      }
      if (Math.hypot(p.x - kv.x, p.z - kv.z) > 6) {
        kv.x = p.x;
        kv.z = p.z;
        kv.yaw = p.yaw;
      } else {
        kv.x += (p.x - kv.x) * alpha;
        kv.z += (p.z - kv.z) * alpha;
        const dy = Math.atan2(Math.sin(p.yaw - kv.yaw), Math.cos(p.yaw - kv.yaw));
        kv.yaw += dy * alpha;
      }
      kv.root.position.set(kv.x, 0, kv.z);
      kv.model.group.position.y = WHEEL_R;
      kv.model.group.rotation.y = kv.yaw;
      kv.wheelSpin += (p.speed * dt) / WHEEL_R;
      for (const w of kv.model.wheels) w.spin.rotation.x = kv.wheelSpin;
      kv.model.lidarSpin.rotation.y += dt * 14;
      kv.shield.visible = p.shieldTimer > 0;
      if (kv.shield.visible) kv.shield.rotation.y += dt * 2.2;
      if (kv.hitFlash > 0) kv.hitFlash = Math.max(0, kv.hitFlash - dt);
      kv.model.ring.color.setHex(
        kv.hitFlash > 0 ? 0xff2244 : p.shieldTimer > 0 ? 0x38f7ff : p.turboTimer > 0 ? 0xfbbf24 : p.stunTimer > 0 ? 0x818cf8 : p.livery,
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
        this.karts.delete(id);
      }
    }

    // Crates
    snap.crates.forEach((c, i) => {
      const m = this.crates[i];
      if (!m) return;
      m.visible = c.active;
      if (c.active) {
        m.position.y = 0.72 + Math.sin(this.time * 3 + i) * 0.14;
        m.rotation.y += dt * 1.9;
      }
    });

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
        m = new THREE.Mesh(
          pr.kind === "rocket" ? this.rocketGeo : this.blasterGeo,
          pr.kind === "rocket" ? this.rocketMat : this.blasterMat,
        );
        this.scene.add(m);
        this.projMeshes.set(pr.id, m);
      }
      m.position.set(pr.x, 0.52, pr.z);
      m.rotation.y = Math.atan2(pr.vx, pr.vz);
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
      g.position.set(mn.x, 0, mn.z);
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
    const me = this.snapshot?.players.find((p) => p.id === this.myId);
    const kv = this.karts.get(this.myId);
    const desired = new THREE.Vector3();
    const look = new THREE.Vector3();

    if (!me || this.mode === "idle" || this.snapshot?.phase === "lobby") {
      const a = this.time * 0.25;
      desired.set(Math.sin(a) * 26, 15, Math.cos(a) * 26);
      look.set(0, 0.8, 0);
    } else if (this.camMode === "overhead") {
      const x = kv ? kv.x : me.x;
      const z = kv ? kv.z : me.z;
      desired.set(x, 22, z - 8);
      look.set(x, 0.3, z);
    } else {
      const x = kv ? kv.x : me.x;
      const z = kv ? kv.z : me.z;
      const yaw = kv ? kv.yaw : me.yaw;
      const dist = me.turboTimer > 0 ? 7.8 : 6.6;
      desired.set(x - Math.sin(yaw) * dist, 3.6, z - Math.cos(yaw) * dist);
      look.set(x + Math.sin(yaw) * 3.5, 0.85, z + Math.cos(yaw) * 3.5);
    }

    const k = 1 - Math.exp(-dt * 8);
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
      while (this.acc >= FIXED_DT && steps < 4) {
        const evs = this.sim.step(FIXED_DT);
        if (evs.length) this.handleEvents(evs);
        this.acc -= FIXED_DT;
        steps++;
      }
      this.snapshot = this.sim.getSnapshot();
    } else if (this.mode === "online" && this.snapshot?.phase === "playing") {
      this.net.sendInput(inp);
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

    // Expire old kill feed entries
    const prevFeedLen = this.killFeed.length;
    this.killFeed = this.killFeed.filter((k) => this.time - k.at < 5.5);

    this.hudT += dt;
    if (this.hudT >= 0.08 || this.killFeed.length !== prevFeedLen) {
      this.hudT = 0;
      this.emitState();
    }
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.net.close();
    this.clearDynamicMeshes();
    this.input.dispose();
    this.audio.dispose();
    for (const fn of this.cleanup) fn();
    this.cleanup = [];
    this.rocketGeo.dispose();
    this.rocketMat.dispose();
    this.blasterGeo.dispose();
    this.blasterMat.dispose();
    this.mineBaseGeo.dispose();
    this.mineBaseMat.dispose();
    this.mineLedGeo.dispose();
    this.shadowGeo.dispose();
    this.shadowMat.dispose();
    this.shieldGeo.dispose();
    this.ringGeo.dispose();
    this.crateGeo.dispose();
    this.crateMat.dispose();
    this.floorTex.dispose();
    this.crateTex.dispose();
    this.padTex.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    if ((window as unknown as { cocoArena?: ArenaEngine }).cocoArena === this) {
      delete (window as unknown as { cocoArena?: ArenaEngine }).cocoArena;
    }
  }
}
