import { lerp } from '../core/math';
import type { BufferGeometry } from 'three';
import { PLAYER_CAR, VEHICLES, type VehicleKind } from '../config/vehicles';
import { CarBuilder, KERB, PART, type BodySpec } from './CarBuilder';

const GLASS = '#0b0e12';
const BLACK = '#0a0b0d';
const TRIM = '#15171a';
const CHROME = '#b9bec4';
const WHITE = '#ffffff';

const SEDAN: BodySpec = {
  L: 4.6, W: 1.82, y0: 0.2,
  deck: [[0, 0.62], [0.03, 0.7], [0.1, 0.8], [0.28, 0.92], [0.34, 0.95], [0.8, 1.0], [0.96, 1.0], [1, 0.93]],
  belt: [[0, 0.56], [0.03, 0.62], [0.1, 0.7], [0.3, 0.84], [0.6, 0.89], [0.85, 0.93], [0.97, 0.92], [1, 0.86]],
  plan: [[0, 0.72], [0.02, 0.85], [0.07, 0.94], [0.18, 0.985], [0.45, 1], [0.75, 0.99], [0.92, 0.95], [0.98, 0.87], [1, 0.8]],
  roof: [[0.285, 0.9], [0.33, 1.02], [0.41, 1.28], [0.47, 1.39], [0.55, 1.42], [0.66, 1.41], [0.74, 1.34], [0.83, 1.13], [0.885, 0.98]],
  roofW: 0.66, baseW: 0.94, axleF: 0.195, axleR: 0.8, wheelR: 0.325, flare: 0.014, crease: 0.012,
};
const HATCH: BodySpec = {
  ...SEDAN, L: 3.9, W: 1.74,
  deck: [[0, 0.66], [0.04, 0.76], [0.12, 0.87], [0.27, 0.98], [0.34, 1.0], [0.9, 1.0], [1, 0.95]],
  belt: [[0, 0.6], [0.04, 0.68], [0.12, 0.76], [0.3, 0.88], [0.7, 0.94], [0.95, 0.97], [1, 0.92]],
  plan: [[0, 0.74], [0.03, 0.88], [0.09, 0.96], [0.25, 1], [0.7, 1], [0.92, 0.95], [0.98, 0.88], [1, 0.84]],
  roof: [[0.25, 0.95], [0.3, 1.06], [0.39, 1.32], [0.46, 1.45], [0.55, 1.48], [0.8, 1.45], [0.9, 1.38], [0.955, 1.2], [0.985, 1.0]],
  roofW: 0.7, axleF: 0.2, axleR: 0.815, wheelR: 0.31,
};
const SUV: BodySpec = {
  ...SEDAN, L: 4.7, W: 1.94, y0: 0.27,
  deck: [[0, 0.84], [0.03, 0.96], [0.1, 1.06], [0.27, 1.13], [0.34, 1.15], [0.9, 1.15], [1, 1.1]],
  belt: [[0, 0.76], [0.03, 0.88], [0.1, 0.96], [0.3, 1.04], [0.7, 1.08], [0.95, 1.1], [1, 1.06]],
  plan: [[0, 0.8], [0.02, 0.9], [0.07, 0.96], [0.2, 1], [0.75, 1], [0.93, 0.96], [0.985, 0.9], [1, 0.86]],
  roof: [[0.255, 1.1], [0.3, 1.24], [0.375, 1.52], [0.43, 1.68], [0.52, 1.74], [0.8, 1.71], [0.89, 1.64], [0.945, 1.42], [0.98, 1.16]],
  roofW: 0.73, axleF: 0.195, axleR: 0.8, wheelR: 0.375, flare: 0.02, crease: 0.014,
};
/** The player's car: long bonnet, cabin pushed back, wide hips, clipped tail. */
const HERO: BodySpec = {
  L: PLAYER_CAR.halfL * 2, W: PLAYER_CAR.halfW * 2, y0: 0.15,
  deck: [[0, 0.5], [0.03, 0.575], [0.1, 0.66], [0.25, 0.79], [0.36, 0.84], [0.7, 0.95], [0.88, 0.955], [0.955, 0.985], [0.985, 0.995], [1, 0.94]],
  belt: [[0, 0.46], [0.03, 0.53], [0.09, 0.64], [0.19, 0.77], [0.32, 0.775], [0.5, 0.79], [0.66, 0.86], [0.8, 0.915], [0.93, 0.9], [1, 0.84]],
  plan: [[0, 0.7], [0.015, 0.83], [0.06, 0.93], [0.18, 0.985], [0.36, 0.955], [0.52, 0.945], [0.68, 0.98], [0.8, 1], [0.92, 0.975], [0.98, 0.915], [1, 0.87]],
  roof: [[0.31, 0.79], [0.35, 0.87], [0.45, 1.09], [0.52, 1.2], [0.59, 1.235], [0.67, 1.215], [0.76, 1.12], [0.86, 0.995], [0.92, 0.93]],
  roofW: 0.58, baseW: 0.89,
  axleF: 0.5 - PLAYER_CAR.wheelBase / 2 / (PLAYER_CAR.halfL * 2), axleR: 0.5 + PLAYER_CAR.wheelBase / 2 / (PLAYER_CAR.halfL * 2),
  wheelR: PLAYER_CAR.wheelR, flare: 0.02, crease: 0.016,
};

/** Nose points to -z. detail 1 for cars nearby, 0 for the far distance. */
export const trafficGeometry = (kind: VehicleKind, detail: number): BufferGeometry => {
  const g = new CarBuilder(detail);
  const spec = VEHICLES.find((v) => v.kind === kind)!;
  const L = spec.halfL * 2, W = spec.halfW * 2, H = spec.height;
  if (kind === 'semi') semi(g, L, W, H);
  else if (kind === 'bus') bus(g, L, W, H);
  else if (kind === 'van') van(g, L, W, H);
  else {
    const base = kind === 'hatch' ? HATCH : kind === 'suv' ? SUV : SEDAN;
    car(g, { ...base, L, W }, kind);
  }
  return g.build();
};

/**
 * A vehicle some pixels wide: the right outline, colours and lamps in a dozen boxes. With thirty cars in
 * sight most of them are this far off, and small triangles cost a phone more than large ones.
 */
