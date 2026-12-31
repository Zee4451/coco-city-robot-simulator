// Procedural canvas textures and geometry helpers (no external assets).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash } from "./district";

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function makeRng(seed: number) {
  let s = seed;
  return () => hash(s++, seed * 0.37);
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, amp: number, rand: () => number) {
  for (let i = 0; i < n; i++) {
    const v = rand() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${rand() * amp})`;
    const s = 1 + rand() * 2.2;
    g.fillRect(rand() * w, rand() * h, s, s);
  }
}

export const groundTex = {
  asphalt: () => canvasTex(256, 256, (g, w, h) => {
    const rand = makeRng(11);
    g.fillStyle = "#4a4c50"; g.fillRect(0, 0, w, h); speckle(g, w, h, 9000, 0.16, rand);
    g.strokeStyle = "rgba(15,15,18,.35)";
    for (let k = 0; k < 3; k++) {
      g.beginPath(); let x = rand() * w, y = rand() * h; g.moveTo(x, y);
      for (let i = 0; i < 8; i++) { x += rand() * 30 - 8; y += rand() * 24 - 12; g.lineTo(x, y); }
      g.stroke();
    }
  }),
  concrete: () => canvasTex(256, 256, (g, w, h) => {
    const rand = makeRng(23);
    g.fillStyle = "#b9b6ae"; g.fillRect(0, 0, w, h); speckle(g, w, h, 5000, 0.09, rand);
    g.strokeStyle = "rgba(70,65,55,.45)"; g.lineWidth = 2;
    g.strokeRect(0, 0, w / 2, h / 2); g.strokeRect(w / 2, h / 2, w / 2, h / 2); g.strokeRect(0, 0, w, h);
  }),
  lot: () => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#9d9a93"; g.fillRect(0, 0, w, h); speckle(g, w, h, 7000, 0.12, makeRng(37));
  }),
  pavers: () => canvasTex(256, 256, (g, w, h) => {
    for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) {
      const r = hash(x, y);
      g.fillStyle = `hsl(${14 + r * 18},${22 + r * 14}%,${52 + hash(y, x) * 16}%)`;
      g.fillRect(x * 64 + (y % 2) * 32, y * 32, 62, 30);
    }
    speckle(g, w, h, 3000, 0.1, makeRng(53));
  }),
  grass: () => canvasTex(256, 256, (g, w, h) => {
    const rand = makeRng(71);
    g.fillStyle = "#54713a"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      g.strokeStyle = `hsl(${75 + rand() * 40},45%,${22 + rand() * 28}%)`;
      const x = rand() * w, y = rand() * h;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand() * 4 - 2, y - 3 - rand() * 4); g.stroke();
    }
  }),
};

/** Upper-floor facade atlas: 6 styles in a 3x2 grid, each 4 bays x 4 floors (12 m x 14 m), plus night emissive map */
export function facadeAtlas() {
  const rand = makeRng(101);
  const lit: [number, number, number, number][] = [];
  const drawStyle = (g: CanvasRenderingContext2D, style: number, ox: number, oy: number) => {
    const w = 512, h = 512;
    const base = ["#ece7dd", "#b5654a", "#8fa3ad", "#e8e0cd", "#f2f0ea", "#d8cfc4"][style];
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    if (style === 1) {
      for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 ? -8 : 0; x < w; x += 18) {
        g.fillStyle = `hsl(${10 + rand() * 10},${40 + rand() * 15}%,${36 + rand() * 16}%)`;
        g.fillRect(x, y, 16, 6);
      }
    } else speckle(g, w, h, 6000, 0.07, rand);
    for (let f = 0; f < 4; f++) {
      const y = f * 128;
      if (style !== 2) { g.fillStyle = "rgba(0,0,0,.13)"; g.fillRect(0, y + 122, w, 6); g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(0, y + 119, w, 3); }
      for (let b = 0; b < 4; b++) {
        const x = b * 128;
        let wx = x + 30, wy = y + 24, ww = 68, wh = 78;
        if (style === 2) { wx = x + 4; wy = y + 8; ww = 120; wh = 112; }
        if (style === 3) { wx = x + 38; wy = y + 16; ww = 52; wh = 92; g.fillStyle = "#c9bca0"; g.fillRect(x + 8, y, 12, 128); }
        if (style === 4) { wx = x + 20; wy = y + 20; ww = 88; wh = 88; }
        if (style === 5) { wx = x + 14; wy = y + 34; ww = 100; wh = 58; }
        g.fillStyle = style === 1 ? "#e9e2d4" : "#57534c"; g.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
        const gr = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
        gr.addColorStop(0, "#9fc2d6"); gr.addColorStop(0.45, "#3c5668"); gr.addColorStop(0.55, "#5d7c8f"); gr.addColorStop(1, "#22323f");
        g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
        if (rand() < 0.35) { g.fillStyle = `hsla(${rand() * 60 + 20},30%,80%,.75)`; g.fillRect(wx, wy, ww, wh * (0.2 + rand() * 0.5)); }
        g.fillStyle = "rgba(30,30,30,.7)"; g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
        g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(wx - 6, wy + wh + 4, ww + 12, 5);
        if (style === 4 && f % 2 === 0) {
          g.fillStyle = "#d9d6ce"; g.fillRect(x + 10, y + 104, 108, 8);
          g.fillStyle = "#3b3b3b"; for (let i = 0; i < 14; i++) g.fillRect(x + 12 + i * 8, y + 76, 2, 28);
          g.fillRect(x + 10, y + 74, 108, 4);
        }
        if (rand() < 0.38) lit.push([wx + ox, wy + oy, ww, wh]);
        if (rand() < 0.08) { g.fillStyle = "#c8c8c4"; g.fillRect(wx + 12, wy + wh - 4, 34, 18); }
      }
    }
  };
  const map = canvasTex(1536, 1024, (g) => {
    for (let s = 0; s < 6; s++) {
      const ox = (s % 3) * 512, oy = Math.floor(s / 3) * 512;
      g.save(); g.translate(ox, oy); g.beginPath(); g.rect(0, 0, 512, 512); g.clip();
      drawStyle(g, s, ox, oy);
      g.restore();
    }
  });
  const emissive = canvasTex(1536, 1024, (g, w, h) => {
    const erand = makeRng(131);
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    for (const [x, y, ww, wh] of lit) {
      g.fillStyle = erand() < 0.75 ? "#ffcf7d" : "#bcd8ff";
      g.globalAlpha = 0.45 + erand() * 0.55;
      g.fillRect(x, y, ww, wh);
    }
  });
  return { map, emissive };
}

/** Ground floor storefront atlas: 8 distinct bays (24 m x 4 m) */
export function storefront() {
  const glow: [number, number, number, number, string][] = [];
  const map = canvasTex(2048, 256, (g, w, h) => {
    g.fillStyle = "#d9d4ca"; g.fillRect(0, 0, w, h);
    const trims = ["#2f3a35", "#5a2e2a", "#22262c", "#d8d2c4", "#1f4f5c", "#8a5a33", "#ece6da", "#3b2f4a"];
    const lamps = ["#ffd9a0", "#ffe9c4", "#c9e4ff", "#ffb979"];
    for (let b = 0; b < 8; b++) {
      const x = b * 256;
      const glass = (gx: number, gy: number, gw: number, gh: number) => {
        const gr = g.createLinearGradient(gx, gy, gx + gw, gy + gh);
        gr.addColorStop(0, "#54788c"); gr.addColorStop(0.5, "#1f2c35"); gr.addColorStop(1, "#44606e");
        g.fillStyle = gr; g.fillRect(gx, gy, gw, gh);
        glow.push([gx, gy, gw, gh, lamps[b % 4]]);
        g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.moveTo(gx + gw * 0.1, gy); g.lineTo(gx + gw * 0.4, gy); g.lineTo(gx + gw * 0.1, gy + gh); g.lineTo(gx, gy + gh); g.fill();
      };
      g.fillStyle = trims[b]; g.fillRect(x + 8, 46, 240, 210);
      if (b === 0) { // bakery: arched windows
        for (const o of [26, 134]) { glass(x + o, 110, 96, 120); g.fillStyle = "#54788c"; g.beginPath(); g.arc(x + o + 48, 110, 48, Math.PI, 0); g.fill(); }
      } else if (b === 1) { // bistro: many small panes
        glass(x + 20, 72, 150, 160); glass(x + 182, 72, 54, 184);
        g.fillStyle = trims[b]; for (let k = 1; k < 5; k++) g.fillRect(x + 20 + k * 30, 72, 4, 160); g.fillRect(x + 20, 140, 150, 5);
      } else if (b === 2) { // gallery: one wide pane
        glass(x + 18, 70, 220, 176); g.fillStyle = "#e9e4d8"; g.fillRect(x + 42, 110, 56, 70); g.fillStyle = "#c4553d"; g.fillRect(x + 50, 118, 40, 54);
      } else if (b === 3) { // recessed entrance
        glass(x + 18, 84, 66, 150); glass(x + 172, 84, 66, 150); g.fillStyle = "#3a2b1f"; g.fillRect(x + 94, 80, 68, 176); glass(x + 102, 90, 52, 100);
      } else if (b === 4) { // surf shop
        glass(x + 20, 76, 216, 160); ["#f2c14e", "#e3268f", "#49c6c0", "#f4f1ea"].forEach((c, k) => { g.fillStyle = c; g.beginPath(); g.ellipse(x + 50 + k * 38, 170, 11, 58, 0.06 * k, 0, 7); g.fill(); });
      } else if (b === 5) { // roll-up counter window
        glass(x + 20, 80, 150, 100); g.fillStyle = "#c9a26b"; g.fillRect(x + 14, 180, 164, 14); glass(x + 186, 76, 50, 180);
        g.fillStyle = "#222"; g.fillRect(x + 28, 92, 70, 48); g.fillStyle = "#eee"; for (let k = 0; k < 4; k++) g.fillRect(x + 34, 100 + k * 10, 40 + (k % 2) * 14, 3);
      } else if (b === 6) { // bookshop shelves
        glass(x + 18, 72, 154, 166); glass(x + 182, 72, 56, 184);
        for (let r = 0; r < 3; r++) for (let k = 0; k < 22; k++) { g.fillStyle = `hsl(${(k * 47 + r * 90) % 360},35%,52%)`; g.fillRect(x + 26 + k * 6.4, 130 + r * 34 - (k % 3) * 4, 5, 24 + (k % 3) * 4); }
      } else { // tiled base with round window
        g.fillStyle = "#7fa7a0"; for (let k = 0; k < 24; k++) for (let r = 0; r < 3; r++) g.fillRect(x + 12 + k * 9.6, 214 + r * 13, 8, 11);
        glass(x + 30, 80, 118, 124); glass(x + 172, 80, 60, 176);
      }
      if (b === 0 || b === 3) for (let i = 0; i < 6; i++) { g.fillStyle = `hsl(${20 + i * 14},50%,55%)`; g.fillRect(x + 30 + i * 11, 206, 9, 14); }
      g.fillStyle = "#c8b27a"; g.fillRect(x + 196, 168, 4, 22);
      g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(x, 0, 7, 256); g.fillRect(x + 8, 46, 240, 6);
    }
    speckle(g, w, h, 6000, 0.08, makeRng(157));
  });
  const emissive = canvasTex(2048, 256, (g, w, h) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.75;
    for (const [x, y, gw, gh, c] of glow) { g.fillStyle = c; g.fillRect(x, y, gw, gh); }
  });
  return { map, emissive };
}

export function signTex(text: string, bg: string, fg = "#fff", sub?: string) {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle";
    let size = 62;
    do { g.font = `800 ${size}px system-ui, sans-serif`; size -= 3; } while (g.measureText(text).width > w - 40 && size > 18);
    g.fillText(text, w / 2, sub ? h * 0.4 : h / 2);
    if (sub) { g.font = "600 24px system-ui, sans-serif"; g.fillText(sub, w / 2, h * 0.76); }
  }, false);
}

/** Primitive -> coloured, positioned, non-indexed geometry ready for merging */
export function part(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  g.translate(x, y, z);
  const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute("uv");
  return g;
}
export const merge = (parts: THREE.BufferGeometry[]) => {
  const m = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return m;
};
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt: number, rb: number, h: number, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s);

/** soft radial contact shadow, used to ground moving objects */
export function blobMaterial() {
  const map = canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 4, 32, 32, 31);
    r.addColorStop(0, "rgba(0,0,0,.55)"); r.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  }, false);
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
}
export const blobGeometry = (w: number, d: number) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
