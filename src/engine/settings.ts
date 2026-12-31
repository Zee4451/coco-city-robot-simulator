export type Quality = "low" | "medium" | "high" | "ultra";

export interface Profile {
  scale: number; maxDpr: number; shadows: number; radius: number; peds: number; cars: number;
  rain: number; lamps: number; bloom: boolean; ao: boolean; antialias: boolean; simple: boolean; lidarRays: number;
}

export const PROFILES: Record<Quality, Profile> = {
  low: { scale: 0.7, maxDpr: 1, shadows: 0, radius: 120, peds: 22, cars: 9, rain: 600, lamps: 0, bloom: false, ao: false, antialias: false, simple: true, lidarRays: 90 },
  medium: { scale: 0.9, maxDpr: 1, shadows: 1024, radius: 190, peds: 44, cars: 16, rain: 1500, lamps: 3, bloom: false, ao: false, antialias: true, simple: false, lidarRays: 144 },
  high: { scale: 1, maxDpr: 1.5, shadows: 2048, radius: 290, peds: 66, cars: 26, rain: 2800, lamps: 6, bloom: true, ao: false, antialias: true, simple: false, lidarRays: 180 },
  ultra: { scale: 1, maxDpr: 2, shadows: 4096, radius: 460, peds: 96, cars: 36, rain: 4500, lamps: 8, bloom: true, ao: true, antialias: true, simple: false, lidarRays: 240 },
};

export const LIVERIES: [string, number][] = [["Coco Pink", 0xe3268f], ["Pacific Blue", 0x1677d8], ["Palm Green", 0x1f9a63], ["Sunset Orange", 0xef6a1f], ["Night Violet", 0x6b3fc4]];

export const ACTIONS = {
  forward: ["Drive forward", "KeyW"],
  back: ["Reverse / brake", "KeyS"],
  left: ["Turn left", "KeyA"],
  right: ["Turn right", "KeyD"],
  brake: ["Emergency brake", "Space"],
  interact: ["Interact", "KeyE"],
  camera: ["Change camera", "KeyC"],
  fpp: ["Toggle FPP view", "KeyP"],
  lights: ["Toggle lights", "KeyF"],
  map: ["Navigation map", "KeyM"],
  dashboard: ["Operations dashboard", "Tab"],
  reset: ["Reset robot", "KeyR"],
  auto: ["Autonomy on/off", "KeyQ"],
  assist: ["Manual / assisted", "KeyG"],
  sensors: ["LiDAR view", "KeyV"],
  perf: ["Performance monitor", "F3"],
} as const;
export type Action = keyof typeof ACTIONS;

export interface Settings {
  quality: Quality;
  renderScale: number;
  resolution: number; // max vertical pixels, 0 = native
  fpsLimit: number;
  volume: number;
  sensitivity: number;
  fov: number;
  uiScale: number;
  perf: boolean;
  livery: number;
  keys: Record<Action, string>;
}

const defaultKeys = Object.fromEntries(Object.entries(ACTIONS).map(([k, v]) => [k, v[1]])) as Record<Action, string>;

export function detectQuality(): Quality {
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (mem <= 4 || cores <= 4) return "low";
  // integrated or software GPUs with modest CPUs start on Low; raise it in Settings if the frame rate allows
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    const gpu = String(gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    if (/swiftshader|llvmpipe|(intel.*(uhd|hd) graphics)/i.test(gpu) && cores <= 8) return "low";
  } catch { /* detection is best effort */ }
  return cores >= 12 ? "high" : "medium";
}

const KEY = "cococity.settings.v1";

export function loadSettings(): Settings {
  const base: Settings = { quality: detectQuality(), renderScale: 1, resolution: 0, fpsLimit: 0, volume: 0.6, sensitivity: 1, fov: 62, uiScale: 1, perf: false, livery: 0xe3268f, keys: { ...defaultKeys } };
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) || "{}");
    const s = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Partial<Settings>) : {};
    const quality = typeof s.quality === "string" && Object.prototype.hasOwnProperty.call(PROFILES, s.quality) ? (s.quality as Quality) : base.quality;
    return { ...base, ...s, quality, keys: { ...base.keys, ...(s.keys && typeof s.keys === "object" ? s.keys : {}) } };
  } catch {
    return base;
  }
}
export function storeSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}
export const resetKeys = () => ({ ...defaultKeys });

export interface Save { earnings: number; deliveries: number; distance: number; battery: number; health: number; history: { restaurant: string; customer: string; rating: number; pay: number; time: number }[]; challenges: Record<string, number> }
const SAVE = "cococity.save.v1";
export const freshSave = (): Save => ({ earnings: 0, deliveries: 0, distance: 0, battery: 1, health: 1, history: [], challenges: {} });
export function loadSave(): Save {
  try { return { ...freshSave(), ...JSON.parse(localStorage.getItem(SAVE) || "{}") }; } catch { return freshSave(); }
}
export function storeSave(s: Save) {
  try { localStorage.setItem(SAVE, JSON.stringify(s)); } catch { /* storage unavailable */ }
}
