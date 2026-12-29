import { DoubleSide, type MeshDepthMaterial, MeshStandardMaterial } from 'three';
import { bendable, bendDepth } from './bend';
import { FAC, LEAF } from './GeoBuilder';
import { MIRROR_PARS } from './uniforms';

const f = (n: number): string => n.toFixed(1);
const is = (n: number): string => `(st > ${f(n - 0.5)} && st < ${f(n + 0.5)})`;

/** Moves the corners of a plant out from its axis. The shape of the ground it stands on is never touched. */
const PLANT_PARS = 'attribute vec4 aFac; centroid varying vec4 vFac; varying vec3 vFacN;';
const isPlant = `(aFac.w > ${f(LEAF.PLANT - 0.5)})`;

const LEAF_PARS = /* glsl */ `
  uniform sampler2D uTrees;
  // Which level of the picture a pixel needs. Taken by hand, because it also says how thin the leaves have become.
  float lcLod(vec2 uv) {
    vec2 a = dFdx(uv) * vec2(2048.0, 1024.0), b = dFdy(uv) * vec2(2048.0, 1024.0);
    return clamp(0.5 * log2(max(max(dot(a, a), dot(b, b)), 0.0001)) - 0.4, 0.0, 3.2);
  }`;
/** Cuts a palm leaf into fingers, and a plant out of its card. */
const leafCut = /* glsl */ `
  float lk = vFac.w;
  float lod = lcLod(vFac.xy);
  vec4 leaf = vec4(1.0);
  if (lk > ${f(LEAF.PLANT - 0.5)}) {
    leaf = textureLod(uTrees, vFac.xy, lod);
    // Small pictures of thin leaves fade away. Counting them double keeps the crown as full as it is up close.
    if (leaf.a * (1.0 + lod * 0.30) < 0.44) discard;
  } else if (lk >= ${f(LEAF.NEEDLE)}) {
    float comb = abs(fract(vFac.x * 1.5 + lk * 7.0) - 0.5) * 2.0;
    float twig = abs(fract(vFac.x * 5.5 + vFac.y * 1.6 + lk * 3.0) - 0.5) * 2.0;
    if (vFac.y > 0.60 + 0.24 * comb + 0.16 * twig) discard;
  }`;

/** Shadow version: leaves throw the shadow of leaves, not of cards. */
export const leafDepth = (): MeshDepthMaterial =>
  bendDepth('leaf', 'attribute vec4 aFac; centroid varying vec4 vFac;', /* glsl */ `
    vFac = aFac;
    if (${isPlant}) {
      float across = normal.x / normal.z * 10.0;
      nlFoot = position.y - aFac.z;
      nlAdd = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0])) * across;
      // Back from the light by half the crown, so no tree lies in its own shadow. Its foot stays put.
      nlAdd -= vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) * min(abs(across), aFac.z * 0.5) * 0.8;
    }`, `centroid varying vec4 vFac; ${LEAF_PARS}`, leafCut);

/**
 * One material draws the whole roadside. The face style picks what the fragment becomes: a curtain
 * wall with rooms behind the glass, a shop front, corrugated steel, water or a sign.
 */
