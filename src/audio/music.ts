import { clamp, lerp } from '../core/math';
import { Rng } from '../core/Rng';
import { blank, type Clip, type Job, level, peak, Svf } from './synth';

/**
 * The song, as six recordings of exactly the same length that play on top of each other. The game only
 * turns them up and down, so nothing can ever drift out of time. A minor, eight bars, 125 beats a minute.
 */
export const BPM = 125;
export const BEAT = 60 / BPM;
export const STEP = BEAT / 4;
const BARS = 8;
const STEPS = BARS * 16;
/** Length of the song in seconds. */
export const SONG = STEPS * STEP;
export const STEMS = ['pad', 'bass', 'drums', 'arp', 'lead', 'over'] as const;
export type Stem = (typeof STEMS)[number];

const TAU = Math.PI * 2;
const LOW = 24000;
const HIGH = 32000;
export const hertz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** One chord per bar: its bass note, and four notes around middle C. */
export const CHORDS: readonly { root: number; notes: readonly [number, number, number, number] }[] = [
  { root: 33, notes: [57, 60, 64, 67] }, { root: 33, notes: [57, 60, 64, 71] },
  { root: 29, notes: [57, 60, 64, 65] }, { root: 29, notes: [55, 60, 65, 69] },
  { root: 38, notes: [57, 60, 62, 65] }, { root: 38, notes: [57, 62, 64, 65] },
  { root: 28, notes: [55, 59, 64, 67] }, { root: 31, notes: [55, 59, 62, 69] },
];

/** [step, note, length in steps] */
const TUNE: [number, number, number][] = [
  [0, 76, 6], [6, 74, 2], [8, 72, 6], [14, 74, 2], [16, 76, 9], [26, 69, 6],
  [32, 72, 6], [38, 74, 2], [40, 76, 6], [46, 79, 2], [48, 81, 11], [60, 79, 4],
  [64, 77, 6], [70, 76, 2], [72, 74, 6], [78, 76, 2], [80, 77, 7], [88, 81, 8],
  [96, 79, 6], [102, 76, 2], [104, 71, 8], [112, 74, 6], [118, 79, 2], [120, 83, 4], [124, 81, 2], [126, 79, 2],
];

/** A sawtooth without the harsh ringing that a plain one has at this sample rate. p is its phase, 0 to 1. */
const saw = (p: number, dp: number): number => {
  let y = 2 * p - 1;
  if (p < dp) {
    const x = p / dp;
    y -= x + x - x * x - 1;
  } else if (p > 1 - dp) {
    const x = (p - 1) / dp;
    y -= x * x + x + x + 1;
  }
  return y;
};

/** Everything breathes with the kick drum, also while the drums themselves are silent. */
const pump = (beats: number, depth: number): number => 1 - depth * (1 - Math.min(1, (beats % 1) / 0.62)) ** 2;

/** Echoes that run round the loop, so its end leads into its beginning. */
const echo = (c: Clip, steps: number, back: number, taps: number): void => {
  const n = c.ch[0]!.length, gap = Math.round(steps * STEP * c.sr);
  const dry = c.ch.map((d) => d.slice());
  for (let k = 1; k <= taps; k++) {
    c.ch.forEach((d, side) => {
      // From one ear to the other and back.
      const from = dry[k % 2 ? 1 - side : side] ?? dry[0]!, g = back ** k * (side === k % 2 ? 1.25 : 0.55);
      for (let i = 0, j = (k * gap) % n; i < n; i++, j = j + 1 === n ? 0 : j + 1) d[j]! += from[i]! * g;
    });
  }
};

function* pad(): Job {
  const c = blank(SONG, 2, LOW), n = c.ch[0]!.length, bar = n / BARS;
  const rng = new Rng(3);
  for (let b = 0; b < BARS; b++) {
    const len = Math.round(bar * 1.18);
    for (const [k, note] of CHORDS[b]!.notes.entries()) {
      for (let v = 0; v < 4; v++) {
        const f = hertz(note) * 2 ** (((v - 1.5) * 0.085 + rng.range(-0.012, 0.012)) / 12), dp = f / LOW;
        const right = 0.5 + (v - 1.5) * 0.27, filter = new Svf();
        let p = rng.next();
        for (let i = 0; i < len; i++) {
          if (i % 64 === 0) filter.set(620 + 460 * Math.sin(((b * bar + i) / n) * TAU * 2 + k), 0.75, LOW);
          filter.run(saw(p, dp));
          p += dp;
          if (p >= 1) p -= 1;
          const j = (b * bar + i) % n;
          const g = Math.min(1, i / 5200, (len - i) / (len - bar)) * pump(j / (4 * STEP * LOW), 0.62);
          c.ch[0]![j]! += filter.low * g * (1 - right);
          c.ch[1]![j]! += filter.low * g * right;
        }
      }
      yield;
    }
  }
  return level(c, 0.12);
}

