import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix3, Mesh, MeshStandardMaterial,
  PerspectiveCamera, ShaderMaterial, SRGBColorSpace, type Texture, Vector2, Vector3, type Vector4, WebGLRenderTarget,
} from 'three';
import { clamp, damp, lerp } from '../core/math';
import type { Player } from '../sim/Player';
import type { Atmosphere } from './Atmosphere';
import { bendable } from './bend';
import { cabinGeometry, CLUSTER, DOOR_MIRROR, DRIVER_X, GLASS, GLASS_LEN, gloveGeometry, mirrorGeometry, panelPoints, SCREEN, sleeveGeometry, WHEEL, wheelGeometry, wiperGeometry, WRIST } from './cabinGeometry';
import { CABIN_LIGHT, CABIN_PARS, CABIN_SURFACE, CABIN_VERT, GLASS_FRAG, GLASS_VERT, PANEL_FRAG, PANEL_VERT, REAR_FRAG, REAR_VERT, WIPE } from './cabinShaders';
import { EYE } from './CameraRig';
import { type DashInfo, paintDash } from './dashArt';
import { output } from './output';
import { DRAW, world } from './uniforms';

const MIRROR = { w: 0.236, h: 0.066 };
/** How far behind the car the world is kept while the inside mirror shows it. */
export const REAR_VIEW = 220;

/** The most the wheel ever turns, about 25 degrees. */
const LOCK = 0.44;
const AHEAD = new Vector3(0, 0, 1);
const wrist = new Vector3();
const elbow = new Vector3();

/** The inside of the player's car. Rides on the body, so it moves with every bump. Seen only in the cockpit view. */
export class Cockpit {
  readonly group = new Group();
  /** Looks out of the rear window for the mirror. */
  readonly back = new PerspectiveCamera(12.5, MIRROR.w / MIRROR.h, 1.5, 420);
  rear: WebGLRenderTarget | null = null;
  /** Draw the mirror image on every n-th frame. */
  every = 1;
  /** Everything without writing on it. Mirrored for a driver on the right. */
  private hand = new Group();
  private wheel = new Group();
  private column = new Group();
  private sleeves: Mesh[] = [];
  private pane = new Group();
  private wipers: Mesh[] = [];
  private glass: Mesh;
  private panels: Mesh;
  private mirror: Mesh;
  /** The glass of all three mirrors. */
  private faces: Mesh;
  private canvas = document.createElement('canvas');
  private art: CanvasTexture;
  private info: DashInfo = { city: '', temp: '', sky: '', icon: 'rain', clock: '' };
  private cabin = {
    uCabR: { value: new Matrix3() }, uCabO: { value: new Vector3() }, uDash: { value: new Color() },
    uDialAt: { value: new Vector3() }, uPanelAt: { value: new Vector3() },
  };
  private dash;
  private drops;
  private back_ = { tRear: { value: null as Texture | null }, uHas: { value: 0 }, uFogCol: world.uFogCol };
  private flip: 1 | -1 = 1;
  private tall = false;
  private rest = 0;
  private tick = 0;
  private lift = 0;

  constructor(cars: Vector4[], brakes: Float32Array, anisotropy: number) {
    const mat = bendable(new MeshStandardMaterial({ vertexColors: true, side: DoubleSide }), {
      key: 'cabin',
      lamps: 'none',
      vertexPars: CABIN_VERT,
      vertexMove: 'vMatC = aMat; vOwn = transformed; vCab = uCabR * ((modelMatrix * vec4(transformed, 1.0)).xyz - uCabO);',
      fragmentPars: CABIN_PARS,
      surface: CABIN_SURFACE,
      emissive: CABIN_LIGHT,
      lit: /* glsl */ `
        reflectedLight.directDiffuse *= cabSun;
        reflectedLight.directSpecular *= cabSun;
        reflectedLight.indirectDiffuse *= cabSky;
        reflectedLight.indirectSpecular *= cabSpec;`,
    });
    const inner = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      inner.call(mat, sh, r);
      Object.assign(sh.uniforms, this.cabin);
    };
    const solid = (geo: BufferGeometry): Mesh => {
      const m = new Mesh(geo, mat);
      m.frustumCulled = false;
      m.renderOrder = DRAW.CABIN;
      return m;
    };
    this.wheel.add(solid(wheelGeometry()), solid(gloveGeometry(-1)), solid(gloveGeometry(1)));
    const { column } = this;
    const sleeve = sleeveGeometry();
    for (let i = 0; i < 2; i++) this.sleeves.push(solid(sleeve));
    column.position.set(WHEEL.x, WHEEL.y, WHEEL.z);
    column.rotation.x = WHEEL.tilt;
    column.add(this.wheel);

