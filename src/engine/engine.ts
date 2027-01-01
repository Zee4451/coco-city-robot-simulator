// Simulation orchestrator: fixed-step physics, agents, gameplay, cameras and rendering.
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { D, HALF, hash } from "../world/district";
import { SURF_NAMES, SURF_ROLL, Surf, buildRaster, computeReachable, heightAt, nearestWalkable, surfaceAt } from "../world/raster";
import { City } from "../world/city";
import { Environment, type TimeOfDay, type Weather } from "../world/environment";
import { PROP_COLLIDER, propGeometry, type PropKind } from "../world/props";
import { signTex, box, merge, part, cyl, blobGeometry, blobMaterial } from "../world/textures";
import { buildRobot, type RobotModel, WHEEL_R } from "../robot/model";
import { MAX_SPEED, RobotBody, type DriveCommand } from "../robot/physics";
import { Battery } from "../robot/battery";
import { Sensors } from "../robot/sensors";
import { Autonomy } from "../robot/autonomy";
import { Nav, type Pt } from "../nav/nav";
import { Traffic } from "../agents/traffic";
import { Pedestrians } from "../agents/pedestrians";
import { buildLocations, type Place } from "../gameplay/locations";
import { CHALLENGES, makeMission, score, type CargoAction, type Challenge } from "../gameplay/missions";
import { AudioSystem } from "./audio";
import { getFppLayout, type FppRect } from "./fppLayout";
import { Input } from "./input";
import { authClient, type LeaderboardClient } from "./leaderboard";
import { PROFILES, storeSave, storeSettings, freshSave, type Action, type Profile, type Quality, type Settings } from "./settings";
import { detectTouchDevice, useUI, type DriveMode, type GameMode, type Telemetry, type ViewMode } from "./store";

const DT = 1 / 60;
const CAMERAS = ["chase", "close", "front camera", "overhead", "cinematic"] as const;
const VIEW_MODES: readonly ViewMode[] = ["normal", "zoom", "parcel", "rear"];
export interface Obstacle { kind: PropKind; x: number; z: number; mesh: THREE.Mesh; col: RAPIER.Collider | null; challenge: boolean }

export class Engine {
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(62, 1, 0.1, 2500);
  private composer: EffectComposer | null = null;
  private profile!: Profile;
  bootedQuality: Quality = "low";
  private world!: RAPIER.World;
  private events!: RAPIER.EventQueue;
  city!: City;
  private env!: Environment;
  private model!: RobotModel;
  robot!: RobotBody;
  battery = new Battery();
  sensors!: Sensors;
  nav!: Nav;
  autonomy!: Autonomy;
  traffic!: Traffic;
  peds!: Pedestrians;
  private input!: Input;
  audio = new AudioSystem();
  leaderboard!: LeaderboardClient;
  places = { restaurants: [] as Place[], customers: [] as Place[] };
  hub = { x: 0, z: 0, yaw: 0 };
  chargers: Pt[] = [];
  obstacles: Obstacle[] = [];
  private kinds = new Map<number, string>();
  private pedPool: RAPIER.RigidBody[] = [];
  private carPool: RAPIER.RigidBody[] = [];
  driveMode: DriveMode = "manual";
  private lights = false;
  private camMode = 0;
  fpp = false;
  speedCap = MAX_SPEED;
  botOff = false;
  viewMode: ViewMode = "normal";
  parcelCam = false;
  private isTouchDevice = detectTouchDevice();
  private fppSize = new THREE.Vector2();
  private lastCapAlertAt = -10;
  private wasAirborne = false;
  private lidOpen = 0;
  private swapT = 0;
  private charging = false;
  private raf = 0;
  private last = 0;
  private acc = 0;
  simTime = 0;
  private hudT = 0;
  private saveT = 0;
  private frames = 0;
  private fpsT = 0;
  private fps = 0;
  private ms = 0;
  private alertId = 0;
  private feedIndex = 0;
  private feeds = new Map<string, HTMLCanvasElement>();
  private marker = new THREE.Group();
  private blob = new THREE.Mesh(blobGeometry(0.95, 1.15), blobMaterial());
  private chargeFx = new THREE.Group();
  private slowT = 0;
  private routeLine!: THREE.Mesh;
  private routeKey = "";
  private staff!: THREE.Group;
  private customer!: THREE.Group;
  private customerT = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private renderPos = new THREE.Vector3();
  private renderQuat = new THREE.Quaternion();
  private collisionCooldown = 0;
  private batteryWarned = 0;
  private challenge: Challenge | null = null;
  private surpriseDone = false;
  private cine = 0;
  private gpuName = "unknown";
  private webgpu = false;
  private disposed = false;
  private observeWait = 0;
  private manualRouteT = 0;
  private construction: Pt | null = null;
  private trainingStart = { x: 0, z: 0, yaw: 0 };
  private distance = 0;
  private mapNavDone = false;
  private offerTimer: ReturnType<typeof setTimeout> | null = null;

