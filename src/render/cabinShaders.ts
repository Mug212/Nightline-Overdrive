import { OUT_PARS } from './output';
import { LAMP_SPACING, LAMP_X, LAMP_Y, ROAD_CARS } from './uniforms';

const f = (n: number): string => n.toFixed(5);

/** Seconds one wipe takes, there and back, and the arc it covers in radians. */
export const WIPE = { time: 1.1, from: 0.06, to: 1.8, x1: -0.5, len1: 0.6, x2: 0.1, len2: 0.55, y: 0.03 };

export const CABIN_VERT = /* glsl */ `
  attribute vec3 aMat;
  uniform mat3 uCabR;
  uniform vec3 uCabO;
  varying vec3 vMatC;
  varying vec3 vCab;
  varying vec3 vOwn;`;

/** Lights from outside reach the cabin only past the dash, the roof edge and the pillars. */
export const CABIN_PARS = /* glsl */ `
  uniform mat3 uCabR;
  uniform vec3 uCabO, uDash, uDialAt, uPanelAt;
  varying vec3 vMatC;
  varying vec3 vCab;
  varying vec3 vOwn;
  float cabOpen(vec3 p, vec3 l, float soft) {
    if (l.y < 0.01) return 0.0;
    vec3 q = p + l * ((1.172 - p.y) / l.y);
    float roof = smoothstep(-soft, soft, q.z + 0.015) * smoothstep(soft, -soft, abs(q.x) - 0.6);
    float open = 1.0 - roof;
    // Low light from one side is stopped by the door.
    float t = (sign(l.x) * 0.79 - p.x) / (abs(l.x) < 0.001 ? 0.001 : l.x);
    open *= smoothstep(-soft, soft, p.y + l.y * max(t, 0.0) - 0.862);
    for (int i = 0; i < 2; i++) {
      float s = i == 0 ? -1.0 : 1.0;
      vec3 a = vec3(s * 0.80, 0.86, -0.72), b = vec3(s * 0.612, 1.16, -0.02);
      vec3 n = cross(l, b - a);
      float d = abs(dot(p - a, n)) / max(length(n), 0.0001);
      open *= smoothstep(0.034 - soft, 0.040 + soft, d);
    }
    return open;
  }
  // One street lamp sweeping over the dash.
  float cabLamp(float k, vec3 p, vec3 n, vec3 v, float rough, inout float spec) {
    float side = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
    vec3 l = uCabR * (vec3(side * ${f(LAMP_X)}, ${f(LAMP_Y)}, uS - (k + 0.5) * ${f(LAMP_SPACING)}) - uCabO) - p;
    float d2 = dot(l, l);
    l *= inversesqrt(d2);
    float nl = dot(n, l), e = smoothstep(0.12, 0.6, l.y) * 230.0 / (d2 + 16.0);
    // Most of the cabin faces the driver, away from the lamps, and needs no shadow test.
    if (nl <= 0.0 || e < 0.01) return 0.0;
    e *= cabOpen(p, l, 0.02);
    float nh = max(dot(n, normalize(l + v)), 0.0);
    spec += e * pow(nh, mix(90.0, 6.0, rough)) * (1.0 - rough * 0.8);
    return e * nl;
  }`;

export const CABIN_SURFACE = /* glsl */ `
  roughnessFactor = vMatC.x;
  metalnessFactor = vMatC.y;
  // On the part's own axes, so the pattern turns with the wheel. Skewed, so no flat side shows streaks.
  float cabGrain = nlNoise(vec2(vOwn.x * 760.0 + vOwn.y * 310.0, vOwn.z * 690.0 - vOwn.y * 570.0));
  if (vMatC.z < -0.5) {
    // Twill: bundles of fibre that catch the light in turn.
    vec2 w = vec2(vOwn.x + vOwn.z * 0.6, vOwn.y * 1.1 - vOwn.z) * 210.0;
    vec2 c = floor(w);
    float over = step(mod(c.x + c.y, 4.0), 1.5);
    vec2 f = fract(w) - 0.5;
    float dome = 1.0 - 1.6 * (over > 0.5 ? f.y * f.y : f.x * f.x);
    diffuseColor.rgb *= mix(0.45, 1.5, over) * dome;
    roughnessFactor = mix(0.42, 0.26, over);
  } else if (roughnessFactor > 0.68) {
    // Grain in leather and soft plastic.
    diffuseColor.rgb *= 0.78 + 0.44 * cabGrain;
  }`;

