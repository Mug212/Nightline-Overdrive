import type { EngineKind } from '../config/vehicles';
import { WEATHER, type WeatherKind } from '../config/weather';
import type { EventBus } from '../core/events';
import { clamp, damp, lerp } from '../core/math';
import { Rng } from '../core/Rng';
import type { Settings, ViewSetting } from '../safety/SafeStorage';
import type { Sim } from '../sim/Sim';
import type { PassKind } from '../sim/types';
import { MAX_VEHICLES } from '../sim/Traffic';
import type { Baked } from './bake';
import { Band, type Mood } from './Band';
import BakeWorker from './bake?worker&inline';
import { BEAT, STEMS } from './music';
import { listOf, NEEDED, type Order, RECIPES } from './recipes';
import { type Clip, ENGINE_RPM, engineCycles, type Job } from './synth';

/** Always-running recordings beside the engine. Silent until something turns them up. */
const LOOPS = ['air', 'wet', 'road', 'rain', 'drizzle', 'squeal', 'jet', 'rotor'] as const;
type Loop = (typeof LOOPS)[number];
/** The pitch of the recorded chime, Hz. */
const CHIME = 520;
/** What each camera hears. cut and wrap are low-pass filters on the engine and on the outside world. */
type Figure = readonly (readonly [step: number, up: number, pan: number, gain: number])[];
/** What each kind of pass plays: sixteenth, semitones up, side, loudness. */
const FIGURES: Record<PassKind, Figure> = {
  near: [[0, 0, 0.25, 0.2]],
  insane: [[0, 0, 0.25, 0.3], [1, 12, 0.25, 0.22]],
  thread: [[0, 0, -0.8, 0.28], [0, 7, 0.8, 0.28], [2, 12, 0, 0.3]],
  ghost: [[0, 12, 0.7, 0.3], [1, 7, 0.2, 0.22], [2, 0, -0.5, 0.18]],
  kiss: [[0, 0, 0.6, 0.24], [1, 5, 0.3, 0.24], [2, 7, 0, 0.24], [3, 12, -0.2, 0.28]],
  last: [[0, 0, 0, 0.3], [0.5, 12, 0, 0.3], [1, 0, 0, 0.26], [1.5, 12, 0, 0.32]],
};
const EARS: Record<ViewSetting, { engine: number; cut: number; outside: number; wrap: number; roof: number; rotor: number }> = {
  chase: { engine: 1, cut: 9000, outside: 0.8, wrap: 11000, roof: 0.1, rotor: 0 },
  hood: { engine: 0.95, cut: 6500, outside: 1.1, wrap: 12000, roof: 0.1, rotor: 0 },
  cockpit: { engine: 0.9, cut: 2100, outside: 0.8, wrap: 1500, roof: 1, rotor: 0 },
  heli: { engine: 0.42, cut: 2600, outside: 0.45, wrap: 4000, roof: 0, rotor: 0.3 },
};
const MAX_SHOTS = 16;
/** Idle, the speed just after pulling away, and the most, in turns per minute. */
const REVS: Record<EngineKind, [idle: number, low: number, top: number]> = { v8: [950, 1900, 8550], six: [900, 1850, 8000], four: [1250, 2300, 8800], twelve: [1050, 2200, 9100], three: [1050, 2000, 7600], diesel: [800, 1500, 5600] };

/** A parameter that is sent to the audio thread only when it has really changed. */
class Dial {
  private last = NaN;
  constructor(
    private param: AudioParam,
    private tau: number,
  ) {}

  to(v: number, now: number): void {
    if (Math.abs(v - this.last) <= Math.max(0.0004, Math.abs(v) * 0.006)) return;
    this.last = v;
    this.param.setTargetAtTime(v, now, this.tau);
  }
}

interface Voice {
  src: AudioBufferSourceNode;
  out: GainNode;
  rate: AudioParam;
  gain: Dial;
  rpm: number;
}

interface Ambient {
  gain: Dial;
  rate: Dial;
  hz: Dial | null;
}

