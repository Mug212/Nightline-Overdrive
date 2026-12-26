import { TUNING } from '../config/tuning';
import type { RunSummary } from '../core/events';

/** What a run earned, line by line, in Night Credits. */
export interface Pay {
  distance: number;
  near: number;
  insane: number;
  overdrive: number;
  total: number;
}

/** Paid for what happened on the road, not for the score, which one lucky chain can multiply by twenty. */
export const runPay = (r: Pick<RunSummary, 'distance' | 'nearMisses' | 'insane' | 'overdrives'>): Pay => {
  const E = TUNING.economy;
  const whole = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const distance = whole((r.distance / 1000) * E.perKm);
  const near = whole((r.nearMisses - r.insane) * E.perNear);
  const insane = whole(r.insane * E.perInsane);
  const overdrive = whole(r.overdrives * E.perOverdrive);
  return { distance, near, insane, overdrive, total: distance + near + insane + overdrive };
};
