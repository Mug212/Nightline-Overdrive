import type { VehicleKind } from '../config/vehicles';
import { BLACK, CHROME, gaps, GLASS, letters, mirrors, plate, TRIM, type Type, WHITE } from './carGeometry';
import { CarBuilder, KERB, PART, type BodySpec } from './CarBuilder';

/** The vehicles of Indian roads. True sizes and the shapes one knows, with names and badges that are nobody's. */

export type Passenger = 'mini' | 'zip' | 'premium' | 'cross' | 'midsuv' | 'ladder' | 'taxi' | 'classic' | 'maxi' | 'trail' | 'pickup';
type Shape = Omit<BodySpec, 'L' | 'W'>;

const YELLOW = '#e2a400', CREAM = '#e6dcc0', DARK = '#08090b', PLASTIC = '#191b1e', SILVER = '#a9afb5';

export const SHAPES: Record<Passenger, Shape> = {
  // As small and upright as a car can be: short bonnet, tall doors, wheels at the corners.
  mini: {
    y0: 0.17, axleF: 0.175, axleR: 0.835, wheelR: 0.275, flare: 0.008, crease: 0.006, roofW: 0.76, baseW: 0.95,
    deck: [[0, 0.66], [0.04, 0.78], [0.12, 0.88], [0.25, 0.97], [0.3, 0.99], [0.92, 1.0], [1, 0.95]],
    belt: [[0, 0.6], [0.04, 0.7], [0.12, 0.79], [0.28, 0.88], [0.7, 0.93], [0.95, 0.95], [1, 0.9]],
    plan: [[0, 0.76], [0.03, 0.89], [0.09, 0.96], [0.25, 1], [0.75, 1], [0.93, 0.96], [0.985, 0.9], [1, 0.87]],
    roof: [[0.225, 0.93], [0.27, 1.06], [0.35, 1.33], [0.42, 1.46], [0.5, 1.5], [0.8, 1.48], [0.915, 1.41], [0.965, 1.22], [0.99, 1.02]],
  },
  // Round shoulders, dark pillars, a roof that seems to float.
  zip: {
    y0: 0.175, axleF: 0.185, axleR: 0.82, wheelR: 0.315, flare: 0.026, crease: 0.014, roofW: 0.71, baseW: 0.94,
    deck: [[0, 0.67], [0.035, 0.79], [0.11, 0.91], [0.25, 1.0], [0.31, 1.02], [0.9, 1.02], [1, 0.97]],
    belt: [[0, 0.6], [0.035, 0.7], [0.11, 0.81], [0.28, 0.91], [0.6, 0.955], [0.8, 0.995], [0.95, 0.99], [1, 0.93]],
    plan: [[0, 0.74], [0.025, 0.87], [0.08, 0.95], [0.2, 1], [0.45, 0.982], [0.8, 1], [0.93, 0.95], [0.985, 0.87], [1, 0.83]],
    roof: [[0.24, 0.97], [0.29, 1.1], [0.37, 1.37], [0.44, 1.49], [0.53, 1.52], [0.7, 1.5], [0.86, 1.42], [0.935, 1.25], [0.98, 1.04]],
  },
  // Longer, lower and sharper.
  premium: {
    y0: 0.17, axleF: 0.19, axleR: 0.825, wheelR: 0.32, flare: 0.016, crease: 0.018, roofW: 0.68, baseW: 0.93,
    deck: [[0, 0.6], [0.03, 0.72], [0.1, 0.83], [0.26, 0.95], [0.33, 0.98], [0.9, 1.0], [1, 0.95]],
    belt: [[0, 0.55], [0.03, 0.64], [0.1, 0.74], [0.3, 0.86], [0.6, 0.92], [0.85, 0.96], [0.96, 0.96], [1, 0.9]],
    plan: [[0, 0.72], [0.02, 0.86], [0.07, 0.95], [0.2, 1], [0.75, 0.995], [0.92, 0.95], [0.98, 0.88], [1, 0.84]],
    roof: [[0.26, 0.93], [0.31, 1.05], [0.4, 1.33], [0.47, 1.46], [0.56, 1.5], [0.72, 1.47], [0.86, 1.38], [0.94, 1.19], [0.98, 1.0]],
  },
  // A small one on tall wheels, with the spare on its back.
  cross: {
    y0: 0.24, axleF: 0.195, axleR: 0.83, wheelR: 0.345, flare: 0.024, crease: 0.014, roofW: 0.72, baseW: 0.94,
    deck: [[0, 0.8], [0.03, 0.93], [0.1, 1.03], [0.25, 1.09], [0.32, 1.11], [0.9, 1.1], [1, 1.04]],
    belt: [[0, 0.73], [0.03, 0.85], [0.1, 0.94], [0.3, 1.0], [0.6, 1.03], [0.85, 1.07], [0.96, 1.06], [1, 1.0]],
    plan: [[0, 0.78], [0.02, 0.89], [0.07, 0.96], [0.2, 1], [0.78, 1], [0.94, 0.96], [0.985, 0.9], [1, 0.86]],
    roof: [[0.235, 1.06], [0.28, 1.18], [0.36, 1.45], [0.43, 1.58], [0.52, 1.62], [0.75, 1.59], [0.88, 1.51], [0.945, 1.32], [0.985, 1.1]],
  },
  // Broad face, square arches, a silver bow over the rear door.
  midsuv: {
    y0: 0.23, axleF: 0.19, axleR: 0.81, wheelR: 0.352, flare: 0.026, crease: 0.016, roofW: 0.73, baseW: 0.94,
    deck: [[0, 0.88], [0.02, 0.98], [0.08, 1.05], [0.25, 1.1], [0.32, 1.12], [0.9, 1.12], [1, 1.07]],
    belt: [[0, 0.8], [0.02, 0.9], [0.08, 0.97], [0.3, 1.01], [0.65, 1.04], [0.88, 1.07], [0.97, 1.07], [1, 1.01]],
    plan: [[0, 0.83], [0.015, 0.92], [0.05, 0.965], [0.18, 1], [0.8, 1], [0.94, 0.965], [0.985, 0.91], [1, 0.87]],
    roof: [[0.25, 1.07], [0.295, 1.19], [0.375, 1.46], [0.435, 1.6], [0.52, 1.64], [0.76, 1.61], [0.885, 1.53], [0.945, 1.34], [0.985, 1.12]],
  },
  // A box on a ladder frame. It stands taller than anything else that is not a truck.
  ladder: {
    y0: 0.31, axleF: 0.175, axleR: 0.79, wheelR: 0.385, flare: 0.024, crease: 0.01, roofW: 0.82, baseW: 0.96,
    deck: [[0, 1.0], [0.018, 1.09], [0.08, 1.16], [0.26, 1.21], [0.32, 1.22], [0.95, 1.2], [1, 1.15]],
    belt: [[0, 0.91], [0.018, 1.01], [0.08, 1.08], [0.3, 1.12], [0.7, 1.15], [0.97, 1.16], [1, 1.1]],
    plan: [[0, 0.87], [0.012, 0.935], [0.045, 0.97], [0.15, 1], [0.85, 1], [0.96, 0.975], [1, 0.93]],
    roof: [[0.258, 1.17], [0.29, 1.31], [0.355, 1.64], [0.4, 1.8], [0.47, 1.88], [0.6, 1.9], [0.9, 1.88], [0.955, 1.8], [0.985, 1.5], [0.998, 1.2]],
  },
  // The old three-box city taxi.
  taxi: {
    y0: 0.19, axleF: 0.185, axleR: 0.8, wheelR: 0.3, flare: 0.004, crease: 0.01, roofW: 0.72, baseW: 0.93,
    deck: [[0, 0.74], [0.02, 0.82], [0.1, 0.89], [0.28, 0.94], [0.34, 0.96], [0.76, 0.99], [0.95, 0.97], [1, 0.9]],
    belt: [[0, 0.68], [0.02, 0.76], [0.1, 0.84], [0.3, 0.88], [0.7, 0.92], [0.95, 0.91], [1, 0.84]],
    plan: [[0, 0.82], [0.015, 0.9], [0.06, 0.95], [0.2, 0.99], [0.5, 1], [0.8, 0.98], [0.96, 0.93], [1, 0.87]],
    roof: [[0.285, 0.92], [0.325, 1.05], [0.39, 1.31], [0.44, 1.43], [0.52, 1.48], [0.68, 1.47], [0.745, 1.4], [0.81, 1.15], [0.845, 0.97]],
  },
  // Round everywhere: swollen wings, a domed roof, a boot like a loaf. Grandfather had one.
  classic: {
    y0: 0.2, axleF: 0.18, axleR: 0.78, wheelR: 0.325, flare: 0.055, crease: 0.03, roofW: 0.69, baseW: 0.86, dip: 0.02,
    deck: [[0, 0.8], [0.025, 0.93], [0.08, 1.02], [0.18, 1.07], [0.29, 1.09], [0.34, 1.1], [0.72, 1.1], [0.84, 1.03], [0.93, 0.92], [0.98, 0.8], [1, 0.68]],
    belt: [[0, 0.72], [0.025, 0.83], [0.08, 0.89], [0.2, 0.92], [0.4, 0.93], [0.7, 0.93], [0.84, 0.9], [0.94, 0.8], [1, 0.62]],
    plan: [[0, 0.7], [0.02, 0.83], [0.06, 0.9], [0.16, 0.935], [0.4, 0.95], [0.78, 0.94], [0.91, 0.88], [0.975, 0.77], [1, 0.66]],
    roof: [[0.3, 1.05], [0.34, 1.2], [0.4, 1.42], [0.455, 1.54], [0.53, 1.595], [0.61, 1.6], [0.69, 1.55], [0.75, 1.42], [0.8, 1.23], [0.84, 1.05]],
  },
  // Ten seats, a flat face and glass all the way back: the shared taxi of the hill roads.
  maxi: {
    y0: 0.28, axleF: 0.17, axleR: 0.77, wheelR: 0.35, flare: 0.016, crease: 0.01, roofW: 0.84, baseW: 0.97,
    deck: [[0, 0.92], [0.015, 1.02], [0.07, 1.09], [0.2, 1.14], [0.27, 1.16], [0.95, 1.15], [1, 1.1]],
    belt: [[0, 0.84], [0.015, 0.94], [0.07, 1.01], [0.26, 1.07], [0.7, 1.1], [0.97, 1.11], [1, 1.05]],
    plan: [[0, 0.87], [0.012, 0.94], [0.04, 0.97], [0.15, 1], [0.86, 1], [0.97, 0.98], [1, 0.94]],
    roof: [[0.2, 1.11], [0.235, 1.26], [0.3, 1.62], [0.345, 1.82], [0.42, 1.92], [0.55, 1.94], [0.92, 1.92], [0.965, 1.85], [0.988, 1.5], [0.998, 1.14]],
  },
  // The weekend climber: square wings, black arches wide enough to stand on, a hard top.
  trail: {
    y0: 0.36, axleF: 0.175, axleR: 0.79, wheelR: 0.405, flare: 0.0, crease: 0.004, roofW: 0.84, baseW: 0.95,
    deck: [[0, 1.02], [0.012, 1.1], [0.06, 1.14], [0.28, 1.17], [0.34, 1.18], [0.95, 1.18], [1, 1.14]],
    belt: [[0, 0.95], [0.012, 1.03], [0.06, 1.08], [0.3, 1.11], [0.7, 1.13], [0.97, 1.13], [1, 1.08]],
    plan: [[0, 0.8], [0.01, 0.86], [0.04, 0.875], [0.2, 0.89], [0.34, 0.91], [0.86, 0.91], [0.97, 0.9], [1, 0.86]],
    roof: [[0.325, 1.13], [0.345, 1.3], [0.39, 1.62], [0.42, 1.77], [0.48, 1.84], [0.6, 1.86], [0.92, 1.85], [0.965, 1.78], [0.985, 1.45], [0.995, 1.16]],
  },
  // Two rows of seats and a bed for whatever the shop needs today.
  pickup: {
    y0: 0.31, axleF: 0.17, axleR: 0.765, wheelR: 0.37, flare: 0.02, crease: 0.01, roofW: 0.76, baseW: 0.95,
    deck: [[0, 0.95], [0.018, 1.03], [0.07, 1.09], [0.24, 1.13], [0.3, 1.14], [0.62, 1.15], [0.97, 1.15], [1, 1.1]],
    belt: [[0, 0.87], [0.018, 0.96], [0.07, 1.01], [0.28, 1.05], [0.62, 1.09], [0.97, 1.1], [1, 1.04]],
    plan: [[0, 0.84], [0.012, 0.92], [0.045, 0.965], [0.15, 1], [0.87, 1], [0.97, 0.98], [1, 0.95]],
    roof: [[0.25, 1.1], [0.285, 1.25], [0.345, 1.55], [0.385, 1.71], [0.45, 1.79], [0.53, 1.8], [0.58, 1.75], [0.615, 1.5], [0.63, 1.14]],
  },
};

const near = (g: CarBuilder): boolean => g.detail > 0.5;
type Q = Parameters<CarBuilder['decal']>[1];
/** Corners as each axis wants them, for shapes given from x0 inside to x1 outside. */
const nose = (x0: number, x1: number, y0: number, y1: number): Q => [[x1, y0], [x0, y0], [x0, y1], [x1, y1]];
const tail = (x0: number, x1: number, y0: number, y1: number): Q => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

const disc = (g: CarBuilder, axis: 'front' | 'rear', x: number, y: number, r: number, color: string, part: number | [number, number], lift: number, n = 5): void =>
  void g.pair(axis, axis === 'front' ? nose(x - r, x + r, y - r, y + r) : tail(x - r, x + r, y - r, y + r), color, part, { nu: n, nv: n, round: 1, lift });

/** Windscreen, side windows and rear window. dark: pillars in black, so the roof floats. */
interface House { belt: number; rise: number; top: number; scr: [number, number]; a: number; b: number; c: number; d: number; lean: number; rear: [y0: number, y1: number, w0: number, w1: number] | null; back?: [number, number]; third?: [number, number] }
const house = (g: CarBuilder, s: BodySpec, o: House): void => {
  const Z = (t: number): number => (t - 0.5) * s.L, wx = s.W / 2, { belt, top } = o;
  g.cabin = { belt: belt + 0.03, top: top - 0.03, seat: Z(o.b) - 0.06 };
  g.decal('top', [[-wx * 0.66, Z(o.scr[1])], [wx * 0.66, Z(o.scr[1])], [wx * 0.82, Z(o.scr[0])], [-wx * 0.82, Z(o.scr[0])]], GLASS, PART.GLASS, { nu: 10, nv: 7 });
  if (o.rear) {
    const [y0, y1, w0, w1] = o.rear;
    g.decal('rear', [[-wx * w0, y0], [wx * w0, y0], [wx * w1, y1], [-wx * w1, y1]], GLASS, PART.GLASS, { nu: 8, nv: 6, round: 0.1, clear: true });
  }
  if (o.back) g.decal('top', [[-wx * 0.78, Z(o.back[1])], [wx * 0.78, Z(o.back[1])], [wx * 0.64, Z(o.back[0])], [-wx * 0.64, Z(o.back[0])]], GLASS, PART.GLASS, { nu: 10, nv: 6 });
  g.pair('side', [[Z(o.a), belt], [Z(o.d), belt + o.rise], [Z(o.c), top], [Z(o.a + o.lean), top]], BLACK, PART.GLOSS, { nu: 14, nv: 4, lift: 0.003 });
  const e = o.third ? o.third[0] : o.d;
  const at = (t: number): number => belt + (o.rise * (t - o.a)) / (o.d - o.a);
  g.pair('side', [[Z(o.a) + 0.09, belt + 0.03], [Z(o.b) - 0.03, at(o.b) + 0.03], [Z(o.b) - 0.03, top - 0.035], [Z(o.a + o.lean) + 0.05, top - 0.035]], GLASS, PART.GLASS, { nu: 6, nv: 3, lift: 0.007 });
  const c = Math.min(o.c, e);
  g.pair('side', [[Z(o.b) + 0.03, at(o.b) + 0.03], [Z(e) - (o.third ? 0.04 : 0.15), at(e) + 0.03], [Z(c) - (o.third ? 0.04 : 0.07), top - 0.035], [Z(o.b) + 0.03, top - 0.035]], GLASS, PART.GLASS, { nu: 6, nv: 3, lift: 0.007 });
  if (o.third) g.pair('side', [[Z(o.third[0]) + 0.03, at(o.third[0]) + 0.03], [Z(o.third[1]), at(o.third[1]) + 0.03], [Z(Math.min(o.third[1], o.c)) - 0.03, top - 0.035], [Z(o.third[0]) + 0.03, top - 0.035]], GLASS, PART.GLASS, { nu: 5, nv: 3, lift: 0.007 });
  g.cabin = null;
};

