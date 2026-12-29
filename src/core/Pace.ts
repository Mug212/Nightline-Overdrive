/** Slowest steady rate to settle for on a fast screen, ms per frame. */
const SLOWEST = 17.2;
const SAMPLES = 32;

/**
 * Decides on which refreshes of the screen to draw. A fast screen asks for more pictures than a small
 * graphics card can finish. Drawing all of them builds a queue: uneven motion, late steering, and at worst
 * the browser holds everything back. Every second refresh, exactly, feels far better.
 */
export class Pace {
  /** What one frame takes the graphics card, ms. Zero means unknown, and draws every time. */
  cost = 0;
  private gaps = new Float32Array(SAMPLES);
  private sorted = new Float32Array(SAMPLES);
  private n = 0;
  private refresh = 0;
  private drawn = -1;

  /** Draw on every n-th refresh. */
  get every(): number {
    if (this.refresh === 0 || this.cost === 0) return 1;
    const needed = Math.ceil((this.cost * 1.1) / this.refresh);
    return Math.max(1, Math.min(needed, Math.floor(SLOWEST / this.refresh)));
  }

  /** Call on every refresh. False means skip this one. */
  due(now: number, gap: number): boolean {
    if (gap > 3 && gap < 50) {
      this.gaps[this.n++ % SAMPLES] = gap;
      if (this.n % SAMPLES === 0) {
        this.sorted.set(this.gaps);
        this.sorted.sort();
        // Late refreshes are multiples of the real one, so a low value is the honest one.
        this.refresh = this.sorted[SAMPLES >> 2]!;
      }
    }
    // Half a refresh of slack, because the clock jitters.
    if (this.drawn >= 0 && now - this.drawn < (this.every - 0.5) * this.refresh) return false;
    this.drawn = now;
    return true;
  }
}
