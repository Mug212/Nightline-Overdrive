import { BufferAttribute, BufferGeometry, Color } from 'three';
import { type Plant, PLANTS } from './foliage';

export type V3 = [number, number, number];

/** What the world shader draws on a face. The numbers are part of the shader. */
export const FAC = {
  PLAIN: 0, OFFICE: 1, FLATS: 2, SHED: 3, SIGN: 4, SHOP: 5, LEAF: 6, TOWER: 7, BEACON: 8, GROUND: 9, WATER: 10, METAL: 11, LAMP: 12, CONCRETE: 13,
  /** Lit by day too, a flashing lamp, and the panels on a tunnel wall. */
  TUBE: 14, FLASH: 15, TILE: 16,
  /** Cliffs, dry stone walls, and open country: grass where the parameter is 0, bare earth where it is 1. */
  ROCK: 17, STONES: 18, TURF: 19,
  /** The carved wooden screens of Kashmir. */
  LATTICE: 20,
} as const;

/** idx lists the corners of each triangle. Every face has corners of its own, so there is nothing to merge later. */
interface Layer { pos: number[]; nor: number[]; col: number[]; fac: number[]; idx: number[] }
const layer = (): Layer => ({ pos: [], nor: [], col: [], fac: [], idx: [] });

export interface Shape { near: BufferGeometry; far: BufferGeometry; leaves: BufferGeometry | null }

/** What the leaf style draws: a solid clump, a palm leaf, or a plant from the picture. FLIP and PAINT are added to PLANT. */
export const LEAF = { CLUMP: 0, NEEDLE: 2, PLANT: 3, FLIP: 1, PAINT: 0.5 } as const;

/** Collects flat-shaded solids into one geometry, so a whole chunk is a single draw call. */
export class GeoBuilder {
  /** Big shapes, seen from any distance. */
  private main = layer();
  /** Small things that vanish a hundred metres out. */
  private fine = layer();
  /** Leaves have holes, which costs the card its best shortcut, so they get their own cheap material. */
  private green = layer();
  private at = this.main;
  /** Plants wait here until all are known, because the nearest must be drawn first. */
  private stand: { z: number; put: () => void }[] = [];
  private c = new Color();
  /** Style and parameter for the next faces. */
  private style: number = FAC.PLAIN;
  private param = 0;

  as(style: number, param = 0): this {
    this.style = style;
    this.param = param;
    return this;
  }

  /** Everything added inside is left out of the far version. */
  detail(add: () => void): this {
    const was = this.at;
    this.at = this.fine;
    add();
    this.at = was;
    return this;
  }

  private get to(): Layer {
    return this.style === FAC.LEAF ? this.green : this.at;
  }

  private vertex(p: V3, n: V3, shade: number, u: number, v: number): void {
    const o = this.to;
    o.pos.push(p[0], p[1], p[2]);
    o.nor.push(n[0], n[1], n[2]);
    o.col.push(this.c.r * shade, this.c.g * shade, this.c.b * shade);
    o.fac.push(u, v, this.style, this.param);
  }

  /** Two triangles over the four corners that come next. */
  private face(): void {
    const { pos, idx } = this.to;
    const k = pos.length / 3;
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  /** Counter-clockwise seen from outside. uv defaults to metres along ab and ad. */
  quad(a: V3, b: V3, c: V3, d: V3, color: string, uv?: [number, number, number, number]): this {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    this.c.set(color);
    const [u0, v0, u1, v1] = uv ?? [0, 0, Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)];
    const n: V3 = [nx, ny, nz];
    this.face();
    this.vertex(a, n, 1, u0, v0);
    this.vertex(b, n, 1, u1, v0);
    this.vertex(c, n, 1, u1, v1);
    this.vertex(d, n, 1, u0, v1);
    return this;
  }

  /** Eight corners: bottom ring then top ring, each front-left, front-right, back-right, back-left. */
  hexa(b: [V3, V3, V3, V3], t: [V3, V3, V3, V3], color: string): this {
    this.quad(t[3], t[2], t[1], t[0], color);
    this.quad(b[1], b[0], t[0], t[1], color);
    this.quad(b[3], b[2], t[2], t[3], color);
    this.quad(b[0], b[3], t[3], t[0], color);
    this.quad(b[2], b[1], t[1], t[2], color);
    return this;
  }

  /** Axis-aligned box from its centre and full size. No underside. */
  box(x: number, y: number, z: number, w: number, h: number, l: number, color: string): this {
    return this.taper(z, l, l, 0, y - h / 2, y + h / 2, w, w, color, x);
  }

