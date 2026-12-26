import { BufferAttribute, BufferGeometry, Color } from 'three';

export type V3 = [number, number, number];

/** What the world shader draws on a face. The numbers are part of the shader. */
export const FAC = {
  PLAIN: 0, OFFICE: 1, FLATS: 2, SHED: 3, SIGN: 4, SHOP: 5, LEAF: 6, TOWER: 7, BEACON: 8, GROUND: 9, WATER: 10, METAL: 11, LAMP: 12, CONCRETE: 13,
  /** Lit by day too, a flashing lamp, and the panels on a tunnel wall. */
  TUBE: 14, FLASH: 15, TILE: 16,
} as const;

/** idx lists the corners of each triangle. Every face has corners of its own, so there is nothing to merge later. */
interface Layer { pos: number[]; nor: number[]; col: number[]; fac: number[]; idx: number[] }
const layer = (): Layer => ({ pos: [], nor: [], col: [], fac: [], idx: [] });

export interface Shape { near: BufferGeometry; far: BufferGeometry; leaves: BufferGeometry | null }

/** What the leaf style draws: a solid clump, a card cut into leaves, or a skirt of needles. */
export const LEAF = { CLUMP: 0, CARD: 1, NEEDLE: 2 } as const;

/** Collects flat-shaded solids into one geometry, so a whole chunk is a single draw call. */
export class GeoBuilder {
  /** Big shapes, seen from any distance. */
  private main = layer();
  /** Small things that vanish a hundred metres out. */
  private fine = layer();
  /** Leaves have holes, which costs the card its best shortcut, so they get their own cheap material. */
  private green = layer();
  private at = this.main;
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
   * A square of foliage on the outside of a crown, facing out. The shader cuts it into leaves. It is
   * lit as part of the round crown, not as a flat card.
   */
  card(o: V3, dir: V3, r: number, size: number, turn: number, color: string, squash = 1): this {
    const c: V3 = [o[0] + dir[0] * r, o[1] + dir[1] * r * squash, o[2] + dir[2] * r];
    // Two axes across the card, turned by a random angle.
    const flat = Math.hypot(dir[0], dir[2]) || 1e-3;
    const e: V3 = [dir[2] / flat, 0, -dir[0] / flat];
    const f: V3 = [dir[1] * e[2], dir[2] * e[0] - dir[0] * e[2], -dir[1] * e[0]];
    const cs = Math.cos(turn) * size, sn = Math.sin(turn) * size;
    this.c.set(color);
    const corner = (i: number, j: number): void => {
      const a = i * cs - j * sn, b = i * sn + j * cs;
      const p: V3 = [c[0] + e[0] * a + f[0] * b, c[1] + e[1] * a + f[1] * b, c[2] + e[2] * a + f[2] * b];
      const n: V3 = [p[0] - o[0], p[1] - o[1] + r * 0.35, p[2] - o[2]];
      const l = Math.hypot(...n) || 1;
      this.vertex(p, [n[0] / l, n[1] / l, n[2] / l], 0.62 + 0.38 * Math.max(-1, Math.min(1, (p[1] - o[1]) / r)), i, j);
    };
    this.face();
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) corner(i, j);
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

  /** One hanging ring of branches. Dark where the ring above covers it. */
  skirt(x: number, z: number, y0: number, y1: number, r: number, color: string, seg = 7): this {
    this.c.set(color);
    const at = (i: number, low: boolean): [V3, V3] => {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = low ? r : r * 0.1;
      return [[x + c * k, low ? y0 : y1, z + s * k], [c * 0.8, 0.6, s * 0.8]];
    };
    for (let i = 0; i < seg; i++) {
      this.face();
      for (const [k, low] of [[i, true], [i, false], [i + 1, false], [i + 1, true]] as const) {
        const [p, n] = at(k, low);
        this.vertex(p, n, low ? 1 : 0.42, k, low ? 1 : 0);
      }
    }
    return this;
  }

  /** near has everything. far shares its buffers and stops before the small things. */
  build(): Shape {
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
