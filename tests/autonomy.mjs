// Reliability of autonomous navigation across random restaurant/customer trips.
import { chromium } from "playwright";
import path from "node:path";
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage();
p.setDefaultTimeout(400000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.addInitScript(() => localStorage.setItem("cococity.settings.v1", JSON.stringify({ quality: "low" })));
await p.goto("file://" + path.resolve("dist/index.html"));
await p.getByRole("button", { name: "▶ Play" }).waitFor();
const res = await p.evaluate(async (N) => {
  const e = window.coco; e.headless = true; e.start("free");
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const all = [...e.places.restaurants, ...e.places.customers];
  const trips = [];
  let from = e.hub;
  for (let i = 0; i < N; i++) {
    const near = all.filter((q) => { const d = Math.hypot(q.x - from.x, q.z - from.z); return d > 60 && d < 220; });
    const to = near[Math.floor(rnd() * near.length)] ?? all[0];
    e.battery.level = 1;
    e.setDriveMode("manual"); e.autonomy.clear();
    e.navigateTo(to.x, to.z);
    await new Promise((r) => setTimeout(r, 250));
    const len = e.autonomy.remaining, t0 = e.simTime;
    e.setDriveMode("autonomous");
    await new Promise((r) => setTimeout(r, 250));
    let st = "";
    for (let k = 0; k < 250; k++) {
      e.advance(2); await new Promise((r) => setTimeout(r, 4));
      st = e.autonomy.state;
      if (st === "arrived" || st === "assistance required") break;
    }
    const left = Math.hypot(e.robot.pos.x - to.x, e.robot.pos.z - to.z);
    trips.push({ st, len: Math.round(len), sec: Math.round(e.simTime - t0), left: +left.toFixed(1), rr: e.autonomy.reroutes, at: [Math.round(e.robot.pos.x), Math.round(e.robot.pos.z)] });
    from = to;
    if (st !== "arrived") e.robot.reset(to.x, to.z, 0);
  }
  return trips;
}, Number(process.env.N || 20));
for (const t of res) console.log(JSON.stringify(t));
const ok = res.filter((t) => t.st === "arrived");
console.log(`arrived ${ok.length}/${res.length}, avg speed ${(ok.reduce((a, t) => a + t.len, 0) / ok.reduce((a, t) => a + t.sec, 0)).toFixed(2)} m/s`, errors.slice(0, 3));
await b.close();
