import { PART } from './CarBuilder';

/**
 * What can be seen through a car's windows: seats, headrests, the driver, and the light of the street
 * behind the far windows. Worked out for each pixel of glass from the line of sight, so it moves
 * against the car the way a real cabin does, and costs no extra shapes.
 */
export const CABIN = {
  vertexPars: `
    // Place on the car and line of sight, both as the car sees them. In w the edges of the windows.
    varying vec4 vCabP;
    varying vec4 vCabV;
    varying vec2 vCabS;`,
  /** Has to run before the glass gets its colour. */
  vertexColor: `
    vCabP = vCabV = vec4(0.0);
    vCabS = vec2(0.0);
    bool hasCabin = abs(aPart - ${PART.GLASS}.0) < 0.5 && vColor.r > 0.5;
    if (hasCabin) {
      vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
      w.xyz = nlBend(w.xyz);
      vCabP = vec4(position, vColor.r);
      vCabV = vec4((w.xyz - cameraPosition) * mat3(modelMatrix) * mat3(instanceMatrix), vColor.g);
      vCabS = vec2(mod(vColor.b, 100.0) - 10.0, step(100.0, vColor.b));
    }`,
  /** Has to run after it. Such a pane only mirrors: what lies behind it is added as light of its own. */
  vertexGlass: 'if (hasCabin) { vColor.rgb = vec3(0.080, 0.086, 0.092); vMat.y = 1.0; }',
  fragmentPars: `
    varying vec4 vCabP;
    varying vec4 vCabV;
    varying vec2 vCabS;
    uniform float uKerb;
    // How much of a line of sight an egg-shaped thing covers. soft is the width of its edge.
    float nlEgg(vec3 p, vec3 v, vec3 c, vec3 r, float soft) {
      p = (p - c) / r;
      v /= r;
      return smoothstep(1.0 + soft, 1.0 - soft, length(p - v * (dot(p, v) / dot(v, v))));
    }
    vec3 nlCabin() {
      vec3 p = vCabP.xyz, v = normalize(vCabV.xyz);
      float belt = vCabP.w, high = vCabV.w - belt, seat = vCabS.x;
      // Far away an edge is wider than what it belongs to.
      float soft = clamp(length(vCabV.xyz) * 0.012, 0.06, 0.8);
      v += vec3(lessThan(abs(v), vec3(0.0001))) * 0.0001;
      // Where this line leaves the car again: at a far side window, or at the front or rear screen.
      vec2 t = max((vec2(v.x > 0.0 ? 0.72 : -0.72, seat + (v.z > 0.0 ? 1.35 : -0.8)) - p.xz) / v.xz, 0.0);
      vec3 e = p + v * min(t.x, t.y);
      float y = (e.y - belt) / high, z = e.z - seat, s = soft * 0.25;
      float open = smoothstep(0.0, 0.05 + s, y) * smoothstep(1.0, 0.95 - s, y);
      open *= t.x < t.y
        ? smoothstep(0.03, 0.05 + s, abs(z - 0.06)) * smoothstep(-0.72, -0.62, z) * smoothstep(1.2, 1.1, z)
        : smoothstep(0.68, 0.6, abs(e.x));
      open *= 1.0 - vCabS.y * smoothstep(0.1, 0.2, z);
      float body = 0.0;
      for (int i = 0; i < 2; i++) {
        float x = i == 0 ? 0.36 : -0.36;
        body = max(body, nlEgg(p, v, vec3(x, belt - 0.16, seat), vec3(0.24, 0.24 + 0.30 * high, 0.09), soft * 0.4));
        body = max(body, nlEgg(p, v, vec3(x, belt + 0.53 * high, seat + 0.02), vec3(0.13, 0.075, 0.05), soft));
        body = max(body, nlEgg(p, v, vec3(x * 0.95, belt + 0.22 * high, seat + 0.98), vec3(0.13, 0.07, 0.05), soft) * (1.0 - vCabS.y));
      }
      // The driver sits on the side of the middle of the road.
      float x = -0.36 * uKerb;
      body = max(body, nlEgg(p, v, vec3(x, belt + 0.60 * high, seat - 0.15), vec3(0.082, 0.118, 0.10), soft));
      body = max(body, nlEgg(p, v, vec3(x, belt - 0.03, seat - 0.10), vec3(0.23, 0.13, 0.11), soft * 0.5));
      vec3 dim = vNlAmb * 0.04;
      vec3 d = normalize(vNlP - cameraPosition);
      vec3 street = mix(uAmbLow, uAmbTop, smoothstep(-0.3, 0.3, d.y)) * 0.31831;
      #ifdef USE_ENVMAP
      street += textureLod(envMap, envMapRotation * d, 2.0).rgb * envMapIntensity;
      #endif
      return mix(mix(dim * 0.7, street * 0.42, open), dim * vec3(1.05, 1.0, 0.95), body);
    }`,
  emissive: `
    if (vCabP.w > 0.5 && uFlip > 0.0) {
      float k = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      totalEmissiveRadiance += nlCabin() * (1.0 - k * k * k * k * k);
    }`,
};