export const distantGeometry = (kind: VehicleKind): BufferGeometry => {
  const g = new CarBuilder(0);
  const spec = VEHICLES.find((v) => v.kind === kind)!;
  const L = spec.halfL * 2, W = spec.halfW * 2, H = spec.height, wx = spec.halfW;
  /** From y0 to y1 and from the nose, 0, to the tail, 1. */
  const slab = (y0: number, y1: number, t0: number, t1: number, w: number, color: string, part: number, top = 1): void =>
    void g.box(0, (y0 + y1) / 2, ((t0 + t1) / 2 - 0.5) * L, w, y1 - y0, (t1 - t0) * L, color, part, 0, top);
  let head = 0.7, tail = kind === 'suv' ? 0.92 : 0.76, lamp = 0.14;
  if (kind === 'semi') {
    slab(0.5, 3.4, 0, 0.145, W * 0.97, WHITE, PART.PAINT, 0.94);
    slab(1.8, 2.7, -0.002, 0.09, W * 0.985, GLASS, PART.GLASS);
    slab(1.12, H, 0.19, 1, W, '#c4c7c9', PART.PLATE);
    slab(0.25, 1.12, 0.03, 0.99, W * 0.86, '#0d0e10', PART.RUBBER);
    [head, tail, lamp] = [0.84, 0.86, 0.2];
  } else if (kind === 'bus') {
    slab(0.34, H - 0.04, 0, 1, W, WHITE, PART.PAINT, 0.97);
    slab(1.38, 2.42, 0.05, 0.96, W * 1.006, '#ffe0ae', PART.CABIN);
    slab(1.2, 2.5, -0.002, 0.02, W * 0.86, GLASS, PART.GLASS);
    slab(0, 0.9, 0.16, 0.25, W * 0.99, '#0d0e10', PART.RUBBER);
    slab(0, 0.9, 0.71, 0.8, W * 0.99, '#0d0e10', PART.RUBBER);
    [head, tail, lamp] = [0.77, 1.3, 0.2];
  } else {
    const van = kind === 'van', tall = kind === 'suv' || van;
    const belt = van ? 1.2 : tall ? 1.1 : kind === 'hatch' ? 0.98 : 0.94;
    const cabin = van ? [0.14, 1] : kind === 'sedan' || kind === 'police' ? [0.3, 0.9] : [0.28, 0.99];
    slab(tall ? 0.3 : 0.22, belt, 0.003, 0.997, W * 0.97, WHITE, PART.PAINT, 0.97);
    g.cabin = { belt, top: H - 0.12, seat: ((van ? 0.36 : 0.555) - 0.5) * L - 0.06, closed: van };
    slab(belt, H - 0.06, cabin[0]!, van ? 0.4 : cabin[1]!, W * 0.9, GLASS, PART.GLASS, 0.78);
    g.cabin = null;
    if (van) slab(belt, H, 0.3, 1, W * 0.93, WHITE, PART.PAINT, 0.94);
    else slab(H - 0.07, H, cabin[0]! + 0.12, cabin[1]! - 0.1, W * 0.7, WHITE, PART.PAINT);
    for (const t of [0.195, 0.8]) slab(0, 0.62, t - 0.07, t + 0.07, W * 0.975, '#0d0e10', PART.RUBBER);
    if (kind === 'police') for (const s of [-1, 1]) g.box(s * 0.31, H + 0.08, 0.3, 0.46, 0.12, 0.22, WHITE, s < 0 ? PART.RED : PART.BLUE);
    if (van) tail = 1;
  }
  for (const s of [-1, 1]) {
    const turn = s < 0 ? PART.LEFT : PART.RIGHT;
    g.box(s * wx * 0.74, head, -L / 2, wx * 0.34, lamp, 0.05, WHITE, PART.HEAD);
    g.box(s * wx * 0.7, tail, L / 2, wx * 0.42, lamp, 0.05, WHITE, PART.TAIL);
    g.box(s * wx * 0.9, head, -L / 2 + 0.03, wx * 0.14, lamp, 0.08, WHITE, turn);
    g.box(s * wx * 0.9, tail - lamp, L / 2 - 0.01, wx * 0.18, lamp, 0.06, WHITE, turn);
  }
  return g.build();
};

const near = (g: CarBuilder): boolean => g.detail > 0.5;

const wheels = (g: CarBuilder, s: { L: number; W: number; axleF: number; axleR: number; wheelR: number }, w = 0.225): void => {
  for (const t of [s.axleF, s.axleR]) {
    for (const side of [-1, 1]) g.wheel(side * (s.W / 2 - w / 2 - 0.02), s.wheelR, (t - 0.5) * s.L, s.wheelR, w, { side, blur: true });
  }
};

/** Letters for number plates and signs, as strokes in a box from 0 to 1: x0, y0, x1, y1. */
const GLYPHS: Record<string, [number, number, number, number][]> = {
  4: [[0.75, 0, 0.75, 1], [0.75, 1, 0, 0.35], [0, 0.35, 1, 0.35]],
  7: [[0, 1, 1, 1], [1, 1, 0.35, 0]],
  N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]],
  T: [[0, 1, 1, 1], [0.5, 1, 0.5, 0]],
  W: [[0, 1, 0.22, 0], [0.22, 0, 0.5, 0.75], [0.5, 0.75, 0.78, 0], [0.78, 0, 1, 1]],
  O: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]],
  V: [[0, 1, 0.5, 0], [0.5, 0, 1, 1]],
  E: [[0, 0, 0, 1], [0, 1, 1, 1], [0, 0.5, 0.85, 0.5], [0, 0, 1, 0]],
  R: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0.5], [1, 0.5, 0, 0.5], [0.4, 0.5, 1, 0]],
  D: [[0, 0, 0, 1], [0, 1, 0.75, 1], [0.75, 1, 1, 0.75], [1, 0.75, 1, 0.25], [1, 0.25, 0.75, 0], [0.75, 0, 0, 0]],
};

interface Type { axis: 'front' | 'rear'; w: number; h: number; step: number; t: number; color: string; part: number; lift: number }
const PLATE_TYPE: Type = { axis: 'rear', w: 0.037, h: 0.062, step: 0.065, t: 0.0058, color: '#101215', part: PART.TRIM, lift: 0.015 };
const ROUTE_TYPE: Type = { axis: 'front', w: 0.105, h: 0.17, step: 0.158, t: 0.013, color: '#ffb24a', part: PART.CABIN, lift: 0.016 };

const letters = (g: CarBuilder, text: string, y: number, o: Type = PLATE_TYPE): void => {
  const { w, h, step, t } = o;
  // Who looks at the nose sees x run the other way.
  const m = o.axis === 'rear' ? 1 : -1;
  [...text].forEach((ch, i) => {
    const x0 = (i - (text.length - 1) / 2) * step - w / 2;
    for (const [ax, ay, bx, by] of GLYPHS[ch] ?? []) {
      const a = [m * (x0 + ax * w), y - h / 2 + ay * h] as const, b = [m * (x0 + bx * w), y - h / 2 + by * h] as const;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = ((b[0] - a[0]) / len) * t, dy = ((b[1] - a[1]) / len) * t;
      const p = dx * m, q = dy * m;
      // Each stroke reaches a little past its ends, so corners close.
      g.decal(o.axis, [[a[0] - dx + q, a[1] - dy - p], [b[0] + dx + q, b[1] + dy - p], [b[0] + dx - q, b[1] + dy + p], [a[0] - dx - q, a[1] - dy + p]], o.color, o.part, { lift: o.lift, nu: 1, nv: 1 });
    }
  });
};

