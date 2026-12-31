// Sky, sun, weather and day/night.
import * as THREE from "three";
import type { City } from "./city";
import type { Profile } from "../engine/settings";

export type TimeOfDay = "morning" | "afternoon" | "sunset" | "night";
export type Weather = "clear" | "cloudy" | "light rain" | "heavy rain" | "fog" | "windy" | "snow";
export const TIMES: TimeOfDay[] = ["morning", "afternoon", "sunset", "night"];
export const WEATHERS: Weather[] = ["clear", "cloudy", "light rain", "heavy rain", "fog", "windy", "snow"];

const T = {
  morning: { top: 0x5b93d6, hor: 0xf3dcc0, sun: 0xffe2b8, si: 2.2, hemi: 1.0, dir: [0.75, 0.45, 0.35], night: 0 },
  afternoon: { top: 0x3f86d8, hor: 0xcfe3f2, sun: 0xfff3e0, si: 2.7, hemi: 1.15, dir: [-0.3, 0.85, 0.4], night: 0 },
  sunset: { top: 0x3a4a86, hor: 0xffa066, sun: 0xff9a55, si: 2.0, hemi: 0.75, dir: [-0.8, 0.22, 0.2], night: 0.45 },
  night: { top: 0x050a18, hor: 0x1a2440, sun: 0x8fa8e0, si: 0.45, hemi: 0.42, dir: [0.3, 0.7, -0.5], night: 1 },
};