function* bass(): Job {
  const c = blank(SONG, 1, LOW), d = c.ch[0]!, n = d.length, st = STEP * LOW;
  for (let s = 0; s < STEPS; s++) {
    const k = s % 4, bar = Math.floor(s / 16);
    // A gallop: long, short, short.
    if (k === 1) continue;
    const { root } = CHORDS[bar]!;
    const hop = s % 16 === 15 || s % 32 === 27 ? 12 : 0;
    const f = hertz(root + hop), dp = f / LOW, vel = k === 0 ? 0.85 : k === 2 ? 0.72 : 1;
    const len = Math.round(st * (k === 0 ? 1.7 : 0.92));
    const filter = new Svf(), second = new Svf();
    let p = 0.25, q = 0.6, u = 0;
    for (let i = 0; i < len; i++) {
      if (i % 32 === 0) {
        const cut = 260 + 2900 * vel * Math.exp((-i / LOW) * 11);
        filter.set(cut, 1.5, LOW);
        second.set(cut * 1.2, 0.7, LOW);
      }
      filter.run(saw(p, dp) * 0.6 + saw(q, dp * 1.006) * 0.5);
      second.run(filter.low);
      p = (p + dp) % 1;
      q = (q + dp * 1.006) % 1;
      u = (u + dp) % 1;
      const g = Math.min(1, i / 60, (len - i) / 260) * vel;
      d[(Math.round(s * st) + i) % n]! += (Math.tanh(second.low * 1.8) + 0.34 * Math.sin(u * TAU)) * g;
    }
    if (k === 3) yield;
  }
  return level(c, 0.17);
}

/** A drum kit: each hit is calculated once and then placed. */
function* drums(): Job {
  const c = blank(SONG, 2, HIGH), n = c.ch[0]!.length, st = STEP * HIGH;
  const rng = new Rng(17);
  const hit = (seconds: number, f: (t: number, noise: number) => number): Float32Array => Float32Array.from({ length: Math.round(seconds * HIGH) }, (_, i) => f(i / HIGH, rng.next() * 2 - 1));
  let ph = 0;
  const kick = hit(0.32, (t, w) => {
    ph += (46 + 118 * Math.exp(-t * 38) + 160 * Math.exp(-t * 190)) / HIGH;
    return (Math.tanh(Math.sin(ph * TAU) * 1.7) * Math.exp(-t * 9.5) + w * 0.3 * Math.exp(-t * 420)) * Math.min(1, (0.32 - t) * 40);
  });
  yield;
  const body = new Svf().set(1900, 0.8, HIGH), air = new Svf().set(5200, 0.7, HIGH);
  const snare = [0, 1].map(() => {
    let a = 0;
    return hit(0.42, (t, w) => {
      a += (178 + 90 * Math.exp(-t * 60)) / HIGH;
      // A big room behind it that is shut off sharply.
      const room = 0.34 * Math.exp(-t * 5) * (1 - clamp((t - 0.19) / 0.05, 0, 1));
      const crack = Math.exp(-t * 24) + room;
      return Math.sin(a * TAU) * 0.7 * Math.exp(-t * 26) + (body.run(w) * 1.5 + air.run(w) * 1.0) * crack;
    });
  });
  yield;
  const hp = new Svf().set(8200, 0.9, HIGH);
  const shut = hit(0.06, (t, w) => hp.run(w) * Math.exp(-t * 85) * Math.min(1, (0.06 - t) * 90));
  const open = hit(0.2, (t, w) => hp.run(w) * Math.exp(-t * 17) * Math.min(1, (0.2 - t) * 40));
  const tom = (f: number): Float32Array => {
    let a = 0;
    return hit(0.3, (t, w) => {
      a += (f * (1 + 0.9 * Math.exp(-t * 30))) / HIGH;
      return (Math.sin(a * TAU) * Math.exp(-t * 11) + w * 0.12 * Math.exp(-t * 60)) * Math.min(1, (0.3 - t) * 40);
    });
  };
  const toms = [196, 147, 110].map(tom);
  yield;
  const put = (what: Float32Array, step: number, gain: number, side: 0 | 1 | 2 = 2, pan = 0): void => {
    const at = Math.round(step * st);
    for (let e = 0; e < 2; e++) {
      if (side !== 2 && side !== e) continue;
      const d = c.ch[e]!, g = gain * (e ? 1 + pan : 1 - pan);
      for (let i = 0; i < what.length; i++) d[(at + i) % n]! += what[i]! * g;
    }
  };
  for (let b = 0; b < BARS; b++) {
    const at = b * 16, last = b === 7, half = b === 3;
    for (let q = 0; q < 4; q++) if (!(last && q === 3)) put(kick, at + q * 4, 0.95);
    if (b % 2) put(kick, at + 14.0, 0.55);
    for (const s of last ? [4] : [4, 12]) snare.forEach((x, e) => put(x, at + s, 0.8, e as 0 | 1));
    for (let s = 0; s < 16; s++) {
      if (last && s >= 12) break;
      if (s % 4 === 2) put(open, at + s, 0.3, 2, 0.22);
      else put(shut, at + s, s % 4 === 0 ? 0.16 : 0.24 + (s % 3) * 0.05, 2, 0.22);
    }
    if (half) for (const [i, s] of [13, 14, 15].entries()) put(toms[i]!, at + s, 0.5, 2, i * 0.3 - 0.3);
    if (last) {
      for (const [i, s] of [10, 11, 12, 13, 14, 15].entries()) put(toms[Math.floor(i / 2)]!, at + s, 0.5 + i * 0.05, 2, Math.floor(i / 2) * 0.35 - 0.35);
      snare.forEach((x, e) => put(x, at + 14, 0.6, e as 0 | 1));
    }
    yield;
  }
  return level(c, 0.16);
}

