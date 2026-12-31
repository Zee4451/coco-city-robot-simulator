// Renders showcase views for visual inspection: node tests/shots.mjs (after npm run build)
import { chromium } from "playwright";
import path from "node:path";
const out = process.env.SHOTS || "/tmp/shots";
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage();
p.setDefaultTimeout(150000);
p.on("pageerror", (e) => console.log("pageerror", e.message));
await p.addInitScript((q) => localStorage.setItem("cococity.settings.v1", JSON.stringify({ quality: q, perf: false })), process.env.Q || "medium");
await p.goto("file://" + path.resolve("dist/index.html"));
await p.getByRole("button", { name: "▶ Play" }).waitFor();
await p.waitForTimeout(3000);
await p.screenshot({ path: out + "/s0.png" });
await p.getByRole("button", { name: /Free Roam/ }).click();
const views = JSON.parse(process.env.VIEWS);
let i = 1;
for (const v of views) {
  const info = await p.evaluate((v) => {
    const e = window.coco;
    e.headless = true;
    let x = v.x, z = v.z, yaw = v.yaw ?? 0;
    if (v.plaza) { const pts = e.places.restaurants; const r = pts[v.plaza]; x = r.x; z = r.z; }
    e.setEnvironment(v.time, v.weather);
    e.robot.reset(x, z, yaw);
    for (let k = 0; k < 40; k++) e.city.update(x, z, 3);
    e.advance(v.wait ?? 8);
    e.robot.reset(x, z, yaw);
    e.advance(0.6);
    e.camMode = v.cam ?? 0;
    e.input.zoom = v.zoom ?? 1;
    e.input.orbitPitch = v.pitch ?? 0;
    e.headless = false;
    return { x, z };
  }, v);
  await p.waitForTimeout(8000);
  const perf = await p.evaluate(() => { const r = window.coco.renderer.info.render; return [r.calls, r.triangles, window.coco.city.loaded]; });
  console.log(i, JSON.stringify(info), "calls/tris/chunks", perf.join(" "));
  await p.screenshot({ path: out + `/s${i++}.png` });
  await p.evaluate(() => (window.coco.headless = true));
}
const fs = await import("node:fs");
const html = "<body style='margin:0;display:flex;flex-wrap:wrap;width:1920px'>" + Array.from({ length: views.length + 1 }, (_, k) => `<img src='data:image/png;base64,${fs.readFileSync(out + `/s${k}.png`).toString("base64")}' style='width:960px;height:540px'>`).join("") + "</body>";
const q = await b.newPage({ viewport: { width: 1920, height: 540 * Math.ceil((views.length + 1) / 2) } });
await q.setContent(html);
await q.screenshot({ path: out + "/sheet.jpg", quality: 80 });
await b.close();
