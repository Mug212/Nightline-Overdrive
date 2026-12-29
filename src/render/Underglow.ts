import { AdditiveBlending, Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import type { GlowOption } from '../config/style';
import type { PlayerCar } from '../config/vehicles';
import { BEND_PARS, bendUniforms } from './bend';
import { OUT_PARS, output } from './output';
import { world } from './uniforms';

/** How far the light reaches past the car, m. */
const REACH = 1.5;

/** Coloured light strips under the sills, seen as what they do to the road. Part of the car, so it turns with it. */
export class Underglow {
  readonly mesh: Mesh;
  private uniforms = { ...bendUniforms, ...output, uNight: world.uNight, uPulse: world.uPulse, uCol: { value: new Color() }, uHalf: { value: new Vector2(1, 2) } };
  private lit = false;

  constructor() {
    this.mesh = new Mesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      // The road is nearly at the same height, so the light is drawn as if it were a little nearer.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -8,
      vertexShader: /* glsl */ `
        ${BEND_PARS}
        uniform vec2 uHalf;
        varying vec2 vAt;
        void main() {
          vAt = position.xz * (uHalf + ${REACH.toFixed(1)});
          vec4 w = modelMatrix * vec4(vAt.x, 0.012, vAt.y, 1.0);
          w.xyz = nlBend(w.xyz);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${OUT_PARS}
        uniform vec3 uCol;
        uniform vec2 uHalf;
        uniform float uNight;
        uniform float uPulse;
        varying vec2 vAt;
        void main() {
          vec2 q = abs(vAt) - uHalf + 0.22;
          float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
          // Brightest right under the sill, where the strip hangs a hand above the road.
          float out_ = max(d, 0.0), in_ = max(-d, 0.0);
          float light = (exp(-out_ * 3.4) - exp(-3.4 * ${(REACH + 0.2).toFixed(1)})) * exp(-in_ * 1.6);
          gl_FragColor = vec4(nlAdd(uCol * max(light, 0.0) * mix(0.16, 0.85, uNight) * uPulse), 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  dress(car: PlayerCar, glow: GlowOption): void {
    this.uniforms.uCol.value.setRGB(...glow.rgb);
    this.uniforms.uHalf.value.set(car.halfW, car.halfL);
    this.lit = glow.id !== 'none';
    this.mesh.visible = this.lit;
  }
}
