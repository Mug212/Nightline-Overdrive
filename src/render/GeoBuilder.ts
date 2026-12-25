import { BufferAttribute, BufferGeometry, Color } from 'three';

type V3 = [number, number, number];

/** Collects flat-shaded solids into one geometry, so a whole chunk or car is a single draw call. */
export class GeoBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private part: number[] = [];
  private c = new Color();

  quad(a: V3, b: V3, c: V3, d: V3, color: string, part = 0): this {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    this.c.set(color);
    for (const p of [a, b, c, a, c, d]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.part.push(part);
    }
    return this;
  }

  /** Eight corners: bottom ring then top ring, each front-left, front-right, back-right, back-left. */
  hexa(b: [V3, V3, V3, V3], t: [V3, V3, V3, V3], color: string, part = 0): this {
    this.quad(t[3], t[2], t[1], t[0], color, part);
    this.quad(b[0], b[1], b[2], b[3], color, part);
    this.quad(b[1], b[0], t[0], t[1], color, part);
    this.quad(b[3], b[2], t[2], t[3], color, part);
    this.quad(b[0], b[3], t[3], t[0], color, part);
    this.quad(b[2], b[1], t[1], t[2], color, part);
    return this;
  }

  /** Axis-aligned box from its centre and full size. */
  box(x: number, y: number, z: number, w: number, h: number, l: number, color: string, part = 0): this {
    return this.taper(z, l, l, 0, y - h / 2, y + h / 2, w, w, color, part, x);
  }

  /** Tapered block. zShift moves the top along z. */
  taper(
    z: number, lenB: number, lenT: number, zShift: number, y0: number, y1: number,
    wB: number, wT: number, color: string, part = 0, x = 0,
  ): this {
    const f0 = z - lenB / 2, r0 = z + lenB / 2, f1 = z + zShift - lenT / 2, r1 = z + zShift + lenT / 2;
    const b = wB / 2, t = wT / 2;
    return this.hexa(
      [[x - b, y0, f0], [x + b, y0, f0], [x + b, y0, r0], [x - b, y0, r0]],
      [[x - t, y1, f1], [x + t, y1, f1], [x + t, y1, r1], [x - t, y1, r1]],
      color, part,
    );
  }

  /** Wheel with its axle along x. */
  wheel(x: number, y: number, z: number, r: number, w: number, color: string, hub: string, sides = 12): this {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const y0 = y + Math.cos(a0) * r, z0 = z + Math.sin(a0) * r;
      const y1 = y + Math.cos(a1) * r, z1 = z + Math.sin(a1) * r;
      this.quad([x - w / 2, y0, z0], [x - w / 2, y1, z1], [x + w / 2, y1, z1], [x + w / 2, y0, z0], color);
      const face = i % 3 === 0 ? hub : color;
      this.quad([x + w / 2, y, z], [x + w / 2, y0, z0], [x + w / 2, y1, z1], [x + w / 2, y, z], face);
      this.quad([x - w / 2, y, z], [x - w / 2, y1, z1], [x - w / 2, y0, z0], [x - w / 2, y, z], face);
    }
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('aPart', new BufferAttribute(new Float32Array(this.part), 1));
    return g;
  }
}
