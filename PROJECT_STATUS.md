# Coco City: Delivery Robot Simulator – Project Status

## Run
```
npm install
npm run dev        # development server
npm run build      # static output: dist/index.html (single self-contained file)
node scripts/import-osm.mjs     # optional: regenerate src/data/district.json
```
Tests (Playwright, run after a build; install once with `npx playwright install chromium`):
`node tests/e2e.mjs`, `node tests/modes.mjs`, `node tests/autonomy.mjs`, `node tests/soak.mjs`, `tests/shots.mjs` (needs `VIEWS` JSON).

## Architecture
| Folder | Contents |
| --- | --- |
| `src/world` | district data, surface raster, chunk-streamed city, props, textures, sky/weather |
| `src/robot` | Coco 2 style model, suspension + skid-steer physics, battery, sensors, autonomy |
| `src/nav` | A* (Web Worker) |
| `src/agents` | traffic, signals, pedestrians |
| `src/gameplay` | delivery locations, missions, challenges |
| `src/engine` | simulation loop, input, audio, settings/save, UI store |
| `src/ui` | menu, HUD, operations dashboard, map, settings |

## Milestones
Phases 1–8 have a working implementation: driving, robot simulation, real-data district, living city, delivery loop,
robotics/autonomy, operations dashboard, weather/day-night/audio/save.

## Verified (headless Chromium, software WebGL)
- Load, menu, WASD, camera switch, full delivery (autonomous legs), dashboard, map, pause, save across reload.
- Challenge setups, replanning around blockages, assisted auto-brake, wall collision, kerb mounting, charging/swap.
- Autonomy reliability: 20/20 random trips arrived (avg 2.0 m/s including signal waits).
- Soak: 200 simulated s with no long-stopped or overlapping vehicles (Low profile).

## Performance
- Measured scene load: Low ≈ 230–500 draw calls / 180–300k triangles; Medium ≈ 430–600 / 400k. JS heap ≈ 70 MB (Low).
- Real-GPU frame rate has **not** been measured: the test environment only has a software renderer.
  Use F3 on the target laptop. Integrated Intel UHD/HD GPUs start on Low automatically.

## Data accuracy
Street centre lines, building footprints, plazas, crossings, signal and business locations come from OpenStreetMap;
elevation from USGS NED 10 m (opentopodata). The frame is rotated to align with the street grid (GPS stays true).
Road widths, most building heights, sidewalks, facades, storefronts, furniture, traffic and people are estimated or
procedural. Geographic accuracy has not been independently verified; this is not a survey-accurate reconstruction.
Map data © OpenStreetMap contributors, ODbL 1.0.

## Known issues / not implemented
- WebGPU path is not implemented (WebGL2 only; presence is only reported).
- Single 720 m district (Downtown Santa Monica). Venice Beach is not included.
- Characters and vehicles are stylised low-poly, animated procedurally.
- Traffic has no lane changes or turn signals; vehicles can clip corners at tight turns.
- Sensors are game simulations; "cameras" are scene cameras and connectivity is simulated.
- Ambient occlusion only on Ultra; snow is visual plus reduced traction.
- Gamepad support is coded against the standard mapping but not tested with hardware. Audio is not tested by ear.
- No service worker: offline play works after the single HTML file has loaded.

## Next tasks
1. Profile on the target laptop and tune Low/Medium.
2. glTF character/vehicle assets and a higher-detail robot.
3. Second district with on-demand data tiles.
4. Turn lanes, protected turns and pedestrian signal heads.
