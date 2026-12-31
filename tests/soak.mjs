// Simulation soak test + per-profile render statistics.
import { chromium } from "playwright";
import path from "node:path";
const out = process.env.SHOTS || "/tmp/shots";
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const q of ["low", "medium"]) {
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  p.setDefaultTimeout(200000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript((q) => localStorage.setItem("cococity.settings.v1", JSON.stringify({ quality: q })), q);
  await p.goto("file://" + path.resolve("dist/index.html"));
  await p.getByRole("button", { name: "▶ Play" }).waitFor();
  if (q === "low") {
    const soak = await p.evaluate(async () => {
      const e = window.coco; e.headless = true; e.start("free");
      const t0 = performance.now();
      let worst = 0, overlaps = 0;
      for (let i = 0; i < 40; i++) {
        e.advance(5); await new Promise((r) => setTimeout(r, 20));
        const v = e.traffic.vehicles;
        worst = Math.max(worst, v.filter((c) => c.stopped > 25).length);
        overlaps += v.filter((a, i) => v.some((c, j) => j > i && Math.hypot(a.x - c.x, a.z - c.z) < 1.2)).length;
      }
      const act = e.peds.peds.filter((p) => p.active);
      return { simSeconds: 200, wallMs: Math.round(performance.now() - t0), cars: e.traffic.vehicles.length, longStopped: worst, overlapsPerSample: overlaps / 40, moving: e.traffic.vehicles.filter((c) => c.v > 1).length, peds: act.length, pedsWalking: act.filter((p) => p.speed > 0.2).length };
    });
    console.log("soak", JSON.stringify(soak));
  }
  await p.evaluate((q) => { const e = window.coco; e.start("free"); e.headless = true; e.setEnvironment("afternoon", q === "low" ? "clear" : "snow"); e.robot.reset(-22, 40, 0); for (let k = 0; k < 40; k++) e.city.update(-22, 40, 3); e.advance(6); e.headless = false; }, q);
  await p.waitForTimeout(9000);
  console.log(q, "stats", await p.evaluate(() => { const e = window.coco, r = e.renderer.info; return JSON.stringify({ calls: r.render.calls, tris: r.render.triangles, geometries: r.memory.geometries, textures: r.memory.textures, chunks: e.city.loaded, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null }); }));
  await p.screenshot({ path: out + `/q-${q}.png` });
  console.log(q, "errors", errors.slice(0, 4).join("\n") || "none");
  await p.close();
}
await b.close();
