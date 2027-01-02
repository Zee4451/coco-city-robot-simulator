// Pure zero-DOM Coco Smash Kart v2 simulation shared by Cloudflare Durable Object and browser client.
// Coordinate convention matches Coco robot: +Z forward, +X left, yaw = atan2(fwd.x, fwd.z).

import {
  MAPS,
  MAP_IDS,
  MAP_LIST,
  getMap,
  sampleGround,
  type MapBox,
  type MapDef,
  type MapGear,
  type MapHazard,
  type MapId,
  type MapPlatform,
  type MapRamp,
} from "./maps";

export {
  MAPS,
  MAP_IDS,
  MAP_LIST,
  getMap,
  sampleGround,
  type MapBox,
  type MapDef,
  type MapGear,
  type MapHazard,
  type MapId,
  type MapPlatform,
  type MapRamp,
};

// Backwards-compatible aliases pointing to MAPS.standard
export const ARENA_HALF = MAPS.standard.half;
export const COVER_BOXES: readonly { x: number; z: number; hw: number; hd: number; h: number }[] = MAPS.standard.boxes;
export const BOOST_PADS = MAPS.standard.boostPads;
export const SPAWNS = MAPS.standard.spawns;
export const CRATE_POSITIONS = MAPS.standard.crates;

export const KART_RADIUS = 0.65;
export const KART_SPEED = 15.2;
export const BOOST_SPEED = 23.0;
export const REVERSE_SPEED = 8.5;
export const TURN_RATE = 3.35;
export const MAX_HP = 100;
export const MATCH_SEC = 180;
export const COUNTDOWN_SEC = 3;
export const RESPAWN_SEC = 3;
export const SPAWN_SHIELD_SEC = 2;
export const CRATE_RESPAWN_SEC = 6;
export const MAX_ROOM_PLAYERS = 6;

const GRAVITY = 24;
const ACCEL = 32;
const DECEL = 24;
const PROJ_RADIUS = 0.35;
const MINE_ARM_SEC = 0.7;
const MINE_TTL_SEC = 45;
const MINE_TRIGGER_R = 1.75;
const MINE_DIRECT_R = 1.25;
const MINE_BLAST_R = 3.4;
const FAKELOOT_TTL_SEC = 60;
const FAKELOOT_DIRECT_R = 1.45;
const FAKELOOT_BLAST_R = 3.0;
const MG_RANGE = 22;
const MG_CONE_COS = Math.cos((25 * Math.PI) / 180);
const MG_TTL = 0.55;

export type ItemKind =
  | "machinegun"
  | "bullets"
  | "rockets"
  | "cannonballs"
  | "nuke"
  | "grenuke"
  | "snowball"
  | "mines"
  | "spikes"
  | "invincible"
  | "fakeloot";

export type ProjectileKind = "mg" | "bullet" | "rocket" | "cannonball" | "nuke" | "grenuke" | "snowball";
export type BattlePhase = "lobby" | "countdown" | "playing" | "ended";

export interface KartInput {
  throttle: number;
  steer: number;
  boost?: boolean;
}

export interface KartState {
  id: string;
  name: string;
  livery: number;
  bot: boolean;
  ready: boolean;
  x: number;
  y: number;
  z: number;
  vy: number;
  grounded: boolean;
  yaw: number;
  speed: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnIn: number;
  shieldTimer: number;
  shieldHits: number;
  turboTimer: number;
  stunTimer: number;
  freezeTimer: number;
  oilTimer: number;
  spikesTimer: number;
  invincibleTimer: number;
  item: ItemKind | null;
  ammo: number;
  fireCd: number;
  autoFireItem?: ItemKind | null;
  kills: number;
  deaths: number;
  damageDealt: number;
  lastAckSeq: number;
}

export interface ProjectileState {
  id: number;
  kind: ProjectileKind;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ttl: number;
  dmg: number;
  splash: number;
  fuse?: number;
}

export interface MineState {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  armIn: number;
  ttl: number;
}

export interface FakeCrateState {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  ttl: number;
}

export interface CrateState {
  id: number;
  x: number;
  y: number;
  z: number;
  active: boolean;
  respawnIn: number;
}

export interface BattleEvent {
  type:
    | "hit"
    | "ko"
    | "pickup"
    | "explosion"
    | "shield_break"
    | "fire"
    | "emp"
    | "boost_pad"
    | "wall_bounce"
    | "end"
    | "freeze"
    | "nuke"
    | "fakeloot_boom"
    | "spikes_ko"
    | "invincible_ko"
    | "oil_slip"
    | "lava_burn"
    | "bumper_hit"
    | "ramp_jump";
  x?: number;
  y?: number;
  z?: number;
  actorId?: string;
  actorName?: string;
  targetId?: string;
  targetName?: string;
  item?: ItemKind;
  dmg?: number;
}

export interface BattleStanding {
  id: string;
  name: string;
  livery: number;
  bot: boolean;
  kills: number;
  deaths: number;
  damageDealt: number;
  rank: number;
}

export type GameMode = "ffa" | "showdown" | "tdm";
export type RoundFormat = "timer" | "score";
export type WeaponFilter = "all" | "machinegun" | "rockets" | "mines" | "cannonballs" | "nuke";
export type MatchModifier = "none" | "fast" | "low_grav" | "one_hit";

export interface RoomConfig {
  mode: GameMode;
  roundFormat: RoundFormat;
  roundTimerSec: number;
  scoreTarget: number;
  maxPlayers: number;
  weapons: WeaponFilter;
  modifiers: MatchModifier;
  teams: boolean;
  bots: boolean;
  spectate: boolean;
}

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  mode: "ffa",
  roundFormat: "timer",
  roundTimerSec: MATCH_SEC,
  scoreTarget: 20,
  maxPlayers: MAX_ROOM_PLAYERS,
  weapons: "all",
  modifiers: "none",
  teams: false,
  bots: true,
  spectate: false,
};

export interface BattleSnapshot {
  t: number;
  mapId: MapId;
  gearTime: number;
  phase: BattlePhase;
  timeLeft: number;
  botsEnabled: boolean;
  hostId: string | null;
  roomConfig?: RoomConfig;
  players: KartState[];
  projectiles: ProjectileState[];
  mines: MineState[];
  fakeCrates: FakeCrateState[];
  crates: CrateState[];
  standings?: BattleStanding[];
}

const ITEM_WEIGHTS: readonly { item: ItemKind; w: number; ammo: number }[] = [
  { item: "machinegun", w: 12, ammo: 165 },
  { item: "bullets", w: 14, ammo: 27 },
  { item: "rockets", w: 12, ammo: 3 },
  { item: "cannonballs", w: 10, ammo: 4 },
  { item: "nuke", w: 4, ammo: 1 },
  { item: "grenuke", w: 8, ammo: 1 },
  { item: "snowball", w: 10, ammo: 3 },
  { item: "mines", w: 12, ammo: 3 },
  { item: "spikes", w: 6, ammo: 1 },
  { item: "invincible", w: 3, ammo: 1 },
  { item: "fakeloot", w: 9, ammo: 2 },
];
const TOTAL_ITEM_WEIGHT = ITEM_WEIGHTS.reduce((s, e) => s + e.w, 0);

const BOT_NAMES = ["MINT", "NOVA", "BOLT", "PIXEL", "ZAP", "ECHO"];
const BOT_LIVERIES = [0x22d3ee, 0xa855f7, 0xf59e0b, 0x10b981, 0xf43f5e, 0x3b82f6];

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function pointInExpandedBox(x: number, z: number, b: MapBox, pad: number): boolean {
  return Math.abs(x - b.x) <= b.hw + pad && Math.abs(z - b.z) <= b.hd + pad;
}

function boxActiveAtY(b: MapBox, kartY: number): boolean {
  const yMin = b.yMin ?? 0;
  const yMax = yMin + b.h;
  if (yMax < kartY - 0.1) return false;
  if (yMin > kartY + 1.0) return false;
  return true;
}

function isBlockedAt(map: MapDef, x: number, z: number, y: number, pad: number): boolean {
  if (Math.abs(x) >= map.half - pad || Math.abs(z) >= map.half - pad) return true;
  for (const b of map.boxes) {
    if (boxActiveAtY(b, y) && pointInExpandedBox(x, z, b, pad)) return true;
  }
  return false;
}

