import { BARRIER_D, CHUNK_LENGTH as CHUNK } from '../config/road';
import type { Rng } from '../core/Rng';
import type { Plant } from './foliage';
import { FAC, type GeoBuilder, type V3 } from './GeoBuilder';
import { type Block, block, chevrons, dhaba, facing, grow, LAND, milestone, parapet, plant, poles, rooftop, scrub, shops, STEEL_KIND } from './roadside';
import { gantryCell } from './Signs';

/**
 * Open country: the mountain roads of Kashmir, and the fields and tree tunnels of the plains.
 * Any two chunks of a scene may meet, so the shape of the ground has to repeat after one chunk and be
 * the same for all of them. Only what stands on it differs.
 */
const TAU = Math.PI * 2;
/** Waves that fit into one chunk a whole number of times. */
const wave = (z: number, times: number, phase: number): number => Math.sin((z / CHUNK) * TAU * times + phase);
/** Rough, between -1 and 1. q is the other direction, m. */
export const rough = (z: number, q: number, s: number): number =>
  (wave(z, 3, q * 0.21 + s) + 0.8 * wave(z, 5, 2 - q * 0.33 + s * 2.1) + 0.6 * wave(z, 8, q * 0.57 + s * 3.7) + 0.4 * wave(z, 13, s - q * 0.9)) / 2.8;

/** Everything long is cut at the same places, so that nothing opens up where the road bends. */
const ROWS = 16, STEP = CHUNK / ROWS;

export type Height = (d: number, z: number) => number;
type Look = (d: number, y: number, up: number) => { color: string; param: number };

/** Ground beside the road, from the first distance to the last. */
const ground = (g: GeoBuilder, side: number, d: readonly number[], h: Height, look: Look, style: number = FAC.TURF, rows = ROWS): void => {
  const n = d.length - 1;
  g.as(style);
  g.sheet(n, rows, (i, j) => {
    const at = d[Math.min(n, Math.max(0, side > 0 ? i : n - i))]!, z = (-j / rows) * CHUNK;
    return [side * at, h(at, z), z];
  }, (p, up) => look(Math.abs(p[0]), p[1], up[1]), (p) => [p[0], -p[2]]);
};

/** A rock face that leans back. base is how far out it stands, foot and top are heights. */
const cliff = (g: GeoBuilder, side: number, base: number, foot: number, top: Height, lean: number, color: string, seed: number, up = 7): void => {
  const cols = 32;
  g.as(FAC.ROCK);
  g.sheet(cols, up, (i, j) => {
    const z = (-(side < 0 ? i : cols - i) / cols) * CHUNK, t = Math.min(1, Math.max(0, j / up));
    const y = foot + (top(base, z) - foot) * t;
    // Ledges: the face steps back a little, then climbs almost straight.
    const step = (Math.floor(t * 3.4 + rough(z, 0, seed) * 0.6) + 0.5) * 1.1;
    const out = base + y * lean + step * lean * 4 + rough(z, y, seed) * (0.5 + 1.7 * Math.min(1, t * 2));
    return [side * out, y, z];
  }, (_p, n) => ({ color, param: Math.max(0, n[1]) }), (p) => [-p[2], p[1]]);
};

const wall = (g: GeoBuilder, side: number, d: number, y: number, h: number, thick: number): void => {
  g.as(FAC.STONES);
  const x0 = side * d, x1 = side * (d + thick), lo = Math.min(x0, x1), hi = Math.max(x0, x1);
  // In short pieces, because the road bends at the corners only.
  for (let k = 0; k < ROWS; k++) {
    const u = k * STEP, a = -u, b = a - STEP;
    if (side < 0) g.quad([hi, y, a], [hi, y, b], [hi, y + h, b], [hi, y + h, a], '#b8b2a6', [u, 0, u + STEP, h]);
    else g.quad([lo, y, b], [lo, y, a], [lo, y + h, a], [lo, y + h, b], '#b8b2a6', [u + STEP, 0, u, h]);
    g.quad([lo, y + h, a], [hi, y + h, a], [hi, y + h, b], [lo, y + h, b], '#c4beb2', [0, u, thick, u + STEP]);
  }
};

/** Trees on a slope. Thickest near the road, where each one counts most. */
export const forest = (g: GeoBuilder, rng: Rng, side: number, n: number, from: number, to: number, h: Height, tall: [number, number], kinds: readonly Plant[] = LAND.wild, where?: number): void => {
  for (let i = 0; i < n; i++) {
    const d = from + (to - from) * rng.next() ** 1.5, z = where ?? -rng.range(0, CHUNK);
    // Further up they only need to close the slope, and bigger ones do so with fewer.
    grow(g, rng, kinds[rng.int(kinds.length)]!, side * d, z, rng.range(...tall) * (1 + 0.35 * ((d - from) / (to - from))), h(d, z) - 0.2);
  }
};