const plate = (g: CarBuilder, axis: 'front' | 'rear', y: number, text = ''): void => {
  const q = (w: number, h: number): [[number, number], [number, number], [number, number], [number, number]] => {
    const s = axis === 'rear' ? 1 : -1;
    return [[-w * s, y - h], [w * s, y - h], [w * s, y + h], [-w * s, y + h]];
  };
  g.decal(axis, q(0.28, 0.075), BLACK, PART.TRIM, { lift: 0.006, nu: 2, nv: 1 });
  g.decal(axis, q(0.26, 0.058), '#d9dad4', PART.PLATE, { lift: 0.012, nu: 2, nv: 1 });
  if (!near(g)) return;
  if (text) {
    letters(g, text, y);
    return;
  }
  // Dark strokes where the characters sit.
  const s = axis === 'rear' ? 1 : -1;
  for (const [i, w] of [0.022, 0.03, 0.024, 0.03, 0.02, 0.03, 0.026].entries()) {
    const x = s * (-0.2 + i * 0.066);
    g.decal(axis, [[x - w * s * 0.5, y - 0.032], [x + w * s * 0.5, y - 0.032], [x + w * s * 0.5, y + 0.032], [x - w * s * 0.5, y + 0.032]], '#17191c', PART.TRIM, { lift: 0.015, nu: 1, nv: 1 });
  }
};

/** Everything a saloon, hatchback and SUV share. Heights follow the shoulder line. */
const car = (g: CarBuilder, s: BodySpec, kind: VehicleKind): void => {
  const { L, W } = s;
  const Z = (t: number): number => (t - 0.5) * L;
  const suv = kind === 'suv', hatch = kind === 'hatch';
  const tall = suv ? 1.74 : hatch ? 1.48 : 1.42;
  const belt = suv ? 1.13 : hatch ? 0.99 : 0.945;
  const top = tall - (suv ? 0.13 : 0.115);
  g.body(s);
  // Glass: windscreen and rear from above, sides from the flank. A black band frames each pane.
  const wx = W / 2;
  g.cabin = { belt: belt + 0.03, top: top - 0.03, seat: Z(0.555) - 0.06 };
  const scr = hatch ? [0.275, 0.425] : suv ? [0.28, 0.41] : [0.305, 0.45];
  g.decal('top', [[-wx * 0.6, Z(scr[1]!)], [wx * 0.6, Z(scr[1]!)], [wx * 0.8, Z(scr[0]!)], [-wx * 0.8, Z(scr[0]!)]], GLASS, PART.GLASS, { nu: 10, nv: 6 });
  if (hatch || suv) {
    const y1 = tall - (suv ? 0.14 : 0.13), y0 = belt + (suv ? 0.08 : 0.07);
    g.decal('rear', [[-wx * 0.74, y0], [wx * 0.74, y0], [wx * 0.6, y1], [-wx * 0.6, y1]], GLASS, PART.GLASS, { nu: 8, nv: 6, round: 0.12, clear: true });
    g.decal('rear', [[-0.17, y1 - 0.05], [0.17, y1 - 0.05], [0.17, y1 - 0.028], [-0.17, y1 - 0.028]], WHITE, PART.TAIL, { nu: 3, nv: 1, lift: 0.022 });
  } else {
    g.decal('top', [[-wx * 0.78, Z(0.865)], [wx * 0.78, Z(0.865)], [wx * 0.6, Z(0.74)], [-wx * 0.6, Z(0.74)]], GLASS, PART.GLASS, { nu: 10, nv: 6 });
  }
  const a = hatch ? 0.335 : suv ? 0.33 : 0.36;
  const b = 0.555;
  const c = hatch ? 0.8 : suv ? 0.76 : 0.735;
  const d = hatch ? 0.89 : suv ? 0.89 : 0.81;
  g.pair('side', [[Z(a), belt], [Z(d), belt + 0.02], [Z(c), top], [Z(a + 0.105), top]], BLACK, PART.GLOSS, { nu: 14, nv: 4, lift: 0.003 });
  g.pair('side', [[Z(a) + 0.09, belt + 0.03], [Z(b) - 0.03, belt + 0.035], [Z(b) - 0.03, top - 0.03], [Z(a + 0.105) + 0.05, top - 0.03]], GLASS, PART.GLASS, { nu: 6, nv: 3, lift: 0.007 });
  g.pair('side', [[Z(b) + 0.03, belt + 0.035], [Z(d) - 0.16, belt + 0.05], [Z(c) - 0.06, top - 0.03], [Z(b) + 0.03, top - 0.03]], GLASS, PART.GLASS, { nu: 6, nv: 3, lift: 0.007 });
  g.cabin = null;

  const yl = suv ? 0.84 : hatch ? 0.72 : 0.66;
  const yt = suv ? 0.83 : hatch ? 0.7 : 0.66;
  // Headlights sweep back round the corner.
  g.pair('front', [[wx * 0.93, yl + 0.02], [wx * 0.42, yl - 0.02], [wx * 0.45, yl + 0.075], [wx * 0.93, yl + 0.13]], '#0d0f12', PART.LENS, { nu: 8, nv: 3, round: 0.25, lift: 0.004 });
  g.pair('front', [[wx * 0.72, yl + 0.012], [wx * 0.56, yl + 0.002], [wx * 0.56, yl + 0.065], [wx * 0.72, yl + 0.08]], WHITE, PART.HEAD, { nu: 4, nv: 4, round: 0.9, lift: 0.012 });
  g.pair('front', [[wx * 0.9, yl + 0.1], [wx * 0.45, yl + 0.058], [wx * 0.45, yl + 0.072], [wx * 0.9, yl + 0.118]], WHITE, PART.HEAD, { nu: 6, nv: 1, lift: 0.014 });
  // Grille and lower intake.
  g.decal('front', [[wx * 0.4, yl - 0.05], [-wx * 0.4, yl - 0.05], [-wx * 0.45, yl + 0.07], [wx * 0.45, yl + 0.07]], '#0b0c0e', PART.TRIM, { nu: 6, nv: 2, round: 0.1 });
  if (near(g)) {
    for (let i = 0; i < 4; i++) {
      const y = yl - 0.03 + i * 0.026;
      g.decal('front', [[wx * 0.39, y], [-wx * 0.39, y], [-wx * 0.39, y + 0.007], [wx * 0.39, y + 0.007]], '#777d84', PART.ALLOY, { nu: 6, nv: 1, lift: 0.01 });
    }
  }
  g.decal('front', [[wx * 0.72, 0.29], [-wx * 0.72, 0.29], [-wx * 0.62, 0.43], [wx * 0.62, 0.43]], '#0b0c0e', PART.TRIM, { nu: 6, nv: 2, round: 0.15 });
  plate(g, 'front', 0.49);

  // Tail lamps: dark red housing, two bright bars inside, indicator below.
  // They end just past the corner of the tail. Any wider and they would run along the flank.
  const rx1 = s.plan[s.plan.length - 1]![1] + 0.045;
  const rx0 = hatch || suv ? rx1 - 0.3 : 0.38;
  const lh = hatch || suv ? 0.19 : 0.15;
  g.pair('rear', [[wx * rx0, yt - 0.02], [wx * rx1, yt], [wx * rx1, yt + lh], [wx * (rx0 + 0.03), yt + lh - 0.01]], '#3a0605', PART.LENS, { nu: 9, nv: 5, round: 0.18, lift: 0.004 });
  g.pair('rear', [[wx * (rx0 + 0.05), yt + lh * 0.62], [wx * (rx1 - 0.015), yt + lh * 0.68], [wx * (rx1 - 0.015), yt + lh * 0.88], [wx * (rx0 + 0.06), yt + lh * 0.8]], WHITE, PART.TAIL, { nu: 5, nv: 1, lift: 0.012 });
  g.pair('rear', [[wx * (rx1 - 0.1), yt + 0.02], [wx * (rx1 - 0.015), yt + 0.025], [wx * (rx1 - 0.015), yt + lh * 0.7], [wx * (rx1 - 0.1), yt + lh * 0.66]], WHITE, PART.TAIL, { nu: 2, nv: 2, lift: 0.012 });
  g.pair('rear', [[wx * (rx0 + 0.05), yt + 0.012], [wx * (rx1 - 0.12), yt + 0.018], [wx * (rx1 - 0.12), yt + lh * 0.4], [wx * (rx0 + 0.05), yt + lh * 0.36]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 3, nv: 1, lift: 0.012 });
  // Bumper: dark valance, reflectors, exhaust.
  const yb = s.y0 + 0.08;
  g.decal('rear', [[-wx * 0.76, yb], [wx * 0.76, yb], [wx * 0.7, yb + 0.13], [-wx * 0.7, yb + 0.13]], TRIM, PART.TRIM, { nu: 8, nv: 2, round: 0.1 });
  g.pair('rear', [[wx * 0.5, yb + 0.155], [wx * 0.74, yb + 0.16], [wx * 0.74, yb + 0.185], [wx * 0.5, yb + 0.18]], '#5a0b08', PART.LENS, { nu: 3, nv: 1 });
  plate(g, 'rear', suv ? 0.74 : hatch ? 0.63 : 0.6);
  if (near(g)) {
    g.tube(-wx * 0.55, 0.27, L / 2 - 0.2, L / 2 + 0.03, 0.036, CHROME, PART.ALLOY, '#050505');
    gaps(g, Z, s, belt, kind);
    mirrors(g, wx, Z(a) + 0.18, belt + 0.03);
  }
  if (kind === 'police') {
    // White doors on a dark body, and the light bar.
    g.pair('side', [[Z(0.37), 0.36], [Z(0.7), 0.36], [Z(0.7), 0.9], [Z(0.37), 0.88]], '#e9ebec', PART.PLATE, { nu: 10, nv: 11, lift: 0.006 });
    g.pair('side', [[Z(0.29), 0.56], [Z(0.705), 0.56], [Z(0.705), 0.63], [Z(0.29), 0.63]], '#1f4fd0', PART.GLOSS, { nu: 10, nv: 2, lift: 0.013 });
    g.box(0, tall + 0.04, Z(0.57), 1.12, 0.05, 0.26, BLACK, PART.TRIM);
    g.box(-0.31, tall + 0.1, Z(0.57), 0.46, 0.09, 0.22, WHITE, PART.RED, 0, 0.85);
    g.box(0.31, tall + 0.1, Z(0.57), 0.46, 0.09, 0.22, WHITE, PART.BLUE, 0, 0.85);
  }
  if (suv && near(g)) for (const side of [-1, 1]) g.rail(side * wx * 0.6, Z(0.45), Z(0.85), 0.04, 0.045, '#24272b', PART.TRIM);
  wheels(g, s);
};

