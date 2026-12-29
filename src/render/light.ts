import { Color } from 'three';

/**
 * One light model for the whole world, in place of the one three brings. It is meant to look the same.
 * It leaves out what the game never uses, and works out the soft light of the sky at the corners of a
 * shape instead of in every pixel. On a laptop or a phone that is a third of the time a frame takes.
 */
export const ambient = {
  /** Soft light from above and from below. */
  uAmbTop: { value: new Color() },
  uAmbLow: { value: new Color() },
};

/** softLod is the level of the sky's picture that holds the light arriving from half the sky. */
export const lightVertexPars = (softLod: number): string => /* glsl */ `
varying vec3 vNlAmb;
uniform vec3 uAmbTop;
uniform vec3 uAmbLow;
#ifdef USE_ENVMAP
uniform samplerCube envMap;
uniform mat3 envMapRotation;
uniform float envMapIntensity;
#endif
vec3 nlAmbient(vec3 n) {
  vec3 e = mix(uAmbLow, uAmbTop, n.y * 0.5 + 0.5) * 0.31831;
  #ifdef USE_ENVMAP
  e += textureLod(envMap, envMapRotation * n, ${softLod.toFixed(1)}).rgb * envMapIntensity;
  #endif
  return e;
}
`;

export const LIGHT_VERTEX = /* glsl */ `
  {
    vec3 n = normalize(transformNormalByInverseViewMatrix(transformedNormal, viewMatrix));
    // The mirrored world stands on its head, but its light does not.
    vNlAmb = nlAmbient(vec3(n.x, n.y * uFlip, n.z));
  }
`;

export const LIGHT_PARS = /* glsl */ `
varying vec3 vNlAmb;
uniform float uSunHard;
uniform vec3 uAmbTop;
uniform vec3 uAmbLow;

// 1 in the sun, 0 in the shade. No derivatives in here, so a pixel that needs no shadow really skips it.
float nlShade() {
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  if (!receiveShadow) return 1.0;
  vec3 c = vDirectionalShadowCoord[0].xyz;
  c.z += directionalLightShadows[0].shadowBias;
  if (min(c.x, c.y) <= 0.0 || max(max(c.x, c.y), c.z) >= 1.0) return 1.0;
  vec2 t = 1.0 / directionalLightShadows[0].shadowMapSize;
  // Each look already blends four texels. Four of them in a tilted square make a soft edge.
  float s = textureLod(directionalShadowMap[0], vec3(c.xy + t * vec2(-0.35, -0.85), c.z), 0.0)
          + textureLod(directionalShadowMap[0], vec3(c.xy + t * vec2(0.85, -0.35), c.z), 0.0)
          + textureLod(directionalShadowMap[0], vec3(c.xy + t * vec2(0.35, 0.85), c.z), 0.0)
          + textureLod(directionalShadowMap[0], vec3(c.xy + t * vec2(-0.85, 0.35), c.z), 0.0);
  return mix(1.0, s * 0.25, directionalLightShadows[0].shadowIntensity);
  #else
  return 1.0;
  #endif
}

// What the sky and the street look like in a mirror of this roughness.
vec3 nlSky(vec3 v, vec3 n, float rough) {
  vec3 r = reflect(-v, n);
  r = normalize(mix(r, n, rough * rough * rough * rough));
  r = transformDirectionByInverseViewMatrix(r, viewMatrix);
  vec3 c = mix(uAmbLow, uAmbTop, smoothstep(-0.15 - rough, 0.15 + rough, r.y)) * 0.31831;
  #ifdef USE_ENVMAP
  c += textureLod(envMap, envMapRotation * r, ENVMAP_MAX_LOD * rough * (2.0 - rough)).rgb * envMapIntensity;
  #endif
  return c;
}

// Highlight of the sun: the usual GGX, with Hammon's short form of the shadowing term.
float nlGlint(float nh, float nl, float nv, float rough) {
  float a = rough * rough, a2 = a * a;
  float d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (3.14159 * d * d) * 0.5 / max(mix(2.0 * nl * nv, nl + nv, a), 0.0001);
}
`;

