import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, type Group, Mesh, ShaderMaterial, Vector3 } from 'three';
import { FLAMES, type FlameOption } from '../config/style';
import { CARS, pipeEnd, type PlayerCar } from '../config/vehicles';
import { damp, lerp } from '../core/math';
import { BEND_PARS, bendUniforms } from './bend';
import type { Glows } from './Glows';
import { OUT_PARS, output } from './output';
import { world } from './uniforms';

/** Half the width of the strip a flame is painted on, m. The flame itself is slimmer. */
const HALF = 0.2;

/** Nitro: one flame per exhaust pipe, and the light they throw on the road. Part of the car, so the wet road mirrors them. */
export class Jets {
  readonly mesh: Mesh;
  private power = 0;
  /** The burst when it lights, which dies down at once. */
  private kick = 0;
  private on = false;
  private uniforms = { ...bendUniforms, ...output, uTime: world.uTime, uPower: { value: 0 }, uLong: { value: 1 }, uRoot: { value: new Vector3() }, uTip: { value: new Vector3() } };
  private car!: PlayerCar;
  private flame!: FlameOption;

  constructor() {
    this.mesh = new Mesh(new BufferGeometry(), new ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        ${BEND_PARS}
        attribute vec2 aAt;
        uniform float uTime;
        uniform float uLong;
        varying vec2 vAt;
        varying float vOwn;
        void main() {
          vAt = aAt;
          vOwn = position.x * 40.0;
          vec3 dir = normalize(mat3(modelMatrix) * vec3(0.0, 0.03, 1.0));
          vec3 p = (modelMatrix * vec4(position, 1.0)).xyz + dir * (aAt.y * uLong * (0.9 + 0.1 * sin(uTime * 61.0 + vOwn)));
          // Turned about its own length until it faces the eye.
          p += normalize(cross(dir, cameraPosition - p)) * aAt.x * ${HALF.toFixed(2)};
          p.xy += nlBend(p.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${OUT_PARS}
        uniform float uTime;
        uniform float uPower;
        uniform vec3 uRoot;
        uniform vec3 uTip;
        varying vec2 vAt;
        varying float vOwn;
        void main() {
          // The edge of a multisampled shape can lie a little outside it.
          float y = clamp(vAt.y, 0.0, 1.0), t = uTime * 23.0 + vOwn;
          // Steady at the pipe, restless at the tip.
          float x = vAt.x + (sin(y * 9.0 - t) * 0.6 + sin(y * 17.0 - t * 1.7) * 0.4) * 0.2 * y * y;
          float wide = mix(0.30, 0.62, smoothstep(0.0, 0.22, y)) * (1.0 - 0.72 * smoothstep(0.25, 1.0, y));
          float q = x * x / (wide * wide);
          float sheath = exp(-q * 2.4) * smoothstep(0.0, 0.05, y) * pow(1.0 - y, 0.8);
          // Gas that leaves faster than sound swells and shrinks again and again: bright knots in the core.
          float knots = 0.55 + 0.45 * cos(y * 42.0 - 0.6) * (1.0 - smoothstep(0.25, 0.65, y));
          float core = exp(-q * 16.0) * (1.0 - smoothstep(0.08, 0.6, y)) * knots;
          vec3 c = mix(uRoot, uTip, smoothstep(0.25, 0.95, y)) * sheath * 1.5 + mix(vec3(1.0), uRoot, 0.28) * core * 3.0;
          gl_FragColor = vec4(nlAdd(c * uPower), 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.dress(CARS.coupe, FLAMES[0]!);
  }

  /** One flame for each pipe of this car, in this colour. */
  dress(car: PlayerCar, flame: FlameOption): void {
    if (car !== this.car) {
      const geo = new BufferGeometry();
      const root: number[] = [], at: number[] = [], index: number[] = [];
      car.pipes.forEach((x, i) => {
        for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const) {
          root.push(x, car.pipeY, pipeEnd(car, x) - 0.015);
          at.push(u, v);
        }
        const k = i * 4;
        index.push(k, k + 1, k + 2, k, k + 2, k + 3);
      });
      geo.setAttribute('position', new BufferAttribute(new Float32Array(root), 3));
      geo.setAttribute('aAt', new BufferAttribute(new Float32Array(at), 2));
      geo.setIndex(index);
      this.mesh.geometry.dispose();
      this.mesh.geometry = geo;
    }
    this.car = car;
    this.flame = flame;
    this.uniforms.uRoot.value.set(...flame.root);
    this.uniforms.uTip.value.set(...flame.tip);
    world.uJetCol.value.setRGB(...flame.root);
  }

  get lit(): boolean {
    return this.power > 0.02;
  }

  update(on: boolean, dt: number): void {
    if (on && !this.on) this.kick = 1;
    this.on = on;
    this.kick = damp(this.kick, 0, 7, dt);
    this.power = damp(this.power, on ? 1 : 0, on ? 18 : 9, dt);
    this.uniforms.uPower.value = this.power;
    this.uniforms.uLong.value = 0.4 + 1.1 * this.power + 0.9 * this.kick;
    world.uJet.value = this.power * (1 + this.kick);
  }

  /** The white heat at the pipes, which spills over the edge of the car. */
  shine(glows: Glows, car: Group): void {
    if (!this.lit) return;
    const { pipes, pipeY, halfL } = this.car;
    const [r, g, b] = this.flame.root;
    const { position, rotation } = car;
    const z = halfL + 0.12, cos = Math.cos(rotation.y), sin = Math.sin(rotation.y);
    // One halo for each side of the car, or for each pipe where there are only two.
    const n = pipes.length > 2 ? 2 : 1;
    for (let i = 0; i < pipes.length; i += n) {
      const x = n > 1 ? (pipes[i]! + pipes[i + 1]!) / 2 : pipes[i]!;
      glows.add(position.x + cos * x + sin * z, pipeY, cos * z - sin * x, lerp(r, 1, 0.3), lerp(g, 1, 0.3), lerp(b, 1, 0.3), 1.5 + this.kick, 0.8 * this.power);
    }
  }
}