  /** A box fixed to a wall beside the road, out from it by w. Without its back and its far end, which nobody ever sees. */
  ledge(side: number, wall: number, y: number, z: number, w: number, h: number, l: number, color: string): this {
    const i = wall, o = wall - side * w, lo = y - h / 2, hi = y + h / 2, a = z + l / 2, b = z - l / 2, L = Math.min(i, o), R = Math.max(i, o);
    if (side > 0) this.quad([o, lo, b], [o, lo, a], [o, hi, a], [o, hi, b], color);
    else this.quad([o, lo, a], [o, lo, b], [o, hi, b], [o, hi, a], color);
    this.quad([L, lo, a], [R, lo, a], [R, hi, a], [L, hi, a], color);
    this.quad([L, hi, a], [R, hi, a], [R, hi, b], [L, hi, b], color);
    return this.quad([L, lo, b], [R, lo, b], [R, lo, a], [L, lo, a], color);
  }

  /** Tapered block. zShift moves the top along z. */
  taper(z: number, lenB: number, lenT: number, zShift: number, y0: number, y1: number, wB: number, wT: number, color: string, x = 0): this {
    const f0 = z - lenB / 2, r0 = z + lenB / 2, f1 = z + zShift - lenT / 2, r1 = z + zShift + lenT / 2;
    const b = wB / 2, t = wT / 2;
    return this.hexa(
      [[x - b, y0, f0], [x + b, y0, f0], [x + b, y0, r0], [x - b, y0, r0]],
      [[x - t, y1, f1], [x + t, y1, f1], [x + t, y1, r1], [x - t, y1, r1]],
      color,
    );
  }

