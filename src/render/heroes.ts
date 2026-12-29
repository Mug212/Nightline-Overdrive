import type { BufferGeometry } from 'three';
import type { RimOption } from '../config/style';
import { CARS, type CarId, pipeEnd, type PlayerCar } from '../config/vehicles';
import { lerp } from '../core/math';
import { BLACK, GLASS, gaps, mirrors, plate, WHITE } from './carGeometry';
import { CarBuilder, PART, type BodySpec } from './CarBuilder';
import { type Passenger, passenger, SHAPES as INDIAN } from './indian';

type Shape = Omit<BodySpec, 'L' | 'W' | 'axleF' | 'axleR' | 'wheelR'>;
type Finish = (g: CarBuilder, s: BodySpec, car: PlayerCar, text: string) => void;

const DARK = '#08090b';

/** Long bonnet, cabin pushed back, wide hips, clipped tail. */
const COUPE: Shape = {
  y0: 0.15,
  deck: [[0, 0.5], [0.03, 0.575], [0.1, 0.66], [0.25, 0.79], [0.36, 0.84], [0.7, 0.95], [0.88, 0.955], [0.955, 0.985], [0.985, 0.995], [1, 0.94]],
  belt: [[0, 0.46], [0.03, 0.53], [0.09, 0.64], [0.19, 0.77], [0.32, 0.775], [0.5, 0.79], [0.66, 0.86], [0.8, 0.915], [0.93, 0.9], [1, 0.84]],
  plan: [[0, 0.7], [0.015, 0.83], [0.06, 0.93], [0.18, 0.985], [0.36, 0.955], [0.52, 0.945], [0.68, 0.98], [0.8, 1], [0.92, 0.975], [0.98, 0.915], [1, 0.87]],
  roof: [[0.31, 0.79], [0.35, 0.87], [0.45, 1.09], [0.52, 1.2], [0.59, 1.235], [0.67, 1.215], [0.76, 1.12], [0.86, 0.995], [0.92, 0.93]],
  roofW: 0.58, baseW: 0.89, flare: 0.02, crease: 0.016,
};
/** A nineties saloon-coupe: upright nose, three clear boxes, a flat boot. */
const DRIFT: Shape = {
  y0: 0.14,
  deck: [[0, 0.6], [0.02, 0.655], [0.08, 0.7], [0.2, 0.77], [0.38, 0.835], [0.72, 0.93], [0.86, 0.945], [0.965, 0.95], [1, 0.9]],
  belt: [[0, 0.56], [0.025, 0.62], [0.08, 0.69], [0.19, 0.775], [0.34, 0.79], [0.5, 0.805], [0.66, 0.85], [0.8, 0.895], [0.94, 0.89], [1, 0.85]],
  plan: [[0, 0.8], [0.012, 0.89], [0.045, 0.945], [0.17, 0.985], [0.34, 0.945], [0.52, 0.94], [0.66, 0.96], [0.8, 1], [0.93, 0.98], [0.985, 0.94], [1, 0.91]],
  roof: [[0.35, 0.81], [0.39, 0.9], [0.465, 1.11], [0.525, 1.23], [0.6, 1.268], [0.69, 1.24], [0.755, 1.14], [0.815, 1.01], [0.85, 0.945]],
  roofW: 0.62, baseW: 0.87, flare: 0.035, crease: 0.022,
};
/** Short nose between tall wings, round cabin, swollen arches. */
const TRACK: Shape = {
  y0: 0.12, dip: 0.075,
  deck: [[0, 0.45], [0.03, 0.53], [0.1, 0.62], [0.2, 0.715], [0.33, 0.8], [0.7, 0.88], [0.86, 0.885], [0.95, 0.875], [1, 0.81]],
  belt: [[0, 0.43], [0.03, 0.51], [0.08, 0.65], [0.16, 0.785], [0.23, 0.795], [0.34, 0.775], [0.48, 0.78], [0.62, 0.84], [0.78, 0.92], [0.9, 0.9], [1, 0.8]],
  plan: [[0, 0.76], [0.015, 0.86], [0.05, 0.93], [0.17, 0.965], [0.36, 0.9], [0.5, 0.895], [0.64, 0.935], [0.79, 0.97], [0.92, 0.955], [0.98, 0.9], [1, 0.86]],
  roof: [[0.285, 0.77], [0.33, 0.87], [0.42, 1.07], [0.49, 1.17], [0.56, 1.2], [0.64, 1.185], [0.74, 1.11], [0.84, 0.99], [0.91, 0.895]],
  roofW: 0.55, baseW: 0.88, flare: 0.048, crease: 0.01,
};
/** One wedge from the road to the roof, cabin far forward, a long deck over the engine. */
const HYPER: Shape = {
  y0: 0.1, dip: 0.13,
  deck: [[0, 0.33], [0.03, 0.385], [0.1, 0.48], [0.2, 0.61], [0.28, 0.71], [0.7, 0.87], [0.86, 0.885], [0.95, 0.895], [0.985, 0.9], [1, 0.855]],
  belt: [[0, 0.31], [0.03, 0.38], [0.08, 0.53], [0.155, 0.765], [0.22, 0.795], [0.31, 0.745], [0.46, 0.74], [0.62, 0.8], [0.78, 0.885], [0.92, 0.87], [1, 0.8]],
  plan: [[0, 0.64], [0.012, 0.79], [0.05, 0.905], [0.17, 0.985], [0.33, 0.93], [0.47, 0.905], [0.62, 0.95], [0.79, 1], [0.93, 0.97], [0.985, 0.92], [1, 0.88]],
  roof: [[0.255, 0.7], [0.3, 0.79], [0.375, 0.955], [0.44, 1.055], [0.5, 1.095], [0.57, 1.085], [0.7, 1.0], [0.82, 0.925], [0.9, 0.885]],
  roofW: 0.5, baseW: 0.8, flare: 0.022, crease: 0.02,
};