/** Shut lines, handles and the sill: small, but without them a body looks like a toy. */
const gaps = (g: CarBuilder, Z: (t: number) => number, s: BodySpec, belt: number, kind: VehicleKind | 'hero'): void => {
  const v = (z: number, y0: number, y1: number, lean = 0): void =>
    void g.pair('side', [[z - 0.006, y0], [z + 0.006, y0], [z + 0.006 + lean, y1], [z - 0.006 + lean, y1]], '#050506', PART.TRIM, { nu: 1, nv: 8, lift: 0.002, clear: true });
  const lo = s.y0 + 0.13;
  const doors = kind === 'hero' ? [0.375, 0.66] : [0.355, 0.555, 0.735];
  for (const [i, t] of doors.entries()) v(Z(t), lo, belt - 0.02, kind === 'hero' && i === 1 ? 0.08 : 0);
  g.pair('side', [[Z(doors[0]!), lo - 0.006], [Z(doors[doors.length - 1]!), lo - 0.006], [Z(doors[doors.length - 1]!), lo + 0.006], [Z(doors[0]!), lo + 0.006]], '#050506', PART.TRIM, { nu: 8, nv: 1, lift: 0.002 });
  for (const t of kind === 'hero' ? [0.61] : [0.51, 0.69]) {
    const y = belt - (kind === 'hero' ? 0.1 : 0.12);
    g.pair('side', [[Z(t) - 0.09, y], [Z(t) + 0.09, y + 0.004], [Z(t) + 0.09, y + 0.034], [Z(t) - 0.09, y + 0.03]], CHROME, PART.ALLOY, { nu: 2, nv: 1, lift: 0.018 });
  }
  // Sill trim.
  g.pair('side', [[Z(s.axleF) + 0.45, s.y0 + 0.02], [Z(s.axleR) - 0.45, s.y0 + 0.02], [Z(s.axleR) - 0.45, s.y0 + 0.1], [Z(s.axleF) + 0.45, s.y0 + 0.1]], TRIM, PART.TRIM, { nu: 8, nv: 1, lift: 0.006 });
  // Bonnet edge.
  const wx = s.W / 2;
  g.pair('top', [[wx * 0.74, Z(0.3)], [wx * 0.752, Z(0.3)], [wx * 0.70, Z(0.055)], [wx * 0.688, Z(0.055)]], '#050506', PART.TRIM, { nu: 1, nv: 8, lift: 0.002 });
};

const mirrors = (g: CarBuilder, wx: number, z: number, y: number): void => {
  for (const s of [-1, 1]) {
    g.box(s * (wx * 0.93 + 0.01), y + 0.005, z + 0.005, 0.14, 0.026, 0.06, BLACK, PART.TRIM);
    g.pod(s * (wx * 0.93 + 0.125), y + 0.045, z, 0.185, 0.115, 0.17, WHITE, PART.PAINT, '#2a3038', PART.GLASS);
  }
};

