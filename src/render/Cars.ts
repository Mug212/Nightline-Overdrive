import {
  BufferGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3,
} from 'three';
import { BARRIER_D } from '../config/road';
import { FACTORY, type Look, option } from '../config/style';
import { CARS, type PlayerCar, type Region, VEHICLES, type VehicleKind } from '../config/vehicles';
import { clamp, lerp } from '../core/math';
import type { Player } from '../sim/Player';
import { MAX_VEHICLES } from '../sim/Traffic';
import { LaneState, type Vehicle } from '../sim/types';
import { bendable, bendDepth, type ShaderPatch } from './bend';
import { CABIN } from './cabin';
import { PART } from './CarBuilder';
import { Contacts } from './Contacts';
import { Underglow } from './Underglow';
import { distantGeometry, trafficGeometry } from './carGeometry';
import { heroGeometry, heroWheel } from './heroes';
import type { Glows } from './Glows';
import type { GroundLight } from './GroundLight';
import { DRAW, ROAD_CARS, world } from './uniforms';
import { BAY, KERB_X, World } from './World';

/** Real fleet colours: mostly silver, white, black and grey, with a few that are not. */
const PAINTS: Rgb[] = [
  [0.60, 0.62, 0.64], [0.86, 0.87, 0.86], [0.045, 0.05, 0.055], [0.05, 0.10, 0.26],
  [0.42, 0.025, 0.02], [0.17, 0.18, 0.20], [0.46, 0.41, 0.32], [0.07, 0.17, 0.13],
];
type Rgb = [number, number, number];
/** More white than anything else, as in any Indian car park. */
const INDIA: Rgb[] = [[0.80, 0.81, 0.80], [0.84, 0.85, 0.84], [0.56, 0.58, 0.60], [0.15, 0.16, 0.18], [0.40, 0.022, 0.018], [0.035, 0.08, 0.26], [0.16, 0.085, 0.045], [0.035, 0.038, 0.042]];
const WHITE: Rgb = [0.78, 0.78, 0.75], ORANGE: Rgb = [0.60, 0.15, 0.015], YELLOW: Rgb = [0.66, 0.38, 0.02], RED: Rgb = [0.42, 0.02, 0.015], BLUE: Rgb = [0.03, 0.12, 0.40], GREEN: Rgb = [0.02, 0.17, 0.06], SOOT: Rgb = [0.014, 0.015, 0.018], OLIVE: Rgb = [0.062, 0.078, 0.034];
const POLICE: Rgb = [0.03, 0.035, 0.05];
/** Those that work for a living wear colours of their own. */
const LIVERY: Partial<Record<VehicleKind, Rgb[]>> = {
  police: [POLICE], taxi: [SOOT],
  auto: [GREEN, SOOT, GREEN, GREEN, SOOT, GREEN, SOOT, GREEN],
  tempo: [WHITE, YELLOW, WHITE, BLUE, WHITE, RED, WHITE, YELLOW],
  truck: [ORANGE, BLUE, RED, YELLOW, GREEN, ORANGE, WHITE, YELLOW],
  tipper: [YELLOW, WHITE, ORANGE, YELLOW, WHITE, BLUE, YELLOW, ORANGE],
  citybus: [RED, BLUE, RED, GREEN, RED, RED, BLUE, GREEN],
  classic: [WHITE, SOOT, WHITE, [0.09, 0.22, 0.24], YELLOW, WHITE, [0.55, 0.49, 0.36], SOOT],
  maxi: [WHITE, WHITE, [0.56, 0.58, 0.60], WHITE, [0.40, 0.36, 0.28], WHITE, SOOT, WHITE],
  trail: [RED, SOOT, WHITE, [0.055, 0.075, 0.05], RED, [0.14, 0.15, 0.17], [0.50, 0.40, 0.24], SOOT],
  pickup: [WHITE, WHITE, [0.56, 0.58, 0.60], RED, WHITE, BLUE, [0.40, 0.36, 0.28], WHITE],
  jeep: [OLIVE, OLIVE, RED, OLIVE, SOOT, OLIVE, WHITE, OLIVE],
  sacks: [ORANGE, RED, ORANGE, YELLOW, BLUE, ORANGE, GREEN, WHITE],
};
/** What each type is painted with, for the eight paints a vehicle can draw. */
const TINTS: Record<Region, readonly Rgb[][]> = {
  world: VEHICLES.map((v) => LIVERY[v.kind] ?? PAINTS),
  india: VEHICLES.map((v) => LIVERY[v.kind] ?? INDIA),
  hills: VEHICLES.map((v) => LIVERY[v.kind] ?? INDIA),
};
/** Height of the rear and front lamps, so halos sit on them. */
const LAMPS: Record<VehicleKind, [rear: number, front: number]> = {
  hatch: [0.92, 0.76], sedan: [0.86, 0.69], suv: [1.05, 0.88], van: [1.24, 0.9], semi: [0.86, 0.84], bus: [1.3, 0.77], police: [0.86, 0.69],
  mini: [0.82, 0.715], zip: [0.89, 0.7], premium: [0.82, 0.66], cross: [0.98, 0.86], midsuv: [0.99, 0.67], ladder: [1.3, 0.885], taxi: [0.78, 0.68],
  auto: [0.79, 0.755], tempo: [0.6, 0.81], truck: [0.76, 1.1], tipper: [0.86, 0.82], citybus: [1.13, 0.92],
  classic: [0.74, 0.76], maxi: [0.98, 0.86], trail: [0.98, 0.9], pickup: [0.93, 0.86], jeep: [0.72, 0.82], sacks: [0.76, 1.1],
};
const LAMP_AT = VEHICLES.map((v) => LAMPS[v.kind]);
const indexOf = (kind: VehicleKind): number => VEHICLES.findIndex((v) => v.kind === kind);
/** What stands at the kerb, most often the first. */
const AT_KERB: Record<Region, number[]> = {
  world: (['hatch', 'sedan', 'suv', 'van'] as const).map(indexOf),
  india: (['zip', 'midsuv', 'auto', 'mini'] as const).map(indexOf),
  hills: (['maxi', 'zip', 'trail', 'mini'] as const).map(indexOf),
};
/** What stands at the kerb: the dull colours people really buy, and never the red of the player's car. */
const PARKED = [0, 0, 0, 1, 1, 1, 2, 2, 5, 5, 5, 3, 3, 6, 7, 0];
/** Red clips to orange in the ACES curve above about 1, so extra brightness comes from the halo. */
const TAIL_GLOW = 0.75;
const BRAKE_GLOW = 2.4;
/** The height of the middle brake light on each car. */
const BRAKE_Y = { coupe: 0.75, zip: 0.89, mini: 0.82, midsuv: 0.99, ladder: 1.09, drift: 0.735, track: 0.65, hyper: 0.7 } as const;
/** The same shape with its own slot for paint and lamps. */
const share = (geo: BufferGeometry): BufferGeometry => {
  const g = new BufferGeometry();
  for (const [name, attr] of Object.entries(geo.attributes)) g.setAttribute(name, attr);
  return g.setIndex(geo.index);
};