export const boulders = (g: GeoBuilder, rng: Rng, side: number, n: number, from: number, to: number, h: Height, big: number): void => {
  for (let i = 0; i < n; i++) {
    const d = rng.range(from, to), z = -rng.range(2, CHUNK - 2), r = rng.range(0.35, 1) * big;
    g.as(FAC.ROCK, 0.2);
    g.blob(side * d, h(d, z) + r * 0.2, z, r, r * rng.range(0.55, 0.8), r * rng.range(0.8, 1.3), ['#b5afa5', '#a39c90', '#c4bdb0'][rng.int(3)]!, 7, 5);
  }
};

/** A green board on two posts, square to the driver, with the names of the places ahead. */
const board = (g: GeoBuilder, side: number, d: number, z: number, y: number, which: number): void => {
  const w = 5.2, h = 2.9, x = side * (d + w / 2);
  g.as(FAC.METAL);
  for (const dx of [-w * 0.32, w * 0.32]) g.box(x + dx, (y + h * 0.5) / 2, z - 0.15, 0.16, y + h * 0.5, 0.16, '#8d949a');
  g.as(FAC.PLAIN);
  g.box(x, y, z - 0.06, w + 0.08, h + 0.08, 0.06, '#7e858b');
  facing(g, gantryCell(which), x, y, z, w, h, 0.5);
};

/** Low white posts with a red band, or black and yellow blocks: the edge of the road above a drop. */
const posts = (g: GeoBuilder, side: number, d: number, gap: number): void => {
  for (let z = gap / 2; z < CHUNK; z += gap) {
    g.as(FAC.CONCRETE, 0.3);
    g.taper(-z, 0.34, 0.28, 0, 0, 1.05, 0.34, 0.28, '#d8d5cc', side * d);
    g.box(side * d, 0.82, -z, 0.35, 0.2, 0.35, '#b32a1e');
  }
};

/** A pitched roof along the road, with its two gables. */
const gable = (g: GeoBuilder, side: number, x: number, z: number, w: number, l: number, y: number, rise: number, roof: string, face: string): void => {
  const o = 0.7, xa = side > 0 ? x - o : -(x + w + o), xb = side > 0 ? x + w + o : -(x - o), m = (xa + xb) / 2, a = z + o, b = z - l - o, low = y - 0.25;
  g.as(FAC.SHED, STEEL_KIND.ROOF + 0.35);
  g.quad([xa, low, b], [xa, low, a], [m, y + rise, a], [m, y + rise, b], roof, [0, 0, l + 2 * o, w * 0.6]);
  g.quad([xb, low, a], [xb, low, b], [m, y + rise, b], [m, y + rise, a], roof, [0, 0, l + 2 * o, w * 0.6]);
  g.as(FAC.CONCRETE, 0.4);
  const e = a - o, p = xa + o, q = xb - o;
  g.quad([p, y, e], [q, y, e], [m, y + rise - 0.2, e], [m, y + rise - 0.2, e], face);
  g.quad([q, y, b + o], [p, y, b + o], [m, y + rise - 0.2, b + o], [m, y + rise - 0.2, b + o], face);
};
const ROOFS = ['#74291d', '#1f5240', '#2c4a66', '#5d6468', '#613626', '#8a3f29'];

/** A small wooden house with a steep roof. */
export const hut = (g: GeoBuilder, rng: Rng, side: number, d: number, z: number, y: number): void => {
  const w = rng.range(6, 9), l = rng.range(7, 11);
  block(g, { side, x: d, z, w, l, y0: y - 1.5, h: 5.2, color: ['#8a5f3e', '#6f4c33', '#a57a52'][rng.int(3)]!, style: FAC.FLATS, seed: rng.range(0, 0.45) });
  gable(g, side, d, z, w, l, y + 3.7, 3.4, ROOFS[rng.int(ROOFS.length)]!, '#7a5438');
};

const GRASS = '#6d7a4c', DRY = '#7d774f', DUST = '#8f7d66';

// --- Kashmir -------------------------------------------------------------------------------------

