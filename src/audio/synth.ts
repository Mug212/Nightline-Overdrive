import type { EngineKind } from '../config/vehicles';
import { clamp, lerp, smoothstep } from '../core/math';
import { Rng } from '../core/Rng';

/**
 * Every sound in the game, calculated as plain samples. No Web Audio and no DOM here, so it can be
 * built in small slices while the menu is showing, and checked in a test.
 */
export interface Clip {
  sr: number;
  ch: Float32Array<ArrayBuffer>[];
}
/** Work that hands control back now and then, so building sounds never drops a frame. */
export type Job<T = Clip> = Generator<void, T>;

const SR = 24000;
const SLICE = 2000;
const TAU = Math.PI * 2;

export const blank = (seconds: number, ch: number, sr = SR): Clip => ({ sr, ch: Array.from({ length: ch }, () => new Float32Array(Math.round(seconds * sr))) });

/** Scales to a given loudness, then rounds off any peak that is left. */
export const level = (c: Clip, rms: number): Clip => {
  let sum = 0, n = 0;
  for (const d of c.ch) {
    n += d.length;
    for (let i = 0; i < d.length; i++) sum += d[i]! * d[i]!;
  }
  const g = rms / Math.max(1e-6, Math.sqrt(sum / n));
  for (const d of c.ch) for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i]! * g * 1.05) * 0.95;
  return c;
};

export const peak = (c: Clip, to = 0.9): Clip => {
  let m = 1e-6;
  for (const d of c.ch) for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]!));
  for (const d of c.ch) for (let i = 0; i < d.length; i++) d[i]! *= to / m;
  return c;
};

/** Two-pole filter, stable at any cutoff. Returns the band output and keeps the low one, to avoid allocation. */
export class Svf {
  low = 0;
  band = 0;
  private x1 = 0;
  private x2 = 0;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;

  set(hz: number, q: number, sr = SR): this {
    const g = Math.tan((Math.PI * Math.min(hz, sr * 0.45)) / sr);
    this.a1 = 1 / (1 + g * (g + 1 / q));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
    return this;
  }

  run(x: number): number {
    const v = x - this.x2;
    this.band = this.a1 * this.x1 + this.a2 * v;
    this.low = this.x2 + this.a2 * this.x1 + this.a3 * v;
    this.x1 = 2 * this.band - this.x1;
    this.x2 = 2 * this.low - this.x2;
    return this.band;
  }
}

// --- Engine ---------------------------------------------------------------------------------------

interface EngineSound {
  /** Which exhaust pipe each cylinder blows into, in the order they fire, evenly spread over two turns. */
  fire: (0 | 1)[];
  /** Length of the pipes against the V8's. Shorter sounds higher. */
  pipe: number;
  /** How hard the pressure waves steepen into a rasp. */
  rasp: number;
  /** How much of the top is left after the silencer. */
  open: number;
}
const ENGINES: Record<EngineKind, EngineSound> = {
  // Cross-plane: the uneven beat in each pipe is the burble.
  v8: { fire: [0, 1, 1, 0, 1, 0, 0, 1], pipe: 1, rasp: 1, open: 1 },
  // Straight six: each pipe beats evenly, so it hums low down and howls at the top.
  six: { fire: [0, 1, 0, 1, 0, 1], pipe: 1.16, rasp: 0.8, open: 0.82 },
  // Four cylinders into short race pipes: a flat, hard bark.
  four: { fire: [0, 1, 1, 0], pipe: 0.7, rasp: 2.2, open: 1.8 },
  // Three pulses to a cycle into one thin pipe: a cheeky, hollow thrum.
  three: { fire: [0, 1, 0], pipe: 0.92, rasp: 1.3, open: 1.15 },
  // Slow, heavy pulses behind a turbo that swallows the top.
  diesel: { fire: [0, 1, 1, 0], pipe: 1.45, rasp: 0.55, open: 0.55 },
  // Twelve small, close pulses melt into a scream.
  twelve: { fire: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1], pipe: 0.62, rasp: 1.15, open: 1.25 },
};
/** Engine speeds that get a recording of their own. Everything between is a blend of two. */
export const ENGINE_RPM = [950, 2100, 3300, 4600, 6000, 7400, 8800];
/** Length of an engine recording in whole cycles of two turns: a little over a second. */
export const engineCycles = (rpm: number): number => Math.max(8, Math.round((1.3 * rpm) / 120));

