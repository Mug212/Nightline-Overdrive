import { type Material, Vector4 } from 'three';
import { BEND } from '../config/road';

/**
 * The world is simulated on a straight road and bent only here, in the vertex shader. The offset
 * is the exact shape of the road relative to its tangent at the player, so both offset and slope
 * are zero at z = 0 and collisions near the car always look right.
 */
const v4 = (a: number[]): Vector4 => new Vector4(a[0], a[1], a[2], a[3]);

export const bendUniforms = {
  uBendAmp: { value: v4(BEND.amp) },
  uBendFreq: { value: v4(BEND.freq) },
  uBendPhase: { value: new Vector4() },
  uBendSin: { value: new Vector4() },
  uBendCos: { value: new Vector4() },
};

export const BEND_PARS = /* glsl */ `
uniform highp vec4 uBendAmp;
uniform highp vec4 uBendFreq;
uniform highp vec4 uBendPhase;
uniform highp vec4 uBendSin;
uniform highp vec4 uBendCos;
vec2 nlBend(highp float worldZ) {
  highp float t = -worldZ;
  highp vec4 o = uBendAmp * (sin(uBendFreq * t + uBendPhase) - uBendSin - uBendCos * t);
  return vec2(o.x + o.y, o.z + o.w);
}
`;

const PROJECT = /* glsl */ `
vec4 nlWorld = vec4(transformed, 1.0);
#ifdef USE_BATCHING
  nlWorld = batchingMatrix * nlWorld;
#endif
#ifdef USE_INSTANCING
  nlWorld = instanceMatrix * nlWorld;
#endif
nlWorld = modelMatrix * nlWorld;
nlWorld.xy += nlBend(nlWorld.z);
vec4 mvPosition = viewMatrix * nlWorld;
gl_Position = projectionMatrix * mvPosition;
`;

const TAU = Math.PI * 2;
const setAll = (v: Vector4, f: (i: number) => number): void => void v.set(f(0), f(1), f(2), f(3));

/** Call once per frame with the player's distance. */
export const updateBend = (s: number): void => {
  const phase = bendUniforms.uBendPhase.value;
  // Reduced in double precision here, so the shader never sees a large angle.
  setAll(phase, (i) => (BEND.freq[i]! * s) % TAU);
  setAll(bendUniforms.uBendSin.value, (i) => Math.sin(phase.getComponent(i)));
  setAll(bendUniforms.uBendCos.value, (i) => BEND.freq[i]! * Math.cos(phase.getComponent(i)));
};

/** Same function on the CPU, for the camera. axis 0 is sideways, 1 is height. */
export const bendAt = (s: number, ahead: number, axis: 0 | 1): number => {
  let sum = 0;
  for (let i = axis * 2; i < axis * 2 + 2; i++) {
    const w = BEND.freq[i]!;
    const p = w * s;
    sum += BEND.amp[i]! * (Math.sin(p + w * ahead) - Math.sin(p) - w * ahead * Math.cos(p));
  }
  return sum;
};

export interface ShaderPatch {
  key: string;
  vertexPars?: string;
  /** Inserted after colours are resolved. */
  vertexColor?: string;
  fragmentPars?: string;
  /** Inserted where emission is accumulated. */
  fragmentEmissive?: string;
}

/** Makes a built-in material follow the road. Every world material goes through this. */
export const bendable = <T extends Material>(mat: T, patch?: ShaderPatch): T => {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, bendUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${BEND_PARS}\n${patch?.vertexPars ?? ''}`)
      .replace('#include <color_vertex>', `#include <color_vertex>\n${patch?.vertexColor ?? ''}`)
      .replace('#include <project_vertex>', PROJECT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${patch?.fragmentPars ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${patch?.fragmentEmissive ?? ''}`);
  };
  mat.customProgramCacheKey = () => `bend:${patch?.key ?? ''}`;
  return mat;
};
