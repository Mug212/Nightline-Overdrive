import { TUNING } from '../config/tuning';
import { clamp } from '../core/math';
import type { Settings } from '../safety/SafeStorage';
import type { DriveInput } from '../sim/types';
import { Tilt } from './Tilt';
import { TouchControls } from './TouchControls';

export type InputAction = 'confirm' | 'pause' | 'back' | 'view';

const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];
const GAS = ['ArrowUp', 'KeyW'];
const BRAKE = ['ArrowDown', 'KeyS', 'Space'];
const NITRO = ['ShiftLeft', 'ShiftRight'];
const GEAR: Record<string, number> = { KeyE: 1, KeyQ: -1 };
const GAME_KEYS = new Set([...LEFT, ...RIGHT, ...GAS, ...BRAKE, ...NITRO]);

/** Merges keyboard, gamepad and touch into one DriveInput per simulation step. */
export class InputManager {
  readonly touch: TouchControls;
  readonly tilt = new Tilt();
  private down = new Set<string>();
  private padButtons = 0;
  private driving = false;
  /** Presses of the gear lever that no simulation step has seen yet. */
  private lever = 0;

  constructor(
    root: HTMLElement,
    private settings: Settings,
    private onAction: (a: InputAction) => void,
  ) {
    this.touch = new TouchControls(root, settings, (way) => (this.lever = way));
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.release());
  }

  setDriving(on: boolean): void {
    this.driving = on;
    this.touch.setActive(on);
    if (!on) this.release();
  }

  /** Forget held keys and touches, so nothing sticks across a pause or tab switch. */
  release(): void {
    this.down.clear();
    this.lever = 0;
    this.touch.release();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    const typing = target?.tagName === 'INPUT' || target?.tagName === 'SELECT';
    if (typing) {
      if (e.code === 'Escape') target.blur();
      return;
    }
    if (this.driving && GAME_KEYS.has(e.code)) {
      e.preventDefault();
      this.down.add(e.code);
      return;
    }
    if (e.repeat) return;
    if (this.driving && this.settings.drive === 'gears' && GEAR[e.code]) {
      this.lever = GEAR[e.code]!;
      return;
    }
    if (e.code === 'KeyC') this.onAction('view');
    else if (e.code === 'KeyP') this.onAction('pause');
    else if (e.code === 'Escape') this.onAction('back');
    else if ((e.code === 'Space' || e.code === 'Enter') && target?.tagName !== 'BUTTON') {
      e.preventDefault();
      this.onAction('confirm');
    }
  }

  private any(codes: string[]): boolean {
    for (const c of codes) if (this.down.has(c)) return true;
    return false;
  }

  /** Reads the pad once per frame. Buttons that act on menus fire on press only. */
  private pad(): Gamepad | null {
    let pads: (Gamepad | null)[];
    try {
      pads = navigator.getGamepads?.() ?? [];
    } catch {
      return null; // Blocked by permissions policy in some frames.
    }
    for (const p of pads) if (p?.connected && p.mapping === 'standard') return p;
    return null;
  }

  read(out: DriveInput): void {
    let steer = (this.any(RIGHT) ? 1 : 0) - (this.any(LEFT) ? 1 : 0);
    let gas = this.any(GAS) || this.touch.gas;
    let brake = this.any(BRAKE);
    let nitro = this.any(NITRO);

    const t = this.touch;
    if (steer === 0) {
      steer = t.digital !== 0 ? t.digital : expo(this.settings.touch === 'tilt' ? this.tilt.value : t.analog);
    }
    brake ||= t.brake;
    nitro ||= t.nitro;

    const pad = this.pad();
    if (pad) {
      const b = pad.buttons;
      const x = pad.axes[0] ?? 0;
      if (steer === 0 && Math.abs(x) > 0.12) steer = expo(Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88));
      if (steer === 0) steer = (b[15]?.pressed ? 1 : 0) - (b[14]?.pressed ? 1 : 0);
      gas ||= (b[7]?.value ?? 0) > 0.15;
      brake ||= (b[6]?.value ?? 0) > 0.15 || !!b[1]?.pressed;
      const gears = this.settings.drive === 'gears';
      nitro ||= !!b[0]?.pressed || (!gears && !!b[5]?.pressed);
      const bits = (b[0]?.pressed ? 1 : 0) | (b[9]?.pressed ? 2 : 0) | (b[1]?.pressed ? 4 : 0) | (b[3]?.pressed ? 8 : 0) | (b[5]?.pressed ? 16 : 0) | (b[4]?.pressed ? 32 : 0);
      const pressed = bits & ~this.padButtons;
      this.padButtons = bits;
      if (pressed & 2) this.onAction('pause');
      if (pressed & 8) this.onAction('view');
      if (gears && this.driving && pressed & 48) this.lever = pressed & 16 ? 1 : -1;
      if (!this.driving && pressed & 1) this.onAction('confirm');
      if (!this.driving && pressed & 4) this.onAction('back');
    }

    out.steer = clamp(steer, -1, 1);
    out.throttle = this.settings.drive === 'auto' || gas;
    out.brake = brake;
    out.nitro = nitro;
    // Stays until a simulation step has used it, because not every picture has one.
    if (this.lever) out.shift = this.lever;
    this.lever = 0;
  }
}

const expo = (x: number): number => Math.sign(x) * Math.pow(Math.min(1, Math.abs(x)), TUNING.steer.analogExpo);
