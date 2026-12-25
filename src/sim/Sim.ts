import { laneCentre } from '../config/road';
import { KMH, TUNING } from '../config/tuning';
import { clamp } from '../core/math';
import { Rng } from '../core/Rng';
import { STEP } from '../core/FixedStep';
import { Player } from './Player';
import { Scoring } from './Scoring';
import { Traffic } from './Traffic';
import { NULL_SINK, type DriveInput, type SimSink, type Vehicle } from './types';

export interface SimOptions {
  driveSide?: 1 | -1;
  /** Holds difficulty at a fixed 0 to 1 instead of ramping with time. */
  fixedDifficulty?: number;
  startKmh?: number;
  /** Menu scene: the car waits beside the road and only traffic moves. */
  parked?: boolean;
}

/** On the lay-by outside the barrier, nose toward the camera. */
const PARKED_D = 11.6;
const PARKED_YAW = 2.52;
/** Left between two cars after a bump, so rounding cannot turn the next contact into a side scrape. */
const REST_GAP = 0.05;

/** The whole game, headless. Everything here is deterministic for a given seed and input sequence. */
export class Sim {
  readonly rng = new Rng(1);
  readonly player = new Player();
  readonly traffic = new Traffic(this.rng);
  readonly scoring = new Scoring();
  time = 0;
  difficulty = 0;
  driveSide: 1 | -1 = 1;
  oncoming = false;
  parked = false;
  private fixedDifficulty = -1;

  constructor(public sink: SimSink = NULL_SINK) {
    this.reset(1);
  }

  reset(seed: number, opts: SimOptions = {}): void {
    this.rng.seed(seed);
    this.driveSide = opts.driveSide ?? this.driveSide;
    this.fixedDifficulty = opts.fixedDifficulty ?? -1;
    this.time = 0;
    this.difficulty = Math.max(0, this.fixedDifficulty);
    this.traffic.reset();
    this.scoring.reset();
    const startLane = this.driveSide === 1 ? 2 : 1;
    this.player.reset(0, laneCentre(startLane), opts.startKmh ?? TUNING.speed.openingKmh);
    this.oncoming = false;
    this.parked = this.traffic.parked = opts.parked ?? false;
    if (this.parked) this.player.park(PARKED_D, PARKED_YAW);
  }

  step(input: DriveInput): void {
    const p = this.player;
    this.time += STEP;
    if (this.fixedDifficulty < 0) this.difficulty = clamp(this.time / TUNING.traffic.rampSeconds, 0, 1);

    p.savePrev();
    for (const c of this.traffic.cars) {
      c.prevS = c.s;
      c.prevD = c.d;
    }

    if (this.parked) {
      this.traffic.step(STEP, this.time, p, this.driveSide, this.difficulty);
      return;
    }
    p.step(input, STEP, this.sink);
    this.traffic.step(STEP, this.time, p, this.driveSide, this.difficulty);
    if (p.crashed) return;

    if (p.touchedBarrier) this.scoring.breakCombo('barrier', this.sink);
    // The oncoming half counts once the car's centre is over the line.
    this.oncoming = p.d * this.driveSide < 0;
    this.scoring.step(STEP, p.v * STEP, p.kmh, this.oncoming, this.sink);
    for (const c of this.traffic.cars) {
      if (!c.active) continue;
      this.contact(c);
      if (p.crashed) return;
      this.nearMiss(c);
    }
  }

  private nearMiss(c: Vehicle): void {
    const p = this.player;
    const rel = c.s - p.s;
    if (Math.abs(rel) < c.halfL + p.halfL) {
      const gap = Math.abs(c.d - p.d) - c.halfW - p.halfW;
      if (gap < c.minGap) c.minGap = gap;
    }
    if (c.settled || c.minGap === Infinity || rel > 0 || c.prevS - p.prevS <= 0) return;
    c.settled = true;
    const S = TUNING.scoring;
    const closingKmh = (p.v - c.v * c.dir) / KMH;
    if (c.minGap >= S.nearGap || closingKmh <= S.minClosingKmh) return;
    const insane = this.scoring.nearMiss(c.minGap, c.dir === -1, Math.sign(c.d - p.d) || 1, this.sink);
    p.addNitro(insane ? TUNING.nitro.insane : TUNING.nitro.nearMiss);
  }

  private contact(c: Vehicle): void {
    const p = this.player;
    const C = TUNING.collision;
    const sumL = (c.halfL + p.halfL) * C.hitboxScale;
    const sumW = (c.halfW + p.halfW) * C.hitboxScale;
    const ds = c.s - p.s;
    const dd = c.d - p.d;
    const overW = sumW - Math.abs(dd);
    if (Math.abs(ds) >= sumL || overW <= 0) return;

    const side = Math.sign(dd) || 1;
    const wasAlongside = Math.abs(c.prevS - p.prevS) < sumL;
    const closing = p.v - c.v * c.dir;
    const clip = c.dir === -1 ? C.clipOverlapOncoming : C.clipOverlap;

    // Already alongside, or only the corner touched: this is a scrape, and the player keeps going.
    if (wasAlongside || overW < clip) {
      const hard = p.vl * side > 5;
      p.d -= side * overW;
      p.scrapeOff(side, hard);
      c.settled = true;
      this.scoring.breakCombo('scrape', this.sink);
      this.sink.scrape(side, hard, false);
      return;
    }

    if (Math.abs(closing) < C.bumpKmh * KMH) {
      const rear = ds < 0;
      if (rear) {
        c.v = Math.max(0, p.v - 3);
        c.s = p.s - sumL - REST_GAP;
      } else {
        p.bumpTo(Math.max(0, c.v * c.dir - 2));
        p.s = c.s - sumL - REST_GAP;
      }
      this.scoring.breakCombo('bump', this.sink);
      this.sink.bump(rear);
      return;
    }

    const impact = Math.abs(closing);
    if (ds < 0) {
      // Hit from behind. Never the player's fault, so it is a shove and not a crash.
      c.v = Math.max(0, p.v * 0.9);
      c.s = p.s - sumL - REST_GAP;
      p.v += 2;
      this.scoring.breakCombo('bump', this.sink);
      this.sink.bump(true);
      return;
    }
    this.scoring.breakCombo('crash', this.sink);
    p.s = c.s - sumL;
    p.crash(side, impact);
    c.settled = true;
    const share = c.halfL > 4 ? 0.12 : 0.4;
    c.v = c.dir === 1 ? c.v + impact * share : c.v * 0.2;
    c.yawRate = side * clamp(impact * share * 0.12, 0.05, 2.6);
    c.slide = side * clamp(impact * share * 0.12, 0.05, 3);
    this.sink.crash(impact / KMH, c.dir === -1, c.type);
  }
}
