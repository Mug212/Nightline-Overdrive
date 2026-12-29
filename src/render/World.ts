import { type BufferGeometry, Group, type Material, Mesh } from 'three';
import { BARRIER_D, CHUNK_LENGTH, type District, districtOf, ORDER, type Pass, passPiece } from '../config/road';
import { isHills, type Land } from '../config/places';
import { Rng } from '../core/Rng';
import { GeoBuilder, type Shape } from './GeoBuilder';
import * as roadside from './roadside';
import { fields, gorge, hillTown, meadow, pass, pineForest, treeTunnel, valley } from './countryside';
import { mountain } from './mountains';
import { DRAW } from './uniforms';
import { leafDepth, leafMaterial, worldMaterial } from './worldMaterial';
import { bendDepth, bendUniforms } from './bend';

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

/** The roadside, recycled as the player moves. Each chunk is one draw call, and one more where trees grow. */
export class World {
  readonly group = new Group();
  readonly material = worldMaterial();
  readonly depth = bendDepth();
  private pool: Mesh[] = [];
  private trees: Mesh[] = [];
  private slots: number[] = [];
  private near: boolean[] = [];
  private shapes = new Map<string, Shape[]>();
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
    World.hills = isHills(this.land);
    const rng = new Rng(this.seed);
    this.shapes.clear();
    const high = this.land === 'alpine';
    for (const d of high ? OPEN : ORDER) this.shapes.set(d, Array.from({ length: VARIANTS }, (_, i) => buildChunk(rng, d, i, this.land)));
    if (high) for (const [kind, hill, n] of PASS) this.shapes.set(kind + hill, Array.from({ length: n }, (_, i) => buildPass(rng, kind, hill, i)));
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
    if (this.land === 'alpine') {
      const p = passPiece(slot), own = p.kind === 'open' ? undefined : this.shapes.get(p.kind + p.hill);
      if (own) return own[((slot % own.length) + own.length) % own.length]!;
    }
    return this.shapes.get(districtOf(slot))![Math.max(0, (slot * 7 + (slot >> 2)) % VARIANTS)]!;
  }

  private show(k: number, slot: number): void {
    this.pool[k]!.visible = true;
    this.trees[k]!.visible = this.shape(slot).leaves !== null;
  }

  /** Nobody parks at the rail of a mountain road, only in its towns. */
  private static hills = false;

  /** What stands in one parking bay at the kerb. False when it is empty. Always the same for a bay. */
  static parked(bay: number, side: number, out: { type: number; paint: number; nudge: number }): boolean {
    const d = districtOf(Math.floor((bay * BAY) / CHUNK));
    if (d !== 'downtown' && (d !== 'midtown' || World.hills)) return false;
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
    bendUniforms.uPathWay.value.w = World.hills ? (this.count - 1) * CHUNK - BEHIND : 0;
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

/** The flat parts of the pass, and the pieces of the climb between them: how many of each kind. */
const OPEN: readonly District[] = ['downtown', 'park'];
const PASS: readonly [Pass, 1 | -1, number][] = [['ledge', 1, 2], ['enter', 1, 1], ['leave', 1, 1], ['before', 1, 1], ['hairpin', 1, 1], ['after', -1, 1], ['before', -1, 1], ['hairpin', -1, 1], ['after', 1, 1]];

const buildPass = (rng: Rng, kind: Pass, hill: 1 | -1, index: number): Shape => {
  roadside.setStyle('alpine');
  const g = new GeoBuilder();
  if (kind !== 'hairpin') roadside.lamps(g);
  mountain(g, rng, kind, hill, index);
  return g.build();
};

/** What the five kinds of roadside are in lands that have scenery of their own. */
const SCENES: Partial<Record<Land, Partial<Record<District, (g: GeoBuilder, rng: Rng, index: number) => void>>>> = {
  himalaya: { downtown: hillTown, midtown: valley, bridge: gorge, industrial: pass, park: pineForest },
  alpine: { downtown: hillTown, park: meadow },
  india: { industrial: fields, park: treeTunnel },
};

/** Local z runs from 0 (chunk start) to -CHUNK. */
const buildChunk = (rng: Rng, kind: District, index: number, land: Land): Shape => {
  roadside.setStyle(land);
  const { edges, lamps, gantry, overpass, flat, LAND } = roadside;
  const g = new GeoBuilder();
  const own = SCENES[land]?.[kind];
  const town = kind === 'downtown' || (kind === 'midtown' && !isHills(land));
  // Nearest first and the wide ground last, so hidden pixels are never shaded.
  edges(g, kind, rng);
  lamps(g);
  (own ?? roadside[kind])(g, rng, index);
  if (index === 1 && (town || !isHills(land))) gantry(g, kind === 'bridge' ? 0 : 1 + (ORDER.indexOf(kind) % 2));
  if (index === 2 && !own && (kind === 'midtown' || kind === 'industrial')) overpass(g);
  // Scenes in the hills bring ground of their own.
  if (!isHills(land) && kind !== 'bridge') {
    for (const side of [-1, 1]) flat(g, side * (BARRIER_D + 11.8), side * 420, -0.05, LAND.ground[kind], kind === 'park' ? -1 : 0.3);
  }
  return g.build();
};
