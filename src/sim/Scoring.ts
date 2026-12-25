import { TUNING } from '../config/tuning';
import { lerp } from '../core/math';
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

  reset(): void {
    this.score = this.distance = this.comboT = 0;
    this.combo = this.bestCombo = 1;
    this.nearMisses = this.insane = this.topKmh = 0;
  }

  /** Seconds allowed between near misses. Shrinks as the combo climbs. */
  window(): number {
    const S = TUNING.scoring;
    return lerp(S.comboWindowStart, S.comboWindowEnd, (this.combo - 2) / (S.comboMax - 2));
  }

  /** Share of the combo timer left, for the HUD. */
  get comboLeft(): number {
    return this.combo > 1 ? this.comboT / this.window() : 0;
  }

  step(dt: number, metres: number, kmh: number, oncoming: boolean, sink: SimSink): void {
    const S = TUNING.scoring;
    this.distance += metres;
    if (kmh > this.topKmh) this.topKmh = kmh;
    this.score += metres * S.pointsPerMetre * this.combo * (oncoming ? S.oncomingMultiplier : 1);
    if (this.combo > 1) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.breakCombo('timeout', sink);
    }
  }

  nearMiss(gap: number, oncoming: boolean, side: number, sink: SimSink): boolean {
    const S = TUNING.scoring;
    const insane = gap < S.insaneGap;
    this.nearMisses++;
    if (insane) this.insane++;
    this.combo = Math.min(S.comboMax, this.combo + 1);
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboT = this.window();
    const points = (insane ? S.insanePoints : S.nearPoints) * this.combo * (oncoming ? S.oncomingMultiplier : 1);
    this.score += points;
    sink.nearMiss(Math.max(0, gap), insane, oncoming, side, points, this.combo);
    return insane;
  }

  breakCombo(reason: 'timeout' | 'scrape' | 'barrier' | 'bump' | 'crash', sink: SimSink): void {
    if (this.combo <= 1) return;
    const from = this.combo;
    this.combo = 1;
    this.comboT = 0;
    sink.comboBreak(reason, from);
  }
}
