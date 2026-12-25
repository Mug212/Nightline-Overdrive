import type { BufferGeometry } from 'three';
import { CabinBuilder, turn, type Skin } from './CabinBuilder';
import type { V3 } from './GeoBuilder';

/** All positions in metres on the car's own axes, for a driver on the left. */
export const DRIVER_X = -0.36;
export const WHEEL = { x: DRIVER_X, y: 0.732, z: -0.13, tilt: -0.4, r: 0.178 };
export const CLUSTER = { x: DRIVER_X, y: 0.79, z: -0.262, w: 0.3, h: 0.112, tilt: -0.24 };
export const SCREEN = { x: 0.055, y: 0.822, z: -0.262, w: 0.262, h: 0.147, tilt: -0.16, yaw: -0.2 };
/** Glass of the door mirrors, facing back. */
export const DOOR_MIRROR = { x: 0.982, y: 0.92, z: -0.249, w: 0.156, h: 0.096 };
/** Bottom edge of the windscreen, its slope and its length along the slope. */
export const GLASS = { y: 0.828, z: -0.79, rise: 0.36, run: 0.8, half: 0.77, top: 0.575 };
export const GLASS_LEN = Math.hypot(GLASS.rise, GLASS.run);

const SOFT: Skin = { color: '#36373c', rough: 0.97 };
const LEATHER: Skin = { color: '#3b3c42', rough: 0.8 };
const TAN: Skin = { color: '#8a4f2b', rough: 0.76 };
const PANEL: Skin = { color: '#2a2b2f', rough: 0.88 };
const CARBON: Skin = { color: '#26292e', rough: 0.3, metal: 0.25, weave: true };
const ALU: Skin = { color: '#a4aab1', rough: 0.33, metal: 0.95 };
const PIANO: Skin = { color: '#060708', rough: 0.14, metal: 0.1 };
const LINER: Skin = { color: '#4b4b4e', rough: 0.98 };
const THREAD: Skin = { color: '#e07a24', rough: 0.9 };
const LED: Skin = { color: '#ffa040', rough: 0.6, glow: 0.8 };

const span = (n: number, f: (u: number) => V3): V3[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));
const UP: V3 = [0, 1, 0];
const BACK: V3 = [0, 0.4, 1];