/** Dark plastic round the wheels and along the sills. */
const cladding = (g: CarBuilder, s: BodySpec, wide: number, sill: number, color = PLASTIC): void => {
  const n = near(g) ? 9 : 4, r0 = s.wheelR + 0.068;
  for (const t of [s.axleF, s.axleR]) {
    const zc = (t - 0.5) * s.L;
    const p = (i: number, r: number): [number, number] => {
      const a = (i / n) * Math.PI;
      return [zc - Math.cos(a) * r, s.wheelR + Math.sin(a) * r];
    };
    for (let i = 0; i < n; i++) g.pair('side', [p(i, r0), p(i + 1, r0), p(i + 1, r0 + wide), p(i, r0 + wide)], color, PART.TRIM, { nu: 1, nv: 1, lift: 0.012 });
  }
  const z0 = (s.axleF - 0.5) * s.L + r0 + wide * 0.4, z1 = (s.axleR - 0.5) * s.L - r0 - wide * 0.4;
  g.pair('side', [[z0, s.y0 + 0.015], [z1, s.y0 + 0.015], [z1, s.y0 + sill], [z0, s.y0 + sill]], color, PART.TRIM, { nu: 8, nv: 2, lift: 0.012 });
};

const rails = (g: CarBuilder, x: number, z0: number, z1: number, color = SILVER): void => {
  if (near(g)) for (const side of [-1, 1]) g.rail(side * x, z0, z1, 0.035, 0.05, color, PART.ALLOY);
};

/** Tailgate line, wiper and a bar of dark plastic: what most of these tails share. */
const gate = (g: CarBuilder, s: BodySpec, y0: number, y1: number, wiper: number): void => {
  if (!near(g)) return;
  const wx = s.W / 2;
  g.pair('rear', tail(wx * 0.66, wx * 0.665 + 0.006, y0, y1), '#050506', PART.TRIM, { nu: 1, nv: 6, lift: 0.002 });
  g.decal('rear', tail(-wx * 0.66, wx * 0.66, y0 - 0.006, y0 + 0.004), '#050506', PART.TRIM, { nu: 8, nv: 1, lift: 0.002 });
  g.decal('rear', [[-0.02, wiper], [0.34, wiper + 0.055], [0.335, wiper + 0.075], [-0.02, wiper + 0.025]], BLACK, PART.TRIM, { nu: 5, nv: 1, lift: 0.03 });
};

const chrome = (g: CarBuilder, q: Q, lift = 0.014, nu = 8): void => void g.decal('front', q, CHROME, PART.ALLOY, { nu, nv: 1, lift });
const fogs = (g: CarBuilder, x: number, y: number, r = 0.045): void => {
  disc(g, 'front', x, y, r + 0.018, '#0b0c0e', PART.TRIM, 0.006, 5);
  disc(g, 'front', x, y, r * 0.8, '#c8cdd2', PART.LENS, 0.012, 4);
};
/** A made-up badge: two chevrons in a ring of nothing. */
const badge = (g: CarBuilder, axis: 'front' | 'rear', y: number): void => {
  if (!near(g)) return;
  const m = axis === 'rear' ? 1 : -1;
  for (const [k, dy] of [[1, 0], [0.55, 0.022]] as const) {
    for (const e of [-1, 1]) {
      const a = m * e;
      const q: Q = e > 0
        ? [[0, y + dy - 0.03 * k], [a * 0.05 * k, y + dy + 0.012 * k], [a * 0.05 * k, y + dy + 0.028 * k], [0, y + dy - 0.012 * k]]
        : [[a * 0.05 * k, y + dy + 0.012 * k], [0, y + dy - 0.03 * k], [0, y + dy - 0.012 * k], [a * 0.05 * k, y + dy + 0.028 * k]];
      g.decal(axis, q, CHROME, PART.ALLOY, { nu: 1, nv: 1, lift: 0.02 });
    }
  }
};

type Finish = (g: CarBuilder, s: BodySpec, text: string) => void;

const mini: Finish = (g, s, text) => {
  const wx = s.W / 2, Z = (t: number): number => (t - 0.5) * s.L;
  house(g, s, { belt: 0.94, rise: 0.03, top: 1.38, scr: [0.248, 0.385], a: 0.3, b: 0.55, c: 0.84, d: 0.895, lean: 0.085, rear: [1.0, 1.35, 0.74, 0.62] });
  // Big friendly lamps, hardly any grille, and a bumper with a wide lower mouth.
  g.pair('front', [[wx * 0.95, 0.64], [wx * 0.55, 0.62], [wx * 0.6, 0.75], [wx * 0.93, 0.82]], '#0d0f12', PART.LENS, { nu: 7, nv: 5, round: 0.35 });
  disc(g, 'front', wx * 0.76, 0.715, 0.062, WHITE, PART.HEAD, 0.012);
  g.pair('front', [[wx * 0.92, 0.755], [wx * 0.86, 0.745], [wx * 0.86, 0.785], [wx * 0.915, 0.8]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 1, nv: 1, lift: 0.012 });
  g.decal('front', nose(-wx * 0.42, wx * 0.42, 0.655, 0.725), DARK, PART.TRIM, { nu: 8, nv: 2, round: 0.3 });
  chrome(g, nose(-wx * 0.4, wx * 0.4, 0.684, 0.698));
  g.decal('front', [[wx * 0.62, 0.27], [-wx * 0.62, 0.27], [-wx * 0.52, 0.45], [wx * 0.52, 0.45]], DARK, PART.TRIM, { nu: 8, nv: 3, round: 0.2 });
  fogs(g, wx * 0.78, 0.37, 0.036);
  plate(g, 'front', 0.52, text);
  badge(g, 'front', 0.78);
  // Tail: upright lamps low on the corners.
  g.pair('rear', tail(wx * 0.7, wx * 0.905, 0.6, 0.9), '#3a0605', PART.LENS, { nu: 4, nv: 5, round: 0.2 });
  g.pair('rear', tail(wx * 0.73, wx * 0.885, 0.76, 0.875), WHITE, PART.TAIL, { nu: 3, nv: 3, round: 0.2, lift: 0.012 });
  g.pair('rear', tail(wx * 0.73, wx * 0.885, 0.63, 0.72), WHITE, [PART.LEFT, PART.RIGHT], { nu: 3, nv: 2, round: 0.2, lift: 0.012 });
  g.decal('rear', tail(-wx * 0.8, wx * 0.8, 0.24, 0.36), TRIM, PART.TRIM, { nu: 8, nv: 2, round: 0.1 });
  plate(g, 'rear', 0.72, text);
  badge(g, 'rear', 0.9);
  gate(g, s, 0.56, 0.96, 1.0);
  if (!near(g)) return;
  // A black rubbing strip along the doors, as on cars that live in tight streets.
  g.pair('side', [[Z(0.33), 0.6], [Z(0.72), 0.6], [Z(0.72), 0.64], [Z(0.33), 0.64]], PLASTIC, PART.TRIM, { nu: 8, nv: 1, lift: 0.012 });
  if (g.detail < 0.9) g.tube(-wx * 0.5, 0.24, s.L / 2 - 0.2, s.L / 2 + 0.03, 0.024, CHROME, PART.ALLOY, '#050505');
  gaps(g, Z, s, 0.94);
  g.box(0.2, 1.52, Z(0.42), 0.012, 0.16, 0.012, BLACK, PART.TRIM, 0.06, 0.5);
};

const zip: Finish = (g, s, text) => {
  const wx = s.W / 2, Z = (t: number): number => (t - 0.5) * s.L;
  house(g, s, { belt: 0.965, rise: 0.055, top: 1.4, scr: [0.262, 0.405], a: 0.315, b: 0.55, c: 0.8, d: 0.905, lean: 0.095, rear: [1.06, 1.38, 0.72, 0.6] });
  // Lamps that hook round the corner, and one great oval mouth.
  g.pair('front', [[wx * 0.95, 0.68], [wx * 0.5, 0.62], [wx * 0.5, 0.71], [wx * 0.92, 0.84]], '#0b0d10', PART.LENS, { nu: 9, nv: 5, round: 0.25 });
  disc(g, 'front', wx * 0.68, 0.7, 0.052, WHITE, PART.HEAD, 0.013);
  g.pair('front', [[wx * 0.93, 0.7], [wx * 0.87, 0.69], [wx * 0.86, 0.79], [wx * 0.91, 0.81]], WHITE, PART.HEAD, { nu: 1, nv: 4, lift: 0.014 });
  g.pair('front', [[wx * 0.87, 0.685], [wx * 0.56, 0.645], [wx * 0.56, 0.655], [wx * 0.87, 0.697]], WHITE, PART.HEAD, { nu: 5, nv: 1, lift: 0.014 });
  g.decal('front', [[wx * 0.56, 0.37], [-wx * 0.56, 0.37], [-wx * 0.44, 0.69], [wx * 0.44, 0.69]], DARK, PART.GLOSS, { nu: 12, nv: 6, round: 0.35 });
  if (near(g)) for (let i = 0; i < 5; i++) g.decal('front', nose(-wx * (0.5 - i * 0.014), wx * (0.5 - i * 0.014), 0.43 + i * 0.045, 0.438 + i * 0.045), '#33383f', PART.GLOSS, { nu: 8, nv: 1, lift: 0.01 });
  chrome(g, nose(-wx * 0.43, wx * 0.43, 0.6, 0.617), 0.016);
  badge(g, 'front', 0.6);
  g.decal('front', [[wx * 0.6, 0.23], [-wx * 0.6, 0.23], [-wx * 0.62, 0.3], [wx * 0.62, 0.3]], DARK, PART.TRIM, { nu: 8, nv: 1 });
  g.pair('front', [[wx * 0.93, 0.3], [wx * 0.72, 0.28], [wx * 0.72, 0.42], [wx * 0.9, 0.47]], DARK, PART.TRIM, { nu: 5, nv: 4, round: 0.2 });
  disc(g, 'front', wx * 0.81, 0.36, 0.034, '#c8cdd2', PART.LENS, 0.014, 4);
  plate(g, 'front', 0.35, text);
  // Tail: square lamps with a bright hook, and a dark lower bumper.
  g.pair('rear', [[wx * 0.56, 0.72], [wx * 0.875, 0.7], [wx * 0.875, 0.92], [wx * 0.6, 0.94]], '#3a0605', PART.LENS, { nu: 7, nv: 5, round: 0.16 });
  g.pair('rear', [[wx * 0.62, 0.88], [wx * 0.855, 0.865], [wx * 0.855, 0.9], [wx * 0.63, 0.915]], WHITE, PART.TAIL, { nu: 4, nv: 1, lift: 0.012 });
  g.pair('rear', [[wx * 0.8, 0.725], [wx * 0.855, 0.722], [wx * 0.855, 0.865], [wx * 0.8, 0.868]], WHITE, PART.TAIL, { nu: 1, nv: 3, lift: 0.012 });
  g.pair('rear', [[wx * 0.61, 0.74], [wx * 0.78, 0.735], [wx * 0.78, 0.8], [wx * 0.615, 0.806]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 3, nv: 1, lift: 0.012 });
  g.decal('rear', [[-wx * 0.8, 0.25], [wx * 0.8, 0.25], [wx * 0.72, 0.43], [-wx * 0.72, 0.43]], PLASTIC, PART.TRIM, { nu: 10, nv: 3, round: 0.12 });
  g.pair('rear', tail(wx * 0.58, wx * 0.78, 0.45, 0.475), '#5a0b08', PART.LENS, { nu: 3, nv: 1 });
  plate(g, 'rear', 0.76, text);
  badge(g, 'rear', 0.94);
  gate(g, s, 0.6, 1.0, 1.06);
  g.decal('rear', tail(-0.2, 0.2, 1.425, 1.445), WHITE, PART.TAIL, { nu: 4, nv: 1, lift: 0.02 });
  if (!near(g)) return;
  // The roof ends in a small wing.
  if (g.detail > 0.9) g.blade({ y: 1.445, z: Z(0.9), w: s.W * 0.66, chord: 0.2, h: 0.02, tilt: -0.02, bow: 0.02, color: WHITE, part: PART.PAINT });
  if (g.detail < 0.9) g.tube(-wx * 0.55, 0.26, s.L / 2 - 0.2, s.L / 2 + 0.03, 0.03, CHROME, PART.ALLOY, '#050505');
  gaps(g, Z, s, 0.965, { doors: [0.335, 0.55, 0.74], handle: 0.5, hood: 0.27 });
};

const premium: Finish = (g, s, text) => {
  const wx = s.W / 2, Z = (t: number): number => (t - 0.5) * s.L;
  house(g, s, { belt: 0.935, rise: 0.06, top: 1.375, scr: [0.285, 0.435], a: 0.335, b: 0.56, c: 0.8, d: 0.915, lean: 0.11, rear: [1.03, 1.33, 0.7, 0.58] });
  // Thin swept lamps that touch a wide, low grille of dark scales.
  g.pair('front', [[wx * 0.95, 0.66], [wx * 0.44, 0.545], [wx * 0.44, 0.6], [wx * 0.93, 0.755]], '#0b0d10', PART.LENS, { nu: 9, nv: 3 });
  g.pair('front', [[wx * 0.92, 0.695], [wx * 0.5, 0.585], [wx * 0.5, 0.6], [wx * 0.92, 0.715]], WHITE, PART.HEAD, { nu: 7, nv: 1, lift: 0.013 });
  g.pair('front', [[wx * 0.82, 0.645], [wx * 0.64, 0.6], [wx * 0.64, 0.635], [wx * 0.82, 0.685]], WHITE, PART.HEAD, { nu: 3, nv: 2, round: 0.4, lift: 0.014 });
  g.decal('front', [[wx * 0.5, 0.29], [-wx * 0.5, 0.29], [-wx * 0.66, 0.55], [wx * 0.66, 0.55]], DARK, PART.GLOSS, { nu: 14, nv: 5, round: 0.06 });
  if (near(g)) {
    for (let j = 0; j < 4; j++) for (let i = -3 - (j >> 1); i <= 3 + (j >> 1); i++) {
      const x = (i + (j % 2) * 0.5) * 0.11, y = 0.33 + j * 0.052;
      g.decal('front', [[x + 0.045, y], [x - 0.045, y], [x, y + 0.02], [x, y + 0.02]], '#5a6169', PART.ALLOY, { nu: 1, nv: 1, lift: 0.011 });
    }
  }
  badge(g, 'front', 0.6);
  g.pair('front', [[wx * 0.93, 0.27], [wx * 0.7, 0.25], [wx * 0.78, 0.45], [wx * 0.91, 0.48]], DARK, PART.TRIM, { nu: 5, nv: 5 });
  disc(g, 'front', wx * 0.83, 0.33, 0.032, '#c8cdd2', PART.LENS, 0.014, 4);
  plate(g, 'front', 0.4, text);
  // Tail: a red line from side to side with a bent end, like lightning.
  g.pair('rear', [[wx * 0.56, 0.72], [wx * 0.88, 0.7], [wx * 0.88, 0.88], [wx * 0.62, 0.87]], '#3a0605', PART.LENS, { nu: 7, nv: 5 });
  g.decal('rear', tail(-wx * 0.62, wx * 0.62, 0.8, 0.835), '#4a0806', PART.LENS, { nu: 12, nv: 1, lift: 0.006 });
  g.decal('rear', tail(-wx * 0.62, wx * 0.62, 0.811, 0.823), WHITE, PART.TAIL, { nu: 12, nv: 1, lift: 0.012 });
  g.pair('rear', [[wx * 0.62, 0.808], [wx * 0.865, 0.845], [wx * 0.865, 0.865], [wx * 0.62, 0.826]], WHITE, PART.TAIL, { nu: 4, nv: 1, lift: 0.013 });
  g.pair('rear', [[wx * 0.7, 0.735], [wx * 0.865, 0.765], [wx * 0.865, 0.785], [wx * 0.7, 0.753]], WHITE, PART.TAIL, { nu: 3, nv: 1, lift: 0.013 });
  g.pair('rear', [[wx * 0.62, 0.74], [wx * 0.68, 0.735], [wx * 0.68, 0.795], [wx * 0.62, 0.79]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 1, nv: 2, lift: 0.012 });
  g.decal('rear', [[-wx * 0.76, 0.235], [wx * 0.76, 0.235], [wx * 0.68, 0.44], [-wx * 0.68, 0.44]], PLASTIC, PART.TRIM, { nu: 10, nv: 3, round: 0.08 });
  plate(g, 'rear', 0.55, text);
  badge(g, 'rear', 0.92);
  gate(g, s, 0.62, 0.98, 1.03);
  if (!near(g)) return;
  chromeSide(g, Z, 0.93, 0.335, 0.915, 0.06);
  if (g.detail > 0.9) g.blade({ y: 1.4, z: Z(0.905), w: s.W * 0.62, chord: 0.2, h: 0.02, tilt: -0.02, bow: 0.02, color: BLACK, part: PART.GLOSS });
  g.pair('rear', tail(wx * 0.5, wx * 0.62, 0.27, 0.31), CHROME, PART.ALLOY, { nu: 2, nv: 1, lift: 0.012 });
  gaps(g, Z, s, 0.935, { doors: [0.35, 0.56, 0.75], handle: 0.51, hood: 0.29 });
};

