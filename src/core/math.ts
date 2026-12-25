export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
/** Frame-rate independent smoothing toward a target. */
export const damp = (a: number, b: number, perSecond: number, dt: number): number =>
  b + (a - b) * Math.exp(-perSecond * dt);
/** Move toward a target by at most maxStep. */
export const approach = (a: number, b: number, maxStep: number): number =>
  a < b ? Math.min(a + maxStep, b) : Math.max(a - maxStep, b);
