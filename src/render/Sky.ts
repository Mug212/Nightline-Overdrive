import {
  BackSide, BoxGeometry, DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3, type WebGLRenderer, type WebGLRenderTarget, Color,
} from 'three';
import { isHills, type Land } from '../config/places';
import type { Atmosphere } from './Atmosphere';
import { pictures } from './pictures';
import { OUT_PARS, output } from './output';
import { DRAW, world } from './uniforms';

const FRAG = /* glsl */ `
  ${OUT_PARS}
  uniform vec3 uTop, uLow, uGlow, uSun, uSunCol;
  uniform float uNight, uFlash, uCloud, uTime, uHeading, uMoon, uFlip, uSkyline, uHaze, uRange, uWhite;
  uniform sampler2D uNoise, uPeaks, uCloudSun, uCloudLee, uClosed;
  varying vec3 vDir;
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vn(vec2 p) { vec2 i = floor(p), f = p - i; return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r; }

  // One layer of distant towers: height per column, windows as a lit grid.
  vec4 skyline(float az, float y, float cols, float tall, float seed, vec3 body) {
    float u = az * cols;
    float id = floor(u), f = u - id;
    float r = h21(vec2(id, seed));
    float cluster = smoothstep(0.25, 0.8, vn(vec2(id * 0.11, seed + 3.0)));
    float top = tall * (0.18 + r * r * (0.35 + 1.0 * cluster));
    float gap = step(0.04 + 0.16 * h21(vec2(id, seed + 9.0)), f);
    if (y > top * gap || y < 0.0) return vec4(0.0);
    vec2 w = vec2(f * (5.0 + floor(r * 6.0)), y * 900.0 / (cols / 60.0));
    vec2 c = floor(w);
    vec2 g = abs(fract(w) - 0.5);
    float lit = step(0.62, h21(c + id * 17.0 + seed)) * step(g.x, 0.32) * step(g.y, 0.3);
    vec3 warm = mix(vec3(1.0, 0.62, 0.30), vec3(0.75, 0.85, 1.0), step(0.75, h21(vec2(id, 5.0))));
    vec3 col = body + warm * lit * uNight * 0.30;
    // Aviation light on the tallest.
    if (r > 0.8 && y > top - 0.0035 && abs(f - 0.5) < 0.12) col += vec3(1.2, 0.05, 0.03) * uNight * (0.4 + 0.6 * step(0.5, fract(uTime * 0.6 + r * 7.0)));
    return vec4(col, 1.0);
  }

  void main() {
    vec3 d = normalize(vDir);
    d.y *= uFlip;
    float c = cos(uHeading), s = sin(uHeading);
    vec3 q = vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c);
    float up = max(d.y, 0.0);
    vec3 col = mix(uLow, uTop, 1.0 - exp(-up * 4.2));
    float sd = max(dot(d, uSun), 0.0);
    float day = 1.0 - uNight;
    float clear = 1.0 - smoothstep(0.35, 0.95, uCloud);
    col += uGlow * (pow(sd, 6.0) * 0.55 + pow(sd, 48.0) * 1.4);
    // The disc needs a really open sky. Behind cloud it is only a brighter patch.
    col += uSunCol * day * clear * clear * clear * (smoothstep(0.99955, 0.9998, sd) * 40.0 + pow(sd, 900.0) * 3.0);

    // Real clouds, path-traced once for light from five sides. The sun of this hour mixes the five.
    float high = asin(clamp(d.y, 0.0, 1.0)) * 0.9549297;
    vec2 at = vec2(atan(q.x, -q.z) * 0.1591549 + 0.5 + uTime * 0.00006, high);
    float roof = smoothstep(1.0, 0.86, high);
    float closed = smoothstep(0.35, 0.80, uCloud);
    vec3 cc = vec3(0.0);
    float mask = 0.0;
    if (d.y > 0.0 && closed < 0.999) {
      vec3 a = textureLod(uCloudSun, at, 0.0).rgb, b = textureLod(uCloudLee, at, 0.0).rgb;
      a *= a;
      b *= b;
      vec3 sq = vec3(uSun.x * c - uSun.z * s, uSun.y, uSun.x * s + uSun.z * c);
      vec3 w = sq * sq;
      float beam = (sq.x > 0.0 ? a.r : b.r) * w.x + (sq.z < 0.0 ? a.g : b.g) * w.z + a.b * w.y;
      float even = (a.r + a.g + a.b + b.r + b.g) * 0.2;
      mask = b.b * roof;
      // Thin edges let the sun straight through.
      float rim = pow(sd, 24.0) * b.b * (1.0 - b.b) * 2.4;
      cc = uSunCol * day * (beam * 0.95 + rim) * 0.62 + mix(uTop, uLow, 0.65) * (even * 0.72 + b.b * 0.36);
      cc *= roof;
    }
    float n = 0.5;
    if (closed > 0.001 && d.y > 0.0) {
      // Under a closed sky there is only thick and thin.
      n = textureLod(uClosed, at * vec2(1.0, 0.94), 0.0).r;
      n = mix(0.6325, n, roof * smoothstep(0.0, 0.12, high));
      n *= n * 2.5;
      vec3 grey = mix(uLow * 1.04, mix(uTop, uLow, 0.45), smoothstep(0.0, 0.55, high)) * mix(1.0, n, 0.80);
      grey += uSunCol * day * pow(sd, 4.0) * 0.05 * n;
      cc = mix(cc, grey, closed);
      mask = mix(mask, 1.0, closed);
    }
    // Lightning lives inside the cloud, on one side of the sky.
    cc += mask * uFlash * vec3(0.7, 0.8, 1.1) * (0.25 + 1.6 * pow(max(dot(q, normalize(vec3(-0.5, 0.25, -0.8))), 0.0), 5.0)) * (0.2 + n * 0.7);

    // Behind closed cloud there are neither stars nor a moon to work out.
    if (uNight * clear > 0.004) {
      vec3 sp = floor(d * 190.0);
      float r = h21(sp.xy + sp.z * 31.7);
      vec3 sf = fract(d * 190.0) - 0.5;
      float star = step(0.9965, r) * smoothstep(0.35, 0.05, length(sf)) * smoothstep(0.05, 0.4, d.y);
      col += star * uNight * clear * (0.5 + 0.9 * h21(sp.yz)) * vec3(0.85, 0.92, 1.0);
      // The moon with its real phase.
      vec3 md = normalize(vec3(-0.30, 0.34, -0.88));
      vec3 mx = normalize(cross(vec3(0, 1, 0), md)), my = cross(md, mx);
      vec2 mp = vec2(dot(d, mx), dot(d, my)) / 0.020;
      float mr = length(mp);
      if (mr < 1.0 && dot(d, md) > 0.0) {
        float z = sqrt(1.0 - mr * mr);
        float a = (uMoon - 0.5) * 6.28318;
        float light = smoothstep(-0.05, 0.12, mp.x * sin(a) + z * cos(a));
        col += uNight * clear * smoothstep(1.0, 0.88, mr) * (light * 1.7 + 0.012) * vec3(1.0, 0.96, 0.88) * (0.78 + 0.22 * vn(mp * 3.0 + 7.0));
      }
      col += uNight * clear * 0.05 * exp(-mr * 0.35) * vec3(0.7, 0.8, 1.0);
    }
    col = col * (1.0 - mask) + cc;

    if (uSkyline > 0.5 && d.y < 0.13) {
      float az = atan(q.x, -q.z) / 6.28318;
      vec3 haze = uLow + uGlow * pow(sd, 6.0) * 0.5;
      vec4 far = skyline(az + 0.013, d.y + 0.004, 420.0, 0.075, 11.0, mix(haze * 0.72, haze, 0.35));
      col = mix(col, mix(far.rgb, haze, clamp(0.35 + uHaze, 0.0, 1.0)), far.a);
      vec4 near = skyline(az, d.y + 0.004, 250.0, 0.055, 47.0, haze * mix(0.42, 0.34, uNight));
      col = mix(col, mix(near.rgb, haze, clamp(0.12 + uHaze, 0.0, 1.0)), near.a);
    }
    if (uRange > 0.5 && d.y < 0.40 && d.y > -0.014) {
      // A real range, lit here: the picture only says which way each slope faces and what it is made of.
      float az = atan(q.x, -q.z);
      vec4 m = textureLod(uPeaks, vec2(az * 0.3183099, (asin(d.y) * 57.29578 + 0.8) / 24.0), 0.0);
      float there = smoothstep(0.10, 0.24, m.a);
      if (there > 0.0) {
        vec3 out_ = vec3(sin(az), 0.0, -cos(az)), across = vec3(cos(az), 0.0, sin(az));
        vec3 sq = vec3(uSun.x * c - uSun.z * s, uSun.y, uSun.x * s + uSun.z * c);
        vec2 n = vec2(m.r * 2.0 - 1.0, m.g);
        vec3 nn = normalize(across * n.x + vec3(0.0, n.y, 0.0) - out_ * sqrt(max(1.0 - dot(n, n), 0.0)));
        float grain = vn(vec2(az * 190.0, d.y * 260.0)) * 0.6 + vn(vec2(az * 520.0, d.y * 700.0)) * 0.4;
        float white = clamp(max(m.b * 2.0 - 1.0, 0.0) + uWhite * (0.35 + 0.5 * m.g), 0.0, 1.0);
        vec3 stone = mix(vec3(0.030, 0.052, 0.024), vec3(0.150, 0.130, 0.112), smoothstep(0.1, 0.9, m.b * 2.0 + (grain - 0.5) * 0.5)) * (0.55 + 0.9 * grain);
        vec3 body = mix(stone, vec3(0.74, 0.80, 0.90), smoothstep(0.15, 0.55, white + (grain - 0.5) * 0.25));
        float nl = max(dot(nn, sq), 0.0);
        vec3 light = mix(uTop, uLow, 0.45) * (0.75 + 0.35 * m.g) + uSunCol * day * nl * (0.15 + 0.85 * clear) * 0.62 + uNight * clear * vec3(0.018, 0.024, 0.036) * max(nn.y, 0.0);
        vec3 haze = mix(uLow, uTop, 0.12) + uGlow * pow(sd, 6.0) * 0.5;
        // Cloud hangs on the summits when the sky is closed.
        float veil = clamp(0.17 + (1.0 - smoothstep(0.28, 1.0, m.a)) * 0.24 + uHaze * 0.75 + smoothstep(0.55, 1.0, uCloud) * smoothstep(0.08, 0.24, d.y + (n.y - 0.5) * 0.02) * 0.8, 0.0, 1.0);
        col = mix(col, mix(body * light, haze, veil), there);
      }
    }
    // The horizon sinks into the same haze the road fades to.
    col = mix(col, uLow * mix(0.94, 0.85, uNight) + uGlow * pow(sd, 6.0), smoothstep(0.05 + uHaze * 0.35, -0.01, d.y));
    gl_FragColor = vec4(nlOut(col), 1.0);
  }`;

