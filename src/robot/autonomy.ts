// Autonomous navigation: A* route -> pure pursuit + LiDAR gap selection, crossing rules, replanning.
import { pathLength, type Nav, type Pt } from "../nav/nav";
import { NRES, Surf, navCost, navIndex, surfaceAt } from "../world/raster";
import { junctionNear, lightState } from "../agents/signals";
import type { Sensors } from "./sensors";
import type { RobotBody, DriveCommand } from "./physics";

export type AutoState = "idle" | "planning" | "driving" | "waiting for pedestrian" | "waiting at signal" | "yielding to traffic" | "avoiding obstacle" | "rerouting" | "arrived" | "assistance required";

const MOBILE = new Set(["pedestrian", "vehicle"]);
/** temporary obstructions that are absent from the map and only discovered by perception */
const UNMAPPED = new Set(["trash bags", "scooter", "boxes", "barrier", "cone", "delivery van"]);

export class Autonomy {
  state: AutoState = "idle";
  path: Pt[] = [];
  oldPath: Pt[] = [];
  index = 0;
  target: Pt | null = null;
  blocked = new Set<number>();
  reroutes = 0;
  private stuckT = 0;
  private trafficWaitT = 0;
  private pedWaitT = 0;
  private rerouteT = 0;
  private driven = 0;
  private backT = 0;
  private lastProgress = { x: 0, z: 0, t: 0 };
  private planId = 0;

  constructor(private nav: Nav, private alert: (msg: string, level: "info" | "warn" | "error") => void) {}

  async setTarget(from: Pt, to: Pt) {
    this.target = to; this.blocked.clear(); this.reroutes = 0; this.oldPath = [];
    this.trafficWaitT = 0; this.pedWaitT = 0; this.stuckT = 0; this.backT = 0; this.rerouteT = 0; this.driven = 0;
    await this.plan(from);
  }

  async plan(from: Pt, nextState: AutoState = "driving") {
    if (!this.target) return;
    const id = ++this.planId;
    this.state = "planning";
    let p = await this.nav.route(from, this.target, [...this.blocked]);
    if (id !== this.planId) return;
    if (!p && this.blocked.size) {
      this.blocked.clear();
      p = await this.nav.route(from, this.target);
      if (id !== this.planId) return;
    }
    if (!p) { this.state = "assistance required"; this.path = []; this.alert("Assistance required: no route found", "error"); return; }
    this.path = p; this.index = 0; this.state = nextState;
    this.lastProgress = { ...from, t: 0 };
  }

  clear() {
    this.planId++; this.path = []; this.oldPath = []; this.target = null; this.state = "idle"; this.blocked.clear();
    this.trafficWaitT = 0; this.pedWaitT = 0; this.stuckT = 0; this.backT = 0; this.rerouteT = 0; this.driven = 0;
  }

  get remaining() { return this.path.length ? pathLength(this.path, this.index) : 0; }

  /** Keeps route index in step with a manually driven robot */
  track(p: Pt) {
    while (this.index < this.path.length - 1) {
      const a = this.path[this.index], b = this.path[this.index + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1);
      if (t >= 0.98 || Math.hypot(b.x - p.x, b.z - p.z) < 0.9) this.index++; else break;
    }
  }