/**
 * Exhaust pulses through two header pipes, two tail pipes and a silencer, for a whole number of engine
 * cycles, so the loop has no seam. load 1 is foot down, 0 is off the throttle.
 */
export function* engineLoop(rpm: number, load: number, seed: number, kind: EngineKind = 'v8'): Job {
  const { fire, pipe, rasp, open } = ENGINES[kind];
  const rng = new Rng(seed);
  const cycles = engineCycles(rpm);
  const n = Math.round((cycles * 120 * SR) / rpm);
  const step = n / cycles;
  const exc = [new Float32Array(n), new Float32Array(n)];
  const suck = new Float32Array(n);
  // Foot down, the cylinders let go at high pressure and each pulse is short and hard.
  const tau = SR * (0.00018 + 11 / (6 * rpm)) * lerp(1, 0.5, load);
  const cyl = fire.map(() => 1 + rng.range(-0.12, 0.12));
  const wild = 0.05 + 0.09 * (1 - load) + (rpm < 1500 ? 0.06 : 0);
  for (let c = 0; c < cycles; c++) {
    for (const [k, bank] of fire.entries()) {
      let a = cyl[k]! * (1 + rng.range(-wild, wild));
      // Off the throttle, unburnt fuel lights up in the pipe now and then.
      if (load < 0.5 && rpm > 2500 && rng.chance(0.045)) a *= rng.range(1.7, 2.8);
      const at = (c + k / fire.length + rng.range(-0.0011, 0.0011)) * step + n;
      const from = Math.ceil(at), len = Math.ceil(tau * 8);
      for (let j = 0; j < len; j++) {
        const t = (from + j - at) / tau;
        exc[bank]![(from + j) % n]! += a * t * Math.exp(1 - t);
        // The intake opens one turn later and breathes much more slowly.
        const s = t / 3.4;
        suck[(from + j * 3 + (step >> 1)) % n]! += s * Math.exp(1 - s);
      }
    }
    if (c % 8 === 7) yield;
  }
  const hiss = Float32Array.from({ length: n }, () => rng.next() * 2 - 1);
  const out = [new Float32Array(n), new Float32Array(n)];
  const d1 = [0.00315, 0.00345].map((s) => Math.round(SR * s * pipe)), d2 = [0.0086, 0.0094].map((s) => Math.round(SR * s * pipe));
  const p1 = d1.map((d) => new Float32Array(d)), p2 = d2.map((d) => new Float32Array(d));
  const s1 = [0, 0], s2 = [0, 0], hp = [0, 0], last = [0, 0], mu = [0, 0], mu2 = [0, 0];
  const drive = lerp(0.55, 1.15, load), rough = lerp(0.1, 0.2, load), steep = rasp * lerp(0.5, 7, load) * lerp(0.7, 1.15, rpm / 8800);
  const soft = 1 - Math.exp((-TAU * open * lerp(900, 5200, load) * lerp(0.7, 1.35, rpm / 8800)) / SR), bright = Math.min(0.9, open * lerp(0.05, 0.5, load));
  const breath = new Svf().set(230 + rpm * 0.034, 2.2);
  // Twice round: the first lap lets the pipes ring up, so the second one joins onto itself.
  for (let i = 0, j = 0; i < n * 2; i++, j = i % n) {
    const air = breath.run(hiss[(j * 7) % n]! * suck[j]!) * load * 0.16;
    for (let b = 0; b < 2; b++) {
      const h = p1[b]!, size = d1[b]!, q = i % size;
      const back = h[q]!;
      // The top of a loud pressure wave travels faster than its foot, so it steepens on its way down the pipe. That is the rasp.
      const lead = q + Math.min(9, Math.max(0, back) * steep), whole = Math.floor(lead), part = lead - whole;
      const y0 = whole > q ? h[whole % size]! : back;
      const y2 = Math.tanh((y0 + (h[(whole + 1) % size]! - y0) * (lead > q ? part : 0)) * drive) / drive;
      s1[b]! += (back - s1[b]!) * 0.62;
      h[q] = exc[b]![j]! * (1 + hiss[j]! * rough) - 0.58 * s1[b]!;
      const g = p2[b]!, r = i % d2[b]!;
      s2[b]! += (g[r]! - s2[b]!) * 0.42;
      const y3 = y2 - 0.4 * s2[b]!;
      g[r] = y3;
      // An open pipe radiates change, not pressure.
      hp[b] = y3 - last[b]! + 0.972 * hp[b]!;
      last[b] = y3;
      mu[b]! += (hp[b]! - mu[b]!) * soft;
      mu2[b]! += (mu[b]! - mu2[b]!) * soft;
      if (i >= n) out[b]![j] = mu2[b]! * (1 - bright) + hp[b]! * bright + air;
    }
    if (i % SLICE === 0) yield;
  }
  const clip = blank(n / SR, 2);
  // The two pipes meet behind the engine. The faster it turns, the more they blend from a burble into one howl.
  const cross = lerp(0.27, 0.43, rpm / 8800);
  for (let i = 0; i < n; i++) {
    clip.ch[0]![i] = lerp(out[0]![i]!, out[1]![i]!, cross);
    clip.ch[1]![i] = lerp(out[1]![i]!, out[0]![i]!, cross);
  }
  return level(clip, 0.2);
}

