import { Color, DataTexture, LinearFilter, RedFormat, RepeatWrapping, UnsignedByteType, Vector2, Vector3, Vector4, type Texture } from 'three';
import { BARRIER_D } from '../config/road';
import { Rng } from '../core/Rng';

export const LAMP_SPACING = 40;
/** Every repeating road pattern divides this, so the wrap is invisible. */
export const PERIOD = 1200;
/** The same for broad, slow patterns. */
export const SLOW_PERIOD = 19200;
const GRID = 256;

/** Random values on a grid. One lookup replaces four hashes, and the pattern repeats exactly. */
const noiseTexture = (): DataTexture => {
  const rng = new Rng(4242);
  const t = new DataTexture(Uint8Array.from({ length: GRID * GRID }, () => rng.int(256)), GRID, GRID, RedFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
};
/** Where a street lamp hangs over the road, and how high. */
export const LAMP_X = BARRIER_D - 2.15;
export const LAMP_Y = 9.0;
/** The tunnel: half its width, its height, and where its lamps hang. */
export const TUBE = { half: 8.75, high: 5.75, lampX: 3.6, lampY: 5.3 } as const;
/** Vehicles whose light and shadow the road shader draws. */
export const ROAD_CARS = 10;

/**
 * Solid things are drawn nearest first, so whatever they hide costs nothing. Three sorts by material
 * before distance, so each kind needs its place in the queue. The sky comes last of all.
 */
export const DRAW = { CABIN: -30, HERO: -20, NEAR_CARS: -18, FAR_CARS: -16, HOUSES: -12, LEAVES: -10, ROAD: -6, SKY: 5 } as const;

/** One set of values shared by every world material, so light and weather can never disagree. */
export const world = {
  /** Distance driven, wrapped at PERIOD and at SLOW_PERIOD. */
  uS: { value: 0 },
  uSlow: { value: 0 },
  uNoise: { value: noiseTexture() as Texture },
  uTime: { value: 0 },
  /** x, tangent of the heading, headlight strength, brake light. */
  uCar: { value: new Vector4() },
  /** -1 while the mirrored world is drawn for the wet-road reflection. */
  uFlip: { value: 1 },
  uFogCol: { value: new Color() },
  uFogGlow: { value: new Color() },
  uFogD: { value: 0.003 },
  /** Mist close to the ground, 0 to 1. */
  uMist: { value: 0 },
  uSunDir: { value: new Vector3(0, 1, 0) },
  uLampCol: { value: new Color() },
  /** 0 by day, 1 at night: lit windows, signs, lamps. */
  uNight: { value: 1 },
  uWet: { value: 0 },
  uSnow: { value: 0 },
  /** Snow on the lanes themselves. Less than uSnow where the plough has been. */
  uRoadSnow: { value: 0 },
  uFlash: { value: 0 },
  uRain: { value: 0 },
  /** 1 with an open sun, 0 under closed cloud: how sharp its mirror image on the road is. */
  uSunHard: { value: 1 },
  /** News helicopter searchlight. */
  uChop: { value: 0 },
  /** Light of the nitro flames on the road behind the car. */
  uJet: { value: 0 },
  uJetCol: { value: new Color(0.1, 0.36, 1) },
  /** Lamps, signs and windows, times this. They beat with the music in OVERDRIVE. */
  uPulse: { value: 1 },
  uAtlas: { value: null as Texture | null },
  /** World z of the near and the far mouth of the tunnel, and the colour of its lamps. */
  uTunnel: { value: new Vector2(-1e5, 1e5) },
  uTubeCol: { value: new Color() },
};

/** The mirrored world for wet ground. Must be empty while that picture itself is being drawn. */
export const mirrored = {
  tRefl: { value: null as Texture | null },
  /** How much of it shows, 0 to 1. */
  uRefl: { value: 0 },
  /** Size of the screen in pixels. */
  uRes: { value: new Vector2(1, 1) },
  /** How many looks into it make up one blurred pixel. */
  uLooks: { value: 5 },
};

/** How the small picture of the road's light is laid out: fine near the car, coarse far away. */
export const GROUND = { half: 18, scale: 18, ahead: 1300, behind: 160, w: 128, h: 512 } as const;
const A = Math.log(1 + GROUND.ahead / GROUND.scale), B = Math.log(1 + GROUND.behind / GROUND.scale);

/** Light and shade on the ground, painted once per frame by GroundLight. */
export const groundLight = { tGround: { value: null as Texture | null } };

export const GROUND_PARS = /* glsl */ `
uniform sampler2D tGround;
// Light in rgb, and in a what the cars leave of the light of the sky. p is across and z.
vec4 nlGround(highp vec2 p) {
  float a = log(1.0 + abs(p.y) / ${GROUND.scale.toFixed(1)});
  return textureLod(tGround, vec2(p.x / ${(GROUND.half * 2).toFixed(1)} + 0.5, ((p.y < 0.0 ? a : -a) + ${B.toFixed(5)}) / ${(A + B).toFixed(5)}), 0.0);
}
`;
/** The other way round: which spot of the ground a texel stands for. */
export const GROUND_SPOT = /* glsl */ `
vec2 nlSpot(vec2 uv) {
  float t = uv.y * ${(A + B).toFixed(5)} - ${B.toFixed(5)};
  return vec2((uv.x - 0.5) * ${(GROUND.half * 2).toFixed(1)}, -sign(t) * ${GROUND.scale.toFixed(1)} * (exp(abs(t)) - 1.0));
}
`;

export const MIRROR_PARS = /* glsl */ `
uniform sampler2D tRefl;
uniform float uRefl;
uniform vec2 uRes;
uniform int uLooks;
// What the ground mirrors at this pixel. p is across and along the road. smooth_ goes from damp stone
// to standing water, still from rippled to calm. Coarse stone stretches the picture toward the eye.
vec3 nlMirror(highp vec2 p, float dist, float smooth_, float still) {
  vec2 uv = gl_FragCoord.xy / uRes;
  float k = 1.0 / (1.0 + dist * 0.09);
  vec2 rip = vec2(nlNoise(vec2(p.x * 3.0, p.y * 2.133333 + uTime * 3.0)), nlNoise(vec2(p.x * 2.4 + 7.0, p.y * 1.92 - uTime * 3.4))) - 0.5;
  rip *= vec2(0.012, 0.05) * (0.7 + 0.6 * (1.0 - still)) * k * (0.4 + 0.6 * uWet);
  float spread = mix(0.16, 0.055, smooth_) * (0.25 + k);
  float lod = mix(4.4, 0.9, smooth_);
  vec3 refl = vec3(0.0);
  float sum = 0.0;
  float jit = nlHash(gl_FragCoord.xy) - 0.5;
  for (int i = 0; i < uLooks; i++) {
    float t = (float(i) + 0.5 + jit) / float(uLooks) - 0.35;
    float wgt = 1.0 - abs(t) * 0.9;
    refl += min(textureLod(tRefl, uv + rip + vec2(rip.x * t, t * spread), lod).rgb, vec3(9.0)) * wgt;
    sum += wgt;
  }
  return refl / sum;
}
`;

/** Lamp light, headlight and haze for any fragment. Positions are on the straight, unbent road. */
export const WORLD_PARS = /* glsl */ `
uniform highp float uS;
uniform highp float uSlow;
uniform sampler2D uNoise;
uniform float uTime;
uniform vec4 uCar;
uniform float uFlip;
uniform vec3 uFogCol;
uniform vec3 uFogGlow;
uniform float uFogD;
uniform float uMist;
uniform vec3 uSunDir;
uniform vec3 uLampCol;
uniform float uNight;
uniform float uWet;
uniform float uSnow;
uniform float uRoadSnow;
uniform float uFlash;
uniform float uRain;
uniform float uChop;
uniform float uPulse;
uniform highp vec2 uTunnel;
uniform vec3 uTubeCol;
varying highp vec3 vNlP;

// How far a spot is inside the tunnel, m. Negative outside, also beside it and on its roof.
float nlDeep(highp vec3 p) {
  return min(min(uTunnel.x - p.z, p.z - uTunnel.y), min(${TUBE.half.toFixed(2)} - abs(p.x), ${TUBE.high.toFixed(2)} - abs(p.y)) * 1000.0);
}
// Its two rows of lamps, as two long lines of light.
vec3 nlTube(highp vec3 p, vec3 n) {
  vec2 a = vec2(${TUBE.lampX.toFixed(2)} - p.x, ${(TUBE.lampY + 0.1).toFixed(2)} - p.y), b = vec2(-${TUBE.lampX.toFixed(2)} - p.x, a.y);
  float e = max(dot(n.xy, a), 0.0) / (dot(a, a) + 0.4) + max(dot(n.xy, b), 0.0) / (dot(b, b) + 0.4);
  float wave = 0.78 + 0.22 * cos((uS - p.z - 5.0) * 0.6283185);
  return uTubeCol * (e * 3.4 * wave + 0.26);
}

float nlHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// Smooth noise. Along the road, the scale must be a multiple of 256/1200 with uS, or of 1/75 with uSlow.
float nlNoise(highp vec2 p) {
  highp vec2 i = floor(p);
  vec2 f = p - i;
  return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r;
}

// d is the way from the eye to the spot, y how high above the road it lies.
vec3 nlFog(vec3 col, vec3 d, float y) {
  float dist = length(d);
  float f = 1.0 - exp(-uFogD * uFogD * dist * dist);
  // Morning mist lies in the fields and between the trees, and the tops stand clear of it.
  f = max(f, uMist * smoothstep(40.0, 420.0, dist) * exp(-max(y, 0.0) * 0.055));
  float glow = pow(max(dot(d / dist, vec3(uSunDir.x, uSunDir.y * uFlip, uSunDir.z)), 0.0), 6.0);
  return mix(col, uFogCol + uFogGlow * glow + uFlash * vec3(0.10, 0.12, 0.17), f);
}

// Two nearest street lamps as point lights. rough drives the size of the highlight.
void nlLamp(float k, vec3 p, vec3 n, vec3 v, float rough, inout vec3 diff, inout vec3 spec) {
  float side = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
  vec3 l = vec3(side * ${LAMP_X.toFixed(2)}, ${LAMP_Y.toFixed(1)}, uS - (k + 0.5) * ${LAMP_SPACING.toFixed(1)}) - p;
  float d2 = dot(l, l);
  l *= inversesqrt(d2);
  float cone = smoothstep(0.05, 0.55, l.y);
  float e = cone * 230.0 / (d2 + 16.0);
  float nl = max(dot(n, l), 0.0);
  diff += uLampCol * e * nl;
  float a = max(rough * rough, 0.012);
  float nh = max(dot(n, normalize(l + v)), 0.0);
  float t = nh * nh * (a * a - 1.0) + 1.0;
  spec += uLampCol * e * nl * min(a * a / (3.14159 * t * t), 60.0) * 0.25;
}

// The same light on a wall, which stands on one side of the road and has no highlights to speak of:
// only the lamps on its own side reach it.
vec3 nlWallLight(vec3 p, vec3 n) {
  vec3 diff = vec3(0.0);
  if (nlDeep(p) > 0.0) diff = nlTube(p, n);
  else if (uNight > 0.01) {
    // On each side they stand two spacings apart, on the left one spacing later.
    float side = p.x > 0.0 ? 1.0 : -1.0;
    highp float t = (uS - p.z) / ${(LAMP_SPACING * 2).toFixed(1)} - 0.5 + 0.25 * side;
    vec3 l = vec3(side * ${LAMP_X.toFixed(2)} - p.x, ${LAMP_Y.toFixed(1)} - p.y, (t - floor(t + 0.5)) * ${(LAMP_SPACING * 2).toFixed(1)});
    float d2 = dot(l, l);
    l *= inversesqrt(d2);
    diff = uLampCol * (uNight * smoothstep(0.05, 0.55, l.y) * 230.0 / (d2 + 16.0) * max(dot(n, l), 0.0));
  }
  if (uChop > 0.01) {
    vec2 q = p.xz - vec2(uCar.x, -1.5);
    diff += vec3(0.80, 0.90, 1.0) * uChop * smoothstep(9.5, 5.5, length(q * vec2(1.0, 0.8))) * (0.25 + 0.75 * max(n.y, 0.0));
  }
  float reach = -p.z - 2.0;
  if (reach > 0.0 && uCar.z > 0.01) {
    float dx = p.x - uCar.x - uCar.y * reach;
    float w = 0.8 + reach * 0.12;
    float beam = exp(-dx * dx / (w * w * 2.4)) + 0.12 * exp(-dx * dx / (w * w * 14.0));
    beam *= smoothstep(1.25 + reach * 0.035, 0.45 + reach * 0.012, p.y) * 0.94 + 0.06;
    vec3 l = normalize(vec3(uCar.x, 0.7, -2.0) - p);
    float nl = dot(n, l);
    diff += vec3(0.86, 0.93, 1.0) * (uCar.z * beam / (1.0 + reach * reach * 0.0016) * (0.35 + 0.65 * max(nl, 0.0)) * step(-0.2, nl));
  }
  return diff;
}

void nlLights(vec3 p, vec3 n, vec3 v, float rough, out vec3 diff, out vec3 spec) {
  diff = spec = vec3(0.0);
  highp float s = uS - p.z;
  float k = floor(s / ${LAMP_SPACING.toFixed(1)});
  float f = s / ${LAMP_SPACING.toFixed(1)} - k;
  if (nlDeep(p) > 0.0) {
    diff = nlTube(p, n);
    // The strips themselves, mirrored in paint and glass: they run over the car as it goes.
    vec3 r = reflect(-v, n);
    if (r.y > 0.04) {
      highp vec2 h = p.xz + r.xz * ((${TUBE.lampY.toFixed(2)} - p.y) / r.y);
      float soft = 0.10 + rough * 1.6;
      float row = smoothstep(0.24 + soft, 0.2, abs(abs(h.x) - ${TUBE.lampX.toFixed(2)}));
      float on = smoothstep(3.0 + soft * 2.0, 2.9, abs(fract((uS - h.y) / 10.0) - 0.5) * 10.0);
      spec = uTubeCol * (row * on * 14.0 / (1.0 + rough * 26.0));
    }
  } else if (uNight > 0.01) {
    nlLamp(k, p, n, v, rough, diff, spec);
    nlLamp(k + (f > 0.5 ? 1.0 : -1.0), p, n, v, rough, diff, spec);
    diff *= uNight;
    spec *= uNight;
  }
  if (uChop > 0.01) {
    vec2 q = p.xz - vec2(uCar.x, -1.5);
    float e = uChop * smoothstep(9.5, 5.5, length(q * vec2(1.0, 0.8)));
    diff += vec3(0.80, 0.90, 1.0) * e * (0.25 + 0.75 * max(n.y, 0.0));
  }
  // The player's low beams: two lobes, a cut-off line, and a little spill to the sides.
  float reach = -p.z - 2.0;
  if (reach > 0.0 && uCar.z > 0.01) {
    float dx = p.x - uCar.x - uCar.y * reach;
    float w = 0.8 + reach * 0.12;
    float beam = exp(-dx * dx / (w * w * 2.4)) + 0.12 * exp(-dx * dx / (w * w * 14.0));
    beam *= smoothstep(1.25 + reach * 0.035, 0.45 + reach * 0.012, p.y) * 0.94 + 0.06;
    float fall = 1.0 / (1.0 + reach * reach * 0.0016);
    vec3 l = normalize(vec3(uCar.x, 0.7, -2.0) - p);
    vec3 e = vec3(0.86, 0.93, 1.0) * uCar.z * beam * fall;
    diff += e * (0.35 + 0.65 * max(dot(n, l), 0.0)) * step(-0.2, dot(n, l));
    float nh = max(dot(n, normalize(l + v)), 0.0);
    spec += e * pow(nh, mix(220.0, 8.0, rough)) * 0.6;
  }
}
`;
