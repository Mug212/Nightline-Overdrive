import { Group, Mesh, MeshLambertMaterial, type BufferGeometry } from 'three';
import { BARRIER_D } from '../config/road';
import { Rng } from '../core/Rng';
import { bendable } from './bend';
import { GeoBuilder } from './GeoBuilder';
import { LAMP_SPACING } from './RoadMesh';

/** Four lamps, so the left-right lamp rhythm repeats exactly. */
export const CHUNK = LAMP_SPACING * 4;
const VARIANTS = 6;
const BEHIND = 24;

const CONCRETE = '#39414f';
const DARK = '#1b212c';
const LAMP = '#ffa53c';

/** Grey-box roadside, recycled as the player moves. Each chunk is one draw call. */
export class World {
  readonly group = new Group();
  private chunks: Mesh[] = [];
  private count = VARIANTS;

  constructor(seed: number) {
    const mat = bendable(new MeshLambertMaterial({ vertexColors: true }), {
      key: 'world',
      vertexPars: 'attribute float aPart; varying float vGlow;',
      vertexColor: 'vGlow = aPart;',
      fragmentPars: 'varying float vGlow;',
      // Emissive parts carry their brightness in aPart.
      fragmentEmissive: 'totalEmissiveRadiance += vColor.rgb * vGlow;',
    });
    const rng = new Rng(seed);
    for (let i = 0; i < VARIANTS; i++) {
      const mesh = new Mesh(buildChunk(rng, i), mat);
      mesh.frustumCulled = false;
      this.chunks.push(mesh);
      this.group.add(mesh);
    }
  }

  setCount(n: number): void {
    this.count = Math.min(n, VARIANTS);
  }

  update(s: number): void {
    const first = Math.floor((s - BEHIND) / CHUNK);
    for (const c of this.chunks) c.visible = false;
    for (let i = 0; i < this.count; i++) {
      const slot = first + i;
      const mesh = this.chunks[((slot % VARIANTS) + VARIANTS) % VARIANTS]!;
      mesh.position.z = s - slot * CHUNK;
      mesh.visible = true;
    }
  }
}

/** Local z runs from 0 (chunk start) to -CHUNK. */
const buildChunk = (rng: Rng, index: number): BufferGeometry => {
  const g = new GeoBuilder();
  const step = 10;
  for (let z = 0; z < CHUNK; z += step) {
    const mid = -z - step / 2;
    for (const side of [-1, 1]) {
      const x = side * BARRIER_D;
      // Concrete wall with a rail on top, and a post every 5 m to give the edge a rhythm.
      g.taper(mid, step, step, 0, 0, 0.62, 0.5, 0.24, CONCRETE, 0, x + side * 0.26);
      g.box(x + side * 0.26, 0.92, mid, 0.09, 0.11, step, '#4d5768');
      for (const p of [0, 5]) g.box(x + side * 0.26, 0.76, -z - p - 0.1, 0.09, 0.3, 0.14, '#2a313d');
      g.box(x - side * 0.02, 0.5, -z - 0.2, 0.05, 0.09, 0.16, side > 0 ? '#ffb45c' : '#dfe8ff', 1.5);
      // Service road beside the wall, where the car waits on the menu.
      const a = side > 0 ? x + 0.5 : x - 7;
      g.quad([a, -0.01, -z - step], [a, -0.01, -z], [a + 6.5, -0.01, -z], [a + 6.5, -0.01, -z - step], '#262e3d');
      // Ground outside the wall.
      g.quad(
        [side > 0 ? x + 0.4 : -150, -0.04, -z - step],
        [side > 0 ? x + 0.4 : -150, -0.04, -z],
        [side > 0 ? 150 : x - 0.4, -0.04, -z],
        [side > 0 ? 150 : x - 0.4, -0.04, -z - step],
        '#0c111b',
      );
    }
  }
  for (let i = 0; i < 4; i++) {
    const z = -(i + 0.5) * LAMP_SPACING;
    const side = i % 2 === 0 ? 1 : -1;
    const x = side * (BARRIER_D + 0.75);
    g.box(x, 4.5, z, 0.17, 9.4, 0.17, DARK);
    g.box(x - side * 1.5, 9.15, z, 3.2, 0.12, 0.14, DARK);
    g.box(x - side * 2.9, 9.06, z, 0.95, 0.1, 0.4, LAMP, 5);
  }
  for (const side of [-1, 1]) {
    let z = -rng.range(0, 14);
    while (z > -CHUNK + 14) {
      const w = rng.range(12, 26);
      const l = rng.range(12, 30);
      const h = rng.range(7, 20) * (rng.chance(0.25) ? 2.4 : 1);
      const x = side * (rng.range(20, 34) + w / 2);
      const depth = Math.min(l, CHUNK + z);
      g.box(x, h / 2 - 0.25, z - depth / 2, w, h, depth, rng.chance(0.5) ? '#1c2331' : '#232b3a');
      // A few lit rows, enough to read distance and speed.
      const face = x - side * (w / 2 + 0.04);
      for (let y = 3; y < h - 2; y += 3.4) {
        for (let k = 2; k < depth - 3; k += 4) {
          if (rng.chance(0.2)) g.box(face, y, z - k - 1, 0.06, 1.5, 2, rng.chance(0.75) ? '#ffc27a' : '#bcd4ff', 0.75);
        }
      }
      z -= depth + rng.range(3, 16);
    }
  }
  if (index % 3 === 1) {
    // Overhead gantry: the strongest speed cue on a real motorway.
    const z = -CHUNK * 0.5 - 6;
    for (const side of [-1, 1]) g.box(side * (BARRIER_D + 0.8), 3.6, z, 0.42, 7.6, 0.42, '#2b3340');
    g.box(0, 7.3, z, BARRIER_D * 2 + 2, 0.45, 0.45, '#2b3340');
    for (const x of [-3.7, 3.7]) {
      g.box(x, 6.6, z + 0.34, 5.6, 2.0, 0.12, '#12543a', 0.55);
      g.box(x, 6.6, z + 0.41, 5.2, 0.08, 0.02, '#eaf2ff', 0.9);
    }
  }
  return g.build();
};