export const CABIN_LIGHT = /* glsl */ `
  vec3 cN = uCabR * transformNormalByInverseViewMatrix(normal, viewMatrix);
  vec3 cV = normalize(uCabR * (cameraPosition - vNlP));
  // How much sky each spot sees: the shelf under the screen most, the footwell none.
  float shelf = smoothstep(0.44, 0.86, vCab.y) * smoothstep(0.62, -0.55, vCab.z);
  // By day the light bounces round the whole cabin.
  float cabSky = 0.10 + 0.72 * shelf * (0.40 + 0.60 * max(cN.y, 0.0)) + 0.20 * smoothstep(0.55, 1.0, vCab.y) * max(cN.z, 0.0);
  cabSky *= mix(2.3, 1.0, uNight);
  // Moonlight is too weak for its shadow to show.
  float cabSun = uNight > 0.97 ? 0.4 : cabOpen(vCab, normalize(uCabR * uSunDir), 0.006);
  float cabSpec = 0.10 + 0.55 * shelf;
  if (uNight > 0.01) {
    float k = floor((uS + 0.4) / ${f(LAMP_SPACING)});
    float sp = 0.0, df = 0.0;
    // The one overhead and the next. Those behind are hidden by the roof, those further on are too low.
    for (int i = 0; i < 2; i++) df += cabLamp(k + float(i), vCab, cN, cV, roughnessFactor, sp);
    totalEmissiveRadiance += uLampCol * uNight * (diffuseColor.rgb * (1.0 - 0.75 * metalnessFactor) * df * 1.7 + sp * 0.022);
  }
  // The dials and the screen light what is around them.
  vec3 toA = uDialAt - vCab, toB = uPanelAt - vCab;
  float near = 0.0022 / (dot(toA, toA) + 0.004) + 0.0030 / (dot(toB, toB) + 0.006);
  totalEmissiveRadiance += uDash * near * (diffuseColor.rgb * 2.6 + 0.012);
  totalEmissiveRadiance += diffuseColor.rgb * max(vMatC.z, 0.0) * mix(0.22, 1.0, uNight) * 1.1;
  totalEmissiveRadiance += uFlash * diffuseColor.rgb * shelf * 2.5;`;