const van = (g: CarBuilder, L: number, W: number, H: number): void => {
  const s: BodySpec = {
    L, W, y0: 0.26,
    deck: [[0, 0.9], [0.02, 1.0], [0.08, 1.12], [0.16, 1.22], [0.3, 1.25], [1, 1.25]],
    belt: [[0, 0.8], [0.03, 0.92], [0.1, 1.06], [0.2, 1.16], [1, 1.2]],
    plan: [[0, 0.8], [0.02, 0.9], [0.06, 0.965], [0.14, 1], [0.95, 1], [0.99, 0.97], [1, 0.94]],
    roof: [[0.1, 1.12], [0.14, 1.32], [0.2, 1.66], [0.26, 1.96], [0.32, H - 0.03], [0.5, H], [0.95, H - 0.01], [0.985, H - 0.06], [1, H - 0.2]],
    roofW: 0.86, baseW: 0.985, axleF: 0.17, axleR: 0.79, wheelR: 0.35, flare: 0.006, crease: 0.004,
  };
  const Z = (t: number): number => (t - 0.5) * L;
  const wx = W / 2;
  g.body(s);
  g.cabin = { belt: 1.22, top: 1.84, seat: Z(0.36) - 0.06, closed: true };
  g.decal('top', [[-wx * 0.78, Z(0.27)], [wx * 0.78, Z(0.27)], [wx * 0.88, Z(0.13)], [-wx * 0.88, Z(0.13)]], GLASS, PART.GLASS, { nu: 8, nv: 6 });
  g.pair('side', [[Z(0.175), 1.22], [Z(0.37), 1.22], [Z(0.37), 1.84], [Z(0.265), 1.84]], GLASS, PART.GLASS, { nu: 6, nv: 4, round: 0.06 });
  g.cabin = null;
  g.pair('front', [[wx * 0.94, 0.82], [wx * 0.55, 0.78], [wx * 0.58, 0.96], [wx * 0.94, 1.04]], '#0d0f12', PART.LENS, { nu: 5, nv: 3, round: 0.2 });
  g.pair('front', [[wx * 0.86, 0.85], [wx * 0.64, 0.83], [wx * 0.64, 0.93], [wx * 0.86, 0.96]], WHITE, PART.HEAD, { nu: 3, nv: 3, round: 0.8, lift: 0.012 });
  g.decal('front', [[wx * 0.52, 0.56], [-wx * 0.52, 0.56], [-wx * 0.52, 0.79], [wx * 0.52, 0.79]], '#0c0d0f', PART.TRIM, { nu: 8, nv: 3, round: 0.1 });
  g.decal('front', [[wx * 0.9, 0.3], [-wx * 0.9, 0.3], [-wx * 0.86, 0.52], [wx * 0.86, 0.52]], TRIM, PART.TRIM, { nu: 6, nv: 2 });
  plate(g, 'front', 0.46);
  // Rear: two doors with windows, tall lamps on the corners.
  g.pair('rear', [[0.07, 1.24], [wx * 0.72, 1.24], [wx * 0.7, 1.78], [0.07, 1.78]], GLASS, PART.GLASS, { nu: 3, nv: 3, round: 0.08 });
  g.decal('rear', [[-0.007, 0.5], [0.007, 0.5], [0.007, 1.95], [-0.007, 1.95]], '#050506', PART.TRIM, { nu: 1, nv: 5 });
  g.pair('rear', [[wx * 0.79, 0.64], [wx * 0.95, 0.64], [wx * 0.95, 1.14], [wx * 0.79, 1.14]], '#3a0605', PART.LENS, { nu: 2, nv: 5, round: 0.1 });
  g.pair('rear', [[wx * 0.81, 0.88], [wx * 0.93, 0.88], [wx * 0.93, 1.11], [wx * 0.81, 1.11]], WHITE, PART.TAIL, { nu: 1, nv: 2, lift: 0.012 });
  g.pair('rear', [[wx * 0.81, 0.74], [wx * 0.93, 0.74], [wx * 0.93, 0.85], [wx * 0.81, 0.85]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 1, nv: 1, lift: 0.012 });
  g.decal('rear', [[-wx * 0.94, 0.32], [wx * 0.94, 0.32], [wx * 0.94, 0.5], [-wx * 0.94, 0.5]], TRIM, PART.TRIM, { nu: 6, nv: 2 });
  plate(g, 'rear', 0.66);
  if (near(g)) {
    for (const t of [0.175, 0.375, 0.62]) g.pair('side', [[Z(t) - 0.006, 0.42], [Z(t) + 0.006, 0.42], [Z(t) + 0.006, t < 0.2 ? 1.16 : 1.95], [Z(t) - 0.006, t < 0.2 ? 1.16 : 1.95]], '#050506', PART.TRIM, { nu: 1, nv: 8, lift: 0.002 });
    g.pair('side', [[Z(0.38), 1.17], [Z(0.98), 1.17], [Z(0.98), 1.195], [Z(0.38), 1.195]], '#050506', PART.TRIM, { nu: 10, nv: 1, lift: 0.002 });
    g.pair('side', [[Z(0.28), 0.36], [Z(0.68), 0.36], [Z(0.68), 0.5], [Z(0.28), 0.5]], TRIM, PART.TRIM, { nu: 6, nv: 1, lift: 0.01 });
    mirrors(g, wx * 1.02, Z(0.2), 1.3);
  }
  wheels(g, s);
};