/**
 * The door mirrors sit in the same place on all four, because the glass the driver looks into does too.
 * See DOOR_MIRROR in cabinGeometry.ts.
 */
const doorMirrors = (g: CarBuilder, foot = 0): void => mirrors(g, 0.9215, -0.333, 0.875, foot);

const across = (t: number, L: number): number => (t - 0.5) * L;

/** What sits under every tail: a dark tray with fins, and the pipes. */
const diffuser = (g: CarBuilder, s: BodySpec, car: PlayerCar, o: { y0: number; y1: number; w: number; fins: number; gap: number; deep: number; pipe: number }): void => {
  const wx = s.W / 2, h = o.y1 - o.y0;
  g.decal('rear', [[-wx * (o.w + 0.05), o.y0], [wx * (o.w + 0.05), o.y0], [wx * o.w, o.y1], [-wx * o.w, o.y1]], '#0b0c0e', PART.TRIM, { nu: 12, nv: 3, round: 0.04 });
  g.lip(s, 'rear', { y: s.y0 + 0.06, h: 0.07, out: -0.02, deep: 0.4, reach: 0.05, color: '#0b0c0e', part: PART.TRIM });
  for (let i = -o.fins; i <= o.fins; i++) g.box(i * o.gap, o.y0 + h * 0.25, s.L / 2 - 0.005 + o.deep / 4, 0.014, h * 0.6, 0.11 + o.deep / 2, '#1b1d21', PART.GLOSS);
  for (const x of car.pipes) g.tube(x, car.pipeY, s.L / 2 - 0.16, pipeEnd(car, x), o.pipe, '#8b9096', PART.ALLOY, '#060606');
};

/** Dark lines across a sloping pane or a deck. */
const louvres = (g: CarBuilder, s: BodySpec, t0: number, step: number, n: number, w: (i: number) => number, lift = 0.022): void => {
  for (let i = 0; i < n; i++) {
    const t = t0 + i * step, x = w(i);
    g.decal('top', [[-x, across(t + 0.012, s.L)], [x, across(t + 0.012, s.L)], [x * 0.985, across(t, s.L)], [-x * 0.985, across(t, s.L)]], '#101215', PART.GLOSS, { nu: 12, nv: 1, lift });
  }
};

