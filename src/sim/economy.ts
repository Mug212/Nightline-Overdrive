import { TUNING } from '../config/tuning';
import type { RunSummary } from '../core/events';

/** What a run earned, line by line, in Night Credits. */
export interface Pay {
  distance: number;
  near: number;
  insane: number;
  overdrive: number;
  named: number;
  pieces: number;
  total: number;
}

/** Paid for what happened on the road, not for the score, which one lucky chain can multiply by twenty. */
export const runPay = (r: Pick<RunSummary, 'distance' | 'nearMisses' | 'insane' | 'overdrives' | 'threads' | 'ghosts' | 'kisses' | 'lasts' | 'slingshots' | 'pieces'>): Pay => {
  const E = TUNING.economy;
  const whole = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const distance = whole((r.distance / 1000) * E.perKm);
  const passes = r.threads + r.ghosts + r.kisses + r.lasts;
  const near = whole((r.nearMisses - r.insane - passes) * E.perNear);
  const named = whole((passes + r.slingshots) * E.perNamed);
  const pieces = whole(r.pieces * E.perPiece);
  const insane = whole(r.insane * E.perInsane);
  const overdrive = whole(r.overdrives * E.perOverdrive);
  return { distance, near, insane, overdrive, named, pieces, total: distance + near + insane + overdrive + named + pieces };
};