/** A bang or two in the exhaust: on an upshift, and when the throttle snaps shut. */
export function* pop(seed: number): Job {
  const rng = new Rng(seed);
  const c = blank(0.34, 1);
  const d = c.ch[0]!;
  const pipe = new Float32Array(Math.round(SR * 0.0033));
  const shots = [0.004, ...Array.from({ length: 2 + rng.int(3) }, () => rng.range(0.03, 0.15))].map((t) => [t * SR, rng.range(0.4, 1)] as const);
  let s = 0, last = 0, hp = 0, lp = 0;
  for (let i = 0; i < d.length; i++) {
    let x = 0;
    for (const [at, a] of shots) {
      const t = (i - at) / (SR * 0.0011);
      if (t > 0 && t < 30) x += a * t * Math.exp(1 - t) * (1 + (rng.next() * 2 - 1) * 1.1);
    }
    const q = i % pipe.length;
    s += (pipe[q]! - s) * 0.6;
    const y = (pipe[q] = x - 0.66 * s);
    hp = y - last + 0.97 * hp;
    last = y;
    lp += (Math.tanh(hp * 1.8) - lp) * 0.5;
    d[i] = lp * (1 - i / d.length);
  }
  yield;
  return peak(c);
}

// --- Loops ----------------------------------------------------------------------------------------

/** Joins the end of a noisy recording to its start. */
const seamless = (c: Clip, fade = 0.12): Clip => {
  const k = Math.round(fade * c.sr);
  return {
    sr: c.sr,
    ch: c.ch.map((d) => {
      const n = d.length - k;
      const o = d.slice(0, n);
      for (let i = 0; i < k; i++) {
        const t = i / k;
        o[i] = d[i]! * Math.sqrt(t) + d[n + i]! * Math.sqrt(1 - t);
      }
      return o;
    }),
  };
};

/** Pink noise in stereo. Wind, wet tyres and distant rain are this, through different filters. */
export function* airLoop(seed: number): Job {
  const c = blank(3.2, 2);
  for (const [k, d] of c.ch.entries()) {
    const rng = new Rng(seed + k);
    let a = 0, b = 0, e = 0;
    for (let i = 0; i < d.length; i++) {
      const w = rng.next() * 2 - 1;
      a = 0.99765 * a + w * 0.099;
      b = 0.963 * b + w * 0.2965;
      e = 0.57 * e + w * 1.0527;
      d[i] = a + b + e + w * 0.1848;
    }
    yield;
  }
  return level(seamless(c), 0.2);
}