/** Bonnet and door mirrors: all a driver sees of the outside of the car. */
const front = (geo: BufferGeometry, { lift, cabin }: PlayerCar): BufferGeometry => {
  const g = share(geo);
  const pos = geo.attributes.position!, part = geo.attributes.aPart!, idx = geo.index!;
  const keep: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const tri = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    // Nothing above the bonnet: the windscreen of a car with its cabin far forward starts here too.
    const nose = tri.every((v) => pos.getZ(v) < -0.72 && pos.getY(v) > 0.35 && pos.getY(v) < 0.87 + lift && Math.abs(part.getX(v) - PART.GLASS) > 0.4);
    const mirror = tri.every((v) => Math.abs(pos.getX(v)) > 0.982 * cabin - 0.102 && pos.getY(v) > 0.78 + lift && pos.getZ(v) < 0);
    if (nose || mirror) keep.push(...tri);
  }
  return g.setIndex(keep);
};

const range = (a: number, b = a): string => `(aPart > ${(a - 0.5).toFixed(1)} && aPart < ${(b + 0.5).toFixed(1)})`;

const patch: ShaderPatch = {
  key: 'car',
  // aLamp: head, tail, left blinker, right blinker brightness.
  vertexPars: `
    attribute float aPart;
    attribute vec3 aPaint;
    attribute vec4 aLamp;
    uniform float uNight;
    uniform float uTime;
    uniform float uKerb;
    uniform vec3 uFinish;
    varying vec3 vEmit;
    varying vec3 vMat;
    varying float vCalm;`,
  // Bus doors open to the kerb. Those on the other side shrink to nothing.
  vertexMove: 'if ((fract(aPart + 0.5) - 0.5) * uKerb < -0.1) transformed = vec3(0.0);',
  vertexColor: `
    vEmit = vec3(0.0);
    // Snow settles on slow traffic. The player's car, the only one placed without a matrix, is too fast to keep any.
    vCalm = dot(abs(instanceMatrix[3].xz), vec2(1.0)) < 0.001 ? 0.22 : 0.9;
    // roughness, metalness, and 1 for paint: it gets dirty, holds snow and wears a clear coat
    vMat = vec3(0.85, 0.0, 0.0);
    if (${range(PART.PAINT)}) { vColor.rgb *= aPaint; vMat = vCalm < 0.5 ? uFinish : vec3(0.24, 0.16, 1.0); }
    else if (${range(PART.HEAD)}) { vEmit = vec3(0.92, 0.96, 1.0) * aLamp.x; vMat = vec3(0.1, 0.2, 0.0); }
    else if (${range(PART.TAIL)}) { vColor.rgb = vec3(0.34, 0.01, 0.01); vEmit = vec3(1.0, 0.016, 0.010) * aLamp.y; vMat = vec3(0.12, 0.1, 0.0); }
    else if (${range(PART.LEFT, PART.RIGHT)}) { vColor.rgb = vec3(0.32, 0.13, 0.02); vEmit = vec3(1.0, 0.36, 0.03) * (aPart < 4.5 ? aLamp.z : aLamp.w); vMat = vec3(0.14, 0.1, 0.0); }
    else if (${range(PART.GLASS)}) { vColor.rgb = vec3(0.10, 0.115, 0.13); vMat = vec3(0.045, 0.62, 0.0); }
    else if (${range(PART.ALLOY)}) vMat = vec3(0.27, 0.95, 0.0);
    else if (${range(PART.RUBBER)}) vMat = vec3(0.96, 0.0, 0.0);
    else if (${range(PART.PLATE)}) vMat = vec3(0.50, 0.0, 0.7);
    else if (${range(PART.GLOSS)}) vMat = vec3(0.11, 0.25, 0.0);
    else if (${range(PART.CABIN)}) {
      // Rooms behind glass: dark by day, lit at night. Amber and red ones are lamps and signs, which are always on.
      float sign_ = step(vColor.b * 3.0, vColor.r), lit = max(uNight, sign_);
      // Bright under the ceiling lights, dim down by the seats.
      vEmit = vColor.rgb * mix(0.5 * lit, 0.85, uNight) * mix(0.10 + 0.62 * smoothstep(1.35, 2.5, position.y), 1.0, sign_);
      vColor.rgb = mix(vec3(0.10, 0.115, 0.13), vColor.rgb * 0.5, lit);
      vMat = mix(vec3(0.045, 0.62, 0.0), vec3(0.1, 0.3, 0.0), lit);
    }
    else if (${range(PART.BLUE)}) { vColor.rgb = vec3(0.02, 0.05, 0.4); vEmit = vec3(0.02, 0.10, 1.0) * 5.0 * smoothstep(0.55, 0.62, fract(uTime * 1.2)); vMat = vec3(0.15, 0.0, 0.0); }
    else if (${range(PART.RED)}) { vColor.rgb = vec3(0.4, 0.02, 0.02); vEmit = vec3(1.0, 0.02, 0.02) * 4.0 * smoothstep(0.05, 0.12, fract(uTime * 1.2)) * step(fract(uTime * 1.2), 0.5); vMat = vec3(0.15, 0.0, 0.0); }
    else if (${range(PART.LENS)}) vMat = vec3(0.07, 0.35, 0.0);`,
  fragmentPars: 'varying vec3 vEmit; varying vec3 vMat; varying float vCalm; uniform float uThrift;',
  surface: `
    roughnessFactor = vMat.x;
    metalnessFactor = vMat.y;
    // Road film: dirt climbs the lower body, more so in the wet.
    float dirt = smoothstep(0.75, 0.15, vNlP.y * uFlip) * (0.25 + 0.35 * uWet);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.05, 0.045), dirt * vMat.z);
    roughnessFactor = mix(roughnessFactor, 0.8, dirt * vMat.z);`,
  normal: `
    if (uSnow > 0.01) {
      vec3 up = transformNormalByInverseViewMatrix(normal, viewMatrix);
      float cap = uSnow * vMat.z * vCalm * smoothstep(0.80, 0.98, up.y * uFlip) * smoothstep(0.10, 0.9, nlNoise(vNlP.xz * 3.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.78, 0.84), cap * 0.85);
      roughnessFactor = mix(roughnessFactor, 0.95, cap);
      metalnessFactor *= 1.0 - cap;
    }`,
  emissive: 'totalEmissiveRadiance += vEmit;',
};