/** A town on the valley floor: shops below, wooden houses with pitched tin roofs above, poplars and willows between. */
export const hillTown = (g: GeoBuilder, rng: Rng): void => {
  const hill: Height = (d, z) => Math.max(0, d - 58) * 0.42 * (0.8 + 0.2 * wave(z, 1, 0.6)) + rough(z, d, 1) * Math.min(4, Math.max(0, d - 58) * 0.08) - 0.05;
  for (const side of [-1, 1]) {
    let z = 0;
    while (z > -CHUNK + 6) {
      const l = Math.min(rng.range(11, 20), CHUNK + z), L = l - rng.range(0.6, 3), w = rng.range(10, 14), x = 20.2;
      if (rng.chance(0.24)) {
        // A garden with old planes behind a stone wall.
        for (let i = 0; i < 3; i++) plant(g, rng, side * rng.range(22, 34), z - rng.range(2, l - 2), rng.range(9, 14), ['chinar', 'chinar', 'poplar', 'chinar', 'willow']);
        g.as(FAC.STONES);
        g.box(side * 20.4, 0.7, z - L / 2, 0.5, 1.4, L, '#b8b2a6');
        z -= l;
        continue;
      }
      shops(g, rng, side, x, z, L, w);
      const h = 3.15 * (1 + rng.int(3)), brick = rng.chance(LAND.brick);
      const paint = brick ? LAND.bricks : LAND.walls, color = paint[rng.int(paint.length)]!;
      const b: Block = { side, x, z, w, l: L, y0: 4.2, h, color, style: FAC.FLATS, seed: brick ? rng.range(0.5, 1) : rng.range(0, 0.5) };
      block(g, b);
      if (rng.chance(0.8)) gable(g, side, x, z, w, L, 4.2 + h, rng.range(2.6, 4.2), ROOFS[rng.int(ROOFS.length)]!, color);
      else {
        parapet(g, b, '#77726a', 0.8);
        rooftop(g, rng, b);
      }
      // A balcony of carved wood along the upper floor.
      screens(g, side, x - 1.12, z - L * 0.05, L * 0.9, 4.54, 0.84);
      g.detail(() => {
        g.as(FAC.CONCRETE, 0.6);
        g.box(side * (x - 0.6), 4.45, z - L / 2, 1.2, 0.18, L * 0.9, '#5a3f2a');
        g.box(side * (x - 1.15), 5.35, z - L / 2, 0.08, 0.1, L * 0.9, '#6b4a30');
        for (let k = 0.6; k < L * 0.9; k += 1.3) g.box(side * (x - 1.15), 4.95, z - L * 0.05 - k, 0.08, 0.9, 0.08, '#6b4a30');
      });
      z -= l;
    }
    for (let q = -5; q > -CHUNK + 3; q -= rng.range(9, 16)) plant(g, rng, side * 16.6, q, rng.range(6.5, 9.5), ['poplar', 'chinar', 'poplar', 'poplar']);
    poles(g, side * 15.4, '#4a3b2e');
    ground(g, side, [19.6, 34, 58, 80, 110, 160, 240, 420], hill, (d) => ({ color: d < 50 ? DUST : GRASS, param: d < 50 ? 0.85 : 0.2 }));
    forest(g, rng, side, 46, 62, 150, hill, [12, 18]);
    if (rng.chance(0.7)) hut(g, rng, side, rng.range(52, 66), -rng.range(15, 130), hill(66, -80) + 0.5);
  }
};

/** A row of pinjrakari screens along a wall, and the roof edge of carved wood above it. */
const screens = (g: GeoBuilder, side: number, d: number, z: number, l: number, y: number, h: number): void => {
  const x = side * d;
  g.as(FAC.LATTICE);
  if (side > 0) g.quad([x, y, z - l], [x, y, z], [x, y + h, z], [x, y + h, z - l], '#7a4f30');
  else g.quad([x, y, z], [x, y, z - l], [x, y + h, z - l], [x, y + h, z], '#7a4f30');
};

const TIN = ['#8d3527', '#9aa3a8', '#2f5e48', '#7d2f25', '#a4aaae', '#5f6d74'];
/**
 * A house of the valley: rubble below, old brick laced with timber above, a closed balcony of carved
 * screens hung on the front, and a steep tin roof that snow slides off. d is its front wall.
 */
