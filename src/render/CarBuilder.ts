import { BufferGeometry, Color } from 'three';
import { clamp, lerp } from '../core/math';
import { weld } from './weld';

/** aPart values, read by the car shader. */
export const PART = {
  TRIM: 0, PAINT: 1, HEAD: 2, TAIL: 3, LEFT: 4, RIGHT: 5, GLASS: 6, ALLOY: 7, RUBBER: 8, PLATE: 9, GLOSS: 10, CABIN: 11, BLUE: 12, RED: 13, LENS: 14,
} as const;
/** Added to a part on the right flank, or taken away on the left, for what only the kerb side has: bus doors. */
export const KERB = 0.25;

/** Measures of the space behind a car's windows, in metres, carried by the glass in place of its colour. */
export interface Cabin {
  /** Lower and upper edge of the side windows. */
  belt: number;
  top: number;
  /** Where the backs of the front seats stand. */
  seat: number;
  /** A wall right behind the seats, as in a van. */
  closed?: boolean;
}

export const cabinData = (c: Cabin): [number, number, number] => [c.belt, c.top, c.seat + 10 + (c.closed ? 100 : 0)];

type P3 = [number, number, number];
export type Curve = [t: number, value: number][];
export type Axis = 'front' | 'rear' | 'left' | 'right' | 'top';
type Quad = [[number, number], [number, number], [number, number], [number, number]];

/** Smooth interpolation through key points, without overshoot. */
export const curve = (k: Curve, t: number): number => {
  if (t <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) {
    const [t1, v1] = k[i]!;
    if (t > t1) continue;
    const [t0, v0] = k[i - 1]!;
    const slope = (a: number, b: number): number => (k[b]![1] - k[a]![1]) / (k[b]![0] - k[a]![0]);
    const mid = slope(i - 1, i);
    const lim = (s: number): number => (mid === 0 || s / mid < 0 ? 0 : Math.sign(mid) * Math.min(Math.abs(s), 3 * Math.abs(mid)));
    const m0 = i > 1 ? lim((slope(i - 2, i - 1) + mid) / 2) : mid;
    const m1 = i < k.length - 1 ? lim((mid + slope(i, i + 1)) / 2) : mid;
    const h = t1 - t0;
    const u = (t - t0) / h;
    return v0 * (1 + 2 * u) * (1 - u) ** 2 + m0 * h * u * (1 - u) ** 2 + v1 * u * u * (3 - 2 * u) + m1 * h * u * u * (u - 1);
  }
  return k[k.length - 1]![1];
};

/** Everything that makes one car a different car. Lengths in metres, t runs nose 0 to tail 1. */
export interface BodySpec {
  L: number;
  W: number;
  /** Ground clearance. */
  y0: number;
  /** Centre line of bonnet and boot. */
  deck: Curve;
  /** Height of the shoulder on the side. */
  belt: Curve;
  /** Half width as a share of W / 2. */
  plan: Curve;
  /** Centre line of windscreen, roof and rear glass. */
  roof: Curve;
  /** Roof half width as a share of W / 2. */
  roofW: number;
  baseW: number;
  axleF: number;
  axleR: number;
  wheelR: number;
  flare: number;
  /** Outward step at the shoulder line. */
  crease: number;
  /** How far the bonnet may sink between the wings. */
  dip?: number;
}

/** How far the nose and tail bulge out in the middle. */
const DOME = 0.05;

/** Half width of the body at t, with the hips over the wheels. */
const halfWidth = (s: BodySpec, t: number): number => {
  let w = (curve(s.plan, t) * s.W) / 2;
  for (const a of [s.axleF, s.axleR]) w += s.flare * Math.exp(-((((t - a) * s.L) / 0.42) ** 2));
  return w;
};

