// Cached procedural painted PBR/cartoon texture library for Coco Smash Kart v4.
// Gives every wall, barrier, brick, plank, cliff, magma river, ice sheet, and muzzle flash
// rich hand-painted surface detail with zero external downloads.
import * as THREE from "three";

export interface ArenaTextures {
  stoneBrick: THREE.CanvasTexture;
  mossyStone: THREE.CanvasTexture;
  woodPlank: THREE.CanvasTexture;
  darkWood: THREE.CanvasTexture;
  sandstone: THREE.CanvasTexture;
  steelPlate: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  magma: THREE.CanvasTexture;
  snowDrift: THREE.CanvasTexture;
  crackedIce: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  marble: THREE.CanvasTexture;
  ocean: THREE.CanvasTexture;
  tireTread: THREE.CanvasTexture;
  checker: THREE.CanvasTexture;
  pinkStripe: THREE.CanvasTexture;
  starburst: THREE.CanvasTexture;
  glowSoft: THREE.CanvasTexture;
  flamePlume: THREE.CanvasTexture;
  dispose: () => void;
}

function makeTex(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat = 1,
  srgb = true,
): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, count: number, color: string, size = 3, seed = 1) {
  g.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const rx = Math.sin(i * 12.9898 + seed) * 43758.5453;
    const ry = Math.sin(i * 78.233 + seed * 2.1) * 43758.5453;
    const x = (rx - Math.floor(rx)) * w;
    const y = (ry - Math.floor(ry)) * h;
    g.fillRect(x, y, size, size);
  }
}