const coupe: Finish = (g, s, car, text) => {
  const { L, W } = s;
  const wx = W / 2;
  const Z = (t: number): number => across(t, L);
  // Cabin: one dark visor from screen to tail, broken by a body-colour roof.
  g.cabin = { belt: 0.88, top: 1.1, seat: Z(0.62) };
  g.decal('top', [[-wx * 0.54, Z(0.5)], [wx * 0.54, Z(0.5)], [wx * 0.76, Z(0.335)], [-wx * 0.76, Z(0.335)]], GLASS, PART.GLASS, { nu: 14, nv: 9 });
  g.decal('top', [[-wx * 0.66, Z(0.895)], [wx * 0.66, Z(0.895)], [wx * 0.5, Z(0.695)], [-wx * 0.5, Z(0.695)]], GLASS, PART.GLASS, { nu: 14, nv: 9 });
  louvres(g, s, 0.745, 0.045, 3, (i) => wx * (0.545 + i * 0.03));
  g.pair('side', [[Z(0.395), 0.83], [Z(0.79), 0.945], [Z(0.7), 1.105], [Z(0.52), 1.125]], BLACK, PART.GLOSS, { nu: 16, nv: 5, lift: 0.003 });
  g.pair('side', [[Z(0.43), 0.858], [Z(0.655), 0.92], [Z(0.655), 1.092], [Z(0.525), 1.1]], GLASS, PART.GLASS, { nu: 8, nv: 4, lift: 0.008 });
  g.pair('side', [[Z(0.67), 0.93], [Z(0.755), 0.955], [Z(0.7), 1.075], [Z(0.67), 1.085]], GLASS, PART.GLASS, { nu: 4, nv: 3, lift: 0.008 });
  g.cabin = null;
  // Nose: slim lamps, wide dark intake, splitter.
  g.pair('front', [[wx * 0.95, 0.6], [wx * 0.5, 0.52], [wx * 0.48, 0.56], [wx * 0.93, 0.68]], '#0b0d10', PART.LENS, { nu: 10, nv: 3, lift: 0.004 });
  g.pair('front', [[wx * 0.92, 0.645], [wx * 0.52, 0.542], [wx * 0.52, 0.555], [wx * 0.92, 0.665]], WHITE, PART.HEAD, { nu: 10, nv: 1, lift: 0.012 });
  g.pair('front', [[wx * 0.84, 0.595], [wx * 0.72, 0.57], [wx * 0.72, 0.6], [wx * 0.84, 0.63]], WHITE, PART.HEAD, { nu: 3, nv: 3, round: 0.8, lift: 0.014 });
  g.decal('front', [[wx * 0.62, 0.22], [-wx * 0.62, 0.22], [-wx * 0.72, 0.42], [wx * 0.72, 0.42]], '#08090a', PART.TRIM, { nu: 10, nv: 3, round: 0.08 });
  g.pair('front', [[wx * 0.9, 0.27], [wx * 0.72, 0.25], [wx * 0.76, 0.42], [wx * 0.88, 0.45]], '#08090a', PART.TRIM, { nu: 9, nv: 6, round: 0.12 });
  for (let i = 0; i < 4; i++) g.decal('front', [[wx * 0.6, 0.25 + i * 0.045], [-wx * 0.6, 0.25 + i * 0.045], [-wx * 0.6, 0.258 + i * 0.045], [wx * 0.6, 0.258 + i * 0.045]], '#2c3036', PART.GLOSS, { nu: 10, nv: 1, lift: 0.01 });
  g.lip(s, 'front', { y: 0.14, h: 0.022, out: 0.03, deep: 0.3, reach: 0.12, color: '#0a0b0d', part: PART.TRIM });
  vents(g, wx, Z, 0.215, 0.27, 0.24, 0.42, 0.2, 0.46);

  // Tail: this is what the player looks at all night.
  g.decal('rear', [[-wx * 0.92, 0.665], [wx * 0.92, 0.665], [wx * 0.92, 0.815], [-wx * 0.92, 0.815]], DARK, PART.GLOSS, { nu: 44, nv: 4, round: 0.03, lift: 0.004 });
  g.decal('rear', [[-wx * 0.9, 0.752], [wx * 0.9, 0.752], [wx * 0.9, 0.772], [-wx * 0.9, 0.772]], WHITE, PART.TAIL, { nu: 44, nv: 1, lift: 0.012 });
  // Hooked ends give the car its own signature at distance.
  g.pair('rear', [[wx * 0.84, 0.69], [wx * 0.905, 0.69], [wx * 0.905, 0.752], [wx * 0.88, 0.752]], WHITE, PART.TAIL, { nu: 2, nv: 3, lift: 0.012 });
  g.pair('rear', [[wx * 0.56, 0.69], [wx * 0.84, 0.69], [wx * 0.845, 0.706], [wx * 0.56, 0.706]], WHITE, PART.TAIL, { nu: 6, nv: 1, lift: 0.012 });
  g.pair('rear', [[wx * 0.58, 0.716], [wx * 0.86, 0.716], [wx * 0.87, 0.74], [wx * 0.58, 0.74]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 5, nv: 1, lift: 0.01 });
  g.decal('rear', [[-0.34, 0.5], [0.34, 0.5], [0.36, 0.635], [-0.36, 0.635]], '#0b0c0e', PART.GLOSS, { nu: 4, nv: 2, round: 0.06 });
  plate(g, 'rear', 0.567, text);
  g.pair('rear', [[wx * 0.74, 0.42], [wx * 0.86, 0.43], [wx * 0.86, 0.58], [wx * 0.8, 0.57]], '#08090a', PART.TRIM, { nu: 6, nv: 5 });
  g.pair('rear', [[wx * 0.45, 0.455], [wx * 0.68, 0.455], [wx * 0.68, 0.47], [wx * 0.45, 0.47]], '#6a0d08', PART.LENS, { nu: 3, nv: 1, lift: 0.006 });
  diffuser(g, s, car, { y0: 0.25, y1: 0.42, w: 0.69, fins: 3, gap: 0.14, deep: 0, pipe: 0.052 });
  // The ducktail is part of the body; a dark edge finishes it.
  g.decal('top', [[-wx * 0.8, Z(0.992)], [wx * 0.8, Z(0.992)], [wx * 0.8, Z(0.979)], [-wx * 0.8, Z(0.979)]], '#0c0d0f', PART.GLOSS, { nu: 20, nv: 1, lift: 0.006 });
  gills(g, Z(0.352), 0.44, 0.64, 3);
  gaps(g, Z, s, 0.82, { doors: [0.375, 0.66], handle: 0.61, hood: 0.3 });
  doorMirrors(g);
  g.box(0, 1.262, Z(0.7), 0.03, 0.07, 0.16, '#101215', PART.GLOSS, 0.05, 0.4);
};

/** Two openings in the bonnet, with slats across them that the bonnet camera sees from very close. */
const vents = (g: CarBuilder, wx: number, Z: (t: number) => number, t0: number, t1: number, a0: number, b0: number, a1: number, b1: number): void => {
  g.pair('top', [[wx * a1, Z(t1)], [wx * b1, Z(t1)], [wx * b0, Z(t0)], [wx * a0, Z(t0)]], '#0a0b0c', PART.TRIM, { nu: 4, nv: 3 });
  const n = Math.round((t1 - t0) / 0.0135);
  for (let i = 0; i < n; i++) {
    const t = t0 + 0.006 + (i * (t1 - t0 - 0.006)) / n, k = (t - t0) / (t1 - t0);
    const a = wx * lerp(a0 + 0.005, a1 + 0.005, k), b = wx * lerp(b0 - 0.005, b1 - 0.005, k);
    g.pair('top', [[a, Z(t + 0.0055)], [b, Z(t + 0.0055)], [b, Z(t)], [a, Z(t)]], '#3a3e44', PART.GLOSS, { nu: 3, nv: 1, lift: 0.012 });
  }
};

/** Slanted slots behind the front wheel. */
const gills = (g: CarBuilder, z0: number, y0: number, y1: number, n: number): void => {
  for (let i = 0; i < n; i++) {
    const z = z0 + i * 0.058;
    g.pair('side', [[z, y0], [z + 0.026, y0], [z + 0.07, y1], [z + 0.044, y1]], '#050607', PART.TRIM, { nu: 1, nv: 5, lift: 0.003 });
  }
};

