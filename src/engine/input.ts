import { ACTIONS, type Action, type Settings } from "./settings";

const HOLD_OVERRIDE_SEC = 0.22;
const TRIGGER_DEADZONE = 0.05;
const SPEED_CAP_RATE = 2.2;

export interface RumbleOpts {
  duration: number;
  strong: number;
  weak: number;
  priority?: number;
  key?: string;
  cooldownMs?: number;
  allowTouchFallback?: boolean;
}

interface RumbleActuator {
  playEffect?: (
    type: string,
    params: { startDelay: number; duration: number; strongMagnitude: number; weakMagnitude: number },
  ) => Promise<unknown> | void;
  reset?: () => Promise<unknown> | void;
}

interface RumbleGamepad extends Omit<Gamepad, "vibrationActuator"> {
  vibrationActuator?: RumbleActuator;
}

function applyDeadzone(v: number, dz: number): number {
  const abs = Math.abs(v);
  if (abs < dz) return 0;
  return Math.sign(v) * ((abs - dz) / Math.max(0.001, 1 - dz));
}

function shapeSteer(v: number, s: Settings): number {
  const d = applyDeadzone(v, s.stickDeadzone);
  if (!d) return 0;
  const curved = Math.sign(d) * Math.pow(Math.abs(d), 1.35) * s.steerSensitivity;
  return Math.max(-1, Math.min(1, s.invertSteer ? -curved : curved));
}

export class Input {
  private down = new Set<string>();
  private padPrev: boolean[] = [];
  onAction: (a: Action | "pause") => void = () => {};
  onToggleBotOff: () => void = () => {};
  onHorn: () => void = () => {};
  onToggleLid: () => void = () => {};
  onCloseLidOrInteract: () => void = () => {};
  onLights: (on: boolean) => void = () => {};
  onSpeedCapDelta: (delta: number) => void = () => {};
  onZoom: (delta: number) => void = () => {};
  onStepViewForward: () => void = () => {};
  onStepViewBack: () => void = () => {};
  onToggleFpp: () => void = () => {};
  onOverrideChange: (on: boolean) => void = () => {};
  onPadChange: (connected: boolean, name: string) => void = () => {};

  orbitYaw = 0;
  orbitPitch = 0;
  zoom = 1;
  padThrottle = 0;
  padSteer = 0;
  padOverride = false;
  padConnected = false;
  padName = "";

  touchThrottle = 0;
  touchSteer = 0;
  touchOverride = false;
  touchBrake = false;

  private aHoldT = 0;
  private aWasPressed = false;
  private drag = false;
  private activeUntil = 0;
  private activePriority = 0;
  private cooldowns = new Map<string, number>();
  private patternTimers: ReturnType<typeof setTimeout>[] = [];
  private cleanup: (() => void)[] = [];

