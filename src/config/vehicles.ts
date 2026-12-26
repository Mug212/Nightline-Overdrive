export type VehicleKind =
  | 'hatch' | 'sedan' | 'suv' | 'van' | 'semi' | 'bus' | 'police'
  | 'mini' | 'zip' | 'premium' | 'cross' | 'midsuv' | 'ladder' | 'taxi' | 'auto' | 'tempo' | 'truck' | 'tipper' | 'citybus'
  | 'classic' | 'maxi' | 'trail' | 'pickup' | 'jeep' | 'sacks';
/** Whose roads these are. It decides what drives on them, how the street looks and what the boards say. */
export type Region = 'world' | 'india' | 'hills';

export interface VehicleSpec {
  kind: VehicleKind;
  halfL: number;
  halfW: number;
  height: number;
  /** Relative to lane flow speed. */
  pace: number;
  /** Spawn weight early and late in a run, where it is found. */
  world?: [number, number];
  india?: [number, number];
  hills?: [number, number];
  /** Truck or bus: long, slow to stop, and worth a slipstream. */
  heavy?: boolean;
}

/** Real sizes. The shapes are of the kind seen on each road, the names and badges are nobody's. The first four also park at the kerb. */
export const VEHICLES: readonly VehicleSpec[] = [
  { kind: 'hatch', halfL: 1.95, halfW: 0.87, height: 1.48, pace: 1.0, world: [26, 18] },
  { kind: 'sedan', halfL: 2.3, halfW: 0.91, height: 1.42, pace: 1.02, world: [30, 24], india: [9, 8], hills: [3, 3] },
  { kind: 'suv', halfL: 2.35, halfW: 0.97, height: 1.74, pace: 1.0, world: [20, 18] },
  { kind: 'van', halfL: 2.65, halfW: 1.0, height: 2.15, pace: 0.96, world: [12, 14], india: [4, 4], hills: [3, 3] },
  { kind: 'semi', halfL: 7.8, halfW: 1.25, height: 3.9, pace: 0.88, heavy: true, world: [6, 15] },
  { kind: 'bus', halfL: 5.8, halfW: 1.24, height: 3.15, pace: 0.9, heavy: true, world: [4, 8] },
  { kind: 'police', halfL: 2.4, halfW: 0.93, height: 1.46, pace: 1.04, world: [2, 3], india: [1.5, 2], hills: [1.5, 2] },
  { kind: 'mini', halfL: 1.74, halfW: 0.75, height: 1.5, pace: 0.96, india: [11, 7], hills: [9, 6] },
  { kind: 'zip', halfL: 1.93, halfW: 0.86, height: 1.52, pace: 1.02, india: [16, 12], hills: [8, 6] },
  { kind: 'premium', halfL: 1.995, halfW: 0.88, height: 1.5, pace: 1.03, india: [10, 9] },
  { kind: 'cross', halfL: 2.0, halfW: 0.89, height: 1.62, pace: 1.01, india: [11, 9], hills: [8, 6] },
  { kind: 'midsuv', halfL: 2.16, halfW: 0.89, height: 1.64, pace: 1.02, india: [14, 12], hills: [9, 8] },
  { kind: 'ladder', halfL: 2.28, halfW: 0.92, height: 1.9, pace: 1.0, india: [9, 10], hills: [12, 11] },
  { kind: 'taxi', halfL: 2.0, halfW: 0.86, height: 1.5, pace: 0.98, india: [8, 6] },
  { kind: 'auto', halfL: 1.32, halfW: 0.66, height: 1.72, pace: 0.86, india: [13, 11] },
  { kind: 'tempo', halfL: 1.9, halfW: 0.76, height: 1.86, pace: 0.9, india: [6, 7], hills: [3, 3] },
  { kind: 'truck', halfL: 4.5, halfW: 1.22, height: 3.2, pace: 0.86, heavy: true, india: [5, 12], hills: [8, 15] },
  { kind: 'tipper', halfL: 3.6, halfW: 1.24, height: 3.05, pace: 0.86, heavy: true, india: [3, 7], hills: [4, 8] },
  { kind: 'citybus', halfL: 5.7, halfW: 1.25, height: 3.1, pace: 0.9, heavy: true, india: [4, 8], hills: [4, 6] },
  { kind: 'classic', halfL: 2.16, halfW: 0.84, height: 1.6, pace: 0.95, india: [3, 2], hills: [2, 2] },
  { kind: 'maxi', halfL: 2.2, halfW: 0.87, height: 1.94, pace: 0.98, india: [3, 3], hills: [14, 12] },
  { kind: 'trail', halfL: 1.99, halfW: 0.92, height: 1.86, pace: 1.0, india: [6, 6], hills: [10, 10] },
  { kind: 'pickup', halfL: 2.55, halfW: 0.92, height: 1.8, pace: 0.96, india: [5, 6], hills: [9, 10] },
  { kind: 'jeep', halfL: 1.78, halfW: 0.8, height: 1.86, pace: 0.92, india: [1.5, 1.5], hills: [7, 6] },
  { kind: 'sacks', halfL: 4.5, halfW: 1.3, height: 4.05, pace: 0.84, heavy: true, india: [2, 5], hills: [3, 8] },
];

