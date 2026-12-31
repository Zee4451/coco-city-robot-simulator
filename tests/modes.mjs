// Mode, challenge, assist, battery and visual checks.
import { chromium } from "playwright";
import path from "node:path";
const out = process.env.SHOTS || "/tmp/shots";
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
p.setDefaultTimeout(150000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message + (e.stack || "").slice(0, 400)));
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
let failed = 0;
const check = (n, ok, x = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${n} ${x}`); if (!ok) failed++; };
await p.addInitScript(() => localStorage.setItem("cococity.settings.v1", JSON.stringify({ quality: "medium" })));
await p.goto("file://" + path.resolve("dist/index.html"));
await p.getByRole("button", { name: "▶ Play" }).waitFor();
const ev = (f, a) => p.evaluate(f, a);
await ev(() => (window.coco.headless = true));

// challenges: every setup produces its obstacles/people
for (const id of ["blocked", "narrow", "crowd", "battery"]) {
  await ev((id) => window.coco.start("challenge", id), id);
  await ev(() => window.coco.accept());
  await p.waitForTimeout(1200);
  await ev(() => window.coco.advance(1));
  const r = await ev(() => ({ o: window.coco.obstacles.filter((o) => o.challenge).length, s: window.coco.peds.peds.filter((q) => q.scripted).length, b: window.coco.battery.level, path: window.coco.autonomy.path.length }));
  check(`challenge ${id}`, r.path > 1 && (id === "blocked" ? r.o >= 6 : id === "narrow" ? r.o >= 8 : id === "crowd" ? r.s >= 15 : r.b < 0.16), JSON.stringify(r));
}
// blocked route is perceived and re-planned autonomously
await ev(() => window.coco.start("challenge", "blocked"));
await ev(() => window.coco.accept());
await p.waitForTimeout(1200);
await ev(() => window.coco.advance(0.5));
await p.keyboard.press("q");
let last;
for (let i = 0; i < 160; i++) {
  await ev(() => window.coco.advance(2)); await p.waitForTimeout(10);
  last = await ev(() => ({ st: window.coco.autonomy.state, rr: window.coco.autonomy.reroutes, stage: window.coco.missionSnapshot()?.stage, blocked: window.coco.autonomy.blocked.size, t: Math.round(window.coco.simTime) }));
  if (last.stage === "pickup" || last.st === "assistance required") break;
}
check("autonomy gets past blocked route", last.stage === "pickup", JSON.stringify(last));

// assisted mode brakes before an obstacle
await ev(() => window.coco.start("free"));
await ev(() => { const e = window.coco; e.advance(0.5); const f = e.robot.fwd; e.addObstacle("boxes", e.robot.pos.x + f.x * 4, e.robot.pos.z + f.z * 4, 0, true); e.advance(0.5); e.setDriveMode("assisted"); });
await p.keyboard.down("w"); await ev(() => window.coco.advance(5)); await p.keyboard.up("w");
const gap = await ev(() => { const e = window.coco, o = e.obstacles.at(-1); return Math.hypot(o.x - e.robot.pos.x, o.z - e.robot.pos.z); });
check("assisted auto-brake", gap > 0.7 && gap < 3, `gap=${gap.toFixed(2)}`);

// solid walls and curb climbing
const wall = await ev(() => { const e = window.coco; e.start("free"); const h = e.hub; e.robot.reset(h.x, h.z, h.yaw + Math.PI); e.advance(0.5); window.__from = { x: h.x, z: h.z }; return true; });
await p.keyboard.down("w"); await ev(() => window.coco.advance(5)); await p.keyboard.up("w");
const wd = await ev(() => { const e = window.coco; return { d: Math.hypot(e.robot.pos.x - e.hub.x, e.robot.pos.z - e.hub.z), y: e.robot.pos.y }; });
check("depot wall collision stops the robot", wall && wd.d < 4.2, JSON.stringify(wd));
const curb = await ev(() => {
  const e = window.coco, roads = e.mapData().roads;
  // find a straight road segment with a sharp curb beside it
  for (const r of roads) {
    const ax = r.p[0], az = r.p[1], bx = r.p[2], bz = r.p[3], l = Math.hypot(bx - ax, bz - az);
    if (l < 30 || Math.abs(ax) > 300 || Math.abs(az) > 300) continue;
    const dx = (bx - ax) / l, dz = (bz - az) / l, x = ax + dx * l * 0.5, z = az + dz * l * 0.5;
    return { x: x - dz * (r.w / 2 - 1), z: z + dx * (r.w / 2 - 1), yaw: Math.atan2(-dz, dx) };
  }
});
await ev((c) => { const e = window.coco; e.robot.reset(c.x, c.z, c.yaw); e.advance(0.5); window.__y = e.robot.pos.y; }, curb);
await p.keyboard.down("w"); await ev(() => window.coco.advance(0.9)); await p.keyboard.up("w");
await ev(() => window.coco.advance(1));
const cl = await ev(() => ({ rise: window.coco.robot.pos.y - window.__y, g: window.coco.robot.grounded, roll: window.coco.sensors.imu.roll }));
check("robot mounts a 14 cm kerb and stays upright", cl.rise > 0.08 && cl.g >= 3 && Math.abs(cl.roll) < 15, JSON.stringify(cl));

// charging and battery swap at the hub
const ch = await ev(() => { const e = window.coco; e.start("free"); e.battery.level = 0.5; e.advance(1); e.interact(); e.advance(6); const a = e.battery.level; e.interact(); e.swapBattery(); e.advance(3); return { a, b: e.battery.level }; });
check("charging + battery swap", ch.a > 0.6 && ch.b > 0.99, JSON.stringify(ch));

// training + observation
await ev(() => window.coco.start("training"));
await p.keyboard.down("w"); await ev(() => window.coco.advance(2)); await p.keyboard.up("w");
check("training checklist advances", await p.getByText(/Training 1\/10|Training 2\/10/).isVisible());
await ev(() => window.coco.start("observe"));
for (let i = 0; i < 8; i++) { await ev(() => window.coco.advance(2)); await p.waitForTimeout(20); }
const ob = await ev(() => ({ v: window.coco.robot.odometer, st: window.coco.autonomy.state, n: window.coco.autonomy.path.length }));
check("autonomous observation drives itself", ob.n > 0, JSON.stringify(ob));
for (const w of ["fog", "snow", "windy", "cloudy"]) { await ev((w) => { window.coco.setEnvironment("afternoon", w); window.coco.advance(1); }, w); }
check("weather states", errors.length === 0);

// visuals: dashboard with live feeds beside people and traffic
await ev(() => { const e = window.coco; e.start("free"); e.setEnvironment("afternoon", "clear"); e.advance(12);
  const q = e.peds.peds.filter((q) => q.active).sort((a, b) => Math.hypot(a.x - e.robot.pos.x, a.z - e.robot.pos.z) - Math.hypot(b.x - e.robot.pos.x, b.z - e.robot.pos.z))[0];
  e.robot.reset(q.x - Math.sin(q.yaw) * 0 + Math.sin(q.yaw) * 3.2, q.z + Math.cos(q.yaw) * 3.2, q.yaw + Math.PI); e.advance(0.4);
  for (let k = 0; k < 30; k++) e.city.update(e.robot.pos.x, e.robot.pos.z, 3); e.headless = false; });
await p.waitForTimeout(9000);
await p.screenshot({ path: out + "/people.png" });
await p.keyboard.press("Tab");
await p.waitForTimeout(12000);
await p.screenshot({ path: out + "/dash.png" });
check("no page errors", errors.length === 0, errors.slice(0, 6).join("\n"));
console.log("failed:", failed);
await b.close();
