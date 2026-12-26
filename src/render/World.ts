import { type BufferGeometry, Group, type Material, Mesh } from 'three';
import { BARRIER_D, CHUNK_LENGTH, type District, districtOf, ORDER } from '../config/road';
import type { Land } from '../config/places';
import { Rng } from '../core/Rng';
import { FAC, GeoBuilder, LEAF, type Shape, type V3 } from './GeoBuilder';
import { BRAND_COUNT, brandCell, gantryCell, NEON_COUNT, neonCell } from './Signs';
import { DRAW, LAMP_SPACING, LAMP_X, LAMP_Y } from './uniforms';
import { leafDepth, leafMaterial, worldMaterial } from './worldMaterial';
import { bendDepth } from './bend';

/** Four lamps, so the left-right lamp rhythm repeats exactly. */
const CHUNK = CHUNK_LENGTH;
/** One more than the longest view needs, for the stretch behind the car that the inside mirror shows. */
export const MAX_CHUNKS = 10;
const BEHIND = 60;
const SHADOW_CHUNKS = 2;
/** Well-mixed hash of a whole number, 0 to 1. */
const chance = (n: number): number => {
  let h = Math.imul(n, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const VARIANTS = 3;
/** Kerb parking: length of a bay, and how far out the cars stand. */
export const BAY = 7.4;
export const KERB_X = 13.4;

/** What corrugated or welded steel is, added to the random seed. The shader reads it back. */
const STEEL_KIND = { WALL: 0, CONTAINER: 2, DOOR: 4, PLATES: 6 } as const;
const STEEL = '#23282f';
const ROOF = '#2a2c30';

/** What the houses, the ground and the trees look like in one kind of land. */
interface Style {
  walls: string[];
  /** Brick houses, or the second set of wall colours where nobody builds with bare brick. */
  bricks: string[];
  brick: number;
  /** Share of towers downtown. */
  tall: number;
  ground: Record<District, string>;
  verge: string;
  hill: string;
  hillHigh: number;
  leaves: string[];
  palms: number;
  pines: number;
  /** Plants in the park, each side. */
  wood: number;
}
const LANDS: Record<Land, Style> = {
  temperate: {
    walls: ['#8a8378', '#77706a', '#9a8f80', '#6d7278', '#7d6a5c', '#8f8b86', '#5f666e'],
    bricks: ['#7c4a38', '#8a5a43', '#6e4334', '#94705a', '#83523c'],
    brick: 0.7, tall: 0.45,
    ground: { downtown: '#4a4a4b', midtown: '#4e4c49', bridge: '#55565a', industrial: '#4b463e', park: '#2f3d22' },
    verge: '#38452a', hill: '#25361f', hillHigh: 1, leaves: ['#4a6b2a', '#567532', '#3d5f2a', '#657a33'], palms: 0, pines: 0.65, wood: 26,
  },
  india: {
    walls: ['#cdb88c', '#c29a72', '#8fb3aa', '#cf988c', '#d9d0b8', '#a9b78c', '#9fb2c6', '#d7a95e'],
    bricks: ['#c7806a', '#d4b46c', '#86a9b8', '#d8c7a6', '#b56f52', '#9cb58e'],
    brick: 0.12, tall: 0.26,
    ground: { downtown: '#5a524a', midtown: '#6a5a48', bridge: '#55565a', industrial: '#6e5b45', park: '#5d5a2c' },
    verge: '#6b5a3c', hill: '#4c4a2a', hillHigh: 0.62, leaves: ['#4f7a2c', '#6a8a34', '#3f6a2a', '#7c8c3a'], palms: 0.42, pines: 0, wood: 22,
  },
  desert: {
    walls: ['#d2bd96', '#c7ab80', '#dccdb0', '#bfa27a', '#cbbfa8', '#e0d6c2'],
    bricks: ['#c9a878', '#b89468', '#d8c298'],
    brick: 0, tall: 0.6,
    ground: { downtown: '#7d6c54', midtown: '#8c7655', bridge: '#55565a', industrial: '#8a7350', park: '#a88a5c' },
    verge: '#9a8058', hill: '#a18355', hillHigh: 0.8, leaves: ['#6c7a3c', '#7a8446', '#5f7038'], palms: 0.85, pines: 0, wood: 9,
  },
  tropic: {
    walls: ['#d8d2c2', '#c9b79a', '#a9c0b4', '#d6b59a', '#b8c4cc', '#d9cfa0'],
    bricks: ['#c98f70', '#d3c08a', '#8fb0a0', '#c7a48c'],
    brick: 0.1, tall: 0.45,
    ground: { downtown: '#4c4c49', midtown: '#535345', bridge: '#55565a', industrial: '#5a4f3c', park: '#2c451f' },
    verge: '#3a5226', hill: '#21401c', hillHigh: 1.15, leaves: ['#3f7a2a', '#2f6a28', '#5a8a30', '#4a7f38'], palms: 0.55, pines: 0, wood: 28,
  },
};
/** The land of the chunk that is being built. Set by buildChunk before anything is placed. */
let LAND = LANDS.temperate, INDIA = false;

/** The roadside, recycled as the player moves. Each chunk is one draw call, and one more where trees grow. */
export class World {
  readonly group = new Group();
  readonly material = worldMaterial();
  readonly depth = bendDepth();
  private pool: Mesh[] = [];
  private trees: Mesh[] = [];
  private slots: number[] = [];
  private near: boolean[] = [];
  private shapes = new Map<District, Shape[]>();
  private count = MAX_CHUNKS;
  private detailed = 2;
  private first = 0;
  private total = 0;

  constructor(
    private seed: number,
    private land: Land = 'temperate',
  ) {
    const { material: mat, depth } = this;
    const green = leafMaterial(), greenDepth = leafDepth();
    this.raise();
    const add = (shape: BufferGeometry, m: Material, d: Material, order: number, to: Mesh[]): void => {
      const mesh = new Mesh(shape, m);
      mesh.renderOrder = order;
      mesh.customDepthMaterial = d;
      mesh.frustumCulled = false;
      to.push(mesh);
      this.group.add(mesh);
    };
    const first = this.shapes.get('downtown')![0]!;
    for (let i = 0; i < MAX_CHUNKS; i++) {
      add(first.near, mat, depth, DRAW.HOUSES, this.pool);
      add(first.leaves!, green, greenDepth, DRAW.LEAVES, this.trees);
      this.slots.push(NaN);
      this.near.push(false);
    }
  }

  private raise(): void {
    const rng = new Rng(this.seed);
    for (const d of ORDER) this.shapes.set(d, Array.from({ length: VARIANTS }, (_, i) => buildChunk(rng, d, i, this.land)));
  }

  /** Builds the roadside of another part of the world. Takes a moment, so only between runs. True when it did. */
  setLand(land: Land): boolean {
    if (land === this.land) return false;
    this.land = land;
    const old = this.list();
    this.raise();
    this.slots.fill(NaN);
    for (const s of old) for (const g of [s.near, s.far, s.leaves]) g?.dispose();
    return true;
  }

  /** Off when nothing throws a shadow, so no pixel looks one up. */
  set shaded(on: boolean) {
    for (const m of this.pool) m.receiveShadow = on;
    for (const m of this.trees) m.receiveShadow = on;
  }

  /** detailed is how many of the nearest chunks keep their wires, posts and roof clutter. */
  setCount(n: number, detailed: number): void {
    this.count = Math.min(n, MAX_CHUNKS);
    this.detailed = detailed;
  }

  /** The reflection only needs what is near enough to be recognised in it. */
  trim(n: number): void {
    this.pool.forEach((c, k) => {
      if (c.position.z < -n * CHUNK) c.visible = this.trees[k]!.visible = false;
    });
  }

  untrim(): void {
    const first = this.first;
    for (let i = 0; i < this.total; i++) this.show((((first + i) % MAX_CHUNKS) + MAX_CHUNKS) % MAX_CHUNKS, first + i);
  }

  /** For the inside mirror only what lies behind the car, for the driver only what does not. */
  face(back: boolean): void {
    this.untrim();
    this.pool.forEach((c, k) => {
      if (back ? c.position.z < 0 : c.position.z > CHUNK + 8) c.visible = this.trees[k]!.visible = false;
    });
  }

  private shape(slot: number): Shape {
    return this.shapes.get(districtOf(slot))![Math.max(0, (slot * 7 + (slot >> 2)) % VARIANTS)]!;
  }

  private show(k: number, slot: number): void {
    this.pool[k]!.visible = true;
    this.trees[k]!.visible = this.shape(slot).leaves !== null;
  }

  /** What stands in one parking bay at the kerb. False when it is empty. Always the same for a bay. */
  static parked(bay: number, side: number, out: { type: number; paint: number; nudge: number }): boolean {
    const d = districtOf(Math.floor((bay * BAY) / CHUNK));
    if (d !== 'downtown' && d !== 'midtown') return false;
    const id = bay * 2 + (side > 0 ? 1 : 0) + 77;
    if (chance(id) > 0.58) return false;
    out.type = chance(id + 40009);
    out.paint = chance(id + 90001);
    out.nudge = chance(id + 130003);
    return true;
  }

  /** behind is how much of the road to keep at the back of the car, m. */
  update(s: number, behind = BEHIND): void {
    const first = (this.first = Math.floor((s - Math.max(behind, BEHIND)) / CHUNK));
    const extra = Math.floor((s - BEHIND) / CHUNK) - first;
    this.total = Math.min(this.count + extra, MAX_CHUNKS);
    for (let k = 0; k < MAX_CHUNKS; k++) this.pool[k]!.visible = this.trees[k]!.visible = false;
    for (let i = 0; i < this.total; i++) {
      const slot = first + i;
      const k = ((slot % MAX_CHUNKS) + MAX_CHUNKS) % MAX_CHUNKS;
      const mesh = this.pool[k]!, tree = this.trees[k]!;
      const near = i >= extra && i < this.detailed + extra;
      if (this.slots[k] !== slot || this.near[k] !== near) {
        this.slots[k] = slot;
        this.near[k] = near;
        const shape = this.shape(slot);
        mesh.geometry = near ? shape.near : shape.far;
        if (shape.leaves) tree.geometry = shape.leaves;
      }
      mesh.position.z = tree.position.z = s - slot * CHUNK;
      mesh.castShadow = tree.castShadow = i >= extra && i < SHADOW_CHUNKS + extra;
      this.show(k, slot);
    }
  }

  list(): Shape[] {
    return [...this.shapes.values()].flat();
  }

  /** Every shape at once, for a single draw while the game loads. */
  parade(): Group {
    const g = new Group();
    for (const s of this.list()) {
      for (const shape of [s.near, s.far, s.leaves]) {
        if (!shape) continue;
        const like = (shape === s.leaves ? this.trees : this.pool)[0]!;
        const mesh = new Mesh(shape, like.material);
        mesh.customDepthMaterial = like.customDepthMaterial;
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        g.add(mesh);
      }
    }
    return g;
  }
}

/** Local z runs from 0 (chunk start) to -CHUNK. */
const buildChunk = (rng: Rng, kind: District, index: number, land: Land): Shape => {
  LAND = LANDS[land];
  INDIA = land === 'india';
  const g = new GeoBuilder();
  // Nearest first and the wide ground last, so hidden pixels are never shaded.
  edges(g, kind, rng);
  lamps(g);
  if (kind === 'downtown') downtown(g, rng);
  else if (kind === 'midtown') midtown(g, rng);
  else if (kind === 'bridge') bridge(g);
  else if (kind === 'industrial') industrial(g, rng);
  else park(g, rng);
  if (index === 1) gantry(g, kind === 'bridge' ? 0 : 1 + (ORDER.indexOf(kind) % 2));
  if (index === 2 && (kind === 'midtown' || kind === 'industrial')) overpass(g);
  if (kind !== 'bridge') for (const side of [-1, 1]) flat(g, side * (BARRIER_D + 11.8), side * 420, -0.05, LAND.ground[kind], 0.3);
  return g.build();
};

const flat = (g: GeoBuilder, x0: number, x1: number, y: number, color: string, p: number): void => {
  const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
  g.as(FAC.GROUND, p);
  for (let z = 0; z < CHUNK; z += 20) g.quad([lo, y, -z], [hi, y, -z], [hi, y, -z - 20], [lo, y, -z - 20], color);
};

/** Barrier, rail, reflectors, kerb and ground: what the eye uses to read speed. */
const edges = (g: GeoBuilder, kind: District, rng: Rng): void => {
  const open = kind === 'bridge';
  for (const side of [-1, 1]) {
    const x = side * BARRIER_D;
    for (let z = 0; z < CHUNK; z += 8) {
      const mid = -z - 4;
      const tone = 0.02 * ((z / 8) % 3);
      if (kind === 'park') {
        // Steel W-beam on posts.
        g.as(FAC.METAL);
        g.box(x + side * 0.12, 0.62, mid, 0.05, 0.3, 8, '#8d949c');
        g.detail(() => {
          g.box(x + side * 0.08, 0.62, mid, 0.04, 0.09, 8, '#6c737b');
          for (const p of [1, 3, 5, 7]) g.box(x + side * 0.22, 0.38, -z - p, 0.1, 0.78, 0.1, '#5a6068');
        });
      } else {
        const mix = rng.next();
        g.as(FAC.CONCRETE, INDIA ? 2 + mix : mix);
        g.taper(mid, 7.96, 7.96, 0, 0, 0.32, 0.62, 0.46, tone > 0.03 ? '#77797b' : '#838484', x + side * 0.31);
        g.as(FAC.CONCRETE, mix);
        g.taper(mid, 7.96, 7.96, 0, 0.32, 0.86, 0.46, 0.2, tone > 0.03 ? '#77797b' : '#838484', x + side * 0.31);
        if (!open) {
          g.detail(() => {
            g.as(FAC.METAL);
            g.box(x + side * 0.31, 1.18, mid, 0.07, 0.07, 8, '#7b828a');
            for (const p of [0, 4]) g.box(x + side * 0.31, 1.02, -z - p - 0.1, 0.06, 0.34, 0.08, '#656b73');
          });
        }
      }
      g.detail(() => {
        g.as(FAC.LAMP, 1.5);
        g.box(x + side * 0.03, kind === 'park' ? 0.62 : 0.6, -z - 0.2, 0.04, 0.1, 0.12, side > 0 ? '#ff9a2c' : '#e6edff');
      });
    }
    if (open) continue;
    // Service road and ground beyond.
    // Under a steel rail one can see through, so there the ground starts at the asphalt.
    const a = x + side * (kind === 'park' ? 0 : 0.5), b = x + side * 7.2;
    flat(g, a, b, -0.02, kind === 'park' ? LAND.verge : INDIA ? '#5d5852' : '#525356', 1);
    flat(g, b, b + side * 4.6, kind === 'park' ? -0.02 : 0.12, kind === 'park' ? LAND.verge : INDIA ? '#7d6f60' : '#6a6865', 0.4);
    if (kind !== 'park') {
      g.as(FAC.CONCRETE, INDIA ? 2.3 : 0.3);
      for (let z = 0; z < CHUNK; z += 20) g.box(b, 0.06, -z - 10, 0.24, 0.16, 20, '#7d7c79');
    }
  }
};

const lamps = (g: GeoBuilder): void => {
  for (let i = 0; i < 4; i++) {
    const z = -(i + 0.5) * LAMP_SPACING;
    const side = i % 2 === 0 ? 1 : -1;
    const x = side * (BARRIER_D + 0.85);
    g.as(FAC.METAL);
    g.taper(z, 0.24, 0.14, 0, 0, LAMP_Y - 0.4, 0.24, 0.14, STEEL, x);
    g.bar([x, LAMP_Y - 0.5, z], [x - side * 1.0, LAMP_Y + 0.12, z], 0.055, STEEL);
    g.bar([x - side * 1.0, LAMP_Y + 0.12, z], [side * (LAMP_X + 0.2), LAMP_Y + 0.2, z], 0.05, STEEL);
    g.box(side * LAMP_X, LAMP_Y + 0.2, z, 0.95, 0.12, 0.36, '#3a4048');
    // The lens hangs just below the housing, so it is seen from the road.
    g.as(FAC.LAMP, 13);
    const y = LAMP_Y + 0.1, w = 0.4, l = 0.14, c = side * LAMP_X;
    g.quad([c - w, y, z - l], [c + w, y, z - l], [c + w, y, z + l], [c - w, y, z + l], '#ffa650');
    g.quad([c - w, y - 0.05, z + l], [c + w, y - 0.05, z + l], [c + w, y + 0.07, z + l], [c - w, y + 0.07, z + l], '#ffa650');
  }
};

interface Block {
  /** Inner face, distance from the road's centre. */
  x: number;
  side: number;
  z: number;
  w: number;
  l: number;
  y0: number;
  h: number;
  color: string;
  style: number;
  seed: number;
}

/** Three walls and a roof with a parapet. The wall that faces away from the road is left out. */
const block = (g: GeoBuilder, b: Block): void => {
  const { side, z, l, y0, h, color } = b;
  const xi = side * b.x, xo = side * (b.x + b.w), y1 = y0 + h, z1 = z - l;
  g.as(b.style, b.seed);
  // Whole windows only: stretch the wall coordinates to fit an exact count.
  const cell = b.style === FAC.FLATS ? 3.6 : b.style === FAC.TOWER ? 1.7 : b.style === FAC.OFFICE ? 3 : 1;
  const fit = (m: number): number => Math.max(1, Math.round(m / cell)) * cell;
  const street: [V3, V3, V3, V3] =
    side > 0 ? [[xi, y0, z1], [xi, y0, z], [xi, y1, z], [xi, y1, z1]] : [[xi, y0, z], [xi, y0, z1], [xi, y1, z1], [xi, y1, z]];
  g.quad(...street, color, [0, 0, fit(l), h]);
  const [xa, xb] = side > 0 ? [xi, xo] : [xo, xi];
  g.quad([xa, y0, z], [xb, y0, z], [xb, y1, z], [xa, y1, z], color, [100, 0, 100 + fit(b.w), h]);
  g.quad([xb, y0, z1], [xa, y0, z1], [xa, y1, z1], [xb, y1, z1], color, [200, 0, 200 + fit(b.w), h]);
  g.as(FAC.CONCRETE, b.seed);
  g.quad([xa, y1, z], [xb, y1, z], [xb, y1, z1], [xa, y1, z1], ROOF);
};

const parapet = (g: GeoBuilder, b: Block, color: string, up = 0.9, out = 0.25): void => {
  g.as(FAC.CONCRETE, b.seed);
  const top = b.y0 + b.h;
  g.box(b.side * (b.x - out + 0.2), top + up / 2 - 0.3, b.z - b.l / 2, 0.4 + out, up, b.l + out * 2, color);
  g.box(b.side * (b.x + b.w / 2), top + up / 2 - 0.3, b.z + out - 0.1, b.w, up, 0.4 + out, color);
};

const rooftop = (g: GeoBuilder, rng: Rng, b: Block): void => {
  if (INDIA && b.h < 30) return terrace(g, rng, b);
  const top = b.y0 + b.h;
  const cx = b.side * (b.x + b.w * 0.45), cz = b.z - b.l * 0.45;
  g.as(FAC.SHED, STEEL_KIND.PLATES + rng.next());
  g.box(cx, top + 1.4, cz, b.w * 0.4, 2.8, b.l * 0.35, '#5a5d60');
  g.detail(() => {
    for (let i = 0; i < 3; i++) g.box(b.side * (b.x + rng.range(1.6, b.w - 2)), top + 0.6, b.z - rng.range(2, b.l - 2), 1.8, 1.2, 1.4, '#7a7d80');
  });
  if (rng.chance(0.35)) {
    // Water tank on legs.
    const x = b.side * (b.x + b.w * 0.3), z = b.z - b.l * 0.75;
    g.as(FAC.PLAIN);
    g.detail(() => {
      for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]] as const) g.box(x + dx, top + 1.1, z + dz, 0.12, 2.2, 0.12, STEEL);
    });
    g.taper(z, 2.7, 2.5, 0, top + 2.2, top + 4.6, 2.7, 2.5, '#5b4635', x);
    g.taper(z, 2.8, 0.3, 0, top + 4.6, top + 5.5, 2.8, 0.3, '#3c3430', x);
  }
  if (b.h > 34) {
    const m = rng.range(6, 15);
    g.as(FAC.METAL);
    g.taper(cz, 0.4, 0.12, 0, top + 2.8, top + 2.8 + m, 0.4, 0.12, STEEL, cx);
    g.as(FAC.BEACON, rng.next());
    g.box(cx, top + 2.9 + m, cz, 0.45, 0.45, 0.45, '#ff1a10');
  }
};

