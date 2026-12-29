import { BARRIER_D, CHUNK_LENGTH as CHUNK, type Pass } from '../config/road';
import type { Rng } from '../core/Rng';
import { FAC, type GeoBuilder } from './GeoBuilder';
import { boulders, forest, type Height, hut, rough } from './countryside';
import { chevron, grow, LAND, milestone } from './roadside';

/**
 * The pass above Gulmarg and Pahalgam: a road cut into a wall of snow and deodars, with nothing on the
 * other side. Which side is which changes over in every hairpin. config/road.ts says what comes where.
 */
type Curve = readonly (readonly [d: number, y: number])[];
const along = (c: Curve, d: number): number => {
  let k = 1;
  while (k < c.length - 1 && c[k]![0] < d) k++;
  const [a, p] = c[k - 1]!, [b, q] = c[k]!;
  return p + ((q - p) * (d - a)) / (b - a);
};
const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Heights from the edge of the road outward. HILL and DROP are the mountain, the others lead over to what comes next. */
const HILL: Curve = [[10, 0.3], [10.8, 2.3], [11.9, 2.9], [12.7, 6], [20, 9.4], [62, 29], [74, 26], [100, -40], [400, -130]];
const LOW_HILL: Curve = [[10, 0.3], [12.6, 1.3], [62, 7], [74, 5], [100, -45], [400, -130]];
const DROP: Curve = [[10, 0.25], [11, -2], [12.6, -16], [15, -29], [19, -39], [25, -48], [36, -60], [50, -72], [72, -88], [100, -106], [140, -114], [210, -104], [300, -64], [390, -20]];
const SLOPE: Curve = [[10, 0.25], [12.6, -2], [25, -9], [38, -15], [50, -21], [72, -35], [100, -62], [140, -92], [210, -104], [300, -64], [390, -20]];
const FLAT: Curve = [[10, 0.1], [60, 0.4], [390, 80]];

/** The columns of the ground. Close together where rock breaks off, far apart in the valley. */
const ROCK = [BARRIER_D - 0.7, 8.6, 9.4, 10.1, 11, 12, 13.2, 15, 19, 25];
const LAND_UP = [20, 28, 40, 52, 62, 74, 100], LAND_DOWN = [25, 36, 50, 72, 100, 140, 200, 290, 390], LAND_IN = [20, 30, 44, 62, 90, 140];

const SNOWY = '#6b7450', STONE = '#a59d92';

/** One side of one piece: its height, how far out it reaches, and how much of it is hill and not drop. */
interface Side { h: Height; reach: (d: number, u: number) => number; land: readonly number[] }

const sideOf = (kind: Pass, inside: boolean): Side => {
  // Snow the plough threw aside lies along the rail.
  const bank = (d: number, z: number): number => (d < 7.9 ? -0.07 : d < 10 ? 0.12 + 0.3 * Math.sin(((d - 7.9) / 2.1) * Math.PI) * (0.8 + 0.5 * rough(z, d, 4)) : 0);
  const shape = (high: (d: number, u: number) => number): Height => (d, z) =>
    d < 10 ? bank(d, z) : high(d, -z / CHUNK) + rough(z, d, inside ? 2 : 7) * Math.min(3.2, (d - 10) * 0.42);
  const all = (d: number): number => d;
  if (kind === 'hairpin') {
    if (inside) return {
      h: shape((d, u) => mix(along(LOW_HILL, d), along(SLOPE, d), smooth((u - 0.2) / 0.6))),
      // In the bend there is hardly room for this, but at both ends the next stretch of road is close by.
      reach: (d, u) => (d < 20 ? d : 20 + (d - 20) * mix(0.35, 1, smooth(u / 0.3) * smooth((1 - u) / 0.3))), land: LAND_IN,
    };
    return {
      h: shape((d, u) => mix(along(DROP, d), along(HILL, d), smooth((u - 0.28) / 0.42))),
      reach: (d, u) => (d < 62 ? d : 62 + (d - 62) * mix(1, 0.116, smooth((u - 0.3) / 0.5))), land: LAND_DOWN,
    };
  }
  if (inside) {
    const low = (u: number): number => (kind === 'before' ? smooth((u - 0.45) / 0.55) : 0);
    const flat = (u: number): number => (kind === 'enter' ? 1 - smooth(u * 1.6) : kind === 'leave' ? smooth(u * 1.6 - 0.6) : 0);
    return { h: shape((d, u) => mix(mix(along(HILL, d), along(LOW_HILL, d), low(u)), along(FLAT, d), flat(u))), reach: all, land: LAND_UP };
  }
  const gentle = (u: number): number => (kind === 'after' ? 1 - smooth(u / 0.7) : 0);
  const flat = (u: number): number => (kind === 'enter' ? 1 - smooth(u * 1.4) : kind === 'leave' ? smooth(u * 1.4 - 0.4) : 0);
  return { h: shape((d, u) => mix(mix(along(DROP, d), along(SLOPE, d), gentle(u)), along(FLAT, d), flat(u))),
    // Right behind a hairpin the road just left lies close below, so this side starts narrow.
    reach: kind === 'after' ? (d, u) => (d < 62 ? d : 62 + (d - 62) * mix(0.1, 1, smooth(u / 0.7))) : all, land: LAND_DOWN };
};

