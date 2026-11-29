// Original music and SFX, all synthesized with Web Audio: fingerpicked guitar (Karplus-Strong rendered to buffers),
// a music box melody, a soft upright bass and a shaker. Each theme has its own key, tempo, progression and a seeded
// melody, so levels sound related but different.

type Theme = { key: number; bpm: number; prog: number[][]; seed: number; box: number; swing: number };
// prog: chord roots as scale degrees + quality, as semitone offsets from the key
const MAJ = [0, 4, 7],
  MIN = [0, 3, 7];
const chord = (root: number, q = MAJ) => q.map((x) => x + root);
export const THEMES: Record<string, Theme> = {
  hub: { key: 55, bpm: 76, prog: [chord(0), chord(-3, MIN), chord(5), chord(7)], seed: 3, box: 1, swing: 0.12 },
  orto: { key: 60, bpm: 92, prog: [chord(0), chord(5), chord(-3, MIN), chord(7)], seed: 11, box: 1, swing: 0.1 },
  cucina: { key: 62, bpm: 100, prog: [chord(0), chord(-5), chord(-3, MIN), chord(5)], seed: 23, box: 0.8, swing: 0.16 },
  bosco: { key: 57, bpm: 84, prog: [chord(0, MIN), chord(-4), chord(-2), chord(-5, MIN)], seed: 37, box: 1, swing: 0.08 },
  luna: { key: 65, bpm: 108, prog: [chord(0), chord(-3, MIN), chord(-7), chord(-5)], seed: 41, box: 0.9, swing: 0.2 },
  soffitta: { key: 58, bpm: 80, prog: [chord(0), chord(4, MIN), chord(5), chord(-5)], seed: 53, box: 1, swing: 0.1 },
  crea: { key: 60, bpm: 88, prog: [chord(0), chord(7), chord(-3, MIN), chord(5)], seed: 67, box: 0.9, swing: 0.12 },
};
const PENTA = [0, 2, 4, 7, 9];

