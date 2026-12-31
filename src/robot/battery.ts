// Energy model. Consumption is accelerated (TIME_SCALE) so charging matters within a play session.
export const CAPACITY_WH = 220;
const TIME_SCALE = 8;

export class Battery {
  level = 1;
  power = 0;
  efficiency = 0.78;
  private whPerM = 0.14;

  step(dt: number, o: { speed: number; accel: number; mass: number; slope: number; roll: number; turning: number; lights: boolean; health: number }) {
    const v = Math.abs(o.speed);
    const rolling = o.roll * o.mass * 9.81 * v;
    const inertia = Math.max(0, o.mass * o.accel * o.speed);
    const climb = o.mass * 9.81 * o.slope * o.speed;
    const drag = 0.3 * v * v * v;
    const scrub = Math.abs(o.turning) * o.mass * 0.45;
    const mech = rolling + inertia + drag + scrub + Math.max(-rolling, climb);
    const efficiency = this.efficiency * (0.85 + 0.15 * o.health);
    this.power = 18 + (o.lights ? 9 : 0) + Math.max(0, mech) / efficiency;
    const wh = (this.power * dt * TIME_SCALE) / 3600;
    this.level = Math.max(0, this.level - wh / CAPACITY_WH);
    if (v > 0.5) this.whPerM += (wh / (v * dt) - this.whPerM) * Math.min(1, dt * 0.2);
  }

  charge(dt: number) { this.level = Math.min(1, this.level + dt / 30); }
  /** metres at recent consumption */
  get range() { return (this.level * CAPACITY_WH) / Math.max(0.05, this.whPerM); }
}