export function createArenaTextures(): ArenaTextures {
  const all: THREE.CanvasTexture[] = [];
  const reg = (t: THREE.CanvasTexture) => { all.push(t); return t; };

  const stoneBrick = reg(makeTex(256, 256, (g, w, h) => {
    g.fillStyle = "#5b5550";
    g.fillRect(0, 0, w, h);
    const rows = 8;
    const rh = h / rows;
    const bw = 64;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 === 0 ? 0 : bw / 2;
      for (let x = -bw; x < w + bw; x += bw) {
        const shade = ((r * 7 + x) & 3) * 9;
        g.fillStyle = `rgb(${132 + shade},${126 + shade},${118 + shade})`;
        g.fillRect(x + off + 3, r * rh + 3, bw - 6, rh - 6);
        // top highlight + bottom bevel shadow
        g.fillStyle = "rgba(255,255,255,0.22)";
        g.fillRect(x + off + 3, r * rh + 3, bw - 6, 4);
        g.fillStyle = "rgba(0,0,0,0.22)";
        g.fillRect(x + off + 3, (r + 1) * rh - 7, bw - 6, 4);
      }
    }
    speckle(g, w, h, 220, "rgba(0,0,0,0.08)", 3, 1);
  }));

  const mossyStone = reg(makeTex(256, 256, (g, w, h) => {
    g.fillStyle = "#2b303c";
    g.fillRect(0, 0, w, h);
    const rows = 6;
    const rh = h / rows;
    const bw = 85;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 === 0 ? 0 : bw / 2;
      for (let x = -bw; x < w + bw; x += bw) {
        const v = ((r * 13 + x) & 7) * 5;
        g.fillStyle = `rgb(${78 + v},${88 + v},${106 + v})`;
        g.fillRect(x + off + 3, r * rh + 3, bw - 6, rh - 6);
        g.fillStyle = "rgba(255,255,255,0.12)";
        g.fillRect(x + off + 3, r * rh + 3, bw - 6, 4);
      }
    }
    speckle(g, w, h, 180, "rgba(74,222,128,0.22)", 5, 4);
    speckle(g, w, h, 180, "rgba(0,0,0,0.16)", 3, 7);
  }));

  const woodPlank = reg(makeTex(256, 256, (g, w, h) => {
    g.fillStyle = "#5c3416";
    g.fillRect(0, 0, w, h);
    const rows = 6;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const v = (r % 3) * 14;
      g.fillStyle = `rgb(${156 + v},${98 + Math.round(v * 0.65)},${42 + Math.round(v * 0.35)})`;
      g.fillRect(0, r * rh + 2, w, rh - 4);
      // wood grain lines
      g.strokeStyle = "rgba(62,30,10,0.26)";
      g.lineWidth = 2;
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        const yy = r * rh + 8 + k * 9;
        g.moveTo(0, yy);
        g.bezierCurveTo(80, yy + (k % 2 ? 4 : -4), 170, yy + (k % 2 ? -3 : 3), w, yy);
        g.stroke();
      }
      // plank seam & nails
      const jx = (r * 97 + 44) % w;
      g.fillStyle = "#45240c";
      g.fillRect(jx, r * rh, 3, rh);
      g.fillStyle = "#2b1c12";
      g.beginPath(); g.arc((jx + 10) % w, r * rh + 12, 3, 0, 7); g.fill();
      g.beginPath(); g.arc((jx + 10) % w, (r + 1) * rh - 12, 3, 0, 7); g.fill();
    }
  }));

  const darkWood = reg(makeTex(256, 256, (g, w, h) => {
    g.fillStyle = "#3c200d";
    g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) {
      g.fillStyle = r % 2 === 0 ? "#5a3216" : "#4b2912";
      g.fillRect(0, r * 32 + 2, w, 28);
    }
    speckle(g, w, h, 180, "rgba(0,0,0,0.22)", 4, 9);
  }));

  const sandstone = reg(makeTex(256, 256, (g, w, h) => {
    const bands = ["#e8ab54", "#dc8c3c", "#f2c374", "#c86c30", "#ebb260", "#d47c34"];
    const bh = h / bands.length;
    bands.forEach((col, i) => {
      g.fillStyle = col;
      g.fillRect(0, i * bh, w, bh + 1);
      g.fillStyle = "rgba(255,255,255,0.16)";
      g.fillRect(0, i * bh, w, 4);
      g.fillStyle = "rgba(95,38,10,0.18)";
      g.fillRect(0, (i + 1) * bh - 5, w, 5);
    });
    speckle(g, w, h, 260, "rgba(110,50,15,0.12)", 3, 2);
    speckle(g, w, h, 180, "rgba(255,244,214,0.16)", 3, 5);
  }));

  const steelPlate = reg(makeTex(256, 256, (g, w, h) => {
    g.fillStyle = "#526072";
    g.fillRect(0, 0, w, h);
    const sz = 128;
    for (let y = 0; y < h; y += sz) {
      for (let x = 0; x < w; x += sz) {
        g.fillStyle = ((x + y) / sz) % 2 === 0 ? "#66768c" : "#5a697d";
        g.fillRect(x + 3, y + 3, sz - 6, sz - 6);
        g.strokeStyle = "#334155";
        g.lineWidth = 4;
        g.strokeRect(x + 2, y + 2, sz - 4, sz - 4);
        // subtle diagonal brushed sheen
        g.fillStyle = "rgba(255,255,255,0.1)";
        g.fillRect(x + 6, y + 6, sz - 12, 10);
        // rivets in 4 corners
        g.fillStyle = "#94a3b8";
        for (const rx of [14, sz - 14]) for (const ry of [14, sz - 14]) {
          g.beginPath(); g.arc(x + rx, y + ry, 4.5, 0, 7); g.fill();
          g.fillStyle = "#1e293b";
          g.beginPath(); g.arc(x + rx + 1, y + ry + 1, 2, 0, 7); g.fill();
          g.fillStyle = "#94a3b8";
        }
      }
    }
    speckle(g, w, h, 180, "rgba(0,0,0,0.08)", 2, 11);
  }));

  const hazardStripe = reg(makeTex(256, 64, (g, w, h) => {
    g.fillStyle = "#facc15";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#111827";
    for (let x = -64; x < w + 64; x += 64) {
      g.beginPath();
      g.moveTo(x, h); g.lineTo(x + 28, h); g.lineTo(x + 60, 0); g.lineTo(x + 32, 0);
      g.closePath(); g.fill();
    }
  }));

  const magma = reg(makeTex(256, 256, (g, w, h) => {
    g.fillStyle = "#ff4d00";
    g.fillRect(0, 0, w, h);
    const gr = g.createRadialGradient(128, 128, 10, 128, 128, 180);
    gr.addColorStop(0, "#fff066");
    gr.addColorStop(0.45, "#ff7a00");
    gr.addColorStop(1, "#cc1f00");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    // cooled dark volcanic crust plates cracking over glowing lava!
    g.fillStyle = "#2b1614";
    for (let i = 0; i < 18; i++) {
      const cx = ((i * 73) % 256);
      const cy = ((i * 119 + 40) % 256);
      const rw = 20 + (i % 4) * 10;
      const rh = 16 + (i % 3) * 8;
      g.beginPath();
      g.ellipse(cx, cy, rw, rh, i * 0.7, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#ffd166";
      g.lineWidth = 3;
      g.stroke();
    }
    speckle(g, w, h, 90, "rgba(255,245,157,0.65)", 4, 15);
  }));

  const snowDrift = reg(makeTex(256, 256, (g, w, h) => {
    g.fillStyle = "#eaf6ff";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 10; i++) {
      g.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.6)" : "rgba(186,230,253,0.45)";
      g.beginPath();
      g.ellipse((i * 59) % w, (i * 83) % h, 52, 22, 0.25, 0, 7);
      g.fill();
    }
    speckle(g, w, h, 160, "rgba(255,255,255,0.9)", 2, 18);
  }));

  const crackedIce = reg(makeTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, "#7dd3fc");
    gr.addColorStop(0.5, "#38bdf8");
    gr.addColorStop(1, "#bae6fd");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(255,255,255,0.78)";
    g.lineWidth = 3;
    const cracks: [number, number, number, number][] = [
      [10, 40, 120, 110], [120, 110, 240, 60], [120, 110, 165, 230],
      [40, 190, 125, 160], [160, 25, 220, 160],
    ];
    for (const [x0, y0, x1, y1] of cracks) {
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    }
    g.fillStyle = "rgba(255,255,255,0.22)";
    g.fillRect(0, 24, w, 22);
    g.fillRect(0, 148, w, 16);
  }));

  const grass = reg(makeTex(256, 256, (g, w, h) => {
    g.fillStyle = "#3ec820";
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? "#4be026" : "#38ba1a";
      g.fillRect(x * 64, y * 64, 64, 64);
    }
    speckle(g, w, h, 260, "rgba(180,255,110,0.45)", 3, 21);
    speckle(g, w, h, 140, "rgba(20,90,10,0.16)", 4, 24);
  }));

  const asphalt = reg(makeTex(256, 256, (g, w, h) => {
    g.fillStyle = "#9d9a95";
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 420, "rgba(255,255,255,0.12)", 2, 27);
    speckle(g, w, h, 420, "rgba(0,0,0,0.1)", 2, 30);
  }));

  const marble = reg(makeTex(256, 256, (g, w, h) => {
    g.fillStyle = "#f4f8ff";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(148,163,184,0.38)";
    g.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(0, i * 64 + 12);
      g.bezierCurveTo(80, i * 64 + 34, 180, i * 64 - 8, w, i * 64 + 28);
      g.stroke();
    }
    g.strokeStyle = "rgba(203,213,225,0.75)";
    g.lineWidth = 3;
    g.strokeRect(2, 2, 124, 124); g.strokeRect(130, 130, 124, 124);
    g.strokeRect(130, 2, 124, 124); g.strokeRect(2, 130, 124, 124);
  }));

  const ocean = reg(makeTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, "#00b4e6");
    gr.addColorStop(0.5, "#0694d1");
    gr.addColorStop(1, "#22d3ee");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(255,255,255,0.52)";
    g.lineWidth = 5;
    g.lineCap = "round";
    for (let i = 0; i < 10; i++) {
      const y = (i * 28) % h;
      const x = (i * 63) % w;
      g.beginPath();
      g.arc(x, y, 22, 0.3, Math.PI - 0.3);
      g.stroke();
    }
  }, 6));

  const tireTread = reg(makeTex(128, 128, (g, w, h) => {
    g.fillStyle = "#1a1d24";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#0b0d12";
    for (let y = 0; y < h; y += 18) {
      g.fillRect(0, y, w, 7);
    }
    g.fillStyle = "#2b303c";
    for (let y = 9; y < h; y += 18) {
      for (let x = 0; x < w; x += 28) g.fillRect(x, y, 16, 6);
    }
  }));

  const checker = reg(makeTex(256, 64, (g) => {
    for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? "#ffffff" : "#0f172a";
      g.fillRect(x * 32, y * 32, 32, 32);
    }
  }));

  const pinkStripe = reg(makeTex(256, 256, (g, w, h) => {
    g.fillStyle = "#d92ee0";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#f25cf5";
    g.fillRect(0, 0, w, 46);
    g.fillStyle = "#a216b8";
    g.fillRect(0, h - 42, w, 42);
    g.fillStyle = "rgba(255,255,255,0.22)";
    for (let x = -64; x < w + 64; x += 72) {
      g.beginPath(); g.moveTo(x, h); g.lineTo(x + 24, h); g.lineTo(x + 68, 0); g.lineTo(x + 44, 0); g.closePath(); g.fill();
    }
  }));

  // Crisp additive radial starburst sprite for muzzle flashes (ZERO opaque plastic cones!)
  const starburst = reg(makeTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    const gr = g.createRadialGradient(cx, cy, 4, cx, cy, 58);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.28, "rgba(255,244,128,0.95)");
    gr.addColorStop(0.62, "rgba(255,148,26,0.45)");
    gr.addColorStop(1, "rgba(255,80,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    // 8 crisp tapering flare spikes
    g.fillStyle = "rgba(255,255,220,0.95)";
    for (let i = 0; i < 8; i++) {
      g.save();
      g.translate(cx, cy);
      g.rotate((i / 8) * Math.PI * 2);
      const len = i % 2 === 0 ? 58 : 38;
      g.beginPath();
      g.moveTo(-6, 0); g.lineTo(0, -len); g.lineTo(6, 0); g.lineTo(0, 6);
      g.closePath(); g.fill();
      g.restore();
    }
  }, 1));

  const glowSoft = reg(makeTex(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.45, "rgba(255,255,255,0.45)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }, 1));

  // Tapered soft flame plume sprite texture for sleek exhaust jets (NEVER blunt corks!)
  const flamePlume = reg(makeTex(64, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, h, 0, 0);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.35, "rgba(255,230,120,0.92)");
    gr.addColorStop(0.75, "rgba(255,120,20,0.55)");
    gr.addColorStop(1, "rgba(255,60,0,0)");
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(w * 0.5, 4);
    g.quadraticCurveTo(w * 0.92, h * 0.58, w * 0.68, h - 4);
    g.quadraticCurveTo(w * 0.5, h, w * 0.32, h - 4);
    g.quadraticCurveTo(w * 0.08, h * 0.58, w * 0.5, 4);
    g.closePath();
    g.fill();
  }, 1));

  return {
    stoneBrick,
    mossyStone,
    woodPlank,
    darkWood,
    sandstone,
    steelPlate,
    hazardStripe,
    magma,
    snowDrift,
    crackedIce,
    grass,
    asphalt,
    marble,
    ocean,
    tireTread,
    checker,
    pinkStripe,
    starburst,
    glowSoft,
    flamePlume,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