const drift: Finish = (g, s, car, text) => {
  const { L, W } = s;
  const wx = W / 2;
  const Z = (t: number): number => across(t, L);
  g.cabin = { belt: 0.89, top: 1.14, seat: Z(0.61) };
  g.decal('top', [[-wx * 0.57, Z(0.495)], [wx * 0.57, Z(0.495)], [wx * 0.76, Z(0.375)], [-wx * 0.76, Z(0.375)]], GLASS, PART.GLASS, { nu: 14, nv: 8 });
  g.decal('top', [[-wx * 0.7, Z(0.83)], [wx * 0.7, Z(0.83)], [wx * 0.56, Z(0.725)], [-wx * 0.56, Z(0.725)]], GLASS, PART.GLASS, { nu: 14, nv: 7 });
  // Two side windows with a thick pillar in body colour behind them.
  g.pair('side', [[Z(0.42), 0.845], [Z(0.77), 0.91], [Z(0.71), 1.135], [Z(0.52), 1.155]], BLACK, PART.GLOSS, { nu: 16, nv: 5, lift: 0.003 });
  g.pair('side', [[Z(0.45), 0.875], [Z(0.63), 0.905], [Z(0.63), 1.125], [Z(0.53), 1.13]], GLASS, PART.GLASS, { nu: 8, nv: 4, lift: 0.008 });
  g.pair('side', [[Z(0.645), 0.91], [Z(0.745), 0.93], [Z(0.7), 1.11], [Z(0.645), 1.12]], GLASS, PART.GLASS, { nu: 5, nv: 4, lift: 0.008 });
  g.cabin = null;
  // Nose: two square lamps a side under a dark brow, and a mouth full of intercooler.
  g.decal('front', [[wx * 0.94, 0.52], [-wx * 0.94, 0.52], [-wx * 0.93, 0.635], [wx * 0.93, 0.635]], '#0b0d10', PART.LENS, { nu: 26, nv: 3, lift: 0.004 });
  for (const [a, b] of [[0.9, 0.72], [0.67, 0.49]] as const) g.pair('front', [[wx * a, 0.54], [wx * b, 0.54], [wx * b, 0.61], [wx * a, 0.61]], WHITE, PART.HEAD, { nu: 4, nv: 3, round: 0.25, lift: 0.014 });
  g.decal('front', [[wx * 0.7, 0.2], [-wx * 0.7, 0.2], [-wx * 0.62, 0.42], [wx * 0.62, 0.42]], DARK, PART.TRIM, { nu: 12, nv: 3, round: 0.1 });
  for (let i = 0; i < 6; i++) g.decal('front', [[wx * 0.56, 0.232 + i * 0.027], [-wx * 0.56, 0.232 + i * 0.027], [-wx * 0.56, 0.246 + i * 0.027], [wx * 0.56, 0.246 + i * 0.027]], '#8d949b', PART.ALLOY, { nu: 10, nv: 1, lift: 0.01 });
  g.pair('front', [[wx * 0.93, 0.24], [wx * 0.77, 0.23], [wx * 0.74, 0.38], [wx * 0.92, 0.4]], DARK, PART.TRIM, { nu: 8, nv: 5, round: 0.15 });
  g.lip(s, 'front', { y: 0.125, h: 0.03, out: 0.025, deep: 0.25, reach: 0.12, color: '#0a0b0d', part: PART.TRIM });
  vents(g, wx, Z, 0.2, 0.29, 0.18, 0.4, 0.14, 0.44);
  // Skirt between the wheels, lower than the body.
  g.pair('side', [[Z(0.31), 0.15], [Z(0.7), 0.15], [Z(0.7), 0.25], [Z(0.31), 0.21]], '#0c0d0f', PART.GLOSS, { nu: 10, nv: 1, lift: 0.014 });

  // Tail: a dark band with two round lamps a side, which nothing else on this road has.
  g.decal('rear', [[-wx * 0.92, 0.635], [wx * 0.92, 0.635], [wx * 0.92, 0.835], [-wx * 0.92, 0.835]], DARK, PART.GLOSS, { nu: 40, nv: 5, round: 0.04, lift: 0.004 });
  for (const [x, r] of [[0.78, 0.082], [0.535, 0.068]] as const) {
    const disc = (k: number, color: string, part: number | [number, number], lift: number, n: number): void =>
      void g.pair('rear', [[wx * x - k, 0.735 - k], [wx * x + k, 0.735 - k], [wx * x + k, 0.735 + k], [wx * x - k, 0.735 + k]], color, part, { nu: n, nv: n, round: 1, lift });
    disc(r + 0.01, '#9aa0a6', PART.ALLOY, 0.008, 8);
    disc(r, WHITE, PART.TAIL, 0.014, 8);
    disc(r * 0.62, '#2a0504', PART.LENS, 0.019, 7);
    disc(r * 0.34, WHITE, x > 0.7 ? [PART.LEFT, PART.RIGHT] : PART.TAIL, 0.024, 5);
  }
  plate(g, 'rear', 0.545, text);
  g.pair('rear', [[wx * 0.66, 0.3], [wx * 0.88, 0.32], [wx * 0.88, 0.52], [wx * 0.72, 0.5]], '#08090a', PART.TRIM, { nu: 6, nv: 5, round: 0.1 });
  diffuser(g, s, car, { y0: 0.2, y1: 0.36, w: 0.56, fins: 2, gap: 0.15, deep: 0.04, pipe: 0.062 });
  // A boot wing on two feet.
  g.blade({ y: 1.09, z: Z(0.965), w: W * 0.88, chord: 0.24, h: 0.045, tilt: 0.075, bow: 0.02, color: WHITE, part: PART.PAINT });
  for (const side of [-1, 1]) {
    g.box(side * wx * 0.6, 1.0, Z(0.965), 0.04, 0.16, 0.19, WHITE, PART.PAINT, 0, 0.8);
    g.box(side * wx * 0.885, 1.078, Z(0.968), 0.016, 0.11, 0.25, WHITE, PART.PAINT, 0, 0.94);
  }
  g.decal('rear', [[-0.17, 0.875], [0.17, 0.875], [0.17, 0.887], [-0.17, 0.887]], WHITE, PART.TAIL, { nu: 4, nv: 1, lift: 0.008 });
  gaps(g, Z, s, 0.83, { doors: [0.385, 0.66], handle: 0.615, hood: 0.335 });
  g.decal('top', [[-wx * 0.76, Z(0.862)], [wx * 0.76, Z(0.862)], [wx * 0.76, Z(0.8595)], [-wx * 0.76, Z(0.8595)]], '#050506', PART.TRIM, { nu: 14, nv: 1, lift: 0.002 });
  doorMirrors(g);
};