export class Environment {
  time: TimeOfDay = "afternoon";
  weather: Weather = "clear";
  wet = 0;
  night = 0;
  sun = new THREE.DirectionalLight();
  private hemi = new THREE.HemisphereLight(0xffffff, 0x665a4c, 1);
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private envScene = new THREE.Scene();
  private envSkyMat: THREE.ShaderMaterial;
  private rain: THREE.LineSegments;
  private snow: THREE.Points;
  private lampLights: THREE.PointLight[] = [];
  private sortedLamps: { x: number; y: number; z: number }[] = [];
  private lampSortX = 1e9;
  private lampSortZ = 1e9;
  private lampSortCount = -1;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private sunDir = new THREE.Vector3();
  private t = 0;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private profile: Profile) {
    const uniforms = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3(0, 1, 0) }, cloud: { value: 0 }, night: { value: 0 }, time: { value: 0 } };
    const skyVert = `varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`;
    const skyFrag = (outputChunks: string) => `
        uniform vec3 top, hor, sunC, sunD; uniform float cloud, night, time; varying vec3 d;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec3 v = normalize(d);
          vec3 c = mix(hor, top, pow(clamp(v.y,0.,1.), .55));
          float s = max(dot(v, sunD), 0.);
          c += sunC * (pow(s, 900.) * 3. + pow(s, 12.) * .25) * (1.-cloud*.85);
          if (v.y > 0.02) {
            vec2 p = v.xz / (v.y + .12) * 1.6 + time*.006;
            float f = n(p)*.55 + n(p*2.3)*.28 + n(p*5.1)*.17;
            float cov = smoothstep(.72 - cloud*.55, .95 - cloud*.4, f) * smoothstep(.02,.18,v.y);
            vec3 cc = mix(hor*1.08, vec3(.62,.65,.7)*(1.-night*.85), cloud);
            c = mix(c, cc, cov);
            c += night * (1.-cloud) * step(.9965, h(floor(v.xz/(v.y+.3)*260.))) * .8;
          }
          gl_FragColor = vec4(c,1.);
          ${outputChunks}
        }`;
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms, vertexShader: skyVert,
      fragmentShader: skyFrag("#include <tonemapping_fragment>\n#include <colorspace_fragment>"),
    });
    this.envSkyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms, vertexShader: skyVert,
      fragmentShader: skyFrag(""),
    });
    // Share live uniform references (ShaderMaterial constructor clones uniforms)
    this.envSkyMat.uniforms = this.skyMat.uniforms;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), this.skyMat);
    this.sky.frustumCulled = false; this.sky.renderOrder = -1;
    this.envScene.add(new THREE.Mesh(this.sky.geometry, this.envSkyMat));
    scene.add(this.sky, this.hemi, this.sun, this.sun.target);
    if (profile.shadows) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(profile.shadows, profile.shadows);
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -32; c.right = c.top = 32; c.near = 1; c.far = 220;
      this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    }
    const N = profile.rain;
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    const rp = rg.attributes.position.array as Float32Array;
    for (let i = 0; i < N; i++) { const x = Math.random() * 36 - 18, y = Math.random() * 14, z = Math.random() * 36 - 18; rp.set([x, y, z, x, y + 0.35, z], i * 6); }
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaec4de, transparent: true, opacity: 0.45 }));
    const sg = new THREE.BufferGeometry();
    const sp = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) sp.set([Math.random() * 36 - 18, Math.random() * 14, Math.random() * 36 - 18], i * 3);
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.06 }));
    this.rain.frustumCulled = this.snow.frustumCulled = false;
    scene.add(this.rain, this.snow);
    for (let i = 0; i < profile.lamps; i++) { const l = new THREE.PointLight(0xffc98a, 0, 16, 1.6); this.lampLights.push(l); scene.add(l); }
    this.pmrem = new THREE.PMREMGenerator(renderer);
    scene.fog = new THREE.Fog(0xcfe3f2, 60, 400);
  }

  get rainAmount() { return this.weather === "heavy rain" ? 1 : this.weather === "light rain" ? 0.45 : 0; }
  get windAmount() { return this.weather === "windy" ? 1 : this.weather === "heavy rain" ? 0.6 : this.weather === "clear" ? 0.08 : 0.2; }
  get traction() { return this.weather === "snow" ? 0.45 : this.weather === "heavy rain" ? 0.62 : this.weather === "light rain" ? 0.78 : 1; }
  get visibility() { return this.weather === "fog" ? 45 : this.weather === "heavy rain" ? 110 : this.weather === "snow" ? 130 : 1000; }

  set(time: TimeOfDay, weather: Weather, city?: City) {
    this.time = time; this.weather = weather;
    const k = T[time];
    const cloud = { clear: 0.05, cloudy: 0.75, "light rain": 0.85, "heavy rain": 1, fog: 0.9, windy: 0.35, snow: 0.9 }[weather];
    this.night = k.night;
    const grey = new THREE.Color(0x8d97a3).multiplyScalar(1 - k.night * 0.85);
    const u = this.skyMat.uniforms;
    u.top.value.setHex(k.top).lerp(grey, cloud * 0.75);
    u.hor.value.setHex(k.hor).lerp(grey, cloud * 0.6);
    u.sunC.value.setHex(k.sun);
    this.sunDir.set(k.dir[0], k.dir[1], k.dir[2]).normalize();
    u.sunD.value.copy(this.sunDir);
    u.cloud.value = cloud; u.night.value = k.night >= 1 ? 1 : 0;
    this.sun.color.setHex(k.sun);
    this.sun.intensity = k.si * (1 - cloud * 0.68);
    this.hemi.color.copy(u.top.value).lerp(new THREE.Color(0xffffff), 0.6);
    this.hemi.intensity = k.hemi * (1 + cloud * 0.25) * (weather === "snow" ? 1.35 : 1);
    // Lambert materials on the Low profile receive no image-based light, so add fill
    if (this.profile.simple) { this.hemi.intensity *= k.night >= 1 ? 1.7 : 2.1; this.sun.intensity *= 1.2; this.hemi.groundColor.setHex(0xa8998a); }
    this.wet = this.rainAmount ? Math.max(0.6, this.rainAmount) : 0;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(u.hor.value);
    const far = Math.min(this.visibility, this.profile.radius * 1.7);
    fog.near = weather === "fog" ? 6 : far * 0.3; fog.far = weather === "fog" ? 55 : far * 1.35;
    this.rain.visible = this.rainAmount > 0;
    this.rain.geometry.setDrawRange(0, Math.floor(this.profile.rain * this.rainAmount) * 2);
    this.snow.visible = weather === "snow";
    // reflections from the current sky (linear HDR, before tonemapping/sRGB encoding)
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromScene(this.envScene, 0.04, 1, 1200);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55 - k.night * 0.25;
    this.renderer.toneMappingExposure = k.night >= 1 ? 1.2 : 1;
    if (city) this.applyMaterials(city);
  }

  private applyMaterials(city: City) {
    const m = city.mats, n = this.night;
    m.facade.emissiveIntensity = n * 0.95;
    m.store.emissiveIntensity = 0.04 + n * 0.85;
    m.lampHead.color.setHex(n > 0.3 ? 0xffe2ad : 0x777777);
    m.pool.opacity = n * 0.85;
    const snow = this.weather === "snow";
    const ground = [m.asphalt, m.concrete, m.lot, m.pavers, m.grass, m.roof];
    const rough = [0.93, 0.9, 0.95, 0.85, 1, 0.95];
    ground.forEach((g, i) => {
      g.color.setScalar(1 - this.wet * 0.38);
      if (snow) g.color.setRGB(1.9, 1.95, 2.1);
      if (g instanceof THREE.MeshStandardMaterial) { g.roughness = rough[i] * (1 - this.wet * (i < 4 ? 0.72 : 0.2)); g.metalness = this.wet * (i < 4 ? 0.25 : 0); g.envMapIntensity = 1 + this.wet; }
    });
    m.puddle.opacity = this.wet * 0.8;
  }

  update(dt: number, focus: THREE.Vector3, camera: THREE.Vector3, lamps: { x: number; y: number; z: number }[]) {
    this.t += dt;
    this.skyMat.uniforms.time.value = this.t;
    this.sky.position.copy(camera);
    // snap the shadow frustum to reduce shimmering
    const sx = Math.round(focus.x * 4) / 4, sz = Math.round(focus.z * 4) / 4;
    this.sun.target.position.set(sx, focus.y, sz);
    this.sun.position.set(sx, focus.y, sz).addScaledVector(this.sunDir, 90);
    const wind = this.windAmount;
    if (this.rain.visible) {
      this.rain.position.set(camera.x, focus.y - 1, camera.z);
      const p = this.rain.geometry.attributes.position.array as Float32Array;
      const n = this.rain.geometry.drawRange.count * 3;
      for (let i = 0; i < n; i += 6) {
        let y = p[i + 1] - dt * 13;
        if (y < 0) y += 14;
        p[i + 1] = y; p[i + 4] = y + 0.36; p[i + 3] = p[i] + wind * 0.08;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    if (this.snow.visible) {
      this.snow.position.set(camera.x, focus.y - 1, camera.z);
      const p = this.snow.geometry.attributes.position.array as Float32Array;
      const drift = wind * 1.4;
      for (let i = 0; i < p.length; i += 3) {
        p[i + 1] -= dt * 1.1;
        p[i] += (Math.sin(this.t + i) * 0.25 + drift) * dt;
        if (p[i] > 18) p[i] -= 36;
        if (p[i] < -18) p[i] += 36;
        if (p[i + 1] < 0) p[i + 1] += 14;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
    if (this.lampLights.length) {
      if (this.night > 0.3 && lamps.length) {
        if (lamps.length !== this.lampSortCount || (focus.x - this.lampSortX) ** 2 + (focus.z - this.lampSortZ) ** 2 > 4) {
          if (this.sortedLamps.length !== lamps.length) this.sortedLamps = lamps.slice();
          else for (let i = 0; i < lamps.length; i++) this.sortedLamps[i] = lamps[i];
          const fx = focus.x, fz = focus.z;
          this.sortedLamps.sort((a, b) => (a.x - fx) ** 2 + (a.z - fz) ** 2 - ((b.x - fx) ** 2 + (b.z - fz) ** 2));
          this.lampSortX = fx; this.lampSortZ = fz; this.lampSortCount = lamps.length;
        }
        this.lampLights.forEach((l, i) => {
          const s = this.sortedLamps[i];
          l.intensity = s ? 22 * this.night : 0;
          if (s) l.position.set(s.x, s.y - 0.2, s.z);
        });
      } else {
        for (const l of this.lampLights) l.intensity = 0;
      }
    }
  }
}