/** A bright line under the windows. */
const chromeSide = (g: CarBuilder, Z: (t: number) => number, y: number, a: number, d: number, rise: number): void =>
  void g.pair('side', [[Z(a), y - 0.012], [Z(d), y + rise - 0.012], [Z(d), y + rise + 0.006], [Z(a), y + 0.006]], CHROME, PART.ALLOY, { nu: 12, nv: 1, lift: 0.01 });

const cross: Finish = (g, s, text) => {
  const wx = s.W / 2, Z = (t: number): number => (t - 0.5) * s.L;
  house(g, s, { belt: 1.055, rise: 0.05, top: 1.5, scr: [0.258, 0.395], a: 0.31, b: 0.545, c: 0.8, d: 0.905, lean: 0.09, rear: [1.13, 1.48, 0.72, 0.6] });
  cladding(g, s, 0.07, 0.17);
  // A big open mouth under thin lamps.
  g.pair('front', [[wx * 0.95, 0.83], [wx * 0.56, 0.8], [wx * 0.58, 0.875], [wx * 0.93, 0.94]], '#0b0d10', PART.LENS, { nu: 8, nv: 3 });
  g.pair('front', [[wx * 0.91, 0.855], [wx * 0.62, 0.825], [wx * 0.62, 0.84], [wx * 0.91, 0.875]], WHITE, PART.HEAD, { nu: 5, nv: 1, lift: 0.013 });
  disc(g, 'front', wx * 0.74, 0.872, 0.032, WHITE, PART.HEAD, 0.014, 4);
  g.decal('front', [[wx * 0.42, 0.5], [-wx * 0.42, 0.5], [-wx * 0.52, 0.83], [wx * 0.52, 0.83]], DARK, PART.GLOSS, { nu: 12, nv: 6, round: 0.12 });
  if (near(g)) for (let i = 0; i < 4; i++) chrome(g, nose(-wx * (0.4 + i * 0.022), wx * (0.4 + i * 0.022), 0.56 + i * 0.066, 0.576 + i * 0.066), 0.012);
  badge(g, 'front', 0.88);
  g.decal('front', [[wx * 0.92, 0.3], [-wx * 0.92, 0.3], [-wx * 0.9, 0.47], [wx * 0.9, 0.47]], PLASTIC, PART.TRIM, { nu: 14, nv: 3 });
  g.decal('front', [[wx * 0.4, 0.28], [-wx * 0.4, 0.28], [-wx * 0.5, 0.37], [wx * 0.5, 0.37]], SILVER, PART.ALLOY, { nu: 8, nv: 2, lift: 0.012 });
  fogs(g, wx * 0.76, 0.42, 0.045);
  plate(g, 'front', 0.44, text);
  // Tail: the spare wheel in its hard cover, lamps on either side.
  g.pair('rear', tail(wx * 0.62, wx * 0.885, 0.84, 1.03), '#3a0605', PART.LENS, { nu: 5, nv: 4, round: 0.1 });
  g.pair('rear', tail(wx * 0.65, wx * 0.87, 0.96, 1.01), WHITE, PART.TAIL, { nu: 4, nv: 1, lift: 0.012 });
  g.pair('rear', tail(wx * 0.82, wx * 0.87, 0.865, 0.96), WHITE, PART.TAIL, { nu: 1, nv: 2, lift: 0.012 });
  g.pair('rear', tail(wx * 0.65, wx * 0.8, 0.87, 0.93), WHITE, [PART.LEFT, PART.RIGHT], { nu: 3, nv: 1, lift: 0.012 });
  g.decal('rear', tail(-wx * 0.92, wx * 0.92, 0.3, 0.5), PLASTIC, PART.TRIM, { nu: 12, nv: 2 });
  plate(g, 'rear', 0.565, text);
  const z = s.L / 2;
  g.tube(0.06, 0.9, z - 0.06, z + 0.13, 0.285, '#0d0e10', PART.RUBBER);
  g.tube(0.06, 0.9, z - 0.06, z + 0.145, 0.235, WHITE, PART.PAINT);
  for (let i = 0; i < (near(g) ? 18 : 8); i++) {
    const n = near(g) ? 18 : 8, a = (i / n) * 6.28318, b = ((i + 1) / n) * 6.28318, p = (t: number, r: number): [number, number, number] => [0.06 + Math.cos(t) * r, 0.9 + Math.sin(t) * r, z + (r > 0.25 ? 0.13 : 0.145)];
    g.quad(p(a, 0.285), p(b, 0.285), p(b, 0.2), p(a, 0.2), '#0d0e10', PART.RUBBER);
    g.quad([0.06, 0.9, z + 0.145], p(a, 0.235), p(b, 0.235), [0.06, 0.9, z + 0.145], WHITE, PART.PAINT);
  }
  g.decal('rear', tail(-0.2, 0.2, 1.5, 1.52), WHITE, PART.TAIL, { nu: 4, nv: 1, lift: 0.02 });
  rails(g, wx * 0.6, Z(0.42), Z(0.86));
  if (near(g)) gaps(g, Z, s, 1.055, { doors: [0.33, 0.545, 0.74], handle: 0.495, hood: 0.265 });
};

const midsuv: Finish = (g, s, text) => {
  const wx = s.W / 2, Z = (t: number): number => (t - 0.5) * s.L;
  house(g, s, { belt: 1.065, rise: 0.045, top: 1.515, scr: [0.272, 0.405], a: 0.325, b: 0.545, c: 0.785, d: 0.9, lean: 0.095, rear: [1.15, 1.5, 0.72, 0.6] });
  cladding(g, s, 0.062, 0.16);
  // Two storeys of light: thin lines up at the bonnet, the real lamps down in the bumper, and a grille in between.
  g.decal('front', [[wx * 0.5, 0.52], [-wx * 0.5, 0.52], [-wx * 0.62, 0.9], [wx * 0.62, 0.9]], DARK, PART.GLOSS, { nu: 14, nv: 7, round: 0.05 });
  if (near(g)) for (let i = 0; i < 5; i++) for (const e of [-1, 1]) {
    const y = 0.57 + i * 0.064, w = wx * (0.5 + i * 0.02), a = e > 0 ? w : -0.02, b = e > 0 ? 0.02 : -w;
    g.decal('front', nose(b, a, y, y + 0.022), '#5b626a', PART.ALLOY, { nu: 5, nv: 1, lift: 0.011 });
  }
  g.pair('front', [[wx * 0.95, 0.86], [wx * 0.6, 0.865], [wx * 0.6, 0.915], [wx * 0.93, 0.93]], '#0b0d10', PART.LENS, { nu: 6, nv: 2 });
  g.pair('front', [[wx * 0.93, 0.885], [wx * 0.62, 0.885], [wx * 0.62, 0.904], [wx * 0.93, 0.91]], WHITE, PART.HEAD, { nu: 6, nv: 1, lift: 0.013 });
  g.pair('front', [[wx * 0.94, 0.6], [wx * 0.7, 0.58], [wx * 0.72, 0.74], [wx * 0.92, 0.77]], '#0b0d10', PART.LENS, { nu: 5, nv: 4, round: 0.1, lift: 0.006 });
  g.pair('front', [[wx * 0.9, 0.62], [wx * 0.75, 0.61], [wx * 0.75, 0.71], [wx * 0.89, 0.73]], WHITE, PART.HEAD, { nu: 3, nv: 3, round: 0.3, lift: 0.014 });
  badge(g, 'front', 0.79);
  g.decal('front', [[wx * 0.93, 0.28], [-wx * 0.93, 0.28], [-wx * 0.9, 0.44], [wx * 0.9, 0.44]], PLASTIC, PART.TRIM, { nu: 14, nv: 3 });
  g.decal('front', [[wx * 0.46, 0.26], [-wx * 0.46, 0.26], [-wx * 0.56, 0.36], [wx * 0.56, 0.36]], SILVER, PART.ALLOY, { nu: 8, nv: 2, lift: 0.012 });
  plate(g, 'front', 0.47, text);
  // The silver bow that runs over the doors and down behind them.
  if (near(g)) {
    g.pair('side', [[Z(0.42), 1.515], [Z(0.79), 1.515], [Z(0.79), 1.54], [Z(0.42), 1.54]], SILVER, PART.ALLOY, { nu: 10, nv: 1, lift: 0.014 });
    g.pair('side', [[Z(0.885), 1.1], [Z(0.912), 1.1], [Z(0.805), 1.535], [Z(0.78), 1.535]], SILVER, PART.ALLOY, { nu: 1, nv: 8, lift: 0.014 });
  }
  // Tail: lamps on two levels again, joined by a line.
  g.decal('rear', tail(-wx * 0.88, wx * 0.88, 0.965, 1.02), '#2c0504', PART.LENS, { nu: 14, nv: 1, lift: 0.006 });
  g.decal('rear', tail(-wx * 0.86, wx * 0.86, 0.985, 1.0), WHITE, PART.TAIL, { nu: 14, nv: 1, lift: 0.013 });
  g.pair('rear', [[wx * 0.66, 0.78], [wx * 0.88, 0.78], [wx * 0.88, 0.965], [wx * 0.74, 0.965]], '#3a0605', PART.LENS, { nu: 4, nv: 4 });
  g.pair('rear', [[wx * 0.8, 0.8], [wx * 0.865, 0.8], [wx * 0.865, 0.975], [wx * 0.82, 0.975]], WHITE, PART.TAIL, { nu: 1, nv: 3, lift: 0.013 });
  g.pair('rear', tail(wx * 0.62, wx * 0.84, 0.56, 0.61), WHITE, [PART.LEFT, PART.RIGHT], { nu: 3, nv: 1, lift: 0.012 });
  g.decal('rear', tail(-wx * 0.93, wx * 0.93, 0.28, 0.53), PLASTIC, PART.TRIM, { nu: 12, nv: 2 });
  g.decal('rear', [[-wx * 0.5, 0.29], [wx * 0.5, 0.29], [wx * 0.58, 0.39], [-wx * 0.58, 0.39]], SILVER, PART.ALLOY, { nu: 8, nv: 2, lift: 0.012 });
  plate(g, 'rear', 0.8, text);
  badge(g, 'rear', 1.06);
  g.decal('rear', tail(-0.2, 0.2, 1.52, 1.54), WHITE, PART.TAIL, { nu: 4, nv: 1, lift: 0.02 });
  gate(g, s, 0.68, 1.1, 1.15);
  rails(g, wx * 0.62, Z(0.43), Z(0.86));
  if (near(g)) gaps(g, Z, s, 1.065, { doors: [0.34, 0.545, 0.735], handle: 0.495, hood: 0.28 });
};

const ladder: Finish = (g, s, text) => {
  const wx = s.W / 2, Z = (t: number): number => (t - 0.5) * s.L;
  house(g, s, { belt: 1.175, rise: 0.0, top: 1.755, scr: [0.27, 0.375], a: 0.315, b: 0.52, c: 0.94, d: 0.945, lean: 0.065, rear: [1.24, 1.74, 0.76, 0.7], third: [0.7, 0.93] });
  cladding(g, s, 0.075, 0.12);
  // An upright face: six slots, two round lamps a side, a steel bumper.
  g.decal('front', nose(-wx * 0.5, wx * 0.5, 0.74, 1.02), DARK, PART.TRIM, { nu: 12, nv: 5, round: 0.05 });
  for (let i = -3; i < 3; i++) {
    const x = (i + 0.5) * wx * 0.158;
    if (near(g)) g.decal('front', nose(x - 0.018, x + 0.018, 0.76, 1.0), CHROME, PART.ALLOY, { nu: 1, nv: 4, lift: 0.014 });
  }
  badge(g, 'front', 1.055);
  g.pair('front', [[wx * 0.95, 0.77], [wx * 0.56, 0.77], [wx * 0.56, 0.98], [wx * 0.93, 1.02]], '#0b0d10', PART.LENS, { nu: 7, nv: 5, round: 0.15 });
  disc(g, 'front', wx * 0.84, 0.885, 0.07, WHITE, PART.HEAD, 0.014);
  disc(g, 'front', wx * 0.665, 0.875, 0.055, WHITE, PART.HEAD, 0.014);
  g.decal('front', nose(-wx * 0.97, wx * 0.97, 0.38, 0.69), PLASTIC, PART.TRIM, { nu: 14, nv: 4 });
  g.decal('front', [[wx * 0.44, 0.36], [-wx * 0.44, 0.36], [-wx * 0.52, 0.48], [wx * 0.52, 0.48]], SILVER, PART.ALLOY, { nu: 8, nv: 2, lift: 0.012 });
  fogs(g, wx * 0.76, 0.54, 0.05);
  plate(g, 'front', 0.6, text);
  // A scoop on the bonnet.
  if (near(g)) {
    g.box(0, 1.215, Z(0.17), 0.46, 0.05, 0.34, WHITE, PART.PAINT, 0.04, 0.9);
    g.box(0, 1.215, Z(0.17) - 0.172, 0.38, 0.032, 0.02, '#050607', PART.TRIM);
  }
  // Tail: lamps that climb the corner posts, a wide door and a step.
  g.pair('rear', tail(wx * 0.8, wx * 0.945, 0.82, 1.17), '#3a0605', PART.LENS, { nu: 2, nv: 6, round: 0.08 });
  g.pair('rear', tail(wx * 0.79, wx * 0.88, 1.2, 1.66), '#3a0605', PART.LENS, { nu: 2, nv: 6 });
  g.pair('rear', tail(wx * 0.805, wx * 0.865, 1.24, 1.62), WHITE, PART.TAIL, { nu: 1, nv: 5, lift: 0.012 });
  g.pair('rear', tail(wx * 0.82, wx * 0.93, 1.02, 1.15), WHITE, PART.TAIL, { nu: 2, nv: 2, lift: 0.012 });
  g.pair('rear', tail(wx * 0.82, wx * 0.93, 0.86, 0.98), WHITE, [PART.LEFT, PART.RIGHT], { nu: 2, nv: 2, lift: 0.012 });
  g.decal('rear', tail(-wx * 0.95, wx * 0.95, 0.38, 0.62), PLASTIC, PART.TRIM, { nu: 12, nv: 2 });
  if (near(g)) g.decal('rear', tail(-wx * 0.44, wx * 0.44, 1.02, 1.07), CHROME, PART.ALLOY, { nu: 8, nv: 1, lift: 0.014 });
  plate(g, 'rear', 0.9, text);
  gate(g, s, 0.66, 1.2, 1.25);
  rails(g, wx * 0.7, Z(0.42), Z(0.92), '#24272b');
  if (!near(g)) return;
  // Side steps.
  for (const side of [-1, 1]) g.box(side * wx * 0.98, 0.37, Z(0.485), 0.14, 0.045, s.L * 0.36, '#15171a', PART.TRIM);
  gaps(g, Z, s, 1.175, { doors: [0.325, 0.52, 0.7], handle: 0.475, hood: 0.27 });
};

