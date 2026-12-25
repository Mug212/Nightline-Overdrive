import { type Color, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { BARRIER_D, HALF_ROAD, LANE_W } from '../config/road';
import { BEND_PARS, bendUniforms } from './bend';

export const LAMP_SPACING = 40;
/** Every repeating road pattern divides this, so the wrap is invisible. */
const PERIOD = 1200;
const NEAR = 30;
const FAR = 760;

/** One strip that never moves. The shader scrolls the asphalt, paint and light pools under the car. */
export class RoadMesh {
  readonly mesh: Mesh;
  private uniforms = {
    ...bendUniforms,
    uS: { value: 0 },
    uCar: { value: new Vector3() },
    uFog: { value: null as unknown as Color },
    uDensity: { value: 0 },
    uSide: { value: 1 },
    uBrake: { value: 0 },
  };

  constructor(fog: Color, density: number) {
    this.uniforms.uFog.value = fog;
    this.uniforms.uDensity.value = density;
    const geo = new PlaneGeometry(BARRIER_D * 2, 1, 4, 150);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position!;
    for (let i = 0; i < pos.count; i++) {
      // Rows bunch up near the car, where the eye can see the bend.
      const t = 0.5 - pos.getZ(i);
      pos.setZ(i, NEAR - (NEAR + FAR) * Math.pow(t, 1.7));
    }
    const mat = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        ${BEND_PARS}
        varying vec2 vRoad;
        varying float vDepth;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vRoad = w.xz;
          w.xy += nlBend(w.z);
          vec4 mv = viewMatrix * w;
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform highp float uS;
        uniform vec3 uCar;
        uniform vec3 uFog;
        uniform float uDensity;
        uniform float uSide;
        uniform float uBrake;
        varying highp vec2 vRoad;
        varying float vDepth;

        float hash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        // Painted line of a given half width, faded by pixel coverage so it does not shimmer.
        float line(float d, float halfW) {
          float w = max(fwidth(d), 0.0001);
          return clamp((halfW - abs(d)) / w + 0.5, 0.0, 1.0) * min(1.0, 2.0 * halfW / w);
        }
        float dash(float s, float period, float on) {
          float w = max(fwidth(s), 0.0001);
          float p = mod(s, period);
          float edge = clamp(p / w + 0.5, 0.0, 1.0) * clamp((on - p) / w + 0.5, 0.0, 1.0);
          return mix(edge, on / period, smoothstep(0.2, 0.6, w / period));
        }

        void main() {
          float x = vRoad.x;
          highp float s = uS - vRoad.y;
          float ahead = -vRoad.y;
          float close = exp(-max(vDepth, 0.0) * 0.03);

          float lane = abs(mod(x + ${HALF_ROAD.toFixed(1)}, ${LANE_W}) - ${(LANE_W / 2).toFixed(1)});
          float track = smoothstep(0.45, 0.0, abs(lane - 0.82));
          float grain = noise(vec2(x * 9.0, s * 9.0)) * 0.6 + noise(vec2(x * 1.3, s * 0.35)) * 0.8;
          vec3 col = vec3(0.030, 0.036, 0.050) * (0.78 + 0.42 * mix(0.7, grain, close) - 0.16 * track);
          // Expansion joints give the eye something to count at speed.
          col *= 1.0 - 0.35 * dash(s, 24.0, 0.16) * exp(-vDepth * 0.02);

          float paint = 0.0;
          float yellow = 0.0;
          paint += line(abs(x) - ${LANE_W.toFixed(1)}, 0.075) * dash(s, 12.0, 4.0);
          paint += line(abs(x) - ${(HALF_ROAD - 0.05).toFixed(2)}, 0.09);
          yellow += line(abs(x) - 0.16, 0.07);
          vec3 paintCol = vec3(0.62, 0.66, 0.70) * paint + vec3(0.95, 0.52, 0.10) * yellow;
          float isPaint = clamp(paint + yellow, 0.0, 1.0);

          // Sodium pools, one lamp every 40 m on alternating sides.
          float k = floor(s / ${LAMP_SPACING.toFixed(1)});
          float along = mod(s, ${LAMP_SPACING.toFixed(1)}) - ${(LAMP_SPACING / 2).toFixed(1)};
          float lampX = (mod(k, 2.0) < 0.5 ? 1.0 : -1.0) * 5.2;
          float pool = exp(-(along * along) / 90.0 - (x - lampX) * (x - lampX) / 26.0);
          pool = mix(pool, 0.34, smoothstep(160.0, 420.0, vDepth));
          vec3 light = vec3(0.32, 0.38, 0.55) * 0.55 + vec3(1.0, 0.52, 0.17) * pool * 3.4;

          // The player's own headlights: two beams that merge ahead of the car.
          float reach = max(ahead - 1.5, 0.0);
          float spread = 0.9 + reach * 0.13;
          float dx = x - uCar.x - uCar.y * reach;
          float beam = exp(-(dx * dx) / (spread * spread * 2.2)) * smoothstep(0.0, 7.0, reach) * exp(-reach * 0.021);
          light += vec3(0.80, 0.90, 1.0) * beam * 3.6;
          float tail = exp(-(dx * dx) / 2.2) * exp(-abs(vRoad.y - 3.2) * 0.8) * step(0.0, vRoad.y);
          light += vec3(1.0, 0.10, 0.06) * tail * (0.5 + 2.4 * uBrake);

          col = col * light * 2.0 + paintCol * (0.16 + 0.30 * light);
          col += isPaint * beam * 0.10;

          // Contact shadow under the player.
          vec2 q = vec2((x - uCar.x) / 1.15, vRoad.y / 2.5);
          col *= 1.0 - 0.72 * smoothstep(1.25, 0.55, length(q * vec2(1.0, 1.0)));

          float f = 1.0 - exp(-uDensity * uDensity * vDepth * vDepth);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          vec3 fogOut = uFog;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(fogOut, 1.0)).rgb, f);
        }`,
    });
    this.mesh = new Mesh(geo, mat);
    this.mesh.frustumCulled = false;
  }

  update(s: number, carX: number, carYaw: number, brake: number): void {
    this.uniforms.uS.value = s % PERIOD;
    this.uniforms.uCar.value.set(carX, Math.tan(carYaw), 0);
    this.uniforms.uBrake.value = brake;
  }
}