  private block(x: number, z: number) {
    const k = navIndex(x, z);
    this.blocked.add(k);
    const n = Math.round(Math.sqrt(navCost.length));
    const kx = k % n, ky = Math.floor(k / n);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = kx + dx, ny = ky + dy;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      const m = ny * n + nx;
      const mx = (nx + 0.5) * NRES - (n * NRES) / 2, mz = (ny + 0.5) * NRES - (n * NRES) / 2;
      if (Math.hypot(mx - x, mz - z) < 1.2) this.blocked.add(m);
    }
  }

  private replan(robot: RobotBody, why: string) {
    this.reroutes++;
    this.oldPath = this.path;
    this.rerouteT = 1.5;
    this.alert(`Route blocked (${why}) – calculating alternative`, "warn");
    if (this.reroutes > 8) { this.state = "assistance required"; this.path = []; this.alert("Assistance required: take manual control", "error"); return; }
    void this.plan({ x: robot.pos.x, z: robot.pos.z }, "rerouting");
  }

  update(dt: number, robot: RobotBody, sensors: Sensors, simTime: number, cars: { x: number; z: number; vx: number; vz: number }[]): DriveCommand {
    const stop: DriveCommand = { v: 0, w: 0, estop: false };
    if (!this.path.length || this.state === "planning" || this.state === "arrived" || this.state === "assistance required") return stop;
    const p = { x: robot.pos.x, z: robot.pos.z };
    if (this.backT > 0) {
      this.backT -= dt;
      if (this.backT <= 0) this.replan(robot, "stuck");
      return { v: sensors.clearance(Math.PI).d > 0.8 ? -0.7 : 0, w: 0.5, estop: false };
    }
    this.track(p);
    // sustained progress earns back the replanning budget
    this.driven += Math.abs(robot.speed) * dt;
    if (this.driven > 35) { this.driven = 0; this.reroutes = Math.max(0, this.reroutes - 2); }
    const goal = this.path[this.path.length - 1];
    const dGoal = Math.hypot(goal.x - p.x, goal.z - p.z);
    if (dGoal < 0.8) { this.state = "arrived"; this.path = []; this.alert("Arrived at destination", "info"); return stop; }

    // look-ahead point along the route
    let look = goal, acc = 0, prev = p;
    for (let i = this.index + 1; i < this.path.length; i++) {
      const q = this.path[i], l = Math.hypot(q.x - prev.x, q.z - prev.z);
      if (acc + l >= 1.8) { const t = (1.8 - acc) / l; look = { x: prev.x + (q.x - prev.x) * t, z: prev.z + (q.z - prev.z) * t }; break; }
      acc += l; prev = q; look = q;
    }
    let rel = Math.atan2(look.x - p.x, look.z - p.z) - robot.yaw;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));

    // crossing rules: decide before leaving the kerb
    const sx = Math.sin(robot.yaw + rel), sz = Math.cos(robot.yaw + rel);
    const here = surfaceAt(p.x, p.z), ahead = surfaceAt(p.x + sx * 1.4, p.z + sz * 1.4);
    const roadAhead = ahead === Surf.CROSSING || ahead === Surf.ROAD;
    if (here !== Surf.ROAD && here !== Surf.CROSSING && roadAhead) {
      const j = junctionNear(p.x, p.z, 18);
      if (j) {
        const state = lightState(j, Math.abs(sx) > Math.abs(sz) ? 0 : 1, simTime);
        const later = lightState(j, Math.abs(sx) > Math.abs(sz) ? 0 : 1, simTime + 4);
        if (state !== "green" || later !== "green") { this.state = "waiting at signal"; return stop; }
      } else if (cars.some((c) => {
        const dx = p.x + sx * 4 - c.x, dz = p.z + sz * 4 - c.z, d = Math.hypot(dx, dz);
        return d < 13 && (c.vx * dx + c.vz * dz) / (d || 1) > 1;
      }) && this.trafficWaitT < 9) { this.trafficWaitT += dt; this.state = "yielding to traffic"; return stop; }
    }

    // LiDAR gap selection around the desired heading
    const front = sensors.clearance(rel, 0.42);
    const need = Math.min(1.9, dGoal);
    if (front.d < need && MOBILE.has(front.kind) && front.d < 1.7) {
      const isVehicle = front.kind === "vehicle";
      const wait = isVehicle ? this.trafficWaitT : this.pedWaitT;
      if (isVehicle) this.trafficWaitT += dt; else this.pedWaitT += dt;
      this.state = isVehicle ? "yielding to traffic" : "waiting for pedestrian";
      if (wait < 6) return stop;
    }
    let heading = rel, clearD = front.d, found = front.d >= need;
    if (!found) {
      for (let off = 0.18; off <= 1.45 && !found; off += 0.18) for (const s of [1, -1]) {
        const c = sensors.clearance(rel + off * s, 0.4);
        if (c.d >= need + 0.2) {
          // do not sidestep into the carriageway or a building
          const a = robot.yaw + rel + off * s, q = surfaceAt(p.x + Math.sin(a) * 1.2, p.z + Math.cos(a) * 1.2);
          if (q === Surf.BUILDING || (q === Surf.ROAD && here !== Surf.ROAD && here !== Surf.CROSSING)) continue;
          heading = rel + off * s; clearD = c.d; found = true; break;
        }
      }
    }
    // remember unmapped static obstructions only when they actually block the path
    if (!found && front.d < 2.2 && UNMAPPED.has(front.kind)) {
      const a = robot.yaw + rel, hx = p.x + Math.sin(a) * front.d, hz = p.z + Math.cos(a) * front.d;
      const k = navIndex(hx, hz);
      if (!this.blocked.has(k) && navCost[k]) { this.block(hx, hz); this.replan(robot, front.kind); return stop; }
    }
    if (!found) {
      this.stuckT += dt;
      this.state = "avoiding obstacle";
      if (this.stuckT > 1.5) { this.stuckT = 0; this.block(p.x + sx * 1.3, p.z + sz * 1.3); this.backT = 1.1; }
      return stop;
    }
    this.stuckT = 0;
    this.rerouteT = Math.max(0, this.rerouteT - dt);
    if (heading !== rel) this.state = "avoiding obstacle";
    else if (this.state !== "rerouting" || this.index > 4 || this.rerouteT <= 0) this.state = "driving";
    this.trafficWaitT = Math.max(0, this.trafficWaitT - dt * 0.5);
    this.pedWaitT = Math.max(0, this.pedWaitT - dt * 0.5);

    // progress watchdog
    this.lastProgress.t += dt;
    if (this.lastProgress.t > 5) {
      if (Math.hypot(p.x - this.lastProgress.x, p.z - this.lastProgress.z) < 0.6) { this.block(p.x + sx * 1.3, p.z + sz * 1.3); this.backT = 1.2; }
      this.lastProgress = { ...p, t: 0 };
    }

    // zone speed limits
    let limit = here === Surf.PLAZA ? 2.0 : here === Surf.CROSSING || here === Surf.ROAD ? 3.2 : 2.9;
    limit = Math.min(limit, 0.35 + Math.max(0, clearD - 0.6) * 1.2, 0.5 + dGoal * 0.7);
    const v = limit * Math.max(0, Math.cos(Math.min(1.5, Math.abs(heading) * 1.4)));
    const w = Math.max(-2.2, Math.min(2.2, heading * 3));
    return { v: Math.abs(heading) > 1.1 ? 0 : v, w, estop: false };
  }
}