const taxi: Finish = (g, s, text) => {
  const wx = s.W / 2, Z = (t: number): number => (t - 0.5) * s.L;
  // Black below, yellow above: laid on first, so the windows cover it.
  g.decal('top', [[-wx * 0.68, Z(0.74)], [wx * 0.68, Z(0.74)], [wx * 0.68, Z(0.43)], [-wx * 0.68, Z(0.43)]], YELLOW, PART.PLATE, { nu: 14, nv: 8, lift: 0.004, clear: true });
  house(g, s, { belt: 0.93, rise: 0.015, top: 1.35, scr: [0.305, 0.425], a: 0.345, b: 0.535, c: 0.725, d: 0.79, lean: 0.08, rear: null, back: [0.745, 0.835] });
  g.pair('side', [[Z(0.43), 1.35], [Z(0.72), 1.35], [Z(0.72), 1.43], [Z(0.43), 1.43]], YELLOW, PART.PLATE, { nu: 10, nv: 2, lift: 0.012 });
  // Round lamps and a wide bright grille.
  g.decal('front', nose(-wx * 0.58, wx * 0.58, 0.6, 0.74), DARK, PART.TRIM, { nu: 10, nv: 3 });
  for (let i = 0; i < (near(g) ? 4 : 1); i++) chrome(g, nose(-wx * 0.57, wx * 0.57, 0.615 + i * 0.032, 0.628 + i * 0.032), 0.012);
  disc(g, 'front', wx * 0.75, 0.68, 0.092, CHROME, PART.ALLOY, 0.006, 7);
  disc(g, 'front', wx * 0.75, 0.68, 0.078, WHITE, PART.HEAD, 0.014, 6);
  disc(g, 'front', wx * 0.9, 0.5, 0.034, WHITE, [PART.LEFT, PART.RIGHT], 0.014, 4);
  g.box(0, 0.42, -s.L / 2 - 0.06, s.W * 0.95, 0.1, 0.09, CHROME, PART.ALLOY);
  g.box(0, 0.42, s.L / 2 + 0.06, s.W * 0.95, 0.1, 0.09, CHROME, PART.ALLOY);
  plate(g, 'front', 0.54, text, YELLOW);
  g.pair('rear', tail(wx * 0.72, wx * 0.9, 0.6, 0.84), '#3a0605', PART.LENS, { nu: 3, nv: 5, round: 0.1 });
  g.pair('rear', tail(wx * 0.74, wx * 0.885, 0.73, 0.82), WHITE, PART.TAIL, { nu: 2, nv: 2, lift: 0.012 });
  g.pair('rear', tail(wx * 0.74, wx * 0.885, 0.62, 0.7), WHITE, [PART.LEFT, PART.RIGHT], { nu: 2, nv: 2, lift: 0.012 });
  plate(g, 'rear', 0.66, text, YELLOW);
  // The sign, and the carrier for other people's luggage.
  g.box(0, 1.53, Z(0.45), 0.34, 0.11, 0.1, '#ffe07a', PART.CABIN, 0, 0.9);
  if (!near(g)) return;
  letters(g, 'TAXI', 1.53, { ...SIGN, w: 0.04, h: 0.06, step: 0.066, t: 0.008 }, Z(0.45) - 0.052);
  for (const side of [-1, 1]) g.box(side * wx * 0.6, 1.545, Z(0.6), 0.025, 0.025, s.L * 0.2, SILVER, PART.ALLOY);
  for (let i = 0; i < 6; i++) g.box(0, 1.54, Z(0.51 + i * 0.036), wx * 1.2, 0.018, 0.02, SILVER, PART.ALLOY);
  g.pair('side', [[Z(0.2), 0.74], [Z(0.8), 0.76], [Z(0.8), 0.78], [Z(0.2), 0.76]], YELLOW, PART.PLATE, { nu: 14, nv: 1, lift: 0.01 });
  gaps(g, Z, s, 0.93, { doors: [0.355, 0.535, 0.715], handle: 0.49, hood: 0.31 });
};

const classic: Finish = (g, s, text) => {
  const wx = s.W / 2, Z = (t: number): number => (t - 0.5) * s.L;
  house(g, s, { belt: 1.02, rise: 0.0, top: 1.44, scr: [0.318, 0.425], a: 0.36, b: 0.55, c: 0.725, d: 0.79, lean: 0.07, rear: null, back: [0.728, 0.812] });
  // A round lamp in each wing, and a wide smile of bright bars.
  g.decal('front', [[wx * 0.46, 0.5], [-wx * 0.46, 0.5], [-wx * 0.52, 0.76], [wx * 0.52, 0.76]], DARK, PART.TRIM, { nu: 10, nv: 5, round: 0.25 });
  for (let i = 0; i < (near(g) ? 6 : 2); i++) chrome(g, nose(-wx * 0.47, wx * 0.47, 0.525 + i * 0.038, 0.543 + i * 0.038), 0.014);
  chrome(g, nose(-0.014, 0.014, 0.76, 0.93), 0.012, 1);
  disc(g, 'front', wx * 0.71, 0.76, 0.108, CHROME, PART.ALLOY, 0.008, 8);
  disc(g, 'front', wx * 0.71, 0.76, 0.09, WHITE, PART.HEAD, 0.018, 7);
  disc(g, 'front', wx * 0.7, 0.565, 0.036, WHITE, [PART.LEFT, PART.RIGHT], 0.014, 4);
  for (const e of [-1, 1]) {
    g.tube(0, 0.4, e * (s.L / 2 + 0.07) - 0.035, e * (s.L / 2 + 0.07) + 0.035, 0.012, CHROME, PART.ALLOY);
    g.box(0, 0.4, e * (s.L / 2 + 0.06), s.W * 0.84, 0.11, 0.07, CHROME, PART.ALLOY, 0, 0.98);
    if (near(g)) for (const x of [-1, 1]) g.box(x * wx * 0.44, 0.44, e * (s.L / 2 + 0.1), 0.06, 0.2, 0.05, CHROME, PART.ALLOY, 0, 0.8);
  }
  plate(g, 'front', 0.44, text);
  g.pair('rear', tail(wx * 0.6, wx * 0.74, 0.62, 0.86), CHROME, PART.ALLOY, { nu: 3, nv: 5, round: 0.4, lift: 0.006 });
  g.pair('rear', tail(wx * 0.62, wx * 0.72, 0.74, 0.845), WHITE, PART.TAIL, { nu: 2, nv: 3, round: 0.5, lift: 0.014 });
  g.pair('rear', tail(wx * 0.62, wx * 0.72, 0.635, 0.72), WHITE, [PART.LEFT, PART.RIGHT], { nu: 2, nv: 2, round: 0.5, lift: 0.014 });
  plate(g, 'rear', 0.6, text);
  if (!near(g)) return;
  g.decal('rear', tail(-0.13, 0.13, 0.76, 0.785), CHROME, PART.ALLOY, { nu: 3, nv: 1, lift: 0.02 });
  // A bright line from lamp to lamp, hub caps come with the wheels.
  g.pair('side', [[Z(0.06), 0.79], [Z(0.93), 0.77], [Z(0.93), 0.785], [Z(0.06), 0.808]], CHROME, PART.ALLOY, { nu: 18, nv: 1, lift: 0.012 });
  chromeSide(g, Z, 1.015, 0.355, 0.79, 0);
  gaps(g, Z, s, 1.02, { doors: [0.365, 0.55, 0.71], handle: 0.505, hood: 0.32 });
};

/** Bags, a trunk and a rolled carpet on the roof, under half a blue sheet. */
const luggage = (g: CarBuilder, y: number, z0: number, z1: number, w: number): void => {
  for (const side of [-1, 1]) g.box((side * w) / 2, y + 0.07, (z0 + z1) / 2, 0.025, 0.025, z1 - z0, '#24272b', PART.TRIM);
  for (const z of [z0, (z0 + z1) / 2, z1]) for (const side of [-1, 1]) g.box((side * w) / 2, y + 0.02, z, 0.025, 0.1, 0.025, '#24272b', PART.TRIM);
  const l = z1 - z0;
  const bags: [number, number, number, number, number, string][] = [[-0.24, 0.13, 0.44, 0.26, 0.3, '#5b2a22'], [0.26, 0.13, 0.46, 0.2, 0.3, '#23344e'], [-0.26, 0.45, 0.4, 0.22, 0.24, '#7d6a45'], [0.2, 0.46, 0.52, 0.28, 0.32, '#2c5b8a'], [-0.1, 0.8, 0.86, 0.24, 0.32, '#2c5b8a']];
  for (const [x, t, bw, h, bl, c] of bags) g.box(x, y + 0.03 + h / 2, z0 + t * l, bw, h, bl * l, c, PART.RUBBER, 0, 0.9);
};

const maxi: Finish = (g, s, text) => {
  const wx = s.W / 2, Z = (t: number): number => (t - 0.5) * s.L;
  house(g, s, { belt: 1.13, rise: 0.0, top: 1.79, scr: [0.215, 0.325], a: 0.262, b: 0.46, c: 0.95, d: 0.955, lean: 0.065, rear: [1.2, 1.76, 0.78, 0.73], third: [0.66, 0.94] });
  g.decal('front', nose(-wx * 0.5, wx * 0.5, 0.74, 0.96), DARK, PART.TRIM, { nu: 10, nv: 4, round: 0.05 });
  if (near(g)) for (let i = 0; i < 4; i++) g.decal('front', nose(-wx * 0.48, wx * 0.48, 0.765 + i * 0.05, 0.782 + i * 0.05), '#5b626a', PART.ALLOY, { nu: 8, nv: 1, lift: 0.012 });
  badge(g, 'front', 1.0);
  g.pair('front', nose(wx * 0.54, wx * 0.93, 0.76, 0.96), '#0b0d10', PART.LENS, { nu: 6, nv: 4, round: 0.1 });
  g.pair('front', nose(wx * 0.58, wx * 0.79, 0.785, 0.94), WHITE, PART.HEAD, { nu: 4, nv: 4, round: 0.25, lift: 0.014 });
  g.pair('front', nose(wx * 0.82, wx * 0.91, 0.785, 0.94), WHITE, [PART.LEFT, PART.RIGHT], { nu: 1, nv: 3, lift: 0.014 });
  g.decal('front', nose(-wx * 0.96, wx * 0.96, 0.36, 0.64), PLASTIC, PART.TRIM, { nu: 14, nv: 4 });
  fogs(g, wx * 0.74, 0.5, 0.045);
  plate(g, 'front', 0.54, text, YELLOW);
  g.pair('rear', tail(wx * 0.78, wx * 0.93, 0.72, 1.08), '#3a0605', PART.LENS, { nu: 2, nv: 6 });
  g.pair('rear', tail(wx * 0.795, wx * 0.915, 0.95, 1.06), WHITE, PART.TAIL, { nu: 2, nv: 2, lift: 0.012 });
  g.pair('rear', tail(wx * 0.795, wx * 0.915, 0.82, 0.92), WHITE, [PART.LEFT, PART.RIGHT], { nu: 2, nv: 2, lift: 0.012 });
  g.decal('rear', tail(-wx * 0.95, wx * 0.95, 0.36, 0.58), PLASTIC, PART.TRIM, { nu: 12, nv: 2 });
  plate(g, 'rear', 0.8, text, YELLOW);
  gate(g, s, 0.62, 1.16, 1.21);
  // Pinstripes in two colours, because a taxi is somebody's pride.
  g.pair('side', [[Z(0.07), 0.8], [Z(0.95), 0.82], [Z(0.95), 0.85], [Z(0.07), 0.83]], '#a3201a', PART.PLATE, { nu: 14, nv: 1, lift: 0.01 });
  g.pair('side', [[Z(0.07), 0.77], [Z(0.95), 0.79], [Z(0.95), 0.8], [Z(0.07), 0.78]], '#1f4f86', PART.PLATE, { nu: 14, nv: 1, lift: 0.01 });
  if (!near(g)) return;
  letters(g, 'TOURIST', 1.695, { ...SIGN, w: 0.07, h: 0.075, step: 0.105, t: 0.012, color: '#f2ead2', part: PART.PLATE });
  luggage(g, s.roof[5]![1] - 0.01, Z(0.46), Z(0.9), wx * 1.36);
  for (const side of [-1, 1]) g.box(side * wx * 0.98, 0.34, Z(0.46), 0.13, 0.04, s.L * 0.34, '#15171a', PART.TRIM);
  gaps(g, Z, s, 1.13, { doors: [0.272, 0.46, 0.65], handle: 0.415, hood: 0.215 });
};

/** A spare wheel on the back door. */
const spare = (g: CarBuilder, x: number, y: number, z: number, r: number): void => {
  const n = near(g) ? 18 : 8;
  g.tube(x, y, z - 0.08, z, r, '#0d0e10', PART.RUBBER);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28318, b = ((i + 1) / n) * 6.28318, p = (t: number, k: number, d = 0): [number, number, number] => [x + Math.cos(t) * k, y + Math.sin(t) * k, z + d];
    g.quad(p(a, r), p(b, r), p(b, r * 0.6), p(a, r * 0.6), '#0d0e10', PART.RUBBER);
    g.quad(p(a, r * 0.6), p(b, r * 0.6), p(b, r * 0.2, -0.04), p(a, r * 0.2, -0.04), '#5a6067', PART.ALLOY);
    g.quad([x, y, z - 0.04], p(a, r * 0.2, -0.04), p(b, r * 0.2, -0.04), [x, y, z - 0.04], '#1a1c1f', PART.TRIM);
  }
};

const trail: Finish = (g, s, text) => {
  const wx = s.W / 2, Z = (t: number): number => (t - 0.5) * s.L;
  // The hard top is black: laid on first, so the windows cover it.
  g.decal('top', [[-wx * 0.78, Z(0.97)], [wx * 0.78, Z(0.97)], [wx * 0.78, Z(0.418)], [-wx * 0.78, Z(0.418)]], PLASTIC, PART.TRIM, { nu: 14, nv: 9, lift: 0.004, clear: true });
  g.pair('side', [[Z(0.6), 1.15], [Z(0.985), 1.15], [Z(0.965), 1.82], [Z(0.6), 1.82]], PLASTIC, PART.TRIM, { nu: 8, nv: 6, lift: 0.002 });
  house(g, s, { belt: 1.15, rise: 0.0, top: 1.72, scr: [0.338, 0.415], a: 0.362, b: 0.61, c: 0.93, d: 0.95, lean: 0.05, rear: [1.22, 1.72, 0.74, 0.7] });
  // Slots, round lamps, a steel bumper: nobody needs to ask what it is for.
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * wx * 0.125;
    g.decal('front', nose(x - 0.02, x + 0.02, 0.78, 1.0), DARK, PART.TRIM, { nu: 1, nv: 4, round: 0.4, lift: 0.01 });
  }
  disc(g, 'front', wx * 0.63, 0.9, 0.1, '#0b0d10', PART.TRIM, 0.006, 7);
  disc(g, 'front', wx * 0.63, 0.9, 0.082, WHITE, PART.HEAD, 0.014, 7);
  g.box(0, 0.6, -s.L / 2 - 0.02, s.W * 0.9, 0.17, 0.12, PLASTIC, PART.TRIM, 0, 0.97);
  g.box(0, 0.58, s.L / 2 - 0.01, s.W * 0.88, 0.15, 0.1, PLASTIC, PART.TRIM, 0, 0.97);
  // Square black arches that stand well out from the body.
  const out = wx - 0.13, r = s.wheelR;
  for (const [t, ahead, behind] of [[s.axleF, -0.62, 0.66], [s.axleR, -0.62, 0.52]] as const) for (const side of [-1, 1]) {
    const z = Z(t), x = side * (out + 0.065), zf = Math.max(-s.L / 2, z + ahead), zb = z + behind;
    g.box(x, r + 0.53, z + 0.0, 0.17, 0.06, 0.74, PLASTIC, PART.TRIM);
    // The two slanted ends of the arch.
    const slant = (a: number, b: number, d: number): void => {
      const p = (px: number, y: number, pz: number): [number, number, number] => [side * px, y, pz], i = out - 0.02, o = out + 0.15;
      const A = [p(i, r + 0.56, a), p(o, r + 0.56, a), p(o, d, b), p(i, d, b)] as const;
      if ((side > 0) === (b > a)) g.quad(A[0], A[3], A[2], A[1], PLASTIC, PART.TRIM);
      else g.quad(A[0], A[1], A[2], A[3], PLASTIC, PART.TRIM);
      const B = [p(o, r + 0.5, a), p(o, r + 0.56, a), p(o, d, b), p(o, d, b - Math.sign(b - a) * 0.09)] as const;
      if ((side > 0) === (b > a)) g.quad(B[0], B[1], B[2], B[3], PLASTIC, PART.TRIM);
      else g.quad(B[3], B[2], B[1], B[0], PLASTIC, PART.TRIM);
    };
    slant(z - 0.37, zf, r + 0.14);
    slant(z + 0.37, zb, r + 0.06);
    if (t === s.axleF) disc(g, 'front', side * wx * 0.9, r + 0.53, 0.022, WHITE, [PART.LEFT, PART.RIGHT], 0.02, 2);
    g.pair('side', [[z - r - 0.05, s.y0], [z + r + 0.05, s.y0], [z + r - 0.02, r + 0.5], [z - r + 0.02, r + 0.5]], '#060708', PART.TRIM, { nu: 7, nv: 5, round: 0.3, lift: 0.004 });
  }
  plate(g, 'front', 0.7, text);
  g.pair('rear', tail(wx * 0.66, wx * 0.85, 0.8, 1.12), '#3a0605', PART.LENS, { nu: 2, nv: 5, round: 0.1 });
  g.pair('rear', tail(wx * 0.68, wx * 0.83, 0.98, 1.1), WHITE, PART.TAIL, { nu: 2, nv: 2, lift: 0.012 });
  g.pair('rear', tail(wx * 0.68, wx * 0.83, 0.83, 0.95), WHITE, [PART.LEFT, PART.RIGHT], { nu: 2, nv: 2, lift: 0.012 });
  spare(g, 0.08, 1.02, s.L / 2 + 0.12, 0.36);
  g.decal('rear', tail(-wx * 0.72, -wx * 0.42, 0.72, 0.8), '#e8e8e4', PART.PLATE, { nu: 2, nv: 1, lift: 0.014 });
  if (!near(g)) return;
  for (const side of [-1, 1]) {
    g.box(side * wx * 0.9, 0.42, Z(0.48), 0.12, 0.05, s.L * 0.26, '#15171a', PART.TRIM);
    // Latches on the bonnet and hinges on the door.
    g.box(side * wx * 0.74, 1.13, Z(0.13), 0.04, 0.05, 0.09, BLACK, PART.TRIM);
    for (const y of [0.74, 1.02]) g.box(side * wx * 0.915, y, Z(0.375), 0.03, 0.05, 0.12, BLACK, PART.TRIM);
  }
  gaps(g, Z, s, 1.15, { doors: [0.375, 0.6, 0.6], handle: 0.55, hood: 0.32 });
};