const kashmirHouse = (g: GeoBuilder, rng: Rng, side: number, d: number, z: number, y: number): void => {
  const w = rng.range(9, 11.5), l = 3.6 * (3 + rng.int(2)), floors = 2 + rng.int(2), h = 3.15 * floors, top = y + 0.9 + h;
  const wood = ['#5a3a24', '#6b472c', '#4a3020'][rng.int(3)]!, brick = LAND.bricks[rng.int(LAND.bricks.length)]!;
  g.as(FAC.STONES);
  g.box(side * (d + w / 2), y + 0.1, z - l / 2, w + 0.3, 1.6, l + 0.3, '#a9a296');
  block(g, { side, x: d, z, w, l, y0: y + 0.9, h, color: brick, style: FAC.FLATS, seed: rng.range(0.52, 0.98) });
  // Beams between the floors keep the walls together when the earth shakes.
  g.as(FAC.CONCRETE, 0.6);
  for (let k = 1; k <= floors; k++) g.box(side * (d + w / 2), y + 0.9 + k * 3.15 - 0.1, z - l / 2, w + 0.16, 0.2, l + 0.16, wood);
  const by = y + 0.9 + 3.15 * (floors - 1), bl = l * 0.62, bz = z - l * 0.19, out = 1.35;
  g.box(side * (d - out / 2), by - 0.02, bz - bl / 2, out, 0.22, bl, wood);
  g.box(side * (d - out / 2 - 0.1), by + 2.72, bz - bl / 2, out + 0.4, 0.16, bl + 0.4, wood);
  screens(g, side, d - out, bz, bl, by + 0.1, 1.0);
  screens(g, side, d - out, bz, bl, by + 2.1, 0.55);
  g.detail(() => {
    g.as(FAC.CONCRETE, 0.6);
    for (let k = 0; k <= 6; k++) g.box(side * (d - out), by + 1.35, bz - (bl * k) / 6, 0.14, 2.7, 0.14, wood);
    // Brackets that carry it, and a pointed board along the eaves.
    for (let k = 0; k <= 3; k++) g.bar([side * d, by - 1.1, bz - (bl * (k + 0.15)) / 3.3], [side * (d - out + 0.15), by - 0.1, bz - (bl * (k + 0.15)) / 3.3], 0.07, wood);
    g.box(side * (d - 0.72), top - 0.16, z - l / 2, 0.06, 0.34, l + 1.4, wood);
  });
  gable(g, side, d, z, w, l, top, rng.range(5.2, 6.6), TIN[rng.int(TIN.length)]!, wood);
  // A window in the attic, with a roof of its own.
  g.as(FAC.LATTICE);
  for (const [at, turn] of [[z + 0.05, 1], [z - l - 0.05, -1]] as const) {
    const m = side * (d + w / 2), a = m - turn * 1.1, b = m + turn * 1.1;
    g.quad([a, top + 0.5, at], [b, top + 0.5, at], [b, top + 2.1, at], [a, top + 2.1, at], '#7a4f30');
  }
};

