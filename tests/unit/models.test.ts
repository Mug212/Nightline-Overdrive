import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { BoxGeometry, Group, type BufferGeometry, Mesh, MeshStandardMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { LACQUER } from '../../src/config/tuning';
import { PLATE_FIRST, RIMS } from '../../src/config/style';
import { CAR_IDS, CARS, type CarId } from '../../src/config/vehicles';
import { flatPlate } from '../../src/render/carGeometry';
import { heroGeometry, heroWheel } from '../../src/render/heroes';
import { MODEL_LIMITS, readModel } from '../../src/render/models';

const FOLDER = 'assets/cars';
const files = existsSync(FOLDER) ? readdirSync(FOLDER).filter((f) => f.endsWith('.glb')) : [];
const count = (g: BufferGeometry): number => g.index!.count / 3;

interface Doc {
  nodes: { name?: string; mesh?: number; children?: number[]; translation?: number[]; scale?: number[] }[];
  meshes: { primitives: { indices: number; material: number; attributes: Record<string, number> }[] }[];
  materials: { name: string }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
  images: { name: string; bufferView: number }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
}
const open = (file: string): { doc: Doc; body: Buffer } => {
  const data = readFileSync(`${FOLDER}/${file}`), n = data.readUInt32LE(12);
  return { doc: JSON.parse(data.subarray(20, 20 + n).toString()) as Doc, body: data.subarray(28 + n) };
};
/** Width and height from the head of a WebP file: lossy, without loss, or extended. */
const webp = (b: Buffer): [number, number] => {
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') return [(b.readUInt32LE(21) & 0x3fff) + 1, ((b.readUInt32LE(21) >> 14) & 0x3fff) + 1];
  return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
};

describe('detailed cars in assets/cars', () => {
  it('has one for the coupe', () => {
    expect(files).toContain('coupe.glb');
  });

  it.each(files)('%s keeps to the limits, the names and the size of its car', (file) => {
    const id = file.replace('.glb', '') as CarId;
    expect(CAR_IDS).toContain(id);
    const { doc, body } = open(file), car = CARS[id];
    const under = (name: string): Doc['nodes'] => {
      const walk = (i: number): Doc['nodes'] => [doc.nodes[i]!, ...(doc.nodes[i]!.children ?? []).flatMap(walk)];
      const at = doc.nodes.findIndex((n) => n.name === name);
      expect(at, name).toBeGreaterThanOrEqual(0);
      return walk(at);
    };
    const triangles = (name: string): number => under(name).flatMap((n) => (n.mesh === undefined ? [] : doc.meshes[n.mesh]!.primitives)).reduce((sum, p) => sum + doc.accessors[p.indices]!.count / 3, 0);
    const rims = doc.nodes.map((n) => n.name).filter((n): n is string => !!n?.startsWith('rim_'));
    const total = triangles('shell') + triangles('glass') + 4 * (triangles('tyre') + Math.max(...rims.map(triangles)));
    if (process.env.SIZES) console.info(file, Math.round(total));
    expect(total).toBeLessThan(MODEL_LIMITS.triangles);
    for (const rim of RIMS) expect(rims).toContain(`rim_${rim.id}`);
    for (const name of ['Paint', 'Glass', 'Tyre', 'Rim']) expect(doc.materials.map((m) => m.name)).toContain(name);

    for (const image of doc.images) {
      const view = doc.bufferViews[image.bufferView]!, at = view.byteOffset ?? 0;
      expect(Math.max(...webp(body.subarray(at, at + view.byteLength))), image.name).toBeLessThanOrEqual(MODEL_LIMITS.picture);
    }
    // What you see must match what you hit.
    const low = [9, 9, 9], high = [-9, -9, -9];
    for (const n of under('shell')) {
      for (const p of n.mesh === undefined ? [] : doc.meshes[n.mesh]!.primitives) {
        const a = doc.accessors[p.attributes.POSITION!]!;
        for (let k = 0; k < 3; k++) {
          low[k] = Math.min(low[k]!, a.min![k]! * (n.scale?.[k] ?? 1) + (n.translation?.[k] ?? 0));
          high[k] = Math.max(high[k]!, a.max![k]! * (n.scale?.[k] ?? 1) + (n.translation?.[k] ?? 0));
        }
      }
    }
    expect(high[2]! - low[2]!).toBeGreaterThan(car.halfL * 2 - 0.15);
    expect(high[2]! - low[2]!).toBeLessThan(car.halfL * 2 + 0.32);
    expect(high[1]!).toBeLessThan(car.height + 0.25);
    expect(low[1]!).toBeGreaterThan(0.03);
    expect(Math.abs(high[0]! + low[0]!)).toBeLessThan(0.01);
  });

  it('knows what the simple coupe is made of', () => {
    const simple = count(heroGeometry('coupe', PLATE_FIRST)) + 4 * count(heroWheel('coupe', 1, false, RIMS[0]!));
    if (process.env.SIZES) console.info('simple coupe', simple);
    expect(simple).toBeLessThan(20_000);
  });

  it('paints it as ordered', () => {
    expect(LACQUER).toEqual({ metalness: 0.6, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 });
  });
});

/** The least a file can hold. */
const box = (name: string, material: string, geo: BufferGeometry = new BoxGeometry()): Group => {
  const g = new Group();
  g.name = name;
  g.add(new Mesh(geo, new MeshStandardMaterial({ name: material })));
  return g;
};
const file = (...skip: string[]): Group => {
  const shell = box('shell', 'Paint');
  shell.add(...box('', 'Trim').children);
  return new Group().add(...[shell, box('glass', 'Glass'), box('tyre', 'Tyre'), box('rim_gold6', 'Rim')].filter((g) => !skip.includes(g.name)));
};

describe('reading a car file', () => {
  it('sorts the parts and counts four wheels', () => {
    const m = readModel(file());
    expect(m.triangles).toBe(12 + 12 + 12 + 4 * 24);
    expect([...m.rims.keys()]).toEqual(['gold6']);
    expect(m.rims.get('gold6')!.tint).toEqual([[0, 24]]);
    expect(m.plate).toBeNull();
  });

  it.each(['shell', 'glass', 'tyre', 'rim_gold6'])('refuses a file without %s', (name) => {
    expect(() => readModel(file(name))).toThrow(/no node called/);
  });

  it('refuses too many triangles', () => {
    const root = file();
    root.add(box('rim_mesh10', 'Rim', new BoxGeometry(1, 1, 1, 50, 50, 1).rotateX(1)));
    expect(readModel(root).triangles).toBeLessThan(MODEL_LIMITS.triangles);
    root.getObjectByName('shell')!.add(...box('', 'Trim', new BoxGeometry(1, 1, 1, 220, 220, 1)).children);
    expect(() => readModel(root)).toThrow(/triangles/);
  });

  it('refuses a picture that is too large', () => {
    const root = file();
    const mesh = root.getObjectByName('tyre')!.children[0] as Mesh;
    (mesh.material as MeshStandardMaterial).map = new Texture({ width: 4096, height: 4096 });
    expect(() => readModel(root)).toThrow(/4096/);
  });

  it('writes on a plate only where there is one', () => {
    expect(count(flatPlate('ABC', null))).toBe(0);
    expect(count(flatPlate('ABC', { x: 0, y: 0.5, z: 2 }))).toBeGreaterThan(10);
  });
});