class Fleet {
  readonly mesh: InstancedMesh;
  private paint: InstancedBufferAttribute;
  private lamp: InstancedBufferAttribute;
  n = 0;
  /** How many the main view draws. The rest are only for the reflection. */
  private main = -1;
  private total = 0;

  constructor(geo: BufferGeometry, mat: MeshStandardMaterial, readonly capacity: number, order: number = DRAW.HERO) {
    this.paint = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.lamp = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.paint.setUsage(DynamicDrawUsage);
    this.lamp.setUsage(DynamicDrawUsage);
    geo.setAttribute('aPaint', this.paint);
    geo.setAttribute('aLamp', this.lamp);
    this.mesh = new InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.customDepthMaterial = depth;
  }

  push(m: Matrix4, paint: readonly number[], head: number, tail: number, left: number, right: number): void {
    if (this.n >= this.capacity) return;
    m.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    this.paint.setXYZ(this.n, paint[0]!, paint[1]!, paint[2]!);
    this.lamp.setXYZW(this.n, head, tail, left, right);
    this.n++;
  }

  /** Another shape for the same cars. The old one is gone afterwards. */
  reshape(geo: BufferGeometry): void {
    this.mesh.geometry.dispose();
    geo.setAttribute('aPaint', this.paint);
    geo.setAttribute('aLamp', this.lamp);
    this.mesh.geometry = geo;
  }