function hasLineOfSight(map: MapDef, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(dist / 1.0));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const y = ay + (by - ay) * t;
    const z = az + (bz - az) * t;
    for (const b of map.boxes) {
      if (boxActiveAtY(b, y) && pointInExpandedBox(x, z, b, 0.2)) return false;
    }
  }
  return true;
}

/** Pure 2.5D single-kart movement & collision step shared by server DO and client-side prediction. */
export function stepSingleKart(
  p: KartState,
  inp: KartInput,
  rawDt: number,
  map: MapDef,
  t: number,
  speedScale = 1,
  gravityScale = 1
): { events: BattleEvent[] } {
  const dt = clamp(rawDt, 0, 0.1);
  const events: BattleEvent[] = [];
  if (!p.alive || dt <= 0) return { events };

  const frozen = p.freezeTimer > 0;
  const stunned = p.stunTimer > 0;
  const th = frozen || stunned ? 0 : clamp(Number(inp.throttle) || 0, -1, 1);
  const st = frozen || stunned ? 0 : clamp(Number(inp.steer) || 0, -1, 1);
  // Real Smash Karts multipliers: Invincibility Star = +45%, Spikes = +25%!
  const buffMult = p.invincibleTimer > 0 ? 1.45 : p.spikesTimer > 0 ? 1.25 : 1;
  const invMult = buffMult * speedScale;
  const boosting = !frozen && !stunned && (p.turboTimer > 0 || (!!inp.boost && th > 0.1));

  // Sample ground BEFORE stepping horizontally
  const g0 = sampleGround(map, p.x, p.z, p.y, t);
  const grip = p.oilTimer > 0 ? Math.min(g0.grip, 0.16) : g0.grip;
  if (g0.surface === "oil") p.oilTimer = Math.max(p.oilTimer, 0.35);

  const turnMult = p.oilTimer > 0 ? 1.35 : 1;
  // Authentic Smash Karts W/S-tap tighter turning when coasting at speed
  const coastBoost = p.grounded && Math.abs(p.speed) > 3 ? 1 + (1 - Math.abs(th)) * 0.28 : 1;
  p.yaw = wrapAngle(p.yaw + st * TURN_RATE * turnMult * coastBoost * dt);

  const topSpeed = (boosting ? BOOST_SPEED : KART_SPEED) * invMult;
  const targetSpeed = th >= 0 ? th * topSpeed : th * REVERSE_SPEED * invMult;
  const rate = (Math.abs(targetSpeed) > Math.abs(p.speed) ? ACCEL : DECEL) * (frozen ? 0.18 : 0.45 + 0.55 * grip);
  const delta = clamp(targetSpeed - p.speed, -rate * dt, rate * dt);
  if (!frozen) p.speed += delta;
  else p.speed *= Math.exp(-dt * 0.45);

  const fx = Math.sin(p.yaw);
  const fz = Math.cos(p.yaw);
  // Low grip on ice/oil/freeze produces wide controllable drifting
  const blendRate = frozen ? 0.6 : stunned ? 2.5 : p.grounded ? 1.6 + 7.2 * grip : 1.8;
  const blend = 1 - Math.exp(-dt * blendRate);
  p.vx += (fx * p.speed - p.vx) * blend;
  p.vz += (fz * p.speed - p.vz) * blend;

  // Apply moving gear carry + step horizontal
  p.x += (p.vx + g0.gearVx) * dt;
  p.z += (p.vz + g0.gearVz) * dt;

  // Arena walls
  const lim = map.half - KART_RADIUS;
  let maxImpact = 0;
  let bounced = false;
  if (p.x > lim) {
    maxImpact = Math.max(maxImpact, Math.abs(p.vx));
    p.x = lim;
    p.vx = -Math.abs(p.vx) * 0.35;
    p.speed *= 0.65;
    bounced = true;
  } else if (p.x < -lim) {
    maxImpact = Math.max(maxImpact, Math.abs(p.vx));
    p.x = -lim;
    p.vx = Math.abs(p.vx) * 0.35;
    p.speed *= 0.65;
    bounced = true;
  }
  if (p.z > lim) {
    maxImpact = Math.max(maxImpact, Math.abs(p.vz));
    p.z = lim;
    p.vz = -Math.abs(p.vz) * 0.35;
    p.speed *= 0.65;
    bounced = true;
  } else if (p.z < -lim) {
    maxImpact = Math.max(maxImpact, Math.abs(p.vz));
    p.z = -lim;
    p.vz = Math.abs(p.vz) * 0.35;
    p.speed *= 0.65;
    bounced = true;
  }

  // Cover boxes (respects 2.5D yMin/h for bridges & underpasses)
  for (const b of map.boxes) {
    if (!boxActiveAtY(b, p.y)) continue;
    const cx = clamp(p.x, b.x - b.hw, b.x + b.hw);
    const cz = clamp(p.z, b.z - b.hd, b.z + b.hd);
    const dx = p.x - cx;
    const dz = p.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= KART_RADIUS * KART_RADIUS) continue;
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const nz = dz / d;
      const pen = KART_RADIUS - d;
      p.x += nx * pen;
      p.z += nz * pen;
      const vn = p.vx * nx + p.vz * nz;
      if (vn < 0) {
        maxImpact = Math.max(maxImpact, -vn);
        p.vx -= 1.35 * vn * nx;
        p.vz -= 1.35 * vn * nz;
        p.speed *= 0.72;
        bounced = true;
      }
    } else {
      const ox = b.hw + KART_RADIUS - Math.abs(p.x - b.x);
      const oz = b.hd + KART_RADIUS - Math.abs(p.z - b.z);
      if (ox < oz) {
        const sx = p.x >= b.x ? 1 : -1;
        p.x = b.x + sx * (b.hw + KART_RADIUS);
        p.vx = sx * Math.abs(p.vx) * 0.35;
      } else {
        const sz = p.z >= b.z ? 1 : -1;
        p.z = b.z + sz * (b.hd + KART_RADIUS);
        p.vz = sz * Math.abs(p.vz) * 0.35;
      }
      p.speed *= 0.65;
      bounced = true;
    }
  }

  // Vertical 2.5D physics (ramps, bridges, gravity, launch ramps)
  const g1 = sampleGround(map, p.x, p.z, p.y, t);
  p.vy -= GRAVITY * gravityScale * dt;
  p.y += p.vy * dt;

  if (p.y <= g1.y) {
    p.y = g1.y;
    p.vy = 0;
    p.grounded = true;
    if (g1.launchVy > 0 && Math.abs(p.speed) > 7.5 && p.vy <= 0.1) {
      p.vy = g1.launchVy;
      p.grounded = false;
      events.push({ type: "ramp_jump", x: p.x, y: p.y, z: p.z, actorId: p.id });
    }
  } else if (p.grounded && p.y - g1.y <= 0.5 && p.vy <= 0.1) {
    // Snap down smoothly when descending ramps
    p.y = g1.y;
    p.vy = 0;
  } else {
    p.grounded = false;
  }

  if (bounced && maxImpact > 3.0) {
    events.push({ type: "wall_bounce", x: p.x, y: p.y, z: p.z, actorId: p.id, dmg: Math.round(maxImpact) });
  }

  return { events };
}

interface BotMemory {
  stuckT: number;
  reverseT: number;
  turnDir: number;
  thinkCd: number;
  lastX: number;
  lastZ: number;
}

export class ArenaSim {
  t = 0;
  mapId: MapId = "standard";
  map: MapDef = MAPS.standard;
  phase: BattlePhase = "lobby";
  timeLeft = 0;
  botsEnabled: boolean;
  hostId: string | null = null;
  roomConfig: RoomConfig = { ...DEFAULT_ROOM_CONFIG };