const RICE = ['#e6c652', '#c9bd4a', '#f0cc5c', '#a9b145', '#f4c95a', '#d4bf4c'];
const EARS = ['#f6ecb8', '#dde39c', '#fff2c4', '#e8dc98'];
/** Where one terrace ends and the next one begins, m from the middle of the road. */
const STEPS = [16, 28, 41, 55, 70, 87, 106];
/** The floor of the Kashmir valley in September: apples ripe on one side, rice turning gold on the other. */
export const valley = (g: GeoBuilder, rng: Rng, index: number): void => {
  const level = (d: number): number => {
    let k = 0;
    while (k < STEPS.length - 1 && d >= STEPS[k + 1]!) k++;
    return 0.1 + k * 0.62;
  };
  const far = 0.1 + (STEPS.length - 2) * 0.62;
  const hill: Height = (d, z) => far + Math.max(0, d - 170) * 0.3 * (0.8 + 0.25 * wave(z, 1, 1.4)) + rough(z, d, 3) * Math.min(5, Math.max(0, d - 120) * 0.06);
  for (const side of [-1, 1]) {
    const orchard = (index % 2 === 0) === side < 0;
    // Grass and a ditch between the rail and the trees that line the road.
    ground(g, side, [BARRIER_D, 9.5, 12.4, 13.4, STEPS[0]!], (d) => (d < 9 ? -0.03 : d < 12 ? 0.05 : d < 14 ? -0.55 : 0.1), (d) => ({ color: '#6b7a40', param: d < 9 ? 0.6 : 0.1 }));
    const houses: [number, number][] = [];
    const n = index === 2 ? 3 : 1;
    for (let k = 0; k < n; k++) houses.push([rng.range(22, index === 2 ? 26 : 44), -(12 + (k + rng.range(0.15, 0.6)) * ((CHUNK - 24) / n))]);
    const free = (d: number, z: number, r: number): boolean => houses.every(([a, b]) => d < a - r - 2 || d > a + 12 + r || z > b + r + 1 || z < b - 17 - r);
    for (const [d, z] of houses) {
      kashmirHouse(g, rng, side, d, z, level(d) - 0.1);
      grow(g, rng, 'chinar', side * (d + rng.range(-1, 4)), z + 7, rng.range(12, 16), level(d));
    }
    for (let k = 0; k + 1 < STEPS.length; k++) {
      const a = STEPS[k]!, b = STEPS[k + 1]!, y = level(a), lo = side * a, hi = side * b, L = Math.min(lo, hi), R = Math.max(lo, hi);
      for (let j = 0; j < 4; j++) {
        const color = orchard ? ['#5f7a34', '#688238', '#587030'][rng.int(3)]! : RICE[rng.int(RICE.length)]!, bare = orchard ? 0.16 : rng.range(0, 0.06);
        for (let q = j * 4; q < j * 4 + 4; q++) {
          const z0 = -q * STEP, z1 = z0 - STEP;
          g.as(FAC.TURF, bare);
          g.quad([L, y, z0], [R, y, z0], [R, y, z1], [L, y, z1], color);
          // The bank up to the next terrace.
          g.as(FAC.TURF, 0.55);
          if (side > 0) g.quad([hi, y, z1], [hi, y, z0], [hi + 0.3, y + 0.62, z0], [hi + 0.3, y + 0.62, z1], '#7d7348');
          else g.quad([hi, y, z0], [hi, y, z1], [hi - 0.3, y + 0.62, z1], [hi - 0.3, y + 0.62, z0], '#7d7348');
        }
        if (!orchard && j) {
          g.as(FAC.TURF, 0.35);
          g.box(side * (a + b) / 2, y + 0.08, -j * 4 * STEP, b - a, 0.34, 0.7, '#76793f');
        }
      }
    }
    ground(g, side, [STEPS[STEPS.length - 1]!, 130, 170, 210, 260, 340, 440], hill, (d) => ({ color: d < 170 ? '#8a9040' : '#56663a', param: d < 170 ? 0.08 : 0.25 }));
    if (orchard) {
      wall(g, side, 14.7, 0, 0.95, 0.5);
      // Planted in rows, and never quite in line.
      for (let d = 18.5; d < 84; d += d < 50 ? 6 : 8.5) for (let z = 3; z < CHUNK; z += d < 50 ? 6.1 : 8.4) {
        const x = d + rng.range(-0.6, 0.6), at = -z - rng.range(-0.6, 0.6);
        if (free(x, at, 1.5) && !rng.chance(0.05)) grow(g, rng, 'apple', side * x, at, rng.range(4.3, 5.6), level(x) - 0.05);
      }
    } else {
      // Ears of rice stand up at the edge of each field.
      for (let k = 0; k < 4; k++) for (let i = 0; i < 44 - k * 6; i++) {
        const d = STEPS[k]! + rng.next() ** 2 * 7 + 0.4, z = -rng.range(0, CHUNK);
        if (free(d, z, 0.4)) g.plant('reeds', side * d, level(d) - 0.12, z, rng.range(0.85, 1.25), EARS[rng.int(EARS.length)]!, rng.chance(0.5));
      }
      for (let i = 0; i < 5; i++) {
        const d = rng.range(34, 100), z = -rng.range(5, CHUNK - 5);
        if (free(d, z, 5)) grow(g, rng, rng.chance(0.6) ? 'willow' : 'chinar', side * d, z, rng.range(8, 12), level(d) - 0.1);
      }
    }
    // Poplars along the road, a plane tree here and there, and long rows of them out in the fields.
    for (let z = 4; z < CHUNK; z += 7.4) {
      if (rng.chance(0.14)) continue;
      const big = rng.chance(0.13), at = -z - rng.range(-0.7, 0.7);
      grow(g, rng, big ? 'chinar' : 'poplar', side * rng.range(10.9, 11.6), at, big ? rng.range(11, 14) : rng.range(14, 21), 0);
    }
    for (const d of [109, 158]) for (let z = 2; z < CHUNK; z += 6.2) if (rng.chance(0.72)) grow(g, rng, 'poplar', side * (d + rng.range(-1, 1)), -z, rng.range(15, 22), hill(d, -z) - 0.2);
    forest(g, rng, side, 60, 190, 330, hill, [15, 23]);
    scrub(g, rng, side, 8.6, 10.6, 26);
    poles(g, side * 14.1, '#5b4a3a');
    if (index === 0) milestone(g, side * 9.3, -48);
  }
  if (index === 1) board(g, -1, 8.9, -96, 3.3, 1);
};

