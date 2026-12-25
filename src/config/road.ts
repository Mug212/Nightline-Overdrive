/** Road geometry shared by the simulation and the renderer. Fixed at build time. */
export const LANE_W = 3.6;
export const LANES = 4;
export const HALF_ROAD = (LANE_W * LANES) / 2;
/** The barrier is close on purpose: a wide shoulder would be a safe place to farm near misses. */
export const BARRIER_D = HALF_ROAD + 0.6;

export const laneCentre = (lane: number): number => (lane - (LANES - 1) / 2) * LANE_W;

/**
 * Visual curves and hills as sums of sines, sampled by the vertex shader and the camera.
 * Radius of curvature is 1 / (A·w²). Hills stay gentle enough that a crest never hides
 * traffic closer than about 450 m.
 */
export const BEND = {
  amp: [62, 16, 3.4, 0.9],
  freq: [(2 * Math.PI) / 1730, (2 * Math.PI) / 910, (2 * Math.PI) / 1390, (2 * Math.PI) / 720],
};

/** Curvature of the road at a distance, 1/m. Positive bends right. */
export const curvatureAt = (s: number): number => {
  let k = 0;
  for (let i = 0; i < 2; i++) k -= BEND.amp[i]! * BEND.freq[i]! ** 2 * Math.sin(BEND.freq[i]! * s);
  return k;
};
/** Compass-like heading of the road at a distance, radians. Positive points right. */
export const headingAt = (s: number): number => {
  let k = 0;
  for (let i = 0; i < 2; i++) k += BEND.amp[i]! * BEND.freq[i]! * Math.cos(BEND.freq[i]! * s);
  return Math.atan(k);
};