/** Tyres on coarse asphalt: deep noise with a slow unevenness. */
export function* roadLoop(seed: number): Job {
  const c = blank(2.6, 2);
  for (const [k, d] of c.ch.entries()) {
    const rng = new Rng(seed + k);
    const body = new Svf().set(72, 1.1), tread = new Svf().set(330, 1.4);
    let wave = 0;
    for (let i = 0; i < d.length; i++) {
      const w = rng.next() * 2 - 1;
      wave += (w - wave) * 0.0008;
      d[i] = body.run(w) * (1 + wave * 14) + tread.run(w) * 0.26;
    }
    yield;
  }
  return level(seamless(c), 0.2);
}

/** Heavy drops drumming on a steel roof: thousands of tiny taps, all coloured by the same few panels. */
export function* rainLoop(seed: number): Job {
  const c = blank(3, 2);
  for (const [k, d] of c.ch.entries()) {
    const rng = new Rng(seed + k);
    const panels = [[172, 5, 1.5], [318, 6, 1.2], [545, 5, 0.9], [930, 4, 0.6], [1650, 3, 0.35]].map(([hz, q, g]) => ({ f: new Svf().set(hz! * (1 + k * 0.07), q!), g: g! }));
    let tap = 0, fall = 0.9;
    for (let i = 0; i < d.length; i++) {
      // Most drops are fine spray. A few are heavy, and one now and then falls from the bridge you are not under yet.
      if (rng.chance(0.055)) {
        const a = rng.next();
        tap += 0.12 + a ** 9 * 2.6;
        fall = lerp(0.9, 0.72, a);
      }
      tap *= fall;
      const w = (rng.next() * 2 - 1) * tap;
      let y = w * 0.28;
      for (const p of panels) y += p.f.run(w) * p.g;
      d[i] = y;
      if (i % SLICE === 0) yield;
    }
  }
  return level(seamless(c), 0.16);
}

/** Rubber letting go: two unstable tones that beat against each other. */
export function* squealLoop(seed: number): Job {
  const c = blank(1.7, 1);
  const rng = new Rng(seed);
  const d = c.ch[0]!;
  const edge = new Svf().set(2300, 1.2), grit = new Svf().set(1050, 5);
  let p1 = 0, p2 = 0, w1 = 0, w2 = 0, sway = 0, slow = 0;
  for (let i = 0; i < d.length; i++) {
    const w = rng.next() * 2 - 1;
    slow += (w - slow) * 0.0004;
    w1 += (w - w1) * 0.004;
    w2 += (rng.next() * 2 - 1 - w2) * 0.003;
    sway += (w - sway) * 0.0009;
    p1 += (TAU * 905 * (1 + w1 * 0.7 + slow * 5)) / SR;
    p2 += (TAU * 1184 * (1 + w2 * 0.8 + slow * 3.4)) / SR;
    const tone = Math.tanh(2.6 * Math.sin(p1) + 0.5) * 0.55 + Math.tanh(2 * Math.sin(p2) + 0.3) * 0.4;
    d[i] = (tone + edge.run(tone) * 0.35) * (0.75 + sway * 9) + grit.run(w) * 0.22;
  }
  yield;
  return level(seamless(c), 0.2);
}

/** A blowtorch the size of an arm. */
export function* jetLoop(seed: number): Job {
  const c = blank(1.6, 2);
  for (const [k, d] of c.ch.entries()) {
    const rng = new Rng(seed + k);
    const low = new Svf().set(150, 1.4), mid = new Svf().set(620, 1), top = new Svf().set(2300, 0.9);
    let flutter = 0;
    for (let i = 0; i < d.length; i++) {
      const w = rng.next() * 2 - 1;
      flutter += (w - flutter) * 0.012;
      d[i] = Math.tanh((low.run(w) * 3.4 + mid.run(w) * 1.5 + top.run(w) * 0.34) * (1 + flutter * 3.2));
    }
    yield;
  }
  return level(seamless(c), 0.2);
}

