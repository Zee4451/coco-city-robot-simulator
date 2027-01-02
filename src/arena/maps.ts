// Pure zero-DOM map definitions and 2.5D ground sampler for Coco Smash Kart.
// Shared identically by Cloudflare Durable Object and browser client prediction.

export type MapId = "standard" | "graveyard" | "sky" | "desert" | "snow" | "lava" | "gears" | "fort";

export const MAP_IDS: readonly MapId[] = [
  "standard",
  "graveyard",
  "sky",
  "desert",
  "snow",
  "lava",
  "gears",
  "fort",
];

export interface MapBox {
  x: number;
  z: number;
  hw: number;
  hd: number;
  h: number;
  yMin?: number;
  style?: string;
}

export interface MapPlatform {
  x: number;
  z: number;
  hw: number;
  hd: number;
  y: number;
  thickness?: number;
  material?: "deck" | "bridge" | "wood" | "stone" | "ice" | "sand";
}

export interface MapRamp {
  x: number;
  z: number;
  hw: number;
  hd: number;
  yLow: number;
  yHigh: number;
  dir: "+x" | "-x" | "+z" | "-z";
  launchVy?: number;
}

export interface MapGear {
  x: number;
  z: number;
  r: number;
  y: number;
  omega: number;
  teeth?: number;
  phase?: number;
}

export interface MapHazard {
  kind: "oil" | "lava" | "spike_bumper";
  x: number;
  z: number;
  r: number;
  yMax?: number;
}

export interface MapSpawn {
  x: number;
  z: number;
  yaw: number;
  y?: number;
}

export interface MapCratePos {
  x: number;
  z: number;
  y?: number;
}

export interface MapBoostPad {
  x: number;
  z: number;
  r: number;
  y?: number;
}

export interface MapDef {
  id: MapId;
  name: string;
  subtitle: string;
  tip: string;
  accent: number;
  skyHex: number;
  fogHex: number;
  floorHex: number;
  half: number;
  iceGrip: number;
  boxes: readonly MapBox[];
  platforms: readonly MapPlatform[];
  ramps: readonly MapRamp[];
  gears: readonly MapGear[];
  hazards: readonly MapHazard[];
  boostPads: readonly MapBoostPad[];
  crates: readonly MapCratePos[];
  spawns: readonly MapSpawn[];
}

export interface GroundSample {
  y: number;
  grip: number;
  launchVy: number;
  gearVx: number;
  gearVz: number;
  surface: "normal" | "ice" | "oil" | "gear" | "bridge";
}

const inward = (x: number, z: number, y = 0): MapSpawn => ({
  x,
  z,
  yaw: Math.atan2(-x, -z),
  y,
});

