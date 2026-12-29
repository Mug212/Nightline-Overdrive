import { DataTexture, FloatType, type Material, MeshDepthMaterial, NearestFilter, RGBAFormat, Vector4 } from 'three';
import { CHUNK_LENGTH, curvatureAt, gradeAt, HAIRPIN, LAP, passPiece, route } from '../config/road';
import { ambient, LIGHT_COAT, LIGHT_MAIN, LIGHT_PARS, LIGHT_VERTEX, lightVertexPars } from './light';
import { OUT_PARS, output } from './output';
import { pictures } from './pictures';
import { mirrored, WORLD_PARS, world } from './uniforms';

/**
 * The world is simulated on a straight road and bent only here, in the vertex shader. The line of the
 * road is a row of points in a small picture. Everything beside the road is carried along with it and
 * turned with it, so it can come back on itself in a hairpin. At the player's own place the road is
 * straight, level and points forward, so collisions near the car always look right.
 */
/** Metres between two points, how many there are, and how many of them lie behind the car. */
const GAP = 4, POINTS = 512, BACK = 112;
/** x, z, heading and height of each point. In the second row the height of the valley floor. */
const line = new Float32Array(POINTS * 2 * 4);
const picture = new DataTexture(line, POINTS, 2, RGBAFormat, FloatType);
picture.minFilter = picture.magFilter = NearestFilter;

export const bendUniforms = {
  uPath: { value: picture },
  /** Where the car is on that line: x, z, height and slope. */
  uPathAt: { value: new Vector4() },
  /** Cosine and sine of its heading, its place in the row of points, and how far ahead the world ends (0: hills need not hide it). */
  uPathWay: { value: new Vector4(1, 0, 0, 0) },
};

export const BEND_PARS = /* glsl */ `
uniform highp sampler2D uPath;
uniform highp vec4 uPathAt;
uniform highp vec4 uPathWay;
// Cosine and sine of how far the road has turned at the last spot that was asked for.
vec2 nlTurned = vec2(1.0, 0.0);
// The height a spot is rooted at. A tree stands or falls as a whole.
highp float nlFoot = 1e6;
// From a place beside the straight road to the same place beside the real one.
highp vec3 nlBend(highp vec3 p) {
  highp float t = uPathWay.z - p.z * ${(1 / GAP).toFixed(4)};
  int i = clamp(int(floor(t)), 0, ${POINTS - 2});
  highp float f = t - float(i);
  highp vec4 a = texelFetch(uPath, ivec2(i, 0), 0), b = texelFetch(uPath, ivec2(i + 1, 0), 0);
  highp float turn = b.z - a.z;
  // Toward the middle of a tight bend there is less and less room.
  highp float deep = p.x * turn * ${(1 / GAP).toFixed(4)};
  if (deep > 0.55) {
    highp float over = (deep - 0.55) * 2.2;
    p.x *= (0.55 + 0.45 * over / (1.0 + over)) / deep;
  }
  highp float mid = a.z + turn * f * 0.5, h = a.z + turn * f;
  highp vec2 way = vec2(cos(h), sin(h));
  highp vec2 q = a.xy + vec2(sin(mid), -cos(mid)) * (f * ${GAP.toFixed(1)}) + way * p.x - uPathAt.xy;
  highp vec2 at = vec2(dot(q, uPathWay.xy), dot(q, vec2(-uPathWay.y, uPathWay.x)));
  highp float y = mix(a.w, b.w, f);
  // However high the road climbs, the valley stays where it is.
  highp float foot = min(p.y, nlFoot);
  if (foot < -15.0) y = mix(y, texelFetch(uPath, ivec2(i, 1), 0).x, max(smoothstep(-45.0, -90.0, foot), smoothstep(140.0, 220.0, abs(p.x))));
  // Hills grow out of the haze, so nobody sees where the last one is cut off or a new one appear.
  if (foot > 0.0 && uPathWay.w > 0.0) p.y -= foot * smoothstep(uPathWay.w - 340.0, uPathWay.w - 20.0, -p.z) * smoothstep(14.0, 40.0, abs(p.x));
  nlTurned = vec2(dot(way, uPathWay.xy), dot(way, vec2(-uPathWay.y, uPathWay.x)));
  return vec3(at.x, p.y + y - uPathAt.z + uPathAt.w * at.y, at.y);
}
vec3 nlTurn(vec3 v) {
  return vec3(v.x * nlTurned.x - v.z * nlTurned.y, v.y, v.x * nlTurned.y + v.z * nlTurned.x);
}
`;

