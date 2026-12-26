/** One step of player intent, already merged from keyboard, gamepad and touch. */
export interface DriveInput {
  /** -1 full left to 1 full right. */
  steer: number;
  throttle: boolean;
  brake: boolean;
  nitro: boolean;
}

export const newInput = (): DriveInput => ({ steer: 0, throttle: true, brake: false, nitro: false });

export enum LaneState {
  Cruise = 0,
  Signal = 1,
  Move = 2,
}

/** Traffic vehicle. Objects are pooled and reused, never reallocated during a run. */
export interface Vehicle {
  active: boolean;
  id: number;
  type: number;
  /** 1 travels with the player's direction, -1 is oncoming. */
  dir: 1 | -1;
  halfL: number;
  halfW: number;
  s: number;
  prevS: number;
  d: number;
  prevD: number;
  /** Speed along its own direction, m/s, never negative. */
  v: number;
  cruise: number;
  lane: number;
  fromLane: number;
  laneState: LaneState;
  laneT: number;
  accel: number;
  braking: boolean;
  wanderPhase: number;
  paint: number;
  /** Tightest gap to the player while alongside. */
  minGap: number;
  /** Set once scored or touched, so one car scores once. */
  settled: boolean;
  /** Spin and slide after being hit. */
  yaw: number;
  yawRate: number;
  slide: number;
}

/** Discrete things that happened in the last step. The engine turns these into bus events. */
export interface SimSink {
  nearMiss(gap: number, insane: boolean, oncoming: boolean, side: number, points: number, combo: number): void;
  comboBreak(reason: 'timeout' | 'scrape' | 'barrier' | 'bump' | 'crash', from: number): void;
  scrape(side: number, hard: boolean, barrier: boolean): void;
  bump(rear: boolean): void;
  crash(impactKmh: number, oncoming: boolean, type: number): void;
  gear(gear: number, up: boolean): void;
  nitro(on: boolean): void;
  drift(on: boolean): void;
  overdrive(on: boolean): void;
}

const noop = (): void => {};
export const NULL_SINK: SimSink = {
  nearMiss: noop,
  comboBreak: noop,
  scrape: noop,
  bump: noop,
  crash: noop,
  gear: noop,
  nitro: noop,
  drift: noop,
  overdrive: noop,
};