const track: Finish = (g, s, car, text) => {
  const { L, W } = s;
  const wx = W / 2;
  const Z = (t: number): number => across(t, L);
  // A broad dark stripe with a thin one beside it, nose to tail. Laid first, so glass covers it.
  for (const [a, b] of [[-0.2, 0.1], [0.14, 0.18]] as const) {
    g.decal('top', [[a, Z(0.28)], [b, Z(0.28)], [b, Z(0.012)], [a, Z(0.012)]], '#0b0c0e', PART.GLOSS, { nu: 5, nv: 20, lift: 0.003, clear: true });
    g.decal('top', [[a, Z(0.69)], [b, Z(0.69)], [b, Z(0.47)], [a, Z(0.47)]], '#0b0c0e', PART.GLOSS, { nu: 5, nv: 14, lift: 0.003, clear: true });
  }
  g.cabin = { belt: 0.87, top: 1.08, seat: Z(0.585) };
  g.decal('top', [[-wx * 0.52, Z(0.465)], [wx * 0.52, Z(0.465)], [wx * 0.76, Z(0.31)], [-wx * 0.76, Z(0.31)]], GLASS, PART.GLASS, { nu: 14, nv: 9 });
  g.decal('top', [[-wx * 0.62, Z(0.86)], [wx * 0.62, Z(0.86)], [wx * 0.47, Z(0.7)], [-wx * 0.47, Z(0.7)]], GLASS, PART.GLASS, { nu: 14, nv: 8 });
  g.pair('side', [[Z(0.365), 0.82], [Z(0.76), 0.935], [Z(0.68), 1.08], [Z(0.485), 1.1]], BLACK, PART.GLOSS, { nu: 16, nv: 5, lift: 0.003 });
  g.pair('side', [[Z(0.4), 0.848], [Z(0.625), 0.905], [Z(0.625), 1.068], [Z(0.49), 1.075]], GLASS, PART.GLASS, { nu: 8, nv: 4, lift: 0.008 });
  g.cabin = null;
  // Air intake on the roof.
  g.box(0, 1.225, Z(0.575), 0.34, 0.075, 0.34, WHITE, PART.PAINT, 0.09, 0.72);
  g.box(0, 1.225, Z(0.575) - 0.171, 0.28, 0.05, 0.02, '#050607', PART.TRIM, 0.02, 0.8);
  // Nose: upright oval lamps on the wings, one wide mouth, a deep splitter and fins at the corners.
  g.pair('front', [[wx * 0.94, 0.52], [wx * 0.63, 0.485], [wx * 0.64, 0.68], [wx * 0.92, 0.715]], '#0b0d10', PART.LENS, { nu: 8, nv: 7, round: 0.75, lift: 0.004 });
  for (const [x, y] of [[0.72, 0.56], [0.835, 0.575], [0.73, 0.635], [0.84, 0.65]] as const) g.pair('front', [[wx * x + 0.036, y - 0.026], [wx * x - 0.036, y - 0.026], [wx * x - 0.036, y + 0.026], [wx * x + 0.036, y + 0.026]], WHITE, PART.HEAD, { nu: 3, nv: 3, round: 0.5, lift: 0.014 });
  g.decal('front', [[wx * 0.78, 0.17], [-wx * 0.78, 0.17], [-wx * 0.5, 0.4], [wx * 0.5, 0.4]], DARK, PART.TRIM, { nu: 14, nv: 4, round: 0.08 });
  for (let i = -3; i <= 3; i++) g.decal('front', [[i * 0.115 + 0.006, 0.19], [i * 0.115 - 0.006, 0.19], [i * 0.1 - 0.006, 0.385], [i * 0.1 + 0.006, 0.385]], '#2c3036', PART.GLOSS, { nu: 1, nv: 4, lift: 0.01 });
  g.lip(s, 'front', { y: 0.11, h: 0.026, out: 0.075, deep: 0.35, reach: 0.13, color: '#0a0b0d', part: PART.TRIM });
  for (const side of [-1, 1]) for (const [y, l] of [[0.3, 0.2], [0.4, 0.15]] as const) g.box(side * (wx * 0.93), y, Z(0.035), 0.1, 0.012, l, '#0b0c0e', PART.GLOSS, 0.03, 0.8);
  // Slots over the front wheels.
  for (let i = 0; i < 4; i++) g.pair('top', [[wx * 0.72, Z(0.2 + i * 0.016)], [wx * 0.9, Z(0.2 + i * 0.016)], [wx * 0.9, Z(0.193 + i * 0.016)], [wx * 0.72, Z(0.193 + i * 0.016)]], '#050607', PART.TRIM, { nu: 4, nv: 1, lift: 0.004 });
  vents(g, wx, Z, 0.12, 0.17, 0.2, 0.42, 0.2, 0.46);
  // Skirt, and a scoop ahead of the rear wheel.
  g.pair('side', [[Z(0.31), 0.13], [Z(0.69), 0.13], [Z(0.69), 0.23], [Z(0.31), 0.19]], '#0c0d0f', PART.GLOSS, { nu: 10, nv: 1, lift: 0.02 });
  g.pair('side', [[Z(0.63), 0.5], [Z(0.7), 0.53], [Z(0.695), 0.74], [Z(0.655), 0.72]], '#050607', PART.TRIM, { nu: 4, nv: 6, round: 0.12 });

  // Tail: an open mesh from side to side, and lamps like two brackets.
  g.decal('rear', [[-wx * 0.86, 0.52], [wx * 0.86, 0.52], [wx * 0.9, 0.765], [-wx * 0.9, 0.765]], DARK, PART.TRIM, { nu: 36, nv: 5, round: 0.05, lift: 0.004 });
  for (let i = 0; i < 6; i++) g.decal('rear', [[-wx * 0.52, 0.548 + i * 0.034], [wx * 0.52, 0.548 + i * 0.034], [wx * 0.52, 0.556 + i * 0.034], [-wx * 0.52, 0.556 + i * 0.034]], '#2c3036', PART.GLOSS, { nu: 14, nv: 1, lift: 0.009 });
  const bar = (x0: number, y0: number, x1: number, y1: number): void => void g.pair('rear', [[wx * x0, y0], [wx * x1, y0], [wx * x1, y1], [wx * x0, y1]], WHITE, PART.TAIL, { nu: 6, nv: 3, lift: 0.013 });
  bar(0.585, 0.715, 0.87, 0.74);
  bar(0.845, 0.565, 0.873, 0.715);
  bar(0.585, 0.555, 0.85, 0.58);
  g.pair('rear', [[wx * 0.64, 0.63], [wx * 0.8, 0.63], [wx * 0.8, 0.665], [wx * 0.64, 0.665]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 4, nv: 1, lift: 0.012 });
  plate(g, 'rear', 0.475, text);
  g.pair('rear', [[wx * 0.72, 0.28], [wx * 0.87, 0.3], [wx * 0.87, 0.47], [wx * 0.78, 0.46]], '#08090a', PART.TRIM, { nu: 6, nv: 5 });
  diffuser(g, s, car, { y0: 0.17, y1: 0.345, w: 0.68, fins: 4, gap: 0.145, deep: 0.12, pipe: 0.055 });
  // The wing hangs from two bent arms, well clear of the body.
  const y = 1.29, z = Z(0.952);
  g.blade({ y, z, w: W * 0.94, chord: 0.31, h: 0.03, tilt: 0.075, bow: 0.012, color: '#0d0e10', part: PART.GLOSS });
  g.blade({ y: y + 0.075, z: z + 0.17, w: W * 0.92, chord: 0.1, h: 0.012, tilt: 0.045, bow: 0.012, color: WHITE, part: PART.PAINT });
  for (const side of [-1, 1]) {
    g.box(side * wx * 0.42, 1.09, z - 0.09, 0.022, 0.44, 0.13, '#15171a', PART.GLOSS, 0.06, 0.8);
    g.box(side * wx * 0.945, y - 0.015, z + 0.03, 0.014, 0.2, 0.42, WHITE, PART.PAINT, 0, 0.95);
  }
  gaps(g, Z, s, 0.8, { doors: [0.36, 0.63], handle: 0.585, hood: 0.27 });
  doorMirrors(g, 0.77);
};