  /** Adds another fleet's cars after this one's own. They show only in the reflection. */
  borrow(from: Fleet, count: number): void {
    this.main = this.n;
    const room = Math.min(count, this.capacity - this.n);
    const a = this.mesh.instanceMatrix.array, b = from.mesh.instanceMatrix.array;
    for (let i = 0; i < room * 16; i++) a[this.n * 16 + i] = b[i]!;
    for (let i = 0; i < room * 3; i++) this.paint.array[this.n * 3 + i] = from.paint.array[i]!;
    for (let i = 0; i < room * 4; i++) this.lamp.array[this.n * 4 + i] = from.lamp.array[i]!;
    this.n += room;
  }

  show(all: boolean): void {
    this.mesh.count = all || this.main < 0 ? this.total : this.main;
    this.mesh.visible = this.mesh.count > 0;
  }

  flush(): void {
    this.total = this.n;
    this.show(false);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.paint.needsUpdate = true;
    this.lamp.needsUpdate = true;
    this.n = 0;
  }
}

const depth = bendDepth();
const spot = { type: 0, paint: 0, nudge: 0 };
const m = new Matrix4();
const r = new Matrix4();
const NOWHERE = new Matrix4().makeScale(0, 0, 0);

/** Draws every vehicle from interpolated simulation state. */
export class Cars {
  readonly group = new Group();
  readonly body = new Group();
  readonly car = new Group();
  /** 0 to 1: how bright the player's lamps are. */
  head = 1;
  /** 0 to 1: how far lamps are drawn out into streaks. */
  stretch = 0;
  private close: (Fleet | undefined)[] = [];
  private far: (Fleet | undefined)[] = [];
  /** A few boxes each, for the cars that are only some pixels wide. */
  private dots: (Fleet | undefined)[] = [];
  /** Cars at the kerb. Apart from the traffic, because the wet road never needs to mirror them. */
  private kerb: (Fleet | undefined)[] = [];
  /** The few of them right beside the player, in full detail. */
  private kerbClose: (Fleet | undefined)[] = [];
  private parked: Fleet[] = [];
  region: Region | null = null;
  /** For one picture every shape is drawn, too small to see, so that the graphics card has it before the run needs it. */
  parade = false;
  private tier: 'low' | 'medium' | 'high' = 'medium';
  private shadows = true;
  private contacts = new Contacts(48);
  /** Beyond this the simple body is used. */
  private lod = 60;
  /** And beyond this the boxes. */
  private dot = 110;
  /** Low shows only lamps and buildings on the wet road, no car bodies. */
  private bare = false;
  private kerbReach = 130;
  private kerbNear = 30;
  private hero: Fleet;
  private bonnet: Fleet;
  /** True while the camera sits in the driver's seat. */
  private inside = false;
  private spinners: Group[] = [];
  private spokes: Fleet[] = [];
  private blurs: Fleet[] = [];
  private hubs: Group[] = [];
  private heroLit = 0;
  /** The car on show and how it looks. In the garage that may be one the player does not own yet. */
  shown: PlayerCar = CARS.coupe;
  private look: Look = { ...FACTORY.coupe };
  private paintOf: readonly number[] = option('paint', FACTORY.coupe.paint).rgb;
  /** Roughness, metal and lacquer of the player's paint. */
  private finish = { value: new Vector3(0.24, 0.16, 1) };
  readonly underglow = new Underglow();
  private nearZ = new Float32Array(ROAD_CARS);

  private thrift = { value: 0 };
  /** 1 when the kerb is on a vehicle's right, -1 in countries that drive on the left. */
  readonly kerbSide = { value: 1 };
  private plain: MeshStandardMaterial;
  private coated: MeshStandardMaterial;
  private everyone: Fleet[] = [];
  private farther: Fleet[] = [];