export const worldMaterial = (): MeshStandardMaterial => {
  const mat = bendable(new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }), {
    key: 'world',
    lamps: 'wall',
    flat: true,
    vertexPars: 'attribute vec4 aFac; varying vec4 vFac; varying vec3 vFacN;',
    vertexColor: 'vFac = aFac; vFacN = normal;',
    fragmentPars: /* glsl */ `
      varying vec4 vFac;
      varying vec3 vFacN;
      uniform sampler2D uAtlas;
      uniform sampler2D uRock, uStones, uTurf, uSoil, uAsphalt, uBrick, uConcrete;
      vec3 wGlow;
      vec2 wLean;
      float wSnowTop, wPud, wDamp;
      ${MIRROR_PARS}

      // A lit room behind the glass: walls, floor, ceiling lamp, furniture shapes and curtains.
      vec3 room(vec2 fr, vec3 dir, vec2 id, float seed, vec2 size) {
        vec3 o = vec3(fr * size, 0.0);
        float depth = 4.2;
        vec3 inv = 1.0 / (dir + vec3(0.0001));
        vec3 far = max((vec3(0.0) - o) * inv, (vec3(size, depth) - o) * inv);
        float t = min(min(far.x, far.y), far.z);
        vec3 h = o + dir * t;
        float r1 = nlHash(id * 1.7 + seed), r2 = nlHash(id * 2.3 + seed + 4.0);
        vec3 tint = mix(vec3(1.0, 0.66, 0.36), vec3(1.0, 0.82, 0.60), r1);
        if (r2 > 0.82) tint = vec3(0.72, 0.86, 1.0);
        vec3 wall = mix(vec3(0.62, 0.55, 0.46), vec3(0.42, 0.46, 0.50), r2);
        float shade = t == far.z ? 0.85 : (t == far.y ? (h.y > 0.5 * size.y ? 1.25 : 0.35) : 0.6);
        // Something dark standing against the back wall.
        if (t == far.z && h.y < size.y * (0.25 + 0.35 * r1) && fract(h.x * 0.45 + r2) < 0.55) shade *= 0.35;
        float lamp = exp(-length(h - vec3(size.x * 0.5, size.y, depth * 0.45)) * 0.42);
        vec3 c = wall * shade * tint * (0.35 + 1.6 * lamp);
        float curtain = step(1.0 - 0.30 * r1, abs(fr.x - 0.5) * 2.0);
        return mix(c, tint * 0.42, curtain * step(0.35, r2));
      }

      // A shop: strip lights, tiled floor, stocked shelves on three walls, and sometimes somebody.
      vec3 shop(vec2 fr, vec3 dir, vec2 id, float r) {
        vec3 size = vec3(4.68, 2.56, 4.6);
        vec3 o = vec3(fr * size.xy, 0.0);
        vec3 inv = 1.0 / (dir + vec3(0.0001));
        vec3 far = max(-o * inv, (size - o) * inv);
        float t = min(min(far.x, far.y), far.z);
        vec3 h = o + dir * t;
        vec3 tint = r > 0.72 ? vec3(0.80, 0.92, 1.0) : (r > 0.46 ? vec3(1.0, 0.90, 0.74) : vec3(1.0, 0.74, 0.46));
        vec3 c;
        if (t == far.y) {
          float strip = step(abs(fract(h.z * 0.62) - 0.5), 0.10) * step(abs(h.x - size.x * 0.5), size.x * 0.42);
          c = h.y > 1.0 ? tint * (0.42 + 2.6 * strip) : tint * (0.20 + 0.05 * step(0.5, fract(h.x * 1.2)));
        } else {
          vec2 w = t == far.z ? h.xy : h.zy;
          float row = floor(w.y / 0.5), yy = fract(w.y / 0.5);
          float col = floor(w.x / 0.19 + row * 3.7);
          vec2 key = vec2(col, row) + r * 50.0;
          vec3 hue = 0.28 + 0.72 * fract(nlHash(key) * vec3(7.0, 11.0, 5.0));
          float item = step(yy, 0.38 + 0.48 * nlHash(key + 9.0)) * step(row, 3.5) * step(0.08, yy);
          c = tint * mix(vec3(0.40), hue * 0.72, item);
          c *= t == far.z ? 1.0 : 0.72;
          c *= 0.55 + 0.45 * step(0.08, yy);
        }
        float tp = (1.2 + r * 1.4) / dir.z;
        vec3 m = o + dir * tp;
        float mx = m.x - size.x * (0.2 + 0.6 * nlHash(id + 7.0));
        float who = step(abs(mx), 0.23 - 0.10 * smoothstep(1.15, 1.42, m.y)) * step(m.y, 1.42) + step(length(vec2(mx, m.y - 1.58)), 0.115);
        if (who > 0.5 && tp < t && fract(r * 13.0) > 0.35) c *= 0.14;
        return c;
      }`,
    surface: /* glsl */ `
      wGlow = vec3(0.0);
      wPud = wDamp = 0.0;
      wLean = vec2(0.0);
      float st = vFac.z;
      vec2 uv = vFac.xy;
      float seed = vFac.w;
      float dist = length(vNlP - cameraPosition);
      highp float along = uS - vNlP.z, slow = uSlow - vNlP.z;
      // The ground of open country is measured across the whole world, not along one face.
      if (${is(FAC.TURF)}) uv = vec2(vNlP.x, along) * 0.25;
      // Taken here, because a rate of change inside a branch forces the card to run every branch.
      vec2 uvx = dFdx(uv), uvy = dFdy(uv);
      vec4 wide_ = vec4(dFdx(vec2(vNlP.x, along)), dFdy(vec2(vNlP.x, along))) / 1.2;
      vec2 fw = max(abs(uvx) + abs(uvy), vec2(0.0001));
      // The line of sight in the wall's own axes: along it, up, and into the building.
      vec3 axis = abs(vFacN.x) > 0.5 ? vec3(0.0, 0.0, -sign(vFacN.x)) : vec3(sign(vFacN.z), 0.0, 0.0);
      vec3 dir = normalize(vec3(vNlP.x, vNlP.y * uFlip, vNlP.z) - vec3(cameraPosition.x, cameraPosition.y * uFlip, cameraPosition.z));
      vec3 local = vec3(dot(dir, axis), dir.y, max(-dot(dir, vFacN), 0.02));
      wSnowTop = uSnow * step(nlDeep(vNlP), 0.0) * smoothstep(0.55, 0.9, vFacN.y + (st > 18.5 && st < 19.5 ? 0.42 : 0.0)) * (st < 11.5 || st > 16.5 ? 1.0 : 0.0) * (st > 3.5 && st < 4.5 ? 0.0 : 1.0);
      if (${is(FAC.OFFICE)} || ${is(FAC.FLATS)} || ${is(FAC.TOWER)}) {
        vec2 cell = ${is(FAC.OFFICE)} ? vec2(3.0, 3.7) : (${is(FAC.TOWER)} ? vec2(1.7, 3.9) : vec2(3.6, 3.15));
        vec4 win = ${is(FAC.OFFICE)} ? vec4(0.05, 0.95, 0.24, 0.90) : (${is(FAC.TOWER)} ? vec4(0.03, 0.97, 0.05, 0.96) : vec4(0.26, 0.74, 0.27, 0.80));
        vec2 g = uv / cell;
        vec2 id = floor(g), fr = fract(g);
        vec2 w = fw / cell;
        vec2 e0 = clamp((fr - win.xz) / w + 0.5, 0.0, 1.0) * clamp((win.yw - fr) / w + 0.5, 0.0, 1.0);
        float area = (win.y - win.x) * (win.w - win.z);
        float blur = smoothstep(0.25, 0.75, max(w.x, w.y));
        float glass = mix(e0.x * e0.y, area, blur);
        // Weathered wall: broad stains, fine grain, and a line at each floor.
        float grime = nlNoise(uv * vec2(0.35, 0.09) + seed * 9.0);
        // Old brick or plaster, with its own relief.
        bool bricks = ${is(FAC.FLATS)} && seed >= 0.5;
        vec2 cut = bricks ? vec2(1.0 / 1.8) : vec2(1.0 / 3.0);
        vec3 skin = bricks ? textureGrad(uBrick, uv * cut, uvx * cut, uvy * cut).rgb : textureGrad(uConcrete, uv * cut, uvx * cut, uvy * cut).rgb;
        wLean = (skin.rg * 2.0 - 1.0) * (bricks ? 1.0 : 1.6);
        diffuseColor.rgb *= (0.70 + 0.46 * grime) * 2.0 * skin.b;
        // Rain washes soot down from the sills and the roof edge.
        diffuseColor.rgb *= 1.0 - 0.34 * smoothstep(0.52, 0.80, nlNoise(vec2(uv.x * 2.6, uv.y * 0.16) + seed * 5.0));
        diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.05, 0.0, abs(fr.y - 0.06)) * (1.0 - blur);
        if (${is(FAC.FLATS)}) {
          // Balconies on some columns.
          float bal = step(0.66, nlHash(vec2(id.x, seed * 31.0)));
          float rail = bal * step(fr.y, 0.24) * step(0.10, fr.x) * step(fr.x, 0.90);
          float bars = max(step(abs(fract(uv.x * 6.0) - 0.5), 0.13), step(0.205, fr.y));
          vec3 balcony = mix(diffuseColor.rgb * 0.38, vec3(0.055, 0.06, 0.065), bars * exp(-dist * 0.018));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(balcony, vec3(0.30), step(fr.y, 0.035)), rail * (1.0 - blur) * 0.92);
          glass *= 1.0 - rail;
        }
        float r = nlHash(id + seed * 57.0);
        float floorOn = step(0.78, nlHash(vec2(id.y, seed * 91.0)));
        float rate = ${is(FAC.FLATS)} ? 0.25 : mix(0.13, 0.66, floorOn);
        float lit = step(1.0 - rate, r);
        vec3 inside = vec3(0.30, 0.22, 0.14);
        if (dist < 190.0 && lit > 0.5) {
          vec2 q = clamp((fr - win.xz) / (win.yw - win.xz), 0.0, 1.0);
          inside = mix(room(q, local, id, seed, cell * (win.yw - win.xz)), inside, smoothstep(120.0, 190.0, dist));
        }
        inside *= 0.7 + 0.9 * nlHash(id * 3.1 + seed);
        // Reveal: the top and one side of each opening sit in shadow.
        float reveal = 1.0 - 0.55 * smoothstep(0.10, 0.0, win.w - fr.y) * (1.0 - blur);
        // Mullions down the middle of wide panes.
        float mull = ${is(FAC.TOWER)} ? 0.0 : step(abs(fr.x - 0.5), 0.018) * (1.0 - blur);
        glass *= 1.0 - mull;
        vec3 pane = mix(vec3(0.20, 0.26, 0.31), vec3(0.34, 0.33, 0.30), seed) * (0.75 + 0.5 * r);
        // Behind the glass: blinds let down as far as somebody liked, or curtains drawn to the sides.
        vec2 at = (fr - win.xz) / (win.yw - win.xz);
        float r3 = nlHash(id * 1.3 + seed * 17.0 + 2.0);
        float cloth = ${is(FAC.TOWER)} ? 0.0 : r3 < 0.55 ? step(1.0 - r3 * 1.5, at.y) * step(0.12, r3) : r3 < 0.80 ? step(0.60, abs(at.x - 0.5) * 2.0) : 0.0;
        cloth = mix(cloth, 0.3, blur);
        vec3 linen = mix(vec3(0.46, 0.43, 0.37), vec3(0.30, 0.32, 0.34), step(0.5, fract(r * 7.0))) * (0.84 + 0.16 * sin((r3 < 0.55 ? at.y * 90.0 : at.x * 60.0)) * exp(-dist * 0.05));
        pane = mix(pane, linen, cloth);
        // The frame round each pane, in white or dark paint.
        vec2 rim = vec2(0.055) / (cell * (win.yw - win.xz));
        float frame = ${is(FAC.FLATS)} ? (1.0 - step(rim.x, at.x) * step(at.x, 1.0 - rim.x) * step(rim.y, at.y) * step(at.y, 1.0 - rim.y)) * (1.0 - blur) : 0.0;
        pane = mix(pane, fract(seed * 9.0) > 0.4 ? vec3(0.50, 0.49, 0.46) : vec3(0.06, 0.055, 0.05), frame);
        diffuseColor.rgb = mix(diffuseColor.rgb, pane * reveal, glass);
        roughnessFactor = mix(0.92, mix(0.07 + 0.10 * r, 0.6, frame), glass);
        metalnessFactor = glass * mix(0.88, 0.22, max(cloth, frame));
        wLean *= 1.0 - glass;
        wGlow += inside * glass * reveal * mix(lit, rate, blur) * uNight * 1.15;
      } else if (${is(FAC.SHED)}) {
        // The seed also says what the steel is: 0 a factory wall, 2 a freight container, 4 a roller door, 6 welded plates, 8 a tin roof.
        float sort = floor(seed * 0.5), sd = seed - sort * 2.0;
        float fade = exp(-dist * 0.022);
        float bays = sort < 0.5 ? 2.6 : sort < 1.5 ? 3.6 : sort > 3.5 ? 3.1 : 0.0;
        float rib = smoothstep(0.30, 0.55, abs(fract(uv.x * bays) - 0.5) * 2.0);
        // Rust and soot run down from the top edge in thin streaks.
        float run = nlNoise(vec2(uv.x * 2.3, uv.y * 0.10) + sd * 70.0) * 0.55 + nlNoise(vec2(uv.x * 7.0, uv.y * 0.22) + sd * 30.0) * 0.45;
        float stain = smoothstep(0.52, 0.80, run);
        vec3 rust = vec3(0.15, 0.065, 0.03);
        diffuseColor.rgb *= mix(1.0, 0.74 + 0.40 * rib, fade * step(0.5, bays));
        diffuseColor.rgb *= 0.78 + 0.36 * nlNoise(uv * vec2(0.5, 0.16) + sd * 9.0);
        roughnessFactor = 0.55;
        metalnessFactor = 0.3;
        if (sort < 0.5) {
          // Sheets overlap every few metres, a concrete foot, and a band of old glass high up.
          vec2 cut = abs(vec2(fract(uv.x / 6.0) - 0.5, fract(uv.y / 3.1) - 0.5)) * vec2(6.0, 3.1);
          diffuseColor.rgb *= 1.0 - 0.28 * fade * max(step(2.93, cut.x), step(1.50, cut.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, rust, stain * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.21, 0.20, 0.19) * (0.7 + 0.5 * run), step(uv.y, 1.15));
          vec2 pane = vec2(uv.x / 1.25, (uv.y - 5.25) / 0.62);
          vec2 pw = fw / vec2(1.25, 0.62), pf = fract(pane), id = floor(pane);
          float glass = step(0.0, pane.y) * step(pane.y, 2.0) * step(0.18, abs(fract(uv.x / 12.0) - 0.5) * 2.0);
          vec2 e0 = clamp((pf - 0.05) / pw + 0.5, 0.0, 1.0) * clamp((0.95 - pf) / pw + 0.5, 0.0, 1.0);
          glass *= mix(e0.x * e0.y, 0.8, smoothstep(0.3, 0.8, max(pw.x, pw.y)));
          float r = nlHash(id + sd * 57.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.25, 0.26) * (0.6 + 0.6 * r), glass);
          roughnessFactor = mix(roughnessFactor, 0.16 + 0.3 * r, glass);
          metalnessFactor = mix(metalnessFactor, 0.6, glass);
          wGlow += vec3(1.0, 0.72, 0.40) * glass * (0.10 + 0.55 * step(0.45, r)) * uNight;
        } else if (sort < 1.5) {
          bool side = abs(vFacN.x) > 0.5;
          float L = side ? 12.2 : 2.44;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.25 + 0.02, smoothstep(0.9, 2.5, uv.y));
          if (side) {
            // One of the brands from the billboards, as white paint on the steel.
            vec2 at = vec2((uv.x - 1.2) / 2.9, (uv.y - 0.2) / 2.16);
            if (at.x > 0.02 && at.x < 0.98 && at.y > 0.02 && at.y < 0.98 && sd > 0.3) {
              float n = floor(nlHash(vec2(sd * 91.0, 3.0)) * 8.0);
              vec2 k2 = vec2(0.25 / 2.9, 0.2 / 2.16), o2 = vec2(mod(n, 4.0) * 0.25, 0.6 - floor(n / 4.0) * 0.2);
              vec3 board = textureLod(uAtlas, o2 + vec2(0.006, 0.006), 0.0).rgb;
              vec3 off = abs(textureGrad(uAtlas, o2 + at * vec2(0.25, 0.2), uvx * k2, uvy * k2).rgb - board);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60), smoothstep(0.10, 0.35, max(off.r, max(off.g, off.b))) * 0.85);
            }
          } else {
            // Doors: a gap in the middle and four locking bars.
            float bar = min(min(abs(uv.x - 0.38), abs(uv.x - 0.86)), min(abs(uv.x - 1.58), abs(uv.x - 2.06)));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34), step(bar, 0.03));
            diffuseColor.rgb *= 1.0 - 0.75 * step(abs(uv.x - 1.22), 0.025);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, rust, stain * 0.42);
          float edge = min(min(uv.x, L - uv.x), min(uv.y, 2.56 - uv.y));
          diffuseColor.rgb *= 1.0 - 0.55 * step(edge, 0.13) * step(abs(vFacN.y), 0.5);
        } else if (sort < 2.5) {
          diffuseColor.rgb *= 0.70 + 0.45 * abs(fract(uv.y * 5.5) - 0.5) * 2.0;
          diffuseColor.rgb = mix(diffuseColor.rgb, rust, stain * 0.3);
        } else if (sort > 3.5) {
          // Old paint has no shine left.
          diffuseColor.rgb = mix(diffuseColor.rgb, rust * 1.6, stain * 0.5);
          diffuseColor.rgb *= 1.0 - 0.3 * fade * step(0.985, fract(uv.y / 2.4));
          roughnessFactor = 0.88;
          metalnessFactor = 0.0;
        } else {
          // Weld lines, and streaks under the rim.
          float weld = max(step(0.985, fract(uv.y / 2.2)), step(0.994, fract(uv.x / 2.9 + 0.5 * floor(uv.y / 2.2))));
          diffuseColor.rgb *= 1.0 - 0.25 * weld * fade;
          diffuseColor.rgb = mix(diffuseColor.rgb, rust, stain * 0.38);
        }
      } else if (${is(FAC.SIGN)}) {
        vec3 t = textureGrad(uAtlas, uv, uvx, uvy).rgb;
        diffuseColor.rgb = t * 0.8;
        roughnessFactor = 0.6;
        wGlow += t * (seed * mix(0.30, 1.0, uNight));
      } else if (${is(FAC.SHOP)}) {
        vec2 cell = vec2(5.2, 4.2);
        vec2 g = vec2(uv.x / cell.x, uv.y / cell.y);
        vec2 id = vec2(floor(g.x), 0.0), fr = vec2(fract(g.x), g.y);
        float r = nlHash(id + seed * 41.0);
        vec2 px = fw / cell;
        vec2 e0 = clamp((fr - vec2(0.05, 0.09)) / px + 0.5, 0.0, 1.0) * clamp((vec2(0.95, 0.70) - fr) / px + 0.5, 0.0, 1.0);
        float pane = e0.x * e0.y;
        float open = step(0.24, r);
        float shutter = (1.0 - open) * pane;
        // Door frame and glazing bars.
        float bars = max(step(abs(fr.x - 0.34), 0.008), step(abs(fr.x - 0.60), 0.008)) + step(abs(fr.y - 0.56), 0.008) * step(0.34, fr.x) * step(fr.x, 0.60);
        float glass = pane * open * (1.0 - min(bars, 1.0) * smoothstep(90.0, 30.0, dist));
        diffuseColor.rgb = mix(diffuseColor.rgb * 0.8, vec3(0.05), glass);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.26) * (0.55 + 0.6 * abs(fract(uv.y * 7.0) - 0.5) * 2.0), shutter);
        roughnessFactor = mix(0.85, 0.08, glass);
        metalnessFactor = 0.0;
        if (glass > 0.01) {
          vec3 mean = (r > 0.72 ? vec3(0.80, 0.92, 1.0) : (r > 0.46 ? vec3(1.0, 0.90, 0.74) : vec3(1.0, 0.74, 0.46))) * 0.40;
          vec2 q = clamp((fr - vec2(0.05, 0.09)) / vec2(0.90, 0.61), 0.0, 1.0);
          vec3 in_ = dist < 130.0 ? mix(shop(q, local, id, r), mean, smoothstep(60.0, 130.0, dist)) : mean;
          wGlow += in_ * glass * mix(0.16, 0.92, uNight);
        }
        // Fascia board: a plain colour with the name of the shop on it, lit from above.
        float fascia = step(0.74, fr.y) * step(fr.y, 0.96);
        if (fascia > 0.5) {
          float k = floor(nlHash(id + seed * 13.0) * 6.0);
          vec3 board = k < 1.0 ? vec3(0.045, 0.05, 0.06) : k < 2.0 ? vec3(0.20, 0.03, 0.03) : k < 3.0 ? vec3(0.03, 0.09, 0.07) : k < 4.0 ? vec3(0.03, 0.05, 0.13) : k < 5.0 ? vec3(0.42, 0.38, 0.31) : vec3(0.13, 0.08, 0.045);
          vec2 at = vec2((fr.x - 0.5) * cell.x / 2.3 + 0.5, (fr.y - 0.74) / 0.22);
          float n = floor(nlHash(id + seed * 23.0) * 16.0);
          if (at.x > 0.03 && at.x < 0.97 && r > 0.1) {
            vec2 tile = vec2(mod(n, 4.0) * 0.25, 0.3 - floor(n / 4.0) * 0.1) + at * vec2(0.25, 0.1);
            vec2 k2 = vec2(0.25 / 2.3, 0.1 / (0.22 * cell.y));
            vec3 name = textureGrad(uAtlas, tile, uvx * k2, uvy * k2).rgb;
            float ink = smoothstep(0.08, 0.35, max(name.r, max(name.g, name.b)));
            board = mix(board, mix(name, vec3(0.92), 0.35), ink);
            wGlow += name * ink * uNight * 0.9 * open;
          }
          diffuseColor.rgb = board;
          wGlow += board * uNight * 0.22 * open;
          roughnessFactor = 0.6;
        }
      } else if (${is(FAC.BEACON)}) {
        wGlow += diffuseColor.rgb * 6.0 * uNight * (0.35 + 0.65 * step(0.5, fract(uTime * 0.55 + seed)));
      } else if (${is(FAC.GROUND)}) {
        float n = nlNoise(vec2(vNlP.x, slow) * 0.346667) * 0.6 + nlNoise(vec2(vNlP.x, along) * 2.56) * 0.4;
        diffuseColor.rgb *= 0.6 + 0.8 * n;
        // Water stands in the dips of paved ground. Soil drinks it.
        wPud = seed * smoothstep(0.46, 0.55, n);
        wDamp = seed * uWet * (1.0 - uSnow);
        // Close up: stones in the asphalt, or lumps in the snow and the ruts of whoever drove here.
        float closeUp = smoothstep(34.0, 6.0, dist);
        float stones = textureGrad(uAsphalt, vec2(vNlP.x, along) / 1.2, wide_.xy, wide_.zw).b;
        float lumps = nlNoise(vec2(vNlP.x * 1.9, along * 1.92)) * 0.55 + stones * 0.2 * closeUp + n * 0.35;
        float rut = seed * smoothstep(0.30, 0.10, abs(abs(abs(vNlP.x) - 11.4) - 0.8) + (lumps - 0.5) * 0.12) * step(abs(vNlP.x), 15.5);
        vec3 snow = vec3(0.72, 0.76, 0.82) * (0.74 + 0.36 * lumps);
        snow = mix(snow, vec3(0.40, 0.42, 0.45) * (0.7 + 0.5 * stones), rut * 0.75);
        diffuseColor.rgb *= 1.0 + (stones - 0.5) * 0.7 * closeUp;
        wSnowTop = 0.0;
        diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.55 - 0.18 * wPud, uWet), snow, uSnow * 0.94);
        roughnessFactor = mix(0.95, 0.40, wDamp * (0.4 + 0.6 * wPud));
      } else if (${is(FAC.WATER)}) {
        roughnessFactor = 0.16;
        metalnessFactor = 0.75;
        // seed 0 is still, 1 a mountain river: green, and white where it breaks.
        float run = seed * smoothstep(0.60, 0.80, nlNoise(vec2(vNlP.x * 0.55, along * 0.2133333 + uTime * 0.9)) * 0.55 + nlNoise(vec2(vNlP.x * 2.1, along * 0.64 + uTime * 2.6)) * 0.45);
        metalnessFactor *= 1.0 - 0.85 * seed;
        diffuseColor.rgb = mix(mix(vec3(0.10, 0.14, 0.18), diffuseColor.rgb * 0.8, seed), vec3(0.72, 0.80, 0.80), run);
        roughnessFactor = mix(roughnessFactor, 0.7, run);
      } else if (${is(FAC.METAL)}) {
        roughnessFactor = 0.5;
        metalnessFactor = 0.7;
      } else if (${is(FAC.LAMP)}) {
        wGlow += diffuseColor.rgb * mix(0.03, 1.0, uNight) * seed;
      } else if (${is(FAC.CONCRETE)}) {
        // A seed over 2 means kerb stones painted in black and yellow.
        if (seed > 1.99) diffuseColor.rgb = mix(vec3(0.05), vec3(0.62, 0.42, 0.04), mix(step(0.5, fract(uv.x)), 0.5, smoothstep(0.25, 0.8, fw.x)));
        float n = nlNoise(vec2(uv.x * 0.7, uv.y * 0.22) + seed) * 0.6 + 0.2;
        vec3 skin = textureGrad(uConcrete, uv / 1.5 + seed * 3.0, uvx / 1.5, uvy / 1.5).rgb;
        wLean = (skin.rg * 2.0 - 1.0) * 2.2 * step(abs(vFacN.y), 0.5);
        diffuseColor.rgb *= (0.66 + 0.56 * n) * (3.4 * skin.b - 0.7);
        // Rain streaks run down from every joint.
        diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.55, 0.8, nlNoise(vec2(uv.x * 3.0, uv.y * 0.2) + seed * 3.0));
        diffuseColor.rgb *= mix(1.0, 0.68, uWet);
        roughnessFactor = mix(0.95, 0.45, uWet);
      } else if (${is(FAC.TUBE)}) {
        wGlow += diffuseColor.rgb * seed;
        diffuseColor.rgb *= 0.5;
      } else if (${is(FAC.FLASH)}) {
        // Drivers must see these by day as well.
        wGlow += diffuseColor.rgb * mix(9.0, 6.0, uNight) * (0.04 + 0.96 * step(fract(uTime * 1.15 - seed), 0.42));
      } else if (${is(FAC.TURF)}) {
        // Grass and bare earth, each at two sizes, so that neither shows its repeat.
        vec2 wide = vec2(vNlP.x, along) * 0.04;
        float patches = nlNoise(vec2(vNlP.x * 0.21, along * 0.2133333)) * 0.6 + nlNoise(vec2(vNlP.x * 0.9, along * 0.8533333)) * 0.4;
        vec3 grass = textureGrad(uTurf, uv, uvx, uvy).rgb, earth = textureGrad(uSoil, uv, uvx, uvy).rgb;
        float bulk = dot(textureGrad(uTurf, wide.yx, uvx.yx * 0.16, uvy.yx * 0.16).rgb, vec3(1.4));
        // Tufts reach into the bare spots.
        float bare = smoothstep(0.42, 0.58, seed + (patches - 0.5) * 0.9 * (1.0 - abs(seed * 2.0 - 1.0)) - (grass.g - 0.25) * 0.5);
        diffuseColor.rgb = mix(mix(vec3(dot(grass, vec3(0.35, 0.5, 0.15))), grass, 0.62) * diffuseColor.rgb * vec3(2.5, 2.45, 2.7), earth * mix(vec3(0.42), diffuseColor.rgb, 0.6) * 2.5, bare) * (0.55 + 0.75 * bulk) * (0.8 + 0.4 * patches);
        diffuseColor.rgb *= mix(1.0, 0.62, uWet);
        // Deep below the road the woods stand so close that hardly any snow shows between them.
        float woods = uSnow * smoothstep(0.16, 0.30, bulk * 0.45 + patches * 0.55 - 0.05) * max(smoothstep(-32.0, -58.0, vNlP.y), smoothstep(80.0, 130.0, abs(vNlP.x)) * smoothstep(8.0, -4.0, vNlP.y));
        if (woods > 0.01) {
          // Seen from afar: rows of crowns, dark below and dusted white on top.
          float crowns = nlNoise(vec2(vNlP.x * 0.34, along * 0.32)) * 0.55 + nlNoise(vec2(vNlP.x * 0.95, along * 0.9066667)) * 0.45;
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.006, 0.012, 0.010), vec3(0.075, 0.092, 0.105), smoothstep(0.44, 0.86, crowns)), woods);
          wSnowTop *= 1.0 - woods;
        }
        roughnessFactor = 0.96;
      } else if (${is(FAC.ROCK)}) {
        vec2 q = uv * 0.125;
        vec3 c = textureGrad(uRock, q, uvx * 0.125, uvy * 0.125).rgb;
        float big = nlNoise(uv * vec2(0.12, 0.17) + 3.0) * 0.6 + nlNoise(uv * 0.55) * 0.4;
        diffuseColor.rgb *= c * 3.0 * (0.62 + 0.76 * big);
        // Moss and grass hold on to the ledges.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.135, 0.045) * (0.5 + 2.2 * c.g), smoothstep(0.30, 0.62, vFacN.y + (big - 0.5) * 0.7) * (1.0 - uSnow));
        diffuseColor.rgb *= mix(1.0, 0.58, uWet);
        roughnessFactor = mix(0.92, 0.42, uWet);
      } else if (${is(FAC.STONES)}) {
        diffuseColor.rgb *= textureGrad(uStones, uv * 0.4, uvx * 0.4, uvy * 0.4).rgb * 3.1 * (0.7 + 0.5 * nlNoise(uv * vec2(0.4, 0.8)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.10, 0.04), 0.55 * smoothstep(0.55, 0.85, nlNoise(uv * vec2(0.6, 1.3) + 9.0)));
        diffuseColor.rgb *= mix(1.0, 0.6, uWet);
        roughnessFactor = mix(0.95, 0.5, uWet);
      } else if (${is(FAC.LATTICE)}) {
        // Pinjrakari: thin laths of walnut laid into stars, with the dark of the room behind.
        vec2 q = uv / 0.34, lathe = fw / 0.34;
        vec2 a = abs(fract(q) - 0.5), b = abs(fract(vec2(q.x + q.y, q.x - q.y)) - 0.5), c = abs(fract(q * 0.25) - 0.5);
        float soft = max(lathe.x, lathe.y);
        float lath = max(smoothstep(0.07 + soft, 0.07, 0.5 - max(a.x, a.y)), smoothstep(0.08 + soft, 0.08, 0.5 - max(b.x, b.y)));
        lath = mix(max(lath, smoothstep(0.035 + soft * 0.25, 0.035, 0.5 - max(c.x, c.y))), 0.55, smoothstep(0.35, 0.9, soft));
        diffuseColor.rgb = mix(vec3(0.018, 0.014, 0.012), diffuseColor.rgb * (0.7 + 0.6 * nlNoise(uv * vec2(3.0, 14.0))), lath);
        wGlow += vec3(1.0, 0.62, 0.30) * (1.0 - lath) * 0.22 * uNight;
        roughnessFactor = 0.8;
      } else if (${is(FAC.TILE)}) {
        vec2 q = uv / vec2(1.25, 0.82), qf = abs(fract(q) - 0.5), qw = fw / vec2(1.25, 0.82);
        float joint = max(smoothstep(0.485 - qw.x, 0.5, qf.x), smoothstep(0.475 - qw.y, 0.5, qf.y)) * exp(-dist * 0.03);
        // Soot settles low, where the tyres throw it, and runs down from the lamps.
        float soot = nlNoise(vec2(uv.x * 0.9 + seed * 40.0, uv.y * 0.35)) * 0.6 + nlNoise(uv * 3.0 + seed * 9.0) * 0.4;
        diffuseColor.rgb *= (0.70 + 0.42 * soot) * (0.55 + 0.45 * smoothstep(0.0, 1.5, uv.y + soot * 0.6)) * (1.0 - 0.45 * joint);
        diffuseColor.rgb *= 0.95 + 0.1 * nlHash(floor(q) + seed * 7.0);
        roughnessFactor = 0.34 + 0.3 * soot;
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.80, 0.86), wSnowTop * 0.92);
      roughnessFactor = mix(roughnessFactor, 0.95, wSnowTop);`,
    normal: /* glsl */ `
      if (${is(FAC.WATER)}) {
        highp vec2 p = vec2(vNlP.x, uSlow - vNlP.z);
        vec2 rip = vec2(nlNoise(p * 0.6 + uTime * 0.8), nlNoise(p * 0.546667 - uTime * 0.7 + 8.0)) - 0.5;
        normal = normalize(normal + (viewMatrix * vec4(rip.x * 0.22, 0.0, rip.y * 0.22, 0.0)).xyz);
      } else normal = normalize(normal + (viewMatrix * vec4(axis * wLean.x + vec3(0.0, wLean.y * uFlip, 0.0), 0.0)).xyz);`,
    emissive: /* glsl */ `
      totalEmissiveRadiance += wGlow * uPulse;
      if (uRefl > 0.0 && wDamp > 0.02 && dist < 110.0) {
        float up = clamp((cameraPosition.y - vNlP.y) / dist, 0.0, 1.0);
        float amount = uRefl * wDamp * (0.02 + 0.98 * pow(1.0 - up, 5.0)) * mix(0.42, 0.92, wPud) * smoothstep(110.0, 70.0, dist);
        totalEmissiveRadiance += nlMirror(vec2(vNlP.x, along), dist, uWet * mix(0.5, 1.0, wPud), wPud) * amount;
        diffuseColor.rgb *= 1.0 - amount * 0.7;
      }`,
  });
  mat.shadowSide = DoubleSide;
  return mat;
};