/** Collects smooth shells and lets flat shapes be laid onto them: windows, lamps, gaps, grilles. */
export class CarBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private part: number[] = [];
  private tris: number[] = [];
  private c = new Color();
  private bins = new Map<Axis, Map<number, number[]>>();
  /** While set, all glass that is laid belongs to this cabin. */
  cabin: Cabin | null = null;

  /** detail 1 is close up, 0 is a distant car. */
  constructor(readonly detail: number) {}

  /** A grid of points becomes a smooth shell. solid shells can receive decals. */
  private shell(rows: P3[][], color: string, part: number, solid: boolean, shade?: (p: P3) => number): void {
    const n = rows[0]!.length;
    const acc = rows.map((r) => r.map((): P3 => [0, 0, 0]));
    const faces: [number, number, number, number, number, number][] = [];
    const add = (a: [number, number], b: [number, number], c: [number, number]): void => {
      const A = rows[a[0]]![a[1]]!, B = rows[b[0]]![b[1]]!, C = rows[c[0]]![c[1]]!;
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-12) return;
      for (const [i, j] of [a, b, c]) {
        const o = acc[i]![j]!;
        o[0] += nx;
        o[1] += ny;
        o[2] += nz;
      }
      faces.push([...a, ...b, ...c]);
    };
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < n - 1; j++) {
        add([i, j], [i + 1, j], [i + 1, j + 1]);
        add([i, j], [i + 1, j + 1], [i, j + 1]);
      }
    }
    this.c.set(color);
    for (const f of faces) {
      const base = this.pos.length / 3;
      for (let k = 0; k < 3; k++) {
        const p = rows[f[k * 2]!]![f[k * 2 + 1]!]!;
        const o = acc[f[k * 2]!]![f[k * 2 + 1]!]!;
        const l = Math.hypot(...o) || 1;
        const s = shade ? shade(p) : 1;
        this.push(p, [o[0] / l, o[1] / l, o[2] / l], this.c.r * s, this.c.g * s, this.c.b * s, part);
      }
      if (solid) this.tris.push(base);
    }
    if (solid) this.bins.clear();
  }

  /** The same, but turned so that it faces a given way. For parts whose winding is easy to get wrong. */
  private facing(rows: P3[][], want: P3, color: string, part: number): void {
    let dot = 0;
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < rows[i]!.length - 1; j++) {
        const a = rows[i]![j]!, b = rows[i + 1]![j]!, c = rows[i + 1]![j + 1]!;
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        dot += (uy * vz - uz * vy) * want[0] + (uz * vx - ux * vz) * want[1] + (ux * vy - uy * vx) * want[2];
      }
    }
    this.shell(dot < 0 ? [...rows].reverse() : rows, color, part, false);
  }

  private push(p: P3, n: P3, r: number, g: number, b: number, part: number): void {
    this.pos.push(...p);
    this.nor.push(...n);
    if (this.cabin && part === PART.GLASS) this.col.push(...cabinData(this.cabin));
    else this.col.push(r, g, b);
    this.part.push(part);
  }

  /** Both halves of a symmetric shell from rows given for x ≥ 0, bottom to centre top. */
  private mirrored(half: P3[][], color: string, part: number, shade: (p: P3) => number): void {
    // Right side, then over the top and down the left, as one surface with one set of normals.
    const rows = [...half].reverse().map((r) => [...r, ...r.slice(0, -1).reverse().map((p): P3 => [-p[0], p[1], p[2]])]);
    this.shell(rows, color, part, true, shade);
  }

  /** A smooth symmetric shell of your own: rows from nose to tail, each from the sill up to the centre line, x ≥ 0. hard keeps its edges, shade darkens single points. */
  loft(half: P3[][], color: string, part: number, hard = false, shade = (p: P3): number => 0.55 + 0.45 * clamp((p[1] - 0.24) / 0.4, 0, 1)): this {
    if (!hard) this.mirrored(half, color, part, shade);
    else {
      // Row by row and strip by strip, so no two faces share a normal.
      for (let i = 0; i < half.length - 1; i++) {
        for (let j = 0; j < half[i]!.length - 1; j++) {
          this.mirrored([half[i]!, half[i + 1]!].map((r) => [r[j]!, r[j + 1]!, r[j + 1]!]), color, part, () => 1);
        }
      }
    }
    return this;
  }

  /** One flat face, corners anticlockwise for whoever looks at it. */
  quad(a: P3, b: P3, c: P3, d: P3, color: string, part: number): this {
    this.face(a, b, c, d, color, part);
    return this;
  }

  // --- Body -------------------------------------------------------------------------------------

  body(s: BodySpec): this {
    const { L, W, y0 } = s;
    const arch = s.wheelR + 0.065;
    const axles = [s.axleF, s.axleR];
    const n = Math.round(lerp(14, 58, this.detail));
    const ts = new Set<number>();
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      ts.add(lerp(u, 0.5 - 0.5 * Math.cos(Math.PI * u), 0.72));
    }
    const m = Math.round(lerp(3, 14, this.detail));
    for (const a of axles) {
      for (let i = 0; i <= m; i++) ts.add(a - (Math.cos((i / m) * Math.PI) * arch) / L);
      ts.add(a - (arch + 0.004) / L);
      ts.add(a + (arch + 0.004) / L);
    }
    const stations = [...ts].filter((t) => t >= 0 && t <= 1).sort((a, b) => a - b);
    const halfW = (t: number): number => halfWidth(s, t);
    const sill = (t: number): number => {
      for (const a of axles) {
        const dz = (t - a) * L;
        if (Math.abs(dz) <= arch) return Math.max(y0, s.wheelR + Math.sqrt(arch * arch - dz * dz));
      }
      // Bumpers tuck up slightly at both ends.
      return y0 + 0.07 * Math.max(0, 1 - Math.min(t, 1 - t) / 0.05);
    };
    const sideQ = this.detail > 0.5 ? [0, 0.12, 0.3, 0.5, 0.66, 0.74, 0.86, 1] : [0, 0.4, 1];
    const topQ = this.detail > 0.5 ? [1, 0.93, 0.8, 0.6, 0.35, 0] : [1, 0.6, 0];
    const section = (t: number): P3[] => {
      const z = (t - 0.5) * L;
      const hw = halfW(t);
      const ys = curve(s.belt, t);
      const yc = Math.max(curve(s.deck, t), ys - (s.dip ?? 0.02));
      const yb = Math.min(sill(t), ys - 0.07);
      const out: P3[] = [];
      for (const q of sideQ) {
        // Fixed heights, cut off by the arch, so the flank above the wheels stays smooth.
        const y = Math.max(lerp(y0, ys - 0.035, q), yb);
        const h = clamp((y - y0) / (ys - y0), 0, 1);
        const tuck = h < 0.42 ? 0.085 * (1 - h / 0.42) ** 2 : 0.05 * ((h - 0.42) / 0.58) ** 2;
        out.push([hw * (1 - tuck) + s.crease * Math.exp(-(((h - 0.8) / 0.07) ** 2)), y, z]);
      }
      const xs = hw * 0.95 - 0.045;
      out.push([hw * 0.95 - 0.012, ys - 0.012, z]);
      for (const q of topQ) out.push([xs * q, ys + (yc - ys) * (1 - q ** 2.6), z]);
      return out;
    };
    const rows = stations.map(section);
    // Close both ends with a gently domed face. Every point slides straight to the centre line.
    const cap = (row: P3[], dir: number): P3[][] =>
      (this.detail > 0.5 ? [0.05, 0.16, 0.4, 0.7, 1] : [1]).map((k) => row.map((p): P3 => [p[0] * (1 - k), p[1], p[2] + dir * DOME * (1 - (1 - k) ** 2)]));
    const all = [...cap(rows[0]!, -1).reverse(), ...rows, ...cap(rows[rows.length - 1]!, 1)];
    this.mirrored(all, '#ffffff', PART.PAINT, (p) => 0.42 + 0.58 * clamp((p[1] - y0 + 0.02) / 0.34, 0, 1));
    this.greenhouse(s, halfW);
    // Dark wheel housings.
    for (const a of axles) {
      const z = (a - 0.5) * L;
      for (const side of [-1, 1]) {
        const xo = side * (halfW(a) - 0.03), xi = side * (halfW(a) - 0.42);
        const k = this.detail > 0.5 ? 10 : 4;
        const ring = (x: number): P3[] =>
          Array.from({ length: k + 1 }, (_, i): P3 => [x, s.wheelR + Math.sin((i / k) * Math.PI) * arch, z - Math.cos((i / k) * Math.PI) * arch]);
        this.facing([ring(xi), ring(xo)], [0, -1, 0], '#08090b', PART.TRIM);
        const fan = ring(xi), low = fan.map((p): P3 => [p[0], y0 + 0.02, p[2]]);
        this.facing([low, fan], [side, 0, 0], '#050607', PART.TRIM);
        // Front and back of the housing below the axle, where the arch is open to the road.
        for (const end of [-1, 1]) {
          const zz = z + end * arch;
          this.facing([[[xi, y0 + 0.02, zz], [xo, y0 + 0.02, zz]], [[xi, s.wheelR, zz], [xo, s.wheelR, zz]]], [0, 0, -end], '#060708', PART.TRIM);
        }
      }
    }
    // Underbody closes the view from below and behind.
    this.box(0, y0 + 0.06, 0, W * 0.8, 0.1, L * 0.93, '#07080a', PART.TRIM);
    // The rest of the floor. A gap here would let the sun through and draw a bright line in the shadow.
    this.box(0, y0 + 0.13, 0, W * 0.74, 0.04, L * 0.985, '#07080a', PART.TRIM);
    return this;
  }

  private greenhouse(s: BodySpec, halfW: (t: number) => number): void {
    const { L } = s;
    const t0 = s.roof[0]![0], t1 = s.roof[s.roof.length - 1]![0];
    const top = Math.max(...s.roof.map((k) => k[1]));
    const n = Math.round(lerp(9, 34, this.detail));
    const sideQ = this.detail > 0.5 ? [0, 0.25, 0.5, 0.75, 0.92, 1] : [0, 1];
    const topQ = this.detail > 0.5 ? [0.985, 0.94, 0.84, 0.66, 0.4, 0] : [0.9, 0];
    const rows: P3[][] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const t = lerp(t0, t1, lerp(u, 0.5 - 0.5 * Math.cos(Math.PI * u), 0.4));
      const z = (t - 0.5) * L;
      const belt = curve(s.belt, t) - 0.03;
      const yr = Math.max(curve(s.roof, t), belt + 0.01);
      const wb = halfW(t) * s.baseW;
      const wr = (s.W / 2) * s.roofW;
      const wide = (y: number): number => {
        const k = clamp((y - belt) / (top - belt), 0, 1);
        return lerp(wb, wr, k ** 1.18);
      };
      // Glass bows forward in the middle, so its edges sit lower than its centre.
      const slope = clamp((top - yr) / (top - belt), 0, 1);
      const bow = 0.018 + 0.085 * Math.sin(Math.PI * Math.min(slope, 0.999));
      const ye = Math.max(belt, yr - bow);
      const row: P3[] = [];
      for (const q of sideQ) {
        const y = lerp(belt, ye, q);
        row.push([wide(y), y, z]);
      }
      const xe = wide(ye);
      for (const q of topQ) row.push([xe * q, yr - (yr - ye) * q ** 3, z]);
      rows.push(row);
    }
    // A van ends in an upright wall, not in a slope that runs down to the body.
    const last = rows[rows.length - 1]!;
    if (last[last.length - 1]![1] - last[0]![1] > 0.2) for (const k of [0.5, 1]) rows.push(last.map((p): P3 => [p[0] * (1 - k), p[1], p[2] + 0.012 * k]));
    this.mirrored(rows, '#ffffff', PART.PAINT, () => 1);
  }

  /** A long rounded box: vans, buses, cabs and trailers. */
  hull(o: { z0: number; z1: number; y0: number; y1: number; w: number; nose?: Curve; round?: number; color?: string; part?: number; top?: number }): this {
    const { z0, z1, y0, y1, w } = o;
    const r = o.round ?? 0.12;
    const n = this.detail > 0.5 ? 22 : 6;
    const seg = this.detail > 0.5 ? 6 : 2;
    const rows: P3[][] = [];
    const L = z1 - z0;
    const ring = (z: number, inset: number, lift: number): P3[] => {
      const hw = w / 2 - inset;
      const top = y1 - inset - lift;
      const out: P3[] = [[hw, y0 + 0.02, z]];
      out.push([hw, lerp(y0, top - r, 0.5), z]);
      const tw = o.top ?? 1;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * (Math.PI / 2);
        out.push([hw * tw - r + Math.cos(a) * r, top - r + Math.sin(a) * r, z]);
      }
      out.push([hw * 0.5, top + 0.02, z], [0, top + 0.03, z]);
      return out;
    };
    for (let i = 0; i <= n; i++) {
      const u = 0.5 - 0.5 * Math.cos((Math.PI * i) / n);
      const z = lerp(z0, z1, u);
      const edge = Math.min(z - z0, z1 - z);
      const inset = edge < r ? r - Math.sqrt(Math.max(0, r * r - (r - edge) ** 2)) : 0;
      rows.push(ring(z, inset * 0.8, o.nose ? curve(o.nose, (z - z0) / L) : 0));
    }
    const close = (row: P3[]): P3[] => row.map((p): P3 => [0, p[1], p[2]]);
    rows.unshift(close(rows[0]!));
    rows.push(close(rows[rows.length - 1]!));
    this.mirrored(rows, o.color ?? '#ffffff', o.part ?? PART.PAINT, (p) => 0.6 + 0.4 * clamp((p[1] - y0) / 0.4, 0, 1));
    return this;
  }

  // --- Decals -----------------------------------------------------------------------------------

  /** Finds the outermost body surface at a point seen along an axis. */
  private hit(axis: Axis, u: number, v: number): { p: P3; n: P3 } | null {
    let grid = this.bins.get(axis);
    const [iu, iv, iw, sign] = AXES[axis];
    const cell = 0.12;
    const key = (a: number, b: number): number => (Math.floor(a / cell) + 200) * 1000 + Math.floor(b / cell) + 200;
    if (!grid) {
      this.bins.set(axis, (grid = new Map()));
      for (const t of this.tris) {
        let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
        for (let k = 0; k < 3; k++) {
          const a = this.pos[(t + k) * 3 + iu]!, b = this.pos[(t + k) * 3 + iv]!;
          u0 = Math.min(u0, a);
          u1 = Math.max(u1, a);
          v0 = Math.min(v0, b);
          v1 = Math.max(v1, b);
        }
        for (let a = Math.floor(u0 / cell); a <= Math.floor(u1 / cell); a++) {
          for (let b = Math.floor(v0 / cell); b <= Math.floor(v1 / cell); b++) {
            const id = (a + 200) * 1000 + b + 200;
            const list = grid.get(id);
            if (list) list.push(t);
            else grid.set(id, [t]);
          }
        }
      }
    }
    let best: { p: P3; n: P3 } | null = null;
    let bestW = -Infinity;
    const P = this.pos, N = this.nor;
    for (const t of grid.get(key(u, v)) ?? []) {
      const a = t * 3, b = a + 3, c = a + 6;
      const ax = P[a + iu]!, ay = P[a + iv]!, bx = P[b + iu]!, by = P[b + iv]!, cx = P[c + iu]!, cy = P[c + iv]!;
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(den) < 1e-10) continue;
      const l0 = ((by - cy) * (u - cx) + (cx - bx) * (v - cy)) / den;
      const l1 = ((cy - ay) * (u - cx) + (ax - cx) * (v - cy)) / den;
      const l2 = 1 - l0 - l1;
      if (l0 < -0.001 || l1 < -0.001 || l2 < -0.001) continue;
      const w = (l0 * P[a + iw]! + l1 * P[b + iw]! + l2 * P[c + iw]!) * sign;
      if (w <= bestW) continue;
      bestW = w;
      const n: P3 = [0, 0, 0];
      const p: P3 = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        n[k] = l0 * N[a + k]! + l1 * N[b + k]! + l2 * N[c + k]!;
        p[k] = l0 * P[a + k]! + l1 * P[b + k]! + l2 * P[c + k]!;
      }
      const l = Math.hypot(...n) || 1;
      best = { p, n: [n[0] / l, n[1] / l, n[2] / l] };
    }
    return best;
  }

  /**
   * Lays a four-sided shape onto the body, seen along an axis. Corners are given anticlockwise as the
   * viewer sees them. round 0 keeps the corners, 1 makes an ellipse. Points off the body slide inward.
   */
  decal(axis: Axis, q: Quad, color: string, part: number, opt: { lift?: number; round?: number; nu?: number; nv?: number; clear?: boolean } = {}): this {
    const lift = opt.lift ?? 0.004;
    const round = opt.round ?? 0;
    // Glass and grilles: too large to lie on a coarse body without it poking through.
    const wide = this.detail <= 0.5 && Math.abs((q[1][0] - q[0][0]) * (q[2][1] - q[1][1])) > 0.12;
    const nu = this.detail > 0.5 ? (opt.nu ?? 8) : Math.min(wide ? 4 : 2, opt.nu ?? 2);
    const nv = this.detail > 0.5 ? (opt.nv ?? 4) : Math.min(wide ? 3 : 2, opt.nv ?? 1);
    const at = (a: number, b: number): [number, number] => [
      lerp(lerp(q[0][0], q[1][0], a), lerp(q[3][0], q[2][0], a), b),
      lerp(lerp(q[0][1], q[1][1], a), lerp(q[3][1], q[2][1], a), b),
    ];
    const c = at(0.5, 0.5);
    const rows: (P3 | null)[][] = [];
    const norms: P3[][] = [];
    for (let j = 0; j <= nv; j++) {
      const row: (P3 | null)[] = [];
      const nrow: P3[] = [];
      for (let i = 0; i <= nu; i++) {
        let a = (i / nu) * 2 - 1, b = (j / nv) * 2 - 1;
        if (round > 0) {
          const ea = a * Math.sqrt(1 - (b * b) / 2), eb = b * Math.sqrt(1 - (a * a) / 2);
          a = lerp(a, ea, round);
          b = lerp(b, eb, round);
        }
        const [u, v] = at((a + 1) / 2, (b + 1) / 2);
        let h: { p: P3; n: P3 } | null = null;
        for (let k = 0; k <= 12 && !h; k++) h = this.hit(axis, lerp(u, c[0], k / 12), lerp(v, c[1], k / 12));
        row.push(h ? [h.p[0] + h.n[0] * lift, h.p[1] + h.n[1] * lift, h.p[2] + h.n[2] * lift] : null);
        nrow.push(h ? h.n : [0, 1, 0]);
      }
      rows.push(row);
      norms.push(nrow);
    }
    if (wide || opt.clear) this.clearOf(axis, rows, norms);
    this.c.set(color);
    const { r, g, b } = this.c;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        for (const t of [[[j, i], [j, i + 1], [j + 1, i + 1]], [[j, i], [j + 1, i + 1], [j + 1, i]]] as [number, number][][]) {
          const pts = t.map(([y, x]) => rows[y]![x]!);
          if (pts.some((p) => !p)) continue;
          t.forEach(([y, x], k) => this.push(pts[k]!, norms[y]![x]!, r, g, b, part));
        }
      }
    }
    return this;
  }

  /** Moves a decal outward until no part of the body between its corners shows through. */
  private clearOf(axis: Axis, rows: (P3 | null)[][], norms: P3[][]): void {
    const [iu, iv, iw, sign] = AXES[axis];
    const out = rows.map((row) => row.map(() => 0));
    for (let j = 0; j < rows.length - 1; j++) {
      for (let i = 0; i < rows[j]!.length - 1; i++) {
        const at = [[j, i], [j, i + 1], [j + 1, i + 1], [j + 1, i]] as const;
        const c = at.map(([y, x]) => rows[y]![x]!);
        if (c.some((p) => !p)) continue;
        let deep = 0;
        // The same two triangles the decal is made of.
        for (const [A, B, C] of [[0, 1, 2], [0, 2, 3]] as const) {
          for (let a = 0; a <= 6; a++) {
            for (let b = 0; a + b <= 6; b++) {
              const mix = (k: number): number => (c[A]![k]! * a + c[B]![k]! * b + c[C]![k]! * (6 - a - b)) / 6;
              const h = this.hit(axis, mix(iu), mix(iv));
              // Measured square to the surface. Seen along the axis a steep pane looks far deeper than it is.
              if (h) deep = Math.max(deep, (h.p[iw]! - mix(iw)) * sign * Math.max(0, h.n[iw]! * sign));
            }
          }
        }
        for (const [y, x] of at) out[y]![x] = Math.max(out[y]![x]!, deep > 0 ? Math.min(deep, 0.09) + 0.004 : 0);
      }
    }
    rows.forEach((row, j) => row.forEach((p, i) => p?.forEach((_, k) => (p[k]! += out[j]![i]! * norms[j]![i]![k]!))));
  }

  /** The same decal on both flanks or mirrored across the centre line. u is z on the sides, x elsewhere. */
  pair(axis: 'side' | 'front' | 'rear' | 'top', q: Quad, color: string, part: number | [number, number], opt: Parameters<CarBuilder['decal']>[4] = {}): this {
    const [pl, pr] = Array.isArray(part) ? part : [part, part];
    if (axis === 'side') {
      // Seen from the right side the nose points right; from the left it points left. Give z, y corners nose to tail.
      this.decal('right', [[q[1][0], q[1][1]], [q[0][0], q[0][1]], [q[3][0], q[3][1]], [q[2][0], q[2][1]]], color, pr, opt);
      this.decal('left', q, color, pl, opt);
      return this;
    }
    const flip: Quad = [[-q[1][0], q[1][1]], [-q[0][0], q[0][1]], [-q[3][0], q[3][1]], [-q[2][0], q[2][1]]];
    this.decal(axis, q, color, pr, opt);
    this.decal(axis, flip, color, pl, opt);
    return this;
  }

  // --- Solids -----------------------------------------------------------------------------------

  private face(a: P3, b: P3, c: P3, d: P3, color: string, part: number): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const n: P3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    if (Math.hypot(...n) < 1e-9) {
      // Triangles are given with the first corner repeated.
      const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      n[0] = uy * wz - uz * wy;
      n[1] = uz * wx - ux * wz;
      n[2] = ux * wy - uy * wx;
    }
    const l = Math.hypot(...n) || 1;
    n[0] /= l;
    n[1] /= l;
    n[2] /= l;
    this.c.set(color);
    for (const p of [a, b, c, a, c, d]) this.push(p, n, this.c.r, this.c.g, this.c.b, part);
  }

  box(x: number, y: number, z: number, w: number, h: number, l: number, color: string, part: number, topShift = 0, topScale = 1): this {
    const X = w / 2, Y = h / 2, Z = l / 2, T = topScale;
    const b: P3[] = [[x - X, y - Y, z - Z], [x + X, y - Y, z - Z], [x + X, y - Y, z + Z], [x - X, y - Y, z + Z]];
    const t: P3[] = [[x - X * T, y + Y, z - Z * T + topShift], [x + X * T, y + Y, z - Z * T + topShift], [x + X * T, y + Y, z + Z * T + topShift], [x - X * T, y + Y, z + Z * T + topShift]];
    this.face(t[3]!, t[2]!, t[1]!, t[0]!, color, part);
    this.face(b[0]!, b[1]!, b[2]!, b[3]!, color, part);
    this.face(b[1]!, b[0]!, t[0]!, t[1]!, color, part);
    this.face(b[3]!, b[2]!, t[2]!, t[3]!, color, part);
    this.face(b[0]!, b[3]!, t[3]!, t[0]!, color, part);
    this.face(b[2]!, b[1]!, t[1]!, t[2]!, color, part);
    return this;
  }

  /** A bar lying on the roof from z0 to z1. It follows the roof and sinks into it at both ends. */
  rail(x: number, z0: number, z1: number, w: number, h: number, color: string, part: number): this {
    const n = 10, a = x - w / 2, b = x + w / 2;
    let last: { z: number; low: number; top: number } | null = null;
    for (let i = 0; i <= n; i++) {
      const z = lerp(z0, z1, i / n);
      const roof = this.hit('top', x, z)?.p[1];
      if (roof === undefined) continue;
      const now = { z, low: roof - 0.02, top: roof + h * Math.min(1, i, n - i) };
      if (last) {
        const p = last;
        this.face([a, now.top, now.z], [b, now.top, now.z], [b, p.top, p.z], [a, p.top, p.z], color, part);
        this.face([b, now.low, now.z], [b, p.low, p.z], [b, p.top, p.z], [b, now.top, now.z], color, part);
        this.face([a, p.low, p.z], [a, now.low, now.z], [a, now.top, now.z], [a, p.top, p.z], color, part);
      }
      last = now;
    }
    return this;
  }

  /** A thin blade that follows the outline of the nose or the tail: splitter, valance. */
  lip(s: BodySpec, end: 'front' | 'rear', o: { y: number; h: number; out: number; deep: number; reach: number; color: string; part: number }): this {
    const front = end === 'front';
    const half: [number, number][] = [];
    const at = (k: number): number => (front ? k : 1 - k);
    const n = this.detail > 0.5 ? 9 : 3;
    for (let i = 0; i <= n; i++) {
      const t = at(o.reach * (1 - i / n));
      half.push([halfWidth(s, t) + o.out, (t - 0.5) * s.L]);
    }
    const w0 = halfWidth(s, at(0));
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      half.push([(w0 + o.out) * (1 - k), (front ? -1 : 1) * (s.L / 2 + DOME * (1 - (1 - k) ** 2) + o.out * k)]);
    }
    const line = [...half, ...half.slice(0, -1).reverse().map(([x, z]): [number, number] => [-x, z])];
    const row = (inset: number, y: number): P3[] =>
      line.map(([x, z]): P3 => [x * (1 - inset * 0.25), y, z + (front ? 1 : -1) * inset * o.deep]);
    const top = row(0, o.y + o.h / 2), low = row(0, o.y - o.h / 2), back = row(1, o.y + o.h / 2);
    this.facing([top, back], [0, 1, 0], o.color, o.part);
    this.facing([low, top], [0, 0, front ? -1 : 1], o.color, o.part);
    return this;
  }

  /** A wing across the car. tilt is how much the back edge stands above the front, bow how far the tips hang. */
  blade(o: { y: number; z: number; w: number; chord: number; h: number; tilt: number; bow?: number; color: string; part: number }): this {
    const line = (i: number, thick: number): P3[] =>
      Array.from({ length: 8 }, (_, j): P3 => {
        const u = (i / 10) * 2 - 1, k = j / 7;
        return [(u * o.w) / 2, o.y + o.tilt * (k - 0.5) - (o.bow ?? 0) * u * u + thick * Math.sin(Math.PI * k ** 0.7), o.z + (k - 0.5) * o.chord];
      });
    const rows = (thick: number): P3[][] => Array.from({ length: 11 }, (_, i) => line(i, thick));
    this.facing(rows(o.h), [0, 1, 0], o.color, o.part);
    this.facing(rows(-o.h * 0.35), [0, -1, 0], o.color, o.part);
    return this;
  }

  /** A smooth rounded pod with a flat back: door mirrors. */
  pod(x: number, y: number, z: number, w: number, h: number, l: number, color: string, part: number, back: string, backPart: number): this {
    const k = this.detail > 0.9 ? 16 : 10;
    const ring = (size: number, dz: number): P3[] =>
      Array.from({ length: k + 1 }, (_, i): P3 => {
        const a = (i / k) * 6.28318, c = Math.cos(a), q = Math.sin(a);
        // Between an ellipse and a rectangle.
        const f = 1 / (Math.abs(c) ** 3 + Math.abs(q) ** 3) ** (1 / 3);
        return [x + ((c * f * w) / 2) * size, y + ((q * f * h) / 2) * size, z + dz * l];
      });
    const rows = [ring(0.02, -0.5), ring(0.5, -0.44), ring(0.78, -0.3), ring(0.95, -0.05), ring(1, 0.25), ring(0.97, 0.5)];
    this.shell([...rows].reverse(), color, part, false);
    const rim = ring(0.97, 0.5), inner = ring(0.84, 0.47);
    this.shell([inner, rim], '#08090a', PART.TRIM, false);
    for (let i = 0; i < k; i++) this.face([x, y, z + 0.47 * l], inner[i]!, inner[i + 1]!, [x, y, z + 0.47 * l], back, backPart);
    return this;
  }

  /** Tube along z, for exhaust tips and tanks. */
  tube(x: number, y: number, z0: number, z1: number, r: number, color: string, part: number, end: string | null = null): this {
    const k = this.detail > 0.5 ? 14 : 6;
    const ring = (z: number): P3[] => Array.from({ length: k + 1 }, (_, i): P3 => [x + Math.cos((i / k) * 6.28318) * r, y + Math.sin((i / k) * 6.28318) * r, z]);
    const a = ring(z0), b = ring(z1);
    this.shell([b, a], color, part, false);
    if (!end) return this;
    // A bright lip around a dark hole.
    const hole = b.map((p): P3 => [x + (p[0] - x) * 0.8, y + (p[1] - y) * 0.8, z1]);
    for (let i = 0; i < k; i++) {
      this.face(b[i]!, b[i + 1]!, hole[i + 1]!, hole[i]!, color, part);
      this.face([x, y, z1], hole[i]!, hole[i + 1]!, [x, y, z1], end, PART.TRIM);
    }
    return this;
  }

  /** Lathed tyre with a sidewall, a dished rim, spokes, disc and caliper. The axle runs along x. */
  wheel(x: number, y: number, z: number, r: number, w: number, opt: { side: number; spokes?: number; twin?: boolean; blur?: boolean; rim?: string; rimSize?: number }): this {
    const { side } = opt;
    const seg = this.detail > 0.9 ? 30 : this.detail > 0.5 ? 18 : 9;
    const rr = r * (opt.rimSize ?? 0.71);
    const hw = w / 2;
    const spin = (rad: number, X: number): P3[] =>
      Array.from({ length: seg + 1 }, (_, i): P3 => [x + side * X, y + Math.cos((i / seg) * 6.28318) * rad, z + Math.sin((i / seg) * 6.28318) * rad]);
    const lathe = (prof: [number, number][], color: string, part: number): void => {
      const rows = prof.map(([rad, X]) => spin(rad, X));
      this.shell(side > 0 ? [...rows].reverse() : rows, color, part, false);
    };
    lathe([[rr, -hw], [r * 0.95, -hw], [r, -hw * 0.82], [r, hw * 0.82], [r * 0.955, hw], [r * 0.82, hw * 1.04], [rr, hw * 0.96]], '#0d0e10', PART.RUBBER);
    const rim = opt.rim ?? '#9aa1a9';
    lathe([[rr, hw * 0.96], [rr * 0.94, hw * 0.9], [rr * 0.9, hw * 0.35]], rim, PART.ALLOY);
    lathe([[rr * 0.92, hw * 0.1], [0.001, hw * 0.1]], '#0a0b0c', PART.TRIM);
    if (this.detail <= 0.5) return this;
    if (opt.blur) {
      // At speed the spokes melt into a soft disc.
      lathe([[rr * 0.92, hw * 0.66], [rr * 0.72, hw * 0.6]], '#4d5258', PART.ALLOY);
      lathe([[rr * 0.72, hw * 0.6], [rr * 0.42, hw * 0.55]], '#202327', PART.GLOSS);
      lathe([[rr * 0.42, hw * 0.55], [rr * 0.24, hw * 0.62]], '#3a3e44', PART.ALLOY);
      lathe([[rr * 0.24, hw * 0.66], [rr * 0.14, hw * 0.78], [0.001, hw * 0.8]], rim, PART.ALLOY);
      return this;
    }
    lathe([[rr * 0.66, hw * 0.16], [rr * 0.24, hw * 0.16]], '#6b7076', PART.ALLOY);
    const n = opt.spokes ?? 5;
    const wide = n < 5 ? 1.8 : 1;
    for (let i = 0; i < n; i++) {
      for (const twin of opt.twin === false ? [0] : [-0.13, 0.13]) {
        const a = (i / n) * 6.28318;
        const ca = Math.cos(a), sa = Math.sin(a);
        const at = (rad: number, off: number, X: number): P3 => [x + side * X, y + ca * rad - sa * off, z + sa * rad + ca * off];
        const o0 = twin * rr * 0.5, o1 = twin * rr * 1.5, t0 = rr * 0.07 * wide, t1 = rr * 0.055 * wide;
        const f: P3[] = [at(rr * 0.16, o0 - t0, hw * 0.74), at(rr * 0.16, o0 + t0, hw * 0.74), at(rr * 0.93, o1 + t1, hw * 0.86), at(rr * 0.93, o1 - t1, hw * 0.86)];
        const back = f.map((p): P3 => [p[0] - side * 0.045, p[1], p[2]]);
        const F = (p: P3, q: P3, s: P3, t: P3): void => (side > 0 ? this.face(t, s, q, p, rim, PART.ALLOY) : this.face(p, q, s, t, rim, PART.ALLOY));
        F(f[0]!, f[1]!, f[2]!, f[3]!);
        F(back[0]!, f[0]!, f[3]!, back[3]!);
        F(f[1]!, back[1]!, back[2]!, f[2]!);
      }
    }
    lathe([[rr * 0.2, hw * 0.72], [rr * 0.12, hw * 0.82], [0.001, hw * 0.84]], rim, PART.ALLOY);
    return this;
  }

  /** Caliper: stays still while the wheel turns, so the hero car builds it apart. */
  caliper(x: number, y: number, z: number, r: number, side: number, color: string): this {
    return this.box(x + side * 0.015, y + r * 0.1, z + r * 0.4, 0.06, r * 0.4, r * 0.15, color, PART.GLOSS);
  }

  get triangles(): number {
    return this.pos.length / 9;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    const { attributes, index } = weld([
      { name: 'position', size: 3, data: this.pos }, { name: 'normal', size: 3, data: this.nor },
      { name: 'color', size: 3, data: this.col }, { name: 'aPart', size: 1, data: this.part },
    ]);
    for (const [name, attr] of attributes) g.setAttribute(name, attr);
    return g.setIndex(index);
  }
}

/** u, v, depth axis and which way is outward. */
const AXES: Record<Axis, [number, number, number, number]> = {
  front: [0, 1, 2, -1],
  rear: [0, 1, 2, 1],
  left: [2, 1, 0, -1],
  right: [2, 1, 0, 1],
  top: [0, 2, 1, 1],
};
