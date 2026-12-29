import type { Rng } from '../core/Rng';
import { world } from './uniforms';

/** One strike lights the sky once with a soft echo, at least five seconds apart, so it never strobes. */
export class Lightning {
  /** Told how far away it struck, km, so the thunder can arrive late. */
  onStrike: ((km: number) => void) | null = null;
  soft = false;
  private wait = 3;
  private age = 99;
  private power = 1;

  constructor(private rng: Rng) {}

  update(dt: number, thunder: number): void {
    this.age += dt;
    if (thunder > 0.5) {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = this.rng.range(5, 14);
        this.age = 0;
        const km = this.rng.range(0.4, 4);
        this.power = 1.15 - km * 0.2;
        this.onStrike?.(km);
      }
    }
    const a = this.age;
    const rise = this.soft ? 0.35 : 0.05;
    const f = Math.min(1, a / rise) * Math.exp(-a * (this.soft ? 1.6 : 3.4));
    world.uFlash.value = f < 0.004 ? 0 : f * this.power * (this.soft ? 0.3 : 1) * thunder;
  }
}
