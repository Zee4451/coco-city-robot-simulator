// Fully synthesised spatial audio (Web Audio API). No audio files needed.
export interface SoundScene {
  speed: number; load: number; braking: boolean; charging: boolean; night: boolean;
  rain: number; wind: number;
  lx: number; lz: number; yaw: number;
  cars: { x: number; z: number; v: number }[];
  crowd: number;
  construction: { x: number; z: number } | null;
  restaurant: { x: number; z: number } | null;
}

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private motor!: OscillatorNode; private motor2!: OscillatorNode; private motorG!: GainNode;
  private loops: Record<string, { g: GainNode; f: BiquadFilterNode }> = {};
  private carVoices: { g: GainNode; p: PannerNode; o: OscillatorNode }[] = [];
  private noise!: AudioBuffer;
  private chirpT = 2; private hammerT = 1; private chatterT = 1; private wasBraking = false; private chargeT = 0;
  volume = 0.6;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.volume; this.master.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.motor = c.createOscillator(); this.motor.type = "sawtooth";
    this.motor2 = c.createOscillator(); this.motor2.type = "sine";
    const mf = c.createBiquadFilter(); mf.type = "lowpass"; mf.frequency.value = 900;
    this.motorG = c.createGain(); this.motorG.gain.value = 0;
    this.motor.connect(mf); this.motor2.connect(mf); mf.connect(this.motorG); this.motorG.connect(this.master);
    this.motor.start(); this.motor2.start();
    for (const [name, type, freq] of [["roll", "lowpass", 300], ["city", "lowpass", 220], ["rain", "highpass", 1800], ["wind", "bandpass", 420], ["crowd", "bandpass", 700]] as const) {
      const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const g = c.createGain(); g.gain.value = 0;
      s.connect(f); f.connect(g); g.connect(this.master); s.start(0, Math.random());
      this.loops[name] = { g, f };
    }
    for (let i = 0; i < 3; i++) {
      const o = c.createOscillator(); o.type = "triangle";
      const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
      const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 500;
      const g = c.createGain(); g.gain.value = 0;
      const p = c.createPanner(); p.refDistance = 4; p.rolloffFactor = 1.4;
      o.connect(f); s.connect(f); f.connect(g); g.connect(p); p.connect(this.master); o.start(); s.start();
      this.carVoices.push({ g, p, o });
    }
  }

  setVolume(v: number) { this.volume = v; if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }
  suspend(s: boolean) { if (this.ctx) void (s ? this.ctx.suspend() : this.ctx.resume()); }

  private tone(freq: number, dur: number, vol = 0.15, type: OscillatorType = "sine", at = 0, slide = 0, pos?: { x: number; z: number }) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + at;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    if (pos) { const p = c.createPanner(); p.refDistance = 3; p.positionX.value = pos.x; p.positionZ.value = pos.z; g.connect(p); p.connect(this.master); }
    else g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  sfx(
    name:
      | "beep" | "alert" | "success" | "lid" | "lock" | "bump" | "order" | "swap" | "step" | "horn" | "power"
      | "fire" | "boom" | "pickup" | "shield" | "emp" | "ko" | "boost"
      | "mg" | "cannon" | "nuke" | "freeze" | "spikes" | "invincible" | "fakeloot",
  ) {
    if (name === "beep") this.tone(880, 0.12);
    if (name === "alert") { this.tone(720, 0.14, 0.14, "square"); this.tone(540, 0.18, 0.14, "square", 0.16); }
    if (name === "success") [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.3, 0.14, "triangle", i * 0.11));
    if (name === "order") [988, 1319, 988, 1319].forEach((f, i) => this.tone(f, 0.16, 0.12, "sine", i * 0.14));
    if (name === "lid") this.tone(180, 0.7, 0.12, "sawtooth", 0, 140);
    if (name === "lock") { this.tone(120, 0.06, 0.3, "square"); this.tone(90, 0.09, 0.3, "square", 0.09); }
    if (name === "bump") this.tone(75, 0.22, 0.4, "triangle", 0, -35);
    if (name === "swap") { this.tone(140, 0.9, 0.12, "sawtooth", 0, -60); this.tone(100, 0.1, 0.3, "square", 1.0); }
    if (name === "step") this.tone(1200, 0.05, 0.08);
    if (name === "fire") { const j = 1 + (Math.random() - 0.5) * 0.14; this.tone(720 * j, 0.11, 0.16, "sawtooth", 0, -480 * j); this.tone(255 * j, 0.08, 0.12, "square", 0, -130); }
    if (name === "mg") { const j = 1 + (Math.random() - 0.5) * 0.18; this.tone(960 * j, 0.045, 0.11, "square", 0, -430); this.tone(160 * j, 0.04, 0.08, "triangle", 0, -60); }
    if (name === "cannon") { const j = 1 + (Math.random() - 0.5) * 0.1; this.tone(155 * j, 0.22, 0.28, "triangle", 0, -110); this.tone(330 * j, 0.08, 0.14, "sawtooth", 0, -240); }
    if (name === "nuke") {
      const c = this.ctx;
      if (c) {
        const t = c.currentTime;
        const s = c.createBufferSource(); s.buffer = this.noise;
        const f = c.createBiquadFilter(); f.type = "lowpass";
        f.frequency.setValueAtTime(680, t); f.frequency.exponentialRampToValueAtTime(55, t + 0.9);
        const g = c.createGain();
        g.gain.setValueAtTime(0.45, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
        s.connect(f); f.connect(g); g.connect(this.master);
        s.start(t); s.stop(t + 1.0);
      }
      this.tone(90, 0.85, 0.42, "sawtooth", 0, -65);
    }
    if (name === "freeze") { this.tone(1480, 0.18, 0.14, "sine", 0, 420); this.tone(1980, 0.22, 0.11, "triangle", 0.05, -240); }
    if (name === "spikes") { this.tone(520, 0.08, 0.14, "square", 0, 340); this.tone(860, 0.12, 0.12, "sawtooth", 0.06, -120); }
    if (name === "invincible") [523, 659, 784, 1046, 1319].forEach((f, i) => this.tone(f, 0.22, 0.13, "triangle", i * 0.055));
    if (name === "fakeloot") { this.tone(320, 0.12, 0.16, "square", 0, 180); this.tone(190, 0.2, 0.14, "sawtooth", 0.08, -110); }
    if (name === "boom") {
      const j = 1 + (Math.random() - 0.5) * 0.14;
      const c = this.ctx;
      if (c) {
        const t = c.currentTime;
        const s = c.createBufferSource(); s.buffer = this.noise;
        const f = c.createBiquadFilter(); f.type = "lowpass";
        f.frequency.setValueAtTime(560 * j, t); f.frequency.exponentialRampToValueAtTime(75, t + 0.38);
        const g = c.createGain();
        g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        s.connect(f); f.connect(g); g.connect(this.master);
        s.start(t); s.stop(t + 0.45);
      }
      this.tone(118 * j, 0.32, 0.3, "triangle", 0, -80);
    }
    if (name === "pickup") { const j = 1 + (Math.random() - 0.5) * 0.1; this.tone(700 * j, 0.09, 0.13, "triangle", 0, 200); this.tone(1050 * j, 0.12, 0.14, "sine", 0.055, 290); }
    if (name === "shield") { this.tone(440, 0.22, 0.13, "sine", 0, 320); this.tone(880, 0.25, 0.09, "triangle", 0.04, 180); }
    if (name === "emp") { this.tone(920, 0.34, 0.18, "sawtooth", 0, -790); this.tone(220, 0.3, 0.18, "square", 0.02, -160); }
    if (name === "ko") { [620, 930, 1240].forEach((f, i) => this.tone(f, 0.22, 0.17, "triangle", i * 0.065)); }
    if (name === "boost") { this.tone(190, 0.26, 0.16, "sawtooth", 0, 520); this.tone(380, 0.22, 0.09, "sine", 0.03, 380); }
    if (name === "horn") {
      const c = this.ctx;
      if (c) {
        const t = c.currentTime, dur = 0.28;
        const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1400;
        const g = c.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.025);
        g.gain.setValueAtTime(0.15, t + dur - 0.06);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        for (const freq of [390, 490]) {
          const o = c.createOscillator();
          o.type = "sawtooth";
          o.frequency.setValueAtTime(freq, t);
          o.connect(f);
          o.start(t);
          o.stop(t + dur + 0.02);
        }
        f.connect(g); g.connect(this.master);
      }
    }
    if (name === "power") {
      this.tone(420, 0.09, 0.14, "triangle", 0, -180);
      this.tone(640, 0.11, 0.11, "sine", 0.08, 120);
    }
  }

  update(s: SoundScene, dt: number) {
    const c = this.ctx; if (!c || c.state !== "running") return;
    const t = c.currentTime, v = Math.abs(s.speed);
    const set = (p: AudioParam, val: number) => p.setTargetAtTime(val, t, 0.08);
    set(this.motor.frequency, 55 + v * 62); set(this.motor2.frequency, 220 + v * 190);
    set(this.motorG.gain, v > 0.05 ? 0.025 + v * 0.012 + s.load * 0.02 : 0.004);
    set(this.loops.roll.g.gain, Math.min(0.2, v * 0.04)); set(this.loops.roll.f.frequency, 200 + v * 140 + s.rain * 900);
    set(this.loops.city.g.gain, s.night ? 0.05 : 0.1);
    set(this.loops.rain.g.gain, s.rain * 0.16);
    set(this.loops.wind.g.gain, s.wind * 0.16 * (0.7 + 0.3 * Math.sin(t * 0.7)));
    set(this.loops.wind.f.frequency, 350 + 180 * Math.sin(t * 0.31));
    set(this.loops.crowd.g.gain, Math.min(0.05, s.crowd * 0.008));
    const L = c.listener;
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    if (L.positionX && L.forwardX) {
      L.positionX.value = s.lx; L.positionZ.value = s.lz;
      L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz;
    } else {
      L.setPosition?.(s.lx, 0, s.lz);
      L.setOrientation?.(fx, 0, fz, 0, 1, 0);
    }
    this.carVoices.forEach((cv, i) => {
      const car = s.cars[i];
      set(cv.g.gain, car ? 0.1 + car.v * 0.012 : 0);
      if (car) { cv.p.positionX.value = car.x; cv.p.positionZ.value = car.z; set(cv.o.frequency, 55 + car.v * 9 + i * 7); }
    });
    if (s.braking && !this.wasBraking && v > 1.2) this.tone(1900, 0.25, 0.04, "sawtooth", 0, -500);
    this.wasBraking = s.braking;
    if ((this.chirpT -= dt) < 0) {
      this.chirpT = 1.5 + Math.random() * 6;
      if (!s.night && s.rain < 0.1) for (let i = 0; i < 3; i++) this.tone(2600 + Math.random() * 1600, 0.08, 0.025, "sine", i * 0.12, 500);
    }
    if (s.charging && (this.chargeT -= dt) < 0) { this.chargeT = 0.9; this.tone(330, 0.6, 0.05, "sine", 0, 220); }
    if (s.construction && (this.hammerT -= dt) < 0) { this.hammerT = 0.35 + Math.random() * 0.5; this.tone(160, 0.07, 0.5, "square", 0, -90, s.construction); }
    if (s.restaurant && (this.chatterT -= dt) < 0) {
      this.chatterT = 0.2 + Math.random() * 0.6;
      this.tone(180 + Math.random() * 260, 0.14, 0.09, "triangle", 0, Math.random() * 90 - 45, s.restaurant);
      if (Math.random() < 0.15) this.tone(2400, 0.2, 0.05, "sine", 0, 0, s.restaurant);
    }
  }

  dispose() { void this.ctx?.close(); this.ctx = null; }
}