/** Everything that does not move: dash, binnacle, doors, pillars, roof. */
export const cabinGeometry = (): BufferGeometry => {
  const g = new CabinBuilder();
  const X = 0.8;
  /** The dash wraps gently round the occupants. */
  const dash = (z: number, y: number): V3[] => span(26, (t) => {
    const u = t * 2 - 1;
    return [u * X, y - 0.022 * u * u, z + 0.075 * u ** 4];
  });
  const strip = (pts: [number, number][], skin: Skin, want: V3): void => void g.sheet(pts.map(([z, y]) => dash(z, y)), skin, want);
  strip([[-0.86, 0.775], [-0.79, 0.812], [-0.68, 0.836], [-0.54, 0.848], [-0.42, 0.845], [-0.345, 0.834], [-0.312, 0.815], [-0.3, 0.79]], SOFT, UP);
  strip([[-0.3, 0.79], [-0.292, 0.784], [-0.29, 0.776]], ALU, BACK);
  strip([[-0.29, 0.776], [-0.292, 0.745], [-0.288, 0.712]], CARBON, BACK);
  strip([[-0.288, 0.712], [-0.276, 0.704], [-0.272, 0.69], [-0.262, 0.655]], LEATHER, BACK);
  strip([[-0.262, 0.655], [-0.25, 0.62], [-0.2, 0.53], [-0.11, 0.42], [0.1, 0.36]], TAN, BACK);
  strip([[-0.2585, 0.657], [-0.2565, 0.652]], THREAD, BACK);
  strip([[-0.3275, 0.8295], [-0.3225, 0.8245]].map(([z, y]) => [z!, y! + 0.0016]), THREAD, UP);
  // Air outlets.
  for (const x of [-0.64, -0.128, 0.27, 0.62]) {
    const c: V3 = [x, 0.744 - 0.02 * (x / X) ** 2, -0.281 + 0.075 * (x / X) ** 4];
    const ring = (r: number, dz: number): V3[] => span(20, (t) => [c[0] + Math.cos(t * 6.283185) * r, c[1] + Math.sin(t * 6.283185) * r, c[2] + dz]);
    g.sheet([ring(0.037, -0.004), ring(0.036, 0.004), ring(0.031, 0.004), ring(0.029, -0.006)], ALU, BACK, true);
    g.sheet([ring(0.0295, -0.004), ring(0.001, -0.004)], { color: '#030304', rough: 0.9 }, BACK, true);
    for (const y of [-0.014, 0, 0.014]) g.box([c[0], c[1] + y, c[2] + 0.001], [0.052 - Math.abs(y) * 0.6, 0.0035, 0.008], PIANO, 0.3, 0, 0.001);
    g.pod([c[0], c[1], c[2] + 0.004], 0.012, 0.012, 0.01, ALU, 0, 0, 2);
  }
  // Binnacle: a hood over the dials, open toward the driver.
  const arch = (z: number, w: number, h: number): V3[] => span(22, (t) => {
    const a = Math.PI * t;
    return [DRIVER_X + Math.cos(a) * w, 0.79 + Math.sin(a) ** 0.62 * h, z];
  });
  const centre = (p: V3): V3 => [p[0] - DRIVER_X, p[1] - 0.78, 0];
  g.sheet([arch(-0.52, 0.13, 0.05), arch(-0.44, 0.158, 0.072), arch(-0.34, 0.172, 0.086), arch(-0.25, 0.178, 0.093), arch(-0.212, 0.178, 0.094)], SOFT, centre);
  g.sheet([arch(-0.212, 0.178, 0.094), arch(-0.206, 0.176, 0.091), arch(-0.207, 0.171, 0.086)], LEATHER, [0, 0, 1]);
  g.sheet([arch(-0.207, 0.171, 0.086), arch(-0.3, 0.166, 0.08)], { color: '#050506', rough: 1 }, (p) => [DRIVER_X - p[0], 0.78 - p[1], 0]);
  g.sheet([arch(-0.226, 0.1788, 0.0948), arch(-0.222, 0.1788, 0.0948)], THREAD, centre);
  g.box([CLUSTER.x, CLUSTER.y - 0.002, CLUSTER.z - 0.012], [CLUSTER.w + 0.026, CLUSTER.h + 0.02, 0.018], PIANO, CLUSTER.tilt);
  // Steering column.
  g.tube([[DRIVER_X, 0.69, -0.3], [DRIVER_X, 0.7, -0.22], [DRIVER_X, 0.71, -0.165]], 0.042, PANEL, 14);
  // Tablet in the middle, turned to the driver, with a row of knobs below.
  g.box([SCREEN.x, SCREEN.y, SCREEN.z], [SCREEN.w + 0.016, SCREEN.h + 0.016, 0.014], PIANO, SCREEN.tilt, SCREEN.yaw, 0.003);
  g.tube([[SCREEN.x, 0.8, -0.36], [SCREEN.x, 0.8, -0.27]], 0.04, PANEL, 10);
  for (const x of [-0.045, 0.045, 0.135]) {
    g.tube([[x, 0.667, -0.27], [x, 0.671, -0.243]], (t) => 0.0175 - t * 0.001, ALU, 16);
    g.pod([x, 0.6712, -0.243], 0.03, 0.03, 0.004, PIANO, 0.15, 0, 2);
  }

  for (const s of [-1, 1]) {
    // Doors: a ledge under the window, a panel, a light strip and a pull handle.
    const door = (x: number, y: number): V3[] => span(9, (t) => [s * (x + 0.012 * Math.sin(t * 3)), y + 0.035 * t, -0.74 + t * 1.6]);
    g.sheet([door(0.862, 0.842), door(0.835, 0.858), door(0.795, 0.858), door(0.778, 0.838), door(0.772, 0.79)], LEATHER, [-s, 1, 0]);
    g.sheet([door(0.772, 0.79), door(0.77, 0.783)], LED, [-s, 0, 0]);
    g.sheet([door(0.77, 0.783), door(0.774, 0.752), door(0.776, 0.72)], LEATHER, [-s, 0.2, 0]);
    g.sheet([door(0.776, 0.72), door(0.77, 0.66), door(0.76, 0.6)], TAN, [-s, 0.2, 0]);
    g.sheet([door(0.76, 0.6), door(0.71, 0.56), door(0.7, 0.36)], PANEL, [-s, 0.2, 0]);
    g.sheet([door(0.7745, 0.722), door(0.774, 0.718)], THREAD, [-s, 0.2, 0]);
    g.sheet([door(0.7705, 0.853), door(0.767, 0.849)].map((r) => r.map((p): V3 => [p[0] + s * 0.018, p[1] + 0.002, p[2]])), THREAD, [-s, 1, 0]);
    g.tube([[s * 0.77, 0.7, -0.3], [s * 0.735, 0.72, -0.26], [s * 0.73, 0.735, -0.1], [s * 0.77, 0.73, -0.04]], 0.009, ALU, 8);
    // Pillar, then the rail along the roof.
    g.tube(
      [[s * 0.83, 0.79, -0.86], [s * 0.79, 0.88, -0.68], [s * 0.725, 1.0, -0.41], [s * 0.648, 1.12, -0.13], [s * 0.606, 1.168, 0.0], [s * 0.59, 1.182, 0.12], [s * 0.58, 1.19, 0.5], [s * 0.58, 1.18, 1.0]],
      (t) => 0.034 + 0.01 * Math.sin(t * 3.1), LINER, 12);
    g.box([s * 0.31, 1.163, 0.075], [0.36, 0.013, 0.125], { color: '#56565a', rough: 0.95 }, -0.07, 0, 0.004);
  }
  // Roof lining with a rounded front lip.
  const roof = (z: number, y: number): V3[] => span(12, (t) => {
    const u = t * 2 - 1;
    return [u * 0.6, y + 0.016 * (1 - u * u), z];
  });
  g.sheet([roof(-0.03, 1.19), roof(-0.034, 1.176), roof(-0.02, 1.165), roof(0.02, 1.162), roof(0.16, 1.174), roof(0.5, 1.19), roof(1.0, 1.18)], LINER, [0, -1, 0]);
  // Seats and bulkhead behind, for the mirror's view and for wide portrait screens.
  g.sheet([span(4, (t) => [t * 1.7 - 0.85, 1.2, 1.0]), span(4, (t) => [t * 1.7 - 0.85, 0.3, 1.0])], PANEL, [0, 0, -1]);
  return g.build();
};

