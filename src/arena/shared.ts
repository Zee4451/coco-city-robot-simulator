// Pure zero-DOM Coco Smash Kart simulation shared by Cloudflare Durable Object and offline client.
// Coordinate convention matches Coco robot: +Z forward, +X left, yaw = atan2(fwd.x, fwd.z).

export const ARENA_HALF = 28;
export const KART_RADIUS = 0.65;
export const KART_SPEED = 11.5;
export const BOOST_SPEED = 18.5;
export const REVERSE_SPEED = 6.5;
export const TURN_RATE = 3.1;
export const MAX_HP = 100;
export const MATCH_SEC = 180;
export const COUNTDOWN_SEC = 3;
export const RESPAWN_SEC = 3;
export const SPAWN_SHIELD_SEC = 2;
export const CRATE_RESPAWN_SEC = 6;
export const MAX_ROOM_PLAYERS = 6;

const ACCEL = 22;
const DECEL = 18;
const ROCKET_SPEED = 28;
const BLASTER_SPEED = 34;
const PROJ_RADIUS = 0.35;
const MINE_ARM_SEC = 0.8;
const MINE_TTL_SEC = 45;
const MINE_TRIGGER_R = 1.6;
const MINE_BLAST_R = 2.6;
const EMP_RADIUS = 5.5;
const EMP_DMG = 35;
const EMP_STUN_SEC = 0.8;

export interface CoverBox {
  x: number;
  z: number;
  hw: number;
  hd: number;
  h: number;
}

export const COVER_BOXES: readonly CoverBox[] = [
  // Central landmark pillar
  { x: 0, z: 0, hw: 2.6, hd: 2.6, h: 2.4 },
  // 4 symmetrical inner corner pillars
  { x: -12, z: -12, hw: 2.2, hd: 2.2, h: 2.0 },
  { x: 12, z: -12, hw: 2.2, hd: 2.2, h: 2.0 },
  { x: -12, z: 12, hw: 2.2, hd: 2.2, h: 2.0 },
  { x: 12, z: 12, hw: 2.2, hd: 2.2, h: 2.0 },
  // 4 symmetrical outer lane bunkers
  { x: 0, z: -19, hw: 3.4, hd: 1.0, h: 1.6 },
  { x: 0, z: 19, hw: 3.4, hd: 1.0, h: 1.6 },
  { x: -19, z: 0, hw: 1.0, hd: 3.4, h: 1.6 },
  { x: 19, z: 0, hw: 1.0, hd: 3.4, h: 1.6 },
];

export const BOOST_PADS: readonly { x: number; z: number; r: number }[] = [
  { x: 0, z: -10, r: 1.8 },
  { x: 0, z: 10, r: 1.8 },
  { x: -10, z: 0, r: 1.8 },
  { x: 10, z: 0, r: 1.8 },
];

export const SPAWNS: readonly { x: number; z: number; yaw: number }[] = [
  { x: -22, z: -22, yaw: Math.atan2(22, 22) },
  { x: 22, z: -22, yaw: Math.atan2(-22, 22) },
  { x: -22, z: 22, yaw: Math.atan2(22, -22) },
  { x: 22, z: 22, yaw: Math.atan2(-22, -22) },
  { x: 0, z: -24.5, yaw: 0 },
  { x: 0, z: 24.5, yaw: Math.PI },
];

export const CRATE_POSITIONS: readonly { x: number; z: number }[] = [
  { x: -6.5, z: -6.5 },
  { x: 6.5, z: -6.5 },
  { x: -6.5, z: 6.5 },
  { x: 6.5, z: 6.5 },
  { x: -23.5, z: 0 },
  { x: 23.5, z: 0 },
  { x: 0, z: -14.5 },
  { x: 0, z: 14.5 },
];

export type ItemKind = "rocket" | "blaster" | "mine" | "turbo" | "shield" | "emp";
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
  z: number;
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
  item: ItemKind | null;
  ammo: number;
  fireCd: number;
  kills: number;
  deaths: number;
  damageDealt: number;
}

