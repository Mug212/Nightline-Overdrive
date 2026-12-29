import { Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { BARRIER_D, HALF_ROAD, LANE_W } from '../config/road';
import { bendable } from './bend';
import { DRAW, GROUND_PARS, groundLight, MIRROR_PARS, PERIOD, SLOW_PERIOD, world } from './uniforms';

const NEAR = 150;
const FAR = 1300;
/** Share of the rows spent behind the car, for the mirror. */
const BACK = 0.1;

/** One strip that never moves. The shader scrolls the asphalt, paint, puddles and light under the car. */
export class RoadMesh {
  readonly mesh: Mesh;

  constructor() {
    const geo = new PlaneGeometry(BARRIER_D * 2, 1, 6, 170);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position!;
    for (let i = 0; i < pos.count; i++) {
      // Rows bunch up near the car, where the eye can see the bend.
      const t = 0.5 - pos.getZ(i);
      pos.setZ(i, t < BACK ? NEAR * (1 - t / BACK) : -FAR * Math.pow((t - BACK) / (1 - BACK), 1.9));
    }
    const mat = bendable(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0 }), {
      key: 'road',
      lamps: 'none',
      flat: true,
      fragmentPars: /* glsl */ `
        ${MIRROR_PARS}
        ${GROUND_PARS}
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
        uniform sampler2D uAsphalt, uWear;
        float rWet, rWhite, rFall, rPaint, rPud, rTrack, rSnow, rAo;
        vec2 rLean;
        vec3 rDiff;`,
      surface: /* glsl */ `
        // Under a roof the road is dry, but for what the tyres carry in.
        float inside = 1.0 - smoothstep(-2.0, 14.0, nlDeep(vNlP));
        rWet = uWet * mix(0.12, 1.0, inside);
        rWhite = uRoadSnow * mix(0.05, 1.0, inside);
        rFall = uRain * step(0.9, inside);
        float x = vNlP.x;
        highp float s = uS - vNlP.z;
        highp float sl = uSlow - vNlP.z;
        float dist = length(vNlP - cameraPosition);
        float close = exp(-dist * 0.03);
        float lane = abs(mod(x + ${HALF_ROAD.toFixed(1)}, ${LANE_W}) - ${(LANE_W / 2).toFixed(1)});
        rTrack = smoothstep(0.42, 0.05, abs(lane - 0.80));
        // Crushed stone in tar, looked at twice, turned and at two sizes, so that no repeat shows.
        highp vec2 grainAt = vec2(x, s) / 1.2;
        vec3 grain = texture2D(uAsphalt, grainAt).rgb, coarse = texture2D(uAsphalt, grainAt.yx * 0.28 + 0.4).rgb;
        rLean = (grain.rg * 2.0 - 1.0) * 0.85 + (coarse.gr * 2.0 - 1.0) * 0.35;
        float stones = grain.b;
        // What years of traffic left on this lane. Each lane starts at another spot, every second one is turned round.
        float laneId = floor((x + ${HALF_ROAD.toFixed(1)}) / ${LANE_W});
        vec2 wearX = dFdx(vec2(x, s)) / vec2(${LANE_W}, 16.0), wearY = dFdy(vec2(x, s)) / vec2(${LANE_W}, 16.0);
        vec3 wearHere = textureGrad(uWear, vec2(fract((x + ${HALF_ROAD.toFixed(1)}) / ${LANE_W}), s / 16.0 + laneId * 0.37), wearX, wearY).rgb;
        // Some stretches are cracked, others were sealed in time.
        float age = nlNoise(vec2(sl * 0.04, laneId * 11.0 + 5.0));
        float broken = smoothstep(0.50, 0.66, age), sealed = smoothstep(0.40, 0.36, age);
        float stain = nlNoise(vec2(x * 0.9, sl * 0.16)) * 0.65 + wearHere.r * 0.35;
        vec2 patchId = vec2(floor((x + 7.2) / 3.6), floor(s / 24.0));
        float repaired = step(0.80, nlHash(patchId)) * step(0.12, fract(s / 24.0));
        float seam = dash(s, 24.0, 0.045) * exp(-dist * 0.02) * (0.4 + stain);
        vec3 asphalt = vec3(0.128, 0.126, 0.122) * (0.34 + 1.32 * grain.b) * (0.62 + 0.76 * coarse.b);
        asphalt *= (0.80 + 0.36 * stain) * (0.42 + 1.16 * wearHere.r);
        asphalt *= 1.0 - 0.10 * rTrack - 0.26 * repaired - 0.3 * seam;
        // Open cracks are black and take the light away. Those sealed with tar are smooth and dark.
        float crack = wearHere.g * broken * (1.0 - repaired), tar = wearHere.b * sealed;
        asphalt *= (1.0 - 0.80 * crack) * (1.0 - 0.62 * tar);
        rLean *= 1.0 - 0.9 * tar;

        // Paint lies on the stones: worn off the tops, cracked with the road under it.
        float wear = 0.62 + 0.38 * smoothstep(0.30, 0.62, coarse.b);
        wear *= (1.0 - 0.45 * smoothstep(0.55, 0.95, grain.b) * smoothstep(0.03, 0.4, close)) * (1.0 - 0.6 * crack);
        float white = line(abs(x) - ${LANE_W.toFixed(1)}, 0.075) * dash(s, 12.0, 4.0) + line(abs(x) - ${(HALF_ROAD - 0.05).toFixed(2)}, 0.09);
        float yellow = line(abs(x) - 0.16, 0.07);
        rPaint = clamp(white + yellow, 0.0, 1.0) * wear;
        diffuseColor.rgb = mix(asphalt, mix(vec3(0.58, 0.58, 0.56), vec3(0.62, 0.36, 0.05), clamp(yellow, 0.0, 1.0)) * (0.72 + 0.56 * wearHere.r), rPaint);
        // Reflective studs between the dashes.
        float stud = line(abs(x) - ${LANE_W.toFixed(1)}, 0.06) * dash(s + 4.0, 12.0, 0.13);

        rPud = rWet * smoothstep(0.50, 0.66, nlNoise(vec2(x * 0.42 + 3.0, sl * 0.08)) * 0.72 + nlNoise(vec2(x * 1.3, sl * 0.4)) * 0.28 + rTrack * 0.07);
        diffuseColor.rgb *= mix(1.0, 0.42, rWet * (0.65 + 0.35 * rPud));
        rSnow = rWhite * clamp(1.05 - rTrack * 0.85 + (stain - 0.5) * 0.9, 0.0, 1.0);
        // What the plough pushed aside lies at the edge, ragged.
        rSnow = clamp(rSnow + uSnow * inside * smoothstep(6.3, 7.4, abs(x) + (stain - 0.5) * 1.3), 0.0, 1.0);
        // Driven snow is grey and lumpy, and goes to slush next to the tracks.
        vec3 slush = mix(vec3(0.34, 0.35, 0.37), vec3(0.60, 0.64, 0.70), smoothstep(0.35, 0.95, rSnow)) * (0.72 + 0.4 * stain) * (0.86 + 0.14 * stones);
        // Where tyres have cleared it, the asphalt is black with melt water.
        diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.0), vec3(0.42, 0.47, 0.54), rWhite), slush, rSnow * 0.92);
        roughnessFactor = mix(mix(0.90 - 0.22 * grain.b * rTrack - 0.25 * tar, 0.42, rWet), 0.12, rPud);
        rLean *= (1.0 - rPud) * (1.0 - 0.85 * rSnow) * (1.0 - 0.5 * rPaint);
        roughnessFactor = mix(roughnessFactor, 0.95, rSnow);

        // Lamps, headlights and the shade under the cars, all from one look.
        vec4 rMap = nlGround(vNlP.xz);
        rDiff = rMap.rgb;
        rAo = rMap.a;
        diffuseColor.rgb *= rAo;`,
      normal: 'normal = normalize(normal + (viewMatrix * vec4(rLean.x, 0.0, -rLean.y, 0.0)).xyz);',
      emissive: /* glsl */ `
        vec3 rV = normalize(cameraPosition - vNlP);
        // The player's beam once more, sharp, for what throws it straight back.
        float reach = max(-vNlP.z - 2.0, 0.0);
        float hx = vNlP.x - uCar.x - uCar.y * reach;
        float hw = 0.95 + reach * 0.125;
        float beam = exp(-hx * hx / (hw * hw * 1.9)) * smoothstep(0.0, 6.0, reach) / (1.0 + reach * reach * 0.0011) * uCar.z;
        // Raindrops hitting the film of water.
        if (rFall > 0.01 && dist < 26.0) {
          vec2 dp = vec2(x, s) * 13.0;
          float dt = uTime * 7.0 + nlHash(floor(dp)) * 9.0;
          float on = step(0.955, nlHash(floor(dp) + floor(dt) * 1.7));
          float ring = smoothstep(0.13, 0.0, abs(length(fract(dp) - 0.5) - fract(dt) * 0.46)) * (1.0 - fract(dt));
          totalEmissiveRadiance += on * ring * rFall * smoothstep(22.0, 6.0, dist) * (uFogCol * mix(0.22, 1.1, uNight) + 0.05 * rDiff);
        }
        // Snow is so bright that full lamp light would burn it out.
        rDiff *= 1.0 - 0.8 * rSnow;
        totalEmissiveRadiance += diffuseColor.rgb * rDiff * 0.55;
        // Paint and studs throw the beam straight back.
        totalEmissiveRadiance += (rPaint * 0.16 + stud * 5.0) * beam * vec3(0.9, 0.95, 1.0) * (1.0 - rSnow);

        float fres = 0.02 + 0.98 * pow(1.0 - clamp(rV.y, 0.0, 1.0), 5.0);
        if (uRefl > 0.0) {
          vec3 refl = nlMirror(vec2(x, s), dist, rWet * mix(0.55, 1.0, rPud), rPud);
          float amount = fres * mix(0.16, mix(0.62, 0.95, rPud), rWet) + rWet * rPud * 0.03;
          amount *= (1.0 - rSnow * 0.93) * mix(1.0, rAo, 0.7);
          totalEmissiveRadiance += refl * amount * uRefl;
          diffuseColor.rgb *= 1.0 - amount * 0.7;
        }`,
      // The mirrored world replaces the plain sky in the water.
      lit: /* glsl */ `
        reflectedLight.indirectSpecular *= mix(0.7 * (1.0 - rSnow), 0.12, uRefl);`,
    });
    mat.envMapIntensity = 0.85;
    const inner = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      inner.call(mat, sh, r);
      Object.assign(sh.uniforms, groundLight);
    };
    this.mesh = new Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = DRAW.ROAD;
    this.mesh.receiveShadow = true;
  }

  update(s: number, carX: number, carYaw: number, head: number, brake: number): void {
    world.uS.value = s % PERIOD;
    world.uSlow.value = s % SLOW_PERIOD;
    world.uCar.value.set(carX, Math.tan(carYaw), head, brake);
  }
}
