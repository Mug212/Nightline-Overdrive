import {
  BufferAttribute, BufferGeometry, Camera, HalfFloatType, LinearFilter, Mesh, NoBlending, RawShaderMaterial, GLSL3, Vector4, type WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { GROUND, GROUND_SPOT, groundLight, ROAD_CARS, world, WORLD_PARS } from './uniforms';

/**
 * A small picture of the road from above: how much lamp light falls on each spot, and how dark it is
 * under the cars. Painted once per frame, so a pixel of road looks it up instead of asking every
 * lamp and every car itself, which used to be the dearest thing on the screen.
 */
export class GroundLight {
  /** x, z, half length, half width. Negative width marks an oncoming car. */
  readonly cars = Array.from({ length: ROAD_CARS }, () => new Vector4(0, 9999, 1, 1));
  readonly brakes = new Float32Array(ROAD_CARS);
  private target = new WebGLRenderTarget(GROUND.w, GROUND.h, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  private camera = new Camera();
  private quad: Mesh;

  constructor() {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new Mesh(geo, new RawShaderMaterial({
      glslVersion: GLSL3,
      uniforms: { ...world, uCars: { value: this.cars }, uCarB: { value: this.brakes } },
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
      vertexShader: 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        precision highp float;
        precision highp sampler2D;
        ${WORLD_PARS.replace('varying highp vec3 vNlP;', '')}
        ${GROUND_SPOT}
        uniform vec4 uCars[${ROAD_CARS}];
        uniform float uCarB[${ROAD_CARS}];
        uniform float uJet;
        uniform vec3 uJetCol;
        in vec2 vUv;
        out vec4 light;
        void main() {
          vec2 at = nlSpot(vUv);
          vec3 p = vec3(at.x, 0.0, at.y);
          vec3 diff, spec;
          nlLights(p, vec3(0.0, 1.0, 0.0), vec3(0.0, 1.0, 0.0), 1.0, diff, spec);
          // The headlight pattern on the ground itself: brighter than a wall would suggest.
          float reach = max(-p.z - 2.0, 0.0);
          float hx = p.x - uCar.x - uCar.y * reach;
          float hw = 0.95 + reach * 0.125;
          diff += vec3(0.86, 0.93, 1.0) * 1.9 * uCar.z * exp(-hx * hx / (hw * hw * 1.9)) * smoothstep(0.0, 6.0, reach) / (1.0 + reach * reach * 0.0011) * step(p.z, -2.0);
          float shade = 1.0;
          for (int i = 0; i < ${ROAD_CARS}; i++) {
            vec4 c = uCars[i];
            // Soft contact shadow under every vehicle nearby.
            vec2 q = abs(p.xz - c.xy) - vec2(abs(c.w), c.z);
            shade *= 1.0 - 0.82 * smoothstep(0.42, -0.25, max(q.x, q.y));
            float way = sign(c.w);
            float dx = p.x - c.x;
            // Positive in front of that car, in its own direction.
            float f = (c.y - p.z) * way - c.z;
            float w = 1.0 + max(f, 0.0) * 0.13;
            diff += vec3(1.0, 0.95, 0.86) * 3.4 * uNight * smoothstep(0.0, 5.0, f) * exp(-max(f, 0.0) * 0.075) * exp(-dx * dx / (w * w * 1.7)) * step(0.0, f);
            float b = -f - 2.0 * c.z;
            diff += vec3(1.0, 0.04, 0.02) * (0.5 * uNight + 2.6 * uCarB[i]) * step(0.0, b) * exp(-max(b, 0.0) * 0.65) * exp(-dx * dx / 1.5);
          }
          float back = p.z - 2.2;
          float bx = p.x - uCar.x;
          diff += vec3(1.0, 0.04, 0.02) * (0.4 * uNight + 3.0 * uCar.w) * step(0.0, back) * exp(-max(back, 0.0) * 0.6) * exp(-bx * bx / 1.6);
          diff += uJetCol * mix(1.6, 6.0, uNight) * uJet * step(-0.6, back) * exp(-max(back, 0.0) * 0.6) * exp(-bx * bx / 1.9);
          light = vec4(diff, shade);
        }`,
    }));
    this.quad.frustumCulled = false;
    groundLight.tGround.value = this.target.texture;
  }

  compile(gl: WebGLRenderer): void {
    gl.compile(this.quad, this.camera);
  }

  /** Once per frame, before anything that shows the road. */
  draw(gl: WebGLRenderer): void {
    gl.setRenderTarget(this.target);
    gl.render(this.quad, this.camera);
  }
}