function* arp(): Job {
  const c = blank(SONG, 2, LOW), n = c.ch[0]!.length, st = STEP * LOW;
  const way = [0, 2, 1, 3, 4, 3, 5, 2];
  for (let s = 0; s < STEPS; s++) {
    const { notes } = CHORDS[Math.floor(s / 16)]!;
    const w = way[(s + Math.floor(s / 16) * 2) % 8]!;
    const f = hertz(notes[w % 4]! + 12 + (w > 3 ? 12 : 0)), dp = f / LOW;
    // Every third note is the loud one, against the four of the drums.
    const vel = s % 3 === 0 ? 1 : 0.62, len = Math.round(st * 2.2);
    const filter = new Svf(), right = 0.5 + 0.28 * Math.sin(s * 1.1);
    let p = 0, q = 0.37;
    for (let i = 0; i < len; i++) {
      const t = i / LOW;
      if (i % 32 === 0) filter.set(500 + 4300 * vel * Math.exp(-t * 20), 1.4, LOW);
      filter.run(saw(p, dp) * 0.55 + (q < 0.5 ? 0.35 : -0.35));
      p = (p + dp) % 1;
      q = (q + dp * 0.5) % 1;
      const g = Math.min(1, i / 40, (len - i) / 400) * Math.exp(-t * 11) * vel;
      const j = (Math.round(s * st) + i) % n;
      c.ch[0]![j]! += filter.low * g * (1 - right);
      c.ch[1]![j]! += filter.low * g * right;
    }
    if (s % 4 === 3) yield;
  }
  echo(c, 3, 0.42, 5);
  return level(c, 0.085);
}

function* lead(): Job {
  const c = blank(SONG, 2, LOW), n = c.ch[0]!.length, st = STEP * LOW;
  let was = TUNE[TUNE.length - 1]![1];
  for (const [s, note, long] of TUNE) {
    const len = Math.round(st * long + 1500), filter = new Svf(), body = new Svf();
    const to = hertz(note), from = hertz(was);
    was = note;
    const ph = [0.1, 0.45, 0.8];
    for (let i = 0; i < len; i++) {
      const t = i / LOW;
      // Slides into the note, and trembles once it has settled.
      const f = (from + (to - from) * (1 - Math.exp(-t * 46))) * (1 + 0.0062 * Math.sin(t * TAU * 5.4) * clamp((t - 0.22) * 4, 0, 1));
      if (i % 32 === 0) {
        filter.set(900 + 3200 * Math.exp(-t * 5) + 500 * Math.min(1, t * 2), 0.9, LOW);
        body.set(f * 2, 1.1, LOW);
      }
      let x = 0;
      for (let v = 0; v < 3; v++) {
        const dp = (f * (1 + (v - 1) * 0.0055)) / LOW;
        x += saw(ph[v]!, dp) * (v === 1 ? 0.5 : 0.32);
        ph[v] = (ph[v]! + dp) % 1;
      }
      filter.run(x);
      const y = Math.tanh((filter.low + body.run(x) * 0.25) * 1.3) * Math.min(1, i / 150, (len - i) / 1500);
      const j = (Math.round(s * st) + i) % n;
      c.ch[0]![j]! += y;
      c.ch[1]![j]! += y;
    }
    yield;
  }
  echo(c, 3, 0.36, 4);
  yield;
  return level(c, 0.105);
}

