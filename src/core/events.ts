import type { BaseState } from './StateMachine';
import type { WeatherKind } from '../config/weather';
import type { ViewSetting } from '../safety/SafeStorage';
import type { VehicleKind } from '../config/vehicles';
import type { PassKind, PieceKind } from '../sim/types';

export type ComboBreakReason = 'timeout' | 'scrape' | 'barrier' | 'bump' | 'crash';

export interface NearMissEvent {
  gap: number;
  kind: PassKind;
  oncoming: boolean;
  /** -1 when the other car was on the left, 1 on the right. */
  side: number;
  points: number;
  combo: number;
}

export interface CrashEvent {
  impactKmh: number;
  oncoming: boolean;
  kind: VehicleKind;
}

export interface GameEvents {
  state: { from: BaseState; to: BaseState };
  paused: { reason: PauseReason };
  resuming: { seconds: number };
  resumed: Record<string, never>;
  runStart: { seed: number };
  runEnd: RunSummary;
  nearMiss: NearMissEvent;
  comboBreak: { reason: ComboBreakReason; from: number };
  scrape: { side: number; hard: boolean; barrier: boolean };
  bump: { rear: boolean };
  crash: CrashEvent;
  gear: { gear: number; up: boolean };
  nitro: { on: boolean };
  drift: { on: boolean };
  overdrive: { on: boolean };
  slingshot: { points: number; combo: number };
  /** side: where the outer lane of the player's half is. */
  piece: { kind: PieceKind; stage: 'ahead' | 'start' | 'clear'; points: number; side: 1 | -1 };
  mission: { id: string; pay: number };
  view: { view: ViewSetting };
  weather: { kind: WeatherKind };
  thunder: { km: number };
}

export type PauseReason = 'user' | 'hidden' | 'context';

export interface RunSummary {
  score: number;
  distance: number;
  seconds: number;
  topKmh: number;
  bestCombo: number;
  nearMisses: number;
  insane: number;
  overdrives: number;
  threads: number;
  ghosts: number;
  kisses: number;
  lasts: number;
  slingshots: number;
  pieces: number;
  /** Metres on the wrong side of the road. */
  wrongSide: number;
  /** Seconds sideways. */
  drift: number;
  /** Longest stretch without touching anything, m. */
  clean: number;
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private handlers = new Map<keyof GameEvents, Set<Handler<never>>>();

  constructor(private onHandlerError: (e: unknown, type: string) => void = () => {}) {}

  on<K extends keyof GameEvents>(type: K, fn: Handler<GameEvents[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => void set.delete(fn as Handler<never>);
  }

  /** One failing listener must not stop the others or the game loop. */
  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const fn of set) {
      try {
        (fn as Handler<GameEvents[K]>)(payload);
      } catch (e) {
        this.onHandlerError(e, type);
      }
    }
  }
}
