import { clamp } from '../core/math';
import { errorLog } from '../safety/ErrorLog';

type PermissionApi = { requestPermission?: () => Promise<'granted' | 'denied'> };

const FULL_LOCK_DEG = 24;
const DEAD_DEG = 1.2;

/** Steering by tilting the phone. Permission is requested only from a tap, as iOS requires. */
export class Tilt {
  value = 0;
  active = false;
  private raw = 0;
  private zero = 0;
  private seen = false;

  async enable(): Promise<boolean> {
    if (this.active) return true;
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    try {
      const api = DeviceOrientationEvent as unknown as PermissionApi;
      if (api.requestPermission && (await api.requestPermission()) !== 'granted') return false;
      window.addEventListener('deviceorientation', this.onTilt);
      this.active = true;
      // A desktop browser accepts the listener but never sends an event.
      await new Promise((r) => setTimeout(r, 600));
      if (!this.seen) this.disable();
      return this.active;
    } catch (e) {
      errorLog.capture('tilt', e);
      return false;
    }
  }

  disable(): void {
    window.removeEventListener('deviceorientation', this.onTilt);
    this.active = false;
    this.value = 0;
  }

  /** The way the phone is held right now becomes straight ahead. */
  calibrate(): void {
    this.zero = this.raw;
    this.value = 0;
  }

  private onTilt = (e: DeviceOrientationEvent): void => {
    if (e.beta === null || e.gamma === null) return;
    // Gravity along the screen's horizontal axis gives a steering angle that works at any lean-back.
    const b = (e.beta * Math.PI) / 180;
    const g = (e.gamma * Math.PI) / 180;
    const gx = Math.cos(b) * Math.sin(g);
    const gy = Math.sin(b);
    const turn = ((screen.orientation?.angle ?? 0) * Math.PI) / 180;
    const sx = gx * Math.cos(turn) + gy * Math.sin(turn);
    this.raw = (Math.asin(clamp(sx, -1, 1)) * 180) / Math.PI;
    if (!this.seen) {
      this.seen = true;
      this.zero = this.raw;
    }
    const deg = this.raw - this.zero;
    const past = Math.max(0, Math.abs(deg) - DEAD_DEG);
    this.value = Math.sign(deg) * clamp(past / FULL_LOCK_DEG, 0, 1);
  };
}
