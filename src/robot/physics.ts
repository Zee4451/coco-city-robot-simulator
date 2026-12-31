// Four-wheel raycast-style suspension + skid-steer drive on a Rapier rigid body.
// Wheel contact is evaluated against the district height field (curbs, ramps, terrain).
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { elevation } from "../world/district";
import { SURF_MU, SURF_ROLL, Surf, heightAt, surfaceAt } from "../world/raster";
import { WHEEL_R, WHEEL_X, WHEEL_Z } from "./model";

export const BASE_MASS = 40;
export const MAX_SPEED = 4.5;
const SPRING = 3300, DAMP = 230, SAG = 0.03;

export interface DriveCommand { v: number; w: number; estop: boolean; override?: boolean; botOff?: boolean }

export class RobotBody {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  cargo = 0;
  wheelTravel = [0, 0, 0, 0];
  wheelSpin = [0, 0, 0, 0];
  grounded = 4;
  speed = 0;
  accel = 0;
  yawRate = 0;
  slope = 0;
  surface: Surf = Surf.LOT;
  odometer = 0;
  jolt = 0;
  private vCmd = 0;
  private lastVy = 0;
  pos = new THREE.Vector3();
  quat = new THREE.Quaternion();
  prevPos = new THREE.Vector3();
  prevQuat = new THREE.Quaternion();
  fwd = new THREE.Vector3(0, 0, 1);