export const PANEL_VERT = /* glsl */ `
  attribute float aWhich;
  varying vec2 vUv;
  varying float vWhich;
  void main() {
    vUv = uv;
    vWhich = aWhich;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

/** Atlas layout in pixels: ten digits on top, the static art of the dials, the text of the middle screen. */
export const ATLAS = { w: 1024, h: 1024, digitW: 102, digitH: 160, dialY: 160, dialH: 382, infoY: 542, infoW: 532, infoH: 482 };
const A = ATLAS;

/** One program for both displays: dials for the driver, map and weather in the middle. */
export const PANEL_FRAG = /* glsl */ `
  ${OUT_PARS}
  uniform sampler2D tArt;
  uniform float uSpeed, uRev, uNitro, uBody, uGear, uFire, uTime, uBright, uS, uDraft;
  uniform vec4 uCars[${ROAD_CARS}];
  uniform float uCarB[${ROAD_CARS}];
  uniform vec3 uMe;
  varying vec2 vUv;
  varying float vWhich;
  const vec3 LIME = vec3(0.60, 1.0, 0.045), AMBER = vec3(1.0, 0.36, 0.045), RED = vec3(1.0, 0.045, 0.03), WHITE = vec3(0.80, 0.88, 1.0);

  // px is the size of a pixel in the units of p, measured once outside any loop.
  float box(vec2 p, vec2 c, vec2 h, float r, float px) {
    vec2 q = abs(p - c) - h + r;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    return clamp(0.5 - d / px, 0.0, 1.0);
  }
  float digit(vec2 p, vec2 at, vec2 size, float n) {
    vec2 q = (p - at) / size;
    if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 0.0;
    vec2 a = vec2((n + mix(0.03, 0.97, q.x)) * ${f(A.digitW / A.w)}, 1.0 - (1.0 - q.y) * ${f(A.digitH / A.h)});
    return textureLod(tArt, a, 0.4).r;
  }

  vec3 dials(vec2 u, vec3 art, float px) {
    vec2 p = vec2(u.x * 2.679, u.y);
    vec3 col = vec3(0.0035, 0.0045, 0.006) + art * WHITE * 0.75;
    // Rev band: a shallow arch of segments that fills with the engine.
    float x = (u.x - 0.045) / 0.91;
    float mid = 0.865 - 0.16 * (x * 2.0 - 1.0) * (x * 2.0 - 1.0);
    float seg = x * 44.0;
    float on = step(0.0, x) * step(x, 1.0) * smoothstep(0.075, 0.062, abs(u.y - mid)) * smoothstep(0.42, 0.34, abs(fract(seg) - 0.5));
    float rev = (floor(seg) + 0.5) / 44.0;
    vec3 rc = rev > 0.88 ? RED : rev > 0.76 ? AMBER : WHITE;
    float full = step(rev, uRev);
    // The whole band blinks once, softly, when it is time to change up.
    col += rc * on * (full * 1.25 + 0.05);
    // Speed, right-aligned, without leading zeros.
    float n = floor(uSpeed + 0.5);
    float s = 0.0;
    vec2 sz = vec2(0.232, 0.40);
    s += digit(p, vec2(1.40, 0.255), sz, mod(n, 10.0));
    if (n > 9.5) s += digit(p, vec2(1.40 - 0.222, 0.255), sz, mod(floor(n / 10.0), 10.0));
    if (n > 99.5) s += digit(p, vec2(1.40 - 0.444, 0.255), sz, floor(n / 100.0));
    col += vec3(0.92, 0.96, 1.0) * s * 1.5;
    // Gear, in its own frame.
    col += AMBER * digit(p, vec2(0.36, 0.30), vec2(0.18, 0.31), uGear) * 1.7;
    // Nitro on the left, the body's health on the right, both clear of the wheel's rim and of the thumb buttons.
    float nb = box(p, vec2(0.69, 0.125), vec2(0.36, 0.036), 0.012, px);
    vec3 nc = mix(LIME, vec3(0.20, 0.65, 1.0), uFire);
    col += nc * nb * (0.05 + 1.35 * step(p.x, 0.33 + 0.72 * uNitro));
    float bb = box(p, vec2(2.679 - 0.69, 0.125), vec2(0.36, 0.036), 0.012, px);
    vec3 bc = uBody > 0.55 ? WHITE : uBody > 0.28 ? AMBER : RED;
    col += bc * bb * (0.05 + 1.1 * step(p.x, 2.679 - 1.05 + 0.72 * uBody));
    // Slipstream: a pair of chevrons beside the speed.
    if (uDraft > 0.02) {
      vec2 c = vec2(abs(p.x - 2.19), p.y - 0.455);
      float v = abs(c.y + c.x * 0.9 - 0.02 - 0.05 * sin(uTime * 5.0));
      col += LIME * uDraft * step(c.x, 0.13) * smoothstep(0.028, 0.012, min(v, abs(v - 0.085)));
    }
    return col;
  }

  vec3 middle(vec2 u, vec3 art, float px) {
    vec3 col = vec3(0.0035, 0.005, 0.0075);
    // Radar: twelve metres across, a hundred ahead.
    vec2 r = vec2((u.x - 0.81) / 0.175, u.y);
    float x = r.x * 9.2, z = (u.y - 0.2) * 118.0;
    col = mix(vec3(0.010, 0.014, 0.020), vec3(0.018, 0.026, 0.036), step(abs(x), 7.2));
    float dashes = step(0.45, fract((uS + z) / 12.0));
    col += vec3(0.10, 0.13, 0.17) * (smoothstep(px, 0.0, abs(abs(x) - 3.6) - 0.05) * dashes + smoothstep(px, 0.0, abs(abs(x) - 7.2) - 0.07));
    col += AMBER * 0.35 * smoothstep(px, 0.0, abs(x) - 0.08);
    for (int i = 0; i < ${ROAD_CARS}; i++) {
      vec4 c = uCars[i];
      float b = box(vec2(x, z * 0.5), vec2(c.x, -c.y * 0.5), vec2(max(abs(c.w), 0.8), max(c.z * 0.5, 1.5)), 0.4, px);
      col = mix(col, uCarB[i] > 0.5 ? RED * 1.6 : c.w < 0.0 ? AMBER * 1.4 : WHITE * 0.8, b);
    }
    // The player: a lime arrowhead.
    vec2 m = vec2(abs(x - uMe.x), z * 0.5);
    col = mix(col, LIME * 1.5, smoothstep(0.25, 0.0, max(m.x + (m.y - 1.9) * 0.42, -m.y - 1.7 + m.x * 0.5)));
    col *= 0.55 + 0.45 * smoothstep(1.02, 0.8, u.y);
    // Left of the line is the text: city, clock and sky.
    return mix(vec3(0.0035, 0.005, 0.0075) + art, col, step(0.62, u.x)) + vec3(0.05, 0.07, 0.09) * smoothstep(0.004, 0.0, abs(u.x - 0.622));
  }

  void main() {
    bool dial = vWhich < 0.5;
    vec2 at = dial ? vec2(vUv.x, 1.0 - (${f(A.dialY)} + (1.0 - vUv.y) * ${f(A.dialH)}) / ${f(A.h)}) : vec2(vUv.x / 0.62 * ${f(A.infoW / A.w)}, 1.0 - (${f(A.infoY)} + (1.0 - vUv.y) * ${f(A.infoH)}) / ${f(A.h)});
    vec3 art = texture2D(tArt, at).rgb;
    float wide = max(fwidth(vUv.x), 1e-5);
    vec3 col = dial ? dials(vUv, art, wide * 2.679) : middle(vUv, art, wide * 52.6);
    // A dark, slightly glossy face.
    col += vec3(0.010, 0.012, 0.015) * smoothstep(0.0, 1.0, vUv.y);
    gl_FragColor = vec4(nlOut(col * uBright), 1.0);
  }`;

export const GLASS_VERT = /* glsl */ `
  varying vec2 vG;
  void main() {
    vG = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

/** Raindrops on the windscreen. Each one is a tiny lens that shows the road upside down. */
export const GLASS_FRAG = /* glsl */ `
  ${OUT_PARS}
  uniform sampler2D tRefl;
  uniform vec2 uRes;
  uniform float uHas, uTau, uSpan, uCycle, uRainOn, uFlakes, uNight, uHorizon, uFlash;
  uniform highp float uPath;
  uniform vec3 uFogCol, uLampCol;
  varying vec2 vG;

  vec4 h42(vec2 p) {
    vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
    q += dot(q, q.wzxy + 33.33);
    return fract((q.xxyz + q.yzzw) * q.zywx);
  }
  // Seconds since a blade last went over this spot, and which stroke it was.
  vec2 wiped(float px, float len) {
    vec2 d = vG - vec2(px, ${f(WIPE.y)});
    float r = length(d), a = atan(d.y, d.x);
    if (r > len || r < len * 0.17 || a < ${f(WIPE.from)} || a > ${f(WIPE.to)}) return vec2(60.0, 0.0);
    float k = (a - ${f(WIPE.from)}) / ${f(WIPE.to - WIPE.from)};
    float up = ${f(WIPE.time / (2 * Math.PI))} * acos(clamp(1.0 - 2.0 * k, -1.0, 1.0));
    float down = ${f(WIPE.time)} - up;
    if (uTau >= down) return vec2(uTau - down, uCycle * 2.0 + 1.0);
    if (uTau >= up) return vec2(uTau - up, uCycle * 2.0);
    return vec2(uTau + uSpan - down, uCycle * 2.0 - 1.0);
  }
  // xy: where in the drop this pixel lies. z: how solid it is.
  vec3 layer(float cell, float creep, vec2 w, float fill, float seed, float share) {
    highp vec2 p = vec2(vG.x, vG.y - uPath * creep) / cell;
    highp vec2 id = floor(p);
    vec4 r = h42(mod(id, 512.0) + seed + mod(w.y, 64.0) * 7.0);
    float age = w.x - r.z / share * fill;
    if (age < 0.0 || r.z > share) return vec3(0.0);
    float rad = (0.11 + 0.30 * r.w * r.w) * smoothstep(0.0, 0.07, age);
    vec2 c = 0.5 + (r.xy - 0.5) * (0.94 - 2.0 * rad);
    vec2 d = (p - id - c) / rad;
    d.y *= 0.86;
    // Not quite round.
    d *= 1.0 + 0.12 * sin(atan(d.y, d.x) * 3.0 + r.x * 40.0);
    return vec3(d, smoothstep(1.0, 0.78, length(d)));
  }
  void main() {
    vec2 w1 = wiped(${f(WIPE.x1)}, ${f(WIPE.len1)}), w2 = wiped(${f(WIPE.x2)}, ${f(WIPE.len2)});
    vec2 w = w1.x < w2.x ? w1 : w2;
    float wet = max(uRainOn, uFlakes);
    float fill = mix(18.0, 6.0, wet);
    // Three sizes. A spot that no blade reaches holds only so much before it runs off.
    vec3 d = layer(0.034, 0.35, w, fill, 0.0, 0.62);
    vec3 e = layer(0.017, 0.12, w, fill * 0.8, 31.0, 0.55);
    vec3 g = layer(0.0095, 0.0, w, fill * 0.6, 57.0, 0.45);
    if (e.z * 0.9 > d.z) d = vec3(e.xy, e.z * 0.9);
    if (g.z * 0.6 > d.z) d = vec3(g.xy, g.z * 0.6);
    // Behind the blade a thin film dries in a moment.
    float film = w.x < 0.35 ? (1.0 - w.x / 0.35) * 0.10 : 0.0;
    float a = max(d.z, film);
    if (a < 0.01) discard;
    vec2 uv = gl_FragCoord.xy / uRes;
    vec2 s = vec2(0.5 + (uv.x - 0.5) * 0.75 - d.x * 0.20, uHorizon - 0.19 + d.y * 0.18);
    vec3 far = min(textureLod(tRefl, s, 2.6).rgb, vec3(2.2));
    vec3 flat_ = uFogCol * mix(1.5, 0.30, smoothstep(-0.7, 0.8, d.y)) + uLampCol * uNight * 0.10 * smoothstep(0.2, -0.9, d.y);
    vec3 col = mix(flat_, far * mix(0.95, 0.30, smoothstep(-0.4, 0.9, d.y)) + flat_ * 0.15, uHas);
    float l = length(d.xy);
    // Dark rim, bright foot: that is what makes water read as water.
    col *= 1.0 - 0.60 * smoothstep(0.50, 1.0, l);
    col += (uFogCol * 0.7 + uLampCol * uNight * 0.12) * smoothstep(0.26, 0.0, length(d.xy - vec2(-0.25, 0.42))) * 0.8;
    col += uFlash * vec3(0.3, 0.35, 0.45);
    // Flakes melt where they land.
    col = mix(col, uFogCol * 1.5 + uLampCol * uNight * 0.16 + 0.03, uFlakes * 0.75);
    a *= mix(0.86, 0.60 * smoothstep(1.0, 0.3, l), uFlakes);
    gl_FragColor = vec4(nlOut(d.z > film ? col : uFogCol * 1.1), a);
  }`;

/** aCrop: which part of the rear picture a glass shows. */
export const REAR_VERT = /* glsl */ `
  attribute vec4 aCrop;
  varying vec2 vUv;
  varying vec2 vAt;
  varying float vDoor;
  void main() {
    vUv = uv;
    vAt = aCrop.xy + uv * aCrop.zw;
    vDoor = step(aCrop.z, 0.9);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

/** What is behind: in the inside mirror through a rear window, and in the two on the doors. */
export const REAR_FRAG = /* glsl */ `
  ${OUT_PARS}
  uniform sampler2D tRear;
  uniform float uHas;
  uniform vec3 uFogCol;
  varying vec2 vUv;
  varying vec2 vAt;
  varying float vDoor;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    vec3 col = uHas > 0.5 ? texture2D(tRear, vec2(1.0 - vAt.x, vAt.y)).rgb : uFogCol * mix(0.25, 1.0, smoothstep(0.42, 0.6, vAt.y));
    col *= vec3(0.86, 0.93, 0.97);
    vec3 rim = vec3(0.006, 0.007, 0.009) + uFogCol * 0.03;
    if (vDoor > 0.5) {
      float r = pow(pow(abs(p.x), 3.0) + pow(abs(p.y), 3.0), 0.3333);
      if (r > 1.0) discard;
      col = mix(col * 0.92, rim, smoothstep(0.90, 0.96, r));
    } else {
      // The frame of the rear window, wider at the bottom.
      float side = abs(p.x) + 0.10 * p.y;
      float q = max(smoothstep(0.90, 0.94, side), max(smoothstep(0.78, 0.84, p.y + 0.10 * p.x * p.x), smoothstep(-0.76, -0.82, p.y - 0.05 * p.x * p.x)));
      col = mix(col, rim, q);
    }
    gl_FragColor = vec4(nlOut(col), 1.0);
  }`;
