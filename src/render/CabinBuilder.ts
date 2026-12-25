import { BufferGeometry, Color } from 'three';
import type { V3 } from './GeoBuilder';
import { weld } from './weld';

/** glow above 0 lights up by itself. weave draws carbon fibre. */
export interface Skin {
  color: string;
  rough: number;
  metal?: number;
  glow?: number;
  weave?: boolean;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Turns a point around the x, then the y axis. */
export const turn = (p: V3, rx: number, ry: number): V3 => {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
  const y = p[1] * cx - p[2] * sx, z = p[1] * sx + p[2] * cx;
  return [p[0] * cy + z * sy, y, -p[0] * sy + z * cy];
};

/** Collects the smooth surfaces of a car's inside. Built for a driver on the left. */
export class CabinBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private mat: number[] = [];
  private c = new Color();

  /**
   * A grid of points becomes one smooth surface. Its front looks along want, a direction or a function
   * of the point. loop joins the first and last column.
   */
  sheet(grid: V3[][], skin: Skin, want: V3 | ((p: V3) => V3), loop = false): this {
    const nr = grid.length, nc = grid[0]!.length;
    const acc: V3[][] = grid.map((r) => r.map((): V3 => [0, 0, 0]));
    let facing = 0;
    const tri = (a: [number, number], b: [number, number], c: [number, number]): void => {
      const A = grid[a[0]]![a[1]]!, n = cross(sub(grid[b[0]]![b[1]]!, A), sub(grid[c[0]]![c[1]]!, A));
      facing += dot(n, typeof want === 'function' ? want(A) : want);
      for (const [i, j] of [a, b, c]) {
        const o = acc[i]![j]!;
        o[0] += n[0];
        o[1] += n[1];
        o[2] += n[2];
      }
    };
    for (let i = 0; i < nr - 1; i++) {
      for (let j = 0; j < nc - 1; j++) {
        tri([i, j], [i + 1, j], [i + 1, j + 1]);
        tri([i, j], [i + 1, j + 1], [i, j + 1]);
      }
    }
    if (loop) {
      for (const r of acc) {
        const a = r[0]!, b = r[nc - 1]!;
        for (let k = 0; k < 3; k++) a[k] = b[k] = a[k]! + b[k]!;
      }
    }
    const s = facing < 0 ? -1 : 1;
    this.c.set(skin.color);
    const put = (i: number, j: number): void => {
      const n = unit(acc[i]![j]!);
      this.pos.push(...grid[i]![j]!);
      this.nor.push(n[0] * s, n[1] * s, n[2] * s);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.mat.push(skin.rough, skin.metal ?? 0, skin.weave ? -1 : (skin.glow ?? 0));
    };
    for (let i = 0; i < nr - 1; i++) {
      for (let j = 0; j < nc - 1; j++) {
        const q: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]];
        if (s < 0) for (const k of [0, 3]) [q[k + 1], q[k + 2]] = [q[k + 2]!, q[k + 1]!];
        for (const [y, x] of q) put(y, x);
      }
    }
    return this;
  }

  /** A round bar along a path. radius may change along the way, t runs 0 to 1. */
  tube(path: V3[], radius: number | ((t: number) => number), skin: Skin, seg = 8, closed = false): this {
    const n = path.length;
    const rows: V3[][] = [];
    const mid: V3[] = [];
    let ref: V3 | null = null;
    for (let i = 0; i < n; i++) {
      const a = path[closed ? (i - 1 + n) % n : Math.max(0, i - 1)]!, b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!;
      const d = unit(sub(b, a));
      // Carry one side vector along, so the tube never twists.
      const seed: V3 = ref ?? (Math.abs(d[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]);
      const u = unit(sub(seed, [d[0] * dot(seed, d), d[1] * dot(seed, d), d[2] * dot(seed, d)]));
      ref = u;
      const v = cross(d, u);
      const r = typeof radius === 'number' ? radius : radius(i / (n - 1));
      rows.push(
        Array.from({ length: seg + 1 }, (_, k): V3 => {
          const c = Math.cos((k / seg) * 6.283185) * r, s = Math.sin((k / seg) * 6.283185) * r;
          return [path[i]![0] + u[0] * c + v[0] * s, path[i]![1] + u[1] * c + v[1] * s, path[i]![2] + u[2] * c + v[2] * s];
        }),
      );
      mid.push(path[i]!);
    }
    if (closed) rows.push(rows[0]!);
    const near = (p: V3): V3 => {
      let best = mid[0]!, d = Infinity;
      for (const m of mid) {
        const e = Math.hypot(...sub(p, m));
        if (e < d) {
          d = e;
          best = m;
        }
      }
      return sub(p, best);
    };
    return this.sheet(rows, skin, near, true);
  }

  /** A box with its own tilt. Corners are softened by a small bevel on the side facing the driver. */
  box(c: V3, size: V3, skin: Skin, rx = 0, ry = 0, bevel = 0.004): this {
    const [w, h, l] = [size[0] / 2, size[1] / 2, size[2] / 2];
    const b = Math.min(bevel, w * 0.6, h * 0.6, l * 0.9);
    const ring = (k: number, z: number): V3[] =>
      ([[-w + k, -h + k], [w - k, -h + k], [w - k, h - k], [-w + k, h - k], [-w + k, -h + k]] as [number, number][]).map(([x, y]) => {
        const p = turn([x, y, z], rx, ry);
        return [c[0] + p[0], c[1] + p[1], c[2] + p[2]];
      });
    const out = (p: V3): V3 => sub(p, c);
    const rings = [ring(0, -l), ring(0, l - b), ring(b, l)];
    // Each strip on its own, so the edges stay crisp.
    for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) this.sheet([[rings[i]![j]!, rings[i]![j + 1]!], [rings[i + 1]![j]!, rings[i + 1]![j + 1]!]], skin, out);
    const f = rings[2]!, k = rings[0]!;
    this.sheet([[f[0]!, f[1]!], [f[3]!, f[2]!]], skin, out);
    return this.sheet([[k[0]!, k[1]!], [k[3]!, k[2]!]], skin, out);
  }

  /** A soft cushion: a rounded rectangle that swells toward the driver. */
  pod(c: V3, w: number, h: number, l: number, skin: Skin, rx = 0, ry = 0, square = 3.5): this {
    const seg = 20;
    const ring = (size: number, z: number): V3[] =>
      Array.from({ length: seg + 1 }, (_, i): V3 => {
        const a = (i / seg) * 6.283185, x = Math.cos(a), y = Math.sin(a);
        const f = size / (Math.abs(x) ** square + Math.abs(y) ** square) ** (1 / square);
        const p = turn([(x * f * w) / 2, (y * f * h) / 2, (z - 0.5) * l], rx, ry);
        return [c[0] + p[0], c[1] + p[1], c[2] + p[2]];
      });
    return this.sheet([ring(0.96, 0), ring(1, 0.35), ring(0.96, 0.72), ring(0.84, 0.93), ring(0.6, 1), ring(0.001, 1.02)], skin, (p) => sub(p, c), true);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    const { attributes, index } = weld([
      { name: 'position', size: 3, data: this.pos }, { name: 'normal', size: 3, data: this.nor },
      { name: 'color', size: 3, data: this.col }, { name: 'aMat', size: 3, data: this.mat },
    ]);
    for (const [name, attr] of attributes) g.setAttribute(name, attr);
    return g.setIndex(index);
  }
}