/** An Indian roof: a stair head, black water tanks, a dish, washing, and steel for the floor that is still to come. */
const terrace = (g: GeoBuilder, rng: Rng, b: Block): void => {
  const top = b.y0 + b.h, X = (d: number): number => b.side * (b.x + d);
  g.as(FAC.CONCRETE, rng.next());
  g.box(X(b.w * 0.5), top + 1.3, b.z - b.l * 0.6, 3.4, 2.6, 4.2, b.color);
  for (let i = 0, n = 1 + rng.int(3); i < n; i++) drum(g, X(rng.range(1.8, 4)), top, b.z - 1.8 - i * 2.1, 0.75, 1.5);
  g.detail(() => {
    // Starter bars.
    if (rng.chance(0.5)) {
      g.as(FAC.CONCRETE, 0.5);
      for (let z = 1; z < b.l; z += 4.5) {
        g.box(X(0.5), top + 0.7, b.z - z, 0.34, 1.5, 0.34, '#8d857a');
        g.as(FAC.METAL);
        for (const dx of [-0.1, 0.1]) g.box(X(0.5) + dx, top + 1.9, b.z - z, 0.03, 1.1, 0.03, '#6b3b22');
        g.as(FAC.CONCRETE, 0.5);
      }
    }
    if (rng.chance(0.6)) cloths(g, rng, X(1.3), top + 1.5, b.z - b.l * 0.3, 4.5);
    g.as(FAC.METAL);
    const x = X(2.4), z = b.z - b.l * 0.5;
    g.box(x, top + 0.6, z, 0.06, 1.2, 0.06, STEEL);
    g.quad([x - 0.5, top + 0.8, z + 0.1], [x + 0.5, top + 0.8, z + 0.1], [x + 0.42, top + 1.7, z - 0.25], [x - 0.42, top + 1.7, z - 0.25], '#b9bdc0');
  });
  front(g, rng, b);
};