const pickup: Finish = (g, s, text) => {
  const wx = s.W / 2, Z = (t: number): number => (t - 0.5) * s.L;
  house(g, s, { belt: 1.1, rise: 0.02, top: 1.66, scr: [0.265, 0.365], a: 0.31, b: 0.455, c: 0.565, d: 0.6, lean: 0.07, rear: [1.24, 1.64, 0.7, 0.64] });
  cladding(g, s, 0.06, 0.12);
  g.decal('front', [[wx * 0.52, 0.72], [-wx * 0.52, 0.72], [-wx * 0.56, 0.98], [wx * 0.56, 0.98]], DARK, PART.GLOSS, { nu: 12, nv: 5, round: 0.06 });
  for (let i = 0; i < (near(g) ? 3 : 1); i++) chrome(g, nose(-wx * 0.53, wx * 0.53, 0.76 + i * 0.075, 0.79 + i * 0.075), 0.014);
  badge(g, 'front', 0.87);
  g.pair('front', [[wx * 0.95, 0.78], [wx * 0.57, 0.76], [wx * 0.6, 0.95], [wx * 0.93, 0.99]], '#0b0d10', PART.LENS, { nu: 6, nv: 4, round: 0.12 });
  disc(g, 'front', wx * 0.72, 0.86, 0.068, WHITE, PART.HEAD, 0.014, 5);
  g.pair('front', [[wx * 0.93, 0.81], [wx * 0.86, 0.805], [wx * 0.86, 0.94], [wx * 0.92, 0.95]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 1, nv: 2, lift: 0.014 });
  g.decal('front', nose(-wx * 0.97, wx * 0.97, 0.36, 0.62), PLASTIC, PART.TRIM, { nu: 14, nv: 3 });
  fogs(g, wx * 0.76, 0.5, 0.045);
  plate(g, 'front', 0.52, text, YELLOW);
  // The bed: a dark floor between low walls, with the day's goods in it.
  g.decal('top', [[-wx * 0.84, Z(0.975)], [wx * 0.84, Z(0.975)], [wx * 0.84, Z(0.655)], [-wx * 0.84, Z(0.655)]], '#08090a', PART.TRIM, { nu: 8, nv: 8, lift: 0.004 });
  const goods: [number, number, number, number, number, string][] = [[-0.36, 0.71, 0.6, 0.38, 0.5, '#9b7a4e'], [0.36, 0.72, 0.62, 0.28, 0.6, '#b59a6c'], [0, 0.83, 1.24, 0.2, 0.42, '#7b5c37'], [-0.3, 0.93, 0.62, 0.3, 0.34, '#2c5b8a'], [0.36, 0.93, 0.5, 0.22, 0.36, '#8a2f24']];
  for (const [x, t, w, h, l, c] of near(g) ? goods : goods.slice(0, 3)) g.box(x, 1.13 + h / 2, Z(t), w, h, l, c, PART.RUBBER, 0, 0.94);
  // A bar behind the cab.
  for (const side of [-1, 1]) g.box(side * wx * 0.76, 1.42, Z(0.655), 0.05, 0.6, 0.05, '#1a1c1f', PART.TRIM);
  g.box(0, 1.7, Z(0.655), wx * 1.57, 0.05, 0.05, '#1a1c1f', PART.TRIM);
  g.pair('rear', tail(wx * 0.8, wx * 0.94, 0.72, 1.05), '#3a0605', PART.LENS, { nu: 2, nv: 5, round: 0.08 });
  g.pair('rear', tail(wx * 0.815, wx * 0.925, 0.9, 1.02), WHITE, PART.TAIL, { nu: 2, nv: 2, lift: 0.012 });
  g.pair('rear', tail(wx * 0.815, wx * 0.925, 0.76, 0.87), WHITE, [PART.LEFT, PART.RIGHT], { nu: 2, nv: 2, lift: 0.012 });
  g.box(0, 0.5, s.L / 2 + 0.02, s.W * 0.9, 0.13, 0.12, '#8d949b', PART.ALLOY);
  plate(g, 'rear', 0.64, text, YELLOW);
  if (!near(g)) return;
  g.decal('rear', tail(-wx * 0.76, wx * 0.76, 1.0, 1.006), '#050506', PART.TRIM, { nu: 8, nv: 1, lift: 0.003 });
  g.decal('rear', tail(-0.09, 0.09, 0.93, 0.98), DARK, PART.TRIM, { nu: 2, nv: 1, lift: 0.01 });
  letters(g, 'GOODS CARRIER', 0.81, { ...SIGN, axis: 'rear', w: 0.052, h: 0.075, step: 0.08, t: 0.01, color: '#b3151a', part: PART.PLATE });
  g.pair('side', [[Z(0.632), 0.5], [Z(0.634), 0.5], [Z(0.634), 1.08], [Z(0.632), 1.08]], '#050506', PART.TRIM, { nu: 1, nv: 5, lift: 0.004 });
  gaps(g, Z, s, 1.1, { doors: [0.32, 0.455, 0.585], handle: 0.42, hood: 0.265 });
};

const SIGN: Type = { axis: 'front', w: 0.1, h: 0.16, step: 0.15, t: 0.016, color: '#101215', part: PART.TRIM, lift: 0.012 };

const FINISH: Record<Passenger, Finish> = { mini, zip, premium, cross, midsuv, ladder, taxi, classic, maxi, trail, pickup };
/** Where the door mirrors stand: a little behind the foot of the windscreen, above the sill of the window. */
const MIRROR: Record<Passenger, [t: number, y: number]> = { mini: [0.335, 0.985], zip: [0.355, 1.0], premium: [0.375, 0.97], cross: [0.345, 1.09], midsuv: [0.36, 1.1], ladder: [0.345, 1.215], taxi: [0.375, 0.955], classic: [0.385, 1.05], maxi: [0.29, 1.18], trail: [0.385, 1.2], pickup: [0.335, 1.15] };

/** Body and everything on it, without wheels. From the driver's seat the cabin brings its own mirrors. */
export const passenger = (g: CarBuilder, kind: Passenger, L: number, W: number, text = '', own = true, fit: Partial<BodySpec> = {}): BodySpec => {
  const s: BodySpec = { ...SHAPES[kind], L, W, ...fit };
  g.body(s);
  FINISH[kind](g, s, text);
  if (own && near(g)) mirrors(g, W / 2, (MIRROR[kind][0] - 0.5) * L, MIRROR[kind][1]);
  return s;
};

// --- The working vehicles --------------------------------------------------------------------------

type Ring = [x: number, y: number][];

/** Three wheels, a canvas hood and a driver in the middle. */
const auto = (g: CarBuilder, L: number, W: number, H: number): void => {
  const z0 = -L / 2, wx = W / 2;
  // Half sections from the sill up to the shoulder, nose to tail: where, how wide, how low, how high.
  const tub: [z: number, w: number, lo: number, hi: number][] = [[-0.01, 0, 0.5, 0.86], [0, 0.17, 0.48, 0.87], [0.05, 0.27, 0.42, 0.92], [0.14, 0.36, 0.37, 0.96], [0.3, 0.45, 0.33, 0.98], [0.55, 0.555, 0.3, 0.98], [0.8, 0.63, 0.27, 0.97], [1.1, 0.655, 0.26, 0.96], [2.3, 0.655, 0.26, 0.96], [2.52, 0.635, 0.3, 0.95], [2.62, 0.58, 0.36, 0.93], [2.64, 0.0, 0.36, 0.93]];
  const rows = tub.map(([z, w, lo, hi]): [number, number, number][] => {
    const r: Ring = [[w * 0.86, lo], [w * 0.97, lo + 0.08], [w, (lo + hi) / 2], [w, hi - 0.06], [w * 0.97, hi], [w * 0.6, hi + 0.015], [0, hi + 0.02]];
    return r.map(([x, y]) => [x, y, z0 + z * (L / 2.64)]);
  });
  g.loft(rows, WHITE, PART.PAINT);
  // The hood: raked screen in front, a soft square back.
  const hood: [z: number, w: number, top: number][] = [[0.24, 0.42, 0.97], [0.34, 0.47, 1.2], [0.46, 0.5, 1.44], [0.58, 0.53, 1.58], [0.75, 0.57, H - 0.06], [1.05, 0.6, H - 0.01], [1.7, 0.62, H], [2.25, 0.615, H - 0.03], [2.48, 0.6, H - 0.12], [2.58, 0.57, H - 0.3], [2.62, 0.53, 1.1], [2.63, 0, 1.0]];
  g.loft(hood.map(([z, w, top]): [number, number, number][] => {
    const lo = 0.94, r = Math.min(0.16, (top - lo) * 0.45);
    const out: Ring = [[w, lo], [w, (lo + top - r) / 2], [w * 0.99, top - r], [w * 0.93, top - r * 0.4], [w * 0.8, top - r * 0.08], [w * 0.4, top], [0, top + 0.01]];
    return out.map(([x, y]) => [x, y, z0 + z * (L / 2.64)]);
  }), YELLOW, PART.PLATE);
  const Z = (z: number): number => z0 + z * (L / 2.64);
  // Screen with its black frame and a wiper.
  g.decal('front', [[0.42, 1.0], [-0.42, 1.0], [-0.42, 1.52], [0.42, 1.52]], BLACK, PART.TRIM, { nu: 8, nv: 8, round: 0.1, clear: true });
  g.decal('front', [[0.385, 1.04], [-0.385, 1.04], [-0.385, 1.48], [0.385, 1.48]], GLASS, PART.LENS, { nu: 8, nv: 6, round: 0.1, lift: 0.012, clear: true });
  // The open sides: darkness, and in it the driver in front and passengers behind.
  g.pair('side', [[Z(0.62), 0.6], [Z(1.22), 0.6], [Z(1.22), 1.5], [Z(0.72), 1.5]], '#060708', PART.TRIM, { nu: 6, nv: 8, round: 0.05, lift: 0.006 });
  g.pair('side', [[Z(1.32), 0.62], [Z(2.16), 0.62], [Z(2.12), 1.5], [Z(1.32), 1.5]], '#060708', PART.TRIM, { nu: 7, nv: 8, round: 0.05, lift: 0.006 });
  g.pair('side', [[Z(1.36), 0.64], [Z(2.12), 0.64], [Z(2.12), 0.9], [Z(1.36), 0.8]], '#4a1512', PART.GLOSS, { nu: 5, nv: 2, round: 0.15, lift: 0.01 });
  const figure = (z: number, y: number, shirt: string): void => {
    g.pair('side', [[Z(z) - 0.17, y], [Z(z) + 0.17, y], [Z(z) + 0.12, y + 0.42], [Z(z) - 0.12, y + 0.42]], shirt, PART.TRIM, { nu: 4, nv: 4, round: 0.35, lift: 0.012 });
    g.pair('side', [[Z(z) - 0.085, y + 0.42], [Z(z) + 0.085, y + 0.42], [Z(z) + 0.085, y + 0.63], [Z(z) - 0.085, y + 0.63]], '#3b2418', PART.TRIM, { nu: 4, nv: 4, round: 1, lift: 0.014 });
  };
  if (near(g)) {
    figure(0.98, 0.76, '#8a7a4c');
    figure(1.78, 0.78, '#7d3550');
    // Bright grab rail across the passenger door.
    g.pair('side', [[Z(1.32), 1.0], [Z(2.14), 1.0], [Z(2.14), 1.025], [Z(1.32), 1.025]], CHROME, PART.ALLOY, { nu: 6, nv: 1, lift: 0.02 });
  }
  // One round headlamp on the nose, small lamps on the shoulders.
  g.decal('front', nose(-0.098, 0.098, 0.62, 0.816), CHROME, PART.ALLOY, { nu: 6, nv: 6, round: 1, lift: 0.01 });
  g.decal('front', nose(-0.08, 0.08, 0.638, 0.798), WHITE, PART.HEAD, { nu: 6, nv: 6, round: 1, lift: 0.02 });
  g.pair('front', nose(0.3, 0.38, 0.86, 0.92), WHITE, [PART.LEFT, PART.RIGHT], { nu: 2, nv: 2, round: 0.5, lift: 0.014 });
  // Front wheel under its own mudguard.
  g.wheel(0, 0.21, Z(0.3), 0.21, 0.1, { side: 1, blur: true });
  g.box(0, 0.43, Z(0.27), 0.17, 0.05, 0.42, WHITE, PART.PAINT, 0, 0.85);
  for (const side of [-1, 1]) {
    g.wheel(side * (wx - 0.09), 0.21, Z(2.12), 0.21, 0.11, { side, blur: true });
    g.box(side * 0.1, 0.32, Z(0.3), 0.025, 0.26, 0.03, '#15171a', PART.TRIM);
  }
  g.pair('side', [[Z(1.84), 0.24], [Z(2.4), 0.24], [Z(2.36), 0.46], [Z(1.88), 0.46]], '#060708', PART.TRIM, { nu: 6, nv: 4, round: 0.4, lift: 0.008 });
  g.box(0, 0.24, Z(1.4), W * 0.8, 0.08, L * 0.72, '#07080a', PART.TRIM);
  // Back: a little window, two lamps, the yellow plate and a bent-pipe bumper.
  g.decal('rear', tail(-0.3, 0.3, 1.16, 1.36), '#0b0c0e', PART.LENS, { nu: 6, nv: 3, round: 0.2, lift: 0.008, clear: true });
  g.pair('rear', tail(0.42, 0.54, 0.62, 0.86), '#3a0605', PART.LENS, { nu: 2, nv: 4, lift: 0.008, clear: true });
  g.pair('rear', tail(0.435, 0.525, 0.75, 0.84), WHITE, PART.TAIL, { nu: 2, nv: 2, round: 0.5, lift: 0.02, clear: true });
  g.pair('rear', tail(0.435, 0.525, 0.64, 0.72), WHITE, [PART.LEFT, PART.RIGHT], { nu: 2, nv: 2, round: 0.5, lift: 0.02, clear: true });
  plate(g, 'rear', 0.7, '', YELLOW);
  if (near(g)) {
    g.box(0, 0.44, L / 2 + 0.02, W * 0.86, 0.045, 0.045, '#1a1c1f', PART.TRIM);
    for (const side of [-1, 1]) g.pod(side * (wx - 0.02), 1.18, Z(0.52), 0.13, 0.1, 0.05, BLACK, PART.GLOSS, '#2a3038', PART.LENS);
  }
};

/** A flat-faced cab. How the small lorry, the truck and the tipper begin. */
const cab = (g: CarBuilder, o: { z0: number; z1: number; y0: number; y1: number; w: number; glass: [number, number]; door: number; round: number }): void => {
  const wx = o.w / 2, [a, b] = o.glass;
  g.hull({ z0: o.z0, z1: o.z1, y0: o.y0, y1: o.y1, w: o.w, round: o.round });
  g.decal('front', [[wx * 0.9, a - 0.025], [-wx * 0.9, a - 0.025], [-wx * 0.86, b + 0.025], [wx * 0.86, b + 0.025]], BLACK, PART.GLOSS, { nu: 10, nv: 4, round: 0.07, lift: 0.005 });
  g.cabin = { belt: a, top: b, seat: o.z0 + 0.95 };
  g.decal('front', [[wx * 0.87, a], [-wx * 0.87, a], [-wx * 0.83, b], [wx * 0.83, b]], GLASS, PART.GLASS, { nu: 10, nv: 4, round: 0.07, lift: 0.01 });
  g.pair('side', [[o.z0 + 0.22, a], [o.door, a], [o.door, b - 0.03], [o.z0 + 0.36, b - 0.03]], GLASS, PART.GLASS, { nu: 4, nv: 3, round: 0.06, lift: 0.008 });
  g.cabin = null;
  if (!near(g)) return;
  const v = (z: number, y1: number): void => void g.pair('side', [[z - 0.008, o.y0 + 0.12], [z + 0.008, o.y0 + 0.12], [z + 0.008, y1], [z - 0.008, y1]], '#050506', PART.TRIM, { nu: 1, nv: 6, lift: 0.004 });
  v(o.door + 0.06, b);
  v(o.z0 + 0.2, a);
  for (const e of [-1, 1]) g.decal('front', [[e * wx * 0.4 + 0.3, a + 0.03], [e * wx * 0.4 - 0.3, a + 0.06], [e * wx * 0.4 - 0.3, a + 0.08], [e * wx * 0.4 + 0.3, a + 0.055]], BLACK, PART.TRIM, { nu: 4, nv: 1, lift: 0.018 });
  for (const side of [-1, 1]) {
    g.box(side * (wx + 0.1), b - 0.1, o.z0 + 0.08, 0.22, 0.03, 0.03, BLACK, PART.TRIM);
    g.box(side * (wx + 0.17), (a + b) / 2, o.z0 + 0.06, 0.15, (b - a) * 0.62, 0.05, BLACK, PART.GLOSS);
  }
};