    // The windscreen has its own flat axes: x across, y up the glass, z toward the driver.
    this.pane.position.set(0, GLASS.y, GLASS.z);
    this.pane.rotation.x = Math.atan2(GLASS.run, GLASS.rise);
    for (const [x, len] of [[WIPE.x1, WIPE.len1], [WIPE.x2, WIPE.len2]] as const) {
      const w = solid(wiperGeometry(len));
      w.position.set(x, WIPE.y, -0.004);
      w.scale.z = -1;
      this.wipers.push(w);
      this.pane.add(w);
    }
    this.drops = {
      tRefl: { value: null as Texture | null }, uRes: { value: new Vector2(1, 1) }, uHas: { value: 0 }, uTau: { value: 0 }, uSpan: { value: 1.6 }, uCycle: { value: 1 },
      uRainOn: { value: 0 }, uFlakes: { value: 0 }, uHorizon: { value: 0.5 }, uPath: { value: 0 },
      uNight: world.uNight, uFlash: world.uFlash, uFogCol: world.uFogCol, uLampCol: world.uLampCol,
    };
    const quad = new BufferGeometry();
    quad.setAttribute('position', new BufferAttribute(new Float32Array([-GLASS.half, 0, 0, GLASS.half, 0, 0, GLASS.top, GLASS_LEN, 0, -GLASS.top, GLASS_LEN, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.glass = new Mesh(quad, new ShaderMaterial({ uniforms: { ...output, ...this.drops }, vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG, transparent: true, depthWrite: false, side: DoubleSide }));
    this.glass.frustumCulled = false;
    this.glass.renderOrder = 12;
    this.pane.add(this.glass);
    this.hand.add(solid(cabinGeometry()), column, this.pane, ...this.sleeves);

    this.art = new CanvasTexture(this.canvas);
    this.art.colorSpace = SRGBColorSpace;
    this.art.anisotropy = anisotropy;
    this.art.minFilter = LinearMipmapLinearFilter;
    this.dash = {
      tArt: { value: this.art }, uSpeed: { value: 0 }, uRev: { value: 0 }, uNitro: { value: 0 }, uBody: { value: 1 }, uGear: { value: 1 }, uFire: { value: 0 },
      uDraft: { value: 0 }, uBright: { value: 1 }, uMe: { value: new Vector3() }, uTime: world.uTime, uS: world.uS, uCars: { value: cars }, uCarB: { value: brakes },
    };
    const flat = new BufferGeometry();
    flat.setAttribute('position', new BufferAttribute(new Float32Array(24), 3));
    flat.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0]), 2));
    flat.setAttribute('aWhich', new BufferAttribute(new Float32Array([0, 0, 0, 0, 1, 1, 1, 1]), 1));
    flat.setIndex([0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5]);
    this.panels = new Mesh(flat, new ShaderMaterial({ uniforms: { ...output, ...this.dash }, vertexShader: PANEL_VERT, fragmentShader: PANEL_FRAG }));
    this.panels.frustumCulled = false;
    this.panels.renderOrder = DRAW.CABIN;