/** Deodars on a slope. On the left a stone wall holds the hill back, on the right it falls to a stream. */
export const pineForest = (g: GeoBuilder, rng: Rng, index: number): void => {
  const upper: Height = (d, z) => (d < 12 ? 0 : 1 + (d - 12) * 0.36 + Math.max(0, d - 50) * 0.22 + rough(z, d, 2) * Math.min(2.6, (d - 12) * 0.12));
  const lower: Height = (d, z) => {
    const down = -5.5 * Math.min(1, Math.max(0, (d - 11) / 26)) + Math.max(0, d - 62) * 0.42;
    return down + rough(z, d, 5) * Math.min(2.2, Math.max(0, d - 11) * 0.12);
  };
  wall(g, -1, 11.4, -0.1, 1.15, 0.6);
  ground(g, -1, [BARRIER_D, 11.4], () => -0.02, () => ({ color: DUST, param: 0.75 }));
  ground(g, -1, [12, 16, 24, 36, 52, 80, 125, 200, 330], (d, z) => (d < 12.1 ? 1 : upper(d, z)), (d) => ({ color: d < 30 ? GRASS : '#5c6c42', param: d < 60 ? 0.42 : 0.15 }));
  ground(g, 1, [BARRIER_D, 11, 15, 22, 32, 46, 62, 90, 140, 210, 330], lower, (d) => ({ color: d < 11.5 ? DUST : GRASS, param: d < 11.5 ? 0.8 : 0.35 }));
  forest(g, rng, -1, 96, 13.5, 120, upper, [13, 21]);
  forest(g, rng, 1, 92, 12.5, 150, lower, [13, 21]);
  boulders(g, rng, -1, 7, 14, 40, upper, 1.3);
  boulders(g, rng, 1, 5, 12, 40, lower, 1.1);
  scrub(g, rng, -1, 8.6, 11.2, 26);
  scrub(g, rng, 1, 8.6, 12.5, 30);
  if (index === 1) board(g, -1, 8.9, -70, 3.3, 1);
  if (index === 2) milestone(g, 9.3, -40);
};

/** The river runs beside the road. */
export const gorge = (g: GeoBuilder, rng: Rng, index: number): void => {
  const LOW = -6.5;
  const bank: Height = (d, z) => {
    if (d < 9.4) return -0.02;
    if (d < 20) return LOW * Math.min(1, (d - 9.4) / 9) + rough(z, d, 3) * 0.9 - (d > 19 ? 1.2 : 0);
    return LOW - 1.2 + Math.max(0, d - 57) * 0.62 + rough(z, d, 4) * Math.min(5, Math.max(0, d - 54) * 0.16);
  };
  const upper: Height = (d, z) => (d < 12 ? 0 : 3.3 + (d - 12) * 0.62 + rough(z, d, 6) * Math.min(4, (d - 12) * 0.18));
  wall(g, -1, 10.8, -0.1, 3.3, 0.8);
  posts(g, 1, 8.9, 5);
  ground(g, -1, [BARRIER_D, 10.8], () => -0.02, () => ({ color: DUST, param: 0.85 }));
  ground(g, -1, [11.6, 15, 22, 34, 52, 80, 130, 220], (d, z) => (d < 12 ? 3.2 : upper(d, z)), (_d, _y, up) => ({ color: up < 0.8 ? DRY : GRASS, param: up < 0.82 ? 0.7 : 0.35 }));
  ground(g, 1, [BARRIER_D, 9.3, 13, 17, 20.5, 24], bank, (d) => ({ color: '#b3aa9c', param: d < 10 ? 0 : 0.1 }), FAC.ROCK);
  ground(g, 1, [52, 58, 66, 80, 105, 150, 230, 340], bank, (d, _y, up) => ({ color: d < 60 ? '#a89a86' : GRASS, param: d < 60 ? 0.95 : up < 0.8 ? 0.6 : 0.25 }));
  g.as(FAC.WATER, 1);
  for (let z = 0; z < CHUNK; z += 40) g.quad([16, LOW - 0.6, -z], [62, LOW - 0.6, -z], [62, LOW - 0.6, -z - 40], [16, LOW - 0.6, -z - 40], '#3f6f6c');
  boulders(g, rng, 1, 26, 17, 26, () => LOW - 0.6, 1.7);
  boulders(g, rng, 1, 12, 28, 54, () => LOW - 0.9, 1.5);
  forest(g, rng, -1, 60, 14, 90, upper, [12, 19]);
  forest(g, rng, 1, 100, 60, 190, bank, [13, 20]);
  scrub(g, rng, -1, 8.6, 10.6, 22);
  scrub(g, rng, 1, 8.3, 9.2, 16);
  for (let i = 0; i < 5; i++) grow(g, rng, 'willow', rng.range(12, 15), -rng.range(5, 155), rng.range(6, 8.5), -3);
  if (index === 1) board(g, -1, 8.6, -96, 3.5, 2);
};

