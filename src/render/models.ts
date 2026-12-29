import { BufferAttribute, BufferGeometry, Color, Matrix3, type Mesh, type MeshStandardMaterial, type Object3D, type Texture, Vector3 } from 'three';
import type { CarId } from '../config/vehicles';
import { PART } from './CarBuilder';

/**
 * Detailed cars, read from assets/cars/<car id>.glb. A car without a file, or with one that cannot be used,
 * keeps the shape from heroes.ts. What a file has to hold is written down in assets/cars/README.md.
 */
const FILES = import.meta.glob<string>('/assets/cars/*.glb', { query: '?url', import: 'default', eager: true });

/** A file above either of these is refused. */
export const MODEL_LIMITS = { triangles: 100_000, picture: 2048 } as const;

/** What each material of the file is to the game. */
const PARTS: Record<string, number> = {
  Paint: PART.PAINT, Trim: PART.TRIM, Gloss: PART.GLOSS, Lens: PART.LENS, Head: PART.HEAD, Tail: PART.TAIL, Left: PART.LEFT, Right: PART.RIGHT,
  Alloy: PART.ALLOY, Caliper: PART.GLOSS, Glass: PART.GLASS, Tyre: PART.RUBBER, Rim: PART.ALLOY,
};

/** Pictures of one surface. orm: how open it is, roughness and metal, as in any glTF file. */
export interface Skin {
  map: Texture | null;
  normalMap: Texture | null;
  orm: Texture | null;
}
export interface Rim {
  geo: BufferGeometry;
  /** Corners that take the colour of the rim, from and to. */
  tint: [from: number, to: number][];
}
export interface CarModel {
  paint: BufferGeometry;
  /** Everything on the body that is neither painted nor glass. */
  trim: BufferGeometry;
  glass: BufferGeometry;
  /** Both lie with the axle along x and show their outside to +x. */
  tyre: BufferGeometry;
  rims: Map<string, Rim>;
  blur: Rim;
  /** Where the number plate hangs. */
  plate: Vector3 | null;
  skins: { glass: Skin; tyre: Skin };
  /** The whole car on its four wheels. */
  triangles: number;
}

const materialOf = (m: Mesh): MeshStandardMaterial => (Array.isArray(m.material) ? m.material[0] : m.material) as MeshStandardMaterial;

/** All meshes under a node, or those that are wanted, as one shape. */
const gather = (root: Object3D, want: (material: string) => boolean): Rim => {
  const found: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh && want(materialOf(o as Mesh).name)) found.push(o as Mesh);
  });
  let corners = 0, count = 0;
  for (const { geometry: g } of found) {
    corners += g.attributes.position!.count;
    count += g.index?.count ?? g.attributes.position!.count;
  }
  const pos = new Float32Array(corners * 3), nor = new Float32Array(corners * 3), col = new Float32Array(corners * 3), uv = new Float32Array(corners * 2), part = new Float32Array(corners);
  const index = corners > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  const v = new Vector3(), turn = new Matrix3(), base = new Color();
  const tint: Rim['tint'] = [];
  let at = 0, k = 0;
  for (const mesh of found) {
    const g = mesh.geometry, { position, normal, color, uv: tex } = g.attributes, m = materialOf(mesh);
    if (!position || !normal) throw new Error(`${m.name} has no normals`);
    turn.getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).toArray(pos, (at + i) * 3);
      v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize().toArray(nor, (at + i) * 3);
      base.copy(m.color);
      if (color) base.setRGB(base.r * color.getX(i), base.g * color.getY(i), base.b * color.getZ(i));
      base.toArray(col, (at + i) * 3);
      if (tex) uv.set([tex.getX(i), tex.getY(i)], (at + i) * 2);
      part[at + i] = PARTS[m.name] ?? PART.GLOSS;
    }
    const n = g.index?.count ?? position.count;
    for (let i = 0; i < n; i++) index[k++] = at + (g.index ? g.index.getX(i) : i);
    if (m.name === 'Rim') tint.push([at, at + position.count]);
    at += position.count;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('normal', new BufferAttribute(nor, 3));
  geo.setAttribute('color', new BufferAttribute(col, 3));
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
  geo.setAttribute('aPart', new BufferAttribute(part, 1));
  geo.setIndex(new BufferAttribute(index, 1));
  return { geo, tint };
};

