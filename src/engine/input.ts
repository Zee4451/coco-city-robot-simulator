import { ACTIONS, type Action, type Settings } from "./settings";

const HOLD_OVERRIDE_SEC = 0.22;
const TRIGGER_DEADZONE = 0.05;
const SPEED_CAP_RATE = 2.2;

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
    on(window, "gamepadconnected", () => this.refreshPadState());
    on(window, "gamepaddisconnected", () => {
      const wasOverride = this.padOverride;
      this.padPrev = [];
      this.aHoldT = 0;
      this.aWasPressed = false;
      this.padOverride = false;
      this.padThrottle = 0;
      this.padSteer = 0;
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
    if (wasOverride) this.onOverrideChange(false);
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

  private refreshPadState() {
    const pad = this.findPad();
    const connected = !!pad;
    const name = pad?.id ?? "";
    if (connected !== this.padConnected || name !== this.padName) {
      this.padConnected = connected;
      this.padName = name;
      this.onPadChange(connected, name);
    }
  }

  /** Standard Xbox mapping: instant D-pad view stepping, R3 FPP toggle, Hold-A override, LS-Y throttle & RS-X steering */
  pollGamepad(dt: number) {
    const pad = this.findPad();
    const connected = !!pad;
    const name = pad?.id ?? "";
    if (connected !== this.padConnected || name !== this.padName) {
      this.padConnected = connected;
      this.padName = name;
      this.onPadChange(connected, name);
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

  dispose() { this.cleanup.forEach((f) => f()); }
}
