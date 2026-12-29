import { laneCentre, route, type RouteId } from '../config/road';
import { KMH, TUNING } from '../config/tuning';
import { CARS, type CarId, type Region } from '../config/vehicles';
import { clamp } from '../core/math';
import { Rng } from '../core/Rng';
import { STEP } from '../core/FixedStep';
import { Director } from './Director';
import { Player } from './Player';
import { Scoring } from './Scoring';
import { Traffic } from './Traffic';
import { NULL_SINK, type DriveInput, type DriveMode, type PassKind, type SimSink, type Vehicle } from './types';

export interface SimOptions {
  driveSide?: 1 | -1;
  /** Holds difficulty at a fixed 0 to 1 instead of ramping with time. */
  fixedDifficulty?: number;
  startKmh?: number;
  /** Metres down the road. */
  startAt?: number;
  /** Menu scene: the car waits beside the road and only traffic moves. */
  parked?: boolean;
  /** Garage: the road is closed and the car stands in the middle of it. */
  showroom?: boolean;
  car?: CarId;
  region?: Region;
  /** Which road: the plain one, or the pass with its hairpins. */
  route?: RouteId;
  mode?: DriveMode;
  /** Waves and set pieces. On unless said otherwise. */
  director?: boolean;
  /** Weather: 1 is dry. */
  grip?: number;
  /** Weather: 0 calm to 1 storm. */
  wind?: number;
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
  readonly director = new Director();
  time = 0;
  difficulty = 0;
  driveSide: 1 | -1 = 1;
  oncoming = false;
  parked = false;
  private route: RouteId = 'plain';
  private closed = false;
  private fixedDifficulty = -1;
  /** The vehicle whose wake the car sits in. */
  private lead: Vehicle | null = null;
  /** The last pass on each side, for threading. */
  private passedAt: [number, number] = [-9, -9];

  /** The director speaks to the outside, and a cleared set piece also counts. */
  private watcher: SimSink = {
    ...NULL_SINK,
    piece: (kind, stage) => {
      this.sink.piece(kind, stage, stage === 'clear' ? this.scoring.piece() : 0);
    },
  };

  constructor(public sink: SimSink = NULL_SINK) {
    this.player.works = this.traffic.works;
    this.reset(1);
  }

  reset(seed: number, opts: SimOptions = {}): void {
    this.rng.seed(seed);
    this.driveSide = opts.driveSide ?? this.driveSide;
    this.fixedDifficulty = opts.fixedDifficulty ?? -1;
    this.time = 0;
    this.difficulty = this.fixedDifficulty >= 0 ? this.fixedDifficulty : TUNING.traffic.startDifficulty;
    this.traffic.reset();
    this.traffic.side = this.driveSide;
    this.scoring.reset();
    if (opts.car) this.player.car = CARS[opts.car];
    const startLane = this.driveSide === 1 ? 2 : 1;
    this.player.reset(opts.startAt ?? 0, laneCentre(startLane), opts.startKmh ?? TUNING.speed.openingKmh);
    if (opts.grip !== undefined) this.player.grip = opts.grip;
    if (opts.wind !== undefined) this.player.wind = opts.wind;
    this.oncoming = false;
    this.parked = this.traffic.parked = opts.parked ?? false;
    this.closed = opts.showroom ?? false;
    route.id = this.route = opts.route ?? this.route;
    this.traffic.region = opts.region ?? this.traffic.region;
    this.player.mode = opts.mode ?? 'auto';
    this.director.reset((opts.director ?? true) && !this.parked && !this.closed);
    this.lead = null;
    this.passedAt[0] = this.passedAt[1] = -9;
    if (this.closed) this.player.park(0, 0);
    else if (this.parked) this.player.park(PARKED_D, PARKED_YAW);
  }

  step(input: DriveInput): void {
    const p = this.player;
    this.time += STEP;
    if (this.fixedDifficulty < 0) {
      const T = TUNING.traffic;
      this.difficulty = clamp(T.startDifficulty + ((1 - T.startDifficulty) * this.time) / T.rampSeconds, 0, 1);
    }

    p.savePrev();
    for (const c of this.traffic.cars) {
      c.prevS = c.s;
      c.prevD = c.d;
    }

    if (this.closed) return;
    if (this.parked) {
      this.traffic.step(STEP, this.time, p, this.driveSide, this.difficulty);
      return;
    }
    p.step(input, STEP, this.sink);
    this.director.step(STEP, p, this.traffic, this.rng, this.watcher);
    if (this.fixedDifficulty < 0) this.difficulty *= this.director.intensity;
    this.traffic.step(STEP, this.time, p, this.driveSide, this.difficulty);
    if (p.crashed) return;

    if (p.touchedBarrier) {
      this.scoring.touched();
      this.scoring.breakCombo('barrier', this.sink);
      if (this.hurt(TUNING.collision.damageGrindPerSec * STEP, Math.sign(p.d))) return;
    }
    this.slipstream();
    // The oncoming half counts once the car's centre is over the line.
    this.oncoming = p.d * this.driveSide < 0;
    this.scoring.step(STEP, p.v * STEP, p.kmh, this.oncoming, p.drifting, this.sink);
    for (const c of this.traffic.cars) {
      if (!c.active) continue;
      this.contact(c);
      if (p.crashed) return;
      this.nearMiss(c);
    }
  }