const bus = (g: CarBuilder, L: number, W: number, H: number): void => {
  const wx = W / 2, z0 = -L / 2, z1 = L / 2;
  g.hull({ z0, z1, y0: 0.32, y1: H - 0.02, w: W, round: 0.2 });
  // One black glass face from the bumper to the route sign, as on any city bus.
  g.decal('front', [[wx * 0.9, 1.0], [-wx * 0.9, 1.0], [-wx * 0.88, 2.96], [wx * 0.88, 2.96]], BLACK, PART.GLOSS, { nu: 16, nv: 8, round: 0.06 });
  g.decal('front', [[wx * 0.85, 1.12], [-wx * 0.85, 1.12], [-wx * 0.83, 2.52], [wx * 0.83, 2.52]], GLASS, PART.GLASS, { nu: 16, nv: 6, round: 0.04, lift: 0.01 });
  g.decal('front', [[wx * 0.94, 0.36], [-wx * 0.94, 0.36], [-wx * 0.94, 0.6], [wx * 0.94, 0.6]], '#24272b', PART.TRIM, { nu: 12, nv: 2 });
  g.pair('front', [[wx * 0.93, 0.68], [wx * 0.46, 0.68], [wx * 0.5, 0.94], [wx * 0.93, 0.94]], '#0d0f12', PART.LENS, { nu: 6, nv: 3, round: 0.2 });
  if (near(g)) {
    letters(g, '47 DOWNTOWN', 2.74, ROUTE_TYPE);
    plate(g, 'front', 0.48);
    // Wipers at rest, the seam between the two panes, and mirrors that hang down in front.
    for (const s of [-1, 1]) g.decal('front', [[s * wx * 0.4 + 0.36, 1.15], [s * wx * 0.4 - 0.36, 1.2], [s * wx * 0.4 - 0.36, 1.225], [s * wx * 0.4 + 0.36, 1.18]], BLACK, PART.TRIM, { nu: 4, nv: 1, lift: 0.022 });
    g.decal('front', [[0.012, 1.12], [-0.012, 1.12], [-0.012, 2.52], [0.012, 2.52]], BLACK, PART.TRIM, { nu: 1, nv: 3, lift: 0.014 });
    for (const s of [-1, 1]) {
      g.box(s * (wx + 0.06), 2.78, z0 - 0.04, 0.34, 0.05, 0.07, BLACK, PART.TRIM);
      g.box(s * (wx + 0.2), 2.5, z0 - 0.07, 0.2, 0.52, 0.1, BLACK, PART.GLOSS);
    }
  }
  g.pair('side', [[z0 + 0.5, 1.3], [z1 - 0.35, 1.3], [z1 - 0.35, 2.5], [z0 + 0.5, 2.5]], BLACK, PART.GLOSS, { nu: 12, nv: 3 });
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = z0 + 0.6 + (i * (L - 1.1)) / n;
    g.pair('side', [[a, 1.36], [a + (L - 1.1) / n - 0.09, 1.36], [a + (L - 1.1) / n - 0.09, 2.44], [a, 2.44]], '#ffe0ae', PART.CABIN, { nu: 2, nv: 3, lift: 0.008 });
    // Seated passengers against the light.
    if (near(g) && i !== 3) {
      for (const k of i % 3 === 1 ? [0.45] : [0.2, 0.86]) {
        g.pair('side', [[a + k, 1.36], [a + k + 0.44, 1.36], [a + k + 0.36, 1.7], [a + k + 0.08, 1.7]], '#0f0d0b', PART.TRIM, { nu: 4, nv: 3, lift: 0.012, round: 0.35 });
        g.pair('side', [[a + k + 0.13, 1.7], [a + k + 0.31, 1.7], [a + k + 0.31, 1.95], [a + k + 0.13, 1.95]], '#0f0d0b', PART.TRIM, { nu: 4, nv: 4, lift: 0.012, round: 1 });
      }
    }
  }
  g.pair('side', [[z0 + 0.25, 0.42], [z1 - 0.2, 0.42], [z1 - 0.2, 0.62], [z0 + 0.25, 0.62]], '#2b2e33', PART.TRIM, { nu: 10, nv: 1 });
  // The colours of the line, sweeping up over the tail.
  g.pair('side', [[z0 + 0.25, 0.98], [z1 - 2.1, 0.98], [z1 - 2.6, 1.16], [z0 + 0.25, 1.16]], '#0b5d73', PART.GLOSS, { nu: 14, nv: 1, lift: 0.005 });
  g.pair('side', [[z1 - 1.9, 0.98], [z1 - 0.9, 0.98], [z1 - 0.25, 2.86], [z1 - 1.1, 2.86]], '#0b5d73', PART.GLOSS, { nu: 3, nv: 8, lift: 0.003 });
  // Two folding doors toward the kerb. Which side that is depends on the country, so the shader hides one pair.
  for (const [a, b] of [[z0 + 0.32, z0 + 1.42], [-0.35, 0.95]] as const) {
    const m = (a + b) / 2;
    g.pair('side', [[a, 0.4], [b, 0.4], [b, 2.54], [a, 2.54]], BLACK, [PART.GLOSS - KERB, PART.GLOSS + KERB], { nu: 3, nv: 5, lift: 0.018 });
    for (const [c, d] of [[a + 0.05, m - 0.025], [m + 0.025, b - 0.05]] as const) g.pair('side', [[c, 0.52], [d, 0.52], [d, 2.46], [c, 2.46]], GLASS, [PART.GLASS - KERB, PART.GLASS + KERB], { nu: 2, nv: 5, lift: 0.024 });
  }
  g.decal('rear', [[-wx * 0.8, 1.7], [wx * 0.8, 1.7], [wx * 0.78, 2.55], [-wx * 0.78, 2.55]], GLASS, PART.GLASS, { nu: 6, nv: 3, round: 0.06 });
  g.decal('rear', [[-wx * 0.7, 0.62], [wx * 0.7, 0.62], [wx * 0.7, 1.42], [-wx * 0.7, 1.42]], '#1a1c1f', PART.TRIM, { nu: 4, nv: 2 });
  lampsTall(g, wx, 0.9);
  for (const x of near(g) ? [0.78, 0.6] : [0.7]) {
    const r = near(g) ? 0.085 : 0.14;
    g.pair('front', [[wx * x + r, 0.725], [wx * x - r, 0.725], [wx * x - r, 0.895], [wx * x + r, 0.895]], WHITE, PART.HEAD, { nu: 5, nv: 5, round: 1, lift: 0.012 });
  }
  g.pair('front', [[wx * 0.92, 0.72], [wx * 0.87, 0.72], [wx * 0.87, 0.9], [wx * 0.92, 0.9]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 1, nv: 2, lift: 0.012 });
  plate(g, 'rear', 0.52);
  for (const z of [z0 + 2.4, z1 - 2.8]) for (const side of [-1, 1]) g.wheel(side * (wx - 0.125), 0.48, z, 0.48, 0.3, { side, blur: true, rimSize: 0.64 });
  for (const z of [z0 + 2.4, z1 - 2.8]) g.pair('side', [[z - 0.62, 0.34], [z + 0.62, 0.34], [z + 0.56, 1.06], [z - 0.56, 1.06]], '#050607', PART.TRIM, { nu: 10, nv: 6, lift: 0.006, round: 0.45 });
};

const lampsTall = (g: CarBuilder, wx: number, y: number): void => {
  g.pair('rear', [[wx * 0.76, y], [wx * 0.96, y], [wx * 0.96, y + 0.55], [wx * 0.76, y + 0.55]], '#240404', PART.LENS, { nu: 2, nv: 4, round: 0.1 });
  g.pair('rear', [[wx * 0.79, y + 0.3], [wx * 0.93, y + 0.3], [wx * 0.93, y + 0.5], [wx * 0.79, y + 0.5]], WHITE, PART.TAIL, { nu: 3, nv: 3, round: 0.9, lift: 0.012 });
  g.pair('rear', [[wx * 0.79, y + 0.05], [wx * 0.93, y + 0.05], [wx * 0.93, y + 0.24], [wx * 0.79, y + 0.24]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 3, nv: 3, round: 0.9, lift: 0.012 });
};