/** The dome, and the small scene that gets baked into reflections on paint and glass. */
export class Sky {
  readonly mesh: Mesh;
  private uniforms;
  private envScene = new Scene();
  private envSky: Mesh;
  private strips: Mesh[] = [];
  private walls: Mesh[] = [];
  private ground: Mesh;
  private pmrem: PMREMGenerator;
  private target: WebGLRenderTarget | null = null;
  /** Snow that never leaves the slopes round here, 0 to 1. */
  private high = 0;
  /** Heading when the reflections were baked. */
  private baked = 0;

  constructor(gl: WebGLRenderer, private air: Atmosphere) {
    this.uniforms = {
      ...output,
      uTop: { value: air.top }, uLow: { value: air.low }, uGlow: { value: air.glow }, uSun: { value: air.sunDir }, uSunCol: { value: air.sunCol },
      uNight: { value: 1 }, uFlash: world.uFlash, uNoise: world.uNoise, uCloud: { value: 1 }, uTime: world.uTime, uHeading: { value: 0 }, uMoon: { value: 0.3 },
      uFlip: world.uFlip, uSkyline: { value: 1 }, uRange: { value: 0 }, uWhite: { value: 0 }, uPeaks: pictures.uPeaks, uCloudSun: pictures.uCloudSun, uCloudLee: pictures.uCloudLee, uClosed: pictures.uClosed, uHaze: { value: 0 }, uRes: { value: new Vector2() },
    };
    const vertexShader = /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        // Rotation only, pinned to the far plane.
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`;
    const mat = new ShaderMaterial({ uniforms: this.uniforms, vertexShader, // Both sides, because the mirrored pass turns the dome inside out.
      fragmentShader: FRAG, side: DoubleSide, depthWrite: false });
    this.mesh = new Mesh(new SphereGeometry(10, 32, 20), mat);
    this.mesh.frustumCulled = false;
    // Drawn after everything solid, so hidden sky costs nothing.
    this.mesh.renderOrder = DRAW.SKY;

    this.pmrem = new PMREMGenerator(gl);
    const envMat = new ShaderMaterial({
      uniforms: { ...this.uniforms, uSkyline: { value: 0 }, uRange: { value: 0 }, uFlip: { value: 1 } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: FRAG, side: BackSide, depthWrite: false,
    });
    this.envSky = new Mesh(new SphereGeometry(40, 32, 20), envMat);
    this.ground = new Mesh(new BoxGeometry(60, 0.1, 60), new MeshBasicMaterial());
    this.ground.position.y = -3;
    this.envScene.add(this.envSky, this.ground);
    // The street itself: without walls to mirror, paint shows open sky down to the ground and looks like plastic.
    for (const [x, h, z, l] of [[-19, 11, -10, 50], [20, 9, -30, 34], [20, 14, 8, 30], [-20, 7, 26, 22], [20, 6, 32, 16]] as const) {
      const m = new Mesh(new BoxGeometry(4, h, l), new MeshBasicMaterial());
      m.position.set(x, h / 2 - 3, z);
      this.walls.push(m);
      this.envScene.add(m);
    }
    // Street lights and shop fronts, so paint has something long and warm to reflect at night.
    for (const [x, y, z, w, h, l] of [
      [7, 9, -14, 1.2, 0.3, 5], [-7, 9, 4, 1.2, 0.3, 5], [7, 9, 18, 1.2, 0.3, 5],
      [-16.8, 0.6, -8, 0.4, 2.6, 18], [17.8, 0.8, 8, 0.4, 2.8, 20], [-16.6, 6, 18, 0.4, 5, 7], [17.6, 7, -18, 0.4, 5, 7],
    ] as const) {
      const m = new Mesh(new BoxGeometry(w, h, l), new MeshBasicMaterial());
      m.position.set(x, y, z);
      this.strips.push(m);
      this.envScene.add(m);
    }
    // The first bake would otherwise stop everything until this one shader is ready.
    gl.compile(this.envScene, new PerspectiveCamera());
  }

  /** What stands on the horizon: the towers of a city, or the snow peaks of the Himalaya. */
  setLand(land: Land): void {
    const hills = isHills(land);
    this.high = land === 'alpine' ? 0.6 : 0;
    this.uniforms.uRange.value = hills ? 1 : 0;
    this.uniforms.uSkyline.value = hills ? 0 : 1;
  }

  /** With free the sun keeps its place in the sky and the car turns under it, reflections and all. */
  setHeading(h: number, scene: Scene, free: boolean): void {
    this.uniforms.uHeading.value = h;
    scene.environmentRotation.y = free ? h - this.baked : 0;
  }

  update(): void {
    this.uniforms.uNight.value = this.air.night;
    this.uniforms.uCloud.value = this.air.look.cloud;
    this.uniforms.uWhite.value = Math.max(this.air.look.snow, this.high);
    this.uniforms.uMoon.value = this.air.moonPhase;
    this.uniforms.uHaze.value = Math.min(1, world.uFogD.value * 95);
  }

  /** Bakes the current sky. Call when the weather changes, never every frame. */
  bake(scene: Scene): void {
    this.update();
    this.baked = this.uniforms.uHeading.value;
    const n = world.uNight.value;
    const warm = [6.5, 6.5, 6.5, 0.55, 0.4, 0.35, 0.3];
    this.strips.forEach((m, i) => {
      const c = (m.material as MeshBasicMaterial).color;
      if (i === 5 || i === 6) c.setRGB(0.55, 0.75, 1);
      else c.copy(world.uLampCol.value);
      c.multiplyScalar(warm[i]! * n);
      m.visible = n > 0.02;
    });
    const day = 1 - this.air.night;
    this.walls.forEach((m, i) => {
      const c = (m.material as MeshBasicMaterial).color;
      c.setRGB(0.20, 0.155, 0.125).lerp(new Color(0.17, 0.18, 0.2), (i % 3) / 2).multiplyScalar(0.12 + day * (0.55 + 0.6 * this.air.look.sun));
    });
    (this.ground.material as MeshBasicMaterial).color
      .copy(new Color(this.air.look.snow > 0.5 ? '#6b7078' : '#1a1c20'))
      .multiplyScalar(0.12 + 0.9 * (1 - this.air.night));
    const flash = world.uFlash.value;
    world.uFlash.value = 0;
    output.uScreen.value = 0;
    const next = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { size: 128, position: new Vector3(0, 0, 0) });
    world.uFlash.value = flash;
    output.uScreen.value = 1;
    scene.environment = next.texture;
    this.target?.dispose();
    this.target = next;
  }
}
