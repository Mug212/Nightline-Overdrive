export const STEP = 1 / 60;
export const MAX_FRAME = 0.05;
const MAX_STEPS = 4;

/** Accumulator for a fixed 60 Hz simulation. Returns the interpolation factor for rendering. */
export class FixedStep {
  private acc = 0;

  reset(): void {
    this.acc = 0;
  }

  advance(frameSeconds: number, step: () => void): number {
    this.acc += Math.min(Math.max(frameSeconds, 0), MAX_FRAME);
    let n = 0;
    // The epsilon absorbs rounding, so exact 60 Hz frames run exactly one step each.
    while (this.acc >= STEP - 1e-9 && n < MAX_STEPS) {
      step();
      this.acc -= STEP;
      n++;
    }
    if (this.acc < 0) this.acc = 0;
    if (this.acc > STEP) this.acc = STEP;
    return this.acc / STEP;
  }
}