/** A black plastic water tank, ribbed, with a lid. */
const drum = (g: GeoBuilder, x: number, y: number, z: number, r: number, h: number): void => {
  const n = 7, at = (i: number, k: number, v: number): V3 => [x + Math.cos((i / n) * 6.28319) * k, y + v, z - Math.sin((i / n) * 6.28319) * k];
  g.as(FAC.PLAIN);
  for (let i = 0; i < n; i++) {
    for (const [k0, v0, k1, v1, c] of [[r, 0, r, h, '#191a1d'], [r, h, r * 0.4, h + 0.3, '#232427']] as const) g.quad(at(i, k0, v0), at(i + 1, k0, v0), at(i + 1, k1, v1), at(i, k1, v1), c);
  }
};

const CLOTH = ['#d9352c', '#f0a21a', '#1f8a6d', '#e8e4d8', '#2c6fb5', '#c73a86', '#f2d34a'];
/** Washing on a line along the road. */
const cloths = (g: GeoBuilder, rng: Rng, x: number, y: number, z: number, l: number): void => {
  g.as(FAC.PLAIN);
  g.box(x, y, z - l / 2, 0.02, 0.02, l, '#202020');
  for (let at = 0.2; at < l - 0.5; at += rng.range(0.8, 1.2)) {
    const w = rng.range(0.45, 0.8), h = rng.range(0.5, 1.1);
    g.box(x, y - h / 2, z - at - w / 2, 0.03, h, w, CLOTH[rng.int(CLOTH.length)]!);
  }
};

