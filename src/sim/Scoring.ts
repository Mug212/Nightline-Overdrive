import { TUNING } from '../config/tuning';
import { clamp, lerp } from '../core/math';
import type { SimSink } from './types';

export class Scoring {
  score = 0;
  distance = 0;
  /** 1 is no combo. */
  combo = 1;
  comboT = 0;
  bestCombo = 1;
  nearMisses = 0;
  insane = 0;
  topKmh = 0;
  /** Seconds of OVERDRIVE left, and how many times it was reached. */
  overT = 0;
  overdrives = 0;

  reset(): void {
    this.score = this.distance = this.comboT = this.overT = this.overdrives = 0;
    this.combo = this.bestCombo = 1;
    this.nearMisses = this.insane = this.topKmh = 0;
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

  step(dt: number, metres: number, kmh: number, oncoming: boolean, sink: SimSink): void {
    const S = TUNING.scoring;
    this.distance += metres;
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

  nearMiss(gap: number, oncoming: boolean, side: number, sink: SimSink): boolean {
    const S = TUNING.scoring, O = TUNING.overdrive;
    const insane = gap < S.insaneGap;
    this.nearMisses++;
    if (insane) this.insane++;
    this.combo = Math.min(S.comboMax, this.combo + 1);
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboT = this.window();
    const begins = this.combo === S.comboMax && this.overT === 0;
    if (begins) {
      this.overT = O.seconds;
      this.overdrives++;
    } else if (this.overT > 0) this.overT = Math.min(O.seconds, this.overT + O.extend);
    const points = (insane ? S.insanePoints : S.nearPoints) * this.combo * this.boost * (oncoming ? S.oncomingMultiplier : 1);
    this.score += points;
    sink.nearMiss(Math.max(0, gap), insane, oncoming, side, points, this.combo);
    if (begins) sink.overdrive(true);
    return insane;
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
