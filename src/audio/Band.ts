import { BEAT, CHORDS, hertz, RISE, SONG, STEMS, type Stem } from './music';

/** What the game is doing, as far as the band cares. */
export interface Mood {
  scene: 'menu' | 'drive' | 'wreck';
  /** Near misses in a row. 1 is none. */
  combo: number;
  overdrive: boolean;
  /** 0 to 1, how fast the car is. */
  pace: number;
}

/** From how many near misses each layer joins in. */
const JOINS: Record<Stem, number> = { pad: 1, bass: 1, drums: 3, arp: 5, lead: 8, over: 99 };
const LEVEL: Record<Stem, number> = { pad: 0.62, bass: 0.9, drums: 1, arp: 0.95, lead: 0.9, over: 1 };
/** Nobody hears a change that comes sooner than this, and the drop needs a breath before it. */
const SOON = 0.03;
const BREATH = 0.34;

/** How loud each layer should be. Pure, so a test can check the whole table. */
export const arrange = (m: Mood, out: Record<Stem, number>): Record<Stem, number> => {
  for (const s of STEMS) {
    let g = 0;
    if (m.scene === 'menu') g = s === 'pad' ? 0.6 : s === 'arp' ? 0.2 : 0;
    else if (m.scene === 'wreck') g = s === 'pad' ? 0.75 : 0;
    else if (m.overdrive) g = s === 'pad' ? 0.3 : LEVEL[s];
    else if (m.combo >= JOINS[s]) g = LEVEL[s];
    out[s] = g;
  }
  return out;
};

/** The next moment on a grid of the song that lies at least wait after now. */
export const onGrid = (now: number, start: number, grid: number, wait: number): number => start + Math.ceil((now + wait - start) / grid - 1e-6) * grid;

/**
 * Plays the song. All layers run from the first moment to the last, and every change is handed to the
 * audio thread ahead of time for the beat it belongs to, so it lands there however busy the page is.
 */
export class Band {
  /** When the song began, on the clock of the sound card. */
  readonly start: number;
  /** The beat on which OVERDRIVE breaks loose. */
  drop = Infinity;
  private gains = {} as Record<Stem, GainNode>;
  private want = {} as Record<Stem, number>;
  private next = {} as Record<Stem, number>;
  private tone: BiquadFilterNode;
  private duckGain: GainNode;
  private cut = 0;
  private over = false;
  private scene: Mood['scene'] = 'menu';

  constructor(
    private ctx: BaseAudioContext,
    out: AudioNode,
    buffer: (name: string) => AudioBuffer,
    private shot: (name: 'rise' | 'boom', at: number, from: number) => void,
  ) {
    this.start = ctx.currentTime + 0.08;
    this.duckGain = ctx.createGain();
    this.duckGain.connect(out);
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 900;
    this.tone.Q.value = 0.5;
    this.tone.connect(this.duckGain);
    for (const s of STEMS) {
      const src = ctx.createBufferSource();
      src.buffer = buffer(s);
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = this.want[s] = 0;
      src.connect(g).connect(this.tone);
      src.start(this.start);
      this.gains[s] = g;
    }
  }

  /** Beats since the song began, with the fraction. */
  get beat(): number {
    return (this.ctx.currentTime - this.start) / BEAT;
  }

  private to(s: Stem, v: number, at: number, tau: number): void {
    this.want[s] = v;
    const { gain } = this.gains[s];
    gain.cancelScheduledValues(at);
    gain.setTargetAtTime(v, at, tau);
  }

  update(m: Mood): void {
    const now = this.ctx.currentTime;
    const beat = onGrid(now, this.start, BEAT, SOON);
    if (m.scene === 'wreck' && this.scene !== 'wreck') {
      // Everything stops at once. Only the chord hangs in the air, as if heard through a wall.
      for (const s of STEMS) this.gains[s].gain.cancelScheduledValues(now);
      for (const s of STEMS) if (s !== 'pad') this.to(s, 0, now, s === 'bass' ? 0.5 : 0.05);
    }
    if (m.overdrive !== this.over) {
      this.over = m.overdrive;
      if (m.overdrive) {
        // A breath of silence, then all of it at once.
        this.drop = onGrid(now, this.start, BEAT, BREATH);
        for (const s of STEMS) this.gains[s].gain.cancelScheduledValues(now);
        arrange(m, this.next);
        for (const s of STEMS) {
          this.gains[s].gain.setTargetAtTime(s === 'pad' ? 0.2 : 0, now, 0.025);
          this.gains[s].gain.setTargetAtTime((this.want[s] = this.next[s]), this.drop, 0.004);
        }
        this.shot('rise', now + 0.01, RISE - (this.drop - now - 0.01));
        this.shot('boom', this.drop, 0);
      } else this.drop = Infinity;
    }
    this.scene = m.scene;
    arrange(m, this.next);
    for (const s of STEMS) {
      const v = this.next[s];
      if (v !== this.want[s]) this.to(s, v, m.scene === 'drive' ? beat : now + SOON, m.scene === 'drive' ? (v > this.want[s] ? 0.012 : 0.09) : 0.35);
    }
    // Speed and combo open the sound up. A wreck closes it.
    const cut = m.scene === 'menu' ? 1100 : m.scene === 'wreck' ? 320 : m.overdrive ? 15000 : 1500 + 5500 * m.pace + 900 * m.combo;
    if (Math.abs(cut - this.cut) > this.cut * 0.04) {
      this.cut = cut;
      this.tone.frequency.setTargetAtTime(cut, now, m.scene === 'wreck' ? 0.09 : 0.25);
    }
  }

  /** Steps back for a moment, so an impact is heard. */
  duck(depth: number): void {
    const { gain } = this.duckGain, now = this.ctx.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(1 - depth, now, 0.012);
    gain.setTargetAtTime(1, now + 0.12, 0.28);
  }

  /** The nth note up the chord that is playing at a given moment, in Hz, from the A above middle C. */
  note(at: number, n: number): number {
    const bar = Math.floor((((at - this.start) % SONG) + SONG) % SONG / (BEAT * 4)) % CHORDS.length;
    const { notes } = CHORDS[bar]!;
    return hertz(notes[n % 4]! + 12 * (1 + Math.floor(n / 4)));
  }

  /** When a note that is wanted now should sound: on the next sixteenth. */
  soon(): number {
    return onGrid(this.ctx.currentTime, this.start, BEAT / 4, 0.004);
  }
}
