import { type BufferGeometry, Color, Group, type IUniform, type Material, Matrix4, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';
import { LACQUER } from '../config/tuning';
import { type FinishOption, type Look, option } from '../config/style';
import { bendable, type ShaderPatch } from './bend';
import { CABIN } from './cabin';
import { PART } from './CarBuilder';
import { flatPlate } from './carGeometry';
import { carPatch, Fleet, share } from './Fleet';
import type { CarModel, Rim } from './models';

/** Paint: the values of the material itself, under dirt and snow. */
const PAINT: ShaderPatch = {
  ...carPatch,
  key: 'lacquer',
  coat: 'clearcoat',
  coatRough: 'clearcoatRoughness',
  vertexMove: '',
  vertexColor: 'vEmit = vec3(0.0); vCalm = 0.22; vMat = vec3(0.0, 0.0, 1.0); vColor.rgb *= aPaint;',
  surface: `
    float dirt = smoothstep(0.75, 0.15, vNlP.y * uFlip) * (0.25 + 0.35 * uWet);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.05, 0.045), dirt);
    roughnessFactor = mix(roughnessFactor, 0.8, dirt);`,
  emissive: '',
};
/** Glass: its picture says where it is clear. The rest is the black border with its dots, and the wires of the heater. */
const GLASS: ShaderPatch = {
  ...carPatch,
  key: 'pane',
  vertexPars: `${carPatch.vertexPars}${CABIN.vertexPars}`,
  vertexMove: '',
  vertexColor: `${CABIN.vertexColor} vEmit = vec3(0.0); vCalm = 0.22; vMat = vec3(0.0); vColor.rgb = vec3(1.0);`,
  fragmentPars: `${carPatch.fragmentPars}${CABIN.fragmentPars}`,
  surface: `
    float nlClear = 1.0;
    #ifdef USE_ROUGHNESSMAP
    nlClear = texelRoughness.r;
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.080, 0.086, 0.092), nlClear);
    metalnessFactor = nlClear;`,
  emissive: `
    if (vCabP.w > 0.5 && nlClear > 0.01) {
      float k = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      totalEmissiveRadiance += nlCabin() * ((1.0 - k * k * k * k * k) * nlClear);
    }`,
};
/** Rubber. At speed its blocks and letters run into each other. */
const TYRE: ShaderPatch = {
  ...carPatch,
  key: 'tyre',
  vertexMove: '',
  vertexColor: 'vEmit = vec3(0.0); vCalm = 0.22; vMat = vec3(0.0);',
  fragmentPars: `${carPatch.fragmentPars} uniform float uRoll;`,
  surface: `
    #if defined(USE_MAP) && defined(USE_ROUGHNESSMAP)
    if (uRoll > 0.0) {
      vec3 c = vec3(0.0);
      float q = 0.0;
      for (int i = 0; i < 4; i++) {
        vec2 at = vMapUv + vec2(0.11 + 0.271 * float(i), 0.0);
        c += texture2D(map, at).rgb;
        q += texture2D(roughnessMap, at).g;
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, c * 0.25 * vColor.rgb, uRoll);
      roughnessFactor = mix(roughnessFactor, q * 0.25, uRoll);
    }
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.05, 0.045), 0.18 + 0.2 * uWet);`,
  normal: 'normal = normalize(mix(normal, nonPerturbedNormal, 0.85 * uRoll));',
  emissive: '',
};

/** The rim in its colour, as a shape of its own. */
const tinted = ({ geo, tint }: Rim, color: string): BufferGeometry => {
  const g = share(geo), col = geo.attributes.color!.clone(), c = new Color(color);
  for (const [from, to] of tint) for (let i = from; i < to; i++) col.setXYZ(i, col.getX(i) * c.r, col.getY(i) * c.g, col.getZ(i) * c.b);
  g.setAttribute('color', col);
  return g;
};

const WHITE = [1, 1, 1] as const;
const FLIP = new Matrix4().makeRotationY(Math.PI);
const m = new Matrix4();
const NOWHERE = new Matrix4().makeScale(0, 0, 0);
const STILL = new Matrix4();

/** One detailed car ready to be drawn: six shapes, all four wheels in two of them. */
export class Kit {
  readonly body = new Group();
  readonly wheels = new Group();
  /** What the driver sees of the outside. */
  readonly nose = new Group();
  /** Body and wheels together, for a picture. */
  readonly whole = new Group();
  readonly fleets: Fleet[];
  /** All that does not turn. */
  private still: Fleet[];
  private plate: Fleet;
  private tyres: Fleet;
  private rims: Fleet;
  private blurs: Fleet;
  private plateText: string | null = null;
  private rim = '';
  /** Rims seen so far, still and spinning. They share their points with each other, so they are kept, not thrown away. */
  private tried = new Map<string, [BufferGeometry, BufferGeometry]>();

  constructor(private model: HeroModel, trimMat: Material) {
    const { shapes, paint, glass, tyre } = model;
    const shell = [new Fleet(share(shapes.paint), paint, 1), new Fleet(share(shapes.trim), trimMat, 1), new Fleet(share(shapes.glass), glass, 1)];
    this.plate = new Fleet(flatPlate('', model.plate), trimMat, 1);
    this.tyres = new Fleet(share(shapes.tyre), tyre, 4);
    const [any] = shapes.rims.values();
    this.rims = new Fleet(share(any!.geo), trimMat, 4);
    this.blurs = new Fleet(share(shapes.blur.geo), trimMat, 4);
    const noses = [new Fleet(share(model.nose.paint), paint, 1), new Fleet(share(model.nose.trim), trimMat, 1)];
    this.body.add(...shell.map((f) => f.mesh), this.plate.mesh);
    this.wheels.add(this.tyres.mesh, this.rims.mesh, this.blurs.mesh);
    this.nose.add(...noses.map((f) => f.mesh));
    this.still = [...shell, this.plate, ...noses];
    this.fleets = [...this.still, this.tyres, this.rims, this.blurs];
  }

  /** Builds only what changed. Never during a run. */
  dress(look: Look): void {
    if (look.plate !== this.plateText) this.plate.reshape(flatPlate((this.plateText = look.plate), this.model.plate));
    if (look.rims === this.rim) return;
    this.rim = look.rims;
    const { rims, blur } = this.model.shapes, { id, color } = option('rims', look.rims);
    let pair = this.tried.get(id);
    if (!pair) this.tried.set(id, (pair = [tinted(rims.get(id) ?? [...rims.values()][0]!, color), tinted(blur, color)]));
    this.rims.reshape(pair[0], true);
    this.blurs.reshape(pair[1], true);
  }

  /** One wheel. The outside of the shape faces right, so on the left it is turned round. */
  wheel(at: Matrix4, left: boolean, fast: boolean): void {
    m.copy(at);
    if (left) m.multiply(FLIP);
    this.tyres.push(m, WHITE, 0, 0, 0, 0);
    (fast ? this.blurs : this.rims).push(m, WHITE, 0, 0, 0, 0);
  }

  flush(paint: readonly number[], head: number, tail: number): void {
    for (const f of this.still) f.push(STILL, paint, head, tail, 0, 0);
    for (const f of this.fleets) f.flush();
  }

  /** Too small to see, for the one picture that sends everything to the graphics card. */
  hide(): void {
    for (const f of this.fleets) {
      f.push(NOWHERE, WHITE, 0, 0, 0, 0);
      f.flush();
    }
  }
}

/** The materials of a detailed car, shared by the one on the road and the one in the garage's pictures. */
export class HeroModel {
  readonly paint = new MeshPhysicalMaterial({ vertexColors: true, ...LACQUER });
  readonly glass: MeshStandardMaterial;
  readonly tyre: MeshStandardMaterial;
  /** 1 when the wheels turn too fast to see the tread. */
  readonly roll = { value: 0 };
  readonly road: Kit;
  readonly photo: Kit;
  readonly plate: CarModel['plate'];

  constructor(readonly shapes: CarModel, readonly nose: { paint: BufferGeometry; trim: BufferGeometry }, uniforms: Record<string, IUniform>, trimMat: Material) {
    this.plate = shapes.plate;
    const { glass, tyre } = shapes.skins;
    if (tyre.map) tyre.map.anisotropy = 4;
    if (tyre.normalMap) tyre.normalMap.anisotropy = 4;
    this.glass = new MeshStandardMaterial({ vertexColors: true, map: glass.map, roughnessMap: glass.orm, roughness: glass.orm ? 1 : 0.045, metalness: 1 });
    this.tyre = new MeshStandardMaterial({ vertexColors: true, map: tyre.map, normalMap: tyre.normalMap, roughnessMap: tyre.orm, roughness: tyre.orm ? 1 : 0.9, metalness: 0 });
    for (const [mat, patch] of [[this.paint, PAINT], [this.glass, GLASS], [this.tyre, TYRE]] as const) {
      bendable<Material>(mat, patch);
      const inner = mat.onBeforeCompile;
      mat.onBeforeCompile = (sh, gl) => {
        inner.call(mat, sh, gl);
        Object.assign(sh.uniforms, uniforms, { uRoll: this.roll });
      };
    }
    this.road = new Kit(this, trimMat);
    this.photo = new Kit(this, trimMat);
    this.photo.whole.add(this.photo.body, this.photo.wheels);
  }

  /** The finish every car leaves the factory with is LACQUER. The others are what the garage sells. */
  finish({ id, rough, metal, coat }: FinishOption): void {
    const own = id === 'metallic';
    this.paint.roughness = own ? LACQUER.roughness : rough;
    this.paint.metalness = own ? LACQUER.metalness : metal;
    // Never quite nothing: without a coat three would build another shader.
    this.paint.clearcoat = own ? LACQUER.clearcoat : Math.max(coat, 0.001);
  }
}

/** The glass carries the measures of the cabin behind it in place of a colour, as in the simple shape. */
export const lendCabin = (glass: BufferGeometry, simple: BufferGeometry): void => {
  const part = simple.attributes.aPart!, from = simple.attributes.color!, to = glass.attributes.color!;
  for (let i = 0; i < part.count; i++) {
    if (Math.abs(part.getX(i) - PART.GLASS) > 0.4 || from.getX(i) < 0.5) continue;
    for (let k = 0; k < to.count; k++) to.setXYZ(k, from.getX(i), from.getY(i), from.getZ(i));
    return;
  }
};