const hyper: Finish = (g, s, car, text) => {
  const { L, W } = s;
  const wx = W / 2;
  const Z = (t: number): number => across(t, L);
  g.cabin = { belt: 0.8, top: 0.99, seat: Z(0.53) };
  // The screen runs over the front of the roof, like a visor.
  g.decal('top', [[-wx * 0.45, Z(0.46)], [wx * 0.45, Z(0.46)], [wx * 0.7, Z(0.275)], [-wx * 0.7, Z(0.275)]], GLASS, PART.GLASS, { nu: 14, nv: 10 });
  g.pair('side', [[Z(0.34), 0.77], [Z(0.7), 0.86], [Z(0.6), 1.0], [Z(0.44), 1.02]], BLACK, PART.GLOSS, { nu: 16, nv: 5, lift: 0.003 });
  g.pair('side', [[Z(0.375), 0.795], [Z(0.575), 0.845], [Z(0.555), 0.985], [Z(0.445), 0.992]], GLASS, PART.GLASS, { nu: 8, nv: 4, lift: 0.008 });
  g.cabin = null;
  // Slats over the engine, split down the middle.
  g.decal('top', [[-wx * 0.42, Z(0.9)], [wx * 0.42, Z(0.9)], [wx * 0.36, Z(0.605)], [-wx * 0.36, Z(0.605)]], DARK, PART.TRIM, { nu: 12, nv: 12, lift: 0.004, clear: true });
  for (let i = 0; i < 6; i++) {
    const t = 0.632 + i * 0.045, x = wx * (0.35 + i * 0.008);
    g.pair('top', [[0.035, Z(t + 0.022)], [x, Z(t + 0.03)], [x, Z(t + 0.008)], [0.035, Z(t)]], '#1b1d21', PART.GLOSS, { nu: 6, nv: 1, lift: 0.024 });
  }
  // Nose: knife-thin lamps with a leg down, open corners, a blade to the road.
  g.pair('front', [[wx * 0.93, 0.5], [wx * 0.44, 0.37], [wx * 0.44, 0.4], [wx * 0.93, 0.585]], '#0b0d10', PART.LENS, { nu: 12, nv: 3, lift: 0.004 });
  g.pair('front', [[wx * 0.92, 0.548], [wx * 0.47, 0.385], [wx * 0.47, 0.397], [wx * 0.92, 0.572]], WHITE, PART.HEAD, { nu: 12, nv: 1, lift: 0.013 });
  g.pair('front', [[wx * 0.82, 0.4], [wx * 0.785, 0.4], [wx * 0.785, 0.505], [wx * 0.82, 0.52]], WHITE, PART.HEAD, { nu: 1, nv: 4, lift: 0.013 });
  g.pair('front', [[wx * 0.92, 0.16], [wx * 0.42, 0.16], [wx * 0.5, 0.31], [wx * 0.9, 0.42]], DARK, PART.TRIM, { nu: 12, nv: 6, round: 0.08 });
  g.pair('front', [[wx * 0.62, 0.17], [wx * 0.605, 0.17], [wx * 0.645, 0.34], [wx * 0.66, 0.34]], WHITE, PART.PAINT, { nu: 1, nv: 4, lift: 0.016 });
  g.decal('front', [[wx * 0.3, 0.17], [-wx * 0.3, 0.17], [-wx * 0.24, 0.25], [wx * 0.24, 0.25]], DARK, PART.TRIM, { nu: 8, nv: 2 });
  g.lip(s, 'front', { y: 0.095, h: 0.02, out: 0.05, deep: 0.35, reach: 0.12, color: '#0a0b0d', part: PART.TRIM });
  // Air leaves through the bonnet.
  g.decal('top', [[-wx * 0.4, Z(0.2)], [wx * 0.4, Z(0.2)], [wx * 0.3, Z(0.13)], [-wx * 0.3, Z(0.13)]], DARK, PART.TRIM, { nu: 12, nv: 5 });
  g.decal('top', [[-0.03, Z(0.202)], [0.03, Z(0.202)], [0.02, Z(0.128)], [-0.02, Z(0.128)]], WHITE, PART.PAINT, { nu: 2, nv: 5, lift: 0.014 });
  // The great hole ahead of the rear wheel, with a blade across it, and a dark sill.
  g.pair('side', [[Z(0.5), 0.36], [Z(0.7), 0.4], [Z(0.7), 0.76], [Z(0.625), 0.74]], '#050607', PART.TRIM, { nu: 9, nv: 8, round: 0.05 });
  g.pair('side', [[Z(0.565), 0.4], [Z(0.585), 0.4], [Z(0.675), 0.75], [Z(0.65), 0.745]], WHITE, PART.PAINT, { nu: 2, nv: 6, lift: 0.016 });
  g.pair('side', [[Z(0.3), 0.11], [Z(0.7), 0.11], [Z(0.7), 0.26], [Z(0.3), 0.17]], '#0c0d0f', PART.GLOSS, { nu: 12, nv: 2, lift: 0.014 });

  // Tail: all black and open, two thin lamps that bend like wings, pipes in the middle.
  g.decal('rear', [[-wx * 0.88, 0.42], [wx * 0.88, 0.42], [wx * 0.93, 0.79], [-wx * 0.93, 0.79]], DARK, PART.TRIM, { nu: 40, nv: 8, round: 0.05, lift: 0.004 });
  const wing = (x0: number, y0: number, x1: number, y1: number, h: number): void =>
    void g.pair('rear', [[wx * x0, y0], [wx * x1, y1], [wx * x1, y1 + h], [wx * x0, y0 + h]], WHITE, PART.TAIL, { nu: 10, nv: 1, lift: 0.013 });
  wing(0.2, 0.69, 0.56, 0.69, 0.018);
  wing(0.56, 0.69, 0.9, 0.755, 0.018);
  wing(0.56, 0.69, 0.84, 0.6, 0.016);
  g.pair('rear', [[wx * 0.62, 0.705], [wx * 0.86, 0.682], [wx * 0.86, 0.71], [wx * 0.66, 0.708]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 5, nv: 1, lift: 0.011 });
  for (let i = 0; i < 4; i++) g.pair('rear', [[wx * 0.3, 0.45 + i * 0.045], [wx * 0.8, 0.45 + i * 0.045], [wx * 0.8, 0.457 + i * 0.045], [wx * 0.3, 0.457 + i * 0.045]], '#2c3036', PART.GLOSS, { nu: 8, nv: 1, lift: 0.009 });
  g.decal('rear', [[-0.27, 0.49], [0.27, 0.49], [0.25, 0.64], [-0.25, 0.64]], '#5b6168', PART.ALLOY, { nu: 6, nv: 3, round: 0.2, lift: 0.012 });
  g.decal('rear', [[-0.245, 0.507], [0.245, 0.507], [0.228, 0.623], [-0.228, 0.623]], '#101215', PART.TRIM, { nu: 6, nv: 3, round: 0.2, lift: 0.018 });
  plate(g, 'rear', 0.375, text);
  diffuser(g, s, car, { y0: 0.14, y1: 0.31, w: 0.76, fins: 4, gap: 0.17, deep: 0.16, pipe: 0.068 });
  // A blade at the very end, its middle lower than its ends.
  g.blade({ y: 0.975, z: Z(0.965), w: W * 0.9, chord: 0.22, h: 0.018, tilt: 0.05, bow: -0.035, color: '#0d0e10', part: PART.GLOSS });
  for (const side of [-1, 1]) g.box(side * wx * 0.62, 0.94, Z(0.962), 0.02, 0.09, 0.13, '#0d0e10', PART.GLOSS, 0.02, 0.8);
  gaps(g, Z, s, 0.77, { doors: [0.33, 0.56], handle: 0.52, hood: 0.25 });
  doorMirrors(g, 0.72);
};