/** Everything the player hears. Built from code, started by the first tap, and never allowed to break the game. */
export class Sound {
  private ctx: BaseAudioContext | null = null;
  private helper: Worker | null = null;
  private raw = new Map<string, Clip>();
  private buffers = new Map<string, AudioBuffer>();
  private todo: { name: string; make: () => Job; job: Job | null }[] = [];
  private asked = new Set<EngineKind>();
  private engine: EngineKind = 'v8';
  /** Whose recordings are playing. */
  private playing: EngineKind | null = null;
  /** Seconds left of the blip that introduces an engine. */
  private blip = 0;
  private rng = new Rng(808);
  private master!: GainNode;
  private music!: GainNode;
  private band: Band | null = null;
  private mood: Mood = { scene: 'menu', combo: 1, overdrive: false, pace: 0 };
  private engineBus!: GainNode;
  private engineCut!: BiquadFilterNode;
  private fx!: GainNode;
  private world!: GainNode;
  private worldCut!: BiquadFilterNode;
  private voices: Voice[] = [];
  private loops = {} as Record<Loop, Ambient>;
  private whine!: { hz: Dial; gain: Dial };
  private engineTone!: Dial;
  private worldTone!: Dial;
  /** How loud the walls of a tunnel throw everything back. */
  private echo!: Dial;
  private sentRpm = 0;
  private shots = 0;
  private started = false;
  /** The game is paused, or the page is out of sight. Either one is silence. */
  private paused = false;
  private hidden = false;
  private quiet = false;
  private rpm = 950;
  private load = 0;
  private wasBraking = false;
  /** Seconds left of the gap in the engine note while the next gear goes in. */
  private cut = 0;
  private seam = 0;
  private hornAt = -9;
  private clock = 0;
  private near = new Float32Array(MAX_VEHICLES);
  private seen = new Int32Array(MAX_VEHICLES);
  private sky = { rain: 0, wet: 0, snow: 0, wind: 0 };
  private kind: WeatherKind = 'rain';
  private frame = 0;

  constructor(
    private settings: Settings,
    private fail: (e: unknown) => void = () => {},
    private open: () => BaseAudioContext | null = openContext,
  ) {}

  // --- Building ---------------------------------------------------------------------------------

  /** Starts calculating the recordings on another core. */
  prepare(engine: EngineKind): void {
    this.engine = engine;
    this.order({ engine, rest: true });
  }

  /** Another car. Its engine takes over as soon as it has been calculated. blip lets it be heard at once. */
  setEngine(engine: EngineKind, blip: boolean): void {
    if (blip) this.blip = 1.3;
    if (engine === this.engine) return;
    this.engine = engine;
    this.order({ engine, rest: false });
  }

  private order(o: Order): void {
    if (this.asked.has(o.engine)) return;
    this.asked.add(o.engine);
    const fresh = listOf(o).map(([name, make]) => ({ name, make, job: null }));
    this.todo = [...this.todo, ...fresh];
    // A worker that is still busy does this next.
    if (this.helper) return this.helper.postMessage(o);
    try {
      const w = new BakeWorker();
      this.helper = w;
      w.onmessage = (e: MessageEvent<Baked>) => {
        const { name, clip } = e.data;
        this.raw.set(name, clip);
        this.todo = this.todo.filter((t) => t.name !== name);
        if (!this.todo.length) this.dismiss();
      };
      w.onerror = (e) => {
        e.preventDefault();
        this.dismiss();
      };
      // Some embedded frames accept a worker and never run it.
      const all = this.todo.length;
      setTimeout(() => this.helper === w && this.todo.length >= all && this.dismiss(), 6000);
      w.postMessage(o);
    } catch {
      this.helper = null;
    }
  }

  /** No worker, or no more work for it. Whatever is left is calculated here, a slice at a time. */
  private dismiss(): void {
    this.helper?.terminate();
    this.helper = null;
  }

  /** Works on the recordings for at most ms, unless a worker is doing it. Returns true when all of them exist. */
  build(ms: number): boolean {
    if (this.helper) return false;
    const end = performance.now() + ms;
    while (this.todo.length) {
      const t = this.todo[0]!;
      t.job ??= t.make();
      const r = t.job.next();
      if (r.done) {
        this.raw.set(t.name, r.value);
        this.todo.shift();
      }
      if (performance.now() >= end) break;
    }
    return this.todo.length === 0;
  }