/** The high pass: slate on one side, nothing on the other. */
export const pass = (g: GeoBuilder, rng: Rng, index: number): void => {
  const crest: Height = (_d, z) => 25 + 6 * wave(z, 1, 1) + 3 * wave(z, 3, 0.4);
  const above: Height = (d, z) => crest(0, z) + (d - 20) * 0.55 + rough(z, d, 7) * 4;
  const drop: Height = (d, z) => {
    if (d < 11.2) return -0.02;
    if (d < 70) return -52 * ((d - 11.2) / 58.8) ** 0.72 + rough(z, d, 8) * Math.min(5, (d - 11.2) * 0.3);
    return -52 + Math.max(0, d - 118) * 0.74 + rough(z, d, 9) * Math.min(11, Math.max(2, (d - 90) * 0.12));
  };
  ground(g, -1, [BARRIER_D, 11.6], (d) => (d > 10 ? 0.25 : -0.02), () => ({ color: '#9c9184', param: 1 }));
  cliff(g, -1, 10.6, -0.3, crest, 0.2, '#c9c0b2', 3);
  ground(g, -1, [24, 34, 60, 110, 190], above, (_d, _y, up) => ({ color: DRY, param: up < 0.85 ? 0.75 : 0.4 }));
  ground(g, 1, [BARRIER_D, 11.1, 14, 20, 30, 46, 70, 100, 135, 180, 250, 360], drop, (d, _y, up) => ({ color: d < 60 ? '#b0a390' : '#9b9468', param: d < 60 ? 0.9 : up < 0.8 ? 0.75 : 0.4 }));
  // Blocks painted black and yellow stand at the very edge.
  g.as(FAC.CONCRETE, 2.4);
  for (let z = 1.5; z < CHUNK; z += 4) g.box(9.7, 0.4, -z, 0.5, 0.85, 1.9, '#8a8a86');
  boulders(g, rng, -1, 22, 9.4, 11, () => 0, 0.55);
  boulders(g, rng, 1, 8, 12, 22, drop, 1.2);
  forest(g, rng, 1, 40, 120, 260, drop, [12, 18]);
  forest(g, rng, -1, 14, 26, 60, above, [9, 14]);
  scrub(g, rng, 1, 9.9, 13, 16, -0.1);
  if (index === 1) board(g, 1, 9.9, -60, 3.4, 1);
  if (index === 2) milestone(g, 9.2, -100);
};

/** A high meadow with firs, huts, and nothing in the way of the mountains. */
export const meadow = (g: GeoBuilder, rng: Rng, index: number): void => {
  for (const side of [-1, 1]) {
    const h: Height = (d, z) => {
      const k = Math.max(0, d - 12);
      return -0.02 + Math.min(1, k / 40) * (1.6 + 1.5 * wave(z, 2, side + d * 0.03) + 0.7 * wave(z, 5, d * 0.09)) + Math.max(0, d - 60) * 0.1 + Math.max(0, d - 130) * 0.28;
    };
    ground(g, side, [BARRIER_D, 10, 14, 22, 34, 52, 78, 115, 170, 260, 400], h, (d) => ({ color: d < 9 ? DUST : d < 150 ? '#76844f' : '#5c6c42', param: d < 9 ? 0.7 : 0.12 }));
    forest(g, rng, side, 60, 105, 210, h, [15, 23], ['spruce', 'deodar', 'spruce']);
    // Single firs close by give the wide grass its size.
    for (let i = 0; i < 7; i++) {
      const d = rng.range(14, 60), z = -rng.range(4, CHUNK - 4);
      grow(g, rng, rng.chance(0.7) ? 'spruce' : 'kail', side * d, z, rng.range(12, 21), h(d, z) - 0.2);
    }
    if (rng.chance(0.75)) {
      const d = rng.range(36, 58), z = -rng.range(20, 130);
      hut(g, rng, side, d, z, h(d, z));
    }
    scrub(g, rng, side, 8.6, 13, 40);
    scrub(g, rng, side, 13, 26, 26, 0.3);
    boulders(g, rng, side, 5, 13, 50, h, 0.9);
    // A fence of split logs.
    g.as(FAC.CONCRETE, 0.5);
    g.detail(() => {
      for (let z = 2; z < CHUNK; z += 4) g.box(side * 12.6, 0.62, -z, 0.14, 1.35, 0.14, '#6f573f');
      for (let z = STEP; z < CHUNK; z += STEP * 2) for (const y of [0.55, 1.05]) g.box(side * 12.6, y, -z, 0.07, 0.11, STEP * 2, '#7d6449');
    });
    chevrons(g, side);
  }
  if (index === 0) board(g, -1, 9, -100, 3.3, 2);
};

// --- The plains of India ---------------------------------------------------------------------------

