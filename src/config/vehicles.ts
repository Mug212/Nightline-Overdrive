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

export const CAR_IDS = ['coupe', 'drift', 'track', 'hyper'] as const;
export type CarId = (typeof CAR_IDS)[number];
export type EngineKind = 'v8' | 'six' | 'four' | 'twelve';

/** How a car differs from the coupe. 1 is the same, 1.1 is a tenth more. All four can beat the same traffic. */
export interface CarStats {
  accel: number;
  /** Top speed, with and without nitro. */
  top: number;
  brake: number;
  /** How fast it crosses the road. */
  lateral: number;
  /** How long it takes to answer the wheel. Less is sharper. */
  response: number;
  /** Size of a slide, and the nitro it earns. */
  slide: number;
  /** Pull and nitro behind a truck. */
  draft: number;
  /** How long a full nitro tank lasts. */
  tank: number;
}

export interface PlayerCar {
  id: CarId;
  /** Night Credits. The first one is free. */
  price: number;
  halfL: number;
  halfW: number;
  height: number;
  wheelBase: number;
  /** Between the middles of the left and right tyres. */
  track: number;
  wheelR: number;
  /** The exhaust pipes: across, and their height. */
  pipes: readonly number[];
  pipeY: number;
  engine: EngineKind;
  stats: CarStats;
}

/** Where a pipe ends, m behind the middle of the car. The tail bulges most in the middle, so pipes there reach further. */
export const pipeEnd = (car: PlayerCar, x: number): number => car.halfL + 0.055 + 0.05 * (1 - (x / car.halfW) ** 2);

/** Side-grades, never plain upgrades: each is best at something and worst at something else. */
export const CARS: Record<CarId, PlayerCar> = {
  coupe: {
    id: 'coupe', price: 0, engine: 'v8',
    halfL: 2.22, halfW: 0.95, height: 1.24, wheelBase: 2.62, track: 1.6, wheelR: 0.34,
    pipes: [-0.6, -0.46, 0.46, 0.6], pipeY: 0.325,
    stats: { accel: 1, top: 1, brake: 1, lateral: 1, response: 1, slide: 1, draft: 1, tank: 1 },
  },
  drift: {
    id: 'drift', price: 10000, engine: 'six',
    halfL: 2.24, halfW: 0.93, height: 1.27, wheelBase: 2.66, track: 1.58, wheelR: 0.335,
    pipes: [0.44, 0.62], pipeY: 0.3,
    stats: { accel: 1.02, top: 0.99, brake: 0.95, lateral: 0.98, response: 1.12, slide: 1.35, draft: 1.7, tank: 1.05 },
  },
  track: {
    id: 'track', price: 50000, engine: 'four',
    halfL: 2.18, halfW: 0.95, height: 1.2, wheelBase: 2.56, track: 1.62, wheelR: 0.34,
    pipes: [-0.07, 0.07], pipeY: 0.33,
    stats: { accel: 1.06, top: 0.97, brake: 1.3, lateral: 1.12, response: 0.8, slide: 0.8, draft: 0.9, tank: 0.7 },
  },
  hyper: {
    id: 'hyper', price: 120000, engine: 'twelve',
    halfL: 2.25, halfW: 0.96, height: 1.1, wheelBase: 2.7, track: 1.62, wheelR: 0.35,
    pipes: [-0.13, 0.13], pipeY: 0.56,
    stats: { accel: 1.16, top: 1.07, brake: 0.74, lateral: 0.96, response: 1.04, slide: 0.9, draft: 0.8, tank: 1.1 },
  },
};