/** Slanted stripes across a board, for bumpers and tail boards. */
const stripes = (g: CarBuilder, axis: 'front' | 'rear', w: number, y0: number, y1: number, n: number, a: string, b: string, lift = 0.012): void => {
  const m = axis === 'rear' ? 1 : -1, h = y1 - y0;
  g.decal(axis, axis === 'rear' ? tail(-w, w, y0, y1) : nose(-w, w, y0, y1), a, PART.PLATE, { nu: 10, nv: 1, lift });
  const step = (w * 2) / n;
  for (let i = 0; i < n; i++) {
    const x = -w + i * step + step * 0.1, k = i < n / 2 ? h * 0.6 : -h * 0.6;
    const c = (v: number): number => Math.max(-w, Math.min(w, v)) * m;
    g.decal(axis, [[c(x), y0], [c(x + step * 0.5), y0], [c(x + step * 0.5 + k), y1], [c(x + k), y1]], b, PART.PLATE, { nu: 1, nv: 1, lift: lift + 0.006 });
  }
};

const lowLamps = (g: CarBuilder, x: number, y: number, r = 0.075): void => {
  g.pair('rear', tail(x - r * 2.3, x + r * 2.3, y - r * 1.25, y + r * 1.25), '#15171a', PART.TRIM, { nu: 3, nv: 1, lift: 0.02 });
  disc(g, 'rear', x + r * 1.15, y, r, WHITE, PART.TAIL, 0.03, near(g) ? 5 : 2);
  disc(g, 'rear', x - r * 1.15, y, r, WHITE, [PART.LEFT, PART.RIGHT], 0.03, near(g) ? 5 : 2);
};

const tempo = (g: CarBuilder, L: number, W: number, H: number): void => {
  const z0 = -L / 2, z1 = L / 2, wx = W / 2, back = z0 + 1.42;
  cab(g, { z0, z1: back, y0: 0.34, y1: H - 0.03, w: W * 0.97, glass: [1.08, 1.6], door: z0 + 1.1, round: 0.17 });
  // A small smiling face.
  g.decal('front', nose(-wx * 0.62, wx * 0.62, 0.72, 0.9), DARK, PART.TRIM, { nu: 8, nv: 2, round: 0.25 });
  chrome(g, nose(-wx * 0.58, wx * 0.58, 0.8, 0.82));
  g.pair('front', nose(wx * 0.64, wx * 0.92, 0.7, 0.92), '#0d0f12', PART.LENS, { nu: 4, nv: 4, round: 0.35, lift: 0.008 });
  disc(g, 'front', wx * 0.77, 0.81, 0.07, WHITE, PART.HEAD, 0.018);
  g.decal('front', nose(-wx * 0.92, wx * 0.92, 0.4, 0.62), PLASTIC, PART.TRIM, { nu: 8, nv: 2 });
  plate(g, 'front', 0.52, '', YELLOW);
  // Open bed with ribbed sides, and what a morning market needs.
  const b0 = back + 0.08, mid = (b0 + z1) / 2, len = z1 - b0;
  g.box(0, 0.66, mid, W, 0.08, len, WHITE, PART.PAINT);
  for (const side of [-1, 1]) {
    g.box(side * (wx - 0.02), 0.88, mid, 0.04, 0.38, len, WHITE, PART.PAINT);
    if (near(g)) for (let i = 0; i <= 6; i++) g.box(side * (wx + 0.005), 0.88, b0 + 0.04 + (i * (len - 0.08)) / 6, 0.03, 0.36, 0.05, WHITE, PART.PAINT);
  }
  g.box(0, 0.88, z1 - 0.02, W, 0.38, 0.04, WHITE, PART.PAINT);
  g.box(0, 0.88, b0 + 0.02, W, 0.38, 0.04, WHITE, PART.PAINT);
  g.box(0, 1.3, b0 + 0.05, W * 0.94, 0.05, 0.04, '#1a1c1f', PART.TRIM);
  const load: [number, number, number, number, number, number, string][] = [
    [-0.34, 1.0, 0.36, 0.56, 0.62, 0.56, '#8a6a42'], [0.33, 0.94, 0.4, 0.58, 0.5, 0.62, '#9b7a4e'], [0, 0.98, 1.05, 1.1, 0.58, 0.5, '#7b5c37'], [-0.3, 0.92, 1.62, 0.56, 0.42, 0.52, '#c9bfa6'], [0.32, 0.96, 1.6, 0.54, 0.5, 0.5, '#4f6a3c'], [0.2, 1.36, 0.42, 0.5, 0.36, 0.46, '#a5865a'],
  ];
  for (const [x, y, z, w, h, l, c] of near(g) ? load : load.slice(0, 3)) g.box(x, y, b0 + z, w, h, l, c, PART.PLATE, 0, 0.96);
  // The tail board needs a surface that decals can lie on.
  g.hull({ z0: z1 - 0.06, z1: z1 + 0.02, y0: 0.42, y1: 1.05, w: W * 0.99, round: 0.012 });
  stripes(g, 'rear', wx * 0.92, 0.98, 1.04, 12, YELLOW, '#101215', 0.006);
  lowLamps(g, wx * 0.74, 0.6, 0.055);
  plate(g, 'rear', 0.6, '', YELLOW);
  if (near(g)) letters(g, 'BLOW HORN', 0.83, { ...SIGN, axis: 'rear', w: 0.075, h: 0.13, step: 0.108, t: 0.012, color: '#b3151a', part: PART.PLATE });
  g.box(0, 0.42, 0.1, W * 0.7, 0.16, L * 0.86, '#0a0b0d', PART.TRIM);
  for (const z of [z0 + 0.62, z1 - 0.72]) for (const side of [-1, 1]) g.wheel(side * (wx - 0.1), 0.27, z, 0.27, 0.16, { side, blur: true });
  for (const side of [-1, 1]) g.pair('side', [[z0 + 0.3, 0.32], [z0 + 0.94, 0.32], [z0 + 0.9, 0.6], [z0 + 0.34, 0.6]], '#060708', PART.TRIM, { nu: 6, nv: 4, round: 0.45, lift: side * 0 + 0.006 });
};

/** Twin rear wheels under a flat bed. */
const dual = (g: CarBuilder, wx: number, z: number, r: number): void => {
  for (const side of [-1, 1]) {
    g.wheel(side * (wx - 0.15), r, z, r, 0.27, { side, blur: true, rimSize: 0.58 });
    if (near(g)) g.wheel(side * (wx - 0.46), r, z, r, 0.25, { side, blur: true, rimSize: 0.58 });
  }
};

/**
 * A load that has outgrown its lorry: sacks stacked past the walls on both sides and higher than the cab.
 * One surface, pushed out into a pillow for every sack.
 */
const stack = (g: CarBuilder, z0: number, z1: number, base: number, top: number, w: number, wide: number): void => {
  const up = 5, along = Math.round((z1 - z0) / 0.98), q = near(g) ? 3 : 2, rows: [number, number, number][][] = [], dark = new Map<string, number>();
  const bump = (v: number): number => Math.abs(Math.sin(v * Math.PI)) ** 0.45;
  for (let i = 0; i <= along * q; i++) {
    const t = i / (along * q), end = Math.min(1, Math.min(t, 1 - t) * along * 1.4) ** 0.4, row: [number, number, number][] = [];
    for (let j = 0; j <= up * q; j++) {
      const u = j / (up * q), layer = Math.min(up - 1, Math.floor(u * up)), a = u * Math.PI * 0.5;
      // Up the side with a belly, then over the top.
      const x = Math.cos(a) ** 0.5, y = Math.sin(a) ** 0.95, belly = 0.06 * Math.sin(Math.min(1, u * 1.6) * Math.PI);
      const shift = t * along + (layer % 2) * 0.5, full = bump(u * up) * bump(shift), puff = 0.76 + 0.24 * full;
      // Night between the sacks, and no two of them from the same mill.
      const mill = Math.sin(Math.floor(shift) * 12.9 + layer * 78.2) * 43758.5, tone = 0.78 + 0.34 * (mill - Math.floor(mill));
      const p: [number, number, number] = [(w + (wide - w) * Math.min(1, u * 7)) * (x + belly) * puff * (0.84 + 0.16 * end) * 0.99, base + (top - base) * y * (0.86 + 0.14 * puff) * (0.78 + 0.22 * end), z0 + t * (z1 - z0)];
      dark.set(`${p[1].toFixed(5)}|${p[2].toFixed(5)}`, tone * (0.3 + 0.7 * Math.min(1, full * 1.25)));
      row.push(p);
    }
    row[row.length - 1]![0] = 0;
    rows.push(row);
  }
  // Closed at both ends.
  const cap = (r: [number, number, number][], z: number): [number, number, number][] => r.map(([, y]) => [0, y, z]);
  g.loft([cap(rows[0]!, z0), ...rows, cap(rows[rows.length - 1]!, z1)], '#a88a5c', PART.RUBBER, false, (p) => dark.get(`${p[1].toFixed(5)}|${p[2].toFixed(5)}`) ?? 0.5);
  if (!near(g)) return;
  // Ropes over everything.
  for (let i = 1; i < along; i += 2) {
    const r = rows[i * q]!, k = 1.035;
    for (let j = 0; j < r.length - 1; j++) for (const e of [-1, 1]) {
      const a = r[j]!, b = r[j + 1]!, z = a[2];
      const A: [number, number, number] = [e * a[0] * k, a[1] + 0.03, z - 0.02 * e], B: [number, number, number] = [e * a[0] * k, a[1] + 0.03, z + 0.02 * e];
      g.quad(B, A, [e * b[0] * k, b[1] + 0.03, z - 0.02 * e], [e * b[0] * k, b[1] + 0.03, z + 0.02 * e], '#2a2116', PART.RUBBER);
    }
  }
};

/** An old army car with a canvas roof, two people in front and the rain at the sides. */
const jeep = (g: CarBuilder, L: number, W: number, H: number): void => {
  const z0 = -L / 2, z1 = L / 2 - 0.16, wx = W / 2, canvas = '#77704a', dash = z0 + 1.24;
  g.hull({ z0: z0 + 0.08, z1: dash, y0: 0.52, y1: 1.02, w: 1.02, round: 0.06 });
  g.hull({ z0: dash - 0.05, z1, y0: 0.46, y1: 0.98, w: W * 0.97, round: 0.05 });
  // Darkness inside, and in it the driver.
  g.hull({ z0: dash + 0.06, z1: z1 - 0.95, y0: 0.9, y1: H - 0.2, w: W * 0.78, round: 0.03, color: '#070808', part: PART.TRIM });
  // Screen, roof, and the back curtain with its little window.
  g.hull({ z0: dash - 0.03, z1: dash + 0.02, y0: 0.96, y1: H - 0.16, w: W * 0.86, round: 0.03 });
  g.decal('front', nose(-wx * 0.78, wx * 0.78, 1.06, H - 0.24), GLASS, PART.LENS, { nu: 8, nv: 4, round: 0.06, lift: 0.01, clear: true });
  g.hull({ z0: dash - 0.06, z1: z1 + 0.02, y0: H - 0.24, y1: H, w: W * 0.94, round: 0.11, color: canvas, part: PART.RUBBER });
  g.hull({ z0: z1 - 0.98, z1: z1 - 0.01, y0: 0.95, y1: H - 0.14, w: W * 0.92, round: 0.05, color: canvas, part: PART.RUBBER });
  g.decal('rear', tail(-0.27, 0.27, 1.26, 1.5), '#0b0c0e', PART.LENS, { nu: 4, nv: 3, round: 0.15, lift: 0.01 });
  g.pair('side', [[z1 - 0.72, 1.22], [z1 - 0.28, 1.22], [z1 - 0.28, 1.48], [z1 - 0.72, 1.48]], '#0b0c0e', PART.LENS, { nu: 3, nv: 2, round: 0.15, lift: 0.01 });
  // The face: slots pressed out of flat steel, a lamp on either side.
  for (let i = -3; i <= 3; i++) g.decal('front', nose(i * 0.082 - 0.024, i * 0.082 + 0.024, 0.66, 0.93), DARK, PART.TRIM, { nu: 1, nv: 3, round: 0.4, lift: 0.008 });
  disc(g, 'front', 0.39, 0.82, 0.092, '#15171a', PART.TRIM, 0.008, 6);
  disc(g, 'front', 0.39, 0.82, 0.076, WHITE, PART.HEAD, 0.018, 6);
  g.box(0, 0.5, z0 + 0.03, W * 0.94, 0.14, 0.07, WHITE, PART.PAINT);
  plate(g, 'front', 0.58, '');
  for (const side of [-1, 1]) {
    // Flat wings that a goat could stand on.
    g.box(side * (wx - 0.145), 0.87, z0 + 0.62, 0.29, 0.04, 0.96, WHITE, PART.PAINT);
    g.quad(...(side > 0
      ? [[wx - 0.29, 0.89, z0 + 1.09], [wx - 0.29, 0.52, z0 + 1.3], [wx, 0.52, z0 + 1.3], [wx, 0.89, z0 + 1.09]]
      : [[-wx, 0.89, z0 + 1.09], [-wx, 0.52, z0 + 1.3], [-wx + 0.29, 0.52, z0 + 1.3], [-wx + 0.29, 0.89, z0 + 1.09]]) as [[number, number, number], [number, number, number], [number, number, number], [number, number, number]], WHITE, PART.PAINT);
    g.box(side * (wx - 0.1), 0.915, z0 + 0.24, 0.07, 0.05, 0.05, WHITE, side < 0 ? PART.LEFT : PART.RIGHT);
    g.wheel(side * (wx - 0.11), 0.36, z0 + 0.62, 0.36, 0.19, { side, blur: true, rimSize: 0.56 });
    g.wheel(side * (wx - 0.11), 0.36, z1 - 0.56, 0.36, 0.19, { side, blur: true, rimSize: 0.56 });
  }
  g.pair('side', [[z1 - 1.0, 0.47], [z1 - 0.12, 0.47], [z1 - 0.18, 0.84], [z1 - 0.94, 0.84]], '#060708', PART.TRIM, { nu: 7, nv: 4, round: 0.3, lift: 0.006 });
  g.pair('rear', tail(wx * 0.74, wx * 0.92, 0.6, 0.84), '#15171a', PART.TRIM, { nu: 2, nv: 2, lift: 0.006 });
  g.pair('rear', tail(wx * 0.765, wx * 0.9, 0.73, 0.82), WHITE, PART.TAIL, { nu: 2, nv: 2, round: 0.6, lift: 0.016 });
  g.pair('rear', tail(wx * 0.765, wx * 0.9, 0.62, 0.71), WHITE, [PART.LEFT, PART.RIGHT], { nu: 2, nv: 2, round: 0.6, lift: 0.016 });
  spare(g, 0.1, 0.92, z1 + 0.15, 0.33);
  g.box(0, 0.42, 0, W * 0.6, 0.14, L * 0.8, '#0a0b0d', PART.TRIM);
  if (!near(g)) return;
  const seat = (z: number, shirt: string): void => {
    g.pair('side', [[z - 0.17, 0.99], [z + 0.17, 0.99], [z + 0.13, 1.3], [z - 0.13, 1.3]], shirt, PART.TRIM, { nu: 4, nv: 3, round: 0.3, lift: 0.012 });
    g.pair('side', [[z - 0.08, 1.31], [z + 0.08, 1.31], [z + 0.08, 1.52], [z - 0.08, 1.52]], '#4a3022', PART.TRIM, { nu: 4, nv: 4, round: 1, lift: 0.014 });
  };
  seat(dash + 0.52, '#5e6650');
  // The cut-out doorway, a shovel, and a can on the flank.
  g.pair('side', [[dash + 0.12, 0.66], [dash + 0.72, 0.66], [dash + 0.72, 0.97], [dash + 0.12, 0.97]], '#0b0c0b', PART.TRIM, { nu: 4, nv: 3, round: 0.25, lift: 0.006 });
  g.box(-wx * 0.99, 0.8, z1 - 0.62, 0.02, 0.03, 0.8, '#7b5c37', PART.PLATE);
  for (const side of [-1, 1]) {
    g.box(side * (wx * 0.88 + 0.1), 1.2, dash, 0.2, 0.02, 0.02, BLACK, PART.TRIM);
    g.box(side * (wx * 0.88 + 0.18), 1.28, dash, 0.13, 0.15, 0.03, BLACK, PART.GLOSS);
  }
};