const semi = (g: CarBuilder, L: number, W: number, H: number): void => {
  const wx = W / 2, z0 = -L / 2, z1 = L / 2;
  const cab = z0 + 2.35;
  // Cab with a roof fairing, then the trailer as its own box.
  g.hull({ z0, z1: cab, y0: 0.5, y1: 3.1, w: W * 0.97, round: 0.18 });
  g.decal('front', [[wx * 0.84, 1.75], [-wx * 0.84, 1.75], [-wx * 0.8, 2.72], [wx * 0.8, 2.72]], GLASS, PART.GLASS, { nu: 8, nv: 3, round: 0.06 });
  g.decal('front', [[wx * 0.62, 0.85], [-wx * 0.62, 0.85], [-wx * 0.62, 1.6], [wx * 0.62, 1.6]], '#0c0d0f', PART.TRIM, { nu: 4, nv: 3 });
  if (near(g)) for (let i = 0; i < 6; i++) g.decal('front', [[wx * 0.6, 0.9 + i * 0.12], [-wx * 0.6, 0.9 + i * 0.12], [-wx * 0.6, 0.93 + i * 0.12], [wx * 0.6, 0.93 + i * 0.12]], CHROME, PART.ALLOY, { nu: 4, nv: 1, lift: 0.012 });
  g.pair('side', [[z0 + 0.35, 1.8], [z0 + 1.45, 1.8], [z0 + 1.45, 2.65], [z0 + 0.6, 2.65]], GLASS, PART.GLASS, { nu: 4, nv: 3, round: 0.06 });
  g.pair('front', [[wx * 0.92, 0.72], [wx * 0.62, 0.72], [wx * 0.62, 0.95], [wx * 0.92, 0.95]], WHITE, PART.HEAD, { nu: 4, nv: 3, round: 0.4 });
  g.box(0, 3.3, z0 + 1.3, W * 0.86, 0.5, 1.7, WHITE, PART.PAINT, 0.18, 0.86);
  const t0 = z0 + 2.95;
  const tone = '#c4c7c9';
  g.hull({ z0: t0, z1, y0: 1.12, y1: H, w: W, round: 0.05, color: tone, part: PART.PLATE });
  if (near(g)) {
    // Panel ribs down the flank, a painted band, and corner castings.
    for (let z = t0 + 0.8; z < z1 - 0.4; z += 1.15) g.pair('side', [[z - 0.02, 1.2], [z + 0.02, 1.2], [z + 0.02, H - 0.1], [z - 0.02, H - 0.1]], '#8d9194', PART.PLATE, { nu: 1, nv: 2, lift: 0.01 });
  }
  g.pair('side', [[t0 + 0.4, 2.1], [z1 - 0.4, 2.1], [z1 - 0.4, 2.72], [t0 + 1.4, 2.72]], WHITE, PART.PAINT, { nu: 10, nv: 1, lift: 0.014 });
  // Rear doors: frame, split, lock bars, hazard strip.
  g.decal('rear', [[-wx * 0.95, 1.2], [wx * 0.95, 1.2], [wx * 0.95, H - 0.08], [-wx * 0.95, H - 0.08]], '#d3d5d6', PART.PLATE, { nu: 2, nv: 2 });
  g.decal('rear', [[-0.012, 1.2], [0.012, 1.2], [0.012, H - 0.08], [-0.012, H - 0.08]], '#1a1b1d', PART.TRIM, { nu: 1, nv: 2, lift: 0.01 });
  if (near(g)) {
    g.pair('rear', [[wx * 0.92, 1.2], [wx * 0.945, 1.2], [wx * 0.945, H - 0.1], [wx * 0.92, H - 0.1]], '#56595c', PART.TRIM, { nu: 1, nv: 2, lift: 0.01 });
    for (const x of [0.16, 0.62]) g.pair('rear', [[wx * x, 1.24], [wx * x + 0.04, 1.24], [wx * x + 0.04, H - 0.14], [wx * x, H - 0.14]], CHROME, PART.ALLOY, { nu: 1, nv: 2, lift: 0.03 });
  }
  g.box(0, 1.05, z1 - 0.06, W, 0.18, 0.12, '#1b1d20', PART.TRIM);
  for (let i = -4; i <= 4; i++) g.box(i * 0.27, 1.05, z1 + 0.003, 0.13, 0.09, 0.02, i % 2 ? '#e8e8e4' : '#b3140c', PART.PLATE);
  g.box(0, 0.62, z1 - 0.25, W * 0.92, 0.12, 0.1, '#2a2c30', PART.TRIM);
  for (const s of [-1, 1]) {
    const x = s * wx * 0.78;
    g.box(x, 0.86, z1 - 0.02, 0.46, 0.17, 0.08, '#240404', PART.LENS);
    g.box(x + s * 0.12, 0.86, z1 + 0.025, 0.16, 0.12, 0.02, WHITE, PART.TAIL);
    g.box(x - s * 0.1, 0.86, z1 + 0.025, 0.16, 0.12, 0.02, WHITE, s < 0 ? PART.LEFT : PART.RIGHT);
    // Side markers every couple of metres.
    for (let z = t0 + 0.6; z < z1; z += 2.05) g.box(s * (wx + 0.012), 1.17, z, 0.03, 0.07, 0.16, '#ffa02e', PART.CABIN);
    for (const y of [H - 0.12]) g.box(s * wx * 0.86, y, z1 + 0.012, 0.13, 0.06, 0.03, '#ff2a18', PART.CABIN);
    // Tank and skirt fill the long gap between the axles.
    g.tube(s * (wx - 0.42), 0.82, z0 + 2.5, z0 + 3.7, 0.33, '#aeb3b8', PART.ALLOY, '#7f858b');
    g.box(s * (wx - 0.05), 0.82, (t0 + z1) / 2 - 0.5, 0.05, 0.62, L * 0.42, '#5b5f64', PART.TRIM);
    if (near(g)) g.box(s * (wx + 0.22), 2.2, z0 + 0.35, 0.22, 0.7, 0.14, BLACK, PART.TRIM);
  }
  g.box(0, 0.86, 0.6, 0.9, 0.24, L - 1.8, '#121315', PART.TRIM);
  for (const z of [z0 + 1.25, z0 + 4.4, z1 - 3.9, z1 - 2.7, z1 - 1.5]) {
    for (const s of [-1, 1]) g.wheel(s * (wx - 0.17), 0.5, z, 0.5, 0.34, { side: s, blur: true, rim: '#8b9197' });
    g.box(0, 0.5, z, W * 0.8, 0.14, 0.14, '#0b0c0d', PART.TRIM);
  }
};

