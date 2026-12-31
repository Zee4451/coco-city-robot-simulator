// Geographic import pipeline: OpenStreetMap + USGS NED elevation -> src/data/district.json
// Usage: node scripts/import-osm.mjs   (downloads OSM if data-src/osm.json is missing)
// Map data (c) OpenStreetMap contributors, ODbL 1.0. Elevation: USGS NED 10 m via opentopodata.org.
import fs from 'node:fs';

const LAT0 = 34.016, LON0 = -118.4952;
const HALF = 360; // half size of playable square, metres
const BBOX = [LON0 - 0.0061, LAT0 - 0.0051, LON0 + 0.0061, LAT0 + 0.0051];
const M_LAT = 110950, M_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180);

if (!fs.existsSync('data-src/osm.json')) {
  fs.mkdirSync('data-src', { recursive: true });
  const r = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${BBOX.map((v) => v.toFixed(5))}`);
  if (!r.ok) throw new Error('OSM download failed ' + r.status);
  fs.writeFileSync('data-src/osm.json', await r.text());
}
const osm = JSON.parse(fs.readFileSync('data-src/osm.json'));
const nodes = new Map(), ways = new Map();
for (const e of osm.elements) {
  if (e.type === 'node') nodes.set(e.id, e);
  if (e.type === 'way') ways.set(e.id, e);
}
const enu = (n) => [(n.lon - LON0) * M_LON, (LAT0 - n.lat) * M_LAT];

// Dominant street-grid bearing (length weighted, modulo 90 deg)
const DRIVE = { primary: 13, secondary: 12, tertiary: 11, residential: 9, unclassified: 9, trunk: 14 };
let sx = 0, sy = 0;
for (const w of ways.values()) {
  if (!DRIVE[w.tags?.highway]) continue;
  for (let i = 1; i < w.nodes.length; i++) {
    const a = enu(nodes.get(w.nodes[i - 1])), b = enu(nodes.get(w.nodes[i]));
    const d = [b[0] - a[0], b[1] - a[1]], len = Math.hypot(...d), ang = Math.atan2(d[1], d[0]) * 4;
    sx += Math.cos(ang) * len; sy += Math.sin(ang) * len;
  }
}
const theta = Math.atan2(sy, sx) / 4;
const C = Math.cos(theta), S = Math.sin(theta);
const toWorld = (n) => { const [e, s] = enu(n); return [e * C + s * S, -e * S + s * C]; };
const r1 = (v) => Math.round(v * 10) / 10;
const pts = (ids) => ids.flatMap((id) => toWorld(nodes.get(id)).map(r1));
const inside = (arr, m = 30) => { for (let i = 0; i < arr.length; i += 2) if (Math.abs(arr[i]) < HALF + m && Math.abs(arr[i + 1]) < HALF + m) return true; return false; };

const out = { origin: { lat: LAT0, lon: LON0 }, theta, half: HALF, roads: [], paths: [], crossings: [], plazas: [], parks: [], parking: [], buildings: [], pois: [], trees: [], signals: [], busStops: [], crossingNodes: [] };

const addArea = (w, t) => {
  const p = pts(w.nodes);
  if (!inside(p)) return;
  if (t.building && t.building !== 'roof') {
    let h = parseFloat(t.height);
    if (!h && t['building:levels']) h = parseFloat(t['building:levels']) * 3.6 + 0.6;
    out.buildings.push({ p, h: h ? r1(h) : 0, n: t.name, a: t['addr:housenumber'] ? `${t['addr:housenumber']} ${t['addr:street'] || ''}`.trim() : undefined, k: t.amenity || t.shop || (t.building !== 'yes' ? t.building : undefined) });
  } else if (t.leisure === 'park' || t.leisure === 'garden' || t.landuse === 'grass') out.parks.push(p);
  else if (t.amenity === 'parking' && t.parking !== 'underground' && !t.building) out.parking.push(p);
  else if (t.highway === 'pedestrian' && (t.area === 'yes' || w.nodes[0] === w.nodes.at(-1))) out.plazas.push({ area: p });
};

for (const w of ways.values()) {
  const t = w.tags || {};
  if (t.tunnel === 'yes' || t.location === 'underground' || Number(t.layer) < 0) continue;
  const hw = t.highway;
  if (t.building || t.leisure || t.landuse === 'grass' || t.amenity === 'parking' || (hw === 'pedestrian' && (t.area === 'yes' || w.nodes[0] === w.nodes.at(-1)))) { addArea(w, t); continue; }
  if (!hw) continue;
  const p = pts(w.nodes);
  if (!inside(p)) continue;
  if (DRIVE[hw]) {
    const lanes = parseInt(t.lanes) || (hw === 'residential' ? 2 : 3);
    const width = parseFloat(t.width) || Math.min(20, Math.max(DRIVE[hw] - 2, lanes * 3.2 + 1.6));
    out.roads.push({ t: hw, w: r1(width), ow: t.oneway === 'yes' ? 1 : 0, lanes, n: t.name, ids: w.nodes, p });
  } else if (hw === 'service') out.paths.push({ t: 'service', w: t.service === 'alley' ? 4.6 : 4, p });
  else if (hw === 'pedestrian') out.plazas.push({ line: p, w: parseFloat(t.width) || 18, n: t.name });
  else if (hw === 'footway' || hw === 'path' || hw === 'cycleway' || hw === 'steps') {
    if (t.footway === 'crossing' || t.cycleway === 'crossing') out.crossings.push({ p });
    else out.paths.push({ t: 'foot', w: parseFloat(t.width) || (t.footway === 'sidewalk' ? 3 : 2.4), p });
  }
}
// Multipolygon building relations: keep outer rings
for (const r of osm.elements) {
  if (r.type !== 'relation' || !r.tags?.building) continue;
  for (const m of r.members) {
    const w = m.type === 'way' && m.role === 'outer' && ways.get(m.ref);
    if (w && w.nodes[0] === w.nodes.at(-1)) addArea(w, { ...r.tags });
  }
}
const poiKinds = ['restaurant', 'cafe', 'fast_food', 'ice_cream', 'bar', 'pub', 'bank', 'cinema'];
for (const n of nodes.values()) {
  const t = n.tags;
  if (!t) continue;
  const p = toWorld(n).map(r1);
  if (!inside(p, 0)) continue;
  if (t.name && (poiKinds.includes(t.amenity) || t.shop)) out.pois.push({ x: p[0], z: p[1], n: t.name, k: t.amenity || 'shop', c: t.cuisine || t.shop });
  if (t.natural === 'tree') out.trees.push(...p);
  if (t.highway === 'traffic_signals') out.signals.push(...p);
  if (t.highway === 'bus_stop') out.busStops.push(...p);
  if (t.highway === 'crossing') out.crossingNodes.push({ x: p[0], z: p[1], id: n.id });
}

// Elevation grid over the playable square (real NED 10 m samples)
const N = 13;
const locs = [];
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = -HALF - 40 + (i / (N - 1)) * (HALF + 40) * 2, z = -HALF - 40 + (j / (N - 1)) * (HALF + 40) * 2;
  const e = x * C - z * S, s = x * S + z * C;
  locs.push(`${(LAT0 - s / M_LAT).toFixed(6)},${(LON0 + e / M_LON).toFixed(6)}`);
}
let elev = [];
try {
  for (let k = 0; k < locs.length; k += 100) {
    const r = await fetch('https://api.opentopodata.org/v1/ned10m?locations=' + locs.slice(k, k + 100).join('|'));
    const j = await r.json();
    elev.push(...j.results.map((v) => v.elevation));
    await new Promise((res) => setTimeout(res, 1200));
  }
} catch (e) {
  console.warn('Elevation unavailable, using flat terrain', e.message);
  elev = locs.map(() => 0);
}
const valid = elev.filter(Number.isFinite);
const min = valid.length ? Math.min(...valid) : 0;
out.elev = { n: N, extent: HALF + 40, base: r1(min), v: elev.map((v) => r1((Number.isFinite(v) ? v : min) - min)) };
fs.mkdirSync('src/data', { recursive: true });
fs.writeFileSync('src/data/district.json', JSON.stringify(out));
console.log('theta(deg)', ((theta * 180) / Math.PI).toFixed(2), 'elev range', Math.max(...out.elev.v));
for (const [k, v] of Object.entries(out)) if (Array.isArray(v)) console.log(k, v.length);
console.log('bytes', fs.statSync('src/data/district.json').size);