/** Balconies, cooler boxes and washing on the side toward the road. */
const front = (g: GeoBuilder, rng: Rng, b: Block): void => {
  if (b.style !== FAC.FLATS) return;
  const face = b.side * b.x, bay = 3.6;
  for (let col = 0; (col + 1) * bay < b.l; col++) {
    if (!rng.chance(0.42)) continue;
    const z = b.z - (col + 0.5) * bay, paint = LAND.walls[rng.int(LAND.walls.length)]!;
    for (let f = 0; f * 3.15 + 2.6 < b.h; f++) {
      const y = b.y0 + f * 3.15 + 0.25, x = face - b.side * 0.55;
      // From far away the balconies that the wall itself has painted on are enough.
      g.detail(() => {
        g.as(FAC.CONCRETE, 0.4);
        g.box(x, y + 0.42, z, 1.1, 1.0, bay * 0.86, paint);
        if (rng.chance(0.2)) cloths(g, rng, face - b.side * 1.16, y + 1.0, z + bay * 0.38, bay * 0.76);
      });
    }
  }
  g.detail(() => {
    g.as(FAC.METAL);
    for (let i = 0; i < b.l / 6; i++) g.box(face - b.side * 0.25, b.y0 + rng.int(Math.max(1, Math.floor(b.h / 3.15))) * 3.15 + 1.1, b.z - rng.range(1, b.l - 1), 0.5, 0.55, 0.8, '#c9c6bb');
  });
};

/** A small temple: a white hall, a stepped spire, a gold tip and a flag. */
const temple = (g: GeoBuilder, x: number, z: number): void => {
  g.as(FAC.CONCRETE, 0.2);
  g.box(x, 0.5, z, 9, 1, 11, '#c98a5a');
  g.box(x, 2.9, z + 2, 6, 3.8, 6, '#e8dcc6');
  g.box(x, 4.95, z + 2, 6.8, 0.35, 6.8, '#d0743a');
  for (const dx of [-2.5, 2.5]) g.box(x + dx, 2.6, z + 5.2, 0.4, 3.2, 0.4, '#d99a5a');
  let y = 1, w = 5.4;
  for (let i = 0; i < 6; i++) {
    const h = 2.5 - i * 0.24;
    g.taper(z - 2.6, w, w * 0.84, 0, y, y + h, w, w * 0.84, i % 2 ? '#e3a45e' : '#efe3cc', x);
    y += h;
    w *= 0.8;
  }
  g.as(FAC.LAMP, 1.6);
  g.taper(z - 2.6, 0.9, 0.12, 0, y, y + 1.3, 0.9, 0.12, '#ffc23a', x);
  g.as(FAC.PLAIN);
  g.box(x + 0.5, y + 2.4, z - 2.6, 0.05, 3, 0.05, '#7a5a2a');
  g.quad([x + 0.5, y + 3, z - 2.6], [x + 2, y + 3.3, z - 2.6], [x + 0.5, y + 3.9, z - 2.6], [x + 0.5, y + 3.9, z - 2.6], '#ff7a12');
  g.quad([x + 2, y + 3.3, z - 2.61], [x + 0.5, y + 3, z - 2.61], [x + 0.5, y + 3.9, z - 2.61], [x + 0.5, y + 3.9, z - 2.61], '#ff7a12');
  g.as(FAC.LAMP, 3);
  g.box(x, 3.6, z + 5.05, 1.6, 0.12, 0.1, '#ffd08a');
};

/** A roadside eating house with a tin roof, plastic chairs and a lit board. */
const dhaba = (g: GeoBuilder, rng: Rng, side: number, z: number): void => {
  const x = side * 21;
  g.as(FAC.CONCRETE, 0.6);
  g.box(x + side * 3, 1.6, z, 5, 3.2, 10, '#c98d4a');
  g.as(FAC.SHED, STEEL_KIND.WALL + 0.4);
  const a = Math.min(x - side * 3.4, x + side * 5.8), b = Math.max(x - side * 3.4, x + side * 5.8), up = (q: number): number => (Math.abs(q) > Math.abs(x) ? 3.7 : 2.9);
  g.quad([a, up(a), z + 5.6], [b, up(b), z + 5.6], [b, up(b), z - 5.6], [a, up(a), z - 5.6], '#8a8f92');
  g.as(FAC.PLAIN);
  for (const dz of [-5, 0, 5]) g.box(x - side * 3, 1.4, z + dz, 0.12, 2.8, 0.12, '#5a4632');
  facing(g, neonCell(1), x - side * 0.6, 4.3, z + 5.7, 5, 2, 2.2);
  g.detail(() => {
    g.as(FAC.LAMP, 6);
    for (const dz of [-3, 2]) g.box(x - side * 1, 2.6, z + dz, 0.9, 0.08, 0.1, '#eaf6ff');
    g.as(FAC.PLAIN);
    for (let i = 0; i < 6; i++) {
      const cx = x - side * rng.range(0.4, 2.6), cz = z + rng.range(-4, 4), c = CLOTH[rng.int(CLOTH.length)]!;
      g.box(cx, 0.42, cz, 0.42, 0.06, 0.42, c);
      g.box(cx, 0.65, cz - 0.2, 0.42, 0.5, 0.05, c);
    }
  });
};

/** The stone that counts the kilometres. */
const milestone = (g: GeoBuilder, x: number, z: number): void => {
  g.as(FAC.CONCRETE, 0.2);
  g.box(x, 0.35, z, 0.5, 0.7, 0.26, '#e4e2da');
  g.taper(z, 0.26, 0.26, 0, 0.7, 1.0, 0.5, 0.26, '#e0a80e', x);
};

const sign = (g: GeoBuilder, cell: readonly [number, number, number, number], a: V3, b: V3, c: V3, d: V3, glow: number): void => {
  g.as(FAC.SIGN, glow);
  g.quad(a, b, c, d, '#ffffff', [cell[0], cell[1], cell[2], cell[3]]);
};

/** A sign that faces the player, standing at x and centred on y. */
const facing = (g: GeoBuilder, cell: readonly [number, number, number, number], x: number, y: number, z: number, w: number, h: number, glow: number): void =>
  sign(g, cell, [x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], glow);

