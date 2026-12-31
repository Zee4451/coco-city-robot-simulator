import { chromium } from "playwright";
import path from "node:path";
const out = process.env.SHOTS || "/tmp/shots";
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.type() + ": " + m.text().slice(0, 300)); });
p.on("pageerror", (e) => errors.push("pageerror: " + e.message + "\n" + (e.stack || "").slice(0, 500)));
await p.addInitScript(() => localStorage.setItem("cococity.settings.v1", JSON.stringify({ quality: "medium", renderScale: 1, perf: true })));
const t0 = Date.now();
await p.goto("file://" + path.resolve("dist/index.html"));
try { await p.getByRole("button", { name: "▶ Play" }).waitFor({ timeout: 90000 }); console.log("menu in", (Date.now() - t0) / 1000, "s"); }
catch { console.log("menu did not appear", await p.locator("body").innerText()); }
await p.waitForTimeout(5000);
await p.screenshot({ path: out + "/menu.png" });
await p.getByRole("button", { name: /Free Roam/ }).click().catch((e) => console.log(e.message));
await p.waitForTimeout(3000);
await p.screenshot({ path: out + "/start.png" });
const state = () => p.evaluate(() => { const e = window.coco; return { x: +e.robot.pos.x.toFixed(2), y: +e.robot.pos.y.toFixed(2), z: +e.robot.pos.z.toFixed(2), yaw: +e.robot.yaw.toFixed(2), v: +e.robot.speed.toFixed(2), g: e.robot.grounded, hub: e.hub, sim: +e.simTime.toFixed(1), rest: e.places.restaurants.length, cust: e.places.customers.length }; });
console.log("start", await state());
const hold = async (k, sec) => { const s0 = await p.evaluate(() => window.coco.simTime); await p.keyboard.down(k); await p.waitForFunction((t) => window.coco.simTime > t, s0 + sec, { timeout: 90000 }); await p.keyboard.up(k); };
await hold("KeyW", 2); console.log("after W", await state());
await hold("KeyA", 1); console.log("after A", await state());
await hold("KeyS", 1.5); console.log("after S", await state());
await p.screenshot({ path: out + "/drive.png" });
console.log("perf", await p.evaluate(() => { const t = document.body.innerText.match(/FPS[\s\S]{0,160}/); return t && t[0]; }));
await b.close();
console.log(errors.slice(0, 15).join("\n"));