export interface ProjectileState {
  id: number;
  kind: "rocket" | "blaster";
  ownerId: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  ttl: number;
  dmg: number;
  splash: number;
}

export interface MineState {
  id: number;
  ownerId: string;
  x: number;
  z: number;
  armIn: number;
  ttl: number;
}

export interface CrateState {
  id: number;
  x: number;
  z: number;
  active: boolean;
  respawnIn: number;
}

export interface BattleEvent {
  type: "hit" | "ko" | "pickup" | "explosion" | "shield_break" | "fire" | "emp" | "boost_pad" | "wall_bounce" | "end";
  x?: number;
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

export interface BattleSnapshot {
  t: number;
  phase: BattlePhase;
  timeLeft: number;
  botsEnabled: boolean;
  hostId: string | null;
  players: KartState[];
  projectiles: ProjectileState[];
  mines: MineState[];
  crates: CrateState[];
  standings?: BattleStanding[];
}

const ITEM_POOL: readonly ItemKind[] = ["rocket", "blaster", "mine", "turbo", "shield", "emp"];
const BOT_NAMES = ["MINT", "NOVA", "BOLT", "PIXEL", "ZAP", "ECHO"];
const BOT_LIVERIES = [0x22d3ee, 0xa855f7, 0xf59e0b, 0x10b981, 0xf43f5e, 0x3b82f6];

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function pointInExpandedBox(x: number, z: number, b: CoverBox, pad: number): boolean {
  return Math.abs(x - b.x) <= b.hw + pad && Math.abs(z - b.z) <= b.hd + pad;
}

function isBlockedAt(x: number, z: number, pad: number): boolean {
  if (Math.abs(x) >= ARENA_HALF - pad || Math.abs(z) >= ARENA_HALF - pad) return true;
  for (const b of COVER_BOXES) {
    if (pointInExpandedBox(x, z, b, pad)) return true;
  }
  return false;
}

function hasLineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(dist / 0.9));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    for (const b of COVER_BOXES) {
      if (pointInExpandedBox(x, z, b, 0.2)) return false;
    }
  }
  return true;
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
  phase: BattlePhase = "lobby";
  timeLeft = 0;
  botsEnabled: boolean;
  hostId: string | null = null;

  private players = new Map<string, KartState>();
  private inputs = new Map<string, KartInput>();
  private bounceCd = new Map<string, number>();
  private padCd = new Map<string, number>();
  private botMem = new Map<string, BotMemory>();
  private projectiles: ProjectileState[] = [];
  private mines: MineState[] = [];
  private crates: CrateState[] = [];
  private nextId = 1;
  private botSeq = 0;

  constructor(opts?: { botsEnabled?: boolean; targetPlayers?: number }) {
    this.botsEnabled = opts?.botsEnabled ?? true;
    this.resetCrates();
    if (this.botsEnabled && opts?.targetPlayers && opts.targetPlayers > 0) {
      this.fillBots(opts.targetPlayers);
    }
  }

  private resetCrates() {
    this.crates = CRATE_POSITIONS.map((p, i) => ({
      id: i + 1,
      x: p.x,
      z: p.z,
      active: true,
      respawnIn: 0,
    }));
  }

  private pickSpawn(avoidEnemies: boolean): { x: number; z: number; yaw: number } {
    if (!avoidEnemies) {
      const used = this.players.size;
      return SPAWNS[used % SPAWNS.length];
    }
    let best = SPAWNS[0];
    let bestScore = -1;
    for (const sp of SPAWNS) {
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
    return best;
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
      z: sp.z,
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
      item: null,
      ammo: 0,
      fireCd: 0,
      kills: 0,
      deaths: 0,
      damageDealt: 0,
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
    this.resetCrates();
    this.bounceCd.clear();
    this.padCd.clear();
    let i = 0;
    for (const p of this.players.values()) {
      const sp = SPAWNS[i++ % SPAWNS.length];
      p.x = sp.x;
      p.z = sp.z;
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
      p.item = null;
      p.ammo = 0;
      p.fireCd = 0;
      p.kills = 0;
      p.deaths = 0;
      p.damageDealt = 0;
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

  setInput(id: string, input: KartInput) {
    if (!this.players.has(id)) return;
    this.inputs.set(id, {
      throttle: clamp(Number(input.throttle) || 0, -1, 1),
      steer: clamp(Number(input.steer) || 0, -1, 1),
      boost: !!input.boost,
    });
  }

  fire(id: string): BattleEvent[] {
    const events: BattleEvent[] = [];
    if (this.phase !== "playing") return events;
    const p = this.players.get(id);
    if (!p || !p.alive || !p.item || p.ammo <= 0 || p.fireCd > 0 || p.stunTimer > 0) return events;

    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const item = p.item;

    if (item === "rocket") {
      this.projectiles.push({
        id: this.nextId++,
        kind: "rocket",
        ownerId: p.id,
        x: p.x + fx * (KART_RADIUS + 0.55),
        z: p.z + fz * (KART_RADIUS + 0.55),
        vx: fx * ROCKET_SPEED,
        vz: fz * ROCKET_SPEED,
        ttl: 3.2,
        dmg: 50,
        splash: 2.8,
      });
      p.fireCd = 0.35;
      p.ammo--;
      events.push({ type: "fire", x: p.x, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "blaster") {
      this.projectiles.push({
        id: this.nextId++,
        kind: "blaster",
        ownerId: p.id,
        x: p.x + fx * (KART_RADIUS + 0.45),
        z: p.z + fz * (KART_RADIUS + 0.45),
        vx: fx * BLASTER_SPEED,
        vz: fz * BLASTER_SPEED,
        ttl: 2.0,
        dmg: 20,
        splash: 0,
      });
      p.fireCd = 0.18;
      p.ammo--;
      events.push({ type: "fire", x: p.x, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "mine") {
      this.mines.push({
        id: this.nextId++,
        ownerId: p.id,
        x: clamp(p.x - fx * 1.45, -ARENA_HALF + 1, ARENA_HALF - 1),
        z: clamp(p.z - fz * 1.45, -ARENA_HALF + 1, ARENA_HALF - 1),
        armIn: MINE_ARM_SEC,
        ttl: MINE_TTL_SEC,
      });
      p.fireCd = 0.4;
      p.ammo--;
      events.push({ type: "fire", x: p.x, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "turbo") {
      p.turboTimer = 2.2;
      p.fireCd = 0.3;
      p.ammo--;
      events.push({ type: "boost_pad", x: p.x, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "shield") {
      p.shieldTimer = 7;
      p.shieldHits = 2;
      p.fireCd = 0.3;
      p.ammo--;
      events.push({ type: "fire", x: p.x, z: p.z, actorId: p.id, actorName: p.name, item });
    } else if (item === "emp") {
      p.fireCd = 0.4;
      p.ammo--;
      events.push({ type: "emp", x: p.x, z: p.z, actorId: p.id, actorName: p.name, item });
      for (const target of this.players.values()) {
        if (!target.alive || target.id === p.id) continue;
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d <= EMP_RADIUS) {
          const nx = d > 1e-4 ? dx / d : fx;
          const nz = d > 1e-4 ? dz / d : fz;
          this.applyDamage(target, p, EMP_DMG, nx * 13, nz * 13, EMP_STUN_SEC, events);
        }
      }
    }

    if (p.ammo <= 0) {
      p.item = null;
      p.ammo = 0;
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
    events: BattleEvent[]
  ) {
    if (!target.alive) return;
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
        z: target.z,
        actorId: actor?.id,
        actorName: actor?.name,
        targetId: target.id,
        targetName: target.name,
      });
      return;
    }

    const dealt = Math.min(target.hp, dmg);
    target.hp = Math.max(0, target.hp - dmg);
    if (stunSec > 0) target.stunTimer = Math.max(target.stunTimer, stunSec);
    if (actor && actor.id !== target.id) actor.damageDealt += Math.round(dealt);

    events.push({
      type: "hit",
      x: target.x,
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
      target.item = null;
      target.ammo = 0;
      target.turboTimer = 0;
      target.stunTimer = 0;
      if (actor && actor.id !== target.id) actor.kills++;
      events.push({
        type: "ko",
        x: target.x,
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
    z: number,
    radius: number,
    maxDmg: number,
    ownerId: string,
    directTargetId: string | null,
    events: BattleEvent[]
  ) {
    events.push({ type: "explosion", x, z, actorId: ownerId });
    const actor = this.players.get(ownerId);
    for (const target of this.players.values()) {
      if (!target.alive) continue;
      if (target.id === ownerId && directTargetId !== ownerId) continue;
      const dx = target.x - x;
      const dz = target.z - z;
      const d = Math.hypot(dx, dz);
      if (d <= radius || target.id === directTargetId) {
        const falloff = target.id === directTargetId ? 1 : clamp(1 - d / (radius * 1.15), 0.35, 1);
        const nx = d > 1e-4 ? dx / d : Math.sin(actor?.yaw ?? 0);
        const nz = d > 1e-4 ? dz / d : Math.cos(actor?.yaw ?? 0);
        const push = 11 * falloff;
        this.applyDamage(target, actor, maxDmg * falloff, nx * push, nz * push, 0, events);
      }
    }
  }

  private grantRandomItem(p: KartState): ItemKind {
    // Slightly favor attack items when trailing
    const item = ITEM_POOL[Math.floor(Math.random() * ITEM_POOL.length)];
    p.item = item;
    p.ammo = item === "blaster" ? 4 : 1;
    return item;
  }

  private updateBot(bot: KartState, dt: number, events: BattleEvent[]) {
    let mem = this.botMem.get(bot.id);
    if (!mem) {
      mem = { stuckT: 0, reverseT: 0, turnDir: 1, thinkCd: 0, lastX: bot.x, lastZ: bot.z };
      this.botMem.set(bot.id, mem);
    }

    // Track stuck recovery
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

    // Choose target: crate if unarmed, else nearest enemy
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
        const d = Math.hypot(c.x - bot.x, c.z - bot.z);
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

    const desiredYaw = Math.atan2(tx - bot.x, tz - bot.z);
    let err = wrapAngle(desiredYaw - bot.yaw);

    // Simple obstacle-avoidance whisker probes
    const probeDist = 3.2;
    const aheadBlocked = isBlockedAt(bot.x + Math.sin(bot.yaw) * probeDist, bot.z + Math.cos(bot.yaw) * probeDist, KART_RADIUS + 0.35);
    if (aheadBlocked) {
      const leftClear = !isBlockedAt(bot.x + Math.sin(bot.yaw + 0.7) * probeDist, bot.z + Math.cos(bot.yaw + 0.7) * probeDist, KART_RADIUS + 0.25);
      const rightClear = !isBlockedAt(bot.x + Math.sin(bot.yaw - 0.7) * probeDist, bot.z + Math.cos(bot.yaw - 0.7) * probeDist, KART_RADIUS + 0.25);
      if (leftClear && !rightClear) err = 1.0;
      else if (rightClear && !leftClear) err = -1.0;
      else err = mem.turnDir * 1.1;
    }

    const steer = clamp(err * 1.8, -1, 1);
    const throttle = Math.abs(err) > 1.35 ? 0.35 : 0.95;
    const boost = !aheadBlocked && Math.abs(err) < 0.35 && enemyDist > 8 && bot.turboTimer <= 0;
    this.inputs.set(bot.id, { throttle, steer, boost });

    // Tactical item usage
    if (bot.item && bot.fireCd <= 0 && nearestEnemy) {
      const angToEnemy = Math.abs(wrapAngle(Math.atan2(nearestEnemy.x - bot.x, nearestEnemy.z - bot.z) - bot.yaw));
      const angToRear = Math.abs(wrapAngle(Math.atan2(nearestEnemy.x - bot.x, nearestEnemy.z - bot.z) - (bot.yaw + Math.PI)));
      const los = hasLineOfSight(bot.x, bot.z, nearestEnemy.x, nearestEnemy.z);
      if ((bot.item === "rocket" || bot.item === "blaster") && enemyDist < 24 && angToEnemy < 0.26 && los) {
        events.push(...this.fire(bot.id));
      } else if (bot.item === "mine" && enemyDist < 7.5 && angToRear < 0.9) {
        events.push(...this.fire(bot.id));
      } else if (bot.item === "emp" && enemyDist < EMP_RADIUS * 0.88) {
        events.push(...this.fire(bot.id));
      } else if (bot.item === "shield" && (enemyDist < 12 || bot.hp < 60)) {
        events.push(...this.fire(bot.id));
      } else if (bot.item === "turbo" && enemyDist > 10) {
        events.push(...this.fire(bot.id));
      }
    }
  }

  private resolveCoverAndWalls(p: KartState, events: BattleEvent[]) {
    let bounced = false;
    let maxImpact = 0;

    // Arena walls
    const lim = ARENA_HALF - KART_RADIUS;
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

    // Cover boxes (circle vs AABB)
    for (const b of COVER_BOXES) {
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
        // Fallback when center is inside box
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

    if (bounced && maxImpact > 3.0 && (this.bounceCd.get(p.id) ?? 0) <= 0) {
      this.bounceCd.set(p.id, 0.3);
      events.push({ type: "wall_bounce", x: p.x, z: p.z, actorId: p.id, dmg: Math.round(maxImpact) });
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
        this.timeLeft = MATCH_SEC;
      }
      return events;
    }

    if (this.phase !== "playing") return events;

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.phase = "ended";
      events.push({ type: "end" });
      return events;
    }

    // Update crates respawn
    for (const c of this.crates) {
      if (!c.active) {
        c.respawnIn = Math.max(0, c.respawnIn - dt);
        if (c.respawnIn <= 0) c.active = true;
      }
    }

    // Update cooldowns & bot AI & karts
    const aliveList: KartState[] = [];
    for (const p of this.players.values()) {
      const bcd = this.bounceCd.get(p.id);
      if (bcd && bcd > 0) this.bounceCd.set(p.id, Math.max(0, bcd - dt));
      const pcd = this.padCd.get(p.id);
      if (pcd && pcd > 0) this.padCd.set(p.id, Math.max(0, pcd - dt));

      if (!p.alive) {
        p.respawnIn = Math.max(0, p.respawnIn - dt);
        if (p.respawnIn <= 0) {
          const sp = this.pickSpawn(true);
          p.x = sp.x;
          p.z = sp.z;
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
      if (p.fireCd > 0) p.fireCd = Math.max(0, p.fireCd - dt);

      if (p.bot && p.stunTimer <= 0) this.updateBot(p, dt, events);

      const inp = this.inputs.get(p.id) ?? { throttle: 0, steer: 0, boost: false };
      const stunned = p.stunTimer > 0;
      const th = stunned ? 0 : inp.throttle;
      const st = stunned ? 0 : inp.steer;
      const boosting = !stunned && (p.turboTimer > 0 || (!!inp.boost && th > 0.1));

      p.yaw = wrapAngle(p.yaw + st * TURN_RATE * dt);
      const targetSpeed = th >= 0 ? th * (boosting ? BOOST_SPEED : KART_SPEED) : th * REVERSE_SPEED;
      const rate = Math.abs(targetSpeed) > Math.abs(p.speed) ? ACCEL : DECEL;
      const delta = clamp(targetSpeed - p.speed, -rate * dt, rate * dt);
      p.speed += delta;

      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      // Blend velocity smoothly with forward vector so knockback decays naturally
      const blend = 1 - Math.exp(-dt * (stunned ? 2.5 : 8.5));
      p.vx += (fx * p.speed - p.vx) * blend;
      p.vz += (fz * p.speed - p.vz) * blend;

      p.x += p.vx * dt;
      p.z += p.vz * dt;
      this.resolveCoverAndWalls(p, events);

      // Boost pads
      for (const pad of BOOST_PADS) {
        if (Math.hypot(p.x - pad.x, p.z - pad.z) <= pad.r + KART_RADIUS * 0.5) {
          p.turboTimer = Math.max(p.turboTimer, 1.35);
          if ((this.padCd.get(p.id) ?? 0) <= 0) {
            this.padCd.set(p.id, 1.0);
            events.push({ type: "boost_pad", x: pad.x, z: pad.z, actorId: p.id, actorName: p.name });
          }
        }
      }

      // Crate pickups
      for (const c of this.crates) {
        if (!c.active) continue;
        if (Math.hypot(p.x - c.x, p.z - c.z) <= KART_RADIUS + 0.95) {
          c.active = false;
          c.respawnIn = CRATE_RESPAWN_SEC;
          if (!p.item) {
            const item = this.grantRandomItem(p);
            events.push({ type: "pickup", x: c.x, z: c.z, actorId: p.id, actorName: p.name, item });
          } else {
            // Already holding an item: small repair + mini-turbo bonus!
            p.hp = Math.min(MAX_HP, p.hp + 15);
            p.turboTimer = Math.max(p.turboTimer, 0.8);
            events.push({ type: "pickup", x: c.x, z: c.z, actorId: p.id, actorName: p.name, item: p.item });
          }
        }
      }

      aliveList.push(p);
    }

    // Kart-vs-Kart collisions
    const minDist = KART_RADIUS * 2;
    for (let i = 0; i < aliveList.length; i++) {
      for (let j = i + 1; j < aliveList.length; j++) {
        const a = aliveList[i];
        const b = aliveList[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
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
              events.push({ type: "wall_bounce", x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5, actorId: a.id, targetId: b.id });
            }
          }
        }
      }
    }

    // Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.ttl -= dt;
      pr.x += pr.vx * dt;
      pr.z += pr.vz * dt;

      let remove = pr.ttl <= 0 || Math.abs(pr.x) >= ARENA_HALF || Math.abs(pr.z) >= ARENA_HALF;
      if (!remove) {
        for (const b of COVER_BOXES) {
          if (pointInExpandedBox(pr.x, pr.z, b, PROJ_RADIUS)) {
            remove = true;
            break;
          }
        }
      }

      let hitTarget: KartState | null = null;
      if (!remove) {
        for (const target of aliveList) {
          if (target.id === pr.ownerId) continue;
          if (Math.hypot(target.x - pr.x, target.z - pr.z) <= KART_RADIUS + PROJ_RADIUS) {
            hitTarget = target;
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        this.projectiles.splice(i, 1);
        if (pr.kind === "rocket") {
          this.explode(pr.x, pr.z, pr.splash, pr.dmg, pr.ownerId, hitTarget?.id ?? null, events);
        } else if (hitTarget) {
          const actor = this.players.get(pr.ownerId);
          const spd = Math.hypot(pr.vx, pr.vz) || 1;
          this.applyDamage(hitTarget, actor, pr.dmg, (pr.vx / spd) * 4.5, (pr.vz / spd) * 4.5, 0, events);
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
        if (Math.hypot(target.x - m.x, target.z - m.z) <= MINE_TRIGGER_R) {
          triggered = true;
          break;
        }
      }
      if (triggered) {
        this.mines.splice(i, 1);
        this.explode(m.x, m.z, MINE_BLAST_R, 60, m.ownerId, null, events);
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
      phase: this.phase,
      timeLeft: this.timeLeft,
      botsEnabled: this.botsEnabled,
      hostId: this.hostId,
      players: [...this.players.values()].map((p) => ({ ...p })),
      projectiles: this.projectiles.map((pr) => ({ ...pr })),
      mines: this.mines.map((m) => ({ ...m })),
      crates: this.crates.map((c) => ({ ...c })),
      ...(this.phase === "ended" ? { standings: this.getStandings() } : {}),
    };
  }
}