/** Flat-bottomed sports wheel around its own hub, facing +z. */
export const wheelGeometry = (): BufferGeometry => {
  const g = new CabinBuilder();
  const R = WHEEL.r;
  const at = (a: number, r = R): V3 => {
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    // The lower edge is pulled in to a flat, with soft corners.
    const low = -0.142, k = Math.max(0, low - y);
    return [x, y + k * 0.86, 0.004 * Math.cos(2 * a)];
  };
  const n = 64;
  const grip = (t: number): number => {
    const a = t * 360;
    const thumb = (c: number): number => Math.exp(-(((a - c) / 11) ** 2));
    return 0.0152 + 0.0036 * (thumb(32) + thumb(148));
  };
  g.tube(Array.from({ length: n }, (_, i) => at((i / n) * 6.283185)), grip, { color: '#2e2f34', rough: 0.74 }, 12, true);
  // Centre mark at twelve o'clock.
  g.tube(Array.from({ length: 6 }, (_, i) => at(1.5708 + (i / 5 - 0.5) * 0.13)), 0.0159, { color: '#d4ff3a', rough: 0.6, glow: 0.25 }, 12);
  for (const s of [-1, 1]) {
    const spoke = (x: number, h: number, z: number, y: number): V3[] => [[s * x, y - h, z - 0.004], [s * x, y - h * 0.6, z + 0.005], [s * x, y + h * 0.6, z + 0.005], [s * x, y + h, z - 0.004]];
    g.sheet([spoke(0.04, 0.03, 0.012, 0.004), spoke(0.08, 0.024, 0.006, 0.006), spoke(0.13, 0.018, 0.002, 0.008), spoke(R - 0.008, 0.023, 0, 0.01)], CARBON, [0, 0, 1]);
    g.sheet([spoke(0.05, 0.034, 0.008, 0.004), spoke(0.09, 0.0275, 0.002, 0.006), spoke(0.135, 0.021, -0.002, 0.008), spoke(R - 0.006, 0.0265, -0.004, 0.01)], ALU, [0, 0, 1]);
    // Buttons and paddle.
    g.pod([s * 0.082, 0.014, 0.012], 0.014, 0.011, 0.008, { color: s < 0 ? '#c43024' : '#2f6fc4', rough: 0.4, glow: 0.35 }, 0, 0, 3);
    g.pod([s * 0.102, 0.01, 0.009], 0.011, 0.01, 0.007, PIANO, 0, 0, 3);
    g.sheet([[[s * 0.1, 0.05, -0.036], [s * 0.1, -0.026, -0.036]], [[s * 0.158, 0.064, -0.028], [s * 0.153, -0.03, -0.028]]], CARBON, [0, 0, 1]);
    g.sheet([[[s * 0.02, -0.04, 0.008], [s * 0.038, -0.034, 0.008]], [[s * 0.042, -0.138, 0.002], [s * 0.064, -0.13, 0.002]]], ALU, [0, 0, 1]);
  }
  g.pod([0, 0.002, 0.006], 0.122, 0.096, 0.05, LEATHER, 0, 0, 3.2);
  g.pod([0, 0.004, 0.031], 0.03, 0.03, 0.004, ALU, 0, 0, 2);
  g.pod([0, 0.004, 0.0335], 0.022, 0.022, 0.002, { color: '#0b0c0e', rough: 0.3 }, 0, 0, 2);
  return g.build();
};