  private has(name: string): boolean {
    return this.raw.has(name) || this.buffers.has(name);
  }

  private buffer(name: string): AudioBuffer | null {
    const have = this.buffers.get(name);
    if (have) return have;
    const clip = this.raw.get(name);
    if (!clip || !this.ctx) return null;
    const b = this.ctx.createBuffer(clip.ch.length, clip.ch[0]!.length, clip.sr);
    clip.ch.forEach((d, i) => b.copyToChannel(d, i));
    this.buffers.set(name, b);
    this.raw.delete(name);
    return b;
  }

  /** Browsers allow sound only after a tap or a key. Safe to call on every one. */
  unlock(): void {
    try {
      if (!this.ctx) {
        this.ctx = this.open();
        if (!this.ctx) return;
        this.wireUp(this.ctx);
      }
      if (!this.quiet) this.wake();
    } catch (e) {
      this.ctx = null;
      this.fail(e);
    }
  }

  private wireUp(ctx: BaseAudioContext): void {
    const gain = (v: number, to: AudioNode): GainNode => {
      const g = ctx.createGain();
      g.gain.value = v;
      g.connect(to);
      return g;
    };
    const low = (hz: number, to: AudioNode): BiquadFilterNode => {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = hz;
      f.Q.value = 0.4;
      f.connect(to);
      return f;
    };
    // Holds the peaks when a crash lands on top of everything else.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -9;
    limit.knee.value = 8;
    limit.ratio.value = 9;
    limit.attack.value = 0.004;
    limit.release.value = 0.16;
    limit.connect(ctx.destination);
    this.master = gain(0, limit);
    this.engineCut = low(9000, this.master);
    this.engineBus = gain(1, this.engineCut);
    this.fx = gain(1, this.master);
    this.music = gain(1, this.master);
    this.worldCut = low(11000, this.fx);
    this.world = gain(1, this.worldCut);
    this.engineTone = new Dial(this.engineCut.frequency, 0.08);
    this.worldTone = new Dial(this.worldCut.frequency, 0.1);
    // Two short echoes that feed each other, duller each time round.
    const back = gain(0, this.fx);
    const lines = [0.043, 0.067].map((s) => {
      const line = ctx.createDelay(0.1);
      line.delayTime.value = s;
      line.connect(back);
      return { line, soft: low(2300, line) };
    });
    lines.forEach(({ line }, i) => line.connect(gain(0.6, lines[1 - i]!.soft)));
    this.engineCut.connect(lines[0]!.soft);
    this.worldCut.connect(lines[1]!.soft);
    this.echo = new Dial(back.gain, 0.09);
    this.volumes();
  }

  /** Starts the loops as soon as their recordings are ready. */
  private startLoops(): void {
    const { ctx } = this;
    if (!ctx || (this.started && this.playing === this.engine)) return;
    if (this.todo.some((t) => t.name.startsWith(this.engine))) return;
    if (this.started) return this.startEngine(ctx);
    if (RECIPES.slice(0, NEEDED).some(([name]) => !this.has(name))) return;
    this.started = true;
    this.startEngine(ctx);
    const at = ctx.currentTime + 0.05;
    const loop = (name: string, to: AudioNode): { src: AudioBufferSourceNode; gain: GainNode } => {
      const src = ctx.createBufferSource();
      src.buffer = this.buffer(name);
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(to);
      src.start(at);
      return { src, gain };
    };
    const shape: Record<Loop, [clip: string, type: BiquadFilterType | null, hz: number]> = {
      air: ['air', 'lowpass', 500], wet: ['air', 'highpass', 1500], road: ['road', null, 0], rain: ['rain', null, 0], drizzle: ['air', 'highpass', 3200], squeal: ['squeal', null, 0], jet: ['jet', null, 0], rotor: ['rotor', null, 0],
    };
    for (const name of LOOPS) {
      const [clip, type, hz] = shape[name];
      const to = name === 'rotor' || name === 'rain' ? this.fx : name === 'jet' ? this.engineBus : this.world;
      let filter: BiquadFilterNode | null = null;
      if (type) {
        filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = hz;
        filter.Q.value = 0.5;
        filter.connect(to);
      }
      const v = loop(clip, filter ?? to);
      if (name === 'wet') v.src.playbackRate.value = 1.21;
      if (name === 'drizzle') v.src.playbackRate.value = 0.87;
      this.loops[name] = { gain: new Dial(v.gain.gain, 0.07), rate: new Dial(v.src.playbackRate, 0.1), hz: filter && new Dial(filter.frequency, 0.1) };
    }
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const g = ctx.createGain();
    g.gain.value = 0;
    osc.connect(g).connect(this.engineBus);
    osc.start(at);
    this.whine = { hz: new Dial(osc.frequency, 0.05), gain: new Dial(g.gain, 0.06) };
  }

