// Simulated perception: LiDAR ray casts against physics colliders, GPS, IMU, wheel odometry.
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { worldToGps, bearingOf } from "../world/district";
import type { RobotBody } from "./physics";

export const LIDAR_RANGE = 14;
export interface LidarHit { a: number; d: number; x: number; z: number; kind: string }

export class Sensors {
  /** hits[i] is null when the ray found nothing; angle a is relative to heading (+ = left) */
  scan: (LidarHit | null)[];
  points: THREE.Points;
  sweep: THREE.Line;
  visible = false;
  gps = { lat: 0, lon: 0 };
  heading = 0;
  imu = { ax: 0, yawRate: 0, roll: 0, pitch: 0 };
  odom = 0;
  health = { "Front camera": "OK", "Rear camera": "OK", "Side cameras": "OK", LiDAR: "OK", GPS: "OK", IMU: "OK", "Wheel odometry": "OK" } as Record<string, string>;
  private t = 0;
  private phase = 0;
  group = new THREE.Group();

  constructor(private rays: number) {
    this.scan = new Array(rays).fill(null);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(rays * 3), 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x38f7c8, size: 0.09, depthTest: false, transparent: true }));
    this.points.frustumCulled = false; this.points.renderOrder = 5;
    this.sweep = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]), new THREE.LineBasicMaterial({ color: 0x38f7c8, transparent: true, opacity: 0.7, depthTest: false }));
    this.sweep.frustumCulled = false;
    this.group.add(this.points, this.sweep);
    this.group.visible = false;
  }

  update(dt: number, world: RAPIER.World, robot: RobotBody, kinds: Map<number, string>, weather: string) {
    this.t += dt;
    this.phase = (this.phase + dt * 7) % (Math.PI * 2);
    // Keep ray origin low (~0.35 m above ground) so short obstacles like cones and trash bags are detected.
    const origin = { x: robot.pos.x, y: robot.pos.y + 0.2, z: robot.pos.z };
    this.group.visible = this.visible;
    if (this.visible) {
      let d = LIDAR_RANGE;
      const a = robot.yaw + this.phase;
      const hit = world.castRay(new RAPIER.Ray(origin, { x: Math.sin(a), y: 0, z: Math.cos(a) }), LIDAR_RANGE, true, undefined, undefined, undefined, robot.body);
      if (hit) d = hit.timeOfImpact;
      const p = this.sweep.geometry.attributes.position;
      p.setXYZ(0, origin.x, origin.y, origin.z); p.setXYZ(1, origin.x + Math.sin(a) * d, origin.y, origin.z + Math.cos(a) * d);
      p.needsUpdate = true;
    }
    if (this.t < 0.1) return;
    this.t = this.t % 0.1;
    const range = weather === "fog" ? 10 : weather === "heavy rain" ? 11 : LIDAR_RANGE;
    const pos = this.points.geometry.attributes.position;
    for (let i = 0; i < this.rays; i++) {
      const rel = (i / this.rays) * Math.PI * 2 - Math.PI, a = robot.yaw + rel;
      const dir = { x: Math.sin(a), y: 0, z: Math.cos(a) };
      const hit = world.castRay(new RAPIER.Ray(origin, dir), range, true, undefined, undefined, undefined, robot.body);
      if (hit) {
        const x = origin.x + dir.x * hit.timeOfImpact, z = origin.z + dir.z * hit.timeOfImpact;
        this.scan[i] = { a: rel, d: hit.timeOfImpact, x, z, kind: kinds.get(hit.collider.handle) ?? "object" };
        pos.setXYZ(i, x, origin.y, z);
      } else { this.scan[i] = null; pos.setXYZ(i, 0, -999, 0); }
    }
    pos.needsUpdate = true;
    const g = worldToGps(robot.pos.x, robot.pos.z);
    const n = weather === "heavy rain" ? 2e-5 : 6e-6;
    this.gps = { lat: g.lat + (Math.random() - 0.5) * n, lon: g.lon + (Math.random() - 0.5) * n };
    this.heading = bearingOf(robot.fwd.x, robot.fwd.z);
    const e = new THREE.Euler().setFromQuaternion(robot.quat, "YXZ");
    this.imu = { ax: robot.accel, yawRate: robot.yawRate, roll: (e.z * 180) / Math.PI, pitch: (e.x * 180) / Math.PI };
    this.odom = robot.odometer;
    this.health.LiDAR = range < LIDAR_RANGE ? "Degraded range" : "OK";
    this.health["Front camera"] = weather === "heavy rain" || weather === "fog" || weather === "snow" ? "Low visibility" : "OK";
    this.health.GPS = weather === "heavy rain" ? "Noisy" : "OK";
    this.health["Wheel odometry"] = robot.grounded < 3 ? "Wheel slip" : "OK";
  }

  /** closest return within a forward corridor */
  clearance(rel: number, halfWidth = 0.4) {
    let best = LIDAR_RANGE;
    let kind = "";
    for (const h of this.scan) {
      if (!h) continue;
      const da = h.a - rel;
      const along = Math.cos(da) * h.d, side = Math.sin(da) * h.d;
      if (along > 0 && Math.abs(side) < halfWidth && along < best) { best = along; kind = h.kind; }
    }
    return { d: best, kind };
  }
}
