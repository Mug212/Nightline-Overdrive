import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, NormalBlending, ShaderMaterial, Vector3 } from 'three';
import type { Atmosphere } from './Atmosphere';
import { OUT_PARS, output } from './output';
import { TUBE, world } from './uniforms';

const BOX = new Vector3(26, 13, 44);

/** Rain and snow in a box that travels with the camera. The GPU does the work, the CPU moves one vector. */
export class Precip {
  readonly rain: Mesh;
  readonly snow: Mesh;
  private off = new Vector3();
  private offSnow = new Vector3();
  private share = 1;
  private rainMax: number;
  private snowMax: number;
  private uRain;
  private uSnow;
  private near = { value: 0.4 };

  constructor(count: number) {
    this.rainMax = count;
    this.snowMax = Math.round(count * 0.8);
    this.uRain = this.uniforms(this.off);
    this.uSnow = this.uniforms(this.offSnow);
    const pars = /* glsl */ `
      attribute vec3 aSeed;
      attribute vec2 aCorner;
      uniform vec3 uOff, uVel, uEye, uCol;
      uniform float uTime, uNear;
      uniform highp vec2 uTunnel;
      varying vec2 vC;
      varying vec3 vCol;
      const vec3 BOX = vec3(${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)});
      vec3 place() {
        vec3 p = mod(aSeed * BOX + uOff, BOX);
        p = vec3(p.x - BOX.x * 0.5 + uEye.x, p.y - 1.0 + max(uEye.y - 5.0, 0.0), p.z - BOX.z + 5.0 + uEye.z);
        // None in the tunnel: those go behind the eye.
        if (p.z < uTunnel.x && p.z > uTunnel.y && p.y < ${(TUBE.high + 2).toFixed(1)} && abs(p.x) < 11.0) p = uEye + vec3(0.0, 0.0, 9.0);
        return p;
      }`;
    const rainMat = new ShaderMaterial({
      uniforms: this.uRain, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      vertexShader: `${pars}
        void main() {
          vec3 p = place();
          vec3 dir = uVel * 0.022;
          float len = min(length(dir), 1.5);
          dir = normalize(dir) * (len + 0.22);
          vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p - dir, 1.0);
          vec4 v = mix(a, b, aCorner.y);
          vec2 along = normalize(b.xy / max(-b.z, 0.1) - a.xy / max(-a.z, 0.1) + 1e-5);
          float w = 0.0045 + 0.0011 * max(-v.z, 0.0);
          v.xy += vec2(-along.y, along.x) * aCorner.x * w;
          gl_Position = projectionMatrix * v;
          vC = aCorner;
          float near = smoothstep(uNear, uNear + 1.8, -v.z);
          vCol = uCol * near * (0.45 + 0.55 * aSeed.x);
        }`,
      fragmentShader: `${OUT_PARS} varying vec2 vC; varying vec3 vCol;
        void main() {
          float a = (1.0 - abs(vC.x)) * smoothstep(0.0, 0.25, vC.y) * smoothstep(1.0, 0.5, vC.y);
          gl_FragColor = vec4(nlAdd(vCol * a), a);
        }`,
    });
    const snowMat = new ShaderMaterial({
      uniforms: this.uSnow, transparent: true, depthWrite: false, side: DoubleSide, blending: NormalBlending,
      vertexShader: `${pars}
        void main() {
          vec3 p = place();
          p.x += sin(uTime * 1.6 + aSeed.y * 40.0) * 0.35;
          p.y += sin(uTime * 1.1 + aSeed.x * 50.0) * 0.18;
          vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p - uVel * 0.007, 1.0);
          float r = 0.014 + 0.018 * aSeed.z * aSeed.z + 0.0009 * max(-a.z, 0.0);
          vec2 along = normalize(b.xy / max(-b.z, 0.1) - a.xy / max(-a.z, 0.1) + 1e-5);
          vec4 v = mix(a, b, aCorner.y);
          v.xy += vec2(-along.y, along.x) * aCorner.x * r + along * (aCorner.y * 2.0 - 1.0) * r;
          gl_Position = projectionMatrix * v;
          vC = aCorner;
          vCol = uCol * smoothstep(uNear, uNear + 1.6, -v.z);
        }`,
      fragmentShader: `${OUT_PARS} varying vec2 vC; varying vec3 vCol;
        void main() {
          float a = smoothstep(1.0, 0.25, length(vec2(vC.x, vC.y * 2.0 - 1.0)));
          gl_FragColor = vec4(nlAdd(vCol), a * 0.85 * min(1.0, vCol.g * 6.0));
        }`,
    });
    this.rain = new Mesh(quads(this.rainMax, 3), rainMat);
    this.snow = new Mesh(quads(this.snowMax, 9), snowMat);
    for (const m of [this.rain, this.snow]) {
      m.frustumCulled = false;
      m.renderOrder = 9;
    }
  }

