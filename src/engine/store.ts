import { create } from "zustand";
import { loadSettings, loadSave, type Settings, type Save } from "./settings";
import { bindLeaderboardUI, loadInitialLeaderboardUI, type LeaderboardUIState } from "./leaderboard";
import type { Cargo, Mission, Result } from "../gameplay/missions";
import type { TimeOfDay, Weather } from "../world/environment";

export type Screen = "loading" | "menu" | "playing" | "paused";
export type GameMode = "free" | "shift" | "training" | "observe" | "challenge";
export type DriveMode = "manual" | "assisted" | "autonomous";
export type ViewMode = "normal" | "zoom" | "parcel" | "rear";
export interface Alert { id: number; msg: string; level: "info" | "warn" | "error"; at: number }

export interface Telemetry {
  speed: number; battery: number; range: number; power: number; health: number; lat: number; lon: number; heading: number;
  distance: number; mode: DriveMode; state: string; cargoKg: number; surface: string; charging: boolean; connectivity: number; latency: number;
  destination: string; destDist: number; bearingRel: number; eta: number; lights: boolean; grounded: number; simTime: number;
  imu: { ax: number; yawRate: number; roll: number; pitch: number }; odom: number;
  sensors: Record<string, string>;
  detections: { kind: string; d: number; a: number }[];
  frontClearance?: number;
  rearClearance?: number;
  prompt: string; atHub: boolean; speedLimit: number; camera: string;
  perf: { fps: number; ms: number; calls: number; tris: number; objects: number; chunks: number; bodies: number; colliders: number; gpu: string; webgpu: boolean; worker: boolean };
}

export interface ControlsUIState {
  padConnected: boolean;
  padName: string;
  isTouchDevice: boolean;
  touchActive: boolean;
  speedCap: number;
  botOff: boolean;
  viewMode: ViewMode;
  parcelCam: boolean;
  overrideActive: boolean;
  lightsOn: boolean;
}

export function detectTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  return !!window.matchMedia?.("(pointer: coarse)").matches || (navigator.maxTouchPoints ?? 0) > 0;
}

export interface UIState {
  screen: Screen;
  progress: number;
  loadingText: string;
  error: string;
  mode: GameMode;
  tel: Telemetry | null;
  mission: Mission | null;
  cargo: Cargo;
  result: Result | null;
  alerts: Alert[];
  panel: "none" | "dashboard" | "map";
  fpp: boolean;
  controls: ControlsUIState;
  leaderboard: LeaderboardUIState;
  settings: Settings;
  save: Save;
  time: TimeOfDay;
  weather: Weather;
  training: number;
  challenge: { id: string; status: "active" | "won" | "lost" } | null;
}

const initialSettings = loadSettings();
const initialTouch = detectTouchDevice();

export const useUI = create<UIState>(() => ({
  screen: "loading", progress: 0, loadingText: "Starting…", error: "", mode: "free", tel: null, mission: null,
  cargo: { locked: true, open: false, loaded: false }, result: null, alerts: [], panel: "none", fpp: false,
  controls: {
    padConnected: false,
    padName: "",
    isTouchDevice: initialTouch,
    touchActive: initialSettings.controlMode === "touch" || (initialSettings.controlMode === "auto" && initialTouch),
    speedCap: 4.5,
    botOff: false,
    viewMode: "normal",
    parcelCam: false,
    overrideActive: false,
    lightsOn: false,
  },
  leaderboard: loadInitialLeaderboardUI(),
  settings: initialSettings, save: loadSave(), time: "afternoon", weather: "clear", training: 0, challenge: null,
}));

bindLeaderboardUI((patch) => {
  useUI.setState((prev) => ({
    ...(patch.save ? { save: patch.save } : {}),
    ...(patch.livery !== undefined ? { settings: { ...prev.settings, livery: patch.livery } } : {}),
    ...(patch.leaderboard ? { leaderboard: patch.leaderboard } : {}),
  }));
});
