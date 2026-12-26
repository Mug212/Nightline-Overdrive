/** One step of player intent, already merged from keyboard, gamepad and touch. */
export interface DriveInput {
  /** -1 full left to 1 full right. */
  steer: number;
  throttle: boolean;
  brake: boolean;
  nitro: boolean;
  /** One press of the gear lever: 1 up, -1 down. Heard once. */
  shift: number;
}

export const newInput = (): DriveInput => ({ steer: 0, throttle: true, brake: false, nitro: false, shift: 0 });

/** Who works the accelerator and the gears. */
export type DriveMode = 'auto' | 'pedal' | 'gears';

/**
 * What a close pass was. thread: between two at once. ghost: oncoming with a hair between. kiss: the full
 * length of a truck or bus. last: out of the way in the last quarter of a second.
 */
export type PassKind = 'near' | 'insane' | 'thread' | 'ghost' | 'kiss' | 'last';
export type PieceKind = 'convoy' | 'works' | 'stalled' | 'sea' | 'tunnel';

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
  /** Widest gap while alongside. */
  maxGap: number;
  /** Seconds to impact while on a collision course, and what was left when the player got out of the way. */
  ttc: number;
  dodge: number;
  /** Part of a set piece: keeps its lane and its place. */
  staged: boolean;
  /** Broken down. Stands still with its hazard lights on. */
  halted: boolean;
  hazard: boolean;
  /** Metres moved toward the edge of its lane, and where it is heading. */
  edge: number;
  edgeTo: number;
  /** Set once scored or touched, so one car scores once. */
  settled: boolean;
  /** Spin and slide after being hit. */
  yaw: number;
  yawRate: number;
  slide: number;
}

/** Discrete things that happened in the last step. The engine turns these into bus events. */
export interface SimSink {
  nearMiss(gap: number, kind: PassKind, oncoming: boolean, side: number, points: number, combo: number): void;
  comboBreak(reason: 'timeout' | 'scrape' | 'barrier' | 'bump' | 'crash', from: number): void;
  scrape(side: number, hard: boolean, barrier: boolean): void;
  bump(rear: boolean): void;
  crash(impactKmh: number, oncoming: boolean, type: number): void;
  gear(gear: number, up: boolean): void;
  nitro(on: boolean): void;
  drift(on: boolean): void;
  overdrive(on: boolean): void;
  slingshot(points: number, combo: number): void;
  /** The points come with the last stage. */
  piece(kind: PieceKind, stage: 'ahead' | 'start' | 'clear', points: number): void;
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
  slingshot: noop,
  piece: noop,
};
