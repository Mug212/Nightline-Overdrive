import { type Material, MeshDepthMaterial, Vector4 } from 'three';
import { BEND } from '../config/road';
import { ambient, LIGHT_COAT, LIGHT_MAIN, LIGHT_PARS, LIGHT_VERTEX, lightVertexPars } from './light';
import { OUT_PARS, output } from './output';
import { pictures } from './pictures';
import { mirrored, WORLD_PARS, world } from './uniforms';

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
vNlP = nlWorld.xyz;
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

/** Where the game adds to a built-in material. Every hook is optional. */
export interface ShaderPatch {
  key: string;
  vertexPars?: string;
  /** After colours are resolved. */
  vertexColor?: string;
  /** Moves the vertex in local space, as `transformed`. */
  vertexMove?: string;
  fragmentPars?: string;
  /** May change diffuseColor, roughnessFactor and metalnessFactor. */
  surface?: string;
  /** May change the view-space normal. */
  normal?: string;
  /** Adds to totalEmissiveRadiance. Knows nlDiff, the light of lamps and headlights. */
  emissive?: string;
  /** Runs when the sun and the sky are done, and may change reflectedLight. */
  lit?: string;
  /** How lamps and headlights fall on it: with highlights, plainly as on a wall, or not at all. */
  lamps?: 'gloss' | 'wall' | 'none';
  /** All faces are flat, so nothing curved needs smoothing. */
  flat?: boolean;
  /** Name of a value from 0 to 1 that says how much clear lacquer lies on top. */
  coat?: string;
}

const LAMPS = {
  none: '',
  wall: 'vec3 nlDiff = nlWallLight(nlQ, nlN);\n',
  gloss: 'vec3 nlDiff, nlSpec;\nnlLights(nlQ, nlN, nlV, roughnessFactor, nlDiff, nlSpec);\n',
};
/** Parts of three's shader that nothing here uses. Leaving them out halves the time the driver needs. */
const UNUSED = /#include <(iridescence_fragment|envmap_physical_pars_fragment|lights_physical_pars_fragment|transmission_pars_fragment|iridescence_pars_fragment|clearcoat_pars_fragment|bumpmap_pars_fragment|normalmap_pars_fragment|alphamap_pars_fragment|aomap_pars_fragment|lightmap_pars_fragment|emissivemap_pars_fragment|alphahash_pars_fragment|lights_fragment_begin|lights_fragment_maps|aomap_fragment|transmission_fragment|tonemapping_fragment|colorspace_fragment|fog_fragment|fog_pars_fragment|dithering_fragment|dithering_pars_fragment|premultiplied_alpha_fragment)>/g;

/** Makes a built-in material follow the road and share the world's light and haze. */
export const bendable = <T extends Material>(mat: T, patch: ShaderPatch = { key: '' }): T => {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, bendUniforms, world, mirrored, output, ambient, pictures);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${BEND_PARS}\nvarying highp vec3 vNlP;\nuniform float uFlip;\n${lightVertexPars((sh as { envMapMaxLod?: number }).envMapMaxLod ?? 5)}\n${patch.vertexPars ?? ''}`)
      .replace('#include <color_vertex>', `#include <color_vertex>\n${patch.vertexColor ?? ''}`)
      .replace('#include <project_vertex>', `${patch.vertexMove ?? ''}\n${PROJECT}`)
      // Shadows are always rendered the right way up, also while the mirrored world is drawn.
      .replace(
        '#include <shadowmap_vertex>',
        `#ifdef USE_SHADOWMAP
        worldPosition = vec4(vNlP, 1.0);
        worldPosition.y *= uFlip;
        worldPosition.xy += nlBend(worldPosition.z);
        #endif
        #include <shadowmap_vertex>
        ${LIGHT_VERTEX}`,
      );
    const kind = patch.lamps ?? 'gloss';
    const light = kind === 'none'
      ? ''
      : `vec3 nlN = transformNormalByInverseViewMatrix(normal, viewMatrix);
         vec3 nlQ = vNlP, nlV = normalize(cameraPosition - vNlP);
         nlN.y *= uFlip; nlQ.y *= uFlip; nlV.y *= uFlip;
         ${LAMPS[kind]}
         // Fresh snow would throw every lamp straight into the lens.
         nlDiff *= 1.0 - 0.74 * uSnow * smoothstep(0.30, 0.65, diffuseColor.g);
         totalEmissiveRadiance += diffuseColor.rgb * (1.0 - metalnessFactor * 0.7) * nlDiff * 0.318;
         ${kind === 'gloss' ? 'totalEmissiveRadiance += nlSpec * mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);' : ''}`;
    const defines = `${patch.flat ? '#define NL_FLAT\n' : ''}${patch.coat ? '#define NL_COAT\n' : ''}`;
    sh.fragmentShader = sh.fragmentShader
      .replace(UNUSED, '')
      .replace('#include <common>', `#include <common>\n${defines}${OUT_PARS}\n${WORLD_PARS}`)
      // Below three's own declarations, because it reads the sun and its shadow map.
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${LIGHT_PARS}\n${patch.fragmentPars ?? ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${patch.surface ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${patch.normal ?? ''}`)
      .replace('#include <emissivemap_fragment>', `${light}\n${patch.emissive ?? ''}`)
      .replace('#include <lights_physical_fragment>', LIGHT_MAIN)
      .replace('#include <lights_fragment_end>', patch.lit ?? '')
      // Haze goes in before the film curve, so it matches the sky with and without post-processing.
      .replace(
        '#include <opaque_fragment>',
        `${patch.coat ? `float nlCoat = ${patch.coat};\n${LIGHT_COAT}` : ''}
        gl_FragColor = vec4(nlOut(nlFog(clamp(outgoingLight, 0.0, 60.0), vNlP, cameraPosition)), 1.0);`,
      );
  };
  mat.customProgramCacheKey = () => `bend:${patch.key}`;
  return mat;
};

/** Shadow-map version of a material: the same bend, and optionally the same holes. */
export const bendDepth = (key = '', vertexPars = '', vertexMain = '', fragmentPars = '', cut = ''): MeshDepthMaterial => {
  const mat = new MeshDepthMaterial();
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, bendUniforms, pictures);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${BEND_PARS}\nvarying highp vec3 vNlP;\n${vertexPars}`)
      .replace('#include <project_vertex>', `${vertexMain}\n${PROJECT}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragmentPars}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${cut}`);
  };
  mat.customProgramCacheKey = () => `bendDepth:${key}`;
  return mat;
};