/** nlAdd moves a corner when the road is already bent: the cards of plants, which face the eye. nlFree: so does the normal. */
const PROJECT = /* glsl */ `
vec4 nlWorld = vec4(transformed, 1.0);
#ifdef USE_BATCHING
  nlWorld = batchingMatrix * nlWorld;
#endif
#ifdef USE_INSTANCING
  nlWorld = instanceMatrix * nlWorld;
#endif
nlWorld = modelMatrix * nlWorld;
vNlP = nlWorld.xyz + nlAdd;
nlWorld.xyz = nlBend(nlWorld.xyz) + nlAdd;
vec4 mvPosition = viewMatrix * nlWorld;
gl_Position = projectionMatrix * mvPosition;
`;

/** Points in one lap of the pass, and how far each lies above the floor of its valley. */
const LAP_POINTS = (LAP * CHUNK_LENGTH) / GAP;
const above = new Float32Array(LAP_POINTS);
for (let i = 0, up = 0; i < LAP_POINTS * 2; i++) {
  above[i % LAP_POINTS] = up;
  const { kind } = passPiece(Math.floor((i * GAP) / CHUNK_LENGTH));
  // A climb leaves its valley below. On the easier road between two climbs the valley comes up again.
  up = kind === 'open' || kind === 'ledge' || kind === 'leave' ? Math.max(0, up - 1.1) : up + (kind === 'hairpin' ? HAIRPIN.bendGrade : HAIRPIN.grade) * GAP;
}
const climbed = (point: number): number => above[((point % LAP_POINTS) + LAP_POINTS) % LAP_POINTS]!;

let firstPoint = NaN, drawn = '';
/** Lays the points of the road from a given one on. They stand at whole steps of the road, so nothing ever swims. */
const lay = (first: number): void => {
  let x = 0, z = 0, h = 0, y = 0;
  for (let i = 0; i < POINTS; i++) {
    const s = (first + i + 0.5) * GAP, k = i * 4;
    line[k] = x;
    line[k + 1] = z;
    line[k + 2] = h;
    line[k + 3] = y;
    line[POINTS * 4 + k] = y - (route.id === 'pass' ? climbed(first + i) : 0);
    const turn = curvatureAt(s) * GAP;
    x += Math.sin(h + turn / 2) * GAP;
    z -= Math.cos(h + turn / 2) * GAP;
    h += turn;
    y += gradeAt(s) * GAP;
  }
  picture.needsUpdate = true;
};

/** Where the road is this far ahead, as the car sees it: to the right, up, and backward. */
const spot = { x: 0, y: 0, z: 0 };
const find = (ahead: number): typeof spot => {
  const at = bendUniforms.uPathAt.value, way = bendUniforms.uPathWay.value;
  const t = way.z + ahead / GAP, i = Math.min(POINTS - 2, Math.max(0, Math.floor(t))), f = t - i, k = i * 4;
  const h0 = line[k + 2]!, mid = h0 + (line[k + 6]! - h0) * f * 0.5;
  const x = line[k]! + Math.sin(mid) * f * GAP - at.x, z = line[k + 1]! - Math.cos(mid) * f * GAP - at.y;
  spot.x = x * way.x + z * way.y;
  spot.z = z * way.x - x * way.y;
  spot.y = line[k + 3]! + (line[k + 7]! - line[k + 3]!) * f - at.z + at.w * spot.z;
  return spot;
};

/** Call once per frame with the player's distance. */
export const updateBend = (s: number): void => {
  const first = Math.floor(s / GAP) - BACK;
  if (first !== firstPoint || drawn !== route.id) {
    firstPoint = first;
    drawn = route.id;
    lay(first);
  }
  const t = s / GAP - first, i = Math.floor(t), f = t - i, k = i * 4;
  const h0 = line[k + 2]!, turn = line[k + 6]! - h0, mid = h0 + turn * f * 0.5, h = h0 + turn * f;
  const y0 = line[k + 3]!, y1 = line[k + 7]!;
  bendUniforms.uPathAt.value.set(
    line[k]! + Math.sin(mid) * f * GAP, line[k + 1]! - Math.cos(mid) * f * GAP,
    y0 + (y1 - y0) * f, gradeAt(s),
  );
  bendUniforms.uPathWay.value.set(Math.cos(h), Math.sin(h), t, bendUniforms.uPathWay.value.w);
};

/** The line of the road on the CPU, for the camera. Reads what updateBend laid out. */
export const roadAhead = (ahead: number): Readonly<typeof spot> => find(ahead);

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
  /** Name of a value from 0 to 1 that says how much clear lacquer lies on top, and how rough that is. */
  coat?: string;
  coatRough?: string;
}