const skinOf = (root: Object3D): Skin => {
  let skin: Skin = { map: null, normalMap: null, orm: null };
  root.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    const m = materialOf(o as Mesh);
    skin = { map: m.map, normalMap: m.normalMap, orm: m.roughnessMap };
  });
  for (const t of Object.values(skin)) {
    const { width = 0, height = 0 } = ((t as Texture | null)?.image ?? {}) as { width?: number; height?: number };
    if (Math.max(width, height) > MODEL_LIMITS.picture) throw new Error(`a picture of ${width} x ${height} is more than ${MODEL_LIMITS.picture}`);
  }
  return skin;
};

const trianglesOf = (g: BufferGeometry): number => g.index!.count / 3;

/** Turns the contents of a file into what the game draws. Throws when something that it needs is missing or too big. */
export const readModel = (root: Object3D): CarModel => {
  root.updateMatrixWorld(true);
  const node = (name: string): Object3D => {
    const o = root.getObjectByName(name);
    if (!o) throw new Error(`no node called "${name}"`);
    return o;
  };
  const all = (): boolean => true;
  const shell = node('shell');
  const paint = gather(shell, (m) => m === 'Paint').geo;
  if (!paint.index!.count) throw new Error('nothing on "shell" has the material "Paint"');
  const trim = gather(shell, (m) => m !== 'Paint' && m !== 'Glass').geo;
  const glass = gather(node('glass'), all).geo;
  const tyre = gather(node('tyre'), all).geo;
  const rims = new Map<string, Rim>();
  root.traverse((o) => {
    if (o.name.startsWith('rim_') && o.name !== 'rim_blur') rims.set(o.name.slice(4), gather(o, all));
  });
  const first = rims.values().next().value;
  if (!first) throw new Error('no node called "rim_..."');
  const spinning = root.getObjectByName('rim_blur');
  const blur = spinning ? gather(spinning, all) : first;
  const heaviest = Math.max(...[...rims.values(), blur].map((r) => trianglesOf(r.geo)));
  const triangles = trianglesOf(paint) + trianglesOf(trim) + trianglesOf(glass) + 4 * (trianglesOf(tyre) + heaviest);
  if (triangles > MODEL_LIMITS.triangles) throw new Error(`${triangles} triangles are more than ${MODEL_LIMITS.triangles}`);
  const plate = root.getObjectByName('plate');
  return {
    paint, trim, glass, tyre, rims, blur, triangles,
    plate: plate ? new Vector3().setFromMatrixPosition(plate.matrixWorld) : null,
    skins: { glass: skinOf(node('glass')), tyre: skinOf(node('tyre')) },
  };
};

const read = async (url: string): Promise<CarModel> => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`answer ${answer.status}`);
  // Only fetched when there is a file to read.
  const [data, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    answer.arrayBuffer(), import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js'),
  ]);
  return readModel((await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')).scene);
};

export type Models = Map<CarId, CarModel>;

/** Fetches every car there is. Never throws: missing says which cars keep their simple shape, and why. */
export const loadModels = async (): Promise<{ models: Models; missing: string[] }> => {
  const models: Models = new Map();
  const missing: string[] = [];
  await Promise.all(Object.entries(FILES).map(async ([file, url]) => {
    const id = file.replace(/^.*\/|\.glb$/g, '');
    try {
      models.set(id as CarId, await read(url));
    } catch (e) {
      missing.push(`${id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }));
  return { models, missing };
};
