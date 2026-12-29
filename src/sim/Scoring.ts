import { TUNING } from '../config/tuning';
import { clamp, lerp } from '../core/math';
import type { RunSummary } from '../core/events';
import type { PassKind, SimSink } from './types';

const POINTS: Record<PassKind, 'nearPoints' | 'insanePoints' | 'threadPoints' | 'ghostPoints' | 'kissPoints' | 'lastPoints'> = {
  near: 'nearPoints', insane: 'insanePoints', thread: 'threadPoints', ghost: 'ghostPoints', kiss: 'kissPoints', last: 'lastPoints',
};

export class Scoring {
  score = 0;
  distance = 0;
  /** 1 is no combo. */
  combo = 1;
  comboT = 0;
  bestCombo = 1;
  nearMisses = 0;
  /** How many of each kind. */
  readonly passes: Record<PassKind, number> = { near: 0, insane: 0, thread: 0, ghost: 0, kiss: 0, last: 0 };
  slingshots = 0;
  pieces = 0;
  wrongSide = 0;
  drift = 0;
  clean = 0;
  private cleanNow = 0;
  topKmh = 0;
  /** Seconds of OVERDRIVE left, and how many times it was reached. */
  overT = 0;
  overdrives = 0;

  reset(): void {
    this.score = this.distance = this.comboT = this.overT = this.overdrives = 0;
    this.combo = this.bestCombo = 1;
    this.nearMisses = this.topKmh = this.slingshots = this.pieces = this.wrongSide = this.drift = this.clean = this.cleanNow = 0;
    for (const k in this.passes) this.passes[k as PassKind] = 0;
  }

  /** Everything the results, the pay and the missions want to know. */
  summary(seconds: number): RunSummary {
    const { passes: p } = this;
    return {
      score: Math.floor(this.score), distance: this.distance, seconds, topKmh: this.topKmh, bestCombo: this.bestCombo, nearMisses: this.nearMisses,
      insane: p.insane, threads: p.thread, ghosts: p.ghost, kisses: p.kiss, lasts: p.last, overdrives: this.overdrives,
      slingshots: this.slingshots, pieces: this.pieces, wrongSide: this.wrongSide, drift: this.drift, clean: this.clean,
    };
  }

  /** The car touched something. */
  touched(): void {
    this.cleanNow = 0;
  }

  get overdrive(): boolean {
    return this.overT > 0;
  }

  /** What everything counts for just now, on top of the combo. */
  private get boost(): number {
    return this.overT > 0 ? TUNING.overdrive.multiplier : 1;
  }

  /** Seconds allowed between near misses. Shrinks as the combo climbs. */
  window(): number {
    const S = TUNING.scoring;
    return lerp(S.comboWindowStart, S.comboWindowEnd, clamp((this.combo - 2) / (S.comboMax - 2), 0, 1));
  }

  /** Share of the combo timer left, for the HUD. In OVERDRIVE, share of that. */
  get comboLeft(): number {
    if (this.overT > 0) return this.overT / TUNING.overdrive.seconds;
    return this.combo > 1 ? this.comboT / this.window() : 0;
  }

  step(dt: number, metres: number, kmh: number, oncoming: boolean, drifting: boolean, sink: SimSink): void {
    const S = TUNING.scoring;
    this.distance += metres;
    this.cleanNow += metres;
    if (this.cleanNow > this.clean) this.clean = this.cleanNow;
    if (oncoming) this.wrongSide += metres;
    if (drifting) this.drift += dt;
    if (kmh > this.topKmh) this.topKmh = kmh;
    this.score += metres * S.pointsPerMetre * this.combo * this.boost * (oncoming ? S.oncomingMultiplier : 1);
    if (this.overT > 0) {
      // While it lasts the combo cannot run out, only be broken.
      this.overT -= dt;
      if (this.overT > 0) return;
      this.overT = 0;
      this.combo = TUNING.overdrive.comboAfter;
      this.comboT = this.window();
      sink.overdrive(false);
    } else if (this.combo > 1) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.breakCombo('timeout', sink);
    }
  }

  nearMiss(gap: number, kind: PassKind, oncoming: boolean, side: number, sink: SimSink): void {
    const S = TUNING.scoring;
    this.nearMisses++;
    this.passes[kind]++;
    const begins = this.climb();
    const points = S[POINTS[kind]] * this.combo * this.boost * (oncoming ? S.oncomingMultiplier : 1);
    this.score += points;
    sink.nearMiss(Math.max(0, gap), kind, oncoming, side, points, this.combo);
    if (begins) sink.overdrive(true);
  }

  slingshot(sink: SimSink): void {
    this.slingshots++;
    const begins = this.climb();
    const points = TUNING.scoring.slingPoints * this.combo * this.boost;
    this.score += points;
    sink.slingshot(points, this.combo);
    if (begins) sink.overdrive(true);
  }

  /** Got through a set piece. */
  piece(): number {
    this.pieces++;
    const points = TUNING.scoring.piecePoints * this.combo * this.boost;
    this.score += points;
    if (this.combo > 1) this.comboT = this.window();
    return points;
  }

  /** One step up the combo. True when that starts OVERDRIVE. */
  private climb(): boolean {
    const S = TUNING.scoring, O = TUNING.overdrive;
    this.combo = Math.min(S.comboMax, this.combo + 1);
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboT = this.window();
    const begins = this.combo === S.comboMax && this.overT === 0;
    if (begins) {
      this.overT = O.seconds;
      this.overdrives++;
    } else if (this.overT > 0) this.overT = Math.min(O.seconds, this.overT + O.extend);
    return begins;
  }

  breakCombo(reason: 'timeout' | 'scrape' | 'barrier' | 'bump' | 'crash', sink: SimSink): void {
    if (this.combo <= 1) return;
    const from = this.combo;
    this.combo = 1;
    this.comboT = 0;
    if (this.overT > 0) {
      this.overT = 0;
      sink.overdrive(false);
    }
    sink.comboBreak(reason, from);
  }
}