export const MAPS: Record<MapId, MapDef> = {
  standard: {
    id: "standard",
    name: "Standard Arena",
    subtitle: "Raised center kill-zone & outer bunker loop",
    tip: "Take the central ramps for high-ground rockets, or circle the outer lane for fresh crates.",
    accent: 0xff4fa3,
    skyHex: 0x0b1020,
    fogHex: 0x0b1020,
    floorHex: 0x161d30,
    half: 30,
    iceGrip: 1,
    platforms: [
      { x: 0, z: 0, hw: 6.5, hd: 6.5, y: 1.6, thickness: 1.6, material: "deck" },
    ],
    ramps: [
      { x: 0, z: -9.5, hw: 3.2, hd: 3.0, yLow: 0, yHigh: 1.6, dir: "+z" },
      { x: 0, z: 9.5, hw: 3.2, hd: 3.0, yLow: 0, yHigh: 1.6, dir: "-z" },
      { x: -9.5, z: 0, hw: 3.0, hd: 3.2, yLow: 0, yHigh: 1.6, dir: "+x" },
      { x: 9.5, z: 0, hw: 3.0, hd: 3.2, yLow: 0, yHigh: 1.6, dir: "-x" },
    ],
    boxes: [
      { x: -13, z: -13, hw: 2.2, hd: 2.2, h: 2.2, style: "pillar" },
      { x: 13, z: -13, hw: 2.2, hd: 2.2, h: 2.2, style: "pillar" },
      { x: -13, z: 13, hw: 2.2, hd: 2.2, h: 2.2, style: "pillar" },
      { x: 13, z: 13, hw: 2.2, hd: 2.2, h: 2.2, style: "pillar" },
      { x: 0, z: -20.5, hw: 3.6, hd: 1.1, h: 1.7, style: "bunker" },
      { x: 0, z: 20.5, hw: 3.6, hd: 1.1, h: 1.7, style: "bunker" },
      { x: -20.5, z: 0, hw: 1.1, hd: 3.6, h: 1.7, style: "bunker" },
      { x: 20.5, z: 0, hw: 1.1, hd: 3.6, h: 1.7, style: "bunker" },
    ],
    gears: [],
    hazards: [],
    boostPads: [
      { x: -15, z: 0, r: 1.8 },
      { x: 15, z: 0, r: 1.8 },
      { x: 0, z: -15, r: 1.8 },
      { x: 0, z: 15, r: 1.8 },
    ],
    crates: [
      { x: 0, z: 0, y: 1.6 },
      { x: -4.2, z: -4.2, y: 1.6 },
      { x: 4.2, z: 4.2, y: 1.6 },
      { x: -8, z: -16 },
      { x: 8, z: -16 },
      { x: -8, z: 16 },
      { x: 8, z: 16 },
      { x: -24.5, z: -6 },
      { x: 24.5, z: 6 },
      { x: 0, z: -25.5 },
    ],
    spawns: [
      inward(-24, -24),
      inward(24, -24),
      inward(-24, 24),
      inward(24, 24),
      inward(-14, -25.5),
      inward(14, 25.5),
    ],
  },

  graveyard: {
    id: "graveyard",
    name: "Graveyard",
    subtitle: "Misty slate night & tight crypt corridors",
    tip: "Drop mines and fakeloot around blind crypt corners where rivals boost through.",
    accent: 0x38f7c8,
    skyHex: 0x0d151d,
    fogHex: 0x16222c,
    floorHex: 0x1c252c,
    half: 29,
    iceGrip: 1,
    platforms: [],
    ramps: [],
    boxes: [
      { x: 0, z: 0, hw: 2.8, hd: 2.8, h: 3.2, style: "crypt" },
      { x: -9.5, z: 0, hw: 1.2, hd: 4.2, h: 2.2, style: "tomb" },
      { x: 9.5, z: 0, hw: 1.2, hd: 4.2, h: 2.2, style: "tomb" },
      { x: 0, z: -9.5, hw: 4.2, hd: 1.2, h: 2.2, style: "tomb" },
      { x: 0, z: 9.5, hw: 4.2, hd: 1.2, h: 2.2, style: "tomb" },
      { x: -16, z: -14, hw: 2.2, hd: 2.2, h: 2.8, style: "crypt" },
      { x: 16, z: -14, hw: 2.2, hd: 2.2, h: 2.8, style: "crypt" },
      { x: -16, z: 14, hw: 2.2, hd: 2.2, h: 2.8, style: "crypt" },
      { x: 16, z: 14, hw: 2.2, hd: 2.2, h: 2.8, style: "crypt" },
      { x: -18, z: 0, hw: 1.0, hd: 2.0, h: 1.9, style: "tomb" },
      { x: 18, z: 0, hw: 1.0, hd: 2.0, h: 1.9, style: "tomb" },
    ],
    gears: [],
    hazards: [],
    boostPads: [
      { x: -13.5, z: -20.5, r: 1.7 },
      { x: 13.5, z: 20.5, r: 1.7 },
    ],
    crates: [
      { x: -5.5, z: -5.5 },
      { x: 5.5, z: -5.5 },
      { x: -5.5, z: 5.5 },
      { x: 5.5, z: 5.5 },
      { x: 0, z: -15 },
      { x: 0, z: 15 },
      { x: -23.5, z: -7 },
      { x: 23.5, z: -7 },
      { x: -23.5, z: 7 },
      { x: 23.5, z: 7 },
    ],
    spawns: [
      inward(-24, -23),
      inward(24, -23),
      inward(-24, 23),
      inward(24, 23),
      inward(0, -24.5),
      inward(0, 24.5),
    ],
  },

  sky: {
    id: "sky",
    name: "Sky Arena",
    subtitle: "Elevated bridges, underpasses, oil & bumpers",
    tip: "Duck under the central skybridge to dodge rockets, or ride the shortcut ramp up top.",
    accent: 0x38bdf8,
    skyHex: 0x1e3f6e,
    fogHex: 0x5c8fc4,
    floorHex: 0x263854,
    half: 30,
    iceGrip: 1,
    platforms: [
      { x: 0, z: 0, hw: 11.5, hd: 3.4, y: 2.8, thickness: 0.45, material: "bridge" },
      { x: 0, z: -15, hw: 6.5, hd: 3.0, y: 2.8, thickness: 0.45, material: "deck" },
      { x: 0, z: 15, hw: 6.5, hd: 3.0, y: 2.8, thickness: 0.45, material: "deck" },
    ],
    ramps: [
      { x: -15.5, z: 0, hw: 4.0, hd: 3.2, yLow: 0, yHigh: 2.8, dir: "+x", launchVy: 3.2 },
      { x: 15.5, z: 0, hw: 4.0, hd: 3.2, yLow: 0, yHigh: 2.8, dir: "-x", launchVy: 3.2 },
      { x: -10.5, z: -15, hw: 4.0, hd: 2.8, yLow: 0, yHigh: 2.8, dir: "+x" },
      { x: 10.5, z: 15, hw: 4.0, hd: 2.8, yLow: 0, yHigh: 2.8, dir: "-x" },
      { x: 0, z: -7.7, hw: 2.6, hd: 4.3, yLow: 2.8, yHigh: 2.8, dir: "+z" },
    ],
    boxes: [
      // Bridge piers placed well outside center escape lane
      { x: -11, z: -3.2, hw: 0.65, hd: 0.65, h: 2.8, style: "pier" },
      { x: -11, z: 3.2, hw: 0.65, hd: 0.65, h: 2.8, style: "pier" },
      { x: 11, z: -3.2, hw: 0.65, hd: 0.65, h: 2.8, style: "pier" },
      { x: 11, z: 3.2, hw: 0.65, hd: 0.65, h: 2.8, style: "pier" },
      { x: -18, z: -10, hw: 1.6, hd: 1.6, h: 2.0, style: "pillar" },
      { x: 18, z: 10, hw: 1.6, hd: 1.6, h: 2.0, style: "pillar" },
    ],
    gears: [],
    hazards: [
      { kind: "oil", x: -12, z: 10, r: 2.8, yMax: 1.2 },
      { kind: "oil", x: 12, z: -10, r: 2.8, yMax: 1.2 },
      { kind: "spike_bumper", x: -6, z: -9, r: 1.3, yMax: 1.8 },
      { kind: "spike_bumper", x: 6, z: 9, r: 1.3, yMax: 1.8 },
    ],
    boostPads: [
      { x: 0, z: 0, r: 1.8, y: 2.8 },
      { x: -23, z: 0, r: 1.8 },
      { x: 23, z: 0, r: 1.8 },
    ],
    crates: [
      { x: -5, z: 0, y: 2.8 },
      { x: 5, z: 0, y: 2.8 },
      { x: 0, z: -15, y: 2.8 },
      { x: 0, z: 15, y: 2.8 },
      { x: 0, z: 0, y: 0 },
      { x: -19, z: 19 },
      { x: 19, z: -19 },
      { x: -24, z: -12 },
      { x: 24, z: 12 },
      { x: 0, z: 24 },
    ],
    spawns: [
      inward(-24, -24),
      inward(24, -24),
      inward(-24, 24),
      inward(24, 24),
      inward(-8, -25),
      inward(8, 25),
    ],
  },

  desert: {
    id: "desert",
    name: "Desert / Wasteland",
    subtitle: "Wide sunlit canyon lanes for long-range duels",
    tip: "Long sightlines favor rockets & snowballs—weave between sandstone pillars to break locks.",
    accent: 0xf59e0b,
    skyHex: 0x3b2a1c,
    fogHex: 0xb88958,
    floorHex: 0x8f6b44,
    half: 36,
    iceGrip: 1,
    platforms: [],
    ramps: [
      { x: -18, z: 0, hw: 3.5, hd: 2.8, yLow: 0, yHigh: 1.3, dir: "+x", launchVy: 5.5 },
      { x: 18, z: 0, hw: 3.5, hd: 2.8, yLow: 0, yHigh: 1.3, dir: "-x", launchVy: 5.5 },
    ],
    boxes: [
      // Sandstone canyon pillars & arches
      { x: -6, z: -6, hw: 2.0, hd: 2.0, h: 3.6, style: "sandstone" },
      { x: 6, z: -6, hw: 2.0, hd: 2.0, h: 3.6, style: "sandstone" },
      { x: -6, z: 6, hw: 2.0, hd: 2.0, h: 3.6, style: "sandstone" },
      { x: 6, z: 6, hw: 2.0, hd: 2.0, h: 3.6, style: "sandstone" },
      // Elevated arch lintel spanning north pair (clear drive-under)
      { x: 0, z: -6, hw: 4.5, hd: 1.6, h: 1.2, yMin: 2.6, style: "sandstone" },
      { x: 0, z: 6, hw: 4.5, hd: 1.6, h: 1.2, yMin: 2.6, style: "sandstone" },
      { x: -20, z: -18, hw: 3.4, hd: 1.8, h: 2.4, style: "sandstone" },
      { x: 20, z: -18, hw: 3.4, hd: 1.8, h: 2.4, style: "sandstone" },
      { x: -20, z: 18, hw: 3.4, hd: 1.8, h: 2.4, style: "sandstone" },
      { x: 20, z: 18, hw: 3.4, hd: 1.8, h: 2.4, style: "sandstone" },
    ],
    gears: [],
    hazards: [],
    boostPads: [
      { x: 0, z: -22, r: 2.0 },
      { x: 0, z: 22, r: 2.0 },
      { x: -27, z: 0, r: 2.0 },
      { x: 27, z: 0, r: 2.0 },
    ],
    crates: [
      { x: 0, z: 0 },
      { x: -12, z: -12 },
      { x: 12, z: -12 },
      { x: -12, z: 12 },
      { x: 12, z: 12 },
      { x: 0, z: -15 },
      { x: 0, z: 15 },
      { x: -29, z: -10 },
      { x: 29, z: 10 },
      { x: 0, z: -30 },
    ],
    spawns: [
      inward(-30, -30),
      inward(30, -30),
      inward(-30, 30),
      inward(30, 30),
      inward(-14, -31),
      inward(14, 31),
    ],
  },

  snow: {
    id: "snow",
    name: "Snow Shrine",
    subtitle: "Frozen low-grip lake & vermilion torii walls",
    tip: "Counter-steer early on the center ice sheet—drift wide to dodge snowballs and nukes!",
    accent: 0x7dd3fc,
    skyHex: 0x1a2c42,
    fogHex: 0x8fb0cc,
    floorHex: 0xcbe0ef,
    half: 31,
    iceGrip: 0.24,
    platforms: [
      // Low-grip frozen lake zone marked as ice material
      { x: 0, z: 0, hw: 14, hd: 14, y: 0.04, thickness: 0.04, material: "ice" },
    ],
    ramps: [],
    boxes: [
      // Vermilion shrine walls & corner lanterns
      { x: 0, z: -18, hw: 5.5, hd: 1.0, h: 2.5, style: "shrine" },
      { x: 0, z: 18, hw: 5.5, hd: 1.0, h: 2.5, style: "shrine" },
      { x: -18, z: 0, hw: 1.0, hd: 5.5, h: 2.5, style: "shrine" },
      { x: 18, z: 0, hw: 1.0, hd: 5.5, h: 2.5, style: "shrine" },
      { x: -7, z: -7, hw: 1.1, hd: 1.1, h: 2.2, style: "shrine" },
      { x: 7, z: -7, hw: 1.1, hd: 1.1, h: 2.2, style: "shrine" },
      { x: -7, z: 7, hw: 1.1, hd: 1.1, h: 2.2, style: "shrine" },
      { x: 7, z: 7, hw: 1.1, hd: 1.1, h: 2.2, style: "shrine" },
    ],
    gears: [],
    hazards: [],
    boostPads: [
      { x: -24, z: 0, r: 1.8 },
      { x: 24, z: 0, r: 1.8 },
    ],
    crates: [
      { x: 0, z: 0 },
      { x: -11, z: -11 },
      { x: 11, z: -11 },
      { x: -11, z: 11 },
      { x: 11, z: 11 },
      { x: 0, z: -12 },
      { x: 0, z: 12 },
      { x: -25, z: -14 },
      { x: 25, z: 14 },
      { x: 0, z: -25 },
    ],
    spawns: [
      inward(-25, -25),
      inward(25, -25),
      inward(-25, 25),
      inward(25, 25),
      inward(-12, -26.5),
      inward(12, 26.5),
    ],
  },

  lava: {
    id: "lava",
    name: "Lava Pit",
    subtitle: "Scorching lava pools & high stone bridge",
    tip: "Stick to the elevated stone bridge or use the lower dodge lane—never linger in lava!",
    accent: 0xff5a1f,
    skyHex: 0x1c0b07,
    fogHex: 0x3b1409,
    floorHex: 0x261d1b,
    half: 30,
    iceGrip: 1,
    platforms: [
      { x: 0, z: 0, hw: 12, hd: 3.4, y: 2.6, thickness: 0.5, material: "stone" },
    ],
    ramps: [
      { x: -15.8, z: 0, hw: 3.8, hd: 3.2, yLow: 0, yHigh: 2.6, dir: "+x" },
      { x: 15.8, z: 0, hw: 3.8, hd: 3.2, yLow: 0, yHigh: 2.6, dir: "-x" },
    ],
    boxes: [
      { x: -11.5, z: -3.1, hw: 0.7, hd: 0.7, h: 2.6, style: "obsidian" },
      { x: -11.5, z: 3.1, hw: 0.7, hd: 0.7, h: 2.6, style: "obsidian" },
      { x: 11.5, z: -3.1, hw: 0.7, hd: 0.7, h: 2.6, style: "obsidian" },
      { x: 11.5, z: 3.1, hw: 0.7, hd: 0.7, h: 2.6, style: "obsidian" },
      { x: -18, z: -15, hw: 2.0, hd: 2.0, h: 2.2, style: "obsidian" },
      { x: 18, z: -15, hw: 2.0, hd: 2.0, h: 2.2, style: "obsidian" },
      { x: -18, z: 15, hw: 2.0, hd: 2.0, h: 2.2, style: "obsidian" },
      { x: 18, z: 15, hw: 2.0, hd: 2.0, h: 2.2, style: "obsidian" },
    ],
    gears: [],
    hazards: [
      { kind: "lava", x: -8, z: -13, r: 4.5, yMax: 1.0 },
      { kind: "lava", x: 8, z: -13, r: 4.5, yMax: 1.0 },
      { kind: "lava", x: -8, z: 13, r: 4.5, yMax: 1.0 },
      { kind: "lava", x: 8, z: 13, r: 4.5, yMax: 1.0 },
      { kind: "lava", x: 0, z: -25.5, r: 3.2, yMax: 1.0 },
      { kind: "lava", x: 0, z: 25.5, r: 3.2, yMax: 1.0 },
    ],
    boostPads: [
      { x: 0, z: 0, r: 1.8, y: 2.6 },
      { x: -24, z: 0, r: 1.8 },
      { x: 24, z: 0, r: 1.8 },
    ],
    crates: [
      { x: -6, z: 0, y: 2.6 },
      { x: 6, z: 0, y: 2.6 },
      { x: 0, z: 0, y: 0 },
      { x: 0, z: -13 },
      { x: 0, z: 13 },
      { x: -18, z: -7 },
      { x: 18, z: -7 },
      { x: -18, z: 7 },
      { x: 18, z: 7 },
      { x: 0, z: -19.5 },
    ],
    spawns: [
      inward(-24, -24),
      inward(24, -24),
      inward(-24, 24),
      inward(24, 24),
      inward(-14, -24),
      inward(14, 24),
    ],
  },

  gears: {
    id: "gears",
    name: "Gear Factory",
    subtitle: "Spinning bronze gears & launch ramps",
    tip: "Hit the industrial ramps at full speed to vault across the spinning gears!",
    accent: 0xd97706,
    skyHex: 0x161412,
    fogHex: 0x261f1a,
    floorHex: 0x242120,
    half: 32,
    iceGrip: 1,
    platforms: [],
    ramps: [
      { x: 0, z: -20, hw: 3.2, hd: 3.0, yLow: 0, yHigh: 1.5, dir: "+z", launchVy: 7.5 },
      { x: 0, z: 20, hw: 3.2, hd: 3.0, yLow: 0, yHigh: 1.5, dir: "-z", launchVy: 7.5 },
      { x: -20, z: 0, hw: 3.0, hd: 3.2, yLow: 0, yHigh: 1.5, dir: "+x", launchVy: 7.5 },
      { x: 20, z: 0, hw: 3.0, hd: 3.2, yLow: 0, yHigh: 1.5, dir: "-x", launchVy: 7.5 },
    ],
    gears: [
      { x: 0, z: 0, r: 7.0, y: 0.45, omega: 0.9, teeth: 14, phase: 0 },
      { x: -13.5, z: -10, r: 5.0, y: 0.45, omega: -1.1, teeth: 10, phase: 0.4 },
      { x: 13.5, z: 10, r: 5.0, y: 0.45, omega: 0.85, teeth: 10, phase: 0.8 },
    ],
    boxes: [
      { x: -16, z: 16, hw: 2.2, hd: 2.2, h: 2.6, style: "steel" },
      { x: 16, z: -16, hw: 2.2, hd: 2.2, h: 2.6, style: "steel" },
      { x: -25, z: -12, hw: 1.6, hd: 3.0, h: 2.2, style: "steel" },
      { x: 25, z: 12, hw: 1.6, hd: 3.0, h: 2.2, style: "steel" },
    ],
    hazards: [
      { kind: "spike_bumper", x: -8, z: 10, r: 1.3, yMax: 1.8 },
      { kind: "spike_bumper", x: 8, z: -10, r: 1.3, yMax: 1.8 },
    ],
    boostPads: [
      { x: 0, z: -26, r: 1.8 },
      { x: 0, z: 26, r: 1.8 },
      { x: -26, z: 0, r: 1.8 },
      { x: 26, z: 0, r: 1.8 },
    ],
    crates: [
      { x: 0, z: 0, y: 0.45 },
      { x: -13.5, z: -10, y: 0.45 },
      { x: 13.5, z: 10, y: 0.45 },
      { x: -11, z: 18 },
      { x: 11, z: -18 },
      { x: -24, z: 18 },
      { x: 24, z: -18 },
      { x: -8, z: -22 },
      { x: 8, z: 22 },
      { x: 0, z: -12 },
    ],
    spawns: [
      inward(-26, -26),
      inward(26, -26),
      inward(-26, 26),
      inward(26, 26),
      inward(-14, -27),
      inward(14, 27),
    ],
  } as MapDef,

  fort: {
    id: "fort",
    name: "Smash Fort",
    subtitle: "Opposing bastions & central wooden bridge",
    tip: "Raid the enemy fort ramparts for extra crates, or ambush from beneath the central bridge.",
    accent: 0x10b981,
    skyHex: 0x14262b,
    fogHex: 0x264147,
    floorHex: 0x2f3b32,
    half: 37,
    iceGrip: 1,
    platforms: [
      { x: 0, z: 0, hw: 13, hd: 3.6, y: 2.8, thickness: 0.5, material: "wood" },
      // West & East fort decks
      { x: -24, z: 0, hw: 5.0, hd: 10, y: 2.2, thickness: 2.2, material: "stone" },
      { x: 24, z: 0, hw: 5.0, hd: 10, y: 2.2, thickness: 2.2, material: "stone" },
    ],
    ramps: [
      { x: -16, z: 0, hw: 3.2, hd: 3.4, yLow: 2.2, yHigh: 2.8, dir: "+x" },
      { x: 16, z: 0, hw: 3.2, hd: 3.4, yLow: 2.2, yHigh: 2.8, dir: "-x" },
      { x: -24, z: -13.5, hw: 3.2, hd: 3.5, yLow: 0, yHigh: 2.2, dir: "+z" },
      { x: -24, z: 13.5, hw: 3.2, hd: 3.5, yLow: 0, yHigh: 2.2, dir: "-z" },
      { x: 24, z: -13.5, hw: 3.2, hd: 3.5, yLow: 0, yHigh: 2.2, dir: "+z" },
      { x: 24, z: 13.5, hw: 3.2, hd: 3.5, yLow: 0, yHigh: 2.2, dir: "-z" },
    ],
    boxes: [
      // Bridge corner piers
      { x: -12, z: -3.4, hw: 0.7, hd: 0.7, h: 2.8, style: "wood" },
      { x: -12, z: 3.4, hw: 0.7, hd: 0.7, h: 2.8, style: "wood" },
      { x: 12, z: -3.4, hw: 0.7, hd: 0.7, h: 2.8, style: "wood" },
      { x: 12, z: 3.4, hw: 0.7, hd: 0.7, h: 2.8, style: "wood" },
      // Fort parapet towers
      { x: -28.2, z: -9.2, hw: 1.4, hd: 1.4, h: 4.0, style: "stone" },
      { x: -28.2, z: 9.2, hw: 1.4, hd: 1.4, h: 4.0, style: "stone" },
      { x: 28.2, z: -9.2, hw: 1.4, hd: 1.4, h: 4.0, style: "stone" },
      { x: 28.2, z: 9.2, hw: 1.4, hd: 1.4, h: 4.0, style: "stone" },
      // Outer field cover
      { x: 0, z: -18, hw: 4.0, hd: 1.4, h: 2.2, style: "wood" },
      { x: 0, z: 18, hw: 4.0, hd: 1.4, h: 2.2, style: "wood" },
    ],
    gears: [],
    hazards: [],
    boostPads: [
      { x: 0, z: 0, r: 1.8, y: 2.8 },
      { x: 0, z: -26, r: 1.9 },
      { x: 0, z: 26, r: 1.9 },
    ],
    crates: [
      { x: -6, z: 0, y: 2.8 },
      { x: 6, z: 0, y: 2.8 },
      { x: 0, z: 0, y: 0 },
      { x: -24, z: -5, y: 2.2 },
      { x: -24, z: 5, y: 2.2 },
      { x: 24, z: -5, y: 2.2 },
      { x: 24, z: 5, y: 2.2 },
      { x: -10, z: -14 },
      { x: 10, z: -14 },
      { x: -10, z: 14 },
      { x: 10, z: 14 },
      { x: 0, z: -30 },
    ],
    spawns: [
      inward(-32, -26),
      inward(32, -26),
      inward(-32, 26),
      inward(32, 26),
      inward(-14, -30),
      inward(14, 30),
    ],
  },
};