const truck = (g: CarBuilder, L: number, wide: number, H: number, sacks = false): void => {
  const W = sacks ? 2.44 : wide;
  const z0 = -L / 2, z1 = L / 2, wx = W / 2, back = z0 + 1.95;
  cab(g, { z0, z1: back, y0: 0.56, y1: 2.62, w: W * 0.95, glass: [1.62, 2.3], door: z0 + 1.35, round: 0.13 });
  // The painted face: a crown over the cab, a bright grille, a striped bumper.
  g.box(0, 2.8, z0 + 0.42, W * 0.94, 0.42, 0.16, '#c21f1a', PART.PLATE, 0.08, 0.96);
  g.box(0, 2.8, z0 + 0.335, W * 0.7, 0.28, 0.02, YELLOW, PART.PLATE, 0.05, 0.96);
  g.decal('front', nose(-wx * 0.62, wx * 0.62, 0.98, 1.44), DARK, PART.TRIM, { nu: 8, nv: 3, round: 0.06 });
  if (near(g)) for (let i = 0; i < 5; i++) chrome(g, nose(-wx * 0.6, wx * 0.6, 1.03 + i * 0.08, 1.055 + i * 0.08), 0.014, 6);
  g.decal('front', nose(-wx * 0.88, wx * 0.88, 1.47, 1.56), '#1d7a4b', PART.PLATE, { nu: 8, nv: 1, lift: 0.01 });
  disc(g, 'front', wx * 0.79, 1.1, 0.115, CHROME, PART.ALLOY, 0.01, 6);
  disc(g, 'front', wx * 0.79, 1.1, 0.098, WHITE, PART.HEAD, 0.018, 6);
  disc(g, 'front', wx * 0.79, 1.34, 0.05, WHITE, [PART.LEFT, PART.RIGHT], 0.014, 4);
  stripes(g, 'front', wx * 0.9, 0.62, 0.86, 10, YELLOW, '#101215');
  if (near(g)) {
    letters(g, 'GOODS', 2.8, { ...SIGN, w: 0.12, h: 0.17, step: 0.2, color: '#b3151a', part: PART.PLATE }, z0 + 0.32);
    // Flowers of paint on the doors.
    for (const [z, y, r, c] of [[z0 + 0.8, 1.22, 0.17, YELLOW], [z0 + 0.8, 1.22, 0.1, '#c21f1a'], [z0 + 0.8, 1.22, 0.045, WHITE]] as const) g.pair('side', [[z - r, y - r], [z + r, y - r], [z + r, y + r], [z - r, y + r]], c, PART.PLATE, { nu: 6, nv: 6, round: 1, lift: 0.01 + (0.2 - r) * 0.06 });
  }
  // The wooden body: boards between posts, each panel painted.
  const b0 = back + 0.12, mid = (b0 + z1) / 2, len = z1 - b0, floor = 1.12, wall = 2.55;
  g.hull({ z0: b0, z1, y0: floor, y1: wall, w: W, round: 0.03, color: '#b4581b', part: PART.PLATE });
  const n = near(g) ? (sacks ? 4 : 6) : 3;
  for (let i = 0; i < n; i++) {
    const a = b0 + 0.07 + (i * (len - 0.1)) / n, b = b0 + 0.02 + ((i + 1) * (len - 0.1)) / n, m = (a + b) / 2;
    g.pair('side', [[a, floor + 0.12], [b, floor + 0.12], [b, floor + 0.58], [a, floor + 0.58]], i % 2 ? '#1f5f8f' : '#1d7a4b', PART.PLATE, { nu: 2, nv: 1, lift: 0.012 });
    g.pair('side', [[a, floor + 0.7], [b, floor + 0.7], [b, wall - 0.12], [a, wall - 0.12]], '#d98a1e', PART.PLATE, { nu: 2, nv: 1, lift: 0.012 });
    if (!near(g)) continue;
    // A diamond in every panel.
    const y = floor + 0.35, h = 0.17, w = (b - a) * 0.3;
    g.pair('side', [[m, y - h], [m + w, y], [m, y + h], [m - w, y]], YELLOW, PART.PLATE, { nu: 1, nv: 1, lift: 0.02 });
    for (const side of [-1, 1]) g.box(side * (wx + 0.015), (floor + wall) / 2, a - 0.045, 0.05, wall - floor, 0.07, '#7a2f12', PART.PLATE);
    g.pair('side', [[a, wall - 0.36], [b, wall - 0.36], [b, wall - 0.33], [a, wall - 0.33]], '#7a3d10', PART.PLATE, { nu: 1, nv: 1, lift: 0.016 });
  }
  // A tarpaulin over the load, roped down.
  if (sacks) stack(g, b0 - 0.5, z1 - 0.02, wall - 0.12, H + 0.04, wx * 0.97, wide / 2);
  else g.hull({ z0: b0 + 0.12, z1: z1 - 0.1, y0: wall - 0.1, y1: H - 0.04, w: W * 0.93, round: 0.3, color: '#33513a', part: PART.PLATE });
  if (near(g) && !sacks) for (let i = 1; i < 6; i++) g.box(0, H - 0.02, b0 + (i * len) / 6, W * 0.72, 0.022, 0.028, '#b9a77c', PART.PLATE);
  // The back, which is what everybody reads.
  g.decal('rear', tail(-wx * 0.9, wx * 0.9, floor + 0.1, wall - 0.1), '#7d1512', PART.PLATE, { nu: 4, nv: 3, lift: 0.008 });
  g.decal('rear', tail(-wx * 0.82, wx * 0.82, 1.78, 2.3), YELLOW, PART.PLATE, { nu: 4, nv: 2, lift: 0.014 });
  stripes(g, 'rear', wx * 0.94, 0.88, 1.08, 12, '#d8d4c8', '#b3151a', 0.01);
  if (near(g)) {
    letters(g, sacks ? 'BLOW HORN' : 'HORN PLEASE', 2.04, { ...SIGN, axis: 'rear', w: 0.11, h: 0.24, step: 0.166, t: 0.021, color: '#b3151a', part: PART.PLATE, lift: 0.024 });
    if (!sacks) letters(g, 'KEEP DISTANCE', 1.55, { ...SIGN, axis: 'rear', w: 0.075, h: 0.14, step: 0.118, t: 0.012, color: '#e9e3d0', part: PART.PLATE, lift: 0.024 });
    if (!sacks) disc(g, 'rear', wx * 0.7, 2.42, 0.075, '#1f5f8f', PART.PLATE, 0.02, 5);
  }
  g.hull({ z0: z1 - 0.3, z1: z1 + 0.01, y0: 0.58, y1: 1.1, w: W * 0.96, round: 0.02, color: '#15171a', part: PART.TRIM });
  stripes(g, 'rear', wx * 0.92, 0.94, 1.07, 12, '#d8d4c8', '#b3151a', 0.012);
  lowLamps(g, wx * 0.72, 0.76);
  plate(g, 'rear', 0.76, '', YELLOW);
  g.box(0, 0.86, mid, W * 0.42, 0.3, len, '#0d0e10', PART.TRIM);
  g.box(0, 0.7, z0 + 1, W * 0.7, 0.3, 1.7, '#0a0b0d', PART.TRIM);
  for (const side of [-1, 1]) g.wheel(side * (wx - 0.16), 0.5, z0 + 1.02, 0.5, 0.28, { side, blur: true, rimSize: 0.58 });
  g.pair('side', [[z0 + 0.36, 0.54], [z0 + 1.68, 0.54], [z0 + 1.6, 1.12], [z0 + 0.44, 1.12]], '#060708', PART.TRIM, { nu: 8, nv: 6, round: 0.45, lift: 0.006 });
  dual(g, wx, z1 - 1.5, 0.5);
  // Fuel tank and tool box between the axles.
  if (near(g)) {
    g.box(-wx * 0.8, 0.78, -0.35, 0.4, 0.42, 0.9, '#8d949b', PART.ALLOY);
    g.box(wx * 0.8, 0.78, -0.35, 0.36, 0.4, 0.7, '#23262a', PART.TRIM);
  }
};

const tipper = (g: CarBuilder, L: number, W: number, H: number): void => {
  const z0 = -L / 2, z1 = L / 2, wx = W / 2, back = z0 + 1.85;
  cab(g, { z0, z1: back, y0: 0.62, y1: 2.72, w: W * 0.96, glass: [1.68, 2.42], door: z0 + 1.35, round: 0.15 });
  g.decal('front', [[wx * 0.66, 1.02], [-wx * 0.66, 1.02], [-wx * 0.74, 1.56], [wx * 0.74, 1.56]], DARK, PART.TRIM, { nu: 10, nv: 4, round: 0.05 });
  if (near(g)) for (let i = 0; i < 4; i++) g.decal('front', nose(-wx * 0.62, wx * 0.62, 1.1 + i * 0.11, 1.13 + i * 0.11), '#5b626a', PART.ALLOY, { nu: 6, nv: 1, lift: 0.014 });
  g.decal('front', nose(-wx * 0.95, wx * 0.95, 0.64, 0.98), PLASTIC, PART.TRIM, { nu: 8, nv: 2, lift: 0.006 });
  g.pair('front', nose(wx * 0.6, wx * 0.92, 0.72, 0.92), '#0b0d10', PART.LENS, { nu: 5, nv: 3, round: 0.15, lift: 0.012 });
  for (const x of near(g) ? [0.68, 0.83] : [0.76]) disc(g, 'front', wx * x, 0.82, 0.075, WHITE, PART.HEAD, 0.022, 5);
  g.pair('front', nose(wx * 0.84, wx * 0.93, 1.06, 1.2), WHITE, [PART.LEFT, PART.RIGHT], { nu: 1, nv: 2, lift: 0.014 });
  plate(g, 'front', 0.76, '', YELLOW);
  // The tub: leaning walls with ribs, a lip over the cab, and a heap of sand.
  const b0 = back + 0.12, len = z1 - b0, mid = (b0 + z1) / 2, lo = 1.16, hi = 2.6;
  const wall = (y: number): number => wx * (0.86 + 0.14 * ((y - lo) / (hi - lo)));
  const a = wall(lo), b = wall(hi);
  g.quad([-a, lo, b0], [-a, lo, z1], [-b, hi, z1], [-b, hi, b0], WHITE, PART.PAINT);
  g.quad([a, lo, z1], [a, lo, b0], [b, hi, b0], [b, hi, z1], WHITE, PART.PAINT);
  g.quad([-a, lo, z1], [a, lo, z1], [b, hi, z1], [-b, hi, z1], WHITE, PART.PAINT);
  g.quad([a, lo, b0], [-a, lo, b0], [-b, hi, b0], [b, hi, b0], WHITE, PART.PAINT);
  const ribs = near(g) ? 6 : 3;
  for (let i = 0; i <= ribs; i++) {
    const z = b0 + 0.06 + (i * (len - 0.12)) / ribs;
    const o = 0.05, w = 0.05;
    // Steel ribs that stand out from the wall.
    for (const e of [-1, 1]) {
      const p = (y: number, d: number, dz: number): [number, number, number] => [e * (wall(y) + d), y, z + dz * e];
      g.quad(p(lo, o, w), p(lo, o, -w), p(hi, o, -w), p(hi, o, w), WHITE, PART.PAINT);
      if (!near(g)) continue;
      g.quad(p(lo, 0, w), p(lo, o, w), p(hi, o, w), p(hi, 0, w), WHITE, PART.PAINT);
      g.quad(p(lo, o, -w), p(lo, 0, -w), p(hi, 0, -w), p(hi, o, -w), WHITE, PART.PAINT);
    }
  }
  g.box(0, hi + 0.02, mid, W * 1.0, 0.09, len, WHITE, PART.PAINT);
  g.box(0, hi + 0.16, b0 - 0.32, W * 0.94, 0.07, 0.8, WHITE, PART.PAINT, 0, 0.96);
  g.box(0, hi + 0.02, b0 + 0.02, W * 0.94, 0.3, 0.06, WHITE, PART.PAINT);
  const heap = (k: number, z: number): [number, number, number][] => [[wx * 0.9 * k, hi + 0.04, z], [wx * 0.62 * k, hi + 0.04 + (H - hi) * 0.62 * k, z], [wx * 0.3 * k, hi + 0.04 + (H - hi) * 0.9 * k, z], [0, hi + 0.02 + (H - hi) * k, z]];
  g.loft([heap(0.02, b0 + 0.12), heap(0.7, b0 + 0.7), heap(1, mid - 0.3), heap(0.9, mid + 0.6), heap(0.55, z1 - 0.5), heap(0.02, z1 - 0.08)], '#a07a48', PART.RUBBER);
  // Tail gate in warning stripes.
  g.hull({ z0: z1 - 0.05, z1: z1 + 0.025, y0: lo + 0.03, y1: hi - 0.06, w: W * 0.85, round: 0.015 });
  stripes(g, 'rear', wx * 0.84, lo + 0.2, lo + 0.5, 8, '#e0b21c', '#a01515', 0.01);
  if (near(g)) {
    letters(g, 'KEEP BACK', 2.18, { ...SIGN, axis: 'rear', w: 0.12, h: 0.22, step: 0.18, t: 0.02, color: '#101215', part: PART.PLATE, lift: 0.014 });
    for (const e of [-1, 1]) g.box(e * wx * 0.78, 0.46, z1 - 0.52, 0.5, 0.5, 0.02, '#0a0b0c', PART.TRIM);
  }
  g.hull({ z0: z1 - 0.35, z1: z1 - 0.02, y0: 0.66, y1: 1.1, w: W * 0.92, round: 0.02, color: '#15171a', part: PART.TRIM });
  lowLamps(g, wx * 0.7, 0.86);
  plate(g, 'rear', 0.86, '', YELLOW);
  g.box(0, 0.92, mid - 0.2, W * 0.42, 0.3, len + 0.3, '#0d0e10', PART.TRIM);
  g.box(0, 0.76, z0 + 1, W * 0.7, 0.3, 1.6, '#0a0b0d', PART.TRIM);
  for (const side of [-1, 1]) g.wheel(side * (wx - 0.16), 0.52, z0 + 1.0, 0.52, 0.29, { side, blur: true, rimSize: 0.58 });
  g.pair('side', [[z0 + 0.32, 0.6], [z0 + 1.68, 0.6], [z0 + 1.6, 1.18], [z0 + 0.4, 1.18]], '#060708', PART.TRIM, { nu: 8, nv: 6, round: 0.45, lift: 0.006 });
  dual(g, wx, z1 - 0.95, 0.52);
  dual(g, wx, z1 - 2.15, 0.52);
};