const freq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private sfxBus!: GainNode;
  private verb!: ConvolverNode;
  private verbSend!: GainNode;
  muted = false;
  private plucks = new Map<number, AudioBuffer>();
  private theme: Theme = THEMES.hub;
  private themeId = "hub";
  private nextBeat = 0;
  private beat = 0;
  private timer: number | null = null;
  private melody: (number | null)[] = [];
  private stepT = 0;

  constructor() {
    try {
      this.muted = localStorage.getItem("germoglio-muto") === "1";
    } catch {
      /* storage bloccato */
    }
    if (new URLSearchParams(location.search).has("muto")) this.muted = true;
  }

  /** Must be called from a user gesture. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return;
    this.ctx = new C();
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(c.destination);
    this.music = c.createGain();
    this.music.gain.value = 0.55;
    this.sfxBus = c.createGain();
    this.sfxBus.gain.value = 0.7;
    this.verb = c.createConvolver();
    this.verb.buffer = this.impulse(2.4);
    this.verbSend = c.createGain();
    this.verbSend.gain.value = 0.35;
    this.music.connect(this.master);
    this.sfxBus.connect(this.master);
    this.verbSend.connect(this.verb).connect(this.master);
    this.music.connect(this.verbSend);
    this.startMusic(this.themeId);
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      localStorage.setItem("germoglio-muto", this.muted ? "1" : "0");
    } catch {
      /* niente */
    }
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  private impulse(sec: number) {
    const c = this.ctx!;
    const n = Math.floor(c.sampleRate * sec);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
    }
    return b;
  }

  /** Karplus-Strong pluck rendered once per note. */
  private pluck(m: number) {
    let b = this.plucks.get(m);
    if (b) return b;
    const c = this.ctx!;
    const sr = c.sampleRate;
    const len = Math.floor(sr * 2.2);
    b = c.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    const period = Math.max(2, Math.round(sr / freq(m)));
    const buf = new Float32Array(period);
    for (let i = 0; i < period; i++) buf[i] = (Math.random() * 2 - 1) * 0.6;
    // soften the excitation (finger, not pick)
    for (let k = 0; k < 2; k++) for (let i = 1; i < period; i++) buf[i] = (buf[i] + buf[i - 1]) * 0.5;
    let idx = 0;
    const damp = 0.996 - Math.max(0, m - 60) * 0.0004;
    for (let i = 0; i < len; i++) {
      const nx = (idx + 1) % period;
      const v = buf[idx];
      buf[idx] = (v + buf[nx]) * 0.5 * damp;
      d[i] = v;
      idx = nx;
    }
    this.plucks.set(m, b);
    return b;
  }

  private playPluck(m: number, t: number, vol: number, dest: AudioNode) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.pluck(m);
    const g = c.createGain();
    g.gain.value = vol;
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 2600;
    s.connect(f).connect(g).connect(dest);
    s.start(t);
    s.stop(t + 2.2);
  }

  /** Music box tine: fundamental + inharmonic partials, fast decay. */
  private tine(m: number, t: number, vol: number, dest: AudioNode, dur = 1.6) {
    const c = this.ctx!;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    g.connect(dest);
    for (const [mul, a] of [
      [1, 1],
      [3.01, 0.22],
      [5.43, 0.08],
    ] as const) {
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.value = freq(m) * mul;
      const og = c.createGain();
      og.gain.value = a;
      if (mul > 1) {
        og.gain.setValueAtTime(a, t);
        og.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.35);
      }
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + dur);
    }
  }

  private bass(m: number, t: number, dur: number) {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = "triangle";
    o.frequency.value = freq(m);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 500;
    o.connect(f).connect(g).connect(this.music);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(t: number, dur: number, vol: number, type: BiquadFilterType, fq: number, dest: AudioNode, q = 1, fq2?: number) {
    const c = this.ctx!;
    const n = Math.floor(c.sampleRate * dur) + 1;
    const b = c.createBuffer(1, n, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource();
    s.buffer = b;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(fq, t);
    if (fq2) f.frequency.exponentialRampToValueAtTime(fq2, t + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t);
  }

  // ---------- music ----------
  startMusic(id: string) {
    this.themeId = id;
    this.theme = THEMES[id] ?? THEMES.hub;
    const r = rng(this.theme.seed);
    // 8 bars x 8 eighths. Phrase A, A', B, A with rests; notes from the pentatonic, leaning on chord tones.
    const bar = (ci: number, density: number) => {
      const ch = this.theme.prog[ci % this.theme.prog.length];
      const out: (number | null)[] = [];
      for (let i = 0; i < 8; i++) {
        const strong = i % 2 === 0;
        if (r() > (strong ? density : density * 0.5)) {
          out.push(null);
          continue;
        }
        const useChord = strong && r() < 0.7;
        const pc = useChord ? ch[Math.floor(r() * 3)] : PENTA[Math.floor(r() * PENTA.length)];
        out.push(12 + (((pc % 12) + 12) % 12) + (r() < 0.3 ? 12 : 0));
      }
      return out;
    };
    const A = [bar(0, 0.8), bar(1, 0.6), bar(2, 0.8), bar(3, 0.5)];
    const B = [bar(2, 0.7), bar(3, 0.7), bar(0, 0.6), bar(1, 0.4)];
    const A2 = A.map((b, i) => (i === 3 ? bar(3, 0.3) : b));
    this.melody = [...A, ...A2, ...B, ...A].flat();
    if (!this.ctx) return;
    this.beat = 0;
    this.nextBeat = this.ctx.currentTime + 0.1;
    if (this.timer === null) this.timer = window.setInterval(() => this.schedule(), 40);
  }

  private schedule() {
    const c = this.ctx;
    if (!c) return;
    if (c.state !== "running") return;
    const th = this.theme;
    const eighth = 60 / th.bpm / 2;
    while (this.nextBeat < c.currentTime + 0.15) {
      const i = this.beat;
      const swing = i % 2 ? eighth * th.swing : 0;
      const t = this.nextBeat + swing;
      const barI = Math.floor(i / 8);
      const ch = th.prog[barI % th.prog.length];
      const step = i % 8;
      const k = th.key;
      // fingerpicking: bass on 1 and 5 (thumb), chord tones up high in between
      if (step === 0) {
        this.playPluck(k - 12 + ch[0], t, 0.5, this.music);
        this.bass(k - 24 + ch[0], t, eighth * 3.5);
      }
      if (step === 4) {
        this.playPluck(k - 12 + ch[2] - 12 + 12, t, 0.4, this.music);
        this.bass(k - 24 + ch[2] - (ch[2] > 6 ? 12 : 0), t, eighth * 3);
      }
      if (step % 2 === 1 || step === 2 || step === 6) {
        const pick = [ch[1], ch[2], ch[0] + 12, ch[2]][step % 4];
        this.playPluck(k + pick, t, 0.22 + (step === 2 ? 0.08 : 0), this.music);
      }
      // music box melody
      const m = this.melody[i % this.melody.length];
      if (m !== null && m !== undefined) this.tine(k + m, t, 0.13 * th.box, this.music);
      // shaker on offbeats
      if (step % 2 === 1) this.noise(t, 0.06, 0.03, "highpass", 6000, this.music);
      this.beat++;
      this.nextBeat += eighth;
    }
  }

  // ---------- sfx ----------
  sfx(name: string, opt = 0) {
    const c = this.ctx;
    if (!c || this.muted) return;
    const t = c.currentTime + 0.005;
    const out = this.sfxBus;
    switch (name) {
      case "jump": {
        const o = c.createOscillator();
        o.type = "sine";
        o.frequency.setValueAtTime(330, t);
        o.frequency.exponentialRampToValueAtTime(620, t + 0.1);
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.18, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0005, t + 0.18);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + 0.2);
        this.noise(t, 0.08, 0.05, "bandpass", 1500, out, 0.8);
        break;
      }
      case "land":
        this.noise(t, 0.09, 0.08 + Math.min(0.12, opt * 0.012), "lowpass", 380, out);
        break;
      case "step":
        if (performance.now() - this.stepT < 120) return;
        this.stepT = performance.now();
        this.noise(t, 0.05, 0.035, "bandpass", 700 + Math.random() * 300, out, 1.5);
        break;
      case "layer":
        this.noise(t, 0.16, 0.06, "bandpass", 900, out, 1.2, 2400);
        break;
      case "bubble": {
        const deg = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21][Math.min(9, opt)];
        this.tine(this.theme.key + 12 + deg, t, 0.2, out, 0.8);
        this.noise(t, 0.04, 0.08, "highpass", 3000, out);
        break;
      }
      case "prize":
        [0, 4, 7, 12, 16].forEach((d, i) => this.tine(this.theme.key + 12 + d, t + i * 0.08, 0.2, out, 1.4));
        break;
      case "grab":
        this.noise(t, 0.12, 0.09, "bandpass", 500, out, 2, 1200);
        break;
      case "release":
        this.noise(t, 0.08, 0.05, "bandpass", 900, out, 2, 500);
        break;
      case "checkpoint":
        [0, 7, 12].forEach((d, i) => this.tine(this.theme.key + d, t + i * 0.1, 0.22, out, 1.8));
        break;
      case "death": {
        const o = c.createOscillator();
        o.type = "triangle";
        o.frequency.setValueAtTime(620, t);
        o.frequency.exponentialRampToValueAtTime(140, t + 0.45);
        const lfo = c.createOscillator();
        lfo.frequency.value = 18;
        const lg = c.createGain();
        lg.gain.value = 30;
        lfo.connect(lg).connect(o.frequency);
        const g = c.createGain();
        g.gain.setValueAtTime(0.2, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
        o.connect(g).connect(out);
        o.start(t);
        lfo.start(t);
        o.stop(t + 0.5);
        lfo.stop(t + 0.5);
        this.noise(t, 0.35, 0.12, "bandpass", 1200, out, 0.7, 300);
        break;
      }
      case "zap": {
        const o = c.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = 95;
        const g = c.createGain();
        g.gain.setValueAtTime(0.1, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + 0.3);
        this.noise(t, 0.3, 0.1, "highpass", 2500, out);
        break;
      }
      case "button":
      case "lever":
      case "buttonUp": {
        const o = c.createOscillator();
        o.type = "sine";
        o.frequency.setValueAtTime(name === "buttonUp" ? 700 : 950, t);
        o.frequency.exponentialRampToValueAtTime(400, t + 0.06);
        const g = c.createGain();
        g.gain.setValueAtTime(0.16, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + 0.1);
        this.noise(t, 0.03, 0.08, "highpass", 2000, out);
        break;
      }
      case "finish":
        [0, 4, 7, 12, 7, 12, 16, 19].forEach((d, i) => {
          this.tine(this.theme.key + d, t + i * 0.11, 0.2, out, 1.6);
          if (i % 2 === 0) this.playPluck(this.theme.key - 12 + d, t + i * 0.11, 0.3, out);
        });
        break;
      case "ui":
        this.tine(this.theme.key + 19, t, 0.12, out, 0.4);
        break;
      case "nope":
        this.noise(t, 0.12, 0.06, "lowpass", 300, out);
        break;
      case "bounce":
        this.noise(t, 0.07, 0.05, "lowpass", 260, out);
        break;
    }
  }
}