const shops = (g: GeoBuilder, rng: Rng, side: number, x: number, z: number, l: number, w: number): void => {
  block(g, { side, x, z, w, l, y0: 0, h: 4.2, color: '#55504a', style: FAC.SHOP, seed: rng.next() });
  // Blade signs hang over the pavement, square to the driver.
  for (let k = INDIA ? 3 : 5; k < l - 3; k += INDIA ? rng.range(4.5, 8) : rng.range(7, 13)) {
    const cell = neonCell(rng.int(NEON_COUNT));
    const vertical = rng.chance(0.4);
    const h = vertical ? 1.2 : 1.0;
    const W = h * 2.5;
    const sx = side * (x - W / 2 - 0.1);
    const y = rng.range(5, 7.4);
    facing(g, cell, sx, y, z - k, W, h, 2.6);
    g.detail(() => {
      g.as(FAC.PLAIN);
      g.box(sx, y, z - k - 0.12, W, h, 0.18, '#15171c');
      g.bar([side * x, y + h * 0.5, z - k - 0.1], [sx - (side * W) / 2, y + h * 0.5, z - k - 0.1], 0.03, STEEL);
    });
  }
  // Painted boards along the wall, one above another, as in any bazaar.
  if (INDIA) {
    const at = side * (x - 0.12);
    for (let k = 1.2; k < l - 6; k += rng.range(5.6, 9)) {
      const w0 = rng.range(4, 5.6), y0 = 4.45, h0 = w0 * 0.38, a = z - k, b = a - w0;
      const cell = rng.chance(0.3) ? brandCell(rng.int(BRAND_COUNT)) : neonCell(rng.int(NEON_COUNT));
      if (side > 0) sign(g, cell, [at, y0, b], [at, y0, a], [at, y0 + h0, a], [at, y0 + h0, b], 1.1);
      else sign(g, cell, [at, y0, a], [at, y0, b], [at, y0 + h0, b], [at, y0 + h0, a], 1.1);
    }
  }
  // Awnings.
  if (rng.chance(0.6)) {
    const c = INDIA ? CLOTH[rng.int(CLOTH.length)]! : rng.chance(0.5) ? '#6d1f1a' : '#1f4a3c';
    const a0 = z - rng.range(1, 4), a1 = a0 - rng.range(4, 7);
    g.as(FAC.PLAIN);
    const xi = side * x, xo = side * (x - 1.5);
    if (side > 0) g.quad([xo, 2.9, a1], [xo, 2.9, a0], [xi, 3.5, a0], [xi, 3.5, a1], c);
    else g.quad([xo, 2.9, a0], [xo, 2.9, a1], [xi, 3.5, a1], [xi, 3.5, a0], c);
  }
};

const downtown = (g: GeoBuilder, rng: Rng): void => {
  for (const side of [-1, 1]) {
    let z = 0;
    while (z > -CHUNK + 6) {
      const l = Math.min(rng.range(20, 34), CHUNK + z);
      const w = rng.range(18, 28);
      const x = 20 + rng.range(0, 1.5);
      const tall = rng.chance(LAND.tall);
      const h = tall ? rng.range(42, 96) : INDIA ? rng.range(11, 27) : rng.range(18, 36);
      const style = tall ? (rng.chance(0.55) ? FAC.TOWER : FAC.OFFICE) : rng.chance(INDIA ? 0.18 : 0.5) ? FAC.OFFICE : FAC.FLATS;
      const color = style === FAC.TOWER ? '#3c444c' : rng.chance(0.4) ? LAND.bricks[rng.int(LAND.bricks.length)]! : LAND.walls[rng.int(LAND.walls.length)]!;
      const L = l - rng.range(0.4, 3);
      shops(g, rng, side, x, z, L, w);
      const seed = INDIA ? rng.range(0, 0.5) : rng.next();
      if (tall) {
        // A podium, then a tower stepped back from the street.
        const pod = rng.range(9, 15);
        const base: Block = { side, x, z, w, l: L, y0: 4.2, h: pod, color, style: FAC.OFFICE, seed };
        block(g, base);
        parapet(g, base, '#6a6a68');
        const inset = rng.range(2, 5);
        const tower: Block = { side, x: x + inset, z: z - inset * 0.6, w: w - inset * 1.4, l: L - inset * 1.2, y0: 4.2 + pod, h: h - pod, color, style, seed: rng.next() };
        block(g, tower);
        if (rng.chance(0.5)) {
          const cap: Block = { ...tower, x: tower.x + 2.2, z: tower.z - 2.2, w: tower.w - 4.4, l: Math.max(6, tower.l - 4.4), y0: tower.y0 + tower.h, h: rng.range(7, 16) };
          block(g, cap);
          rooftop(g, rng, cap);
        } else {
          parapet(g, tower, '#55585c', 1.4);
          rooftop(g, rng, tower);
        }
      } else {
        const b: Block = { side, x, z, w, l: L, y0: 4.2, h, color, style, seed };
        block(g, b);
        parapet(g, b, '#76736e');
        rooftop(g, rng, b);
        if (rng.chance(0.55)) billboard(g, rng, side, side * (x + 3.2), 4.2 + h + 4.4, z - 2.5);
      }
      z -= l;
    }
    street(g, rng, side, 0.55);
  }
};

const billboard = (g: GeoBuilder, rng: Rng, side: number, x: number, y: number, z: number, w = 11): void => {
  const h = w * 0.4 * 2;
  const H = h * 0.62;
  g.detail(() => {
    g.as(FAC.METAL);
    for (const dx of [-w * 0.3, w * 0.3]) g.bar([x + dx, y - H / 2 - 4, z - 0.6], [x + dx, y - H / 2, z - 0.4], 0.12, STEEL);
  });
  g.as(FAC.PLAIN);
  g.box(x, y, z - 0.35, w + 0.4, H + 0.4, 0.5, '#1a1c20');
  facing(g, brandCell(rng.int(BRAND_COUNT)), x, y, z - 0.08, w, H, 1.25);
  void side;
};

const midtown = (g: GeoBuilder, rng: Rng): void => {
  for (const side of [-1, 1]) {
    let z = 0;
    while (z > -CHUNK + 6) {
      const l = Math.min(rng.range(11, 22), CHUNK + z);
      const w = rng.range(12, 18);
      const x = 20.2;
      const h = rng.range(6.4, 17);
      const L = l - rng.range(0.2, 2.4);
      if (rng.chance(0.14)) {
        // An empty lot with trees and a board on a post.
        if (INDIA && l > 13) temple(g, side * 27.5, z - l / 2);
        for (let i = 0; i < 4; i++) plant(g, rng, side * rng.range(22, 34), z - rng.range(2, l - 2), rng.range(5, 8));
        g.as(FAC.METAL);
        g.taper(z - 5, 0.8, 0.7, 0, 0, 9, 0.8, 0.7, STEEL, side * 25);
        billboard(g, rng, side, side * 25, 12.2, z - 4.4, 10);
        z -= l;
        continue;
      }
      shops(g, rng, side, x, z, L, w);
      const brick = rng.chance(LAND.brick);
      const color = brick ? LAND.bricks[rng.int(LAND.bricks.length)]! : LAND.walls[rng.int(LAND.walls.length)]!;
      const b: Block = { side, x, z, w, l: L, y0: 4.2, h, color, style: FAC.FLATS, seed: brick ? rng.range(0.5, 1) : rng.range(0, 0.5) };
      block(g, b);
      parapet(g, b, brick ? '#8b8378' : '#6c6a66', 0.8);
      rooftop(g, rng, b);
      // Taller blocks behind close off the horizon.
      if (rng.chance(0.5)) {
        const far: Block = { side, x: x + w + rng.range(8, 22), z: z - 1, w: 18, l: L, y0: 0, h: rng.range(24, 52), color: LAND.walls[rng.int(LAND.walls.length)]!, style: FAC.FLATS, seed: rng.range(0, 0.5) };
        block(g, far);
        rooftop(g, rng, far);
      }
      z -= l;
    }
    street(g, rng, side, 0.8);
  }
};