/** In the order of their prices. mini, zip, midsuv and ladder are the same shapes that drive on Indian roads. */
export const CAR_IDS = ['coupe', 'zip', 'mini', 'drift', 'midsuv', 'ladder', 'track', 'hyper'] as const;
export type CarId = (typeof CAR_IDS)[number];
export type EngineKind = 'v8' | 'six' | 'four' | 'twelve' | 'three' | 'diesel';

/** How a car differs from the coupe. 1 is the same, 1.1 is a tenth more. All of them can beat the same traffic. */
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
  /** How many knocks it takes. */
  tough: number;
}

export interface PlayerCar {
  id: CarId;
  /** Night Credits. Two of them are free. */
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
  /** How much higher the driver sits than in the coupe, m, and how wide the cabin is against it. */
  lift: number;
  cabin: number;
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
    pipes: [-0.6, -0.46, 0.46, 0.6], pipeY: 0.325, lift: 0, cabin: 1,
    stats: { accel: 1, top: 1, brake: 1, lateral: 1, response: 1, slide: 1, draft: 1, tank: 1, tough: 1 },
  },
  // Light and quick on its feet.
  zip: {
    id: 'zip', price: 0, engine: 'four',
    halfL: 1.93, halfW: 0.86, height: 1.52, wheelBase: 2.45, track: 1.5, wheelR: 0.315,
    pipes: [-0.54, -0.42], pipeY: 0.265, lift: 0.19, cabin: 0.93,
    stats: { accel: 1.02, top: 0.96, brake: 1.08, lateral: 1.07, response: 0.88, slide: 1.05, draft: 1.2, tank: 0.95, tough: 0.95 },
  },
  // Fits through gaps that others only look at. One hard knock is felt.
  mini: {
    id: 'mini', price: 14000, engine: 'three',
    halfL: 1.74, halfW: 0.75, height: 1.5, wheelBase: 2.3, track: 1.31, wheelR: 0.275,
    pipes: [-0.44, -0.34], pipeY: 0.245, lift: 0.16, cabin: 0.88,
    stats: { accel: 0.98, top: 0.93, brake: 1.1, lateral: 1.15, response: 0.78, slide: 0.9, draft: 1.5, tank: 0.85, tough: 0.7 },
  },
  drift: {
    id: 'drift', price: 26000, engine: 'six',
    halfL: 2.24, halfW: 0.93, height: 1.27, wheelBase: 2.66, track: 1.58, wheelR: 0.335,
    pipes: [0.44, 0.62], pipeY: 0.3, lift: 0, cabin: 1,
    stats: { accel: 1.02, top: 0.99, brake: 0.95, lateral: 0.98, response: 1.12, slide: 1.35, draft: 1.7, tank: 1.05, tough: 0.95 },
  },
  // Does nothing badly and goes on for ever.
  midsuv: {
    id: 'midsuv', price: 34000, engine: 'four',
    halfL: 2.16, halfW: 0.89, height: 1.64, wheelBase: 2.68, track: 1.54, wheelR: 0.352,
    pipes: [-0.58, 0.58], pipeY: 0.31, lift: 0.29, cabin: 0.96,
    stats: { accel: 1, top: 0.97, brake: 1.02, lateral: 0.98, response: 1.08, slide: 0.95, draft: 1.25, tank: 1.35, tough: 1.35 },
  },
  // Heavy, tall and hard to hurt.
  ladder: {
    id: 'ladder', price: 42000, engine: 'diesel',
    halfL: 2.28, halfW: 0.92, height: 1.9, wheelBase: 2.8, track: 1.58, wheelR: 0.385,
    pipes: [0.5, 0.64], pipeY: 0.36, lift: 0.39, cabin: 0.98,
    stats: { accel: 1.04, top: 0.95, brake: 0.88, lateral: 0.92, response: 1.18, slide: 1.15, draft: 1.4, tank: 1.5, tough: 1.8 },
  },
  track: {
    id: 'track', price: 60000, engine: 'four',
    halfL: 2.18, halfW: 0.95, height: 1.2, wheelBase: 2.56, track: 1.62, wheelR: 0.34,
    pipes: [-0.07, 0.07], pipeY: 0.33, lift: 0, cabin: 1,
    stats: { accel: 1.06, top: 0.97, brake: 1.3, lateral: 1.12, response: 0.8, slide: 0.8, draft: 0.9, tank: 0.7, tough: 0.85 },
  },
  hyper: {
    id: 'hyper', price: 115000, engine: 'twelve',
    halfL: 2.25, halfW: 0.96, height: 1.1, wheelBase: 2.7, track: 1.62, wheelR: 0.35,
    pipes: [-0.13, 0.13], pipeY: 0.56, lift: 0, cabin: 1,
    stats: { accel: 1.16, top: 1.07, brake: 0.74, lateral: 0.96, response: 1.04, slide: 0.9, draft: 0.8, tank: 1.1, tough: 0.8 },
  },
};