  constructor(world: RAPIER.World, x: number, z: number, yaw: number) {
    const desc = RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setLinearDamping(0.05).setAngularDamping(0.6).setCcdEnabled(true);
    this.body = world.createRigidBody(desc);
    this.collider = world.createCollider(RAPIER.ColliderDesc.cuboid(0.29, 0.2, 0.38).setTranslation(0, 0.31, 0).setDensity(0).setFriction(0.2).setRestitution(0.1).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), this.body);
    this.setCargo(0);
    this.reset(x, z, yaw);
  }

  setCargo(kg: number) {
    this.cargo = kg;
    const m = BASE_MASS + kg;
    // low centre of mass (battery packs), box-like inertia
    this.body.setAdditionalMassProperties(m, { x: 0, y: 0.08 + kg * 0.01, z: 0 }, { x: m * 0.07, y: m * 0.075, z: m * 0.05 }, { x: 0, y: 0, z: 0, w: 1 }, true);
  }
  get mass() { return BASE_MASS + this.cargo; }

  reset(x: number, z: number, yaw: number) {
    this.body.setTranslation({ x, y: heightAt(x, z) + WHEEL_R + 0.02, z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.vCmd = 0;
    this.sync(); this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat);
  }

  get yaw() { return Math.atan2(this.fwd.x, this.fwd.z); }

  sync() {
    const t = this.body.translation(), r = this.body.rotation();
    this.pos.set(t.x, t.y, t.z);
    this.quat.set(r.x, r.y, r.z, r.w);
    this.fwd.set(0, 0, 1).applyQuaternion(this.quat);
  }

  step(dt: number, cmd: DriveCommand, traction: number, wind: { x: number; z: number }) {
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat);
    this.sync();
    const b = this.body, m = this.mass;
    const lv = b.linvel(), av = b.angvel();
    const vel = new THREE.Vector3(lv.x, lv.y, lv.z), ang = new THREE.Vector3(av.x, av.y, av.z);
    const flat = new THREE.Vector3(this.fwd.x, 0, this.fwd.z).normalize();
    const left = new THREE.Vector3(flat.z, 0, -flat.x);
    const vLong = vel.dot(flat);
    this.accel = (vLong - this.speed) / dt;
    this.speed = vLong;
    this.yawRate = av.y;
    this.surface = surfaceAt(this.pos.x, this.pos.z);
    const mu = SURF_MU[this.surface] * traction;
    const com = b.worldCom();

    // drivetrain slew limits: heavier cargo accelerates and brakes more slowly
    const botOff = !!cmd.botOff;
    const estop = botOff || cmd.estop;
    const override = !!cmd.override && !botOff;
    const load = BASE_MASS / m;
    const target = estop ? 0 : cmd.v;
    const braking = estop || Math.abs(target) < Math.abs(this.vCmd) || target * this.vCmd < 0;
    const rate = (estop ? 7 : braking ? 3.6 : 2.0 * load) * Math.min(1, traction + 0.1);
    this.vCmd += Math.max(-rate * dt, Math.min(rate * dt, target - this.vCmd));
    const wCmd = estop ? 0 : cmd.w;

    // grade from terrain under front and rear axles
    this.slope = (elevation(this.pos.x + flat.x, this.pos.z + flat.z) - elevation(this.pos.x - flat.x, this.pos.z - flat.z)) / 2;

    let grounded = 0, i = 0;
    const local = new THREE.Vector3(), wp = new THREE.Vector3(), r = new THREE.Vector3(), pv = new THREE.Vector3();
    for (const side of [1, -1]) for (const z of [WHEEL_Z, -WHEEL_Z]) {
      local.set(side * WHEEL_X, 0, z).applyQuaternion(this.quat);
      wp.copy(this.pos).add(local);
      const ground = heightAt(wp.x, wp.z);
      const comp = WHEEL_R + SAG - (wp.y - ground);
      r.copy(wp).sub(com as unknown as THREE.Vector3);
      pv.copy(ang).cross(r).add(vel);
      let force = 0;
      if (comp > 0) {
        grounded++;
        const massRatio = m / BASE_MASS;
        force = Math.max(0, SPRING * Math.min(comp, 0.16) * massRatio - DAMP * massRatio * pv.y);
        b.applyImpulseAtPoint({ x: 0, y: force * dt, z: 0 }, { x: wp.x, y: wp.y, z: wp.z }, true);
        // traction: per-side target velocity (skid steer)
        const wheelTarget = this.vCmd - side * wCmd * WHEEL_X;
        const contact = pv.dot(flat);
        const maxF = mu * Math.max(force, m * (override ? 4.5 : 2));
        const hold = m * 9.81 * this.slope * 0.25; // grade feed-forward, limited by grip
        const f = Math.max(-maxF, Math.min(maxF, (wheelTarget - contact) * m * 2.4 + hold));
        b.applyImpulseAtPoint({ x: flat.x * f * dt, y: 0, z: flat.z * f * dt }, { x: wp.x, y: com.y, z: wp.z }, true);
      }
      const travel = THREE.MathUtils.clamp(ground + WHEEL_R - wp.y, -0.05, 0.08);
      this.wheelTravel[i] += (travel - this.wheelTravel[i]) * 0.5;
      this.wheelSpin[i] += ((vLong - side * av.y * WHEEL_X) / WHEEL_R) * dt;
      i++;
    }
    this.grounded = grounded;

    if (grounded) {
      const k = grounded / 4;
      // lateral tyre grip
      const vLat = vel.dot(left);
      const maxLat = mu * 9.81 * dt * 1.1;
      const dv = -Math.max(-maxLat, Math.min(maxLat, vLat * Math.min(1, dt * 14)));
      b.applyImpulse({ x: left.x * dv * m * k, y: 0, z: left.z * dv * m * k }, true);
      // yaw control: scrubbing four tyres costs torque, limited by grip
      const I = m * 0.075;
      const maxT = mu * m * 9.81 * 0.28 * (override ? 1.5 : 1);
      const torque = THREE.MathUtils.clamp(((wCmd - av.y) * I) / 0.09, -maxT, maxT);
      b.applyTorqueImpulse({ x: 0, y: torque * dt * k, z: 0 }, true);
      // rolling resistance
      const roll = SURF_ROLL[this.surface] * m * 9.81 * dt * 0.35;
      if (Math.abs(vLong) > 0.05 && Math.abs(this.vCmd) < 0.05) b.applyImpulse({ x: -flat.x * Math.sign(vLong) * roll, y: 0, z: -flat.z * Math.sign(vLong) * roll }, true);
    } else if (override && (Math.abs(this.vCmd) > 0.05 || Math.abs(wCmd) > 0.05)) {
      const f = THREE.MathUtils.clamp((this.vCmd - vLong) * m * 1.5, -m * 3.5, m * 3.5);
      b.applyImpulse({ x: flat.x * f * dt, y: 0, z: flat.z * f * dt }, true);
      b.applyTorqueImpulse({ x: 0, y: THREE.MathUtils.clamp((wCmd - av.y) * m * 0.4, -m * 1.2, m * 1.2) * dt, z: 0 }, true);
    }
    b.applyImpulse({ x: wind.x * dt, y: 0, z: wind.z * dt }, true);
    // anti-tip stabilisation
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat);
    const axis = up.clone().cross(new THREE.Vector3(0, 1, 0));
    b.applyTorqueImpulse({ x: (axis.x * 60 - av.x * 2) * dt, y: 0, z: (axis.z * 60 - av.z * 2) * dt }, true);
    // ride quality metric for food condition
    const jerk = Math.abs(lv.y - this.lastVy) * (dt > 0 ? (1 / 60) / dt : 1);
    this.lastVy = lv.y;
    this.jolt = jerk > 0.12 ? jerk : 0;
    this.odometer += Math.abs(vLong) * dt;
  }
}