const LAMPS = {
  none: '',
  wall: 'vec3 nlDiff = nlWallLight(nlQ, nlN);\n',
  gloss: 'vec3 nlDiff, nlSpec;\nnlLights(nlQ, nlN, nlV, roughnessFactor, nlDiff, nlSpec);\n',
};
/** Parts of three's shader that nothing here uses. Leaving them out halves the time the driver needs. */
const UNUSED = /#include <(iridescence_fragment|envmap_physical_pars_fragment|lights_physical_pars_fragment|transmission_pars_fragment|iridescence_pars_fragment|clearcoat_pars_fragment|bumpmap_pars_fragment|normalmap_pars_fragment|alphamap_pars_fragment|aomap_pars_fragment|lightmap_pars_fragment|emissivemap_pars_fragment|alphahash_pars_fragment|lights_fragment_begin|lights_fragment_maps|aomap_fragment|transmission_fragment|tonemapping_fragment|colorspace_fragment|fog_fragment|fog_pars_fragment|dithering_fragment|dithering_pars_fragment|premultiplied_alpha_fragment)>/g;

/** The end of three's lacquer, which reads its own lights. LIGHT_COAT takes its place. */
const THREES_COAT = /#ifdef USE_CLEARCOAT\s+float dotNVcc[\s\S]*?#endif/;

/** Makes a built-in material follow the road and share the world's light and haze. */
export const bendable = <T extends Material>(mat: T, patch: ShaderPatch = { key: '' }): T => {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, bendUniforms, world, mirrored, output, ambient, pictures);
    const kind = patch.lamps ?? 'gloss';
    const way = kind === 'none' ? '' : 'varying vec2 vNlWay;\n';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${BEND_PARS}\nvarying highp vec3 vNlP;\n${way}uniform float uFlip;\n${lightVertexPars((sh as { envMapMaxLod?: number }).envMapMaxLod ?? 5)}\n${patch.vertexPars ?? ''}`)
      .replace('#include <color_vertex>', `#include <color_vertex>\n${patch.vertexColor ?? ''}`)
      .replace('#include <project_vertex>', `vec3 nlAdd = vec3(0.0); bool nlFree = false;\n${patch.vertexMove ?? ''}\n${PROJECT}\n${kind === 'none' ? '' : 'vNlWay = nlTurned;'}
        if (!nlFree) transformedNormal = (viewMatrix * vec4(nlTurn(transformNormalByInverseViewMatrix(transformedNormal, viewMatrix)), 0.0)).xyz;
        vNormal = normalize(transformedNormal);`)
      // Shadows are always rendered the right way up, also while the mirrored world is drawn.
      .replace(
        '#include <shadowmap_vertex>',
        `#ifdef USE_SHADOWMAP
        worldPosition = nlWorld;
        worldPosition.y += vNlP.y * (uFlip - 1.0);
        #endif
        #include <shadowmap_vertex>
        ${LIGHT_VERTEX}`,
      );
    const light = kind === 'none'
      ? ''
      : `vec3 nlN = transformNormalByInverseViewMatrix(normal, viewMatrix);
         // Lamps and headlights are worked out on the straight road, so the face is turned back.
         nlN = vec3(nlN.x * vNlWay.x + nlN.z * vNlWay.y, nlN.y, nlN.z * vNlWay.x - nlN.x * vNlWay.y);
         vec3 nlQ = vNlP, nlV = normalize(cameraPosition - vNlP);
         nlN.y *= uFlip; nlQ.y *= uFlip; nlV.y *= uFlip;
         ${LAMPS[kind]}
         // Fresh snow would throw every lamp straight into the lens.
         nlDiff *= 1.0 - 0.74 * uSnow * smoothstep(0.30, 0.65, diffuseColor.g);
         totalEmissiveRadiance += diffuseColor.rgb * (1.0 - metalnessFactor * 0.7) * nlDiff * 0.318;
         ${kind === 'gloss' ? 'totalEmissiveRadiance += nlSpec * mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);' : ''}`;
    const defines = `${patch.flat ? '#define NL_FLAT\n' : ''}${patch.coat ? `#define NL_COAT ${patch.coatRough ?? '0.05'}\n` : ''}`;
    sh.fragmentShader = sh.fragmentShader
      .replace(UNUSED, (all, name) => (name === 'normalmap_pars_fragment' && 'normalMap' in mat && mat.normalMap ? all : ''))
      .replace(THREES_COAT, '')
      .replace('#include <common>', `#include <common>\n${defines}${OUT_PARS}\n${WORLD_PARS}\n${way}`)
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
        gl_FragColor = vec4(nlOut(nlFog(clamp(outgoingLight, 0.0, 60.0), (vec4(-vViewPosition, 0.0) * viewMatrix).xyz, vNlP.y * uFlip)), 1.0);`,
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
      .replace('#include <project_vertex>', `vec3 nlAdd = vec3(0.0); bool nlFree = false;\n${vertexMain}\n${PROJECT}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragmentPars}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${cut}`);
  };
  mat.customProgramCacheKey = () => `bendDepth:${key}`;
  return mat;
};