  /** Lets one engine fade out and starts the recordings of another. */
  private startEngine(ctx: BaseAudioContext): void {
    const at = ctx.currentTime + 0.05;
    for (const v of this.voices) {
      v.out.gain.cancelScheduledValues(at);
      v.out.gain.setTargetAtTime(0, at, 0.03);
      v.src.stop(at + 0.25);
      v.src.onended = () => v.out.disconnect();
    }
    this.voices = [];
    for (const set of ['on', 'off']) {
      ENGINE_RPM.forEach((rpm, i) => {
        const src = ctx.createBufferSource(), out = ctx.createGain();
        src.buffer = this.buffer(`${this.engine}.${set}${i}`);
        src.loop = true;
        out.gain.value = 0;
        src.connect(out).connect(this.engineBus);
        // All at the same moment: every recording begins on the same crank angle, and their speeds stay in proportion, so blending two never cancels.
        src.start(at);
        // The exact speed of the recording, after rounding to whole samples.
        this.voices.push({ src, out, rate: src.playbackRate, gain: new Dial(out.gain, 0.04), rpm: (engineCycles(rpm) * 120) / src.buffer!.duration });
      });
    }
    this.playing = this.engine;
    this.sentRpm = 0;
  }

  // --- Control ----------------------------------------------------------------------------------