    const quads = new BufferGeometry();
    const uv = [0, 1, 1, 1, 0, 0, 1, 0];
    quads.setAttribute('position', new BufferAttribute(new Float32Array(36), 3));
    quads.setAttribute('uv', new BufferAttribute(new Float32Array([...uv, ...uv, ...uv]), 2));
    const crops = [[0, 0, 1, 1], [0, 0.06, 0.44, 0.88], [0.56, 0.06, 0.44, 0.88]];
    quads.setAttribute('aCrop', new BufferAttribute(new Float32Array(crops.flatMap((c) => [...c, ...c, ...c, ...c])), 4));
    quads.setIndex([0, 4, 8].flatMap((i) => [i, i + 2, i + 1, i + 2, i + 3, i + 1]));
    this.faces = new Mesh(quads, new ShaderMaterial({ uniforms: { ...output, ...this.back_ }, vertexShader: REAR_VERT, fragmentShader: REAR_FRAG }));
    this.faces.frustumCulled = false;
    this.faces.renderOrder = DRAW.CABIN;
    this.mirror = solid(mirrorGeometry(MIRROR.w, MIRROR.h));
    this.group.add(this.hand, this.panels, this.mirror, this.faces);
    this.place();
    this.paint();
    document.fonts?.load("600 40px 'Barlow Condensed'").then(() => this.paint(), () => {});
  }

  private paint(): void {
    paintDash(this.canvas, this.info);
    this.art.needsUpdate = true;
  }

  /** Moves the cabin to where the driver of this car sits. The wheel stays round when the cabin is narrow. */
  fit(lift: number, wide: number): void {
    this.group.position.y = this.lift = lift;
    this.group.scale.x = wide;
    this.column.scale.x = 1 / wide;
  }

  /** Painted between runs only, because a new texture costs a moment. */
  setInfo(info: DashInfo): void {
    if (JSON.stringify(info) === JSON.stringify(this.info)) return;
    this.info = info;
    this.paint();
  }

  /** -1 puts the driver on the left, 1 on the right. */
  set seat(s: 1 | -1) {
    const flip = -s as 1 | -1;
    if (flip === this.flip) return;
    this.flip = flip;
    this.place();
  }

  private place(): void {
    const { flip } = this;
    this.hand.scale.x = flip;
    const side = <T extends { x: number; yaw?: number }>(p: T): T => ({ ...p, x: p.x * flip, yaw: (p.yaw ?? 0) * flip });
    const pos = this.panels.geometry.attributes.position as BufferAttribute;
    [...panelPoints(side(CLUSTER), 0.002), ...panelPoints(side(SCREEN), 0.0085)].forEach((p, i) => pos.setXYZ(i, ...p));
    pos.needsUpdate = true;
    this.cabin.uDialAt.value.set(CLUSTER.x * flip, CLUSTER.y, CLUSTER.z + 0.03);
    this.cabin.uPanelAt.value.set(SCREEN.x * flip, SCREEN.y, SCREEN.z + 0.03);
    // On a tall screen the real spot would be out of sight, so a smaller mirror hangs in front of the driver.
    const { tall } = this;
    const size = tall ? 0.5 : 1;
    const x = (tall ? -0.345 : -0.09) * flip, y = tall ? 1.128 : 1.094, z = tall ? 0.005 : -0.1;
    const tilt = -0.12, yaw = Math.atan2(-EYE.x * flip - x, EYE.z - z) * 0.8;
    this.mirror.position.set(x, y, z);
    this.mirror.rotation.set(tilt, yaw, 0, 'YXZ');
    this.mirror.scale.setScalar(size);
    const face = this.faces.geometry.attributes.position as BufferAttribute;
    [
      ...panelPoints({ x, y, z, w: MIRROR.w * size, h: MIRROR.h * size, tilt, yaw }, 0.0025),
      ...[-1, 1].flatMap((s) => panelPoints({ ...DOOR_MIRROR, x: DOOR_MIRROR.x * s, tilt: -0.04, yaw: -0.1 * s }, 0)),
    ].forEach((p, i) => face.setXYZ(i, ...p));
    face.needsUpdate = true;
  }

  /** w and h are the size of the picture in real pixels. mirrored is the wet-road image, a ready-made view for the drops. */
  resize(w: number, h: number, mirrored: Texture | null): void {
    this.drops.uRes.value.set(w, h);
    this.drops.tRefl.value = mirrored;
    const tall = w / h < 0.9;
    if (tall === this.tall) return;
    this.tall = tall;
    this.place();
  }

  setDetail(tier: 'low' | 'medium' | 'high'): void {
    const width = tier === 'high' ? 448 : tier === 'medium' ? 320 : 0;
    this.every = tier === 'high' ? 1 : 2;
    if ((this.rear?.width ?? 0) !== width) {
      this.rear?.dispose();
      this.rear = width === 0 ? null : new WebGLRenderTarget(width, Math.round((width * MIRROR.h) / MIRROR.w), { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
    }
    this.back_.tRear.value = this.rear?.texture ?? null;
    this.back_.uHas.value = this.rear ? 1 : 0;
    // Without a picture of the road behind there is no point in blocking the view ahead.
    this.mirror.visible = this.rear !== null;
    this.faces.geometry.setDrawRange(this.rear ? 0 : 6, 18);
  }

  /** Call after the car itself has been placed. shine is how much of the mirrored world was drawn. */
  update(p: Player, alpha: number, dt: number, air: Atmosphere, cam: PerspectiveCamera, shine: number): void {
    const { cabin, dash, drops, flip } = this;
    this.group.updateWorldMatrix(true, false);
    cabin.uCabR.value.setFromMatrix4(this.group.matrixWorld).invert();
    cabin.uCabO.value.setFromMatrixPosition(this.group.matrixWorld);
    const night = world.uNight.value;
    cabin.uDash.value.setRGB(0.55, 0.72, 1).multiplyScalar(lerp(0.2, 0.62, night));
    // The hands turn into a slide and then hold it with opposite lock.
    // At speed a wheel moves only a little, and both hands have to stay below the view of the road.
    this.wheel.rotation.z = clamp(-p.steer * 0.34 + p.driftAngle * 1.2, -LOCK, LOCK) * flip;

    this.wheel.updateMatrix();
    this.column.updateMatrix();
    for (const [i, side] of [-1, 1].entries()) {
      // From the glove on the turning wheel to an elbow that stays put.
      const arm = this.sleeves[i]!;
      wrist.set(WRIST[0] * side, WRIST[1], WRIST[2]).applyMatrix4(this.wheel.matrix).applyMatrix4(this.column.matrix);
      elbow.set(DRIVER_X + side * 0.27, 0.6, 0.36).sub(wrist);
      arm.position.copy(wrist);
      arm.scale.z = elbow.length();
      arm.quaternion.setFromUnitVectors(AHEAD, elbow.normalize());
    }
    // Digits that change on every frame cannot be read.
    if (this.tick++ % 4 === 0) dash.uSpeed.value = p.kmh;
    dash.uRev.value = damp(dash.uRev.value, p.crashed ? 0 : 0.17 + 0.78 * p.rpm, 16, Math.max(dt, 0.001));
    dash.uNitro.value = p.nitro;
    dash.uBody.value = damp(dash.uBody.value, 1 - p.damage, 6, Math.max(dt, 0.001));
    dash.uGear.value = p.gear;
    dash.uFire.value = p.nitroOn ? 1 : 0;
    dash.uDraft.value = p.draft;
    dash.uBright.value = lerp(1.9, 0.85, night) / Math.max(0.6, air.exposure);
    dash.uMe.value.set(lerp(p.prevD, p.d, alpha), 0, 0);

    this.wipe(dt, p, air);
    drops.uHas.value = shine > 0.5 ? 1 : 0;
    drops.uHorizon.value = clamp(0.5 - (0.5 * Math.tan(cam.rotation.x)) / Math.tan((cam.fov * Math.PI) / 360), 0.2, 0.8);
  }

  private wipe(dt: number, p: Player, air: Atmosphere): void {
    const { drops } = this;
    const { rain, flakes } = air.look;
    const wet = Math.max(rain, flakes * 0.5);
    drops.uRainOn.value = rain;
    drops.uFlakes.value = flakes;
    this.glass.visible = wet > 0.02;
    // Drops creep up the glass in the wind of the car.
    drops.uPath.value = (drops.uPath.value + dt * Math.max(0, p.v - 14) * 0.0024) % 64;
    let t = drops.uTau.value + dt;
    if (t >= drops.uSpan.value) {
      if (wet > 0.02) {
        t -= drops.uSpan.value;
        // Heavier rain, shorter pause. It changes only here, so no wipe ever jumps.
        this.rest = lerp(1.5, 0.12, clamp(rain, 0, 1));
        drops.uSpan.value = WIPE.time + this.rest;
        drops.uCycle.value = (drops.uCycle.value % 60) + 1;
      } else t = drops.uSpan.value;
    }
    drops.uTau.value = Math.min(t, drops.uSpan.value);
    const k = drops.uTau.value < WIPE.time ? 0.5 - 0.5 * Math.cos((drops.uTau.value / WIPE.time) * Math.PI * 2) : 0;
    for (const w of this.wipers) w.rotation.z = lerp(WIPE.from, WIPE.to, k);
  }

  /** True on the frames when the mirror image is due. */
  get due(): boolean {
    return this.rear !== null && this.tick % this.every === 0;
  }

  /** Points the rear camera out of the back window. */
  aim(x: number, yaw: number): void {
    const { back } = this;
    back.position.set(x, 1.14 + this.lift, 1.2);
    back.rotation.order = 'YXZ';
    back.rotation.set(-0.012, Math.PI - yaw * 0.6, 0);
    back.updateMatrixWorld();
  }
}