  constructor(private glows: Glows, private ground: GroundLight) {
    const paint = (p: ShaderPatch): MeshStandardMaterial => {
      const mat = bendable(new MeshStandardMaterial({ vertexColors: true }), p);
      const inner = mat.onBeforeCompile;
      mat.onBeforeCompile = (sh, gl) => {
        inner.call(mat, sh, gl);
        sh.uniforms.uThrift = this.thrift;
        sh.uniforms.uKerb = this.kerbSide;
        sh.uniforms.uFinish = this.finish;
      };
      return mat;
    };
    const mat = (this.plain = paint(patch));
    // Metallic paint under clear lacquer, as on any real car.
    this.coated = paint({
      ...patch,
      key: 'coat',
      coat: 'vMat.z',
      vertexPars: `${patch.vertexPars}${CABIN.vertexPars}`,
      vertexColor: `${CABIN.vertexColor}${patch.vertexColor}${CABIN.vertexGlass}`,
      fragmentPars: `${patch.fragmentPars}${CABIN.fragmentPars}`,
      emissive: `${patch.emissive}${CABIN.emissive}`,
      surface: `${patch.surface}
        highp vec2 flAt = (vNlP.xy + vNlP.zz * 0.7) * 420.0;
        float flSize = max(fwidth(flAt.x), fwidth(flAt.y));
        if (vMat.x > 0.23 && vMat.x < 0.25) {
          // Metallic flake: tiny facets that catch light only close up. Smaller than a pixel they are
          // just noise, and pale paint has none.
          float fl = mix(nlHash(floor(flAt)), 0.5, max(smoothstep(0.5, 1.8, flSize), 0.9 * smoothstep(0.15, 0.55, min(diffuseColor.g, diffuseColor.b))));
          // Dull enough under the coat to skip its own reflection, where that has to be saved.
          roughnessFactor = mix(0.52 + 0.2 * (fl - 0.5), 0.74, uThrift);
          diffuseColor.rgb *= 0.86 + 0.4 * fl;
          metalnessFactor = 0.2;
        }`,
    });
    this.group.add(this.contacts.mesh);

    const { id, track, wheelR, wheelBase } = this.shown;
    const shell = heroGeometry(id, this.look.plate);
    const rim = option('rims', this.look.rims);
    this.hero = new Fleet(shell, mat, 1);
    this.bonnet = new Fleet(front(shell, this.shown), mat, 1);
    this.hero.mesh.castShadow = true;
    this.body.add(this.hero.mesh, this.bonnet.mesh);
    this.car.add(this.body);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const hub = new Group();
      const spin = new Group();
      const spokes = new Fleet(heroWheel(id, x, false, rim), mat, 1);
      const blur = new Fleet(heroWheel(id, x, true, rim), mat, 1);
      hub.position.set((x * track) / 2, wheelR, (z * wheelBase) / 2);
      spokes.mesh.castShadow = true;
      spin.add(spokes.mesh);
      hub.add(spin, blur.mesh);
      this.car.add(hub);
      this.hubs.push(hub);
      this.spinners.push(spin);
      this.spokes.push(spokes);
      this.blurs.push(blur);
    }
    this.car.add(this.underglow.mesh);
    this.group.add(this.car);
  }

  private sitter: { group: Group; shell: Fleet; wheels: Fleet[] } | null = null;
  private keptFinish = new Vector3();

  /** A second car, apart from the one on the road, that stands still for its picture. */
  pose(car: PlayerCar, look: Look): Group {
    const rim = option('rims', look.rims), paint = option('paint', look.paint).rgb;
    const { rough, metal, coat } = option('finish', look.finish);
    this.keptFinish.copy(this.finish.value);
    this.finish.value.set(rough, metal, coat);
    const shapes = [heroGeometry(car.id, look.plate), heroWheel(car.id, -1, false, rim), heroWheel(car.id, 1, false, rim), heroWheel(car.id, -1, false, rim), heroWheel(car.id, 1, false, rim)];
    if (!this.sitter) {
      const [shell, ...wheels] = shapes.map((g) => new Fleet(g, this.plain, 1)) as [Fleet, ...Fleet[]];
      const group = new Group();
      group.add(shell.mesh, ...wheels.map((w) => w.mesh));
      this.sitter = { group, shell, wheels };
    } else [this.sitter.shell, ...this.sitter.wheels].forEach((f, i) => f.reshape(shapes[i]!));
    const { group, shell, wheels } = this.sitter;
    shell.push(r.identity(), paint, 0.9, 0.2, 0, 0);
    shell.flush();
    wheels.forEach((w, i) => {
      // The front wheels are turned a little, as in any car advert.
      if (i < 2) r.makeRotationY(0.32);
      else r.identity();
      w.push(r.setPosition(((i % 2 ? 1 : -1) * car.track) / 2, car.wheelR, ((i < 2 ? -1 : 1) * car.wheelBase) / 2), paint, 0, 0, 0, 0);
      w.flush();
    });
    return group;
  }

  unpose(): void {
    this.finish.value.copy(this.keptFinish);
    for (const f of [this.sitter!.shell, ...this.sitter!.wheels]) f.mesh.geometry.dispose();
  }

  /** Builds the vehicles of a part of the world the first time they are needed. Never during a run. */
  setRegion(region: Region): void {
    this.region = region;
    const mat = this.coated;
    const enlist = (f: Fleet, shadow = false): Fleet => {
      f.mesh.castShadow = shadow;
      f.mesh.visible = false;
      this.group.add(f.mesh);
      return f;
    };
    VEHICLES.forEach((v, i) => {
      if (!v[region] || this.close[i]) return;
      this.close[i] = enlist(new Fleet(trafficGeometry(v.kind, 0.62), mat, 22, DRAW.NEAR_CARS), true);
      this.far[i] = enlist(new Fleet(trafficGeometry(v.kind, 0), mat, MAX_VEHICLES + 22, DRAW.FAR_CARS));
      this.dots[i] = enlist(new Fleet(distantGeometry(v.kind), mat, MAX_VEHICLES, DRAW.FAR_CARS));
    });
    for (const i of AT_KERB[region]) {
      this.kerb[i] ??= enlist(new Fleet(share(this.far[i]!.mesh.geometry), mat, 30, DRAW.FAR_CARS));
      this.kerbClose[i] ??= enlist(new Fleet(share(this.close[i]!.mesh.geometry), mat, 12, DRAW.NEAR_CARS), true);
    }
    const all = (list: (Fleet | undefined)[]): Fleet[] => list.filter((f): f is Fleet => !!f);
    this.parked = [...all(this.kerb), ...all(this.kerbClose)];
    this.farther = [...all(this.far), ...all(this.dots)];
    this.everyone = [...all(this.close), ...this.farther, ...this.parked, this.hero, this.bonnet, ...this.spokes, ...this.blurs];
    this.setDetail(this.tier);
    this.shaded = this.shadows;
  }

  /** Puts another car or another look on show. Builds only what changed. Never during a run: it makes new shapes. */
  dress(car: PlayerCar, look: Look): void {
    const other = car !== this.shown;
    if (other || look.plate !== this.look.plate) {
      const shell = heroGeometry(car.id, look.plate);
      this.hero.reshape(shell);
      this.bonnet.reshape(front(shell, car));
    }
    if (other || look.rims !== this.look.rims) {
      const rim = option('rims', look.rims);
      this.hubs.forEach((hub, i) => {
        const x = i % 2 ? 1 : -1, z = i < 2 ? -1 : 1;
        this.spokes[i]!.reshape(heroWheel(car.id, x, false, rim));
        this.blurs[i]!.reshape(heroWheel(car.id, x, true, rim));
        hub.position.set((x * car.track) / 2, car.wheelR, (z * car.wheelBase) / 2);
      });
    }
    this.shown = car;
    this.look = { ...look };
    this.paintOf = option('paint', look.paint).rgb;
    const { rough, metal, coat } = option('finish', look.finish);
    this.finish.value.set(rough, metal, coat);
    this.underglow.dress(car, option('glow', look.glow));
  }

  /** Lacquer costs a second look at the sky per pixel, so Low goes without. */
  setDetail(tier: 'low' | 'medium' | 'high'): void {
    this.tier = tier;
    for (const f of this.everyone) f.mesh.material = tier === 'low' ? this.plain : this.coated;
    this.thrift.value = tier === 'high' ? 0 : 1;
    this.lod = tier === 'high' ? 45 : tier === 'medium' ? 21 : 16;
    this.dot = tier === 'high' ? 170 : tier === 'medium' ? 110 : 55;
    this.bare = tier === 'low';
    this.kerbReach = tier === 'high' ? 130 : tier === 'medium' ? 95 : 0;
    this.kerbNear = tier === 'high' ? 30 : 12;
    // Elsewhere the soft shade under them has to do: a real shadow means drawing each one twice.
    for (const f of this.kerbClose) if (f) f.mesh.castShadow = tier === 'high';
  }

  update(player: Player, cars: readonly Vehicle[], alpha: number, time: number, dt: number): void {
    const { region } = this;
    if (!region) return;
    if (this.parade) for (const f of this.everyone) if (f.capacity > 1) f.push(NOWHERE, POLICE, 0, 0, 0, 0);
    const ps = lerp(player.prevS, player.s, alpha);
    const night = world.uNight.value;
    // Everyone drives with lamps on in the dark and in bad weather.
    const lit = Math.max(night, clamp(world.uFogD.value * 260 - 0.55, 0, 0.8));
    this.head = lit;
    this.updateHero(player, alpha, dt, lit);
    // 1.5 Hz: a normal indicator, and safely under three flashes a second.
    const blink = (time * 1.5) % 1 < 0.55 ? 1 : 0;
    if (this.heroLit) this.addHeroGlow();
    for (let i = 0; i < ROAD_CARS; i++) {
      this.nearZ[i] = 1e9;
      this.ground.cars[i]!.set(0, 9999, 1, 1);
      this.ground.brakes[i] = 0;
    }
    for (const c of cars) {
      if (!c.active) continue;
      const z = ps - lerp(c.prevS, c.s, alpha);
      if (z > 145) continue;
      const x = lerp(c.prevD, c.d, alpha);
      const heading = c.dir === 1 ? 0 : Math.PI;
      // Lean into a lane change so it reads as intent, not sliding.
      const drift = c.laneState === LaneState.Move ? -Math.atan2(c.d - c.prevD, Math.max(c.v, 8) / 60) : 0;
      m.makeRotationY(heading + drift - c.yaw);
      m.setPosition(x, 0, z);
      const moving = c.laneState !== LaneState.Cruise ? Math.sign(c.lane - c.fromLane) : 0;
      const left = moving < 0 || c.hazard ? blink * 4 : 0;
      const right = moving > 0 || c.hazard ? blink * 4 : 0;
      const tail = c.braking ? BRAKE_GLOW : TAIL_GLOW * lit;
      const tints = TINTS[region][c.type]!;
      const away = Math.abs(z);
      const set = away < this.lod ? this.close : away < this.dot ? this.far : this.dots;
      set[c.type]?.push(m, tints[c.paint % tints.length]!, 0.3 + 6 * lit, tail, left, right);
      if (z < 60) this.addGlows(c, x, z, left, right, lit);
      this.offerToRoad(c, x, z);
    }
    this.park(ps, lit);
    this.close.forEach((f, i) => {
      if (!f) return;
      this.far[i]!.borrow(f, f.n);
      f.flush();
      this.far[i]!.flush();
      this.dots[i]!.flush();
    });
  }

  /** From the driver's seat the body would be in the way, so only the bonnet is left. */
  setInside(on: boolean): void {
    this.inside = on;
    this.hero.mesh.visible = !on;
    this.bonnet.mesh.visible = on;
    for (const h of this.hubs) h.visible = !on;
  }

  /** Off when nothing throws a shadow. */
  set shaded(on: boolean) {
    this.shadows = on;
    for (const f of this.everyone) f.mesh.receiveShadow = on;
  }

  /** The reflection is drawn with the simple bodies only. */
  setMirror(on: boolean): void {
    for (const f of this.far) f?.show(on && !this.bare);
    if (this.bare) for (const { mesh } of this.farther) mesh.visible = !on && mesh.count > 0;
    for (const f of this.close) if (f) f.mesh.visible = !on && f.mesh.count > 0;
    for (const { mesh } of this.parked) mesh.visible = !on && mesh.count > 0;
    this.contacts.mesh.visible = !on && this.contacts.mesh.count > 0;
    // The driver cannot see the reflection of the own car.
    this.car.visible = !(on && (this.inside || this.bare));
  }

  /** Cars left at the kerb. */
  private park(ps: number, lit: number): void {
    const last = Math.floor((ps + this.kerbReach) / BAY);
    for (let bay = Math.max(0, Math.floor((ps - 12) / BAY)); this.kerbReach > 0 && bay <= last; bay++) {
      for (let side = -1; side <= 1; side += 2) {
        if (!World.parked(bay, side, spot)) continue;
        const type = AT_KERB[this.region!][spot.type < 0.36 ? 0 : spot.type < 0.68 ? 1 : spot.type < 0.9 ? 2 : 3]!, tints = TINTS[this.region!][type]!;
        const a = spot.nudge, z = ps - (bay + 0.5) * BAY - (a - 0.5);
        m.makeRotationY((side > 0 ? 0 : Math.PI) + (a - 0.5) * 0.05);
        m.setPosition(side * (KERB_X + a * 0.35), 0, z);
        (Math.abs(z) < this.kerbNear ? this.kerbClose : this.kerb)[type]!.push(m, tints[PARKED[Math.floor(spot.paint * PARKED.length)]! % tints.length]!, 0.25, 0.05 * lit, 0, 0);
        this.contacts.push(m, VEHICLES[type]!.halfW, VEHICLES[type]!.halfL);
      }
    }
    for (const f of this.parked) f.flush();
    // On the menu the player's car stands beside the road as well.
    const { x } = this.car.position;
    if (Math.abs(x) > BARRIER_D) this.contacts.push(m.makeRotationY(this.car.rotation.y).setPosition(x, 0, 0), this.shown.halfW, this.shown.halfL);
    this.contacts.flush();
  }

  /** Keeps the vehicles whose light matters most to the visible road, nearest first. */
  private offerToRoad(c: Vehicle, x: number, z: number): void {
    // Oncoming beams reach ahead of the car, so those count as nearer than they are.
    const rank = z > 14 ? z * 5 : -z - (c.dir === -1 ? 25 : 0);
    let k = ROAD_CARS - 1;
    if (rank >= this.nearZ[k]!) return;
    while (k > 0 && rank < this.nearZ[k - 1]!) {
      this.nearZ[k] = this.nearZ[k - 1]!;
      this.ground.cars[k]!.copy(this.ground.cars[k - 1]!);
      this.ground.brakes[k] = this.ground.brakes[k - 1]!;
      k--;
    }
    this.nearZ[k] = rank;
    this.ground.cars[k]!.set(x, z, c.halfL, c.halfW * c.dir);
    this.ground.brakes[k] = c.braking ? 1 : 0;
  }

  /** The player's light bar blooms under braking. */
  private addHeroGlow(): void {
    const { position, rotation } = this.car;
    const back = this.shown.halfL + 0.15;
    for (const side of [-0.6, 0.6]) {
      const x = position.x + Math.cos(rotation.y) * side + Math.sin(rotation.y) * back;
      const z = -Math.sin(rotation.y) * side + Math.cos(rotation.y) * back;
      this.glows.add(x, BRAKE_Y[this.shown.id] + this.body.position.y, z, 1, 0.03, 0.02, 1.3, 0.55);
    }
  }

  /** Lamps stay visible as points far beyond the range where the bodies are readable. */
  private addGlows(c: Vehicle, x: number, z: number, left: number, right: number, lit: number): void {
    let w = c.halfW * 0.84;
    const [rear, front] = LAMP_AT[c.type]!;
    if (c.dir === -1) {
      if (lit < 0.03) return;
      // A rickshaw has one lamp in the middle, so both halos sit there.
      if (c.halfL < 1.5) w = 0;
      const face = z + c.halfL + 0.15;
      this.glows.add(x - w, front, face, 0.9, 0.94, 1, 1.5, 1.25 * lit);
      this.glows.add(x + w, front, face, 0.9, 0.94, 1, 1.5, 1.25 * lit);
      this.streak(x, w, front, z - c.halfL, -1, 0.9, 0.94, 1, 0.5 * lit);
      return;
    }
    const face = z + c.halfL + 0.12;
    const b = c.braking ? 1.1 : 0.5 * lit;
    const size = c.braking ? 1.4 : 0.85;
    if (b > 0.02) {
      this.glows.add(x - w, rear, face, 1, 0.03, 0.02, size, b);
      this.glows.add(x + w, rear, face, 1, 0.03, 0.02, size, b);
    }
    this.streak(x, w, rear, face, 1, 1, 0.03, 0.02, 0.35 + 0.5 * b);
    if (left > 0) this.glows.add(x - w * 1.1, rear - 0.08, face, 1, 0.5, 0.08, 1.4, 1.2);
    if (right > 0) this.glows.add(x + w * 1.1, rear - 0.08, face, 1, 0.5, 0.08, 1.4, 1.2);
  }

  /** The light a lamp leaves behind on film: more halos in a row, each fainter than the one before. */
  private streak(x: number, w: number, y: number, z: number, way: number, r: number, g: number, b: number, power: number): void {
    if (this.stretch < 0.02 || z < -170 || z > 4) return;
    for (let k = 1; k <= 8; k++) {
      const p = power * this.stretch * (1 - k * 0.105);
      const at = z + way * k * 0.62 * this.stretch;
      this.glows.add(x - w, y, at, r, g, b, 1, p);
      this.glows.add(x + w, y, at, r, g, b, 1, p);
    }
  }

  private updateHero(p: Player, alpha: number, dt: number, lit: number): void {
    const x = lerp(p.prevD, p.d, alpha);
    const yaw = lerp(p.prevYaw, p.yaw, alpha);
    this.car.position.set(x, 0, 0);
    this.car.rotation.y = -yaw;
    this.body.position.y = lerp(p.prevHeave, p.heave, alpha);
    this.body.rotation.x = lerp(p.prevPitch, p.pitch, alpha);
    this.body.rotation.z = lerp(p.prevRoll, p.roll, alpha);
    // Above ~100 km/h a real spin rate aliases into a slow backwards roll, so the spokes blur instead.
    const fast = p.v > 16;
    const step = Math.min((p.v / this.shown.wheelR) * dt, 0.9);
    r.identity();
    for (let i = 0; i < 4; i++) {
      this.spinners[i]!.rotation.x -= step;
      if (i < 2) this.hubs[i]!.rotation.y = -p.steer * 0.3 + p.driftAngle * 0.9;
      if (fast) this.blurs[i]!.push(r, this.paintOf, 0, 0, 0, 0);
      else this.spokes[i]!.push(r, this.paintOf, 0, 0, 0, 0);
      this.blurs[i]!.flush();
      this.spokes[i]!.flush();
    }
    const stop = p.braking || p.crashed;
    for (const f of [this.hero, this.bonnet]) {
      f.push(r, this.paintOf, 0.4 + 5 * lit, stop ? BRAKE_GLOW : 0.12 + TAIL_GLOW * lit, 0, 0);
      f.flush();
    }
    this.setInside(this.inside);
    this.heroLit = stop ? 1 : 0;
  }
}