  /** Applies the sliders and the reasons to be quiet. */
  volumes(): void {
    const s = this.settings;
    // Squared, because ears hear ratios.
    this.engineLevel = s.engineVolume ** 2;
    const was = this.quiet;
    this.quiet = this.paused || this.hidden || s.volume <= 0;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.quiet ? 0 : s.volume ** 2 * 1.7, t, 0.03);
    this.fx.gain.setTargetAtTime(s.effectsVolume ** 2 * 1.25, t, 0.03);
    this.music.gain.setTargetAtTime(s.musicVolume ** 2 * 0.64, t, 0.03);
    if (this.quiet === was) return;
    if (this.quiet) setTimeout(() => this.quiet && this.sleep(), 140);
    else this.wake();
  }
  private engineLevel = 0.64;

  /** For tests and the tuning panel. */
  get info(): { state: string; missing: number; running: boolean; worker: boolean } {
    return { state: this.ctx?.state ?? 'locked', missing: this.todo.length, running: this.started, worker: !!this.helper };
  }

  /** Silence for a pause or an advert. */
  hush(on: boolean): void {
    this.paused = on;
    this.volumes();
  }

  /** Silence while the page is out of sight. */
  away(on: boolean): void {
    this.hidden = on;
    this.volumes();
  }

  private sleep(): void {
    const c = this.ctx as AudioContext | null;
    if (c?.state === 'running') void c.suspend().catch(this.fail);
  }

  private wake(): void {
    const c = this.ctx as AudioContext | null;
    if (c && c.state !== 'running' && c.state !== 'closed') void c.resume?.().catch(() => {});
  }

  wire(bus: EventBus): void {
    bus.on('weather', (e) => (this.kind = e.kind));
    bus.on('paused', () => this.hush(true));
    bus.on('resuming', () => this.hush(false));
    bus.on('resumed', () => this.hush(false));
    bus.on('state', (e) => e.to === 'MENU' && this.hush(false));
    bus.on('nearMiss', (e) => {
      // In key and on the beat, so a chain of close passes plays a melody over the song.
      const { ctx, band } = this;
      if (!ctx) return;
      const at = band && this.settings.musicVolume > 0 ? band.soon() : ctx.currentTime;
      const hz = band ? band.note(at, e.combo - 2) : CHIME * 2 ** ([0, 3, 5, 7, 10, 12, 15, 17, 19][e.combo - 2]! / 12);
      const when = at - ctx.currentTime;
      // Each kind of pass has a figure of its own, built on the same note.
      for (const [step, up, pan, gain] of FIGURES[e.kind]) this.shot('chime', gain, { rate: (hz / CHIME) * 2 ** (up / 12), pan: pan * e.side, when: when + (step * BEAT) / 4 });
    });
    bus.on('slingshot', () => {
      this.shot('ignite', 0.4, { rate: 1.5 });
      this.figure([[0, 0, 0, 0.24], [1, 7, 0, 0.26], [2, 12, 0, 0.3]]);
    });
    bus.on('piece', (e) => {
      if (e.stage === 'ahead') this.figure([[0, 0, -0.3, 0.26], [2, -5, 0.3, 0.26], [4, 0, -0.3, 0.26], [6, -5, 0.3, 0.26]]);
      else if (e.stage === 'clear') this.figure([[0, 0, 0, 0.2], [1, 4, 0, 0.2], [2, 7, 0, 0.26]]);
    });
    bus.on('mission', () => this.bought(true));
    bus.on('scrape', (e) => this.band?.duck(e.hard ? 0.5 : 0.25));
    bus.on('bump', () => this.band?.duck(0.5));
    bus.on('crash', () => this.band?.duck(0.6));
    bus.on('scrape', (e) => this.shot(e.hard ? 'scrape1' : 'scrape0', e.hard ? 0.95 : 0.5, { rate: this.rng.range(0.82, 1.15), pan: e.side * 0.6 }));
    bus.on('bump', () => this.shot('thud', 0.95));
    bus.on('crash', (e) => {
      this.shot('crash', clamp(0.75 + e.impactKmh / 500, 0.8, 1.2), { rate: this.rng.range(0.9, 1.02) });
      this.shot('thud', 0.8, { rate: 0.7 });
    });
    bus.on('gear', (e) => {
      this.cut = e.up ? 0.085 : 0;
      this.shot('shift', this.settings.view === 'cockpit' ? 0.4 : 0.16, { rate: this.rng.range(0.92, 1.08) });
      if (e.up) this.shot(this.rng.chance(0.5) ? 'pop0' : 'pop1', this.muffled(0.42), { rate: this.rng.range(0.85, 1.1), when: 0.02 });
    });
    bus.on('nitro', (e) => e.on && this.shot('ignite', 0.75));
    bus.on('thunder', (e) => {
      const near = e.km < 1.5;
      // Sound needs three seconds for a kilometre. Capped, so it still belongs to its flash.
      this.shot(near ? 'thunderNear' : 'thunderFar', clamp(1.15 - e.km * 0.18, 0.35, 1), { when: Math.min(e.km / 0.343, 7), rate: this.rng.range(0.86, 1.08), pan: this.rng.range(-0.5, 0.5) });
    });
  }

  /** A few notes in the key of the song, from its next beat on. */
  private figure(notes: Figure): void {
    const { ctx, band } = this;
    if (!ctx) return;
    const at = band && this.settings.musicVolume > 0 ? band.soon() : ctx.currentTime;
    const hz = band ? band.note(at, 0) : CHIME;
    for (const [step, up, pan, gain] of notes) this.shot('chime', gain, { rate: (hz / CHIME) * 2 ** (up / 12), pan, when: at - ctx.currentTime + (step * BEAT) / 4 });
  }

  click(): void {
    this.shot('click', 0.45);
  }

  /** Up the chord that is playing. A car gets a longer run than a pot of paint. */
  bought(big: boolean): void {
    const { ctx, band } = this;
    if (!ctx) return;
    const at = band ? band.soon() : ctx.currentTime;
    for (let i = 0; i < (big ? 7 : 3); i++) {
      const hz = band ? band.note(at, i) : CHIME * 2 ** ([0, 3, 7, 12, 15, 19, 24][i]! / 12);
      this.shot('chime', 0.26, { rate: hz / CHIME, when: at - ctx.currentTime + (i * BEAT) / 4, pan: (i % 2 ? 1 : -1) * 0.2 });
    }
  }

  private muffled(g: number): number {
    return this.settings.view === 'cockpit' ? g * 0.55 : this.settings.view === 'heli' ? g * 0.3 : g;
  }

  /** Plays a recording once. Quietly skips it when sound is off or too much is going on. */
  private shot(name: string, gain: number, o: { rate?: number; pan?: number; when?: number; from?: number; music?: boolean } = {}): void {
    const { ctx } = this;
    if (!ctx || this.quiet || this.shots >= MAX_SHOTS || ctx.state !== 'running') return;
    const b = this.buffer(name);
    if (!b) return;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = o.rate ?? 1;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    let end: AudioNode = g;
    if (o.pan && b.numberOfChannels === 1) {
      end = ctx.createStereoPanner();
      (end as StereoPannerNode).pan.value = clamp(o.pan, -1, 1);
      g.connect(end);
    }
    end.connect(o.music ? this.music : this.fx);
    this.shots++;
    src.onended = () => {
      this.shots--;
      end.disconnect();
    };
    src.start(ctx.currentTime + (o.when ?? 0), o.from ?? 0);
  }

  // --- Every frame ------------------------------------------------------------------------------

  /** onMenu: the car waits at the kerb with its engine idling. */
  update(sim: Sim, dt: number, onMenu: boolean): void {
    if (!this.ctx) return;
    try {
      this.startLoops();
      if (!this.started || dt <= 0 || this.ctx.state !== 'running') return;
      this.clock += dt;
      const p = sim.player;
      const [idle, low, top] = REVS[this.engine];
      // Heard once its own recordings play, not the engine it replaces.
      if (this.playing === this.engine) this.blip = onMenu ? Math.max(0, this.blip - dt) : 0;
      const rev = this.blip > 0.75 && this.blip < 1.25;
      const target = p.crashed ? 0 : onMenu ? idle + 40 * Math.sin(this.clock * 1.7) + (rev ? 5200 : 0) : low + (top - low) * p.rpm + (p.nitroOn ? 250 : 0);
      this.rpm = damp(this.rpm, target, p.crashed ? 3 : onMenu ? 6 : 15, dt);
      this.cut -= dt;
      this.load = damp(this.load, rev ? 1 : onMenu || p.crashed || this.cut > 0 ? 0 : p.nitroOn ? 1 : clamp(0.48 + p.accel * 0.13, 0, 1), this.cut > 0 ? 45 : 14, dt);
      for (const k in this.sky) {
        const f = k as keyof typeof this.sky;
        this.sky[f] = damp(this.sky[f], WEATHER[this.kind][f], 1.2, dt);
      }
      // Lifting off at high revs crackles.
      if (p.braking && !this.wasBraking && this.rpm > 5200) this.shot(this.rng.chance(0.5) ? 'pop0' : 'pop1', this.muffled(0.5), { rate: this.rng.range(0.8, 1), when: 0.06 });
      this.wasBraking = p.braking;
      this.passing(sim);
      this.joints(p.s, p.v);
      // The ear cannot tell 30 changes a second from 60.
      if (this.frame++ % 2 === 0) this.mix(sim, onMenu);
      this.play(sim, onMenu);
    } catch (e) {
      this.fail(e);
    }
  }

  /** The song follows the drive. It starts as soon as all of its layers have been calculated. */
  private play(sim: Sim, onMenu: boolean): void {
    const { mood } = this, p = sim.player;
    if (!this.band) {
      if (!STEMS.every((s) => this.has(s))) return;
      const ctx = this.ctx!;
      this.band = new Band(ctx, this.music, (n) => this.buffer(n)!, (name, at, from) => this.shot(name, name === 'rise' ? 0.4 : 0.75, { when: at - ctx.currentTime, from, music: true }));
    }
    mood.scene = onMenu ? 'menu' : p.crashed ? 'wreck' : 'drive';
    mood.combo = sim.scoring.combo;
    mood.overdrive = !onMenu && sim.scoring.overdrive;
    mood.pace = clamp((p.kmh - 80) / 170, 0, 1);
    this.band.update(mood);
  }

  /** How hard the beat is hitting right now, 1 on it and fading to 0, and whether the drop has come. For the lights. */
  pulse(out: { beat: number; dropped: boolean }): void {
    const b = this.band && this.ctx?.state === 'running' ? this.band : null;
    const at = b ? b.beat : performance.now() / 1000 / BEAT;
    out.beat = Math.max(0, 1 - (((at % 1) + 1) % 1) / 0.8) ** 1.6;
    out.dropped = !b || this.ctx!.currentTime >= b.drop;
  }

  private mix(sim: Sim, onMenu: boolean): void {
    const now = this.ctx!.currentTime, p = sim.player;
    const { rpm, load, sky } = this;
    const ear = EARS[onMenu ? 'chase' : this.settings.view];
    const wreck = p.crashed;

    let k = 0;
    while (k < ENGINE_RPM.length - 2 && rpm > ENGINE_RPM[k + 1]!) k++;
    const mixUp = clamp((rpm - ENGINE_RPM[k]!) / (ENGINE_RPM[k + 1]! - ENGINE_RPM[k]!), 0, 1);
    const n = ENGINE_RPM.length;
    // A steady cruise is quieter than a pull, so the ear gets a rest and an overtake sounds like one.
    const loud = (onMenu ? 0.3 + 0.35 * Math.min(1, this.blip) : (0.38 + 0.5 * load) * lerp(0.75, 1.08, rpm / 8800)) * ear.engine * this.engineLevel * (wreck ? clamp(rpm / 4000, 0, 1) : 1);
    // Every recording changes speed at the same instant, so they never drift out of step.
    const turn = Math.abs(rpm - this.sentRpm) > rpm * 0.0015;
    if (turn) this.sentRpm = rpm;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i]!, j = i % n;
      const share = j === k ? 1 - mixUp : j === k + 1 ? mixUp : 0;
      v.gain.to(share * (i < n ? load : 1 - load) * loud, now);
      if (turn) v.rate.setTargetAtTime(Math.max(0.05, rpm / v.rpm), now, 0.02);
    }
    this.engineTone.to(wreck ? 700 : ear.cut * lerp(0.62, 1, load), now);
    this.worldTone.to(wreck ? 600 : ear.wrap, now);
    const { tunnel } = sim.traffic;
    this.echo.to(!onMenu && tunnel.on && p.s > tunnel.s0 && p.s < tunnel.s1 ? 0.5 * ear.outside : 0, now);

    const v = p.v, fast = v / 86, out = ear.outside, L = this.loops;
    const gust = 1 + sky.wind * 0.5 * Math.sin(this.clock * 0.9) * Math.sin(this.clock * 0.37 + 1);
    L.air.gain.to((0.03 + 0.05 * sky.wind + 0.3 * fast ** 2.1) * out * gust, now);
    L.air.hz!.to(260 + 1500 * fast + 500 * sky.wind, now);
    L.road.gain.to(0.22 * Math.min(1, fast * 1.4) * out * (1 - 0.45 * sky.snow), now);
    L.road.rate.to(0.62 + 0.7 * fast, now);
    L.wet.gain.to((sky.wet * 0.2 + sky.snow * 0.08) * fast ** 1.3 * out, now);
    L.rain.gain.to(sky.rain * ear.roof * 0.42, now);
    L.drizzle.gain.to(sky.rain * 0.05 * (0.4 + out), now);
    const slide = wreck ? clamp(v / 30, 0, 1) * 0.6 : p.drifting ? clamp(Math.abs(p.driftAngle) * 3, 0, 1) : clamp((Math.abs(p.vl) - 7) * 0.12, 0, 0.35);
    L.squeal.gain.to(slide * 0.34 * out * (1 - 0.75 * Math.max(sky.wet * 0.8, sky.snow)), now);
    L.squeal.rate.to(0.86 + 0.22 * clamp(v / 70, 0, 1) - 0.1 * slide, now);
    L.jet.gain.to(p.nitroOn ? 0.55 * ear.engine * this.engineLevel ** 0.5 : 0, now);
    L.jet.rate.to(0.9 + 0.25 * fast, now);
    L.rotor.gain.to(onMenu ? 0 : ear.rotor, now);
    this.whine.hz.to(120 + v * 17.5, now);
    this.whine.gain.to(wreck || onMenu ? 0 : (this.settings.view === 'cockpit' ? 0.03 : 0.007) * fast * this.engineLevel, now);
  }

  /** Air and tyre noise of everything the player goes past, and horns from anyone about to be hit. */
  private passing(sim: Sim): void {
    const p = sim.player;
    if (p.crashed) return;
    const cars = sim.traffic.cars;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]!;
      const rel = c.s - p.s;
      const same = c.active && this.seen[i] === c.id;
      const before = same ? this.near[i]! : rel;
      this.near[i] = rel;
      this.seen[i] = c.active ? c.id : -1;
      if (!c.active || !same) continue;
      const closing = Math.abs(p.v - c.v * c.dir);
      const side = Math.sign(c.d - p.d) || 1;
      const apart = Math.abs(c.d - p.d);
      // Started early, so the loudest moment falls on the pass itself.
      const lead = closing * 0.15;
      if (before > lead && rel <= lead && apart < 9 && closing > 6) {
        const gap = Math.max(0, apart - c.halfW - p.halfW);
        const g = clamp(closing / 75, 0.15, 1.2) * (1.05 / (gap + 0.75));
        const big = c.halfL > 4;
        this.shot(big ? 'whooshBig' : i % 2 ? 'whoosh0' : 'whoosh1', this.outside(clamp(g, 0, 1) * 1.15), { rate: clamp(0.7 + closing / 170, 0.7, 1.4), pan: side * clamp(0.35 + gap * 0.12, 0, 0.9) });
      }
      const ttc = rel / Math.max(1, closing);
      if (c.dir === -1 && ttc > 0.35 && ttc < 1.8 && apart < 2 && this.clock - this.hornAt > 2.6 && !sim.parked) {
        this.hornAt = this.clock;
        this.blow(c.halfL > 4, closing, ttc, side * 0.3);
      }
    }
  }

  private outside(g: number): number {
    return g * (this.settings.view === 'cockpit' ? 0.6 : this.settings.view === 'heli' ? 0.25 : 1);
  }

  /** A horn that rises toward the car and drops as it goes by. */
  private blow(big: boolean, closing: number, ttc: number, pan: number): void {
    const { ctx } = this;
    const b = this.buffer(big ? 'hornBig' : 'horn');
    if (!ctx || !b || ctx.state !== 'running' || this.shots >= MAX_SHOTS) return;
    const t = ctx.currentTime, end = t + ttc + 0.75;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.loop = true;
    const shiftBy = closing / 343;
    src.playbackRate.setValueAtTime(1 + shiftBy, t);
    src.playbackRate.setTargetAtTime(1 / (1 + shiftBy), t + ttc, 0.05);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(this.outside(0.16), t + 0.03);
    g.gain.exponentialRampToValueAtTime(Math.max(0.01, this.outside(0.75)), t + ttc);
    g.gain.setTargetAtTime(0, t + ttc + 0.05, 0.17);
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    src.connect(g).connect(side).connect(this.fx);
    this.shots++;
    src.onended = () => {
      this.shots--;
      side.disconnect();
    };
    src.start(t);
    src.stop(end);
  }

  /** The joints between slabs, one axle after the other. Their rhythm is speed you can feel. */
  private joints(s: number, v: number): void {
    const k = Math.floor(s / 24);
    if (k === this.seam) return;
    const jumped = Math.abs(k - this.seam) > 1;
    this.seam = k;
    if (jumped || v < 8 || this.settings.view === 'heli') return;
    const g = (this.settings.view === 'cockpit' ? 0.4 : 0.15) * (1 - 0.6 * this.sky.snow) * clamp(v / 60, 0.3, 1);
    this.shot('joint', g, { rate: 1.05 });
    this.shot('joint', g * 0.85, { rate: 0.94, when: 2.62 / v });
  }
}

const openContext = (): BaseAudioContext | null => {
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const C = w.AudioContext ?? w.webkitAudioContext;
  return C ? new C({ latencyHint: 'interactive' }) : null;
};
