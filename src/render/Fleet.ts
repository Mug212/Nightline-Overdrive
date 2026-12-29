import { BufferGeometry, DynamicDrawUsage, FrontSide, InstancedBufferAttribute, InstancedMesh, type Material, type Matrix4 } from 'three';
import { bendDepth, type ShaderPatch } from './bend';
import { PART } from './CarBuilder';
import { DRAW } from './uniforms';

/** The same shape with its own slot for paint and lamps. */
export const share = (geo: BufferGeometry): BufferGeometry => {
  const g = new BufferGeometry();
  for (const [name, attr] of Object.entries(geo.attributes)) g.setAttribute(name, attr);
  return g.setIndex(geo.index);
};

const range = (a: number, b = a): string => `(aPart > ${(a - 0.5).toFixed(1)} && aPart < ${(b + 0.5).toFixed(1)})`;

/** How each part of a car takes the light. */
export const carPatch: ShaderPatch = {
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

const depth = bendDepth();

/** A number of cars of one shape, or of one part of a car, drawn in one go. */
export class Fleet {
  readonly mesh: InstancedMesh;
  private paint: InstancedBufferAttribute;
  private lamp: InstancedBufferAttribute;
  n = 0;
  /** How many the main view draws. The rest are only for the reflection. */
  private main = -1;
  private total = 0;
  /** Only its shadow and its mirror image are drawn. Something finer stands in its place. */
  ghost = false;

  constructor(geo: BufferGeometry, mat: Material, readonly capacity: number, order: number = DRAW.HERO) {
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
    this.mesh.onBeforeShadow = (_gl, _mesh, _cam, _sun, _geo, mat) => {
      if (!this.ghost) return;
      this.mesh.count = this.total;
      // The side in the light throws the shadow, or the sun would shine through the wings onto the tyres.
      mat.side = FrontSide;
    };
    this.mesh.onAfterShadow = () => {
      if (this.ghost) this.mesh.count = 0;
    };
  }

  push(m: Matrix4, paint: readonly number[], head: number, tail: number, left: number, right: number): void {
    if (this.n >= this.capacity) return;
    m.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    this.paint.setXYZ(this.n, paint[0]!, paint[1]!, paint[2]!);
    this.lamp.setXYZW(this.n, head, tail, left, right);
    this.n++;
  }

  /** Another shape for the same cars. The old one is gone afterwards, unless others still use it. */
  reshape(geo: BufferGeometry, shared = false): void {
    if (!shared) this.mesh.geometry.dispose();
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
    if (this.ghost && !all) this.mesh.count = 0;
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