/** Where the sleeve meets the glove, on the wheel's own axes for the hand on the right. */
export const WRIST: V3 = [WHEEL.r + 0.052, -0.052, 0.058];
const GLOVE: Skin = { color: '#26272b', rough: 0.82 };
const SEAM: Skin = { color: '#a8241c', rough: 0.8 };

/** One hand at quarter to three, wrapped round the rim. side -1 is the left hand. */
export const gloveGeometry = (side: 1 | -1): BufferGeometry => {
  const g = new CabinBuilder();
  const R = WHEEL.r;
  /** a runs round the rim: 0 is toward the hub, a quarter turn is toward the driver. */
  const round = (a: number, y: number, r: number): V3 => [side * (R - Math.cos(a) * r), y, Math.sin(a) * r];
  const finger = (t: number, r: number): number => (t > 0.86 ? r * Math.sqrt(Math.max(0.0004, 1 - ((t - 0.86) / 0.14) ** 2)) : r * (1 + 0.09 * Math.cos(t * 14)));
  // Four fingers go round the back and show their tips on the inside.
  for (const [y, r, end] of [[0.034, 0.0104, -0.72], [0.0125, 0.0112, -0.95], [-0.0095, 0.0108, -0.86], [-0.03, 0.0094, -0.6]] as const) {
    const from = Math.PI * 0.86, to = Math.PI * 2 - end * -1;
    g.tube(span(16, (t) => round(from + (to - from) * t, y + 0.004 * Math.sin(t * 3), 0.0168 + r)), (t) => finger(t, r), GLOVE, 9);
  }
  // Back of the hand, knuckles, heel of the thumb.
  const back = (t: number): V3 => round(Math.PI * (0.98 - 0.4 * t), 0.002 - 0.012 * t, 0.032 + 0.02 * t);
  g.pod(back(0.1), 0.05, 0.09, 0.034, GLOVE, 0.02, side * 1.32, 2.6);
  g.pod(back(0.75), 0.066, 0.086, 0.036, GLOVE, 0.1, side * 0.95, 2.6);
  for (const y of [0.034, 0.0125, -0.0095, -0.03]) g.pod(round(Math.PI * 0.9, y, 0.039), 0.019, 0.017, 0.016, GLOVE, 0, side * 1.35, 2);
  // Thumb along the front of the rim.
  g.tube([round(2.2, 0.0, 0.042), round(1.75, 0.026, 0.036), round(1.35, 0.047, 0.0305), round(1.0, 0.063, 0.028)], (t) => finger(t, 0.0126 - 0.0015 * t), GLOVE, 10);
  // Cuff with a coloured edge.
  const palm: V3 = [side * (R + 0.034), -0.018, 0.04];
  const wrist: V3 = [side * WRIST[0], WRIST[1], WRIST[2]];
  g.tube(span(6, (t) => [palm[0] + (wrist[0] - palm[0]) * t, palm[1] + (wrist[1] - palm[1]) * t, palm[2] + (wrist[2] - palm[2]) * t]), (t) => 0.034 - 0.004 * Math.sin(t * 3.1), GLOVE, 14);
  g.tube(span(2, (t) => [wrist[0] + side * 0.004 * t, wrist[1] - 0.005 * t, wrist[2] + 0.005 * t]), 0.0355, SEAM, 14);
  return g.build();
};