export const MAP_LIST: readonly MapDef[] = MAP_IDS.map((id) => MAPS[id]);

export function getMap(id?: string): MapDef {
  if (id && id in MAPS) return MAPS[id as MapId];
  return MAPS.standard;
}

export function sampleGround(
  map: MapDef,
  x: number,
  z: number,
  kartY: number,
  t: number
): GroundSample {
  let y = 0;
  let grip = 1;
  let launchVy = 0;
  let gearVx = 0;
  let gearVz = 0;
  let surface: GroundSample["surface"] = "normal";

  // Platforms (supports driving OVER when near/above deck, or UNDER when beneath tall bridges)
  for (const plat of map.platforms) {
    if (Math.abs(x - plat.x) <= plat.hw && Math.abs(z - plat.z) <= plat.hd) {
      if (kartY >= plat.y - 0.55) {
        if (plat.y >= y) {
          y = plat.y;
          if (plat.material === "ice") {
            grip = Math.min(grip, map.iceGrip);
            surface = "ice";
          } else {
            surface = plat.material === "bridge" || plat.material === "wood" ? "bridge" : "normal";
          }
        }
      }
    }
  }

  // Ramps (smooth slope + optional launch impulse at high end)
  for (const r of map.ramps) {
    if (Math.abs(x - r.x) <= r.hw && Math.abs(z - r.z) <= r.hd) {
      let u = 0;
      if (r.dir === "+x") u = (x - (r.x - r.hw)) / (r.hw * 2);
      else if (r.dir === "-x") u = (r.x + r.hw - x) / (r.hw * 2);
      else if (r.dir === "+z") u = (z - (r.z - r.hd)) / (r.hd * 2);
      else u = (r.z + r.hd - z) / (r.hd * 2);
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const ry = r.yLow + (r.yHigh - r.yLow) * u;
      if (kartY >= ry - 0.85 && ry >= y - 0.05) {
        y = ry;
        surface = "bridge";
        if (r.launchVy && r.launchVy > 0 && u >= 0.72) {
          launchVy = Math.max(launchVy, r.launchVy);
        }
      }
    }
  }

  // Rotating circular gears (carry karts tangentially)
  for (const g of map.gears) {
    const dx = x - g.x;
    const dz = z - g.z;
    if (dx * dx + dz * dz <= g.r * g.r && kartY >= g.y - 0.55) {
      if (g.y >= y) {
        y = g.y;
        surface = "gear";
        // Right-hand rotation around +Y by omega: tangential vel = omega × r = (omega * dz, -omega * dx) or CCW
        const _phase = (g.phase ?? 0) + g.omega * t;
        void _phase;
        gearVx = -g.omega * dz * 0.85;
        gearVz = g.omega * dx * 0.85;
      }
    }
  }

  // Oil slick hazards drop grip dramatically
  for (const h of map.hazards) {
    if (h.kind !== "oil") continue;
    if (h.yMax !== undefined && kartY > h.yMax) continue;
    const dx = x - h.x;
    const dz = z - h.z;
    if (dx * dx + dz * dz <= h.r * h.r) {
      grip = Math.min(grip, 0.16);
      surface = "oil";
    }
  }

  return { y, grip, launchVy, gearVx, gearVz, surface };
}
