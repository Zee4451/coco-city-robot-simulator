// End-to-end checks in headless Chromium (software WebGL). Run after `npm run build`.
import { chromium } from "playwright";
import path from "node:path";
const out = process.env.SHOTS || "/tmp/shots";
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await b.newContext({ viewport: { width: 960, height: 540 } });
const p = await ctx.newPage();
p.setDefaultTimeout(120000);
const errors = [];
p.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
p.on("pageerror", (e) => errors.push("pageerror: " + e.message + "\n" + (e.stack || "").slice(0, 600)));
let failed = 0;
const check = (name, ok, extra = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${extra}`); if (!ok) failed++; };
await p.addInitScript(() => { if (!localStorage.getItem("cococity.settings.v1")) localStorage.setItem("cococity.settings.v1", JSON.stringify({ quality: "low" })); });
const url = "file://" + path.resolve("dist/index.html");
await p.goto(url);
await p.getByRole("button", { name: "▶ Play" }).waitFor();
check("initial load + main menu", true);
await p.getByRole("button", { name: /Free Roam/ }).click();
await p.evaluate(() => { window.coco.headless = true; window.coco.advance(1); });
const bot = () => p.evaluate(() => { const e = window.coco; return { x: e.robot.pos.x, y: e.robot.pos.y, z: e.robot.pos.z, yaw: e.robot.yaw, v: e.robot.speed, g: e.robot.grounded }; });
const adv = (s) => p.evaluate((s) => window.coco.advance(s), s);
const drive = async (k, s) => { await p.keyboard.down(k); await adv(s); const r = await bot(); await p.keyboard.up(k); return r; };
const s0 = await bot();
const s1 = await drive("w", 1.5);
check("W drives forward", Math.hypot(s1.x - s0.x, s1.z - s0.z) > 2 && s1.v > 1.5, `moved ${Math.hypot(s1.x - s0.x, s1.z - s0.z).toFixed(2)} m, v=${s1.v.toFixed(2)}, wheels=${s1.g}`);
await adv(1.5);
const s2 = await drive("a", 1);
check("A rotates left in place", Math.atan2(Math.sin(s2.yaw - s1.yaw), Math.cos(s2.yaw - s1.yaw)) > 0.8, `dyaw=${(s2.yaw - s1.yaw).toFixed(2)}`);
await adv(0.5);
const s3 = await drive("s", 1.2);
check("S reverses", s3.v < -0.5, `v=${s3.v.toFixed(2)}`);
await adv(1);
await p.keyboard.press("c");
await adv(0.2);
check("camera switch", (await p.evaluate(() => window.coco.camMode)) === 1);
await p.keyboard.press("c"); await p.keyboard.press("c"); await p.keyboard.press("c"); await p.keyboard.press("c");

// delivery: accept, drive autonomously to the restaurant, load, deliver, hand off
await p.getByRole("button", { name: /Request a delivery/ }).click();
await p.getByRole("button", { name: "Accept" }).click();
await p.keyboard.press("q");
const leg = async (target) => {
  let last;
  for (let i = 0; i < 150; i++) {
    await adv(2); await p.waitForTimeout(10);
    last = await p.evaluate(() => { const e = window.coco; const a = e.autonomy; const m = JSON.parse(JSON.stringify(window.coco.missionSnapshot())); return { st: a.state, rr: a.reroutes, d: a.remaining, stage: m?.stage, t: e.simTime, pos: [e.robot.pos.x.toFixed(1), e.robot.pos.z.toFixed(1)], mode: e.driveMode, batt: e.battery.level }; });
    if (i % 10 === 0) console.log("   ", JSON.stringify(last));
    if (last.stage === target || last.st === "assistance required") break;
  }
  return last;
};
let r = await leg("pickup");
check("autonomous navigation reaches restaurant", r.stage === "pickup", JSON.stringify(r));
await adv(1);
await p.keyboard.press("e"); await adv(5);
for (let i = 0; i < 5; i++) { await p.keyboard.press("e"); await adv(0.3); }
const st = () => p.evaluate(() => window.coco.missionSnapshot()?.stage);
check("cargo load + lock sequence", (await st()) === "to_customer", await st());
if ((await p.evaluate(() => window.coco.driveMode)) !== "autonomous") await p.keyboard.press("q");
r = await leg("arrived");
check("autonomous navigation reaches customer", r.stage === "arrived", JSON.stringify(r));
await adv(1);
await p.keyboard.press("e"); await adv(5);
for (let i = 0; i < 5; i++) { await p.keyboard.press("e"); await adv(0.3); }
await p.waitForTimeout(300);
check("handoff + mission results", await p.getByText("Delivery completed", { exact: true }).first().isVisible().catch(() => false));
await p.getByRole("button", { name: "Close", exact: true }).click().catch(() => {});

await p.keyboard.press("Tab"); await adv(0.3);
await p.evaluate(() => (window.coco.headless = false));
await p.waitForTimeout(9000);
await p.screenshot({ path: out + "/dash.png" });
check("operations dashboard", await p.getByText("Remote Operations").isVisible());
await p.keyboard.press("Tab");
await p.keyboard.press("m"); await p.waitForTimeout(1500);
await p.screenshot({ path: out + "/map.png" });
check("navigation map", await p.getByText("Navigation map").isVisible());
await p.keyboard.press("m");
await p.keyboard.press("Escape");
check("pause menu", await p.getByText("Paused").isVisible());
await p.getByRole("button", { name: "Main menu" }).click();
console.log("    save before reload:", await p.evaluate(() => (localStorage.getItem("cococity.save.v1") || "null").slice(0, 80)));
await p.waitForTimeout(500);
await p.reload();
await p.getByRole("button", { name: "▶ Play" }).waitFor();
check("save persists across reload", await p.evaluate(() => JSON.parse(localStorage.getItem("cococity.save.v1")).deliveries === 1));
check("no console errors", errors.length === 0, errors.slice(0, 8).join("\n"));
console.log("failed:", failed);
await b.close();