  private players = new Map<string, KartState>();
  private inputs = new Map<string, KartInput>();
  private bounceCd = new Map<string, number>();
  private padCd = new Map<string, number>();
  private lavaCd = new Map<string, number>();
  private bumperCd = new Map<string, number>();
  private oilCd = new Map<string, number>();
  private botMem = new Map<string, BotMemory>();
  private projectiles: ProjectileState[] = [];
  private mines: MineState[] = [];
  private fakeCrates: FakeCrateState[] = [];
  private crates: CrateState[] = [];
  private nextId = 1;
  private botSeq = 0;

  constructor(opts?: { botsEnabled?: boolean; targetPlayers?: number; mapId?: MapId; roomConfig?: Partial<RoomConfig> }) {
    this.roomConfig = { ...DEFAULT_ROOM_CONFIG, ...(opts?.roomConfig ?? {}) };
    this.botsEnabled = opts?.botsEnabled ?? this.roomConfig.bots;
    this.mapId = opts?.mapId && opts.mapId in MAPS ? opts.mapId : "standard";
    this.map = MAPS[this.mapId];
    this.resetCrates();
    if (this.botsEnabled && opts?.targetPlayers && opts.targetPlayers > 0) {
      this.fillBots(opts.targetPlayers);
    }
  }

  private resetCrates() {
    this.crates = this.map.crates.map((p, i) => ({
      id: i + 1,
      x: p.x,
      y: p.y ?? 0,
      z: p.z,
      active: true,
      respawnIn: 0,
    }));
  }

  setMap(mapId: MapId): boolean {
    if (!(mapId in MAPS)) return false;
    if (this.phase === "playing" || this.phase === "countdown") return false;
    this.mapId = mapId;
    this.map = MAPS[mapId];
    this.projectiles = [];
    this.mines = [];
    this.fakeCrates = [];
    this.resetCrates();
    this.bounceCd.clear();
    this.padCd.clear();
    this.lavaCd.clear();
    this.bumperCd.clear();
    this.oilCd.clear();
    let i = 0;
    for (const p of this.players.values()) {
      const sp = this.map.spawns[i++ % this.map.spawns.length];
      p.x = sp.x;
      p.y = sp.y ?? 0;
      p.z = sp.z;
      p.vy = 0;
      p.grounded = true;
      p.yaw = sp.yaw;
      p.speed = 0;
      p.vx = 0;
      p.vz = 0;
    }
    return true;
  }

  setRoomConfig(cfg: Partial<RoomConfig>): boolean {
    if (this.phase === "playing" || this.phase === "countdown") return false;
    this.roomConfig = {
      ...this.roomConfig,
      ...cfg,
      roundTimerSec: clamp(Math.round(cfg.roundTimerSec ?? this.roomConfig.roundTimerSec), 30, 600),
      scoreTarget: clamp(Math.round(cfg.scoreTarget ?? this.roomConfig.scoreTarget), 5, 100),
      maxPlayers: clamp(Math.round(cfg.maxPlayers ?? this.roomConfig.maxPlayers), 2, MAX_ROOM_PLAYERS),
    };
    this.botsEnabled = this.roomConfig.bots;
    if (this.roomConfig.roundFormat === "timer" && this.phase === "lobby") {
      this.timeLeft = this.roomConfig.roundTimerSec;
    }
    return true;
  }