  constructor(
    el: HTMLElement,
    private settings: () => Settings,
    private active: () => boolean,
    private isPlaying: () => boolean = active,
  ) {
    const on = <K extends keyof (WindowEventMap & DocumentEventMap)>(t: Window | HTMLElement | Document, k: K, f: (e: never) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o);
      this.cleanup.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(window, "keydown", (e: KeyboardEvent) => {
      if (document.body.dataset.rebinding) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.code === "Escape") { this.onAction("pause"); return; }
      const keys = this.settings().keys;
      const hit = (Object.keys(ACTIONS) as Action[]).find((a) => keys[a] === e.code);
      if (hit === "map" || hit === "dashboard" || hit === "perf") {
        if (!this.isPlaying()) return;
        e.preventDefault();
        if (!e.repeat) this.onAction(hit);
        return;
      }
      if (!this.active()) return;
      if (hit || e.code.startsWith("Arrow")) e.preventDefault();
      this.down.add(e.code);
      if (hit && !e.repeat) this.onAction(hit);
    });
    on(window, "keyup", (e: KeyboardEvent) => this.down.delete(e.code));
    on(window, "blur", () => this.resetAll());
    on(document, "visibilitychange", () => { if (document.hidden) this.resetAll(); });
    on(window, "gamepadconnected", () => this.refreshPadState(true));
    on(window, "gamepaddisconnected", () => {
      const wasOverride = this.padOverride;
      this.padPrev = [];
      this.aHoldT = 0;
      this.aWasPressed = false;
      this.padOverride = false;
      this.padThrottle = 0;
      this.padSteer = 0;
      this.stopRumble();
      if (wasOverride) this.onOverrideChange(false);
      this.refreshPadState();
    });
    on(el, "pointerdown", () => (this.drag = true));
    on(window, "pointerup", () => (this.drag = false));
    on(window, "pointercancel", () => (this.drag = false));
    on(window, "pointermove", (e: PointerEvent) => {
      if (!this.drag || !this.active()) return;
      const s = this.settings().sensitivity * 0.005;
      this.orbitYaw -= e.movementX * s;
      this.orbitPitch = Math.max(-0.4, Math.min(1.1, this.orbitPitch + e.movementY * s));
    });
    on(el, "wheel", (e: WheelEvent) => {
      if (!this.active()) return;
      this.zoom = Math.max(0.55, Math.min(2.4, this.zoom * (1 + Math.sign(e.deltaY) * 0.1)));
    }, { passive: true });
    this.refreshPadState();
  }

  private resetAll() {
    const wasOverride = this.padOverride;
    this.down.clear();
    this.padPrev = [];
    this.aHoldT = 0;
    this.aWasPressed = false;
    this.padOverride = false;
    this.drag = false;
    this.clearTouch();
    this.stopRumble();
    if (wasOverride) this.onOverrideChange(false);
  }

  rumble(opts: RumbleOpts) {
    const s = this.settings();
    if (!s.haptics || s.rumbleStrength <= 0) return;
    const now = performance.now();
    if (opts.key && opts.cooldownMs) {
      const readyAt = this.cooldowns.get(opts.key) ?? 0;
      if (now < readyAt) return;
      this.cooldowns.set(opts.key, now + opts.cooldownMs);
    }
    const prio = opts.priority ?? 1;
    if (now < this.activeUntil && prio < this.activePriority) return;
    const dur = Math.max(10, Math.min(1000, Math.round(opts.duration)));
    this.activePriority = prio;
    this.activeUntil = now + dur;
    const strong = Math.max(0, Math.min(1, opts.strong * s.rumbleStrength));
    const weak = Math.max(0, Math.min(1, opts.weak * s.rumbleStrength));
    const pad = this.findPad() as RumbleGamepad | null;
    if (pad?.vibrationActuator?.playEffect) {
      try {
        const res = pad.vibrationActuator.playEffect("dual-rumble", {
          startDelay: 0,
          duration: dur,
          strongMagnitude: strong,
          weakMagnitude: weak,
        });
        void Promise.resolve(res).catch(() => { /* tab unfocused or pad disconnected */ });
      } catch {
        /* unsupported effect */
      }
      return;
    }
    if (opts.allowTouchFallback !== false) {
      try { navigator.vibrate?.(Math.min(250, dur)); } catch { /* unsupported */ }
    }
  }

  rumblePattern(steps: { delayMs: number; opts: RumbleOpts }[]) {
    for (const step of steps) {
      if (step.delayMs <= 0) {
        this.rumble(step.opts);
        continue;
      }
      const id = setTimeout(() => {
        const i = this.patternTimers.indexOf(id);
        if (i >= 0) this.patternTimers.splice(i, 1);
        this.rumble(step.opts);
      }, step.delayMs);
      this.patternTimers.push(id);
    }
  }

  stopRumble() {
    for (const id of this.patternTimers) clearTimeout(id);
    this.patternTimers = [];
    this.activeUntil = 0;
    this.activePriority = 0;
    const pads = navigator.getGamepads?.();
    if (pads) {
      for (const p of pads) {
        const rp = p as RumbleGamepad | null;
        if (!rp?.vibrationActuator?.reset) continue;
        try {
          const res = rp.vibrationActuator.reset();
          void Promise.resolve(res).catch(() => {});
        } catch { /* ignore */ }
      }
    }
    try { navigator.vibrate?.(0); } catch { /* unsupported */ }
  }

  setTouchThrottle(v: number) {
    this.touchThrottle = Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
  }

  setTouchSteer(w: number) {
    this.touchSteer = Math.max(-1, Math.min(1, Number.isFinite(w) ? w : 0));
  }

  setTouchOverride(on: boolean) {
    this.touchOverride = !!on;
  }

  setTouchBrake(on: boolean) {
    this.touchBrake = !!on;
  }

  clearTouch() {
    this.touchThrottle = 0;
    this.touchSteer = 0;
    this.touchOverride = false;
    this.touchBrake = false;
  }

  /** Effective shaped touch steering using user sensitivity, deadzone, and invert settings. */
  getShapedTouchSteer(): number {
    return shapeSteer(this.touchSteer, this.settings());
  }

  held(a: Action) {
    const k = this.settings().keys[a];
    const arrows: Partial<Record<Action, string>> = { forward: "ArrowUp", back: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };
    return this.down.has(k) || (!!arrows[a] && this.down.has(arrows[a]!));
  }

  private findPad(): Gamepad | null {
    const pads = navigator.getGamepads?.();
    if (!pads) return null;
    const connected = Array.from(pads).filter((p): p is Gamepad => !!p && p.connected);
    if (!connected.length) return null;
    return connected.find((p) => p.mapping === "standard") ?? connected[0];
  }

  private refreshPadState(fromEvent = false) {
    const pad = this.findPad();
    const connected = !!pad;
    const name = pad?.id ?? "";
    const changed = connected !== this.padConnected || name !== this.padName;
    const justConnected = connected && !this.padConnected;
    if (changed) {
      this.padConnected = connected;
      this.padName = name;
      this.onPadChange(connected, name);
    }
    if (justConnected || (fromEvent && connected)) {
      this.rumble({ duration: 110, strong: 0.25, weak: 0.55, priority: 2, key: "pad-connect", cooldownMs: 500, allowTouchFallback: false });
    }
  }

  /** Standard Xbox mapping: instant D-pad view stepping, R3 FPP toggle, Hold-A override, LS-Y throttle & RS-X steering */
  pollGamepad(dt: number) {
    const pad = this.findPad();
    const connected = !!pad;
    const name = pad?.id ?? "";
    if (connected !== this.padConnected || name !== this.padName) {
      const justConnected = connected && !this.padConnected;
      this.padConnected = connected;
      this.padName = name;
      this.onPadChange(connected, name);
      if (justConnected) {
        this.rumble({ duration: 110, strong: 0.25, weak: 0.55, priority: 2, key: "pad-connect", cooldownMs: 500, allowTouchFallback: false });
      }
    }

    this.padThrottle = 0;
    this.padSteer = 0;

    if (!pad) {
      if (this.padOverride) {
        this.padOverride = false;
        this.onOverrideChange(false);
      }
      this.aHoldT = 0;
      this.aWasPressed = false;
      return;
    }

    const s = this.settings();
    const active = this.active();
    const playing = this.isPlaying();
    const padEnabled = s.controlMode !== "keyboard";

    const rising = (i: number) => {
      const p = !!pad.buttons[i]?.pressed;
      const hit = p && !this.padPrev[i];
      this.padPrev[i] = p;
      return hit;
    };

    // Pause / dashboard buttons work even when paused or in an overlay (START resumes, BACK toggles dashboard!)
    const startHit = rising(9);
    const backHit = rising(8);
    if (startHit) this.onAction("pause");
    if (backHit && playing) this.onAction("dashboard");

    if (!padEnabled || !active) {
      // Keep prev button state fresh so nothing misfires when returning to gameplay.
      for (const i of [0, 1, 2, 3, 4, 5, 11, 12, 13, 14, 15]) this.padPrev[i] = !!pad.buttons[i]?.pressed;
      if (this.padOverride) {
        this.padOverride = false;
        this.onOverrideChange(false);
      }
      this.aHoldT = 0;
      this.aWasPressed = false;
      return;
    }

    // LS Y: forward/backward throttle only
    this.padThrottle = -applyDeadzone(pad.axes[1] ?? 0, s.stickDeadzone);
    // RS X: steering only (positive RS X = right = negative yaw)
    this.padSteer = -shapeSteer(pad.axes[2] ?? 0, s);

    // LT / RT: adjust speed cap smoothly
    const lt = pad.buttons[6]?.value ?? 0;
    const rt = pad.buttons[7]?.value ?? 0;
    if (lt > TRIGGER_DEADZONE) this.onSpeedCapDelta(-lt * SPEED_CAP_RATE * dt);
    if (rt > TRIGGER_DEADZONE) this.onSpeedCapDelta(rt * SPEED_CAP_RATE * dt);

    // LB / RB: toggle bot off / E-stop
    const lbHit = rising(4);
    const rbHit = rising(5);
    if (lbHit || rbHit) this.onToggleBotOff();

    // B: toggle auto-pilot, X: toggle lid, Y: horn
    if (rising(1)) this.onAction("auto");
    if (rising(2)) this.onToggleLid();
    if (rising(3)) this.onHorn();

    // RS Click (R3): toggle FPP / TPP view
    if (rising(11)) this.onToggleFpp();

    // A: tap = close lid or interact; hold (>= 220ms) = override
    const aPressed = !!pad.buttons[0]?.pressed;
    this.padPrev[0] = aPressed;
    if (aPressed) {
      this.aHoldT += dt;
      if (this.aHoldT >= HOLD_OVERRIDE_SEC && !this.padOverride) {
        this.padOverride = true;
        this.onOverrideChange(true);
      }
    } else if (this.aWasPressed) {
      const wasOverride = this.padOverride;
      if (this.aHoldT < HOLD_OVERRIDE_SEC) this.onCloseLidOrInteract();
      this.aHoldT = 0;
      this.padOverride = false;
      if (wasOverride) this.onOverrideChange(false);
    }
    this.aWasPressed = aPressed;

    // D-pad up/down: lights ON / OFF
    if (rising(12)) this.onLights(true);
    if (rising(13)) this.onLights(false);

    // D-pad left/right: instant step cycle (normal -> zoom -> parcel -> rear, clamped both ends)
    if (rising(14)) this.onStepViewForward();
    if (rising(15)) this.onStepViewBack();
  }

  padButton(i: number) {
    return !!this.findPad()?.buttons[i]?.pressed;
  }

  dispose() {
    this.stopRumble();
    this.cleanup.forEach((f) => f());
  }
}