/** Everyday cars as someone built them at night: a lip to the road, skirts, a wing on the roof and real pipes. */
const tuned = (id: Passenger, wing: [y: number, t: number, w: number]): ((g: CarBuilder, s: BodySpec, car: PlayerCar, text: string) => void) => (g, s, car, text) => {
  passenger(g, id, s.L, s.W, text, false, s);
  const Z = (t: number): number => across(t, s.L), tall = id === 'ladder';
  if (!tall) {
    g.lip(s, 'front', { y: s.y0 - 0.02, h: 0.026, out: 0.03, deep: 0.3, reach: 0.12, color: '#0a0b0d', part: PART.TRIM });
    g.pair('side', [[Z(s.axleF) + s.wheelR + 0.1, s.y0 - 0.005], [Z(s.axleR) - s.wheelR - 0.1, s.y0 - 0.005], [Z(s.axleR) - s.wheelR - 0.1, s.y0 + 0.07], [Z(s.axleF) + s.wheelR + 0.1, s.y0 + 0.05]], '#0c0d0f', PART.GLOSS, { nu: 10, nv: 1, lift: 0.022 });
  }
  g.lip(s, 'rear', { y: s.y0 + 0.05, h: 0.06, out: -0.02, deep: 0.35, reach: 0.05, color: '#0b0c0e', part: PART.TRIM });
  for (const x of car.pipes) g.tube(x, car.pipeY, s.L / 2 - 0.16, pipeEnd(car, x), 0.05, '#8b9096', PART.ALLOY, '#060606');
  const [y, t, w] = wing;
  g.blade({ y, z: Z(t), w: s.W * w, chord: 0.24, h: 0.024, tilt: 0.02, bow: 0.02, color: tall || id === 'midsuv' ? BLACK : WHITE, part: tall || id === 'midsuv' ? PART.GLOSS : PART.PAINT });
  // The glass the driver looks into hangs where the cabin puts it.
  mirrors(g, (0.982 * car.cabin - 0.125) / 0.93, -0.333, 0.875 + car.lift, SHOULDER[id]);
};
/** Where the body ends under the mirrors, so they stand on something. */
const SHOULDER: Partial<Record<Passenger, number>> = { mini: 0.95, zip: 0.97, midsuv: 1.07, ladder: 1.17 };