/** Trees, scrub and hills. Kept apart because their pixels may be thrown away. */
export const leafMaterial = (): MeshStandardMaterial => {
  const mat = bendable(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }), {
    key: 'leaf',
    lamps: 'wall',
    flat: true,
    vertexPars: `${PLANT_PARS} uniform float uTime;`,
    vertexColor: 'vFac = aFac; vFacN = normal;',
    vertexMove: /* glsl */ `
      if (${isPlant}) {
        // Out from the axis, square to the line of sight, and a little to and fro in the wind.
        float sway = sin(uTime * 1.7 + position.x * 0.7 + position.z * 0.3) * 0.012 * aFac.z * step(3.0, aFac.z);
        nlAdd = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0])) * (normal.x / normal.z * 10.0 + sway);
        nlFree = true;
        nlFoot = position.y - aFac.z;
        transformedNormal = (viewMatrix * vec4(viewMatrix[0][2] * 0.6, 0.6 * uFlip, viewMatrix[2][2] * 0.6, 0.0)).xyz;
      }`,
    fragmentPars: `centroid varying vec4 vFac; varying vec3 vFacN; uniform sampler2D uShape; ${LEAF_PARS}`,
    surface: /* glsl */ `
      float dist = length(vNlP - cameraPosition);
      ${leafCut}
      bool plant = lk > ${f(LEAF.PLANT - 0.5)};
      vec3 facing = vec3(0.0, 0.5, 1.0);
      float up = vFacN.y;
      if (plant) {
        vec3 k = textureLod(uShape, vFac.xy, max(lod - 1.0, 0.0)).rgb;
        float kind = lk - ${f(LEAF.PLANT)};
        facing = vec3((k.r * 2.0 - 1.0) * (kind >= 0.99 ? -1.0 : 1.0), k.g * 2.0 - 1.0, k.b);
        up = facing.y;
        // Dark needles take in more light than a flat picture of them does.
        diffuseColor.rgb *= leaf.rgb * mix(1.55, 0.95, smoothstep(0.02, 0.16, leaf.g));
        // Bark, told from leaves by its red, stays dark. Apples are redder still.
        diffuseColor.rgb *= mix(1.0, 0.5, smoothstep(1.24, 1.42, leaf.r / max(leaf.g, 0.004)) * smoothstep(3.6, 2.6, leaf.r / max(leaf.g, 0.004)));
        // Lime and red earth on the foot of the trunk.
        if (fract(kind) > 0.4 && vFac.z < 1.5) diffuseColor.rgb = (vFac.z > 1.12 || vFac.z < 0.4 ? vec3(0.36, 0.075, 0.04) : vec3(0.62, 0.60, 0.55)) * (0.7 + 0.5 * nlNoise(vFac.xy * vec2(900.0, 700.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.79, 0.86), uSnow * smoothstep(-0.38, 0.20, up + (k.b - 0.6) * 0.8) * 0.94);
        diffuseColor.rgb *= mix(1.0, 0.72, uWet);
      } else {
        float n;
        if (lk >= ${f(LEAF.NEEDLE)}) {
          // Branches run down and out, with darker gaps between them.
          n = 0.35 + 0.65 * abs(fract(vFac.x * 5.5 + vFac.y * 1.6 + lk * 3.0) - 0.5) * 2.0;
          n *= 0.7 + 0.6 * nlNoise(vec2(vFac.x * 9.0, vFac.y * 14.0) + lk * 20.0);
        } else {
          n = nlNoise(vec2(vNlP.x * 5.0 + vNlP.y * 3.1, vNlP.y * 4.2 - (uS - vNlP.z) * 5.12));
        }
        diffuseColor.rgb *= 0.5 + 0.9 * n;
        // Snow lies on the branches. The gaps between them stay dark.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.61, 0.68), uSnow * smoothstep(0.05, 0.6, up) * (0.12 + 0.86 * mix(smoothstep(0.42, 0.78, n), 0.55, smoothstep(45.0, 150.0, dist))));
      }`,
    normal: /* glsl */ `
      if (plant) normal = normalize(vec3(facing.x, 0.0, sqrt(max(1.0 - dot(facing.xy, facing.xy), 0.04))) + (viewMatrix * vec4(0.0, facing.y * uFlip, 0.0, 0.0)).xyz);`,
    emissive: /* glsl */ `
      if (lk < 0.5) {
        // Ragged silhouettes: thin the edge of each clump.
        float edge = abs(dot(normal, normalize(vViewPosition)));
        float r = nlNoise(vec2(vNlP.x * 9.0 + vNlP.y * 7.0, (vNlP.z - uS) * 8.96 - vNlP.y * 6.0));
        if (edge < 0.62 * r * smoothstep(90.0, 30.0, dist)) discard;
      }`,
    lit: /* glsl */ `
      if (plant) {
        reflectedLight.indirectDiffuse *= 0.72 + 0.42 * facing.y;
        // A crown is no mirror, not even against a low sun.
        reflectedLight.directSpecular *= 0.12;
        #if NUM_DIR_LIGHTS > 0
        // Leaves with the sun behind them glow, most where the crown is thin.
        reflectedLight.directDiffuse += nlSun * nlBody * vec3(1.25, 1.20, 0.55) * (0.31831 * nlOpen * facing.z * (0.16 + 0.55 * max(-nlNl, 0.0)) * (1.0 - uSnow));
        #endif
      }`,
  });
  mat.shadowSide = DoubleSide;
  return mat;
};