/** Pavement life: trees, bus shelters, poles with sagging wire. */
const street = (g: GeoBuilder, rng: Rng, side: number, trees: number): void => {
  for (let z = -6; z > -CHUNK + 4; z -= 14) {
    if (rng.chance(trees)) plant(g, rng, side * 16.6, z - rng.range(0, 3), rng.range(4.6, 7));
  }
  if (rng.chance(0.5)) {
    const z = -rng.range(20, 130), x = side * 17.6;
    g.as(FAC.METAL);
    g.detail(() => {
      for (const dz of [-2, 2]) g.box(x + side * 0.7, 1.3, z + dz, 0.1, 2.6, 0.1, STEEL);
    });
    g.box(x, 2.65, z, 1.8, 0.12, 5, STEEL);
    const cell = brandCell(rng.int(BRAND_COUNT));
    facing(g, cell, x, 1.5, z + 2.5, 1.5, 1.7, 1.6);
    g.as(FAC.LAMP, 1.6);
    g.box(x, 2.56, z, 1.2, 0.05, 4.2, '#dfe8f2');
  }
  poles(g, side * 15.4, '#3a2f26');
};

const poles = (g: GeoBuilder, x: number, color: string): void => {
  const H = 8.6;
  for (let z = -20; z >= -CHUNK; z -= 40) {
    g.as(FAC.CONCRETE, 0.4);
    g.taper(z, 0.3, 0.2, 0, 0, H, 0.3, 0.2, color, x);
    g.detail(() => {
      g.box(x, H - 0.8, z, 2.2, 0.12, 0.12, color);
      g.as(FAC.PLAIN);
      for (const dx of [-1, 0, 1]) {
        // Five straight pieces read as a sagging cable.
        let from: V3 = [x + dx, H - 0.7, z + 40];
        for (let k = 1; k <= 5; k++) {
          const t = k / 5;
          const to: V3 = [x + dx, H - 0.7 - Math.sin(Math.PI * t) * 1.1, z + 40 - 40 * t];
          g.bar(from, to, 0.018, '#101114');
          from = to;
        }
      }
    });
  }
};

/** Palm: a leaning, ringed trunk and a crown of long leaves. */
const palm = (g: GeoBuilder, rng: Rng, x: number, z: number, h: number): void => {
  const lean = rng.range(0, 6.28), out = h * rng.range(0.05, 0.16);
  const at = (t: number): V3 => [x + Math.cos(lean) * out * t * t, h * t, z + Math.sin(lean) * out * t * t];
  g.as(FAC.CONCRETE, rng.next());
  for (let k = 0; k < 3; k++) g.bar(at(k / 3), at((k + 1) / 3), 0.19 - k * 0.03, k % 2 ? '#7d6a54' : '#6b5a47');
  const top = at(1), c = LAND.leaves[rng.int(LAND.leaves.length)]!, turn = rng.range(0, 6.28), n = 8;
  for (let i = 0; i < n; i++) {
    g.as(FAC.LEAF, LEAF.NEEDLE + rng.range(0, 0.99));
    g.frond(top, turn + (i / n) * 6.28 + rng.range(-0.2, 0.2), h * 0.16 + rng.range(2.1, 2.9), i % 3 === 0 ? 0.75 : i % 3 === 1 ? 0.35 : -0.1, c);
  }
};

/** Whatever grows here. h is the height a leafy tree would have. */
const plant = (g: GeoBuilder, rng: Rng, x: number, z: number, h: number): void => {
  if (LAND.palms && rng.chance(LAND.palms)) palm(g, rng, x, z, h * rng.range(0.95, 1.35));
  else tree(g, rng, x, z, h);
};

/** A trunk that forks, a dark heart, and a shell of leaf clusters around it. */
const tree = (g: GeoBuilder, rng: Rng, x: number, z: number, h: number): void => {
  const bark = '#4a3a2c';
  const top: V3 = [x + rng.range(-0.2, 0.2), h * 0.46, z];
  g.as(FAC.CONCRETE, rng.next());
  g.bar([x, 0, z], top, h * 0.021 + 0.03, bark);
  g.detail(() => {
    for (let i = 0; i < 3; i++) {
      const a = rng.range(0, 6.28);
      g.bar(top, [x + Math.cos(a) * h * 0.17, h * rng.range(0.62, 0.72), z + Math.sin(a) * h * 0.17], h * 0.011 + 0.01, bark);
    }
  });
  const c = LAND.leaves[rng.int(LAND.leaves.length)]!;
  const o: V3 = [x, h * 0.7, z];
  const r = h * rng.range(0.24, 0.3);
  g.as(FAC.LEAF, LEAF.CLUMP);
  g.blob(x, o[1] - h * 0.01, z, r * 0.72, r * 0.7, r * 0.72, '#22330f', 6, 4);
  // Three boughs of different size, so no crown is a ball.
  const turn = rng.range(0, 6.28);
  for (let b = 0; b < 3; b++) {
    const w = turn + b * 2.1, far = r * rng.range(0.34, 0.52), big = r * rng.range(0.6, 0.86);
    const bough: V3 = [x + Math.cos(w) * far, o[1] + r * rng.range(-0.22, 0.5), z + Math.sin(w) * far];
    const n = 7;
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, k = Math.sqrt(1 - y * y), a = i * 2.39996 + rng.range(-0.4, 0.4);
      g.as(FAC.LEAF, LEAF.CARD + rng.range(0, 0.99));
      g.card(bough, [Math.cos(a) * k, y, Math.sin(a) * k], big * rng.range(0.6, 1), big * rng.range(0.62, 0.9), rng.range(0, 6.28), c, 0.9);
    }
  }
};

/** Spruce: ragged skirts of needles, each one hanging over the next. */
const pine = (g: GeoBuilder, rng: Rng, x: number, z: number, h: number): void => {
  g.as(FAC.CONCRETE, rng.next());
  g.box(x, h * 0.11, z, 0.32, h * 0.22, 0.32, '#3a2c20');
  const c = rng.chance(0.5) ? '#2c4c31' : '#365534';
  const tiers = h > 12 ? 7 : 6;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y = h * (0.13 + 0.8 * t);
    g.as(FAC.LEAF, LEAF.NEEDLE + rng.range(0, 0.99));
    g.skirt(x, z, y, y + h * (0.27 - 0.06 * t), h * 0.2 * (1 - t) ** 0.85 * rng.range(0.9, 1.1) + 0.12, c, 7);
  }
};

/** A factory with a sawtooth roof: slopes toward the driver, glass on the steep faces behind them. */
const factory = (g: GeoBuilder, rng: Rng, side: number, z: number, l: number, color: string): void => {
  const h = rng.range(7.6, 10.5), w = 30, x = 24;
  const b: Block = { side, x, z, w, l, y0: 0, h, color, style: FAC.SHED, seed: STEEL_KIND.WALL + rng.next() };
  block(g, b);
  const n = Math.max(2, Math.round(l / 8)), step = l / n, up = rng.range(2.6, 3.6);
  const lo = Math.min(side * x, side * (x + w)), hi = Math.max(side * x, side * (x + w));
  for (let i = 0; i < n; i++) {
    const a = z - i * step, c = a - step;
    // The steep face looks back at the driver and is lit from inside.
    g.as(FAC.OFFICE, b.seed * 0.5);
    g.quad([lo, h, a], [hi, h, a], [hi, h + up, a], [lo, h + up, a], '#4d5254', [0, 0.75, 30, 0.75 + up * 0.92]);
    g.as(FAC.SHED, STEEL_KIND.PLATES + rng.next());
    g.quad([lo, h + up, a], [hi, h + up, a], [hi, h, c], [lo, h, c], '#5c5f60');
    // Triangular end toward the road.
    const xi = side * x;
    const tri: [V3, V3, V3] = side > 0 ? [[xi, h, c], [xi, h, a], [xi, h + up, a]] : [[xi, h, a], [xi, h, c], [xi, h + up, a]];
    g.quad(tri[0], tri[1], tri[2], tri[2], color);
  }
};