/** A steel lattice mast. Its wires hang to the next one, a chunk further on. */
const pylon = (g: GeoBuilder, x: number, z: number): void => {
  const H = 31, c = '#9aa2a8', leg = (t: number): number => 3.4 * (1 - t) ** 1.25 + 0.5;
  g.as(FAC.METAL);
  for (let k = 0; k < 5; k++) {
    const a = k / 5, b = (k + 1) / 5;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const p: V3 = [x + i * leg(a), a * H, z + j * leg(a)], q: V3 = [x + i * leg(b), b * H, z + j * leg(b)];
      g.bar(p, q, 0.12, c);
      if (j > 0) g.bar(p, [x - i * leg(b), b * H, z + leg(b)], 0.06, c);
    }
  }
  for (const y of [21, 25.5, 30]) {
    g.bar([x - 6, y, z], [x + 6, y, z], 0.16, c);
    g.as(FAC.PLAIN);
    for (const dx of [-5.8, 5.8]) {
      let from: V3 = [x + dx, y - 1.6, z];
      for (let k = 1; k <= 6; k++) {
        const t = k / 6, to: V3 = [x + dx, y - 1.6 - Math.sin(Math.PI * t) * 6, z - CHUNK * t];
        g.bar(from, to, 0.035, '#23262a');
        from = to;
      }
    }
    g.as(FAC.METAL);
  }
};

const CROPS = ['#7d9a42', '#8ea24a', '#6d8c3c', '#a89c55', '#768f44'];
/** Fields in plots with low banks between them. Some still stand under water. */
const plots = (g: GeoBuilder, rng: Rng, side: number, from: number, to: number, wet: number): void => {
  for (let z = 0; z < CHUNK; z += 40) {
    for (let d = from; d < to; ) {
      const w = rng.range(26, 44), lo = Math.min(side * d, side * (d + w - 1.2)), hi = Math.max(side * d, side * (d + w - 1.2));
      if (rng.chance(wet)) g.as(FAC.WATER, 0);
      else g.as(FAC.TURF, rng.range(0, 0.16));
      g.quad([lo, 0.03, -z - 0.6], [hi, 0.03, -z - 0.6], [hi, 0.03, -z - 39.4], [lo, 0.03, -z - 39.4], CROPS[rng.int(CROPS.length)]!);
      d += w;
    }
  }
};

/** Flat green country: paddy, pylons, rows of eucalyptus, a kiln, an eating house. */
export const fields = (g: GeoBuilder, rng: Rng): void => {
  for (const side of [-1, 1]) {
    plots(g, rng, side, 24, 210, side > 0 ? 0.16 : 0.08);
    // A row of trees along the ditch, never without gaps.
    const row: Plant = rng.chance(0.55) ? 'eucalyptus' : 'neem';
    for (let z = 4; z < CHUNK; z += 9) if (rng.chance(0.62)) grow(g, rng, row, side * rng.range(20.8, 22.4), -z, row === 'neem' ? rng.range(8, 11) : rng.range(14, 19));
    for (let i = 0; i < 26; i++) plant(g, rng, side * rng.range(60, 215), -rng.range(0, CHUNK), rng.range(8, 12), ['neem', 'neem', 'eucalyptus', 'bamboo']);
    for (let i = 0; i < 12; i++) grow(g, rng, 'reeds', side * rng.range(20, 23.5), -rng.range(0, CHUNK), rng.range(1.4, 2.4));
    for (let i = 0; i < 16; i++) grow(g, rng, 'oleander', side * rng.range(19.6, 20.6), -rng.range(0, CHUNK), rng.range(1.3, 2));
    if (rng.chance(0.4)) dhaba(g, rng, side, -rng.range(25, 135));
    if (rng.chance(0.4)) {
      const x = side * rng.range(95, 150), z = -rng.range(30, 130);
      g.as(FAC.CONCRETE, 0.8);
      g.taper(z, 4, 2, 0, 0, 27, 4, 2, '#a35b3c', x);
      g.box(x, 1.4, z, 30, 2.8, 18, '#9c5a3e');
    }
    milestone(g, side * 15.6, -CHUNK * 0.62);
  }
  pylon(g, 58, -CHUNK * 0.3);
};

/** Old trees meet over the road, their feet painted white and red. */
export const treeTunnel = (g: GeoBuilder, rng: Rng): void => {
  for (const side of [-1, 1]) {
    for (let z = 5; z < CHUNK; z += 10.6) {
      if (rng.chance(0.08)) continue;
      grow(g, rng, 'neem', side * rng.range(10.4, 11.2), -z - rng.range(-1.2, 1.2), rng.range(15, 19), 0, true);
    }
    for (let i = 0; i < 9; i++) plant(g, rng, side * rng.range(20, 34), -rng.range(0, CHUNK), rng.range(9, 12), ['neem', 'bamboo', 'eucalyptus']);
    for (let i = 0; i < 20; i++) plant(g, rng, side * rng.range(90, 190), -rng.range(0, CHUNK), rng.range(9, 13), ['neem', 'neem', 'eucalyptus']);
    plots(g, rng, side, 36, 200, 0.06);
    if (rng.chance(0.5)) dhaba(g, rng, side, -rng.range(30, 120));
    milestone(g, side * 9.4, -CHUNK * 0.75);
    scrub(g, rng, side, 8.7, 14.5, 44);
    chevrons(g, side);
  }
};
