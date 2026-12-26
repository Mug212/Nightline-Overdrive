export type VehicleKind = 'hatch' | 'sedan' | 'suv' | 'van' | 'semi' | 'bus' | 'police';

export interface VehicleSpec {
  kind: VehicleKind;
  halfL: number;
  halfW: number;
  height: number;
  /** Relative to lane flow speed. */
  pace: number;
  /** Spawn weight early and late in a run. */
  weight: [number, number];
}

export const VEHICLES: readonly VehicleSpec[] = [
  { kind: 'hatch', halfL: 1.95, halfW: 0.87, height: 1.48, pace: 1.0, weight: [26, 18] },
  { kind: 'sedan', halfL: 2.3, halfW: 0.91, height: 1.42, pace: 1.02, weight: [30, 24] },
  { kind: 'suv', halfL: 2.35, halfW: 0.97, height: 1.74, pace: 1.0, weight: [20, 18] },
  { kind: 'van', halfL: 2.65, halfW: 1.0, height: 2.15, pace: 0.96, weight: [12, 14] },
  { kind: 'semi', halfL: 7.8, halfW: 1.25, height: 3.9, pace: 0.88, weight: [6, 15] },
  { kind: 'bus', halfL: 5.8, halfW: 1.24, height: 3.15, pace: 0.9, weight: [4, 8] },
  { kind: 'police', halfL: 2.4, halfW: 0.93, height: 1.46, pace: 1.04, weight: [2, 3] },
];

export const PLAYER_CAR = {
  halfL: 2.22, halfW: 0.95, height: 1.24, wheelBase: 2.62, track: 1.6, wheelR: 0.34,
  /** The four exhaust pipes: across, and their height. */
  pipes: [-0.6, -0.46, 0.46, 0.6], pipeY: 0.325,
};