const citybus = (g: CarBuilder, L: number, W: number, H: number): void => {
  const wx = W / 2, z0 = -L / 2, z1 = L / 2;
  g.hull({ z0, z1, y0: 0.36, y1: H - 0.02, w: W, round: 0.17 });
  // Cream above the waist, the colour of the depot below.
  g.pair('side', [[z0 + 0.16, 1.32], [z1 - 0.16, 1.32], [z1 - 0.16, H - 0.22], [z0 + 0.16, H - 0.22]], CREAM, PART.PLATE, { nu: 14, nv: 3, lift: 0.004 });
  g.pair('side', [[z0 + 0.16, 1.2], [z1 - 0.16, 1.2], [z1 - 0.16, 1.3], [z0 + 0.16, 1.3]], YELLOW, PART.PLATE, { nu: 14, nv: 1, lift: 0.006 });
  g.decal('front', nose(-wx * 0.92, wx * 0.92, 1.2, H - 0.16), CREAM, PART.PLATE, { nu: 14, nv: 6, lift: 0.004, round: 0.05 });
  for (const e of [-1, 1]) g.decal('front', nose(e > 0 ? 0.03 : -wx * 0.86, e > 0 ? wx * 0.86 : -0.03, 1.4, 2.42), GLASS, PART.LENS, { nu: 8, nv: 5, round: 0.06, lift: 0.012 });
  g.decal('front', nose(-wx * 0.62, wx * 0.62, 2.52, 2.8), '#0c0d0f', PART.GLOSS, { nu: 8, nv: 2, lift: 0.012 });
  g.decal('front', nose(-wx * 0.5, wx * 0.5, 0.78, 1.08), DARK, PART.TRIM, { nu: 8, nv: 3, round: 0.08 });
  g.decal('front', nose(-wx * 0.94, wx * 0.94, 0.4, 0.62), '#24272b', PART.TRIM, { nu: 10, nv: 2 });
  disc(g, 'front', wx * 0.76, 0.92, 0.125, CHROME, PART.ALLOY, 0.008, 6);
  disc(g, 'front', wx * 0.76, 0.92, 0.105, WHITE, PART.HEAD, 0.018, 6);
  g.pair('front', nose(wx * 0.88, wx * 0.94, 1.06, 1.18), WHITE, [PART.LEFT, PART.RIGHT], { nu: 1, nv: 1, lift: 0.014 });
  if (near(g)) {
    letters(g, '305 STATION', 2.66, { axis: 'front', w: 0.09, h: 0.16, step: 0.13, t: 0.012, color: '#ffb24a', part: PART.CABIN, lift: 0.02 });
    for (let i = 0; i < 3; i++) chrome(g, nose(-wx * 0.48, wx * 0.48, 0.83 + i * 0.09, 0.855 + i * 0.09), 0.014, 5);
    plate(g, 'front', 0.51, '', YELLOW);
    for (const e of [-1, 1]) {
      g.box(e * (wx + 0.08), 2.5, z0 + 0.02, 0.3, 0.035, 0.035, BLACK, PART.TRIM);
      g.box(e * (wx + 0.18), 2.24, z0 + 0.0, 0.17, 0.46, 0.05, BLACK, PART.GLOSS);
    }
  }
  // Open windows with two bars across and people leaning on them.
  const n = 8, w0 = z0 + 1.55, step = (z1 - 0.35 - w0) / n;
  for (let i = 0; i < n; i++) {
    const a = w0 + i * step, b = a + step - 0.12;
    g.pair('side', [[a, 1.5], [b, 1.5], [b, 2.42], [a, 2.42]], '#ffe0ae', PART.CABIN, { nu: 2, nv: 3, lift: 0.01 });
    if (!near(g)) continue;
    for (const y of [1.68, 1.86]) g.pair('side', [[a, y], [b, y], [b, y + 0.022], [a, y + 0.022]], '#8d9196', PART.TRIM, { nu: 1, nv: 1, lift: 0.02 });
    g.pair('side', [[(a + b) / 2 - 0.012, 1.5], [(a + b) / 2 + 0.012, 1.5], [(a + b) / 2 + 0.012, 2.42], [(a + b) / 2 - 0.012, 2.42]], '#5d4a2a', PART.TRIM, { nu: 1, nv: 2, lift: 0.018 });
    for (const k of i % 3 === 1 ? [0.28] : i % 3 === 2 ? [0.72] : [0.26, 0.74]) {
      const z = a + (b - a) * k;
      g.pair('side', [[z - 0.19, 1.5], [z + 0.19, 1.5], [z + 0.14, 1.8], [z - 0.14, 1.8]], '#0f0d0b', PART.TRIM, { nu: 4, nv: 3, lift: 0.014, round: 0.35 });
      g.pair('side', [[z - 0.09, 1.8], [z + 0.09, 1.8], [z + 0.09, 2.03], [z - 0.09, 2.03]], '#0f0d0b', PART.TRIM, { nu: 4, nv: 4, lift: 0.014, round: 1 });
    }
  }
  // The driver's window, and one open door on the kerb side.
  g.pair('side', [[z0 + 0.35, 1.45], [z0 + 1.35, 1.45], [z0 + 1.35, 2.42], [z0 + 0.35, 2.42]], GLASS, PART.LENS, { nu: 3, nv: 3, lift: 0.01 });
  for (const [a, b] of [[z0 + 0.32, z0 + 1.38], [z1 - 2.7, z1 - 1.6]] as const) {
    g.pair('side', [[a, 0.45], [b, 0.45], [b, 2.46], [a, 2.46]], '#0a0b0d', [PART.TRIM - KERB + 0, PART.TRIM + KERB], { nu: 3, nv: 5, lift: 0.024 });
    g.pair('side', [[a + 0.06, 0.62], [b - 0.06, 0.62], [b - 0.06, 0.68], [a + 0.06, 0.68]], YELLOW, [PART.PLATE - KERB, PART.PLATE + KERB], { nu: 2, nv: 1, lift: 0.03 });
  }
  // The back: window, engine door, a ladder to the roof.
  g.decal('rear', tail(-wx * 0.92, wx * 0.92, 1.3, H - 0.2), CREAM, PART.PLATE, { nu: 10, nv: 4, lift: 0.004, round: 0.05 });
  g.decal('rear', tail(-wx * 0.62, wx * 0.62, 1.62, 2.4), GLASS, PART.LENS, { nu: 8, nv: 4, round: 0.08, lift: 0.012 });
  g.decal('rear', tail(-wx * 0.5, wx * 0.5, 0.7, 1.16), '#1a1c1f', PART.TRIM, { nu: 4, nv: 2, lift: 0.008 });
  g.pair('rear', tail(wx * 0.76, wx * 0.94, 0.74, 1.24), '#240404', PART.LENS, { nu: 2, nv: 4, round: 0.1, lift: 0.008 });
  disc(g, 'rear', wx * 0.85, 1.13, 0.08, WHITE, PART.TAIL, 0.018, 4);
  disc(g, 'rear', wx * 0.85, 0.94, 0.08, WHITE, [PART.LEFT, PART.RIGHT], 0.018, 4);
  g.decal('rear', tail(-wx * 0.94, wx * 0.94, 0.42, 0.64), '#24272b', PART.TRIM, { nu: 8, nv: 2 });
  plate(g, 'rear', 0.53, '', YELLOW);
  if (near(g)) {
    for (const e of [-1, 1]) g.box(wx * 0.74 + e * 0.17, 1.95, z1 + 0.05, 0.03, 1.9, 0.03, SILVER, PART.ALLOY);
    for (let i = 0; i < 6; i++) g.box(wx * 0.74, 1.15 + i * 0.32, z1 + 0.05, 0.34, 0.025, 0.025, SILVER, PART.ALLOY);
    for (const e of [-1, 1]) g.box(e * wx * 0.72, H + 0.05, 0.6, 0.03, 0.03, L * 0.72, SILVER, PART.ALLOY);
    for (let i = 0; i < 9; i++) g.box(0, H + 0.04, 0.6 + (i / 8 - 0.5) * L * 0.72, wx * 1.44, 0.022, 0.03, SILVER, PART.ALLOY);
  }
  for (const z of [z0 + 2.35, z1 - 3.3]) {
    for (const side of [-1, 1]) g.wheel(side * (wx - 0.13), 0.49, z, 0.49, 0.3, { side, blur: true, rimSize: 0.6 });
    g.pair('side', [[z - 0.64, 0.38], [z + 0.64, 0.38], [z + 0.57, 1.08], [z - 0.57, 1.08]], '#050607', PART.TRIM, { nu: 10, nv: 6, lift: 0.006, round: 0.45 });
  }
};

const WORKERS: Partial<Record<VehicleKind, (g: CarBuilder, L: number, W: number, H: number) => void>> = { auto, tempo, truck, tipper, citybus, jeep, sacks: (g, L, W, H) => truck(g, L, W, H, true) };

export const isPassenger = (kind: VehicleKind): kind is Passenger => kind in FINISH;
export const worker = (kind: VehicleKind) => WORKERS[kind];

/** The same few boxes for far away. False when the kind is not one of ours. */
export const distantIndian = (g: CarBuilder, kind: VehicleKind, L: number, W: number, H: number): boolean => {
  const wx = W / 2;
  const slab = (y0: number, y1: number, t0: number, t1: number, w: number, color: string, part: number, top = 1): void =>
    void g.box(0, (y0 + y1) / 2, ((t0 + t1) / 2 - 0.5) * L, w, y1 - y0, (t1 - t0) * L, color, part, 0, top);
  const wheels = (...at: number[]): void => at.forEach((t) => slab(0, 0.55, t - 0.32 / L, t + 0.32 / L, W * 0.97, '#0d0e10', PART.RUBBER));
  let head = 0.7, back = 0.8, lamp = 0.15, single = false;
  if (isPassenger(kind)) {
    const s = SHAPES[kind], belt = s.belt[3]![1] + 0.08, r = s.roof;
    slab(s.y0 + 0.02, belt, 0.003, 0.997, W * 0.97, WHITE, PART.PAINT, 0.97);
    g.cabin = { belt, top: H - 0.12, seat: 0.05 * L };
    slab(belt, H - 0.06, r[0]![0] + 0.02, r[r.length - 1]![0], W * 0.92, GLASS, PART.GLASS, 0.8);
    g.cabin = null;
    slab(H - 0.07, H, r[0]![0] + 0.14, r[r.length - 1]![0] - 0.08, W * 0.74, kind === 'taxi' ? YELLOW : WHITE, kind === 'taxi' ? PART.PLATE : PART.PAINT);
    if (kind === 'trail') {
      slab(H - 0.35, H + 0.01, 0.42, 0.99, W * 0.78, PLASTIC, PART.TRIM);
      slab(0.68, 1.36, 0.99, 1.03, 0.6, '#0d0e10', PART.RUBBER);
      slab(0.5, 0.96, 0.0, 0.33, W * 0.99, PLASTIC, PART.TRIM);
      slab(0.5, 0.96, 0.64, 0.92, W * 0.99, PLASTIC, PART.TRIM);
    }
    if (kind === 'maxi') slab(H, H + 0.24, 0.48, 0.88, W * 0.62, '#2c5b8a', PART.PLATE, 0.9);
    if (kind === 'pickup') {
      slab(belt, belt + 0.28, 0.67, 0.95, W * 0.74, '#9b7a4e', PART.PLATE, 0.9);
      slab(1.67, 1.72, 0.65, 0.66, W * 0.8, '#1a1c1f', PART.TRIM);
    }
    if (kind === 'classic') for (const y of [0, 1]) slab(0.35, 0.46, y ? 1.005 : -0.03, y ? 1.03 : -0.005, W * 0.9, CHROME, PART.ALLOY);
    if (kind === 'cross' || kind === 'midsuv' || kind === 'ladder') slab(s.y0 - 0.01, s.y0 + 0.2, 0.0, 1.0, W * 0.985, PLASTIC, PART.TRIM);
    if (kind === 'cross') slab(0.62, 1.18, 0.99, 1.036, 0.56, WHITE, PART.PAINT);
    if (kind === 'taxi') slab(H, H + 0.08, 0.42, 0.47, 0.34, '#ffe07a', PART.CABIN);
    wheels(s.axleF, s.axleR);
    head = belt - 0.24;
    back = kind === 'ladder' ? 1.2 : belt - 0.13;
  } else if (kind === 'auto') {
    slab(0.3, 0.97, 0.0, 0.3, W * 0.62, WHITE, PART.PAINT, 0.9);
    slab(0.26, 0.96, 0.26, 1, W, WHITE, PART.PAINT);
    slab(0.6, 1.45, 0.24, 0.84, W * 1.003, '#060708', PART.TRIM, 0.97);
    slab(0.96, 1.5, 0.12, 0.3, W * 0.72, GLASS, PART.LENS, 0.86);
    slab(1.4, H, 0.2, 0.98, W * 0.94, YELLOW, PART.PLATE, 0.95);
    slab(0.94, 1.6, 0.8, 0.99, W * 0.94, YELLOW, PART.PLATE);
    wheels(0.12, 0.8);
    [head, back, single] = [0.75, 0.78, true];
  } else if (kind === 'tempo') {
    slab(0.34, H, 0, 0.375, W * 0.97, WHITE, PART.PAINT, 0.93);
    slab(1.08, 1.6, -0.002, 0.3, W * 0.98, GLASS, PART.LENS, 0.97);
    slab(0.55, 1.07, 0.39, 1, W, WHITE, PART.PAINT);
    slab(1.05, 1.32, 0.42, 0.88, W * 0.85, '#8a6a42', PART.PLATE);
    wheels(0.16, 0.81);
    [head, back] = [0.81, 0.62];
  } else if (kind === 'jeep') {
    slab(0.5, 1.0, 0.02, 0.36, W * 0.66, WHITE, PART.PAINT);
    slab(0.84, 0.9, 0.04, 0.34, W, WHITE, PART.PAINT);
    slab(0.46, 0.98, 0.34, 0.95, W * 0.97, WHITE, PART.PAINT);
    slab(0.98, 1.62, 0.35, 0.66, W * 0.8, '#070808', PART.TRIM);
    slab(0.96, H - 0.1, 0.67, 0.95, W * 0.92, '#77704a', PART.PLATE);
    slab(H - 0.22, H, 0.33, 0.96, W * 0.94, '#77704a', PART.PLATE, 0.9);
    slab(0.6, 1.24, 0.96, 0.997, 0.56, '#0d0e10', PART.RUBBER);
    wheels(0.175, 0.797);
    [head, back, lamp] = [0.82, 0.72, 0.13];
  } else if (kind === 'truck' || kind === 'tipper' || kind === 'sacks') {
    const tip = kind === 'tipper', c = tip ? 0.257 : 0.217, wide = W;
    if (kind === 'sacks') W = 2.44;
    slab(0.58, tip ? 2.72 : 2.62, 0, c, W * 0.95, WHITE, PART.PAINT, 0.97);
    slab(1.65, 2.35, -0.002, c * 0.7, W * 0.96, GLASS, PART.LENS, 0.99);
    if (tip) {
      slab(1.16, 2.65, c + 0.015, 1, W * 0.9, WHITE, PART.PAINT, 1.1);
      slab(2.64, H, c + 0.06, 0.97, W * 0.84, '#a07a48', PART.PLATE, 0.45);
      slab(1.36, 1.66, 0.995, 1.004, W * 0.84, '#c9661a', PART.PLATE);
    } else {
      if (kind === 'truck') slab(2.62, 3.0, 0.03, 0.06, W * 0.94, '#c21f1a', PART.PLATE);
      slab(1.12, 2.56, c + 0.013, 1, W, '#b4581b', PART.PLATE);
      if (kind === 'sacks') {
        slab(2.5, 3.3, c - 0.03, 0.99, wide, '#b08f5c', PART.PLATE);
        slab(3.3, H, c, 0.97, wide * 0.96, '#a5834f', PART.PLATE, 0.6);
      } else slab(2.5, H, c + 0.03, 0.985, W * 0.92, '#33513a', PART.PLATE, 0.86);
      slab(1.25, 2.4, 0.995, 1.002, W * 0.9, '#7d1512', PART.PLATE);
      slab(1.78, 2.3, 0.998, 1.004, W * 0.82, YELLOW, PART.PLATE);
    }
    slab(0.45, 1.12, 0.03, 0.99, W * 0.8, '#0d0e10', PART.RUBBER);
    wheels(tip ? 0.14 : 0.113, ...(tip ? [0.7, 0.868] : [0.833]));
    [head, back, lamp] = tip ? [0.82, 0.86, 0.17] : [1.1, 0.76, 0.18];
  } else if (kind === 'citybus') {
    slab(0.36, 1.25, 0, 1, W, WHITE, PART.PAINT);
    slab(1.25, H, 0, 1, W * 0.995, CREAM, PART.PLATE, 0.95);
    slab(1.5, 2.42, 0.05, 0.97, W * 1.005, '#ffe0ae', PART.CABIN);
    slab(1.4, 2.42, -0.002, 0.02, W * 0.86, GLASS, PART.LENS);
    slab(1.62, 2.4, 0.98, 1.002, W * 0.62, GLASS, PART.LENS);
    wheels(0.205, 0.71);
    [head, back, lamp] = [0.92, 1.12, 0.2];
  } else return false;
  for (const s of [-1, 1]) {
    const turn = s < 0 ? PART.LEFT : PART.RIGHT;
    if (!single) g.box(s * wx * 0.74, head, -L / 2, wx * 0.32, lamp, 0.05, WHITE, PART.HEAD);
    g.box(s * wx * 0.74, back, L / 2, wx * 0.34, lamp, 0.05, WHITE, PART.TAIL);
    g.box(s * wx * (single ? 0.5 : 0.9), head, -L / 2 + 0.03, wx * 0.12, lamp, 0.08, WHITE, turn);
    g.box(s * wx * 0.88, back - lamp, L / 2 - 0.01, wx * 0.18, lamp, 0.06, WHITE, turn);
  }
  if (single) g.box(0, head, -L / 2 + 0.01, 0.17, 0.17, 0.05, WHITE, PART.HEAD);
  return true;
};