  /** Damage from knocks adds up. The last one ends the run. */
  private hurt(amount: number, side: number): boolean {
    const p = this.player;
    if (!p.hurt(amount)) return false;
    this.scoring.breakCombo('crash', this.sink);
    p.crash(side || 1, 16);
    this.sink.crash(p.kmh, false, 1);
    return true;
  }

  /** Sitting in a vehicle's wake pulls the car along and feeds nitro. */
  private slipstream(): void {
    const p = this.player;
    const D = TUNING.draft;
    let tucked = false;
    if (this.lead) this.swingOut(this.lead);
    for (const c of this.traffic.cars) {
      if (!c.active || c.dir !== 1 || Math.abs(c.d - p.d) > D.width) continue;
      const room = c.s - c.halfL - p.s - p.halfL;
      if (room > D.near && room < D.far) {
        tucked = true;
        this.lead = c;
      }
    }
    p.draft = clamp(p.draft + (tucked ? STEP : -2 * STEP) / D.build, 0, 1);
    if (p.draft > 0.5 && !p.nitroOn) p.addNitro(TUNING.nitro.draft * p.car.stats.draft * p.draft * STEP);
  }

  /** Out from behind it: at the last moment, with the wake still pulling, that is a slingshot. */
  private swingOut(c: Vehicle): void {
    const p = this.player, D = TUNING.draft;
    const room = c.s - c.halfL - p.s - p.halfL;
    if (!c.active || room < 0 || room > D.far) this.lead = null;
    else if (Math.abs(c.d - p.d) > D.width) {
      this.lead = null;
      if (p.draft < D.slingDraft || room > D.slingRoom || p.v <= c.v) return;
      p.slingshot();
      this.scoring.slingshot(this.sink);
    }
  }

  /** How long until the two would meet, while they are on course to, and how late the player got out of the way. */
  private course(c: Vehicle, rel: number): void {
    const p = this.player;
    const room = rel - (c.halfL + p.halfL) * TUNING.collision.hitboxScale, closing = p.v - c.v * c.dir;
    const onCourse = room > 0 && closing > 8 && Math.abs(c.d - p.d) < (c.halfW + p.halfW) * TUNING.collision.hitboxScale;
    if (onCourse) c.ttc = room / closing;
    else {
      if (c.ttc < Infinity) c.dodge = c.ttc;
      c.ttc = Infinity;
    }
  }

  private nearMiss(c: Vehicle): void {
    const p = this.player;
    const rel = c.s - p.s;
    if (rel > 0 && rel < 90) this.course(c, rel);
    if (Math.abs(rel) < c.halfL + p.halfL) {
      const gap = Math.abs(c.d - p.d) - c.halfW - p.halfW;
      if (gap < c.minGap) c.minGap = gap;
      if (gap > c.maxGap) c.maxGap = gap;
    }
    if (c.settled || c.minGap === Infinity || rel > 0 || c.prevS - p.prevS <= 0) return;
    c.settled = true;
    const S = TUNING.scoring;
    const closingKmh = (p.v - c.v * c.dir) / KMH;
    // Whoever throws the car aside at the last moment ends up a little farther away.
    if (c.minGap >= (c.dodge < S.lastSecond ? S.lastGap : S.nearGap) || closingKmh <= S.minClosingKmh) return;
    const side = Math.sign(c.d - p.d) || 1;
    const kind = this.name(c, side);
    this.scoring.nearMiss(c.minGap, kind, c.dir === -1, side, this.sink);
    p.addNitro(kind === 'near' ? TUNING.nitro.nearMiss : TUNING.nitro.insane);
  }

  /** The best name a pass deserves. */
  private name(c: Vehicle, side: number): PassKind {
    const S = TUNING.scoring, i = side < 0 ? 0 : 1;
    const threaded = this.time - this.passedAt[1 - i]! < S.threadTime;
    this.passedAt[i] = this.time;
    if (c.dodge < S.lastSecond) return 'last';
    if (threaded) {
      // A third car right after is a gap of its own.
      this.passedAt[0] = this.passedAt[1] = -9;
      return 'thread';
    }
    if (c.dir === -1 && c.minGap < S.insaneGap) return 'ghost';
    if (c.halfL > 3.5 && c.maxGap < S.nearGap) return 'kiss';
    return c.minGap < S.insaneGap ? 'insane' : 'near';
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
      this.scoring.touched();
      this.scoring.breakCombo('scrape', this.sink);
      this.sink.scrape(side, hard, false);
      this.hurt(hard ? C.damageHard : C.damageScrape, side);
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
      this.scoring.touched();
      this.scoring.breakCombo('bump', this.sink);
      this.sink.bump(rear);
      if (!rear) this.hurt(C.damageBump, side);
      return;
    }

    const impact = Math.abs(closing);
    if (ds < 0) {
      // Hit from behind. Never the player's fault, so it is a shove and not a crash.
      c.v = Math.max(0, p.v * 0.9);
      c.s = p.s - sumL - REST_GAP;
      p.v += 2;
      this.scoring.touched();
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