/** Only in OVERDRIVE: a wall of chords, a ride and an octave of bass that never lets go. */
function* over(): Job {
  const c = blank(SONG, 2, HIGH), n = c.ch[0]!.length, st = STEP * HIGH;
  const rng = new Rng(29);
  const stabs: [number, number][] = [[0, 2.6], [3, 2.6], [6, 3.4], [10, 1.6], [12, 3.6]];
  for (let b = 0; b < BARS; b++) {
    const { notes, root } = CHORDS[b]!;
    for (const [s, long] of stabs) {
      const len = Math.round(st * long);
      const L = new Svf(), R = new Svf();
      const voices = [root + 12, ...notes.map((x) => x + 12), notes[0]! + 24].flatMap((note) => [-0.16, -0.05, 0.06, 0.17].map((off) => ({ p: rng.next(), dp: (hertz(note) * 2 ** (off / 12)) / HIGH, r: 0.5 + off * 2.6 })));
      for (let i = 0; i < len; i++) {
        const t = i / HIGH;
        if (i % 32 === 0) {
          const cut = 2100 + 6500 * Math.exp(-t * 7);
          L.set(cut, 0.8, HIGH);
          R.set(cut, 0.8, HIGH);
        }
        let l = 0, r = 0;
        for (const v of voices) {
          const y = saw(v.p, v.dp);
          v.p += v.dp;
          if (v.p >= 1) v.p -= 1;
          l += y * (1 - v.r);
          r += y * v.r;
        }
        L.run(l);
        R.run(r);
        const j = (Math.round((b * 16 + s) * st) + i) % n;
        const g = Math.min(1, i / 50, (len - i) / 500) * pump(j / (4 * st), 0.75) * 0.16;
        c.ch[0]![j]! += L.low * g;
        c.ch[1]![j]! += R.low * g;
      }
      yield;
    }
    const low = new Svf();
    for (let s = 0; s < 16; s++) {
      const dp = hertz(root + (s % 2 ? 24 : 12)) / HIGH, len = Math.round(st * 0.85);
      let p = 0;
      for (let i = 0; i < len; i++) {
        if (i % 32 === 0) low.set(400 + 2600 * Math.exp((-i / HIGH) * 20), 1.3, HIGH);
        low.run(saw(p, dp));
        p = (p + dp) % 1;
        const j = (Math.round((b * 16 + s) * st) + i) % n, y = low.low * 0.42 * Math.min(1, i / 50, (len - i) / 300) * pump(j / (4 * st), 0.6);
        c.ch[0]![j]! += y;
        c.ch[1]![j]! += y;
      }
    }
    const ride = [new Svf().set(7400, 1.6, HIGH), new Svf().set(9300, 1.6, HIGH)];
    for (let s = 0; s < 16; s += 2) {
      for (let i = 0; i < 5200; i++) {
        const g = Math.exp((-i / HIGH) * 15) * (s % 4 ? 0.34 : 0.2), j = (Math.round((b * 16 + s) * st) + i) % n;
        c.ch[0]![j]! += ride[0]!.run(rng.next() * 2 - 1) * g;
        c.ch[1]![j]! += ride[1]!.run(rng.next() * 2 - 1) * g;
      }
    }
    yield;
  }
  return level(c, 0.15);
}

/** Air drawn in before the drop. It ends at its loudest, so it is started early enough to end on the beat. */
export const RISE = 1.2;
function* rise(): Job {
  const c = blank(RISE, 2, LOW), rng = new Rng(71);
  c.ch.forEach((d, e) => {
    const f = new Svf();
    let p = 0;
    for (let i = 0; i < d.length; i++) {
      const k = i / d.length;
      if (i % 32 === 0) f.set(lerp(300, 7000, k ** 2), 2.2, LOW);
      p += (110 * 2 ** (k * 3)) / LOW;
      d[i] = (f.run(rng.next() * 2 - 1) + 0.18 * Math.sin(p * TAU + e)) * k ** 1.7 * Math.min(1, (d.length - i) / 200);
    }
  });
  yield;
  return peak(c, 0.8);
}

/** The drop itself: a boom that falls away under a wash of metal. */
function* boom(): Job {
  const c = blank(2.6, 2, HIGH), rng = new Rng(73);
  c.ch.forEach((d, e) => {
    const f = new Svf().set(6000 + e * 700, 0.6, HIGH), g = new Svf().set(1500, 0.6, HIGH);
    let p = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / HIGH, w = rng.next() * 2 - 1;
      p += (34 + 110 * Math.exp(-t * 9)) / HIGH;
      const end = Math.min(1, (d.length - i) / 9000);
      d[i] = (Math.tanh(Math.sin(p * TAU) * 2) * 0.8 * Math.exp(-t * 2.6) + f.run(w) * 0.5 * Math.exp(-t * 2.2) + g.run(w) * 0.4 * Math.exp(-t * 7)) * end * Math.min(1, i / 30);
    }
  });
  yield;
  return peak(c, 0.9);
}

export const SONG_RECIPES: [name: string, make: () => Job][] = [['pad', pad], ['bass', bass], ['drums', drums], ['arp', arp], ['lead', lead], ['over', over], ['rise', rise], ['boom', boom]];