/** A strip of mountain. The inner part is rock, and its picture runs up the wall instead of being pulled down it. */
const slope = (g: GeoBuilder, side: number, d: readonly number[], s: Side, rows: number, rock: boolean, rises: boolean): void => {
  const n = d.length - 1;
  g.as(rock ? FAC.ROCK : FAC.TURF);
  g.sheet(n, rows, (i, j) => {
    const at = d[Math.min(n, Math.max(0, side > 0 ? i : n - i))]!, z = (-j / rows) * CHUNK, x = s.reach(at, Math.min(1, Math.max(0, j / rows)));
    return [side * x, s.h(x, z), z];
  }, (_p, up) => (rock ? { color: STONE, param: Math.max(0, up[1]) } : { color: SNOWY, param: up[1] < 0.8 ? 0.75 : 0.35 }), (p) => (rock ? [-p[2], p[1] + (rises ? 1 : -1) * Math.abs(p[0])] : [p[0], -p[2]]));
};

/** Steel on short posts, cut finely where the road turns. */
const rail = (g: GeoBuilder, side: number, step: number): void => {
  const x = side * BARRIER_D;
  for (let z = 0; z < CHUNK; z += step) {
    const mid = -z - step / 2;
    g.as(FAC.METAL);
    g.box(x + side * 0.12, 0.62, mid, 0.05, 0.3, step, '#8d949c');
    g.detail(() => {
      g.box(x + side * 0.22, 0.38, -z - 0.5, 0.1, 0.78, 0.1, '#5a6068');
      if (step > 4) g.box(x + side * 0.22, 0.38, -z - 0.5 - step / 2, 0.1, 0.78, 0.1, '#5a6068');
      g.as(FAC.LAMP, 1.5);
      if (z % 8 === 0) g.box(x + side * 0.03, 0.62, -z - 0.2, 0.04, 0.1, 0.12, side > 0 ? '#ff9a2c' : '#e6edff');
    });
  }
};

/** One piece of the pass with the mountain on one side: 1 is right, -1 left. */
export const mountain = (g: GeoBuilder, rng: Rng, kind: Pass, hill: 1 | -1, index: number): void => {
  const bend = kind === 'hairpin', rows = bend ? 32 : 20;
  const up = sideOf(kind, true), down = sideOf(kind, false);
  rail(g, 1, bend ? 4 : 8);
  rail(g, -1, bend ? 4 : 8);
  // Stones painted black and yellow stand at the very edge, and boards show the way round.
  const edge = -hill;
  g.as(FAC.CONCRETE, 2.4);
  for (let z = 1.5; z < CHUNK * (bend ? 0.55 : 1); z += bend ? 4 : 8) g.box(edge * 9.1, 0.42, -z, 0.42, 0.8, 1.5, '#8a8a86');
  if (bend) for (let z = 20; z < 150; z += 13) chevron(g, edge * 8.5, -z, edge);
  for (const [side, s] of [[hill, up], [edge, down]] as const) {
    slope(g, side, ROCK, s, rows, true, s === up);
    slope(g, side, s.land[0]! < ROCK[ROCK.length - 1]! ? [ROCK[ROCK.length - 1]!, ...s.land.slice(1)] : s.land, s, rows, false, false);
  }
  const root = (s: Side): Height => (d, z) => s.h(d, z) - (Math.abs(s.h(d + 0.7, z) - s.h(d - 0.7, z)) > 1.6 ? 1.6 : 0.3);
  if (bend) {
    // Inside the bend: a dense stand of firs, so the road comes back out of the trees.
    forest(g, rng, hill, 76, 15, 84, (d, z) => up.h(d, z) - 0.3, [13, 20]);
    for (let i = 0; i < 120; i++) {
      const u = rng.next(), wide = 1 - smooth((u - 0.3) / 0.5), d = 14 + rng.next() ** 1.6 * mix(46, 300, wide);
      forest(g, rng, edge, 1, d, d + 0.1, () => down.h(d, -u * CHUNK) - 0.4, d > 100 ? [18, 26] : [13, 21], undefined, -u * CHUNK);
    }
    return;
  }
  forest(g, rng, hill, 46, 13.4, 24, root(up), [12, 19]);
  forest(g, rng, hill, 104, 20, 72, root(up), [15, 23]);
  // Some hold on to the rock right below the road, and their tops reach over the rail.
  forest(g, rng, edge, 13, 10.9, 13.2, root(down), [13, 20]);
  if (kind === 'after') {
    // Trees stand where the ground is, and that gets wider along the piece.
    for (let i = 0; i < 230; i++) {
      const u = rng.next(), d = 13 + rng.next() ** 1.6 * 370, x = down.reach(d, u);
      grow(g, rng, LAND.wild[rng.int(LAND.wild.length)]!, edge * x, -u * CHUNK, rng.range(15, 24), root(down)(d, -u * CHUNK) - 0.2);
    }
  } else {
    forest(g, rng, edge, 96, 22, 110, root(down), [16, 25]);
    forest(g, rng, edge, 60, 105, 220, root(down), [20, 30]);
    forest(g, rng, edge, 120, 200, 388, root(down), [22, 33]);
  }
  boulders(g, rng, hill, 7, 9.7, 12, up.h, 0.8);
  boulders(g, rng, edge, 6, 25, 60, down.h, 2.6);
  if (index === 1 && kind === 'ledge') milestone(g, edge * 9, -70);
  if (kind === 'enter' || kind === 'leave') hut(g, rng, hill, 26, kind === 'enter' ? -26 : -128, up.h(30, kind === 'enter' ? -26 : -128) - 0.4);
};