/** A jacket sleeve from the wrist at 0 to the elbow at 1, along +z. Folds bunch at the wrist. */
export const sleeveGeometry = (): BufferGeometry =>
  new CabinBuilder()
    .tube(span(14, (t) => [0.004 * Math.sin(t * 9), 0.003 * Math.cos(t * 11), t]), (t) => 0.036 + 0.022 * t ** 0.7 + 0.0022 * Math.sin(t * 34) * (1 - t), { color: '#2f3238', rough: 0.93 }, 14)
    .build();

/** Housing of the inside mirror, around its own glass, facing +z. */
export const mirrorGeometry = (w: number, h: number): BufferGeometry => {
  const g = new CabinBuilder();
  const seg = 24;
  const ring = (k: number, z: number): V3[] =>
    Array.from({ length: seg + 1 }, (_, i): V3 => {
      const a = (i / seg) * 6.283185, x = Math.cos(a), y = Math.sin(a);
      const f = k / (Math.abs(x) ** 6 + Math.abs(y) ** 6) ** (1 / 6);
      return [(x * f * w) / 2, (y * f * h) / 2, z];
    });
  g.sheet([ring(0.98, 0.001), ring(1.05, 0.002), ring(1.07, -0.006), ring(0.98, -0.024), ring(0.4, -0.034), ring(0.001, -0.035)], { color: '#0c0d0f', rough: 0.45 }, (p) => [p[0], p[1], p[2] + 0.012], true);
  g.tube([[0, 0.005, -0.03], [0, h * 0.7, -0.034], [0, h * 0.5 + 0.05, -0.012]], 0.0085, { color: '#0c0d0f', rough: 0.6 }, 10);
  return g.build();
};

/** One wiper, lying along +x from its pivot, in the plane of the glass. */
export const wiperGeometry = (len: number): BufferGeometry => {
  const g = new CabinBuilder();
  const dark: Skin = { color: '#08090a', rough: 0.7 };
  g.tube([[0, 0, 0.012], [len * 0.35, 0.004, 0.018], [len * 0.66, 0.008, 0.012]], (t) => 0.0068 - t * 0.0025, dark, 7);
  g.box([len * 0.58, 0, 0.005], [len * 0.84, 0.008, 0.009], dark, 0, 0, 0.002);
  return g.build();
};

/** Corners of a flat panel, in the order three.js expects for a plane. */
export const panelPoints = (p: { x: number; y: number; z: number; w: number; h: number; tilt: number; yaw?: number }, lift: number): V3[] =>
  ([[-1, 1], [1, 1], [-1, -1], [1, -1]] as const).map(([i, j]) => {
    const q = turn([(i * p.w) / 2, (j * p.h) / 2, lift], p.tilt, p.yaw ?? 0);
    return [p.x + q[0], p.y + q[1], p.z + q[2]];
  });