/** Takes the place of all of three's lighting steps. Reads diffuseColor, roughnessFactor, metalnessFactor and normal. */
export const LIGHT_MAIN = /* glsl */ `
  // In the tunnel there is no sun, and the light of the sky reaches in only a little way.
  float nlIn = nlDeep(vNlP);
  float nlOpen = nlIn > 0.0 ? 1.0 - smoothstep(0.0, 1.2, nlIn) : 1.0;
  float nlDay = nlIn > 0.0 ? 0.035 + 0.965 * exp(-nlIn * 0.13) : 1.0;
  vec3 nlEye = normalize(vViewPosition);
  float nlNv = clamp(dot(normal, nlEye), 0.0, 1.0);
  float nlRough = max(roughnessFactor, 0.045);
  #ifndef NL_FLAT
    // Small curved shapes would sparkle, so they count as rougher.
    vec3 nlTurn = max(abs(dFdx(nonPerturbedNormal)), abs(dFdy(nonPerturbedNormal)));
    float nlCurve = max(max(nlTurn.x, nlTurn.y), nlTurn.z);
    nlRough += nlCurve;
  #endif
  nlRough = min(nlRough, 1.0);
  vec3 nlF0 = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);
  vec3 nlBody = diffuseColor.rgb * (1.0 - metalnessFactor);
  reflectedLight.indirectDiffuse = vNlAmb * (nlBody * 0.95 + 0.012) * nlDay;
  if (nlRough < 0.72) {
    // Karis' fit of how much a rough mirror gives back.
    vec4 k = nlRough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    float k4 = min(k.x * k.x, exp2(-9.28 * nlNv)) * k.x + k.y;
    vec2 ab = vec2(-1.04, 1.04) * k4 + k.zw;
    reflectedLight.indirectSpecular = nlSky(nlEye, normal, nlRough) * nlDay * (nlF0 * ab.x + ab.y) * smoothstep(0.72, 0.62, nlRough);
  }
  #if NUM_DIR_LIGHTS > 0
  vec3 nlL = directionalLights[0].direction, nlSun = directionalLights[0].color;
  float nlNl = dot(normal, nlL);
  #ifdef NL_COAT
  float nlGloss = 0.0;
  #endif
  if (nlNl > 0.0 && nlSun.g * nlOpen > 0.003) {
    float lit = nlShade() * nlOpen;
    if (lit > 0.0) {
      vec3 e = nlSun * (nlNl * lit);
      vec3 h = normalize(nlL + nlEye);
      float nh = clamp(dot(normal, h), 0.0, 1.0), vh = clamp(dot(nlEye, h), 0.0, 1.0);
      float fr = exp2((-5.55473 * vh - 6.98316) * vh);
      reflectedLight.directDiffuse = e * nlBody * 0.31831;
      // Under closed cloud there is no disc to mirror, only the bright sky, and that is in nlSky.
      reflectedLight.directSpecular = e * (uSunHard * nlGlint(nh, nlNl, nlNv, nlRough)) * (nlF0 + (1.0 - nlF0) * fr);
      #ifdef NL_COAT
      nlGloss = nlNl * lit * uSunHard * nlGlint(nh, nlNl, nlNv, min(NL_COAT + nlCurve, 1.0)) * (0.04 + 0.96 * fr);
      #endif
    }
  }
  #endif
`;

/** A layer of clear lacquer on top: its own sharp mirror, which takes light away from what lies below. */
export const LIGHT_COAT = /* glsl */ `
  {
    float k = 1.0 - nlNv, k2 = k * k;
    float f = (0.04 + 0.96 * k2 * k2 * k) * nlCoat;
    outgoingLight = outgoingLight * (1.0 - f) + nlSky(nlEye, normal, min(NL_COAT + nlCurve, 1.0)) * f * nlDay;
    #if NUM_DIR_LIGHTS > 0
    outgoingLight += nlSun * (nlGloss * nlCoat);
    #endif
  }
`;