/** Bulk storage: a round tank with a ladder, a rim and a railing. */
const tank = (g: GeoBuilder, rng: Rng, x: number, z: number, r: number, h: number, side: number): void => {
  const seg = 18;
  g.as(FAC.SHED, STEEL_KIND.PLATES + rng.next());
  const at = (i: number, k = r): V3 => [x + Math.cos((i / seg) * Math.PI * 2) * k, 0, z + Math.sin((i / seg) * Math.PI * 2) * k];
  const up = (p: V3, y: number): V3 => [p[0], y, p[2]];
  for (let i = 0; i < seg; i++) {
    const a = at(i), b = at(i + 1);
    const u = (i / seg) * Math.PI * 2 * r, v = ((i + 1) / seg) * Math.PI * 2 * r;
    g.quad(up(b, 0), up(a, 0), up(a, h), up(b, h), '#a4a5a0', [u, 0, v, h]);
    g.quad(up(b, h), up(a, h), [x, h + 1.3, z], [x, h + 1.3, z], '#8d8e8a');
  }
  g.as(FAC.METAL);
  g.detail(() => {
    for (let i = 0; i < seg; i++) {
      const a = at(i, r - 0.1), b = at(i + 1, r - 0.1);
      g.bar(up(a, h + 1), up(b, h + 1), 0.04, '#c9b23a');
      g.bar(up(a, h), up(a, h + 1), 0.035, '#c9b23a');
    }
    const lx = x - side * (r + 0.25);
    for (const dz of [-0.25, 0.25]) g.bar([lx, 0, z + dz], [lx, h + 1, z + dz], 0.035, '#7a8088');
    for (let y = 1; y < h; y += 1.5) g.bar([lx, y, z - 0.25], [lx, y, z + 0.25], 0.03, '#7a8088');
  });
};

const BOXES = ['#7c3427', '#28506b', '#8c6c2c', '#35603f', '#6c6f73', '#7a4a2a', '#2f3f5c'];
/** A stack of freight containers, never quite in line. */
const freight = (g: GeoBuilder, rng: Rng, side: number, z: number, l: number): void => {
  for (let row = 0; row < 2; row++) {
    for (let k = 0; k < l - 13; k += 13) {
      const n = row === 0 ? 1 + rng.int(3) : 1 + rng.int(4);
      for (let j = 0; j < n; j++) {
        g.as(FAC.SHED, STEEL_KIND.CONTAINER + rng.next());
        g.box(side * (25 + row * 3.4) + rng.range(-0.12, 0.12), 1.3 + j * 2.6, z - k - 6.1 + rng.range(-0.35, 0.35), 2.44, 2.56, 12.2, BOXES[rng.int(BOXES.length)]!);
      }
    }
  }
};

/** A harbour crane in the distance: the outline that says docks. */
const crane = (g: GeoBuilder, x: number, z: number, side: number): void => {
  const c = '#a8501f', H = 34;
  g.as(FAC.METAL);
  for (const dx of [-6, 6]) {
    for (const dz of [-7, 7]) g.bar([x + dx, 0, z + dz], [x + dx * 0.8, H, z + dz * 0.5], 0.45, c);
    g.bar([x + dx, 14, z - 7], [x + dx, 14, z + 7], 0.35, c);
  }
  g.bar([x - side * 34, H + 0.4, z], [x + side * 20, H + 0.4, z], 0.7, c);
  g.bar([x, H, z], [x, H + 12, z], 0.5, c);
  g.bar([x, H + 12, z], [x - side * 30, H + 1, z], 0.14, c);
  g.bar([x, H + 12, z], [x + side * 19, H + 1, z], 0.14, c);
  g.as(FAC.BEACON, 0.3);
  g.box(x, H + 12.4, z, 0.6, 0.6, 0.6, '#ff1a10');
};

const industrial = (g: GeoBuilder, rng: Rng): void => {
  const paints = ['#61717d', '#80705a', '#6d7a6a', '#888681', '#75503f'];
  for (const side of [-1, 1]) {
    let z = -2;
    while (z > -CHUNK + 14) {
      const l = Math.min(rng.range(26, 48), CHUNK + z - 2);
      const pick = rng.next();
      if (pick < 0.55) {
        const paint = paints[rng.int(paints.length)]!;
        if (rng.chance(0.55)) factory(g, rng, side, z, l, paint);
        else {
          const b: Block = { side, x: 24, z, w: 30, l, y0: 0, h: rng.range(9, 14), color: paint, style: FAC.SHED, seed: STEEL_KIND.WALL + rng.next() };
          block(g, b);
          parapet(g, b, '#54575a', 0.6, 0.15);
          rooftop(g, rng, b);
        }
        // Loading doors with a lamp and a canopy over each.
        for (let k = 5; k < l - 4; k += 8) {
          g.as(FAC.SHED, STEEL_KIND.DOOR + 0.5);
          g.box(side * 23.95, 2.1, z - k, 0.1, 4.2, 4.2, '#5b6066');
          g.as(FAC.LAMP, 5);
          g.box(side * 23.7, 4.8, z - k, 0.4, 0.14, 0.7, '#ffd9a0');
          g.detail(() => {
            g.as(FAC.METAL);
            g.box(side * 23.4, 4.45, z - k, 1.2, 0.1, 4.8, '#4a4f55');
          });
        }
      } else if (pick < 0.8) {
        for (let k = 0; k < 2; k++) tank(g, rng, side * (30 + k * 3), z - 8 - k * 16, 6.4, rng.range(9, 13), side);
      } else {
        freight(g, rng, side, z, l);
      }
      z -= l + rng.range(3, 9);
    }
    if (rng.chance(0.8)) {
      const x = side * rng.range(60, 74), z0 = -rng.range(30, 120), H = rng.range(38, 58);
      g.as(FAC.CONCRETE, rng.next());
      g.taper(z0, 5.4, 3, 0, 0, H, 5.4, 3, '#8f8a84', x);
      g.taper(z0, 3.4, 3.3, 0, H - 9, H - 6, 3.6, 3.5, '#a03a2c', x);
      g.as(FAC.BEACON, rng.next());
      for (const y of [H, H * 0.6]) g.box(x - side * 2, y, z0 + 1.8, 0.6, 0.6, 0.6, '#ff1a10');
    }
    if (rng.chance(0.45)) crane(g, side * rng.range(78, 96), -rng.range(30, 130), side);
    // Steam and water run along the fence on a low rack.
    g.as(FAC.METAL);
    [['#8d8f8c', 0.24, 20.6, 4.2], ['#9a6a3a', 0.15, 21.2, 4.2], ['#6d7f8c', 0.12, 20.9, 4.75]].forEach(([c, r, x, y]) => {
      g.bar([side * (x as number), y as number, 0], [side * (x as number), y as number, -CHUNK], r as number, c as string);
    });
    g.detail(() => {
      for (let z1 = 8; z1 < CHUNK; z1 += 16) {
        for (const x of [20.2, 21.6]) g.box(side * x, 2, -z1, 0.16, 4, 0.16, STEEL);
        g.box(side * 20.9, 3.92, -z1, 1.7, 0.14, 0.16, STEEL);
      }
      // Chain-link fence.
      for (let z1 = 0; z1 < CHUNK; z1 += 4) g.box(side * 19, 1.2, -z1, 0.07, 2.4, 0.07, '#6a7078');
      for (const y of [0.4, 1.4, 2.35]) g.box(side * 19, y, -CHUNK / 2, 0.035, 0.035, CHUNK, '#6a7078');
    });
    poles(g, side * 15.8, '#4b4b4c');
    if (rng.chance(0.7)) billboard(g, rng, side, side * 21.5, 11, -rng.range(20, 130), 12);
  }
};

