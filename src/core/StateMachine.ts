export type BaseState = 'BOOT' | 'MENU' | 'COUNTDOWN' | 'DRIVING' | 'CRASH' | 'REVIVE_OFFER' | 'RESULTS';
export type Overlay = 'NONE' | 'PAUSED' | 'AD_BREAK';

const LEGAL: Record<BaseState, readonly BaseState[]> = {
  BOOT: ['MENU'],
  MENU: ['COUNTDOWN'],
  COUNTDOWN: ['DRIVING', 'MENU'],
  DRIVING: ['CRASH', 'RESULTS', 'MENU', 'COUNTDOWN'],
  // The revive offer is conditional, so a crash can go straight to results.
  CRASH: ['REVIVE_OFFER', 'RESULTS'],
  REVIVE_OFFER: ['COUNTDOWN', 'RESULTS'],
  RESULTS: ['COUNTDOWN', 'MENU'],
};

const PAUSABLE: readonly BaseState[] = ['MENU', 'COUNTDOWN', 'DRIVING', 'CRASH'];

export class StateMachine {
  state: BaseState = 'BOOT';
  overlay: Overlay = 'NONE';

  constructor(
    private onChange: (from: BaseState, to: BaseState) => void,
    private onIllegal: (message: string) => void,
  ) {}

  go(to: BaseState): boolean {
    if (this.overlay === 'AD_BREAK') {
      this.onIllegal(`${this.state} -> ${to} during ad break`);
      return false;
    }
    if (!LEGAL[this.state].includes(to)) {
      this.onIllegal(`${this.state} -> ${to}`);
      return false;
    }
    const from = this.state;
    this.state = to;
    this.overlay = 'NONE';
    this.onChange(from, to);
    return true;
  }

  setOverlay(next: Overlay): boolean {
    if (next === this.overlay) return false;
    const bothBusy = next !== 'NONE' && this.overlay !== 'NONE';
    if (bothBusy || (next === 'PAUSED' && !PAUSABLE.includes(this.state))) {
      this.onIllegal(`overlay ${this.overlay} -> ${next} in ${this.state}`);
      return false;
    }
    this.overlay = next;
    return true;
  }
}