  /** Square bar between two points. */
  bar(a: V3, b: V3, r: number, color: string): this {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const d: V3 = [dx / len, dy / len, dz / len];
    const ref: V3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let p: V3 = [d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0]];
    const pl = Math.hypot(...p);
    p = [(p[0] / pl) * r, (p[1] / pl) * r, (p[2] / pl) * r];
    const q: V3 = [d[1] * p[2] - d[2] * p[1], d[2] * p[0] - d[0] * p[2], d[0] * p[1] - d[1] * p[0]];
    const at = (o: V3, i: number, j: number): V3 => [o[0] + p[0] * i + q[0] * j, o[1] + p[1] * i + q[1] * j, o[2] + p[2] * i + q[2] * j];
    const ring: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) {
      const [i0, j0] = ring[k]!;
      const [i1, j1] = ring[(k + 1) % 4]!;
      this.quad(at(a, i0, j0), at(a, i1, j1), at(b, i1, j1), at(b, i0, j0), color);
    }
    return this;
  }

  /** Low-poly ball, squashed by the three radii. */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string, seg = 7, rings = 5): this {
    const at = (i: number, j: number): V3 => {
      const a = (i / seg) * Math.PI * 2, b = (j / rings) * Math.PI;
      return [x + Math.cos(a) * Math.sin(b) * rx, y + Math.cos(b) * ry, z + Math.sin(a) * Math.sin(b) * rz];
    };
    this.c.set(color);
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < seg; i++) {
        this.face();
        for (const [ii, jj] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const) {
          const p = at(ii, jj);
          const n: V3 = [(p[0] - x) / rx, (p[1] - y) / ry, (p[2] - z) / rz];
          const nl = Math.hypot(...n) || 1;
          // Darker inside and below, as foliage is.
          const shade = 0.55 + 0.45 * ((n[1] + 1) / 2);
          this.vertex(p, [n[0] / nl, n[1] / nl, n[2] / nl], shade, (ii / seg) * 7, (jj / rings) * 5);
        }
      }
    }
    return this;
  }

  /**
   * A plant from the picture, standing at a spot. All four corners start on its axis: the shader moves
   * them out across the line of sight, so the card always faces the eye, or the sun in the shadow map.
   */
  plant(kind: Plant, x: number, y: number, z: number, h: number, tint: string, flip = false, paint = false): this {
    this.stand.push({ z, put: () => this.put(kind, x, y, z, h, tint, flip, paint) });
    return this;
  }

  private put(kind: Plant, x: number, y: number, z: number, h: number, tint: string, flip: boolean, paint: boolean): void {
    const p = PLANTS[kind], [u0, v0, u1, v1] = p.uv, half = (p.w / p.h) * h * 0.5;
    this.c.set(tint);
    this.style = FAC.LEAF;
    this.param = LEAF.PLANT + (flip ? LEAF.FLIP : 0) + (paint ? LEAF.PAINT : 0);
    this.face();
    for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const) {
      // How far out a corner goes hides in the slope of its normal, which nothing else needs.
      const k = (i * half) / 10, l = Math.hypot(k, 1), o = this.green;
      o.pos.push(x, y + j * h, z);
      o.nor.push(k / l, 0, 1 / l);
      o.col.push(this.c.r, this.c.g, this.c.b);
      o.fac.push((i > 0) !== flip ? u1 : u0, j ? v1 : v0, j * h, this.param);
    }
  }

  /** A curved piece of ground or rock over a grid of points, smooth from one square to the next. */
  sheet(nu: number, nv: number, at: (i: number, j: number) => V3, look: (p: V3, n: V3) => { color: string; param: number }, uv: (p: V3) => [number, number]): this {
    const o = this.to, first = o.pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = at(i, j), a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
      const n: V3 = [x / l, y / l, z / l];
      const { color, param } = look(p, n);
      this.c.set(color);
      this.param = param;
      this.vertex(p, n, 1, ...uv(p));
      if (i < nu && j < nv) {
        const k = first + j * (nu + 1) + i;
        o.idx.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1);
      }
    }
    return this;
  }

  /** A palm leaf: it rises from o, bends over, and its two halves hang down from the rib. Seen from both sides. */
  frond(o: V3, angle: number, len: number, lift: number, color: string): this {
    const cs = Math.cos(angle), sn = Math.sin(angle), n = 2;
    this.c.set(color);
    const at = (k: number, side: number): V3 => {
      const f = k / n, r = len * f * (1 - 0.18 * f), w = side * len * 0.17 * Math.sin(Math.PI * (0.12 + 0.86 * f));
      return [o[0] + cs * r - sn * w, o[1] + len * (lift * f - (lift + 0.42) * f * f) - Math.abs(w) * 0.75, o[2] + sn * r + cs * w];
    };
    for (let k = 0; k < n; k++) for (const side of [-1, 1]) {
      const nrm: V3 = [-sn * side * 0.5 + cs * 0.2, 0.82, cs * side * 0.5 + sn * 0.2];
      const u = (k / n) * len * 1.1, v = ((k + 1) / n) * len * 1.1;
      const ring = [[at(k, 0), u, 0], [at(k + 1, 0), v, 0], [at(k + 1, side), v, 0.96], [at(k, side), u, 0.96]] as const;
      for (const order of [[0, 1, 2, 3], [3, 2, 1, 0]]) {
        this.face();
        for (const i of order) this.vertex(ring[i]![0], nrm, ring[i]![2] ? 1 : 0.7, ring[i]![1], ring[i]![2]);
      }
    }
    return this;
  }

  /** near has everything. far shares its buffers and stops before the small things. */
  build(): Shape {
    for (const s of this.stand.sort((a, b) => b.z - a.z)) s.put();
    const make = (layers: Layer[], n: number): BufferGeometry[] => {
      const count = layers.reduce((sum, l) => sum + l.pos.length / 3, 0);
      const attributes = ([['position', 'pos', 3], ['normal', 'nor', 3], ['color', 'col', 3], ['aFac', 'fac', 4]] as const).map(([name, key, size]) => {
        const all = new Float32Array(count * size);
        let at = 0;
        for (const l of layers) {
          all.set(l[key], at);
          at += l[key].length;
        }
        return [name, new BufferAttribute(all, size)] as const;
      });
      const total = layers.reduce((sum, l) => sum + l.idx.length, 0);
      const order = count < 65535 ? new Uint16Array(total) : new Uint32Array(total);
      let at = 0, first = 0;
      for (const l of layers) {
        for (const i of l.idx) order[at++] = i + first;
        first += l.pos.length / 3;
      }
      const index = new BufferAttribute(order, 1);
      return Array.from({ length: n }, () => {
        const g = new BufferGeometry();
        for (const [name, attr] of attributes) g.setAttribute(name, attr);
        return g.setIndex(index);
      });
    };
    const [near, far] = make([this.main, this.fine], 2) as [BufferGeometry, BufferGeometry];
    far.setDrawRange(0, this.main.idx.length);
    return { near, far, leaves: this.green.pos.length ? make([this.green], 1)[0]! : null };
  }
}