  async init(container: HTMLElement) {
    const step = async (p: number, text: string) => { useUI.setState({ progress: p, loadingText: text }); await new Promise((r) => setTimeout(r, 16)); };
    const settings = useUI.getState().settings;
    this.bootedQuality = settings.quality;
    this.profile = PROFILES[settings.quality];
    this.distance = useUI.getState().save.distance;
    this.leaderboard = authClient;
    this.leaderboard.attach((leaderboard) => useUI.setState({ leaderboard }), settings.livery);
    await step(0.05, "Initialising physics engine");
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = DT;
    this.events = new RAPIER.EventQueue(true);

    await step(0.15, "Creating WebGL2 renderer");
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { antialias: this.profile.antialias, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 is not available in this browser. Enable hardware acceleration or try the latest Chrome or Edge.");
    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: this.profile.antialias });
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    this.gpuName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    this.webgpu = "gpu" in navigator;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = !!this.profile.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;
    canvas.className = "absolute inset-0 h-full w-full touch-none";
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); useUI.setState({ error: "The graphics context was lost. Reload the page (try the Low quality profile)." }); });
    container.appendChild(canvas);

    await step(0.25, "Importing Santa Monica street data");
    buildRaster();
    await step(0.45, "Surveying delivery locations");
    computeReachable(...this.startProbe());
    this.findHub();
    computeReachable(this.hub.x, this.hub.z);
    const loc = buildLocations();
    this.places = loc;
    this.chargers = [{ x: this.hub.x, z: this.hub.z }];
    for (const [x, z] of [[180, -140], [-170, 150]]) { const p = nearestWalkable(x, z, 24, 60); if (p) this.chargers.push(p); }

    await step(0.6, "Generating city geometry");
    this.city = new City(this.profile, this.world, this.kinds);
    this.city.signSpots = loc.signs;
    this.city.layout([{ x: this.hub.x, z: this.hub.z }, ...loc.restaurants, ...loc.customers, ...this.chargers]);
    this.scene.add(this.city.root);
    this.env = new Environment(this.renderer, this.scene, this.profile);
    this.env.set(useUI.getState().time, useUI.getState().weather, this.city);

    await step(0.72, "Assembling your Coco robot");
    this.model = buildRobot(!this.profile.simple, true);
    this.scene.add(this.model.group, this.blob, this.chargeFx);
    const fx = new THREE.MeshBasicMaterial({ color: 0x2bff9a, transparent: true, opacity: 0.8, depthWrite: false });
    for (let i = 0; i < 3; i++) this.chargeFx.add(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.012, 6, 36).rotateX(Math.PI / 2), fx));
    this.robot = new RobotBody(this.world, this.hub.x, this.hub.z, this.hub.yaw);
    this.sensors = new Sensors(this.profile.lidarRays);
    this.scene.add(this.sensors.group);
    this.battery.level = Math.max(0.3, useUI.getState().save.battery);
    this.buildFacilities();

    await step(0.82, "Waking up the neighbourhood");
    this.nav = new Nav();
    this.autonomy = new Autonomy(this.nav, (m, l) => this.alert(m, l));
    this.traffic = new Traffic(this.profile.cars, !!this.profile.shadows);
    this.peds = new Pedestrians(this.nav, this.profile.peds, this.profile.shadows >= 2048);
    this.scene.add(this.traffic.group, this.peds.group);
    for (let i = 0; i < 20; i++) this.pedPool.push(this.kinematic(RAPIER.ColliderDesc.capsule(0.6, 0.24), "pedestrian"));
    for (let i = 0; i < 10; i++) this.carPool.push(this.kinematic(RAPIER.ColliderDesc.cuboid(0.9, 0.8, 2.1), "vehicle"));
    this.placeTemporaryObstacles();
    this.buildMarkers();

    await step(0.9, "Streaming nearby blocks");
    while (this.city.update(this.hub.x, this.hub.z, 3) > 0) await step(0.93, "Streaming nearby blocks");

    if (this.profile.bloom) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      if (this.profile.ao) { const ao = new GTAOPass(this.scene, this.camera, window.innerWidth, window.innerHeight); ao.blendIntensity = 0.8; this.composer.addPass(ao); }
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 512), 0.28, 0.45, 0.92));
      this.composer.addPass(new OutputPass());
    }
    this.input = new Input(
      canvas,
      () => useUI.getState().settings,
      () => useUI.getState().screen === "playing" && useUI.getState().panel === "none",
      () => useUI.getState().screen === "playing",
    );
    this.input.onAction = (a) => this.action(a);
    this.input.onToggleBotOff = () => this.toggleBotOff();
    this.input.onHorn = () => this.triggerHorn();
    this.input.onToggleLid = () => this.toggleLid();
    this.input.onCloseLidOrInteract = () => this.closeLidOrInteract();
    this.input.onLights = (on) => this.setLights(on);
    this.input.onSpeedCapDelta = (delta) => this.adjustSpeedCap(delta);
    this.input.onZoom = (delta) => this.zoomBy(delta);
    this.input.onStepViewForward = () => this.stepViewForward();
    this.input.onStepViewBack = () => this.stepViewBack();
    this.input.onToggleFpp = () => this.toggleFpp();
    this.input.onOverrideChange = (on) => {
      if (on) this.input.rumble({ duration: 80, strong: 0.35, weak: 0.55, priority: 2, key: "ovr-on", cooldownMs: 250 });
      this.syncControls();
    };
    this.input.onPadChange = (connected, name) => {
      this.syncControls();
      if (connected && useUI.getState().screen === "playing") this.alert(`Controller connected: ${name || "Gamepad"}`);
    };
    window.addEventListener("resize", this.resize);
    document.addEventListener("visibilitychange", this.visibility);
    this.model.setLivery(settings.livery);
    this.applySettings(settings);
    this.syncControls();
    await step(1, "Ready");
    if (this.disposed) return;
    useUI.setState({ screen: "menu" });
    void this.leaderboard.sync();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private startProbe(): [number, number] {
    for (let r = 0; r < 60; r += 2) for (let a = 0; a < 6.28; a += 0.3) {
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (surfaceAt(x, z) === Surf.SIDEWALK) return [x, z];
    }
    return [0, 0];
  }

  /** Flat open area near the district centre for the operations depot, facing a street */
  private findHub() {
    const open = (x: number, z: number) => {
      for (let dx = -5; dx <= 5; dx += 1) for (let dz = -4.5; dz <= 4.5; dz += 1) {
        const s = surfaceAt(x + dx, z + dz);
        if (s === Surf.BUILDING || s === Surf.ROAD || s === Surf.CROSSING) return false;
      }
      return true;
    };
    for (let r = 0; r < 200; r += 3) for (let a = 0; a < 6.28; a += 0.2) {
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!open(x, z) || !nearestWalkable(x, z, 30, 1)) continue;
      // face the direction with the longest clear run
      let best = 0, bl = -1;
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        let l = 0;
        while (l < 30 && surfaceAt(x + Math.sin(yaw) * l, z + Math.cos(yaw) * l) !== Surf.BUILDING) l++;
        if (l > bl) { bl = l; best = yaw; }
      }
      this.hub = { x, z, yaw: best };
      return;
    }
  }

  private kinematic(desc: RAPIER.ColliderDesc, kind: string) {
    const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -200, 0));
    this.kinds.set(this.world.createCollider(desc, b).handle, kind);
    return b;
  }

  private buildFacilities() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
    const h = this.hub;
    const depot = new THREE.Group();
    depot.position.set(h.x, heightAt(h.x, h.z), h.z);
    depot.rotation.y = h.yaw;
    const parts = [part(box(9, 0.03, 8), 0x3b3f46, 0, 0.0, 0), part(box(9.2, 0.18, 3.4), 0xe3268f, 0, 3.1, -2.6), part(box(9, 2.6, 0.18), 0xf1eef2, 0, 1.3, -4.1)];
    for (const x of [-4.3, 4.3]) for (const z of [-4, -1.2]) parts.push(part(cyl(0.07, 0.07, 3.1), 0x9aa0a8, x, 1.55, z));
    for (const x of [-3, -1.5, 1.5, 3]) parts.push(part(box(0.5, 0.8, 0.22), 0x22262c, x, 0.4, -3.85), part(box(0.3, 0.06, 0.02), 0x2bff9a, x, 0.68, -3.73));
    for (const x of [-4.45, 4.45]) for (let z = -3; z <= 3; z += 1.5) parts.push(part(box(0.1, 0.05, 1), 0xe3268f, x, 0.04, z));
    const shell = new THREE.Mesh(merge(parts), mat);
    shell.castShadow = shell.receiveShadow = true;
    depot.add(shell);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.4), new THREE.MeshBasicMaterial({ map: signTex("COCO OPS HUB", "#e3268f", "#fff", "DOWNTOWN SANTA MONICA") }));
    sign.position.set(0, 1.85, -3.99);
    depot.add(sign);
    for (const x of [-3, 3]) { const r = buildRobot(false); r.group.position.set(x, WHEEL_R, -3); depot.add(r.group); }
    this.scene.add(depot);
    const wall = this.world.createCollider(RAPIER.ColliderDesc.cuboid(4.5, 1.3, 0.12).setTranslation(h.x - Math.sin(h.yaw) * 4.1, depot.position.y + 1.3, h.z - Math.cos(h.yaw) * 4.1).setRotation({ x: 0, y: Math.sin(h.yaw / 2), z: 0, w: Math.cos(h.yaw / 2) }));
    this.kinds.set(wall.handle, "building");
    // public charging pads
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x2bff9a, transparent: true, opacity: 0.7, side: THREE.DoubleSide });
    this.chargers.forEach((c, i) => {
      const y = heightAt(c.x, c.z);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2), ringMat);
      ring.position.set(c.x, y + 0.05, c.z);
      this.scene.add(ring);
      if (i) {
        const post = new THREE.Mesh(merge([part(box(0.3, 1.2, 0.3), 0xf1eef2, 0, 0.6, 0), part(box(0.34, 0.2, 0.34), 0x2bff9a, 0, 1.3, 0)]), mat);
        post.position.set(c.x + 1.15, y, c.z);
        post.castShadow = true;
        this.scene.add(post);
      }
    });
  }

  addObstacle(kind: PropKind, x: number, z: number, yaw: number, challenge = false) {
    const mesh = new THREE.Mesh(propGeometry(kind), this.city.mats.prop);
    mesh.position.set(x, heightAt(x, z), z);
    mesh.rotation.y = yaw;
    mesh.castShadow = true;
    this.scene.add(mesh);
    const h = PROP_COLLIDER[kind];
    let col: RAPIER.Collider | null = null;
    if (h) {
      col = this.world.createCollider(RAPIER.ColliderDesc.cuboid(...h).setTranslation(x, mesh.position.y + h[1], z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }));
      this.kinds.set(col.handle, kind === "bags" ? "trash bags" : kind === "van" ? "delivery van" : kind);
    }
    this.obstacles.push({ kind, x, z, mesh, col, challenge });
  }

  private removeObstacles(filter: (o: Obstacle) => boolean) {
    this.obstacles = this.obstacles.filter((o) => {
      if (!filter(o)) return true;
      this.scene.remove(o.mesh); o.mesh.geometry.dispose();
      if (o.col) { this.kinds.delete(o.col.handle); this.world.removeCollider(o.col, false); }
      return false;
    });
  }

  private placeTemporaryObstacles() {
    const kinds: PropKind[] = ["bags", "scooter", "boxes", "barrier", "scooter", "cone", "bags"];
    let n = 0;
    for (let i = 0; i < 900 && n < 70; i++) {
      const x = (hash(i, 21) - 0.5) * HALF * 1.7, z = (hash(i, 22) - 0.5) * HALF * 1.7;
      if (surfaceAt(x, z) !== Surf.SIDEWALK || Math.hypot(x - this.hub.x, z - this.hub.z) < 14) continue;
      if ([...this.places.restaurants, ...this.places.customers].some((p) => Math.hypot(p.x - x, p.z - z) < 5)) continue;
      this.addObstacle(kinds[n % kinds.length], x, z, hash(i) * 6.28);
      n++;
    }
    // a road-works site and double-parked delivery vans
    const w = nearestWalkable(this.hub.x + 45, this.hub.z + 30, 12, 30);
    if (w) {
      this.construction = w;
      this.addObstacle("barrier", w.x, w.z, 0); this.addObstacle("cone", w.x + 1.3, w.z + 0.4, 0); this.addObstacle("boxes", w.x - 1.2, w.z + 0.9, 1);
    }
    let vans = 0;
    for (let i = 0; i < 600 && vans < 6; i++) {
      const x = (hash(i, 31) - 0.5) * HALF * 1.5, z = (hash(i, 32) - 0.5) * HALF * 1.5;
      const along = surfaceAt(x + 3, z) === Surf.PARKING && surfaceAt(x - 3, z) === Surf.PARKING;
      if (surfaceAt(x, z) === Surf.PARKING && along) { this.addObstacle("van", x, z, Math.PI / 2); vans++; }
    }
  }

  private buildMarkers() {
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.4, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3fae, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
    ring.position.y = 0.06;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.1, 30, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xff3fae, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.y = 16.5;
    this.marker.add(ring, beam);
    this.marker.visible = false;
    this.routeLine = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x41d8ff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    this.routeLine.frustumCulled = false;
    const person = (shirt: number, apron: boolean) => {
      const g = new THREE.Group();
      const P = [part(new THREE.CapsuleGeometry(0.19, 0.4, 4, 10).scale(1.3, 1, 0.8), shirt, 0, 1.18, 0), part(new THREE.SphereGeometry(0.13, 12, 10), 0xc68e6a, 0, 1.64, 0), part(new THREE.SphereGeometry(0.14, 10, 8, 0, 6.3, 0, 1.6), 0x2a1a10, 0, 1.67, -0.02)];
      for (const x of [-0.1, 0.1]) P.push(part(box(0.13, 0.82, 0.15), 0x26354a, x, 0.43, 0));
      for (const x of [-0.275, 0.275]) P.push(part(box(0.08, 0.62, 0.09), shirt, x, 1.1, 0));
      if (apron) P.push(part(box(0.3, 0.55, 0.03), 0x1d1d1f, 0, 0.95, 0.2), part(box(0.24, 0.2, 0.2), 0xc69c6d, 0, 1.0, 0.33));
      const m = new THREE.Mesh(merge(P), this.city.mats.prop);
      m.castShadow = true;
      g.add(m);
      g.visible = false;
      return g;
    };
    this.staff = person(0x2f8f6d, true);
    this.customer = person(0x3d7ab8, false);
    this.scene.add(this.marker, this.routeLine, this.staff, this.customer);
  }

  // ---------------- public API used by the UI ----------------
  alert(msg: string, level: "info" | "warn" | "error" = "info") {
    const s = useUI.getState();
    if (s.alerts.some((a) => a.msg === msg && this.simTime - a.at < 6)) return;
    useUI.setState({ alerts: [...s.alerts.slice(-30), { id: ++this.alertId, msg, level, at: this.simTime }] });
    if (s.screen === "playing") this.audio.sfx(level === "info" ? "beep" : "alert");
  }

  start(mode: GameMode, challengeId?: string) {
    this.audio.start();
    this.audio.setVolume(useUI.getState().settings.volume);
    this.clearOfferTimer();
    this.autonomy.clear();
    this.clearChallenge();
    this.driveMode = "manual";
    this.camMode = 0;
    this.fpp = false;
    this.botOff = false;
    this.viewMode = "normal";
    this.parcelCam = false;
    this.mapNavDone = false;
    this.input.clearTouch();
    this.input.orbitYaw = 0; this.input.orbitPitch = 0; this.input.zoom = 1;
    useUI.setState({ screen: "playing", mode, mission: null, result: null, panel: "none", fpp: false, alerts: [], training: 0, challenge: null, cargo: { locked: true, open: false, loaded: false } });
    this.model.setCargoLight(false);
    this.syncControls();
    this.robot.setCargo(0);
    this.model.food.visible = false;
    this.robot.reset(this.hub.x, this.hub.z, this.hub.yaw);
    this.trainingStart = { ...this.hub };
    if (this.battery.level < 0.25) this.battery.level = 1;
    if (mode === "shift") this.offer();
    if (mode === "observe") { this.driveMode = "autonomous"; this.observeWait = 1; this.alert("Autonomous observation: press Q or drive to take over"); }
    if (mode === "training") this.alert("Training: follow the checklist on the left");
    if (mode === "free") this.alert("Free roam – explore Downtown Santa Monica. Press M to set a destination.");
    if (mode === "challenge") {
      const c = CHALLENGES.find((x) => x.id === challengeId)!;
      this.challenge = c;
      this.surpriseDone = false;
      this.setEnvironment(c.time, c.weather);
      if (c.battery) this.battery.level = c.battery;
      useUI.setState({ challenge: { id: c.id, status: "active" } });
      this.offer();
      this.alert(`Challenge: ${c.name}`);
    }
  }

  restart() {
    const s = useUI.getState();
    this.start(s.mode, s.challenge?.id);
  }

  toMenu() {
    this.clearOfferTimer();
    this.autonomy.clear();
    this.clearChallenge();
    this.driveMode = "manual";
    this.fpp = false;
    this.botOff = false;
    this.viewMode = "normal";
    this.parcelCam = false;
    this.input.clearTouch();
    this.marker.visible = false;
    this.persist();
    this.charging = false;
    this.robot.setCargo(0);
    this.model.food.visible = false;
    this.model.setCargoLight(false);
    this.robot.reset(this.hub.x, this.hub.z, this.hub.yaw);
    useUI.setState({ screen: "menu", mission: null, result: null, panel: "none", fpp: false, challenge: null, cargo: { locked: true, open: false, loaded: false } });
    this.syncControls();
  }

  private clearChallenge() {
    this.challenge = null;
    this.removeObstacles((o) => o.challenge);
    this.peds?.clearScripted();
  }

  pause(p: boolean) {
    useUI.setState({ screen: p ? "paused" : "playing" });
    this.audio.suspend(p);
    if (p) this.input?.stopRumble();
  }

  private clearOfferTimer() {
    if (this.offerTimer !== null) { clearTimeout(this.offerTimer); this.offerTimer = null; }
  }

  setEnvironment(time: TimeOfDay, weather: Weather) {
    useUI.setState({ time, weather });
    this.env.set(time, weather, this.city);
    if (time === "night" && !this.lights) this.toggleLights(useUI.getState().screen !== "playing");
  }

  private isTouchActive(s: Settings) {
    return s.controlMode === "touch" || (s.controlMode === "auto" && this.isTouchDevice);
  }

  private syncControls() {
    const s = useUI.getState();
    const next = {
      padConnected: this.input?.padConnected ?? false,
      padName: this.input?.padName ?? "",
      isTouchDevice: this.isTouchDevice,
      touchActive: this.isTouchActive(s.settings),
      speedCap: Math.round(this.speedCap * 100) / 100,
      botOff: this.botOff,
      viewMode: this.viewMode,
      parcelCam: this.viewMode === "parcel",
      overrideActive: !!(this.input?.padOverride || this.input?.touchOverride),
      lightsOn: this.lights,
    };
    const cur = s.controls;
    if (
      cur.padConnected === next.padConnected &&
      cur.padName === next.padName &&
      cur.isTouchDevice === next.isTouchDevice &&
      cur.touchActive === next.touchActive &&
      cur.speedCap === next.speedCap &&
      cur.botOff === next.botOff &&
      cur.viewMode === next.viewMode &&
      cur.parcelCam === next.parcelCam &&
      cur.overrideActive === next.overrideActive &&
      cur.lightsOn === next.lightsOn
    ) return;
    useUI.setState({ controls: next });
  }

  setLights(on: boolean, quiet = false) {
    if (this.lights === on) return;
    this.lights = on;
    if (!quiet) {
      this.audio.sfx("step");
      this.input?.rumble({ duration: 25, strong: 0.05, weak: 0.16, priority: 1 });
    }
    this.syncControls();
  }

  toggleLights(quiet = false) { this.setLights(!this.lights, quiet); }
  toggleLidar() { this.sensors.visible = !this.sensors.visible; }

  toggleLid() {
    const c = useUI.getState().cargo;
    if (Math.abs(this.robot.speed) > 0.15) {
      this.alert("Stop the robot before operating the cargo lid", "warn");
      return;
    }
    if (c.open) {
      this.cargoAction("close");
      this.cargoAction("lock");
    } else {
      this.cargoAction("unlock");
      this.cargoAction("open");
    }
  }

  closeLidOrInteract() {
    const s = useUI.getState();
    const inCargoStage = !!s.mission && (s.mission.stage === "loading" || s.mission.stage === "handoff");
    if (s.cargo.open && !inCargoStage && Math.abs(this.robot.speed) < 0.2) {
      this.cargoAction("close");
      this.cargoAction("lock");
      return;
    }
    this.interact();
  }

  setSpeedCap(v: number) {
    const next = THREE.MathUtils.clamp(v, 0.5, MAX_SPEED);
    if (Math.abs(next - this.speedCap) < 0.005) return;
    this.speedCap = next;
    this.syncControls();
    const s = useUI.getState();
    if (s.screen === "playing") {
      this.input?.rumble({ duration: 25, strong: 0.05, weak: 0.18, priority: 1, key: "speed-cap", cooldownMs: 140 });
      if (this.simTime - this.lastCapAlertAt > 0.35) {
        this.lastCapAlertAt = this.simTime;
        const msg = `Speed cap: ${next.toFixed(1)} m/s`;
        const filtered = s.alerts.filter((a) => !a.msg.startsWith("Speed cap:")).slice(-30);
        useUI.setState({ alerts: [...filtered, { id: ++this.alertId, msg, level: "info", at: this.simTime }] });
      }
    }
  }

  adjustSpeedCap(delta: number) {
    this.setSpeedCap(this.speedCap + delta);
  }

  setBotOff(off: boolean) {
    if (this.botOff === off) return;
    this.botOff = off;
    this.audio.sfx("power");
    if (off) this.input?.rumble({ duration: 160, strong: 0.8, weak: 0.4, priority: 5 });
    else this.input?.rumble({ duration: 80, strong: 0.3, weak: 0.5, priority: 3 });
    this.alert(off ? "Bot OFF (E-Stop)" : "Bot ON", off ? "warn" : "info");
    this.syncControls();
  }

  toggleBotOff() {
    this.setBotOff(!this.botOff);
  }

  setViewMode(m: ViewMode) {
    const next: ViewMode = useUI.getState().screen === "playing" ? m : "normal";
    if (this.viewMode === next) return;
    this.viewMode = next;
    this.parcelCam = next === "parcel";
    const s = useUI.getState();
    this.model.setCargoLight(this.parcelCam || s.cargo.open);
    if (s.screen === "playing") {
      this.audio.sfx("step");
      this.input?.rumble({ duration: 35, strong: 0.08, weak: 0.25, priority: 1 });
      const label =
        next === "zoom" ? "Zoom 2.5× · Traffic light"
        : next === "parcel" ? `Cargo bay · ${s.cargo.loaded ? "Loaded" : "Empty"}`
        : next === "rear" ? "Back camera · Reverse"
        : "Normal view";
      const filtered = s.alerts.filter((a) => !/^(Zoom 2\.5×|Cargo bay|Back camera|Normal view)/.test(a.msg)).slice(-30);
      useUI.setState({ alerts: [...filtered, { id: ++this.alertId, msg: label, level: "info", at: this.simTime }] });
    }
    this.syncControls();
  }

  stepViewForward() {
    const idx = VIEW_MODES.indexOf(this.viewMode);
    if (idx < VIEW_MODES.length - 1) this.setViewMode(VIEW_MODES[idx + 1]);
  }

  stepViewBack() {
    const idx = VIEW_MODES.indexOf(this.viewMode);
    if (idx > 0) this.setViewMode(VIEW_MODES[idx - 1]);
  }

  setParcelCam(on: boolean) {
    this.setViewMode(on ? "parcel" : "normal");
  }

  toggleParcelCam() {
    this.setViewMode(this.viewMode === "parcel" ? "normal" : "parcel");
  }

  triggerHorn() {
    this.audio.sfx("horn");
    this.input?.rumble({ duration: 240, strong: 0.25, weak: 0.55, priority: 3, key: "horn", cooldownMs: 180 });
  }

  zoomBy(delta: number) {
    const next = THREE.MathUtils.clamp(this.input.zoom + delta, 0.55, 2.4);
    this.input.zoom = next;
    if (this.viewMode === "zoom" && delta > 0 && next >= 1.0) {
      this.setViewMode("normal");
    }
  }

  haptic(ms = 25) {
    this.input?.rumble({ duration: ms, strong: 0.12, weak: 0.28, priority: 1 });
  }

  testRumble() {
    this.input?.rumblePattern([
      { delayMs: 0, opts: { duration: 80, strong: 0.2, weak: 0.55, priority: 5 } },
      { delayMs: 220, opts: { duration: 160, strong: 0.85, weak: 0.5, priority: 5 } },
    ]);
  }

  setTouchThrottle(v: number) { this.input?.setTouchThrottle(v); }
  setTouchSteer(w: number) { this.input?.setTouchSteer(w); }
  setTouchOverride(on: boolean) {
    this.input?.setTouchOverride(on);
    this.syncControls();
  }
  setTouchBrake(on: boolean) { this.input?.setTouchBrake(on); }

  setFpp(on: boolean) {
    const next = on && useUI.getState().screen === "playing";
    if (next === this.fpp && useUI.getState().fpp === next) {
      this.syncControls();
      return;
    }
    this.fpp = next;
    useUI.setState({ fpp: next });
    this.audio.sfx("step");
    this.syncControls();
  }

  toggleFpp() {
    if (useUI.getState().screen !== "playing") return;
    this.setFpp(!this.fpp);
  }

  setDriveMode(m: DriveMode, silent = false) {
    if (m === this.driveMode) return;
    if (m === "autonomous") {
      const t = this.destination();
      if (!t) { this.alert("Set a destination first (press M and click the map)", "warn"); return; }
      void this.autonomy.setTarget(this.robot.pos, t);
    } else if (this.driveMode === "autonomous" && !silent) this.alert("Manual control restored");
    this.driveMode = m;
    this.audio.sfx("beep");
  }

  private destination(): Pt | null {
    if (this.autonomy.target) return this.autonomy.target; // includes map overrides during a mission
    const m = useUI.getState().mission;
    if (m && m.stage !== "offer") return ["to_customer", "arrived", "waiting_customer", "handoff"].includes(m.stage) ? m.customer : m.restaurant;
    return null;
  }

  /** Set a navigation destination from the map */
  navigateTo(x: number, z: number, fromMap = false) {
    const p = nearestWalkable(x, z, 32, 20);
    if (!p) { this.alert("That spot is not reachable", "warn"); return; }
    void this.autonomy.setTarget(this.robot.pos, p);
    if (fromMap) { this.mapNavDone = true; this.trainingCheck(); }
    this.alert("Destination set – route calculated");
  }

  offer() {
    const m = makeMission(this.places.restaurants, this.places.customers, this.robot.pos, this.challenge ? 190 : 260);
    if (this.challenge?.limit) m.limit = this.challenge.limit;
    useUI.setState({ mission: m, result: null });
    this.audio.sfx("order");
    this.input?.rumblePattern([
      { delayMs: 0, opts: { duration: 100, strong: 0.15, weak: 0.45, priority: 2 } },
      { delayMs: 220, opts: { duration: 100, strong: 0.15, weak: 0.45, priority: 2 } },
    ]);
    this.alert(`New order from ${m.restaurant.name}`);
  }

  accept() {
    const m = useUI.getState().mission;
    if (!m || m.stage !== "offer") return;
    useUI.setState({ mission: { ...m, stage: "to_pickup" } });
    void this.autonomy.setTarget(this.robot.pos, m.restaurant).then(() => this.setupChallengeRoute());
    this.audio.sfx("beep");
    if (this.driveMode === "autonomous" && useUI.getState().mode === "observe") this.observeWait = 0;
  }

  decline() {
    useUI.setState({ mission: null });
    this.clearOfferTimer();
    if (useUI.getState().mode === "shift") {
      this.offerTimer = setTimeout(() => {
        this.offerTimer = null;
        const s = useUI.getState();
        if (!this.disposed && s.screen === "playing" && s.mode === "shift" && !s.mission) this.offer();
      }, 2500);
    }
  }

  private setupChallengeRoute() {
    const c = this.challenge, path = this.autonomy.path;
    if (!c?.setup || path.length < 2 || this.obstacles.some((o) => o.challenge) || this.peds.peds.some((p) => p.scripted)) return;
    const at = (f: number) => {
      let total = 0;
      for (let i = 1; i < path.length; i++) total += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
      let d = total * f;
      for (let i = 1; i < path.length; i++) {
        const l = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
        if (d <= l) return { x: path[i - 1].x + ((path[i].x - path[i - 1].x) * d) / l, z: path[i - 1].z + ((path[i].z - path[i - 1].z) * d) / l, yaw: Math.atan2(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z) };
        d -= l;
      }
      return { ...path[path.length - 1], yaw: 0 };
    };
    if (c.setup === "blocked") for (const f of [0.45, 0.7]) {
      const p = at(f);
      for (const o of [-1.7, 0, 1.7]) this.addObstacle("barrier", p.x + Math.cos(p.yaw) * o, p.z - Math.sin(p.yaw) * o, p.yaw, true);
    }
    if (c.setup === "narrow") for (const f of [0.25, 0.45, 0.65, 0.82]) {
      const p = at(f), shift = f > 0.5 ? 0.15 : -0.15;
      for (const o of [-1.45, 1.45]) this.addObstacle("barrier", p.x + Math.cos(p.yaw) * (o + shift), p.z - Math.sin(p.yaw) * (o + shift), p.yaw, true);
    }
    if (c.setup === "crowd") for (let i = 0; i < 18; i++) {
      const p = at(0.12 + (i / 18) * 0.8), side = (i % 3) - 1;
      const a = { x: p.x + Math.cos(p.yaw) * side, z: p.z - Math.sin(p.yaw) * side };
      this.peds.scripted(i % 4 === 0 ? "phone" : "shopper", a, { x: a.x + Math.sin(p.yaw) * 6, z: a.z + Math.cos(p.yaw) * 6 }, 0.35 + (i % 3) * 0.2);
    }
  }

  cargoAction(a: CargoAction) {
    const s = useUI.getState(), c = { ...s.cargo }, m = s.mission ? { ...s.mission } : null;
    if (Math.abs(this.robot.speed) > 0.15 && a !== "lock") { this.alert("Stop the robot before operating the cargo lid", "warn"); return; }
    if (a === "unlock") { c.locked = false; this.audio.sfx("lock"); this.input?.rumble({ duration: 50, strong: 0.35, weak: 0.5, priority: 2 }); }
    if (a === "lock") { if (c.open) { this.alert("Close the lid before locking", "warn"); return; } c.locked = true; this.audio.sfx("lock"); this.input?.rumble({ duration: 50, strong: 0.35, weak: 0.5, priority: 2 }); }
    if (a === "open") { if (c.locked) { this.alert("Cargo is locked", "warn"); return; } c.open = true; this.audio.sfx("lid"); this.input?.rumble({ duration: 90, strong: 0.15, weak: 0.35, priority: 2 }); }
    if (a === "close") { c.open = false; this.audio.sfx("lid"); this.input?.rumble({ duration: 90, strong: 0.15, weak: 0.35, priority: 2 }); }
    if (a === "load") {
      if (!m || m.stage !== "loading" || !c.open) return;
      c.loaded = true; this.model.food.visible = true; this.robot.setCargo(m.weight); this.audio.sfx("step");
    }
    if (a === "unload") {
      if (!m || m.stage !== "handoff" || !c.open) return;
      c.loaded = false; this.model.food.visible = false; this.robot.setCargo(0); this.audio.sfx("step");
    }
    useUI.setState({ cargo: c });
    if (m && m.stage === "loading" && c.loaded && !c.open && c.locked) {
      m.stage = "to_customer"; useUI.setState({ mission: m });
      this.alert("Cargo secured – head to the customer");
      void this.autonomy.setTarget(this.robot.pos, m.customer).then(() => this.setupChallengeRoute());
    }
    if (m && m.stage === "handoff" && !c.loaded && !c.open && c.locked) this.finishMission();
  }

  private finishMission() {
    const s = useUI.getState(), m = s.mission!;
    const r = score(m);
    const runPayload = {
      mode: s.mode,
      challengeId: s.challenge?.id ?? null,
      restaurant: r.restaurant,
      customer: r.customer,
      distance: m.distance,
      elapsed: r.time,
      limit: m.limit,
      condition: r.condition,
      collisions: r.collisions,
      rating: r.rating,
      pay: r.pay,
      tip: r.tip,
      onTime: r.onTime,
    };
    const save = { ...s.save, earnings: s.save.earnings + r.pay + r.tip, deliveries: s.save.deliveries + 1, history: [{ restaurant: r.restaurant, customer: r.customer, rating: r.rating, pay: r.pay + r.tip, time: r.time }, ...s.save.history].slice(0, 20) };
    let challenge = s.challenge;
    if (challenge?.status === "active") {
      const won = r.rating >= 3.5;
      challenge = { ...challenge, status: won ? "won" : "lost" };
      if (won) save.challenges = { ...save.challenges, [challenge.id]: Math.max(save.challenges[challenge.id] ?? 0, r.rating) };
    }
    useUI.setState({ result: r, mission: null, save, challenge });
    this.autonomy.clear();
    this.customerT = -4;
    if (this.driveMode === "autonomous" && s.mode !== "observe") this.driveMode = "manual";
    this.audio.sfx("success");
    if (challenge?.status === "lost") {
      this.input?.rumble({ duration: 280, strong: 0.75, weak: 0.3, priority: 4 });
    } else {
      this.input?.rumble({ duration: 260, strong: 0.35, weak: 0.7, priority: 4 });
    }
    this.alert("Delivery completed");
    this.persist();
    void this.leaderboard.recordRun(runPayload);
  }

  /** Context-sensitive interaction shared by the E key, gamepad and on-screen prompt */
  private context(): { label: string; run: () => void } | null {
    const s = useUI.getState(), m = s.mission, c = s.cargo;
    const stopped = Math.abs(this.robot.speed) < 0.2;
    const near = (p: Pt, r = 2.4) => Math.hypot(p.x - this.robot.pos.x, p.z - this.robot.pos.z) < r;
    const setStage = (stage: NonNullable<typeof m>["stage"]) => useUI.setState({ mission: { ...useUI.getState().mission!, stage, timer: 0 } });
    if (m && stopped) {
      if (m.stage === "offer") return { label: `Accept order from ${m.restaurant.name}`, run: () => this.accept() };
      if (m.stage === "pickup" && near(m.restaurant)) return { label: "Talk to restaurant staff", run: () => { setStage("preparing"); this.alert(`Staff: "Give us a moment – ${m.items} coming up!"`); } };
      if (m.stage === "loading") {
        const next: [string, CargoAction] = !c.loaded ? (c.locked ? ["Unlock cargo", "unlock"] : !c.open ? ["Open lid", "open"] : ["Load order", "load"]) : c.open ? ["Close lid", "close"] : ["Lock and confirm cargo", "lock"];
        return { label: next[0], run: () => this.cargoAction(next[1]) };
      }
      if (m.stage === "arrived" && near(m.customer)) return { label: "Notify customer", run: () => { setStage("waiting_customer"); this.customerT = 0; this.audio.sfx("order"); } };
      if (m.stage === "handoff") {
        const next: [string, CargoAction] = c.loaded ? (c.locked ? ["Unlock cargo", "unlock"] : !c.open ? ["Open lid", "open"] : ["Hand off order", "unload"]) : c.open ? ["Close lid", "close"] : ["Lock and finish", "lock"];
        return { label: next[0], run: () => this.cargoAction(next[1]) };
      }
    }
    const ci = this.chargers.findIndex((p) => near(p, 2));
    if (ci >= 0 && stopped) {
      if (this.charging) return { label: "Stop charging", run: () => (this.charging = false) };
      if (this.battery.level < 0.97) return { label: "Plug in and charge", run: () => { this.charging = true; this.alert("Charging started"); } };
      if (ci === 0 && useUI.getState().save.health < 0.98) return { label: "Run maintenance check", run: () => this.maintenance() };
    }
    if (stopped && !m) return { label: c.open ? "Close cargo lid" : "Open cargo lid", run: () => { if (c.open) { this.cargoAction("close"); this.cargoAction("lock"); } else { this.cargoAction("unlock"); this.cargoAction("open"); } } };
    return null;
  }

  atHub() { return Math.hypot(this.hub.x - this.robot.pos.x, this.hub.z - this.robot.pos.z) < 6; }

  swapBattery() {
    if (!this.atHub() || Math.abs(this.robot.speed) > 0.2) { this.alert("Battery swap is available when parked at the Ops Hub", "warn"); return; }
    if (this.swapT > 0) return;
    this.swapT = 2.4; this.audio.sfx("swap");
    this.input?.rumble({ duration: 80, strong: 0.2, weak: 0.3, priority: 3 });
    this.alert("Swapping battery packs…");
  }

  maintenance() {
    if (!this.atHub()) { this.alert("Maintenance is available at the Ops Hub", "warn"); return; }
    const s = useUI.getState();
    this.alert(`Maintenance complete: wheels, suspension, sensors OK (health ${(s.save.health * 100).toFixed(0)}% → 100%)`);
    useUI.setState({ save: { ...s.save, health: 1 } });
    this.audio.sfx("success");
    this.persist();
  }

  recover() {
    this.robot.reset(this.hub.x, this.hub.z, this.hub.yaw);
    this.battery.level = Math.max(this.battery.level, 0.4);
    this.autonomy.clear(); this.driveMode = "manual";
    this.alert("Recovery team returned the robot to the Ops Hub");
  }

  routeToCharger() {
    const r = this.robot.pos, d = (p: Pt) => Math.hypot(p.x - r.x, p.z - r.z);
    const c = this.chargers.reduce((a, b) => (d(a) < d(b) ? a : b));
    this.navigateTo(c.x, c.z);
  }

  resetProgress() {
    const save = freshSave();
    this.distance = 0;
    useUI.setState({ save });
    this.battery.level = 1;
    storeSave(save);
    this.leaderboard?.saveCloud(save, useUI.getState().settings.livery, true);
  }

  async logout() {
    await this.leaderboard?.logout();
    location.reload();
  }

  private persist() {
    const s = useUI.getState();
    const save = { ...s.save, battery: this.battery.level, distance: this.distance };
    useUI.setState({ save });
    storeSave(save);
    this.leaderboard?.saveCloud(save, s.settings.livery);
  }

  private action(a: Action | "pause") {
    const s = useUI.getState();
    if (a === "pause") {
      if (s.screen === "playing") { if (s.panel !== "none") useUI.setState({ panel: "none" }); else this.pause(true); }
      else if (s.screen === "paused") this.pause(false);
      return;
    }
    if (s.screen !== "playing") return;
    if (a === "interact") {
      if (s.result) { useUI.setState({ result: null }); this.offer(); return; }
      this.context()?.run();
    }
    if (a === "camera") {
      this.camMode = (this.camMode + 1) % CAMERAS.length;
      this.input.orbitYaw = this.input.orbitPitch = 0;
      if (this.viewMode === "parcel" || this.viewMode === "rear") this.setViewMode("normal");
    }
    if (a === "fpp" && s.panel === "none") this.toggleFpp();
    if (a === "lights") this.toggleLights();
    if (a === "map") useUI.setState({ panel: s.panel === "map" ? "none" : "map" });
    if (a === "dashboard") useUI.setState({ panel: s.panel === "dashboard" ? "none" : "dashboard" });
    if (a === "auto") this.setDriveMode(this.driveMode === "autonomous" ? "manual" : "autonomous");
    if (a === "assist") this.setDriveMode(this.driveMode === "assisted" ? "manual" : "assisted");
    if (a === "sensors") this.toggleLidar();
    if (a === "perf") this.applySettings({ ...s.settings, perf: !s.settings.perf });
    if (a === "reset") {
      const p = nearestWalkable(this.robot.pos.x, this.robot.pos.z, 24, 20) ?? this.hub;
      this.robot.reset(p.x, p.z, this.robot.yaw);
      if (this.driveMode === "autonomous") void this.autonomy.plan(p);
    }
    this.trainingCheck(a);
  }

  private trainingCheck(a?: Action) {
    const s = useUI.getState();
    if (s.mode !== "training") return;
    const moved = Math.hypot(this.robot.pos.x - this.trainingStart.x, this.robot.pos.z - this.trainingStart.z);
    const turned = Math.abs(Math.atan2(Math.sin(this.robot.yaw - this.trainingStart.yaw), Math.cos(this.robot.yaw - this.trainingStart.yaw)));
    const checks = [moved > 3, turned > 1.2, a === "brake", a === "camera", a === "lights", s.cargo.open, a === "sensors", a === "dashboard", this.mapNavDone, this.driveMode === "autonomous"];
    if (checks[s.training]) {
      useUI.setState({ training: s.training + 1 });
      this.audio.sfx("success");
      if (s.training + 1 === checks.length) this.alert("Training complete – you are cleared for delivery shifts!");
    }
  }

  applySettings(s: Settings) {
    useUI.setState({ settings: s });
    storeSettings(s);
    this.audio.setVolume(s.volume);
    this.model.setLivery(s.livery);
    if (this.leaderboard) {
      const prevLivery = this.leaderboard.getStoredSession()?.livery;
      this.leaderboard.updateLivery(s.livery);
      if (prevLivery !== undefined && prevLivery !== s.livery) {
        this.leaderboard.saveCloud(useUI.getState().save, s.livery);
      }
    }
    this.camera.fov = s.fov;
    this.resize();
    this.syncControls();
  }

  registerFeed(name: string, el: HTMLCanvasElement | null) {
    if (el) this.feeds.set(name, el); else this.feeds.delete(name);
  }

  private resize = () => {
    const s = useUI.getState().settings;
    const w = window.innerWidth, h = window.innerHeight;
    let pr = Math.min(window.devicePixelRatio || 1, this.profile.maxDpr) * this.profile.scale * s.renderScale;
    if (s.resolution) pr = Math.min(pr, s.resolution / h);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(pr);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private visibility = () => {
    if (document.hidden) {
      void this.leaderboard?.flushCloudSave();
      if (useUI.getState().screen === "playing") this.pause(true);
    }
  };

  // ---------------- simulation ----------------
  private command(dt: number): DriveCommand {
    const s = useUI.getState(), inp = this.input;
    const overrideActive = inp.padOverride || inp.touchOverride;
    const cmd: DriveCommand = { v: 0, w: 0, estop: false, override: overrideActive, botOff: false };
    if (s.screen !== "playing") return cmd;
    if (this.botOff && !overrideActive) {
      cmd.estop = true;
      cmd.botOff = true;
      return cmd;
    }
    let th = (inp.held("forward") ? 1 : 0) - (inp.held("back") ? 1 : 0) + inp.padThrottle + inp.touchThrottle;
    let st = (inp.held("left") ? 1 : 0) - (inp.held("right") ? 1 : 0) + inp.padSteer + inp.getShapedTouchSteer();
    th = THREE.MathUtils.clamp(th, -1, 1); st = THREE.MathUtils.clamp(st, -1, 1);
    const estop = inp.held("brake") || inp.touchBrake;
    if (inp.held("brake")) this.trainingCheck("brake");
    if (this.driveMode === "autonomous") {
      if (Math.abs(th) > 0.3 || Math.abs(st) > 0.3) { this.setDriveMode("manual", true); this.alert("Operator override: manual control"); }
      else {
        const c = this.autonomy.update(dt, this.robot, this.sensors, this.simTime, this.traffic.vehicles);
        const cap = Math.max(0.5, this.speedCap);
        c.v = THREE.MathUtils.clamp(c.v, -Math.min(1.6, cap), cap);
        c.estop = estop;
        c.override = overrideActive;
        c.botOff = false;
        return c;
      }
    }
    const maxFwd = overrideActive && s.cargo.open ? Math.min(this.speedCap, 1.8) : this.speedCap;
    const maxRev = Math.min(1.6, maxFwd);
    cmd.v = th >= 0 ? th * maxFwd : th * maxRev;
    cmd.w = st * 2.3 * (1 - Math.min(0.35, Math.abs(this.robot.speed) * 0.07));
    cmd.estop = estop;
    if (this.driveMode === "assisted" && !overrideActive) {
      const limit = Math.min(this.speedLimit(), this.speedCap);
      cmd.v = Math.min(cmd.v, limit);
      const stopping = (this.robot.speed * this.robot.speed) / 6 + 0.75;
      if (cmd.v > 0) {
        const c = this.sensors.clearance(0, 0.38);
        if (c.d < stopping) {
          cmd.v = 0; cmd.estop = true;
          this.input?.rumble({ duration: 120, strong: 0.65, weak: 0.5, priority: 4, key: "auto-brake", cooldownMs: 500 });
          this.alert(`Obstacle detected (${c.kind}) – auto brake`, "warn");
        }
        else if (c.d < stopping + 2.5) { cmd.v = Math.min(cmd.v, (c.d - stopping) * 1.2 + 0.4); this.alert(c.kind === "pedestrian" ? "Pedestrian nearby" : "Obstacle ahead – slowing", "warn"); }
      }
    }
    return cmd;
  }

  private speedLimit() {
    const s = this.robot.surface;
    return s === Surf.PLAZA ? 2.0 : s === Surf.GRASS ? 1.6 : s === Surf.ROAD || s === Surf.CROSSING ? 3.2 : 2.9;
  }

  private fixedStep() {
    const s = useUI.getState();
    this.simTime += DT;
    const playing = s.screen === "playing";
    // traffic & pedestrians
    const rp = this.robot.pos;
    const people = this.peds.peds.filter((p) => p.active);
    const walkers = people.filter((p) => { const q = surfaceAt(p.x, p.z); return q === Surf.ROAD || q === Surf.CROSSING || q === Surf.PARKING; });
    const rq = surfaceAt(rp.x, rp.z);
    const obstacles: Pt[] = rq === Surf.ROAD || rq === Surf.CROSSING || rq === Surf.PARKING ? [...walkers, { x: rp.x, z: rp.z }] : walkers;
    this.traffic.update(DT, this.simTime, obstacles, rp, this.env.wet);
    this.peds.update(DT, this.simTime, { x: rp.x, z: rp.z, v: this.robot.speed, fx: this.robot.fwd.x, fz: this.robot.fwd.z }, this.traffic.vehicles, this.env.rainAmount);
    const assign = (pool: RAPIER.RigidBody[], list: { x: number; z: number; y: number; yaw: number }[], h: number) => {
      const near = list.map((o) => ({ o, d: (o.x - rp.x) ** 2 + (o.z - rp.z) ** 2 })).filter((e) => e.d < 260).sort((a, b) => a.d - b.d);
      pool.forEach((b, i) => {
        const e = near[i];
        const next = e ? { x: e.o.x, y: e.o.y + h, z: e.o.z } : { x: 0, y: -200, z: 0 };
        const cur = b.translation();
        const q = { x: 0, y: Math.sin((e?.o.yaw ?? 0) / 2), z: 0, w: Math.cos((e?.o.yaw ?? 0) / 2) };
        if (Math.hypot(cur.x - next.x, cur.z - next.z) > 0.6) { b.setTranslation(next, false); b.setRotation(q, false); }
        else { b.setNextKinematicTranslation(next); b.setNextKinematicRotation(q); }
      });
    };
    assign(this.pedPool, people, 0.85);
    assign(this.carPool, this.traffic.vehicles, 0.85);

    // drive
    let cmd = this.command(DT);
    if (this.battery.level <= 0) { cmd = { v: 0, w: 0, estop: false }; if (playing) this.alert("Battery empty – open the dashboard and call recovery", "error"); }
    if (this.charging && (Math.abs(cmd.v) > 0.1 || Math.abs(cmd.w) > 0.1)) { this.charging = false; this.alert("Charging interrupted"); }
    if (this.swapT > 0) cmd = { v: 0, w: 0, estop: true };
    if (s.cargo.open && !cmd.override && Math.abs(cmd.v) > 0.05) { cmd.v = 0; this.alert("Close the cargo lid before driving (hold A to override)", "warn"); }
    const wind = this.env.windAmount * Math.max(0, Math.sin(this.simTime * 0.9) * Math.sin(this.simTime * 0.37)) * 28;
    const before = this.robot.body.linvel();
    const bx = before.x, bz = before.z;
    this.robot.step(DT, cmd, this.env.traction, { x: wind, z: wind * 0.4 });
    this.world.step(this.events);
    this.robot.sync();

    // impacts
    this.collisionCooldown -= DT;
    let hit = "";
    this.events.drainCollisionEvents((a, b, started) => {
      if (!started) return;
      const other = a === this.robot.collider.handle ? b : b === this.robot.collider.handle ? a : null;
      if (other !== null) hit = this.kinds.get(other) ?? "object";
    });
    const after = this.robot.body.linvel();
    if (hit && this.collisionCooldown <= 0 && playing) {
      this.collisionCooldown = 1.5;
      const impact = Math.hypot(after.x - bx, after.z - bz) + Math.abs(this.robot.speed) * 0.3;
      const rs = THREE.MathUtils.clamp((impact - 0.3) / 4.0, 0.18, 1.0);
      this.audio.sfx("bump");
      this.input?.rumble({ duration: 120 + rs * 160, strong: rs, weak: Math.min(1, rs * 0.9), priority: 5 });
      this.alert(`Collision with ${hit}`, "warn");
      const fresh = useUI.getState();
      if (fresh.mission && fresh.cargo.loaded) useUI.setState({ mission: { ...fresh.mission, collisions: fresh.mission.collisions + 1, condition: Math.max(0, fresh.mission.condition - 4 - impact * 6) } });
      useUI.setState({ save: { ...fresh.save, health: Math.max(0.4, fresh.save.health - 0.01 - impact * 0.008) } });
    }
    // potholes and roots shake the chassis
    for (const p of this.city.props) {
      if (p.kind !== "pothole" && p.kind !== "roots") continue;
      if (Math.abs(p.x - rp.x) < 0.55 && Math.abs(p.z - rp.z) < 0.55 && Math.abs(this.robot.speed) > 0.6 && Math.random() < 0.3) {
        const k = Math.abs(this.robot.speed) * this.robot.mass * 0.045;
        this.robot.body.applyImpulse({ x: 0, y: k, z: 0 }, true);
        this.robot.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * k * 0.15, y: 0, z: (Math.random() - 0.5) * k * 0.15 }, true);
        if (playing) this.input?.rumble({ duration: 65, strong: 0.25, weak: 0.45, priority: 3, key: "pothole", cooldownMs: 180 });
      }
    }
    if (playing) {
      const spd = Math.abs(this.robot.speed);
      // Curb climb / drop jolt (works whether or not cargo is loaded).
      if (this.robot.jolt > 0.16 && spd > 0.25) {
        const js = THREE.MathUtils.clamp((this.robot.jolt - 0.12) / 0.45, 0.15, 0.85);
        this.input?.rumble({ duration: 70 + js * 60, strong: js * 0.55, weak: js * 0.8, priority: 3, key: "jolt", cooldownMs: 180 });
      }
      // Air-drop landing thud.
      if (this.robot.grounded <= 1 && spd > 0.4) {
        this.wasAirborne = true;
      } else if (this.wasAirborne && this.robot.grounded >= 3) {
        this.wasAirborne = false;
        this.input?.rumble({ duration: 65, strong: 0.15, weak: 0.25, priority: 3, key: "land", cooldownMs: 180 });
      }
      // Grass rolling texture (silent on sidewalk, road, lot, parking, crossing).
      if (this.robot.surface === Surf.GRASS && spd > 0.35) {
        const k = Math.min(1, spd / MAX_SPEED);
        this.input?.rumble({ duration: 110, strong: 0.04 + 0.08 * k, weak: 0.08 + 0.14 * k, priority: 1, key: "grass", cooldownMs: 140, allowTouchFallback: false });
      }
      // Emergency brake / ABS pulse.
      if ((cmd.estop || this.robot.accel < -4.8) && spd > 0.35 && !this.botOff) {
        this.input?.rumble({ duration: 60, strong: 0.25, weak: 0.45, priority: 3, key: "abs", cooldownMs: 110 });
      }
      // Reverse parking proximity pulse.
      if (this.viewMode === "rear" && this.robot.speed < -0.08) {
        const rear = this.sensors.clearance(Math.PI, 0.38).d;
        if (rear < 0.5) this.input?.rumble({ duration: 85, strong: 0.48, weak: 0.65, priority: 3, key: "rear-park", cooldownMs: 140 });
        else if (rear < 1.0) this.input?.rumble({ duration: 60, strong: 0.28, weak: 0.42, priority: 3, key: "rear-park", cooldownMs: 260 });
        else if (rear < 1.2) this.input?.rumble({ duration: 45, strong: 0.12, weak: 0.24, priority: 3, key: "rear-park", cooldownMs: 420 });
      }
      // Hold-A override pushing strain.
      const ovActive = this.input.padOverride || this.input.touchOverride;
      const thIn = (this.input.held("forward") ? 1 : 0) - (this.input.held("back") ? 1 : 0) + this.input.padThrottle + this.input.touchThrottle;
      const stIn = (this.input.held("left") ? 1 : 0) - (this.input.held("right") ? 1 : 0) + this.input.padSteer + this.input.getShapedTouchSteer();
      if (ovActive && (Math.abs(thIn) > 0.25 || Math.abs(stIn) > 0.25) && (spd < 0.35 || this.robot.grounded < 3)) {
        this.input?.rumble({ duration: 100, strong: 0.35, weak: 0.2, priority: 2, key: "ovr-strain", cooldownMs: 160 });
      }
    }
    if (Math.abs(rp.x) > HALF - 4 || Math.abs(rp.z) > HALF - 4) {
      this.alert("Edge of the service area", "warn");
      this.robot.body.setTranslation({ x: THREE.MathUtils.clamp(rp.x, -HALF + 4, HALF - 4), y: rp.y, z: THREE.MathUtils.clamp(rp.z, -HALF + 4, HALF - 4) }, true);
    }
    if (rp.y < heightAt(rp.x, rp.z) - 2) this.robot.reset(rp.x, rp.z, this.robot.yaw);

    this.sensors.update(DT, this.world, this.robot, this.kinds, this.env.weather);
    if (playing) this.battery.step(DT, { speed: this.robot.speed, accel: this.robot.accel, mass: this.robot.mass, slope: this.robot.slope, roll: SURF_ROLL[this.robot.surface] * (this.env.weather === "snow" ? 2 : 1 + this.env.wet * 0.2), turning: this.robot.yawRate, lights: this.lights, health: s.save.health });
    if (this.charging) { this.battery.charge(DT); if (this.battery.level >= 1) { this.charging = false; this.alert("Battery fully charged"); this.audio.sfx("success"); } }
    if (this.swapT > 0) { const prev = this.swapT; this.swapT -= DT; if (prev > 1.2 && this.swapT <= 1.2) this.battery.level = 1; if (this.swapT <= 0) { this.input?.rumble({ duration: 140, strong: 0.45, weak: 0.6, priority: 3 }); this.alert("Battery replaced: 100 %"); } }
    if (playing) this.gameplay(DT);
  }

  private gameplay(dt: number) {
    const s = useUI.getState(), m = s.mission, rp = this.robot.pos;
    const b = this.battery.level;
    if (b < 0.2 && this.batteryWarned < 1) { this.batteryWarned = 1; this.input?.rumble({ duration: 120, strong: 0.3, weak: 0.4, priority: 4 }); this.alert("Battery low – return to a charging station", "warn"); }
    if (b < 0.08 && this.batteryWarned < 2) { this.batteryWarned = 2; this.input?.rumble({ duration: 220, strong: 0.7, weak: 0.4, priority: 4 }); this.alert("Battery critical", "error"); }
    if (b > 0.3) this.batteryWarned = 0;
    if (m && m.stage !== "offer") {
      const next = { ...m, elapsed: m.elapsed + dt, timer: m.timer + dt };
      if (s.cargo.loaded && this.robot.jolt > 0.2) next.condition = Math.max(0, next.condition - this.robot.jolt * 0.5);
      const d = (p: Pt) => Math.hypot(p.x - rp.x, p.z - rp.z);
      if (next.stage === "to_pickup" && d(next.restaurant) < 2.2 && Math.abs(this.robot.speed) < 0.3) { next.stage = "pickup"; this.alert("In pickup zone"); if (this.driveMode === "autonomous") this.autonomy.state = "arrived"; }
      if (next.stage === "preparing" && next.timer > 4) { next.stage = "loading"; this.alert("Delivery ready – load the order"); this.audio.sfx("order"); }
      if (next.stage === "to_customer" && d(next.customer) < 2.2 && Math.abs(this.robot.speed) < 0.3) { next.stage = "arrived"; this.alert("Arrived at customer"); }
      if (next.stage === "waiting_customer" && this.customerT > 3.2) { next.stage = "handoff"; this.alert(`${next.customer.name}: "Hi! That's my order."`); }
      useUI.setState({ mission: next });
    }
    this.customerT += dt;
    // autonomous observation loops; autonomy also resumes legs after pickup
    if (s.mode === "observe" && this.driveMode === "autonomous" && (this.autonomy.state === "idle" || this.autonomy.state === "arrived" || this.autonomy.state === "assistance required")) {
      this.observeWait -= dt;
      if (this.observeWait <= 0) {
        this.observeWait = 5;
        const list = this.places.restaurants.filter((p) => { const d = Math.hypot(p.x - rp.x, p.z - rp.z); return d > 50 && d < 200; });
        const t = list[Math.floor(Math.random() * list.length)] ?? this.places.restaurants[0];
        void this.autonomy.setTarget(rp, t);
        this.alert(`Autonomous trip to ${t.name}`);
      }
    }
    if (this.driveMode !== "autonomous" && this.autonomy.path.length) {
      this.autonomy.track(rp);
      // re-route manual guidance if the operator strays
      this.manualRouteT += dt;
      const next = this.autonomy.path[this.autonomy.index];
      if (this.manualRouteT > 3 && next && Math.hypot(next.x - rp.x, next.z - rp.z) > 16) { this.manualRouteT = 0; void this.autonomy.plan(rp); }
    }
    if (this.challenge?.setup === "surprise" && !this.surpriseDone && m?.stage === "to_pickup" && m.elapsed > 9 && this.robot.speed > 1) {
      this.surpriseDone = true;
      const f = this.robot.fwd;
      for (let i = 0; i < 3; i++) {
        const x = rp.x + f.x * (3.2 + i * 0.7), z = rp.z + f.z * (3.2 + i * 0.7);
        this.peds.scripted("walker", { x: x + f.z * 1.8, z: z - f.x * 1.8 }, { x: x - f.z * 2.5, z: z + f.x * 2.5 }, 1.3);
      }
      this.alert("Unexpected pedestrians ahead!", "warn");
    }
    this.trainingCheck();
    this.saveT += dt;
    if (this.saveT > 10) {
      this.saveT = 0;
      this.persist();
    }
    if (Math.abs(this.robot.speed) > 0.1) this.distance += Math.abs(this.robot.speed) * dt;
  }

  // ---------------- rendering ----------------
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const s = useUI.getState();
    const limit = s.settings.fpsLimit;
    if (limit && now - this.last < 1000 / limit - 1.5) return;
    const real = (now - this.last) / 1000;
    const dt = Math.min(0.1, real);
    this.last = now;
    const t0 = performance.now();
    this.input.pollGamepad(dt);
    if (s.screen !== "paused") {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= DT && steps < 5) { this.fixedStep(); this.acc -= DT; steps++; }
      if (steps === 5) this.acc = 0;
    }
    if (!this.headless) this.draw(dt);
    this.frames++; this.fpsT += real; this.ms += (performance.now() - t0 - this.ms) * 0.05;
    if (this.fpsT >= 0.5) { this.fps = this.frames / this.fpsT; this.frames = 0; this.fpsT = 0; }
    if (s.screen === "playing" && this.fps > 0 && this.fps < 22 && s.settings.quality !== "low") {
      this.slowT += dt;
      if (this.slowT > 8) { this.slowT = -1e9; this.alert("Low frame rate: choose the Low profile or reduce render scale in Settings", "warn"); }
    }
    this.hudT += dt;
    if (this.hudT > 0.1) { this.hudT = 0; if (s.screen === "playing") this.publish(); }
  };

  private draw(dt: number) {
    const s = useUI.getState(), m = this.model, r = this.robot;
    const alpha = THREE.MathUtils.clamp(this.acc / DT, 0, 1);
    this.renderPos.lerpVectors(r.prevPos, r.pos, alpha);
    this.renderQuat.slerpQuaternions(r.prevQuat, r.quat, alpha);
    m.group.position.copy(this.renderPos);
    m.group.quaternion.copy(this.renderQuat);
    m.wheels.forEach((w, i) => {
      w.pivot.position.y = r.wheelTravel[i];
      w.spin.rotation.x = r.wheelSpin[i];
      w.spring.scale.y = THREE.MathUtils.clamp(1 - r.wheelTravel[i] * 5, 0.55, 1.4);
    });
    const menu = s.screen === "menu";
    const lidTarget = s.cargo.open || (menu && this.simTime % 9 > 6) ? -1.85 : 0;
    this.lidOpen += (lidTarget - this.lidOpen) * Math.min(1, dt * 4);
    m.lid.rotation.x = this.lidOpen;
    m.lidarSpin.rotation.y += dt * 14;
    const swap = this.swapT > 0 ? Math.sin(Math.min(1, Math.max(0, (2.4 - this.swapT) / 2.4)) * Math.PI) : 0;
    m.batteries.position.z = -swap * 0.42;
    const braking = this.input.held("brake") || this.input.touchBrake || this.autonomy.state.startsWith("waiting");
    const pulse = 0.75 + 0.25 * Math.sin(this.simTime * 4);
    const ring = this.botOff ? 0x551010 : this.charging || this.swapT > 0 ? 0x2bff9a : braking ? 0xff3b30 : this.driveMode === "autonomous" ? 0x41c8ff : this.driveMode === "assisted" ? 0xffc53d : 0xff8ad0;
    m.ring.color.setHex(ring).multiplyScalar(this.charging ? pulse : 1);
    m.tail.color.setHex(this.botOff ? 0x220406 : braking ? 0xff2020 : this.lights ? 0xaa1018 : 0x55080c);
    m.head.color.setHex(this.lights && !this.botOff ? 0xffffff : 0x9aa0a8);
    m.headlight.intensity = this.lights && !this.botOff ? 26 : 0;
    m.setCargoLight(this.viewMode === "parcel" || s.cargo.open);

    this.blob.position.set(this.renderPos.x, heightAt(this.renderPos.x, this.renderPos.z) + 0.02, this.renderPos.z);
    this.blob.rotation.y = r.yaw;
    this.chargeFx.visible = this.charging || this.swapT > 0;
    this.chargeFx.position.copy(this.renderPos);
    this.chargeFx.children.forEach((c, i) => { const k = (this.simTime * 0.6 + i / 3) % 1; c.position.y = k * 0.75; c.scale.setScalar(1.1 - k * 0.45); });
    const dash = s.panel === "dashboard" && s.screen === "playing";
    const fppActive = this.fpp && !this.headless && s.screen === "playing" && s.panel === "none";
    this.updateCamera(dt);
    this.city.update(this.renderPos.x, this.renderPos.z, 1);
    this.city.updateSignals(this.simTime);
    this.env.update(dt, this.renderPos, fppActive ? this.renderPos : this.camera.position, this.city.lamps);
    this.traffic.render();
    this.peds.render();
    this.updateMarkers();
    this.updateAudio(dt);

    this.renderer.info.reset();
    if (dash) this.drawFeeds();
    else if (fppActive) this.drawFpp();
    else if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  /** Full-screen FPP multi-camera view rendered straight into the main WebGL canvas */
  private drawFpp() {
    this.renderer.getSize(this.fppSize);
    const W = this.fppSize.x, H = this.fppSize.y;
    if (W <= 0 || H <= 0) return;
    this.model.group.updateMatrixWorld(true);
    const prevAutoClear = this.renderer.autoClear;
    const prevScissorTest = this.renderer.getScissorTest();
    const prevShadowAuto = this.renderer.shadowMap.autoUpdate;
    this.renderer.autoClear = false;
    this.renderer.setScissorTest(true);
    const renderPane = (
      cam: THREE.PerspectiveCamera,
      r: FppRect,
      opts: { fov?: number; yawOffset?: number; pitch?: number; near?: number } = {},
    ) => {
      const vx = Math.round(r.x * W);
      const vw = Math.round((r.x + r.w) * W) - vx;
      const top = Math.round(r.y * H);
      const bot = Math.round((r.y + r.h) * H);
      const vh = bot - top;
      const vy = H - bot;
      if (vw <= 0 || vh <= 0) return;
      const prevAspect = cam.aspect;
      const prevFov = cam.fov;
      const prevNear = cam.near;
      const prevYaw = cam.rotation.y;
      const prevPitch = cam.rotation.x;
      cam.aspect = vw / vh;
      if (opts.fov !== undefined) cam.fov = opts.fov;
      if (opts.near !== undefined) cam.near = opts.near;
      cam.updateProjectionMatrix();
      if (opts.yawOffset) cam.rotation.y = prevYaw + opts.yawOffset;
      if (opts.pitch !== undefined) cam.rotation.x = opts.pitch;
      if (opts.yawOffset || opts.pitch !== undefined) cam.updateMatrixWorld();
      this.renderer.setViewport(vx, vy, vw, vh);
      this.renderer.setScissor(vx, vy, vw, vh);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, cam);
      if (opts.yawOffset || opts.pitch !== undefined) {
        cam.rotation.y = prevYaw;
        cam.rotation.x = prevPitch;
        cam.updateMatrixWorld();
      }
      cam.fov = prevFov;
      cam.near = prevNear;
      cam.aspect = prevAspect;
      cam.updateProjectionMatrix();
    };
    // Widen FPP FOV and toe side cameras forward for seamless panoramic wrap without affecting Dashboard feeds.
    const layout = getFppLayout(W, H);
    renderPane(this.model.cams.left, layout.left, { fov: 96, yawOffset: -0.5 });
    // Reuse the shadow map computed for the first pane across the remaining three cameras.
    this.renderer.shadowMap.autoUpdate = false;
    if (this.viewMode === "zoom") {
      // Optical telephoto zoom aimed slightly upward (+0.06 rad / +3.4°) for overhead traffic lights.
      renderPane(this.model.cams.front, layout.center, { fov: 32, pitch: 0.06 });
      renderPane(this.model.cams.right, layout.right, { fov: 96, yawOffset: 0.5 });
      renderPane(this.model.cams.rear, layout.back, { fov: 72 });
    } else if (this.viewMode === "parcel") {
      renderPane(this.model.cams.cargo, layout.center, { fov: 92, near: 0.03 });
      renderPane(this.model.cams.right, layout.right, { fov: 96, yawOffset: 0.5 });
      renderPane(this.model.cams.rear, layout.back, { fov: 72 });
    } else if (this.viewMode === "rear") {
      // Dedicated reverse-parking swap: Rear pitched steeper (-0.22 rad) in center, Front in PiP.
      renderPane(this.model.cams.rear, layout.center, { fov: 82, pitch: -0.22 });
      renderPane(this.model.cams.right, layout.right, { fov: 96, yawOffset: 0.5 });
      renderPane(this.model.cams.front, layout.back, { fov: 72 });
    } else {
      renderPane(this.model.cams.front, layout.center, { fov: 80 });
      renderPane(this.model.cams.right, layout.right, { fov: 96, yawOffset: 0.5 });
      renderPane(this.model.cams.rear, layout.back, { fov: 72 });
    }
    this.renderer.shadowMap.autoUpdate = prevShadowAuto;
    this.renderer.autoClear = prevAutoClear;
    this.renderer.setScissorTest(prevScissorTest);
    this.renderer.setViewport(0, 0, W, H);
  }

  /** Robot-mounted cameras, one per frame, copied into the dashboard canvases */
  private drawFeeds() {
    const names = ["front", "rear", "left", "right"] as const;
    const name = names[this.feedIndex++ % 4];
    const target = this.feeds.get(name);
    if (!target) return;
    const ctx = target.getContext("2d");
    if (!ctx) return;
    const pr = this.renderer.getPixelRatio();
    const dom = this.renderer.domElement;
    const dw = dom.width, dh = dom.height;
    const sw = Math.min(target.width, dw), sh = Math.min(target.height, dh);
    if (sw <= 0 || sh <= 0) return;
    const vw = sw / pr, vh = sh / pr;
    const cam = this.model.cams[name];
    this.model.group.updateMatrixWorld(true);
    this.renderer.setScissorTest(true);
    this.renderer.setViewport(0, 0, vw, vh);
    this.renderer.setScissor(0, 0, vw, vh);
    this.renderer.render(this.scene, cam);
    ctx.drawImage(dom, 0, dh - sh, sw, sh, 0, 0, target.width, target.height);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, dw / pr, dh / pr);
  }

  private updateCamera(dt: number) {
    const s = useUI.getState(), cam = this.camera;
    const yaw = Math.atan2(2 * (this.renderQuat.x * this.renderQuat.z + this.renderQuat.w * this.renderQuat.y), 1 - 2 * (this.renderQuat.x ** 2 + this.renderQuat.y ** 2));
    const p = this.renderPos;
    const desired = new THREE.Vector3(), look = new THREE.Vector3(p.x, p.y + 0.55, p.z);
    let mode: (typeof CAMERAS)[number] | "menu" = CAMERAS[this.camMode];
    if (s.screen === "menu" || s.screen === "loading") mode = "menu";
    const oy = this.input.orbitYaw, op = this.input.orbitPitch, z = this.input.zoom;
    if (s.screen === "playing" && this.viewMode === "parcel") {
      this.model.group.updateMatrixWorld(true);
      const cc = this.model.cams.cargo;
      cc.getWorldPosition(cam.position);
      cc.getWorldQuaternion(cam.quaternion);
      if (cam.fov !== cc.fov || cam.near !== cc.near) {
        cam.fov = cc.fov;
        cam.near = cc.near;
        cam.updateProjectionMatrix();
      }
      this.camPos.copy(cam.position);
      return;
    }
    if (s.screen === "playing" && this.viewMode === "rear") {
      this.model.group.updateMatrixWorld(true);
      const rc = this.model.cams.rear;
      const prevRx = rc.rotation.x;
      rc.rotation.x = -0.22;
      rc.updateMatrixWorld();
      rc.getWorldPosition(cam.position);
      rc.getWorldQuaternion(cam.quaternion);
      rc.rotation.x = prevRx;
      rc.updateMatrixWorld();
      if (cam.fov !== 82 || cam.near !== rc.near) {
        cam.fov = 82;
        cam.near = rc.near;
        cam.updateProjectionMatrix();
      }
      this.camPos.copy(cam.position);
      return;
    }
    if (s.screen === "playing" && this.viewMode === "zoom") {
      if (mode === "front camera") {
        this.model.group.updateMatrixWorld(true);
        const fc = this.model.cams.front;
        const prevRx = fc.rotation.x;
        fc.rotation.x = 0.06;
        fc.updateMatrixWorld();
        fc.getWorldPosition(cam.position);
        fc.getWorldQuaternion(cam.quaternion);
        fc.rotation.x = prevRx;
        fc.updateMatrixWorld();
        if (cam.fov !== 32 || cam.near !== 0.1) { cam.fov = 32; cam.near = 0.1; cam.updateProjectionMatrix(); }
        this.camPos.copy(cam.position);
        return;
      }
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.renderQuat);
      const up = new THREE.Vector3(0, 1, 0);
      cam.position.copy(p).addScaledVector(fwd, 0.5).addScaledVector(up, 0.85);
      const target = p.clone().addScaledVector(fwd, 20).addScaledVector(up, 3.5);
      cam.lookAt(target);
      if (cam.fov !== 34 || cam.near !== 0.1) { cam.fov = 34; cam.near = 0.1; cam.updateProjectionMatrix(); }
      this.camPos.copy(cam.position);
      return;
    }
    if (mode === "front camera") {
      this.model.cams.front.getWorldPosition(cam.position);
      this.model.cams.front.getWorldQuaternion(cam.quaternion);
      if (cam.fov !== 74 || cam.near !== 0.1) { cam.fov = 74; cam.near = 0.1; cam.updateProjectionMatrix(); }
      this.camPos.copy(cam.position);
      return;
    }
    if (cam.fov !== s.settings.fov || cam.near !== 0.1) { cam.fov = s.settings.fov; cam.near = 0.1; cam.updateProjectionMatrix(); }
    if (mode === "menu") {
      this.cine += dt * 0.12;
      const a = this.hub.yaw + Math.sin(this.cine) * 0.9 + 0.35;
      desired.set(p.x + Math.sin(a) * 2.5, p.y + 0.85, p.z + Math.cos(a) * 2.5);
      // frame the robot to the right of the menu
      look.set(p.x - Math.cos(a) * 0.8, p.y + 0.35, p.z + Math.sin(a) * 0.8);
    } else if (mode === "cinematic") {
      this.cine += dt * 0.25;
      desired.set(p.x + Math.sin(this.cine + oy) * 5 * z, p.y + 1.8 + op * 4, p.z + Math.cos(this.cine + oy) * 5 * z);
    } else if (mode === "overhead") {
      desired.set(p.x - Math.sin(yaw + oy) * 2, p.y + 17 * z, p.z - Math.cos(yaw + oy) * 2);
    } else {
      const dist = (mode === "chase" ? 3.4 : 1.7) * z, pitch = (mode === "chase" ? 0.36 : 0.3) + op;
      const a = yaw + Math.PI + oy;
      desired.set(p.x + Math.sin(a) * Math.cos(pitch) * dist, p.y + 0.35 + Math.sin(pitch) * dist, p.z + Math.cos(a) * Math.cos(pitch) * dist);
      look.y = p.y + (mode === "chase" ? 0.7 : 0.55);
      if (!this.input.held("left") && !this.input.held("right") && Math.abs(this.robot.speed) > 0.5) this.input.orbitYaw *= Math.exp(-dt * 0.7);
    }
    // keep the camera out of walls
    const dir = desired.clone().sub(look);
    const len = dir.length();
    dir.divideScalar(len || 1);
    const hit = this.world.castRay(new RAPIER.Ray(look, dir), len, true, undefined, undefined, undefined, this.robot.body, (c) => this.kinds.get(c.handle) === "building");
    if (hit) desired.copy(look).addScaledVector(dir, Math.max(0.6, hit.timeOfImpact - 0.25));
    desired.y = Math.max(desired.y, heightAt(desired.x, desired.z) + 0.3);
    if (this.camPos.distanceTo(desired) > 30) { this.camPos.copy(desired); this.camLook.copy(look); }
    const k = 1 - Math.exp(-dt * (mode === "menu" ? 2 : 9));
    this.camPos.lerp(desired, k);
    this.camLook.lerp(look, 1 - Math.exp(-dt * 16));
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
  }

  private updateMarkers() {
    const s = useUI.getState(), m = s.mission;
    const active = s.screen !== "menu";
    const t = active ? this.destination() : null;
    this.marker.visible = !!t;
    if (t) { this.marker.position.set(t.x, heightAt(t.x, t.z), t.z); this.marker.children[0].scale.setScalar(1 + Math.sin(this.simTime * 4) * 0.08); }
    this.staff.visible = !!m && ["to_pickup", "pickup", "preparing", "loading"].includes(m.stage);
    if (m && this.staff.visible) {
      const p = m.restaurant;
      const k = m.stage === "loading" || (m.stage === "preparing" && m.timer > 2.5) ? 0.55 : 0;
      const x = p.doorX + (p.x - p.doorX) * k, z = p.doorZ + (p.z - p.doorZ) * k;
      this.staff.position.set(x, heightAt(x, z), z);
      this.staff.rotation.y = p.yaw;
    }
    const cm = m && ["waiting_customer", "handoff"].includes(m.stage);
    if (cm) {
      const p = m.customer, k = Math.min(0.6, this.customerT / 5);
      const x = p.doorX + (p.x - p.doorX) * k, z = p.doorZ + (p.z - p.doorZ) * k;
      this.customer.position.set(x, heightAt(x, z), z);
      this.customer.rotation.y = p.yaw;
      this.customer.visible = true;
    } else if (this.customerT >= 0) this.customer.visible = false;
    // planned route ribbon
    const path = active ? this.autonomy.path : [];
    const key = `${path.length}:${this.autonomy.index}:${path[path.length - 1]?.x}:${path[0]?.x}`;
    if (key === this.routeKey) return;
    this.routeKey = key;
    const v: number[] = [];
    let prev: Pt = this.robot.pos;
    for (let i = this.autonomy.index + 1; i < path.length; i++) {
      const b = path[i];
      const len = Math.hypot(b.x - prev.x, b.z - prev.z), n = Math.ceil(len / 1.2), dx = (b.x - prev.x) / (len || 1), dz = (b.z - prev.z) / (len || 1);
      for (let k = 0; k < n; k++) {
        const x = prev.x + dx * (k * len) / n, z = prev.z + dz * (k * len) / n, l = Math.min(0.7, len / n);
        const q = (a: number, c: number) => { const px = x + dx * a - dz * c, pz = z + dz * a + dx * c; return [px, heightAt(px, pz) + 0.05, pz]; };
        const A = q(0, -0.07), B = q(0, 0.07), C = q(l, 0.07), E = q(l, -0.07);
        v.push(...A, ...B, ...C, ...A, ...C, ...E);
      }
      prev = b;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    this.routeLine.geometry.dispose();
    this.routeLine.geometry = g;
  }

  private updateAudio(dt: number) {
    const r = this.robot, p = r.pos, s = useUI.getState();
    const cars = this.traffic.vehicles.map((v) => ({ x: v.x, z: v.z, v: v.v, d: Math.hypot(v.x - p.x, v.z - p.z) })).filter((c) => c.d < 45).sort((a, b) => a.d - b.d).slice(0, 3);
    const near = <T extends Pt>(o: T | null | undefined, d: number) => (o && Math.hypot(o.x - p.x, o.z - p.z) < d ? o : null);
    this.audio.update({
      speed: s.screen === "playing" ? r.speed : 0, load: Math.min(1, Math.abs(r.accel) / 3 + Math.abs(r.yawRate) / 3), braking: this.input.held("brake"),
      charging: this.charging, night: this.env.night >= 1, rain: this.env.rainAmount, wind: this.env.windAmount,
      lx: p.x, lz: p.z, yaw: r.yaw, cars,
      crowd: this.peds.peds.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 14).length,
      construction: near(this.construction, 40),
      restaurant: near(this.places.restaurants.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 14), 14),
    }, dt);
  }

  private publish() {
    const r = this.robot, s = useUI.getState(), a = this.autonomy, dest = this.destination();
    let destination = "No destination", destDist = 0, bearingRel = 0;
    if (dest) {
      const at = (p: Pt) => Math.hypot(p.x - dest.x, p.z - dest.z) < 1;
      const m = s.mission;
      destination = m && at(m.customer) ? m.customer.name : this.places.restaurants.find(at)?.name ?? (at(this.hub) ? "Ops Hub" : this.chargers.some(at) ? "Charging station" : "Map pin");
      destDist = a.path.length ? a.remaining : Math.hypot(dest.x - r.pos.x, dest.z - r.pos.z);
      const look = a.path[Math.min(a.path.length - 1, a.index + 1)] ?? dest;
      const rel = Math.atan2(look.x - r.pos.x, look.z - r.pos.z) - r.yaw;
      bearingRel = -Math.atan2(Math.sin(rel), Math.cos(rel));
    }
    const state = this.battery.level <= 0 ? "out of power" : this.swapT > 0 ? "battery swap" : this.charging ? "charging" : this.driveMode === "autonomous" ? a.state : Math.abs(r.speed) > 0.1 || Math.abs(r.yawRate) > 0.3 ? "driving" : "idle";
    const detections = this.sensors.scan
      .filter((h): h is NonNullable<typeof h> => !!h && h.kind !== "building")
      .sort((x, y) => x.d - y.d)
      .filter((h, i, arr) => arr.findIndex((o) => o.kind === h.kind && Math.hypot(o.x - h.x, o.z - h.z) < 1.4) === i)
      .slice(0, 8).map((h) => ({ kind: h.kind, d: h.d, a: h.a }));
    if (detections.some((d) => d.kind === "pedestrian" && d.d < 1.6 && Math.abs(d.a) < 0.7) && r.speed > 0.5) this.alert("Pedestrian nearby", "warn");
    // simulated cellular link: degrades with weather and distance from the hub
    const dHub = Math.hypot(r.pos.x - this.hub.x, r.pos.z - this.hub.z);
    const conn = Math.max(40, Math.round(99 - dHub / 18 - this.env.rainAmount * 12));
    const info = this.renderer.info;
    let objects = 0;
    this.scene.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) objects++; });
    const tel: Telemetry = {
      speed: r.speed, battery: this.battery.level, range: this.battery.range, power: this.battery.power, health: s.save.health,
      lat: this.sensors.gps.lat, lon: this.sensors.gps.lon, heading: this.sensors.heading, distance: this.distance, mode: this.driveMode, state,
      cargoKg: r.cargo, surface: SURF_NAMES[r.surface], charging: this.charging, connectivity: conn, latency: Math.round(45 + (100 - conn) * 2.2),
      destination, destDist, bearingRel, eta: destDist / Math.max(1.2, Math.abs(r.speed)), lights: this.lights, grounded: r.grounded, simTime: this.simTime,
      imu: { ...this.sensors.imu }, odom: this.sensors.odom, sensors: { ...this.sensors.health }, detections,
      frontClearance: this.sensors.clearance(0, 0.38).d,
      rearClearance: this.sensors.clearance(Math.PI, 0.38).d,
      atHub: this.atHub(), prompt: this.context()?.label ?? "", speedLimit: this.speedLimit(), camera: CAMERAS[this.camMode],
      perf: { fps: this.fps, ms: this.ms, calls: info.render.calls, tris: info.render.triangles, objects: objects + this.peds.peds.length + this.traffic.vehicles.length, chunks: this.city.loaded, bodies: this.world.bodies.len(), colliders: this.world.colliders.len(), gpu: this.gpuName, webgpu: this.webgpu, worker: this.nav.usingWorker },
    };
    useUI.setState({ tel });
    this.syncControls();
  }

  /** Data for the navigation map */
  mapData() {
    return {
      canvas: this.city.mapCanvas, robot: { x: this.robot.pos.x, z: this.robot.pos.z, yaw: this.robot.yaw }, path: this.autonomy.path, index: this.autonomy.index, oldPath: this.autonomy.oldPath,
      dest: this.destination(), obstacles: this.obstacles, blocked: this.autonomy.blocked, hub: this.hub, chargers: this.chargers, restaurants: this.places.restaurants,
      lidar: this.sensors.scan, peds: this.peds.peds, cars: this.traffic.vehicles, roads: D.roads,
    };
  }

  interact() { this.action("interact"); }

  /** Test hooks: advance the simulation deterministically without waiting for the renderer */
  headless = false;
  missionSnapshot() { return useUI.getState().mission; }
  advance(seconds: number) {
    for (let i = 0; i < Math.round(seconds / DT); i++) this.fixedStep();
    if (useUI.getState().screen === "playing") this.publish();
  }

  dispose() {
    this.disposed = true;
    this.clearOfferTimer();
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    document.removeEventListener("visibilitychange", this.visibility);
    this.input?.dispose();
    this.audio.dispose();
    this.leaderboard?.dispose();
    this.nav?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }
}