/** Eleven blade slaps a second, over a turbine. */
export function* rotorLoop(seed: number): Job {
  const rng = new Rng(seed);
  const c = blank(6 / 11, 1);
  const d = c.ch[0]!, n = d.length;
  const lp = new Svf().set(210, 1.1);
  for (let i = 0; i < n * 2; i++) {
    const t = ((i * 6) / n) % 1;
    const slap = Math.exp(-t * 9) * Math.min(1, t * 60);
    const x = (rng.next() * 2 - 1) * (0.1 + 1.5 * slap) + Math.sin(TAU * 41 * t * 0.09) * slap * 2.2;
    const y = lp.run(x);
    if (i >= n) d[i - n] = y + Math.sin((TAU * 990 * i) / n) * 0.02;
  }
  yield;
  return level(c, 0.2);
}

/** A held horn: two reeds with many overtones. Lorries get a deep chord. */
export function* horn(lorry: boolean): Job {
  // Whole numbers of waves in half a second, so it loops.
  const tones = lorry ? [166, 208, 250] : [416, 524];
  const c = blank(0.5, 1);
  const d = c.ch[0]!;
  for (const f of tones) {
    for (let h = 1; h * f < 7000; h++) {
      if (h % 5 === 0) yield;
      const near = Math.exp(-(((h * f - (lorry ? 900 : 2500)) / (lorry ? 900 : 1400)) ** 2));
      const a = (0.35 / h + near * 0.42) * (h % 2 ? 1 : 0.72);
      for (let i = 0; i < d.length; i++) d[i]! += a * Math.sin((TAU * f * h * i) / SR + h * 1.3);
    }
    yield;
  }
  return level(c, 0.22);
}

// --- One-shots ------------------------------------------------------------------------------------

/** A car going by: air torn past the window, dropping in pitch as it leaves. big is a lorry. */
export function* whoosh(big: boolean, seed: number): Job {
  const c = blank(big ? 0.95 : 0.55, 1);
  const rng = new Rng(seed);
  const d = c.ch[0]!;
  const a = new Svf(), b = new Svf().set(big ? 62 : 95, 1.4), lp = new Svf();
  for (let i = 0; i < d.length; i++) {
    const t = i / d.length;
    const w = rng.next() * 2 - 1;
    const env = t < 0.3 ? smoothstep(t / 0.3) ** 2 : (1 - (t - 0.3) / 0.7) ** 2.1;
    a.set(lerp(big ? 1200 : 1900, big ? 260 : 420, smoothstep((t - 0.18) / 0.35)), 1.1);
    lp.set(lerp(5200, 1400, t), 0.8);
    lp.run(w);
    d[i] = (a.run(w) * 1.1 + lp.low * 0.35) * env + b.run(w) * Math.exp(-(((t - 0.31) / 0.12) ** 2)) * (big ? 5 : 3);
  }
  yield;
  return peak(c);
}

/** Metal dragged along metal: a set of ringing plates, struck at random many times a second. */
export function* scrape(hard: boolean, seed: number): Job {
  const c = blank(hard ? 0.62 : 0.4, 1);
  const rng = new Rng(seed);
  const d = c.ch[0]!;
  const plates = Array.from({ length: 11 }, () => new Svf().set(rng.range(620, 4700), rng.range(9, 30)));
  const gain = plates.map(() => rng.range(0.3, 1));
  const body = new Svf().set(hard ? 190 : 260, 2);
  let grip = 0, next = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / d.length;
    if (i >= next) {
      grip = rng.range(0.3, 1);
      next = i + SR * rng.range(0.003, 0.016);
    }
    grip *= 0.9965;
    const w = (rng.next() * 2 - 1) * grip;
    let y = 0;
    for (let k = 0; k < plates.length; k++) y += plates[k]!.run(w) * gain[k]!;
    const env = Math.min(1, t * 40) * (1 - t) ** 1.3;
    d[i] = Math.tanh((y * 0.55 + w * 0.5 + body.run(w) * 2) * 1.4) * env;
    if (i % SLICE === 0) yield;
  }
  return peak(c, hard ? 0.95 : 0.8);
}