/** The player's body without wheels, so it can lean over them. */
export const heroGeometry = (): BufferGeometry => {
  const s = HERO;
  const { L, W } = s;
  const wx = W / 2;
  const Z = (t: number): number => (t - 0.5) * L;
  const g = new CarBuilder(1);
  g.body(s);
  // Cabin: one dark visor from screen to tail, broken by a body-colour roof.
  g.cabin = { belt: 0.88, top: 1.1, seat: Z(0.62) };
  g.decal('top', [[-wx * 0.54, Z(0.5)], [wx * 0.54, Z(0.5)], [wx * 0.76, Z(0.335)], [-wx * 0.76, Z(0.335)]], GLASS, PART.GLASS, { nu: 14, nv: 9 });
  g.decal('top', [[-wx * 0.66, Z(0.895)], [wx * 0.66, Z(0.895)], [wx * 0.5, Z(0.695)], [-wx * 0.5, Z(0.695)]], GLASS, PART.GLASS, { nu: 14, nv: 9 });
  // Louvres over the rear glass.
  for (let i = 0; i < 3; i++) {
    const t = 0.745 + i * 0.045, w = wx * (0.545 + i * 0.03);
    g.decal('top', [[-w, Z(t + 0.012)], [w, Z(t + 0.012)], [w * 0.985, Z(t)], [-w * 0.985, Z(t)]], '#101215', PART.GLOSS, { nu: 12, nv: 1, lift: 0.022 });
  }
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
  // Bonnet vents.
  g.pair('top', [[wx * 0.2, Z(0.27)], [wx * 0.46, Z(0.27)], [wx * 0.42, Z(0.215)], [wx * 0.24, Z(0.215)]], '#0a0b0c', PART.TRIM, { nu: 4, nv: 3 });
  // Slats across them, which the bonnet camera sees from very close.
  for (let i = 0; i < 4; i++) {
    const t = 0.222 + i * 0.0125, k = (t - 0.215) / 0.055;
    const a = wx * lerp(0.245, 0.205, k), b = wx * lerp(0.415, 0.455, k);
    g.pair('top', [[a, Z(t + 0.0055)], [b, Z(t + 0.0055)], [b, Z(t)], [a, Z(t)]], '#3a3e44', PART.GLOSS, { nu: 3, nv: 1, lift: 0.012 });
  }

  // Tail: this is what the player looks at all night.
  g.decal('rear', [[-wx * 0.92, 0.665], [wx * 0.92, 0.665], [wx * 0.92, 0.815], [-wx * 0.92, 0.815]], '#08090b', PART.GLOSS, { nu: 44, nv: 4, round: 0.03, lift: 0.004 });
  g.decal('rear', [[-wx * 0.9, 0.752], [wx * 0.9, 0.752], [wx * 0.9, 0.772], [-wx * 0.9, 0.772]], WHITE, PART.TAIL, { nu: 44, nv: 1, lift: 0.012 });
  // Hooked ends give the car its own signature at distance.
  g.pair('rear', [[wx * 0.84, 0.69], [wx * 0.905, 0.69], [wx * 0.905, 0.752], [wx * 0.88, 0.752]], WHITE, PART.TAIL, { nu: 2, nv: 3, lift: 0.012 });
  g.pair('rear', [[wx * 0.56, 0.69], [wx * 0.84, 0.69], [wx * 0.845, 0.706], [wx * 0.56, 0.706]], WHITE, PART.TAIL, { nu: 6, nv: 1, lift: 0.012 });
  g.pair('rear', [[wx * 0.58, 0.716], [wx * 0.86, 0.716], [wx * 0.87, 0.74], [wx * 0.58, 0.74]], WHITE, [PART.LEFT, PART.RIGHT], { nu: 5, nv: 1, lift: 0.01 });
  g.decal('rear', [[-0.34, 0.5], [0.34, 0.5], [0.36, 0.635], [-0.36, 0.635]], '#0b0c0e', PART.GLOSS, { nu: 4, nv: 2, round: 0.06 });
  plate(g, 'rear', 0.567, 'OVERDRV');
  g.pair('rear', [[wx * 0.74, 0.42], [wx * 0.86, 0.43], [wx * 0.86, 0.58], [wx * 0.8, 0.57]], '#08090a', PART.TRIM, { nu: 6, nv: 5 });
  g.pair('rear', [[wx * 0.45, 0.455], [wx * 0.68, 0.455], [wx * 0.68, 0.47], [wx * 0.45, 0.47]], '#6a0d08', PART.LENS, { nu: 3, nv: 1, lift: 0.006 });
  // Diffuser with fins, and four round tips.
  g.decal('rear', [[-wx * 0.74, 0.25], [wx * 0.74, 0.25], [wx * 0.68, 0.42], [-wx * 0.68, 0.42]], '#0b0c0e', PART.TRIM, { nu: 12, nv: 3, round: 0.04 });
  g.lip(s, 'rear', { y: 0.21, h: 0.07, out: -0.02, deep: 0.4, reach: 0.05, color: '#0b0c0e', part: PART.TRIM });
  for (let i = -3; i <= 3; i++) g.box(i * 0.14, 0.292, L / 2 - 0.005, 0.014, 0.1, 0.11, '#1b1d21', PART.GLOSS);
  for (const x of PLAYER_CAR.pipes) g.tube(x, PLAYER_CAR.pipeY, L / 2 - 0.16, L / 2 + 0.055, 0.052, '#8b9096', PART.ALLOY, '#060606');
  // The ducktail is part of the body; a dark edge finishes it.
  g.decal('top', [[-wx * 0.8, Z(0.992)], [wx * 0.8, Z(0.992)], [wx * 0.8, Z(0.979)], [-wx * 0.8, Z(0.979)]], '#0c0d0f', PART.GLOSS, { nu: 20, nv: 1, lift: 0.006 });
  // Three gills behind the front wheel.
  for (let i = 0; i < 3; i++) {
    const z = Z(0.352) + i * 0.058;
    g.pair('side', [[z, 0.44], [z + 0.026, 0.44], [z + 0.07, 0.64], [z + 0.044, 0.64]], '#050607', PART.TRIM, { nu: 1, nv: 5, lift: 0.003 });
  }
  gaps(g, Z, s, 0.82, 'hero');
  mirrors(g, wx * 0.97, Z(0.425), 0.875);
  g.box(0, 1.262, Z(0.7), 0.03, 0.07, 0.16, '#101215', PART.GLOSS, 0.05, 0.4);
  for (const side of [-1, 1]) for (const t of [s.axleF, s.axleR]) g.caliper(side * (PLAYER_CAR.track / 2), PLAYER_CAR.wheelR, Z(t), PLAYER_CAR.wheelR, side, '#d4321e');
  return g.build();
};

export const heroWheel = (side: number, blur: boolean): BufferGeometry =>
  new CarBuilder(1).wheel(0, 0, 0, PLAYER_CAR.wheelR, 0.27, { side, blur, rim: '#7d848c', rimSize: 0.79 }).build();
