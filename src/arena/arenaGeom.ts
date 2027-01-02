// Shared sculpted/beveled procedural geometry helpers for Coco Smash Kart v4.
// Replaces sharp primitive cubes/cones with rounded, curved, and displaced forms.
import * as THREE from "three";

function hash2(x: number, y: number, seed: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Smooth-edged beveled box centered at (0, h/2, 0) with clean world-scaled UVs. */
export function roundedBoxGeo(
  w: number,
  h: number,
  d: number,
  radius = 0.25,
  bevel = 0.08,
  segs = 4,
): THREE.BufferGeometry {
  const b = Math.min(bevel, w * 0.2, h * 0.2, d * 0.2);
  const r = Math.min(radius, (Math.min(w, d) - b * 2) * 0.45);
  const hx = Math.max(0.01, w / 2 - b);
  const hz = Math.max(0.01, d / 2 - b);
  const s = new THREE.Shape();
  s.moveTo(-hx + r, -hz);
  s.lineTo(hx - r, -hz);
  s.quadraticCurveTo(hx, -hz, hx, -hz + r);
  s.lineTo(hx, hz - r);
  s.quadraticCurveTo(hx, hz, hx - r, hz);
  s.lineTo(-hx + r, hz);
  s.quadraticCurveTo(-hx, hz, -hx, hz - r);
  s.lineTo(-hx, -hz + r);
  s.quadraticCurveTo(-hx, -hz, -hx + r, -hz);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.02, h - b * 2),
    bevelEnabled: true,
    bevelSize: b,
    bevelThickness: b,
    bevelSegments: 2,
    curveSegments: segs,
    steps: 1,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, b, 0);
  // Normalize UVs softly to world units so tiling textures stay crisp
  const uv = g.attributes.uv;
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    if (ny >= nx && ny >= nz) uv.setXY(i, px * 0.25, pz * 0.25);
    else if (nx >= nz) uv.setXY(i, pz * 0.25, py * 0.25);
    else uv.setXY(i, px * 0.25, py * 0.25);
  }
  uv.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** Deterministic displaced jagged volcanic/cliff rock spire (replaces smooth plastic cones). */
export function displacedRockGeo(
  radius: number,
  height: number,
  seed: number,
  radialSegs = 9,
  heightSegs = 5,
): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(radius, height, radialSegs, heightSegs);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (y + height / 2) / Math.max(0.01, height); // 0 bottom -> 1 tip
    const ang = Math.atan2(z, x);
    const crag = 0.72 + hash2(ang * 3.1, t * 4.7, seed) * 0.56;
    const ridge = 1 + Math.sin(ang * 3 + seed) * 0.12 * (1 - t);
    const sway = Math.sin(t * Math.PI) * (hash2(seed, t, 3.3) - 0.5) * radius * 0.28;
    pos.setXYZ(i, x * crag * ridge + sway, y, z * crag * ridge - sway * 0.6);
  }
  g.translate(0, height / 2, 0);
  g.computeVertexNormals();
  return g;
}

/** Curved drooping tapered palm frond leaf ribbon (authentic tropical silhouette). */
export function curvedPalmFrondGeo(length = 4.2, width = 1.05): THREE.BufferGeometry {
  const segs = 7;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = t * length;
    const archY = Math.sin(t * Math.PI * 0.78) * 1.15 - t * t * 1.45;
    const w = width * Math.sin(Math.max(0.08, t) * Math.PI * 0.92) * (1 - t * 0.28);
    // Left, center spine (slightly raised for V-crease!), right
    positions.push(-w * 0.5, archY - 0.08, z);
    positions.push(0, archY + 0.08, z);
    positions.push(w * 0.5, archY - 0.08, z);
    uvs.push(0, t, 0.5, t, 1, t);
    if (i < segs) {
      const r0 = i * 3;
      const r1 = (i + 1) * 3;
      indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
      indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Curved upturned Japanese pagoda roof tier (4-sided concave flared eaves). */
export function curvedPagodaRoofGeo(
  baseSize: number,
  height: number,
  topSize: number,
): THREE.BufferGeometry {
  const rSegs = 4;
  const hSegs = 6;
  const g = new THREE.CylinderGeometry(topSize * 0.7, baseSize * 0.74, height, rSegs, hSegs, false);
  g.rotateY(Math.PI / 4);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = 1 - (y + height / 2) / Math.max(0.01, height); // 0 top -> 1 bottom eaves
    const flare = 1 + t * t * 0.34;
    const cornerLift = Math.pow(Math.min(1, Math.hypot(x, z) / Math.max(0.1, baseSize * 0.55)), 2.2) * t * height * 0.42;
    pos.setXYZ(i, x * flare, y + cornerLift, z * flare);
  }
  g.computeVertexNormals();
  return g;
}

/** Sculpted pirate shipwreck wooden hull using curved ExtrudeGeometry profile. */
export function shipHullGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-6.2, 0.2); // stern keel
  s.lineTo(4.2, 0.0); // bow keel
  s.quadraticCurveTo(7.4, 0.6, 8.6, 4.4); // curved sweeping prow!
  s.lineTo(6.2, 4.2); // foredeck lip
  s.quadraticCurveTo(2.4, 3.3, -2.2, 3.6); // waist curve
  s.lineTo(-3.8, 6.2); // raised stern poop deck!
  s.lineTo(-6.8, 6.0); // stern transom
  s.quadraticCurveTo(-7.0, 2.2, -6.2, 0.2);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 4.8,
    bevelEnabled: true,
    bevelSize: 0.45,
    bevelThickness: 0.65,
    bevelSegments: 3,
    curveSegments: 10,
  });
  g.translate(0, 0, -2.4);
  // World-unit UVs so wood plank texture wraps naturally
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, pos.getX(i) * 0.14 + pos.getZ(i) * 0.1, pos.getY(i) * 0.22);
  }
  uv.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** Striped hot-air balloon teardrop shell via LatheGeometry. */
export function balloonGeo(radius = 3.2): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const ang = t * Math.PI;
    const r = Math.sin(ang) * radius * (0.65 + 0.42 * Math.sin(t * Math.PI * 0.85));
    const y = -Math.cos(ang) * radius * 1.18 + (t < 0.25 ? (0.25 - t) * -2.2 : 0);
    pts.push(new THREE.Vector2(Math.max(0.08, r), y));
  }
  return new THREE.LatheGeometry(pts, 18);
}

/** Curved stadium archway / bridge underside rib. */
export function archSpanGeo(radius: number, thickness: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, radius, 0, Math.PI, false);
  s.absarc(0, 0, Math.max(0.2, radius - thickness), Math.PI, 0, true);
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.12,
    bevelThickness: 0.12,
    bevelSegments: 2,
    curveSegments: 16,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

/** Sculpted kart rounded side-pod extrusion (aerodynamic Smash Karts flank). */
export function kartSidePodGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.34, -0.06);
  s.lineTo(0.26, -0.06);
  s.quadraticCurveTo(0.42, -0.04, 0.42, 0.08);
  s.quadraticCurveTo(0.38, 0.17, 0.18, 0.18);
  s.lineTo(-0.26, 0.18);
  s.quadraticCurveTo(-0.4, 0.16, -0.4, 0.04);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.2,
    bevelEnabled: true,
    bevelSize: 0.032,
    bevelThickness: 0.032,
    bevelSegments: 3,
    curveSegments: 8,
  });
  g.rotateY(-Math.PI / 2);
  g.translate(0.1, 0, 0);
  g.computeVertexNormals();
  return g;
}