/** Bumper meets bumper. */
export function* thud(seed: number): Job {
  const c = blank(0.34, 1);
  const rng = new Rng(seed);
  const d = c.ch[0]!;
  const crunch = new Svf().set(700, 1.6);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    ph += (TAU * (46 + 85 * Math.exp(-t * 26))) / SR;
    d[i] = Math.tanh(Math.sin(ph) * Math.exp(-t * 15) * 2.2 + crunch.run(rng.next() * 2 - 1) * Math.exp(-t * 30) * 1.6);
  }
  yield;
  return peak(c);
}

/** Expansion joint under the wheels: front axle, then rear. */
export function* joint(seed: number): Job {
  const c = blank(0.12, 1);
  const rng = new Rng(seed);
  const d = c.ch[0]!;
  const lp = new Svf().set(150, 1.8);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    d[i] = lp.run((rng.next() * 2 - 1) * Math.exp(-t * 90) * 6) + Math.sin(TAU * 74 * t) * Math.exp(-t * 42) * 0.8;
  }
  yield;
  return peak(c);
}

/** Boom, buckling steel, then glass and small parts raining down between the houses. */
export function* crash(seed: number): Job {
  const dry = blank(3, 2);
  const rng = new Rng(seed);
  const n = dry.ch[0]!.length;
  const hits = Array.from({ length: 9 }, (_, i) => [i === 0 ? 0 : rng.range(0.02, 0.62) ** 1.4, i === 0 ? 1.4 : rng.range(0.25, 0.8)] as const);
  for (const [side, d] of dry.ch.entries()) {
    const plates = Array.from({ length: 13 }, () => new Svf().set(rng.range(180, 3600), rng.range(5, 22)));
    const gain = plates.map(() => rng.range(0.3, 1));
    let ph = side * 0.4;
    for (let i = 0; i < Math.min(n, SR * 1.5); i++) {
      const t = i / SR;
      let push = 0;
      for (const [at, a] of hits) if (t >= at && t < at + 0.3) push += a * Math.exp(-(t - at) * 34);
      const w = (rng.next() * 2 - 1) * push;
      let y = 0;
      for (let k = 0; k < plates.length; k++) y += plates[k]!.run(w) * gain[k]!;
      ph += (TAU * (31 + 60 * Math.exp(-t * 9))) / SR;
      d[i] = Math.tanh(y * 0.8 + w * 1.5) + Math.tanh(Math.sin(ph) * 2.4) * Math.exp(-t * 4.2) * 0.85;
      if (i % SLICE === 0) yield;
    }
  }
  // Glass.
  for (let k = 0; k < 130; k++) {
    if (k % 20 === 0) yield;
    const at = Math.floor(SR * (0.03 + rng.next() ** 1.8 * 1.5)), f = rng.range(2300, 8600), tail = rng.range(0.012, 0.07), a = rng.range(0.03, 0.2) * Math.exp(-at / SR), pan = rng.next();
    for (let i = 0; i < SR * tail * 5 && at + i < n; i++) {
      const v = a * Math.sin((TAU * f * i) / SR) * Math.exp(-i / (SR * tail));
      dry.ch[0]![at + i]! += v * (1 - pan);
      dry.ch[1]![at + i]! += v * pan;
    }
  }
  yield;
  // The street answers: a few long echoes, each one duller.
  for (const [k, d] of dry.ch.entries()) {
    const wet = new Float32Array(n);
    for (const [ms, g] of [[61, 0.42], [83, 0.36], [113, 0.3], [149, 0.24]] as const) {
      const delay = Math.round((SR * (ms + k * 5)) / 1000);
      const line = new Float32Array(n);
      let lp = 0;
      for (let i = delay; i < n; i++) {
        lp += (d[i - delay]! + line[i - delay]! * 0.62 - lp) * 0.24;
        line[i] = lp;
        wet[i]! += lp * g;
      }
      yield;
    }
    for (let i = 0; i < n; i++) d[i] = Math.tanh((d[i]! + wet[i]!) * 0.9) * (1 - smoothstep((i / n - 0.7) / 0.3));
  }
  return peak(dry, 0.98);
}

