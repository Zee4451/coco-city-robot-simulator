import { ACTIONS, type Action, type Settings } from "./settings";

export class Input {
  private down = new Set<string>();
  private padPrev: boolean[] = [];
  onAction: (a: Action | "pause") => void = () => {};
  orbitYaw = 0;
  orbitPitch = 0;
  zoom = 1;
  padThrottle = 0;
  padSteer = 0;
  padConnected = false;
  private drag = false;
  private cleanup: (() => void)[] = [];

  constructor(el: HTMLElement, private settings: () => Settings, private active: () => boolean) {
    const on = <K extends keyof WindowEventMap>(t: Window | HTMLElement, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o);
      this.cleanup.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(window, "keydown", (e) => {
      if (document.body.dataset.rebinding) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "SELECT") return;
      if (e.code === "Escape") { this.onAction("pause"); return; }
      if (!this.active()) return;
      const keys = this.settings().keys;
      const hit = (Object.keys(ACTIONS) as Action[]).find((a) => keys[a] === e.code);
      if (hit || e.code.startsWith("Arrow")) e.preventDefault();
      this.down.add(e.code);
      if (hit && !e.repeat) this.onAction(hit);
    });
    on(window, "keyup", (e) => this.down.delete(e.code));
    on(window, "blur", () => this.down.clear());
    on(el, "pointerdown", () => (this.drag = true));
    on(window, "pointerup", () => (this.drag = false));
    on(window, "pointermove", (e) => {
      if (!this.drag || !this.active()) return;
      const s = this.settings().sensitivity * 0.005;
      this.orbitYaw -= e.movementX * s;
      this.orbitPitch = Math.max(-0.4, Math.min(1.1, this.orbitPitch + e.movementY * s));
    });
    on(el, "wheel", (e) => {
      if (!this.active()) return;
      this.zoom = Math.max(0.55, Math.min(2.4, this.zoom * (1 + Math.sign(e.deltaY) * 0.1)));
    }, { passive: true });
  }

  held(a: Action) {
    const k = this.settings().keys[a];
    const arrows: Partial<Record<Action, string>> = { forward: "ArrowUp", back: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };
    return this.down.has(k) || (!!arrows[a] && this.down.has(arrows[a]!));
  }

  /** Standard-mapping gamepad: analog left stick + triggers, buttons mapped to actions */
  pollGamepad(dt: number) {
    const pad = navigator.getGamepads?.().find((p) => p);
    this.padConnected = !!pad;
    this.padThrottle = this.padSteer = 0;
    if (!pad) return;
    const dz = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
    this.padSteer = -dz(pad.axes[0] ?? 0);
    this.padThrottle = -dz(pad.axes[1] ?? 0) + (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0);
    if (this.active()) {
      const s = this.settings().sensitivity;
      this.orbitYaw -= dz(pad.axes[2] ?? 0) * dt * 2.5 * s;
      this.orbitPitch = Math.max(-0.4, Math.min(1.1, this.orbitPitch + dz(pad.axes[3] ?? 0) * dt * 1.5 * s));
    }
    const map: [number, Action | "pause"][] = [[0, "interact"], [1, "brake"], [2, "lights"], [3, "camera"], [4, "auto"], [5, "assist"], [8, "dashboard"], [9, "pause"], [12, "map"], [13, "reset"]];
    for (const [i, a] of map) {
      const p = !!pad.buttons[i]?.pressed;
      if (p && !this.padPrev[i] && (this.active() || a === "pause")) this.onAction(a);
      this.padPrev[i] = p;
    }
  }

  padButton(i: number) {
    return !!navigator.getGamepads?.().find((p) => p)?.buttons[i]?.pressed;
  }

  dispose() { this.cleanup.forEach((f) => f()); }
}