  private uniforms(off: Vector3) {
    return { ...output, uOff: { value: off }, uVel: { value: new Vector3() }, uEye: { value: new Vector3() }, uCol: { value: new Color() }, uTime: world.uTime, uTunnel: world.uTunnel, uNear: this.near };
  }

  /** Nothing falls closer to the eye than this, m. Inside a car the weather stays outside. */
  set clearance(m: number) {
    this.near.value = m;
  }

  setShare(k: number): void {
    this.share = k;
  }

  update(dt: number, speed: number, air: Atmosphere, eye: Vector3): void {
    const L = air.look;
    const wind = 1.2 + L.wind * 7;
    // The air near a car moves with it, so drops slant instead of flying flat at the lens.
    this.uRain.uVel.value.set(wind, -15, speed * 0.5);
    this.uSnow.uVel.value.set(wind * 0.8, -2.6, speed * 0.62);
    this.off.addScaledVector(this.uRain.uVel.value, dt);
    this.offSnow.addScaledVector(this.uSnow.uVel.value, dt);
    for (const o of [this.off, this.offSnow]) o.set(o.x % BOX.x, o.y % BOX.y, o.z % BOX.z);
    this.uRain.uEye.value.copy(eye);
    this.uSnow.uEye.value.copy(eye);
    const night = world.uNight.value;
    // Drops are lit by what is around them: grey sky by day, sodium and headlights by night.
    const f = world.uFlash.value;
    this.uRain.uCol.value.copy(air.low).multiplyScalar(0.5 * (1 - air.night)).add(tmp.setRGB(0.17, 0.165, 0.18).multiplyScalar(night)).addScalar(f * 0.12);
    this.uSnow.uCol.value.copy(air.low).multiplyScalar(1.5 * (1 - air.night)).add(tmp.setRGB(0.42, 0.43, 0.46).multiplyScalar(night));
    const rn = Math.floor(this.rainMax * L.rain * this.share);
    const sn = Math.floor(this.snowMax * L.flakes * this.share);
    this.rain.visible = rn > 0;
    this.snow.visible = sn > 0;
    this.rain.geometry.setDrawRange(0, rn * 6);
    this.snow.geometry.setDrawRange(0, sn * 6);
  }
}

const tmp = new Color();

const quads = (n: number, seed: number): BufferGeometry => {
  const seeds = new Float32Array(n * 18);
  const corner = new Float32Array(n * 12);
  let a = seed * 7919;
  const rnd = (): number => ((a = (a * 16807) % 2147483647) - 1) / 2147483646;
  const C = [-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1];
  for (let i = 0; i < n; i++) {
    const s = [rnd(), rnd(), rnd()];
    for (let k = 0; k < 6; k++) {
      seeds.set(s, i * 18 + k * 3);
      corner[i * 12 + k * 2] = C[k * 2]!;
      corner[i * 12 + k * 2 + 1] = C[k * 2 + 1]!;
    }
  }
  const g = new BufferGeometry();
  // Position is unused by the shader, but three.js wants one to know the vertex count.
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 18), 3));
  g.setAttribute('aSeed', new BufferAttribute(seeds, 3));
  g.setAttribute('aCorner', new BufferAttribute(corner, 2));
  return g;
};