/** near: the crack first, then the roll. Far away only the roll arrives. */
export function* thunder(near: boolean, seed: number): Job {
  const c = blank(near ? 5 : 6, 2);
  for (const [k, d] of c.ch.entries()) {
    const rng = new Rng(seed);
    const side = new Rng(seed + 90 + k);
    const swells = Array.from({ length: near ? 7 : 9 }, (_, i) => [i === 0 ? 0.02 : rng.range(0.1, near ? 3 : 4), rng.range(0.35, 1) * (i === 0 && near ? 1.6 : 1), rng.range(0.25, 0.9)] as const);
    const low = new Svf(), deep = new Svf().set(48, 1.2);
    for (let i = 0; i < d.length; i++) {
      const t = i / SR;
      let env = 0;
      for (const [at, a, len] of swells) if (t > at) env += a * Math.min(1, (t - at) * 22) * Math.exp(-(t - at) / len);
      const w = side.next() * 2 - 1;
      if (i % 64 === 0) low.set((near ? 1500 : 420) * Math.exp(-t * (near ? 1.3 : 0.4)) + 90, 0.7);
      low.run(w);
      d[i] = (low.low * 1.3 + deep.run(w) * 2.4) * env + (near ? w * Math.exp(-t * 26) * 1.3 : 0);
      if (i % SLICE === 0) yield;
    }
    const fade = Math.round(SR * 1.2);
    for (let i = 0; i < fade; i++) d[d.length - 1 - i]! *= i / fade;
  }
  return peak(c, 0.95);
}

/** The valve opens and the mixture lights. */
export function* ignite(seed: number): Job {
  const c = blank(0.6, 1);
  const rng = new Rng(seed);
  const d = c.ch[0]!;
  const bp = new Svf(), low = new Svf().set(82, 1.3);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, w = rng.next() * 2 - 1;
    bp.set(420 + 2900 * smoothstep(t / 0.3), 1.5);
    d[i] = bp.run(w) * smoothstep(t / 0.05) * Math.exp(-t * 6.5) + low.run(w) * Math.exp(-(((t - 0.07) / 0.06) ** 2)) * 5;
  }
  yield;
  return peak(c);
}

/** Dogs engaging in the gearbox. */
export function* shift(seed: number): Job {
  const c = blank(0.12, 1);
  const rng = new Rng(seed);
  const d = c.ch[0]!;
  const ring = new Svf().set(1750, 9), box = new Svf().set(210, 3);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const w = (rng.next() * 2 - 1) * (Math.exp(-t * 260) + (t > 0.026 ? 0.8 * Math.exp(-(t - 0.026) * 200) : 0));
    d[i] = ring.run(w) * 0.5 + box.run(w) * 2.4 + w * 0.3;
  }
  yield;
  return peak(c);
}

/** A soft struck bar. The near-miss chain climbs a scale with it. */
export function* chime(): Job {
  const c = blank(0.5, 1);
  const d = c.ch[0]!;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    d[i] = (Math.sin(TAU * 520 * t) * Math.exp(-t * 11) + Math.sin(TAU * 1040 * t) * 0.35 * Math.exp(-t * 17) + Math.sin(TAU * 2860 * t) * 0.16 * Math.exp(-t * 44)) * Math.min(1, t * 700);
  }
  yield;
  return peak(c, 0.8);
}

/** A small dry click for buttons. */
export function* click(seed: number): Job {
  const c = blank(0.05, 1);
  const rng = new Rng(seed);
  const d = c.ch[0]!;
  const bp = new Svf().set(1500, 3);
  for (let i = 0; i < d.length; i++) d[i] = bp.run((rng.next() * 2 - 1) * Math.exp(-i / (SR * 0.0022))) * clamp(i / 8, 0, 1);
  yield;
  return peak(c, 0.7);
}