const SHAPES: Record<CarId, { shape: Shape; finish: Finish; caliper: string; rimSize: number; made?: boolean }> = {
  zip: { shape: INDIAN.zip, finish: tuned('zip', [1.465, 0.905, 0.7]), caliper: '#d4321e', rimSize: 0.76, made: true },
  mini: { shape: INDIAN.mini, finish: tuned('mini', [1.45, 0.925, 0.74]), caliper: '#c9a227', rimSize: 0.74, made: true },
  midsuv: { shape: INDIAN.midsuv, finish: tuned('midsuv', [1.575, 0.905, 0.7]), caliper: '#d4321e', rimSize: 0.76, made: true },
  ladder: { shape: INDIAN.ladder, finish: tuned('ladder', [1.87, 0.945, 0.76]), caliper: '#c9a227', rimSize: 0.7, made: true },
  coupe: { shape: COUPE, finish: coupe, caliper: '#d4321e', rimSize: 0.79 },
  drift: { shape: DRIFT, finish: drift, caliper: '#c9a227', rimSize: 0.76 },
  track: { shape: TRACK, finish: track, caliper: '#d8b01c', rimSize: 0.79 },
  hyper: { shape: HYPER, finish: hyper, caliper: '#2f6fd6', rimSize: 0.82 },
};

/** A player's car without wheels, so it can lean over them. text goes on the number plate. */
export const heroGeometry = (id: CarId, text: string): BufferGeometry => {
  const car = CARS[id], { shape, finish, caliper, made } = SHAPES[id];
  const L = car.halfL * 2, half = car.wheelBase / 2 / L;
  const s: BodySpec = { ...shape, L, W: car.halfW * 2, axleF: 0.5 - half, axleR: 0.5 + half, wheelR: car.wheelR };
  const g = new CarBuilder(1);
  if (!made) g.body(s);
  finish(g, s, car, text);
  for (const side of [-1, 1]) for (const t of [s.axleF, s.axleR]) g.caliper(side * (car.track / 2), car.wheelR, across(t, L), car.wheelR, side, caliper);
  return g.build();
};

export const heroWheel = (id: CarId, side: number, blur: boolean, rim: RimOption): BufferGeometry =>
  new CarBuilder(1).wheel(0, 0, 0, CARS[id].wheelR, 0.27, { side, blur, rim: rim.color, spokes: rim.spokes, twin: rim.twin, rimSize: SHAPES[id].rimSize }).build();