  private pickSpawn(avoidEnemies: boolean): { x: number; y: number; z: number; yaw: number } {
    const spawns = this.map.spawns;
    if (!avoidEnemies) {
      const s = spawns[this.players.size % spawns.length];
      return { x: s.x, y: s.y ?? 0, z: s.z, yaw: s.yaw };
    }
    let best = spawns[0];
    let bestScore = -1;
    for (const sp of spawns) {
      let minDist = Infinity;
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        const d = Math.hypot(p.x - sp.x, p.z - sp.z);
        if (d < minDist) minDist = d;
      }
      const score = minDist === Infinity ? 1000 : minDist + Math.random() * 1.5;
      if (score > bestScore) {
        bestScore = score;
        best = sp;
      }
    }
    return { x: best.x, y: best.y ?? 0, z: best.z, yaw: best.yaw };
  }

  addPlayer(id: string, name: string, livery: number, bot = false): KartState {
    const existing = this.players.get(id);
    if (existing) {
      existing.name = name;
      existing.livery = livery;
      return existing;
    }
    const sp = this.pickSpawn(this.phase === "playing");
    const kart: KartState = {
      id,
      name,
      livery,
      bot,
      ready: bot,
      x: sp.x,
      y: sp.y,
      z: sp.z,
      vy: 0,
      grounded: true,
      yaw: sp.yaw,
      speed: 0,
      vx: 0,
      vz: 0,
      hp: MAX_HP,
      maxHp: MAX_HP,
      alive: true,
      respawnIn: 0,
      shieldTimer: 0,
      shieldHits: 0,
      turboTimer: 0,
      stunTimer: 0,
      freezeTimer: 0,
      oilTimer: 0,
      spikesTimer: 0,
      invincibleTimer: 0,
      item: null,
      ammo: 0,
      fireCd: 0,
      kills: 0,
      deaths: 0,
      damageDealt: 0,
      lastAckSeq: 0,
    };
    this.players.set(id, kart);
    this.inputs.set(id, { throttle: 0, steer: 0, boost: false });
    if (bot) {
      this.botMem.set(id, { stuckT: 0, reverseT: 0, turnDir: Math.random() < 0.5 ? 1 : -1, thinkCd: 0, lastX: sp.x, lastZ: sp.z });
    } else if (!this.hostId) {
      this.hostId = id;
    }
    return kart;
  }

  removePlayer(id: string) {
    this.players.delete(id);
    this.inputs.delete(id);
    this.bounceCd.delete(id);
    this.padCd.delete(id);
    this.lavaCd.delete(id);
    this.bumperCd.delete(id);
    this.oilCd.delete(id);
    this.botMem.delete(id);
    if (this.hostId === id) {
      this.hostId = null;
      for (const p of this.players.values()) {
        if (!p.bot) {
          this.hostId = p.id;
          break;
        }
      }
    }
  }

  setReady(id: string, ready: boolean) {
    const p = this.players.get(id);
    if (p && !p.bot) p.ready = ready;
  }

  setBotsEnabled(on: boolean, targetPlayers = MAX_ROOM_PLAYERS) {
    this.botsEnabled = on;
    if (!on) {
      for (const [id, p] of [...this.players.entries()]) {
        if (p.bot) this.removePlayer(id);
      }
    } else {
      this.fillBots(targetPlayers);
    }
  }

  fillBots(targetPlayers = MAX_ROOM_PLAYERS) {
    const target = clamp(targetPlayers, 0, MAX_ROOM_PLAYERS);
    const usedNames = new Set([...this.players.values()].map((p) => p.name));
    while (this.players.size < target) {
      const idx = this.botSeq++;
      let name = BOT_NAMES[idx % BOT_NAMES.length];
      if (usedNames.has(name)) name = `BOT-${idx + 1}`;
      usedNames.add(name);
      this.addPlayer(`bot-${idx}`, name, BOT_LIVERIES[idx % BOT_LIVERIES.length], true);
    }
  }

  startMatch() {
    this.phase = "countdown";
    this.timeLeft = COUNTDOWN_SEC;
    this.projectiles = [];
    this.mines = [];
    this.fakeCrates = [];
    this.resetCrates();
    this.bounceCd.clear();
    this.padCd.clear();
    this.lavaCd.clear();
    this.bumperCd.clear();
    this.oilCd.clear();
    let i = 0;
    for (const p of this.players.values()) {
      const sp = this.map.spawns[i++ % this.map.spawns.length];
      p.x = sp.x;
      p.y = sp.y ?? 0;
      p.z = sp.z;
      p.vy = 0;
      p.grounded = true;
      p.yaw = sp.yaw;
      p.speed = 0;
      p.vx = 0;
      p.vz = 0;
      p.hp = MAX_HP;
      p.alive = true;
      p.respawnIn = 0;
      p.shieldTimer = 0;
      p.shieldHits = 0;
      p.turboTimer = 0;
      p.stunTimer = 0;
      p.freezeTimer = 0;
      p.oilTimer = 0;
      p.spikesTimer = 0;
      p.invincibleTimer = 0;
      p.item = null;
      p.ammo = 0;
      p.fireCd = 0;
      p.kills = 0;
      p.deaths = 0;
      p.damageDealt = 0;
      p.lastAckSeq = 0;
      this.inputs.set(p.id, { throttle: 0, steer: 0, boost: false });
      const mem = this.botMem.get(p.id);
      if (mem) {
        mem.stuckT = 0;
        mem.reverseT = 0;
        mem.lastX = sp.x;
        mem.lastZ = sp.z;
      }
    }
  }

  setInput(id: string, input: KartInput, seq?: number) {
    const p = this.players.get(id);
    if (!p) return;
    this.inputs.set(id, {
      throttle: clamp(Number(input.throttle) || 0, -1, 1),
      steer: clamp(Number(input.steer) || 0, -1, 1),
      boost: !!input.boost,
    });
    if (typeof seq === "number" && Number.isFinite(seq) && seq > p.lastAckSeq) {
      p.lastAckSeq = Math.floor(seq);
    }
  }

  private findAimDir(p: KartState, maxRange: number, minDot: number): { fx: number; fz: number } {
    const baseFx = Math.sin(p.yaw);
    const baseFz = Math.cos(p.yaw);
    let bestD = maxRange;
    let bestFx = baseFx;
    let bestFz = baseFz;
    for (const target of this.players.values()) {
      if (!target.alive || target.id === p.id) continue;
      if (Math.abs(target.y - p.y) > 2.2) continue;
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d <= 0.1 || d > bestD) continue;
      const nx = dx / d;
      const nz = dz / d;
      const dot = nx * baseFx + nz * baseFz;
      if (dot >= minDot && hasLineOfSight(this.map, p.x, p.y, p.z, target.x, target.y, target.z)) {
        bestD = d;
        bestFx = nx;
        bestFz = nz;
      }
    }
    return { fx: bestFx, fz: bestFz };
  }

  fire(id: string, fromAuto = false): BattleEvent[] {
    const events: BattleEvent[] = [];
    if (this.phase !== "playing") return events;
    const p = this.players.get(id);
    if (!p || !p.alive || !p.item || p.ammo <= 0 || p.fireCd > 0 || p.stunTimer > 0 || p.freezeTimer > 0) {
      return events;
    }

    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const item = p.item;
    const py = p.y + 0.55;
    const addCd = (cd: number) => {
      p.fireCd = fromAuto ? p.fireCd + cd : cd;
    };

    if (item === "machinegun") {
      // One tap auto-fires all 165 rounds over ~6.5 s (cannot stop mid-fire).
      p.autoFireItem = "machinegun";
      const aim = this.findAimDir(p, MG_RANGE, MG_CONE_COS);
      this.projectiles.push({
        id: this.nextId++,
        kind: "mg",
        ownerId: p.id,
        x: p.x + aim.fx * (KART_RADIUS + 0.45),
        y: py,
        z: p.z + aim.fz * (KART_RADIUS + 0.45),
        vx: aim.fx * 48,
        vy: 0,
        vz: aim.fz * 48,
        ttl: MG_TTL,
        dmg: 6,
        splash: 0,
      });
      addCd(0.0394);
      p.ammo--;
      // Emit SFX event every 2nd round to keep 30 Hz broadcast lean
      if (p.ammo % 2 === 0) events.push({ type: "fire", x: p.x, y: p.y, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "bullets") {
      // One tap auto-fires all 27 bullets over ~1.67 s.
      p.autoFireItem = "bullets";
      const spread = (Math.random() * 2 - 1) * (p.grounded ? 0.03 : 0.08);
      const a = p.yaw + spread;
      const bfx = Math.sin(a);
      const bfz = Math.cos(a);
      this.projectiles.push({
        id: this.nextId++,
        kind: "bullet",
        ownerId: p.id,
        x: p.x + bfx * (KART_RADIUS + 0.45),
        y: py,
        z: p.z + bfz * (KART_RADIUS + 0.45),
        vx: bfx * 46,
        vy: 0,
        vz: bfz * 46,
        ttl: 1.5,
        dmg: 7,
        splash: 0,
      });
      addCd(0.062);
      p.ammo--;
      events.push({ type: "fire", x: p.x, y: p.y, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "rockets") {
      // Straight shooter with tiny natural dispersion (no aggressive auto-homing lock).
      const a = p.yaw + (Math.random() * 2 - 1) * 0.015;
      const rfx = Math.sin(a);
      const rfz = Math.cos(a);
      this.projectiles.push({
        id: this.nextId++,
        kind: "rocket",
        ownerId: p.id,
        x: p.x + rfx * (KART_RADIUS + 0.55),
        y: py,
        z: p.z + rfz * (KART_RADIUS + 0.55),
        vx: rfx * 36,
        vy: 0,
        vz: rfz * 36,
        ttl: 2.8,
        dmg: 50,
        splash: 3.0,
      });
      addCd(0.34);
      p.ammo--;
      events.push({ type: "fire", x: p.x, y: p.y, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "cannonballs") {
      this.projectiles.push({
        id: this.nextId++,
        kind: "cannonball",
        ownerId: p.id,
        x: p.x + fx * (KART_RADIUS + 0.55),
        y: py + 0.15,
        z: p.z + fz * (KART_RADIUS + 0.55),
        vx: fx * 26,
        vy: 5.5,
        vz: fz * 26,
        ttl: 3.0,
        dmg: 45,
        splash: 2.8,
      });
      addCd(0.38);
      p.ammo--;
      events.push({ type: "fire", x: p.x, y: p.y, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "nuke") {
      this.projectiles.push({
        id: this.nextId++,
        kind: "nuke",
        ownerId: p.id,
        x: p.x + fx * (KART_RADIUS + 0.65),
        y: py + 0.4,
        z: p.z + fz * (KART_RADIUS + 0.65),
        vx: fx * 18,
        vy: 2.2,
        vz: fz * 18,
        ttl: 2.5,
        dmg: 100,
        splash: 11.0,
      });
      addCd(0.5);
      p.ammo--;
      events.push({ type: "fire", x: p.x, y: p.y, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "grenuke") {
      this.projectiles.push({
        id: this.nextId++,
        kind: "grenuke",
        ownerId: p.id,
        x: p.x + fx * (KART_RADIUS + 0.5),
        y: py + 0.25,
        z: p.z + fz * (KART_RADIUS + 0.5),
        vx: fx * 17,
        vy: 8.8,
        vz: fz * 17,
        ttl: 3.0,
        fuse: 1.4,
        dmg: 80,
        splash: 5.8,
      });
      addCd(0.4);
      p.ammo--;
      events.push({ type: "fire", x: p.x, y: p.y, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "snowball") {
      // One tap auto-fires all 3 snowballs in a rapid burst.
      p.autoFireItem = "snowball";
      this.projectiles.push({
        id: this.nextId++,
        kind: "snowball",
        ownerId: p.id,
        x: p.x + fx * (KART_RADIUS + 0.5),
        y: py,
        z: p.z + fz * (KART_RADIUS + 0.5),
        vx: fx * 30,
        vy: 0,
        vz: fz * 30,
        ttl: 2.2,
        dmg: 7,
        splash: 0,
      });
      addCd(0.18);
      p.ammo--;
      events.push({ type: "fire", x: p.x, y: p.y, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "mines") {
      // One tap drops all 3 mines spaced behind the kart.
      p.autoFireItem = "mines";
      const lim = this.map.half - 1;
      this.mines.push({
        id: this.nextId++,
        ownerId: p.id,
        x: clamp(p.x - fx * 1.45, -lim, lim),
        y: p.y,
        z: clamp(p.z - fz * 1.45, -lim, lim),
        armIn: MINE_ARM_SEC,
        ttl: MINE_TTL_SEC,
      });
      addCd(0.28);
      p.ammo--;
      events.push({ type: "fire", x: p.x, y: p.y, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "spikes") {
      p.spikesTimer = 6.0;
      addCd(0.3);
      p.ammo--;
      events.push({ type: "fire", x: p.x, y: p.y, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "invincible") {
      p.invincibleTimer = 5.0;
      addCd(0.3);
      p.ammo--;
      events.push({ type: "boost_pad", x: p.x, y: p.y, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "fakeloot") {
      const lim = this.map.half - 1.2;
      this.fakeCrates.push({
        id: this.nextId++,
        ownerId: p.id,
        x: clamp(p.x - fx * 1.6, -lim, lim),
        y: p.y,
        z: clamp(p.z - fz * 1.6, -lim, lim),
        ttl: FAKELOOT_TTL_SEC,
      });
      addCd(0.35);
      p.ammo--;
      events.push({ type: "fire", x: p.x, y: p.y, z: p.z, actorId: p.id, actorName: p.name, item });
    }

    if (p.ammo <= 0) {
      p.item = null;
      p.ammo = 0;
      p.autoFireItem = null;
    }
    return events;
  }

  private applyDamage(
    target: KartState,
    actor: KartState | undefined,
    dmg: number,
    kx: number,
    kz: number,
    stunSec: number,
    events: BattleEvent[],
    reason?: "spikes_ko" | "invincible_ko" | "freeze" | "lava_burn" | "bumper_hit",
    ignoreInvincible = false
  ) {
    if (!target.alive) return;
    if (target.invincibleTimer > 0 && !ignoreInvincible) {
      events.push({
        type: "shield_break",
        x: target.x,
        y: target.y,
        z: target.z,
        actorId: actor?.id,
        actorName: actor?.name,
        targetId: target.id,
        targetName: target.name,
      });
      return;
    }
    target.vx += kx;
    target.vz += kz;
    if (target.shieldTimer > 0 && target.shieldHits > 0) {
      if (target.shieldHits < 50) {
        target.shieldHits--;
        if (target.shieldHits <= 0) target.shieldTimer = 0;
      }
      events.push({
        type: "shield_break",
        x: target.x,
        y: target.y,
        z: target.z,
        actorId: actor?.id,
        actorName: actor?.name,
        targetId: target.id,
        targetName: target.name,
      });
      return;
    }

    const dealt = Math.min(target.hp, this.roomConfig.modifiers === "one_hit" ? MAX_HP : dmg);
    target.hp = Math.max(0, target.hp - dealt);
    if (stunSec > 0) target.stunTimer = Math.max(target.stunTimer, stunSec);
    if (actor && actor.id !== target.id) actor.damageDealt += Math.round(dealt);

    events.push({
      type: reason && reason !== "spikes_ko" && reason !== "invincible_ko" ? reason : "hit",
      x: target.x,
      y: target.y,
      z: target.z,
      actorId: actor?.id,
      actorName: actor?.name,
      targetId: target.id,
      targetName: target.name,
      dmg: Math.round(dealt),
    });

    if (target.hp <= 0) {
      target.alive = false;
      target.respawnIn = RESPAWN_SEC;
      target.deaths++;
      target.speed = 0;
      target.vx = 0;
      target.vz = 0;
      target.vy = 0;
      target.item = null;
      target.ammo = 0;
      target.autoFireItem = null;
      target.turboTimer = 0;
      target.stunTimer = 0;
      target.freezeTimer = 0;
      target.oilTimer = 0;
      target.spikesTimer = 0;
      target.invincibleTimer = 0;
      if (actor && actor.id !== target.id) actor.kills++;
      events.push({
        type: reason === "spikes_ko" || reason === "invincible_ko" ? reason : "ko",
        x: target.x,
        y: target.y,
        z: target.z,
        actorId: actor?.id,
        actorName: actor?.name,
        targetId: target.id,
        targetName: target.name,
      });
    }
  }

  private explode(
    x: number,
    y: number,
    z: number,
    radius: number,
    maxDmg: number,
    minEdgeDmg: number,
    ownerId: string,
    directTargetId: string | null,
    evType: "explosion" | "nuke" | "fakeloot_boom",
    events: BattleEvent[],
    directDmg?: number,
    ignoreInvincible = false
  ) {
    events.push({ type: evType, x, y, z, actorId: ownerId });
    const actor = this.players.get(ownerId);
    for (const target of this.players.values()) {
      if (!target.alive) continue;
      if (target.id === ownerId && directTargetId !== ownerId && evType !== "nuke") continue;
      const dx = target.x - x;
      const dz = target.z - z;
      const d = Math.hypot(dx, dz);
      const dy = Math.abs(target.y - y);
      if ((d <= radius && dy <= Math.max(3.5, radius * 0.6)) || target.id === directTargetId) {
        const isDirect = target.id === directTargetId;
        const u = isDirect ? 1 : clamp(1 - d / radius, 0, 1);
        const dmg = isDirect && directDmg !== undefined ? directDmg : minEdgeDmg + (maxDmg - minEdgeDmg) * u;
        const nx = d > 1e-4 ? dx / d : Math.sin(actor?.yaw ?? 0);
        const nz = d > 1e-4 ? dz / d : Math.cos(actor?.yaw ?? 0);
        const push = (evType === "nuke" ? 18 : 12.5) * (0.4 + 0.6 * u);
        if (evType === "nuke") target.vy = Math.max(target.vy, 7.5 * (0.4 + 0.6 * u));
        this.applyDamage(target, actor, dmg, nx * push, nz * push, 0, events, undefined, ignoreInvincible);
      }
    }
  }

  private grantWeightedItem(p: KartState): ItemKind {
    if (this.roomConfig.weapons !== "all") {
      const found = ITEM_WEIGHTS.find((e) => e.item === this.roomConfig.weapons);
      if (found) {
        p.item = found.item;
        p.ammo = found.ammo;
        return found.item;
      }
    }
    let r = Math.random() * TOTAL_ITEM_WEIGHT;
    for (const e of ITEM_WEIGHTS) {
      r -= e.w;
      if (r <= 0) {
        p.item = e.item;
        p.ammo = e.ammo;
        return e.item;
      }
    }
    p.item = "bullets";
    p.ammo = 27;
    return "bullets";
  }

  private updateBot(bot: KartState, dt: number, events: BattleEvent[]) {
    let mem = this.botMem.get(bot.id);
    if (!mem) {
      mem = { stuckT: 0, reverseT: 0, turnDir: 1, thinkCd: 0, lastX: bot.x, lastZ: bot.z };
      this.botMem.set(bot.id, mem);
    }

    mem.thinkCd += dt;
    if (mem.thinkCd > 0.7) {
      const moved = Math.hypot(bot.x - mem.lastX, bot.z - mem.lastZ);
      mem.lastX = bot.x;
      mem.lastZ = bot.z;
      mem.thinkCd = 0;
      if (moved < 0.7 && mem.reverseT <= 0) {
        mem.stuckT += 0.7;
        if (mem.stuckT >= 1.2) {
          mem.reverseT = 0.75;
          mem.turnDir = Math.random() < 0.5 ? 1 : -1;
          mem.stuckT = 0;
        }
      } else {
        mem.stuckT = Math.max(0, mem.stuckT - 0.5);
      }
    }

    if (mem.reverseT > 0) {
      mem.reverseT -= dt;
      this.inputs.set(bot.id, { throttle: -0.9, steer: mem.turnDir, boost: false });
      return;
    }

    let nearestEnemy: KartState | null = null;
    let enemyDist = Infinity;
    for (const other of this.players.values()) {
      if (other.id === bot.id || !other.alive) continue;
      const d = Math.hypot(other.x - bot.x, other.z - bot.z);
      if (d < enemyDist) {
        enemyDist = d;
        nearestEnemy = other;
      }
    }

    let tx = 0;
    let tz = 0;
    if (!bot.item) {
      let bestCrate: CrateState | null = null;
      let bestD = Infinity;
      for (const c of this.crates) {
        if (!c.active) continue;
        const d = Math.hypot(c.x - bot.x, c.z - bot.z) + Math.abs(c.y - bot.y) * 2.5;
        if (d < bestD) {
          bestD = d;
          bestCrate = c;
        }
      }
      if (bestCrate) {
        tx = bestCrate.x;
        tz = bestCrate.z;
      } else if (nearestEnemy) {
        tx = nearestEnemy.x;
        tz = nearestEnemy.z;
      }
    } else if (nearestEnemy) {
      tx = nearestEnemy.x;
      tz = nearestEnemy.z;
    }

    let err = wrapAngle(Math.atan2(tx - bot.x, tz - bot.z) - bot.yaw);
    const probeDist = 3.2;
    const aheadBlocked = isBlockedAt(
      this.map,
      bot.x + Math.sin(bot.yaw) * probeDist,
      bot.z + Math.cos(bot.yaw) * probeDist,
      bot.y,
      KART_RADIUS + 0.35
    );
    if (aheadBlocked) {
      const leftClear = !isBlockedAt(
        this.map,
        bot.x + Math.sin(bot.yaw + 0.7) * probeDist,
        bot.z + Math.cos(bot.yaw + 0.7) * probeDist,
        bot.y,
        KART_RADIUS + 0.25
      );
      const rightClear = !isBlockedAt(
        this.map,
        bot.x + Math.sin(bot.yaw - 0.7) * probeDist,
        bot.z + Math.cos(bot.yaw - 0.7) * probeDist,
        bot.y,
        KART_RADIUS + 0.25
      );
      if (leftClear && !rightClear) err = 1.0;
      else if (rightClear && !leftClear) err = -1.0;
      else err = mem.turnDir * 1.1;
    }

    const steer = clamp(err * 1.8, -1, 1);
    const throttle = Math.abs(err) > 1.35 ? 0.35 : 0.95;
    const boost = !aheadBlocked && Math.abs(err) < 0.35 && enemyDist > 8 && bot.turboTimer <= 0;
    this.inputs.set(bot.id, { throttle, steer, boost });

    if (bot.item && bot.fireCd <= 0 && nearestEnemy) {
      const angToEnemy = Math.abs(wrapAngle(Math.atan2(nearestEnemy.x - bot.x, nearestEnemy.z - bot.z) - bot.yaw));
      const angToRear = Math.abs(wrapAngle(Math.atan2(nearestEnemy.x - bot.x, nearestEnemy.z - bot.z) - (bot.yaw + Math.PI)));
      const los = hasLineOfSight(this.map, bot.x, bot.y, bot.z, nearestEnemy.x, nearestEnemy.y, nearestEnemy.z);
      if (
        (bot.item === "machinegun" ||
          bot.item === "bullets" ||
          bot.item === "rockets" ||
          bot.item === "cannonballs" ||
          bot.item === "snowball") &&
        enemyDist < 26 &&
        angToEnemy < 0.28 &&
        los
      ) {
        events.push(...this.fire(bot.id));
      } else if (bot.item === "nuke" && enemyDist < 16 && enemyDist > 6 && angToEnemy < 0.35 && los) {
        events.push(...this.fire(bot.id));
      } else if (bot.item === "grenuke" && enemyDist < 18 && angToEnemy < 0.35) {
        events.push(...this.fire(bot.id));
      } else if ((bot.item === "mines" || bot.item === "fakeloot") && enemyDist < 9 && angToRear < 0.95) {
        events.push(...this.fire(bot.id));
      } else if (bot.item === "spikes" && enemyDist < 10) {
        events.push(...this.fire(bot.id));
      } else if (bot.item === "invincible" && (enemyDist < 14 || bot.hp < 55)) {
        events.push(...this.fire(bot.id));
      }
    }
  }

  step(rawDt: number): BattleEvent[] {
    const dt = clamp(rawDt, 0, 0.1);
    const events: BattleEvent[] = [];
    this.t += dt;

    if (this.phase === "countdown") {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.phase = "playing";
        this.timeLeft = this.roomConfig.roundFormat === "timer" ? Math.max(30, this.roomConfig.roundTimerSec) : 3600;
      }
      return events;
    }

    if (this.phase !== "playing") return events;

    if (this.roomConfig.roundFormat === "timer") {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.phase = "ended";
        events.push({ type: "end" });
        return events;
      }
    } else {
      for (const pl of this.players.values()) {
        if (pl.kills >= this.roomConfig.scoreTarget) {
          this.phase = "ended";
          events.push({ type: "end" });
          return events;
        }
      }
    }

    for (const c of this.crates) {
      if (!c.active) {
        c.respawnIn = Math.max(0, c.respawnIn - dt);
        if (c.respawnIn <= 0) c.active = true;
      }
    }

    const aliveList: KartState[] = [];
    for (const p of this.players.values()) {
      for (const cd of [this.bounceCd, this.padCd, this.lavaCd, this.bumperCd, this.oilCd]) {
        const v = cd.get(p.id);
        if (v && v > 0) cd.set(p.id, Math.max(0, v - dt));
      }

      if (!p.alive) {
        p.respawnIn = Math.max(0, p.respawnIn - dt);
        if (p.respawnIn <= 0) {
          const sp = this.pickSpawn(true);
          p.x = sp.x;
          p.y = sp.y;
          p.z = sp.z;
          p.vy = 0;
          p.grounded = true;
          p.yaw = sp.yaw;
          p.speed = 0;
          p.vx = 0;
          p.vz = 0;
          p.hp = MAX_HP;
          p.alive = true;
          p.shieldTimer = SPAWN_SHIELD_SEC;
          p.shieldHits = 99;
          p.turboTimer = 0;
          p.stunTimer = 0;
          p.freezeTimer = 0;
          p.oilTimer = 0;
          p.spikesTimer = 0;
          p.invincibleTimer = 0;
          p.fireCd = 0;
        }
        continue;
      }

      if (p.shieldTimer > 0) {
        p.shieldTimer = Math.max(0, p.shieldTimer - dt);
        if (p.shieldTimer <= 0) p.shieldHits = 0;
      }
      if (p.turboTimer > 0) p.turboTimer = Math.max(0, p.turboTimer - dt);
      if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
      if (p.freezeTimer > 0) p.freezeTimer = Math.max(0, p.freezeTimer - dt);
      if (p.oilTimer > 0) p.oilTimer = Math.max(0, p.oilTimer - dt);
      if (p.spikesTimer > 0) p.spikesTimer = Math.max(0, p.spikesTimer - dt);
      if (p.invincibleTimer > 0) p.invincibleTimer = Math.max(0, p.invincibleTimer - dt);
      const autoActive = !!p.autoFireItem && p.autoFireItem === p.item && p.ammo > 0 && p.stunTimer <= 0 && p.freezeTimer <= 0;
      if (autoActive) {
        p.fireCd = Math.max(-0.1, p.fireCd - dt);
      } else {
        p.fireCd = Math.max(0, p.fireCd - dt);
      }

      if (p.bot && p.stunTimer <= 0 && p.freezeTimer <= 0) this.updateBot(p, dt, events);

      // Sub-tick accumulator auto-fire loop: identical round count & DPS at 30 Hz and 60 Hz!
      if (p.autoFireItem && p.autoFireItem === p.item && p.ammo > 0 && p.stunTimer <= 0 && p.freezeTimer <= 0) {
        let guard = 0;
        while (p.autoFireItem === p.item && p.ammo > 0 && p.fireCd <= 0 && guard++ < 8) {
          events.push(...this.fire(p.id, true));
        }
      } else if (p.autoFireItem && p.autoFireItem !== p.item) {
        p.autoFireItem = null;
      }

      const inp = this.inputs.get(p.id) ?? { throttle: 0, steer: 0, boost: false };
      const modScale = this.roomConfig.modifiers === "fast" ? 1.25 : 1;
      const gravScale = this.roomConfig.modifiers === "low_grav" ? 0.48 : 1;
      const res = stepSingleKart(p, inp, dt, this.map, this.t, modScale, gravScale);
      for (const ev of res.events) {
        if (ev.type === "wall_bounce") {
          if ((this.bounceCd.get(p.id) ?? 0) <= 0) {
            this.bounceCd.set(p.id, 0.3);
            events.push(ev);
          }
        } else {
          events.push(ev);
        }
      }

      // Hazards (oil, lava, spike_bumper)
      for (const h of this.map.hazards) {
        if (h.yMax !== undefined && p.y > h.yMax) continue;
        const dx = p.x - h.x;
        const dz = p.z - h.z;
        const d = Math.hypot(dx, dz);
        if (h.kind === "oil" && d <= h.r) {
          if ((this.oilCd.get(p.id) ?? 0) <= 0) {
            this.oilCd.set(p.id, 1.0);
            events.push({ type: "oil_slip", x: p.x, y: p.y, z: p.z, actorId: p.id });
          }
        } else if (h.kind === "lava" && d <= h.r) {
          if ((this.lavaCd.get(p.id) ?? 0) <= 0) {
            this.lavaCd.set(p.id, 0.5);
            const cl = Math.hypot(-p.x, -p.z) || 1;
            p.vy = Math.max(p.vy, 6.2);
            p.grounded = false;
            this.applyDamage(p, undefined, 18 * 0.5, (-p.x / cl) * 6, (-p.z / cl) * 6, 0, events, "lava_burn");
          }
        } else if (h.kind === "spike_bumper" && d <= h.r + KART_RADIUS) {
          const nx = d > 1e-4 ? dx / d : 1;
          const nz = d > 1e-4 ? dz / d : 0;
          p.x = h.x + nx * (h.r + KART_RADIUS);
          p.z = h.z + nz * (h.r + KART_RADIUS);
          if ((this.bumperCd.get(p.id) ?? 0) <= 0) {
            this.bumperCd.set(p.id, 0.45);
            this.applyDamage(p, undefined, 25, nx * 12, nz * 12, 0.25, events, "bumper_hit");
          }
        }
      }

      // Boost pads
      for (const pad of this.map.boostPads) {
        if (Math.abs(p.y - (pad.y ?? 0)) > 1.2) continue;
        if (Math.hypot(p.x - pad.x, p.z - pad.z) <= pad.r + KART_RADIUS * 0.5) {
          p.turboTimer = Math.max(p.turboTimer, 1.35);
          if ((this.padCd.get(p.id) ?? 0) <= 0) {
            this.padCd.set(p.id, 1.0);
            events.push({ type: "boost_pad", x: pad.x, y: p.y, z: pad.z, actorId: p.id, actorName: p.name });
          }
        }
      }

      // Mystery crates
      for (const c of this.crates) {
        if (!c.active) continue;
        if (Math.abs(p.y - c.y) > 1.4) continue;
        if (Math.hypot(p.x - c.x, p.z - c.z) <= KART_RADIUS + 0.95) {
          c.active = false;
          c.respawnIn = CRATE_RESPAWN_SEC;
          if (!p.item) {
            const item = this.grantWeightedItem(p);
            events.push({ type: "pickup", x: c.x, y: c.y, z: c.z, actorId: p.id, actorName: p.name, item });
          } else {
            p.hp = Math.min(MAX_HP, p.hp + 15);
            p.turboTimer = Math.max(p.turboTimer, 0.8);
            events.push({ type: "pickup", x: c.x, y: c.y, z: c.z, actorId: p.id, actorName: p.name, item: p.item });
          }
        }
      }

      aliveList.push(p);
    }

    // Fake loot crates (explode when any opponent touches them)
    for (let i = this.fakeCrates.length - 1; i >= 0; i--) {
      const fc = this.fakeCrates[i];
      fc.ttl -= dt;
      if (fc.ttl <= 0) {
        this.fakeCrates.splice(i, 1);
        continue;
      }
      let trigger: KartState | null = null;
      for (const target of aliveList) {
        if (target.id === fc.ownerId) continue;
        if (Math.abs(target.y - fc.y) > 1.4) continue;
        if (Math.hypot(target.x - fc.x, target.z - fc.z) <= KART_RADIUS + 0.95) {
          trigger = target;
          break;
        }
      }
      if (trigger) {
        this.fakeCrates.splice(i, 1);
        events.push({ type: "fakeloot_boom", x: fc.x, y: fc.y, z: fc.z, actorId: fc.ownerId });
        const actor = this.players.get(fc.ownerId);
        // Fake loot: 100 direct instant smash (<= 1.45 m), 25 minor splash (<= 3.0 m); Invincibility protects!
        for (const target of this.players.values()) {
          if (!target.alive) continue;
          const dx = target.x - fc.x;
          const dz = target.z - fc.z;
          const d = Math.hypot(dx, dz);
          if (Math.abs(target.y - fc.y) > 2.2 || d > FAKELOOT_BLAST_R) continue;
          if (target.id === fc.ownerId && target.id !== trigger.id) continue;
          const isDirect = target.id === trigger.id || d <= FAKELOOT_DIRECT_R;
          const dmg = isDirect ? MAX_HP : 25;
          const nx = d > 1e-4 ? dx / d : Math.sin(actor?.yaw ?? 0);
          const nz = d > 1e-4 ? dz / d : Math.cos(actor?.yaw ?? 0);
          const push = isDirect ? 14 : 8;
          this.applyDamage(target, actor, dmg, nx * push, nz * push, 0, events, undefined, false);
        }
      }
    }

    // Kart-vs-Kart collisions + spikes / invincible contact KO
    const minDist = KART_RADIUS * 2;
    for (let i = 0; i < aliveList.length; i++) {
      for (let j = i + 1; j < aliveList.length; j++) {
        const a = aliveList[i];
        const b = aliveList[j];
        if (!a.alive || !b.alive) continue;
        if (Math.abs(a.y - b.y) > 1.4) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);

        if (a.invincibleTimer > 0 && b.invincibleTimer <= 0 && d <= 1.45) {
          this.applyDamage(b, a, 999, (dx / (d || 1)) * 12, (dz / (d || 1)) * 12, 0, events, "invincible_ko");
          continue;
        }
        if (b.invincibleTimer > 0 && a.invincibleTimer <= 0 && d <= 1.45) {
          this.applyDamage(a, b, 999, (-dx / (d || 1)) * 12, (-dz / (d || 1)) * 12, 0, events, "invincible_ko");
          continue;
        }
        if (a.spikesTimer > 0 && b.invincibleTimer <= 0 && d <= 1.65) {
          this.applyDamage(b, a, 999, (dx / (d || 1)) * 10, (dz / (d || 1)) * 10, 0, events, "spikes_ko");
          continue;
        }
        if (b.spikesTimer > 0 && a.invincibleTimer <= 0 && d <= 1.65) {
          this.applyDamage(a, b, 999, (-dx / (d || 1)) * 10, (-dz / (d || 1)) * 10, 0, events, "spikes_ko");
          continue;
        }
        // Snowball shatter KO: ramming a frozen rival at speed shatters them instantly!
        if (b.freezeTimer > 0 && a.freezeTimer <= 0 && d <= minDist + 0.3 && Math.abs(a.speed) >= 5) {
          this.applyDamage(b, a, 999, (dx / (d || 1)) * 12, (dz / (d || 1)) * 12, 0, events, "freeze");
          continue;
        }
        if (a.freezeTimer > 0 && b.freezeTimer <= 0 && d <= minDist + 0.3 && Math.abs(b.speed) >= 5) {
          this.applyDamage(a, b, 999, (-dx / (d || 1)) * 12, (-dz / (d || 1)) * 12, 0, events, "freeze");
          continue;
        }

        if (d < minDist) {
          const nx = d > 1e-4 ? dx / d : 1;
          const nz = d > 1e-4 ? dz / d : 0;
          const pen = (minDist - d) * 0.5;
          a.x -= nx * pen;
          a.z -= nz * pen;
          b.x += nx * pen;
          b.z += nz * pen;
          const relVn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
          if (relVn < 0) {
            const imp = -relVn * 0.6;
            a.vx -= nx * imp;
            a.vz -= nz * imp;
            b.vx += nx * imp;
            b.vz += nz * imp;
            if (imp > 3.2 && (this.bounceCd.get(a.id) ?? 0) <= 0) {
              this.bounceCd.set(a.id, 0.35);
              events.push({ type: "wall_bounce", x: (a.x + b.x) * 0.5, y: a.y, z: (a.z + b.z) * 0.5, actorId: a.id, targetId: b.id });
            }
          }
        }
      }
    }

    // Projectiles (7 distinct behaviors)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.ttl -= dt;

      // Gravity for cannonball, nuke, grenuke
      if (pr.kind === "cannonball") pr.vy -= 14 * dt;
      else if (pr.kind === "nuke") pr.vy -= 10 * dt;
      else if (pr.kind === "grenuke") pr.vy -= 22 * dt;

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;

      // Grenuke fuse countdown
      if (pr.fuse !== undefined) {
        pr.fuse -= dt;
        if (pr.fuse <= 0) {
          this.projectiles.splice(i, 1);
          this.explode(pr.x, Math.max(0, pr.y), pr.z, pr.splash, 80, 25, pr.ownerId, null, "explosion", events);
          continue;
        }
      }

      // Ground bounce / impact for arcing projectiles
      const groundY = sampleGround(this.map, pr.x, pr.z, pr.y + 0.3, this.t).y;
      if (pr.y <= groundY + 0.25) {
        if (pr.kind === "grenuke" || pr.kind === "cannonball") {
          pr.y = groundY + 0.25;
          pr.vy = Math.abs(pr.vy) * 0.58;
          pr.vx *= 0.86;
          pr.vz *= 0.86;
        } else if (pr.kind === "nuke") {
          this.projectiles.splice(i, 1);
          this.explode(pr.x, groundY, pr.z, pr.splash, 50, 18, pr.ownerId, null, "nuke", events, 100);
          continue;
        }
      }

      let remove = pr.ttl <= 0;
      const outOfBounds = Math.abs(pr.x) >= this.map.half || Math.abs(pr.z) >= this.map.half;
      if (outOfBounds) {
        if (pr.kind === "grenuke") {
          if (Math.abs(pr.x) >= this.map.half) { pr.x = clamp(pr.x, -this.map.half + 0.3, this.map.half - 0.3); pr.vx = -pr.vx * 0.7; }
          if (Math.abs(pr.z) >= this.map.half) { pr.z = clamp(pr.z, -this.map.half + 0.3, this.map.half - 0.3); pr.vz = -pr.vz * 0.7; }
        } else {
          remove = true;
        }
      }

      if (!remove) {
        for (const b of this.map.boxes) {
          if (boxActiveAtY(b, pr.y) && pointInExpandedBox(pr.x, pr.z, b, PROJ_RADIUS)) {
            if (pr.kind === "grenuke") {
              const dx = Math.abs(pr.x - b.x) / b.hw;
              const dz = Math.abs(pr.z - b.z) / b.hd;
              if (dx > dz) pr.vx = -pr.vx * 0.7; else pr.vz = -pr.vz * 0.7;
            } else {
              remove = true;
            }
            break;
          }
        }
      }

      let hitTarget: KartState | null = null;
      if (!remove && pr.kind !== "grenuke") {
        for (const target of aliveList) {
          if (target.id === pr.ownerId) continue;
          if (Math.abs(target.y + 0.5 - pr.y) > 1.3) continue;
          if (Math.hypot(target.x - pr.x, target.z - pr.z) <= KART_RADIUS + PROJ_RADIUS) {
            hitTarget = target;
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        this.projectiles.splice(i, 1);
        if (pr.kind === "nuke") {
          this.explode(pr.x, Math.max(0, pr.y), pr.z, pr.splash, 50, 18, pr.ownerId, hitTarget?.id ?? null, "nuke", events, 100);
        } else if (pr.kind === "rocket") {
          this.explode(pr.x, Math.max(0, pr.y), pr.z, pr.splash, 25, 12, pr.ownerId, hitTarget?.id ?? null, "explosion", events, 50);
        } else if (pr.kind === "cannonball") {
          this.explode(pr.x, Math.max(0, pr.y), pr.z, pr.splash, 45, 18, pr.ownerId, hitTarget?.id ?? null, "explosion", events, 45);
        } else if (hitTarget && pr.kind === "mg") {
          // Authentic MG distance falloff: 6 dmg close-range down to 2 dmg at max range.
          const falloff = clamp(pr.ttl / MG_TTL, 0.34, 1.0);
          const actor = this.players.get(pr.ownerId);
          const spd = Math.hypot(pr.vx, pr.vz) || 1;
          this.applyDamage(hitTarget, actor, Math.round(pr.dmg * falloff), (pr.vx / spd) * 1.8, (pr.vz / spd) * 1.8, 0, events);
        } else if (hitTarget && pr.kind === "snowball") {
          const actor = this.players.get(pr.ownerId);
          hitTarget.freezeTimer = Math.max(hitTarget.freezeTimer, 3.0);
          const spd = Math.hypot(pr.vx, pr.vz) || 1;
          this.applyDamage(hitTarget, actor, pr.dmg, (pr.vx / spd) * 4.5, (pr.vz / spd) * 4.5, 0, events, "freeze");
        } else if (hitTarget) {
          const actor = this.players.get(pr.ownerId);
          const spd = Math.hypot(pr.vx, pr.vz) || 1;
          this.applyDamage(hitTarget, actor, pr.dmg, (pr.vx / spd) * 3.5, (pr.vz / spd) * 3.5, 0, events);
        }
      }
    }

    // Mines
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.ttl -= dt;
      if (m.armIn > 0) m.armIn = Math.max(0, m.armIn - dt);
      if (m.ttl <= 0) {
        this.mines.splice(i, 1);
        continue;
      }
      if (m.armIn > 0) continue;

      let triggered = false;
      for (const target of aliveList) {
        if (target.id === m.ownerId) continue;
        if (Math.abs(target.y - m.y) > 1.3) continue;
        if (Math.hypot(target.x - m.x, target.z - m.z) <= MINE_TRIGGER_R) {
          triggered = true;
          break;
        }
      }
      if (triggered) {
        this.mines.splice(i, 1);
        events.push({ type: "explosion", x: m.x, y: m.y, z: m.z, actorId: m.ownerId });
        const actor = this.players.get(m.ownerId);
        // Exact Smash Karts mine rule: direct step-on (<= 1.25m) = INSTANT KO (100 dmg),
        // outer blast radius (1.25..3.4m) = linear 40 -> 20 dmg!
        for (const target of this.players.values()) {
          if (!target.alive) continue;
          const dx = target.x - m.x;
          const dz = target.z - m.z;
          const d = Math.hypot(dx, dz);
          if (Math.abs(target.y - m.y) > 2.2 || d > MINE_BLAST_R) continue;
          const dmg =
            d <= MINE_DIRECT_R
              ? MAX_HP
              : Math.round(40 - 20 * clamp((d - MINE_DIRECT_R) / (MINE_BLAST_R - MINE_DIRECT_R), 0, 1));
          const nx = d > 1e-4 ? dx / d : Math.sin(actor?.yaw ?? 0);
          const nz = d > 1e-4 ? dz / d : Math.cos(actor?.yaw ?? 0);
          const push = d <= MINE_DIRECT_R ? 14 : 9.5;
          target.vy = Math.max(target.vy, d <= MINE_DIRECT_R ? 6.5 : 3.5);
          this.applyDamage(target, actor, dmg, nx * push, nz * push, 0, events);
        }
      }
    }

    return events;
  }

  getStandings(): BattleStanding[] {
    const list = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      livery: p.livery,
      bot: p.bot,
      kills: p.kills,
      deaths: p.deaths,
      damageDealt: p.damageDealt,
      rank: 0,
    }));
    list.sort((a, b) => {
      if (b.kills !== a.kills) return b.kills - a.kills;
      if (b.damageDealt !== a.damageDealt) return b.damageDealt - a.damageDealt;
      if (a.deaths !== b.deaths) return a.deaths - b.deaths;
      return a.name.localeCompare(b.name);
    });
    list.forEach((row, i) => {
      row.rank = i + 1;
    });
    return list;
  }

  getSnapshot(): BattleSnapshot {
    return {
      t: this.t,
      mapId: this.mapId,
      gearTime: this.t,
      phase: this.phase,
      timeLeft: this.timeLeft,
      botsEnabled: this.botsEnabled,
      hostId: this.hostId,
      roomConfig: { ...this.roomConfig },
      players: [...this.players.values()].map((p) => ({ ...p })),
      projectiles: this.projectiles.map((pr) => ({ ...pr })),
      mines: this.mines.map((m) => ({ ...m })),
      fakeCrates: this.fakeCrates.map((fc) => ({ ...fc })),
      crates: this.crates.map((c) => ({ ...c })),
      ...(this.phase === "ended" ? { standings: this.getStandings() } : {}),
    };
  }
}