const park = (g: GeoBuilder, rng: Rng): void => {
  for (const side of [-1, 1]) {
    if (INDIA) {
      const at = -rng.range(30, 120);
      if (rng.chance(0.6)) dhaba(g, rng, side, at);
      milestone(g, side * 9.4, -CHUNK * 0.75);
      // Fields in strips, green and ripe.
      g.as(FAC.GROUND, 0);
      for (let z = 0; z < CHUNK; z += 40) {
        const c = ['#4d6b25', '#8d7a34', '#6a7a2c', '#7a5c38'][rng.int(4)]!, lo = Math.min(side * 34, side * 92), hi = Math.max(side * 34, side * 92);
        g.quad([lo, 0.02, -z - 1], [hi, 0.02, -z - 1], [hi, 0.02, -z - 38], [lo, 0.02, -z - 38], c);
      }
    }
    for (let i = 0; i < LAND.wood; i++) {
      const x = side * (15 + rng.next() ** 1.6 * 60);
      const z = -rng.range(1, CHUNK - 1);
      if (LAND.pines && rng.chance(LAND.pines)) pine(g, rng, x, z, rng.range(9, 17));
      else plant(g, rng, x, z, rng.range(6, 10));
    }
    // Rolling ground, seen as silhouettes.
    g.as(FAC.LEAF, LEAF.CLUMP);
    for (let i = 0; i < 4; i++) {
      const w = rng.range(40, 60);
      g.blob(side * rng.range(105, 150), -6, -(i + 0.5) * 40, w, rng.range(18, 34) * LAND.hillHigh, 40, LAND.hill, 9, 6);
    }
    // Low scrub at the rail.
    g.detail(() => {
      for (let i = 0; i < 18; i++) {
        const o: V3 = [side * rng.range(9.4, 14), 0.1, -rng.range(0, CHUNK)];
        const r = rng.range(0.5, 1.1), c = LAND.leaves[rng.int(LAND.leaves.length)]!;
        for (let k = 0; k < 5; k++) {
          const a = k * 1.2566 + rng.range(-0.3, 0.3);
          g.as(FAC.LEAF, LEAF.CARD + rng.range(0, 0.99));
          g.card(o, [Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8], r * 0.5, r * 0.75, rng.range(0, 6.28), c);
        }
      }
    });
    // Warning boards at the rail. Their stripes slope down to the side where the traffic passes.
    for (let z = -15; z > -CHUNK; z -= 40) {
      const x = side * 8.8, y = 1.55, w = 0.24, h = 0.42;
      g.as(FAC.METAL);
      g.box(x, 0.6, z, 0.07, 1.2, 0.07, STEEL);
      g.as(FAC.LAMP, 0.2);
      g.box(x, y, z, w * 2, h * 2, 0.04, '#f2a516');
      g.as(FAC.PLAIN);
      for (let k = 0; k < 3; k++) {
        const low = y - h + 0.03 + k * 0.25, l = low + (side < 0 ? 0.17 : 0), r = low + (side < 0 ? 0 : 0.17);
        g.quad([x - w, l, z + 0.03], [x + w, r, z + 0.03], [x + w, r + 0.12, z + 0.03], [x - w, l + 0.12, z + 0.03], '#15120c');
      }
    }
  }
};

/** Cable-stayed: two leaning towers per chunk, water far below, skyline all round. */
const bridge = (g: GeoBuilder): void => {
  const H = 46;
  const zt = -CHUNK / 2;
  for (const side of [-1, 1]) {
    const x = side * (BARRIER_D + 2.2);
    g.as(FAC.CONCRETE, 0.4);
    g.taper(zt, 3.6, 2.2, 0, -14, H, 3, 1.8, '#9a9d9f', x);
    // Deck edge, walkway and railing.
    g.box(side * (BARRIER_D + 2.4), -0.5, zt, 4, 0.9, CHUNK, '#6e7173');
    g.as(FAC.METAL);
    g.detail(() => {
      for (let z = 0; z < CHUNK; z += 4) g.box(side * (BARRIER_D + 4.2), 0.6, -z, 0.08, 1.2, 0.08, '#7d848c');
    });
    for (const y of [0.55, 1.2]) g.box(side * (BARRIER_D + 4.2), y, zt, 0.07, 0.07, CHUNK, '#7d848c');
    for (let k = 1; k <= 9; k++) {
      for (const dir of [-1, 1]) {
        g.bar([x, H - 4 - (9 - k) * 2.6, zt], [side * (BARRIER_D + 1.6), 0.1, zt + dir * k * 8.6], 0.075, '#c4c8cc');
      }
    }
    // White wash light at the foot of each tower.
    g.as(FAC.LAMP, 7);
    g.box(x - side * 1.7, 1.4, zt + 2, 0.2, 0.2, 0.5, '#dfeaff');
    g.as(FAC.BEACON, side * 0.25 + 0.5);
    g.box(x, H + 0.4, zt, 0.7, 0.7, 0.7, '#ff1a10');
    g.as(FAC.WATER);
    const far = side * 420, near = side * (BARRIER_D + 4);
    const lo = Math.min(far, near), hi = Math.max(far, near);
    for (let z = 0; z < CHUNK; z += 40) g.quad([lo, -14, -z], [hi, -14, -z], [hi, -14, -z - 40], [lo, -14, -z - 40], '#0c1420');
  }
  g.as(FAC.CONCRETE, 0.7);
  for (const y of [15, 31]) g.box(0, y, zt, BARRIER_D * 2 + 4.6, 2, 2, '#9a9d9f');
};

const gantry = (g: GeoBuilder, which: number): void => {
  const z = -CHUNK * 0.5 - 12;
  const top = 8.1;
  g.as(FAC.METAL);
  for (const side of [-1, 1]) g.box(side * (BARRIER_D + 0.9), top / 2, z, 0.42, top, 0.42, '#59616a');
  for (const y of [6.9, 7.9]) g.box(0, y, z, BARRIER_D * 2 + 2, 0.16, 0.16, '#59616a');
  g.detail(() => {
    for (let x = -7.5; x < 7.6; x += 1.5) g.bar([x, 6.9, z], [x + 0.75, 7.9, z], 0.05, '#59616a');
  });
  const w = 6.4, h = w * 0.6;
  [[-3.65, 0], [3.65, which]].forEach(([x, i]) => {
    facing(g, gantryCell(i!), x!, 7.45, z + 0.32, w, h * 0.86, 0.55);
    g.as(FAC.PLAIN);
    g.box(x!, 7.45, z + 0.2, w + 0.1, h * 0.86 + 0.1, 0.12, '#3c4248');
    g.detail(() => {
      g.as(FAC.LAMP, 4);
      for (const dx of [-1.8, 1.8]) g.box(x! + dx, 5.62, z + 0.9, 0.5, 0.08, 0.16, '#f2f6ff');
    });
  });
};

const overpass = (g: GeoBuilder): void => {
  const z = -CHUNK * 0.3;
  g.as(FAC.CONCRETE, 0.2);
  g.box(0, 7.6, z, 90, 1.5, 11, '#7f7f7c');
  g.box(0, 8.9, z + 5.4, 90, 1.1, 0.3, '#8a8a86');
  for (const side of [-1, 1]) {
    g.box(side * 9.8, 3.5, z, 1.4, 7, 9, '#74746f');
    g.box(side * 30, 3.5, z, 1.4, 7, 9, '#74746f');
  }
  g.as(FAC.LAMP, 5);
  for (const x of [-5.4, 0, 5.4]) g.box(x, 6.8, z + 3.8, 1.2, 0.08, 0.18, '#ffd6a0');
};
