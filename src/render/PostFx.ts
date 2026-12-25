import {
  HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, type WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { OUT_PARS, output } from './output';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 5;

/** High tier only: bloom, speed blur at the edges, vignette and a little grain, in one composite. */
export class PostFx {
  readonly scene: WebGLRenderTarget;
  speed = 0;
  nitro = 0;
  private chain: WebGLRenderTarget[] = [];
  private quad: Mesh;
  private stage = new Scene();
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private down: ShaderMaterial;
  private up: ShaderMaterial;
  private final: ShaderMaterial;

  constructor() {
    const opt = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false } as const;
    this.scene = new WebGLRenderTarget(4, 4, { ...opt, samples: 4 });
    for (let i = 0; i < LEVELS; i++) this.chain.push(new WebGLRenderTarget(2, 2, { ...opt, depthBuffer: false }));
    const mat = (uniforms: ShaderMaterial['uniforms'], fragmentShader: string, extra = {}): ShaderMaterial =>
      new ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, ...extra });
    this.down = mat(
      { t: { value: null }, px: { value: new Vector2() }, first: { value: 0 } },
      /* glsl */ `
      uniform sampler2D t; uniform vec2 px; uniform float first; varying vec2 vUv;
      vec3 s(vec2 o) {
        vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(24.0));
        if (first > 0.5) {
          float l = max(c.r, max(c.g, c.b));
          c *= smoothstep(0.75, 1.9, l) / (1.0 + l * 0.05);
        }
        return c;
      }
      void main() {
        vec3 c = s(vec2(0.0)) * 0.25 + (s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1))) * 0.125;
        c += (s(vec2(-2, 0)) + s(vec2(2, 0)) + s(vec2(0, -2)) + s(vec2(0, 2))) * 0.0625;
        gl_FragColor = vec4(c, 1.0);
      }`,
    );
    this.up = mat(
      { t: { value: null }, base: { value: null }, px: { value: new Vector2() } },
      /* glsl */ `
      uniform sampler2D t, base; uniform vec2 px; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(t, vUv).rgb * 4.0;
        c += (texture2D(t, vUv + vec2(px.x, 0)).rgb + texture2D(t, vUv - vec2(px.x, 0)).rgb + texture2D(t, vUv + vec2(0, px.y)).rgb + texture2D(t, vUv - vec2(0, px.y)).rgb) * 2.0;
        c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb;
        gl_FragColor = vec4(c / 16.0, 1.0);
      }`,
      { transparent: true, blending: 2 },
    );
    this.final = mat(
      { ...output, t: { value: null }, bloom: { value: null }, speed: { value: 0 }, nitro: { value: 0 }, time: { value: 0 }, aim: { value: new Vector2(0.5, 0.56) } },
      /* glsl */ `
      ${OUT_PARS}
      uniform sampler2D t, bloom; uniform float speed, nitro, time; uniform vec2 aim; varying vec2 vUv;
      float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main() {
        vec2 d = vUv - aim;
        float r = length(d * vec2(1.0, 0.8));
        // Blur along the direction of travel, only out where the eye is not reading traffic.
        float k = speed * smoothstep(0.24, 0.75, r) * 0.055;
        vec3 c;
        if (k > 0.0005) {
          float j = h(gl_FragCoord.xy + time);
          c = vec3(0.0);
          for (int i = 0; i < 7; i++) c += texture2D(t, vUv - d * k * ((float(i) + j) / 7.0)).rgb;
          c /= 7.0;
        } else c = texture2D(t, vUv).rgb;
        // A hint of lens separation under nitro.
        if (nitro > 0.01) {
          c.r = mix(c.r, texture2D(t, vUv - d * 0.010 * nitro).r, 0.7);
          c.b = mix(c.b, texture2D(t, vUv + d * 0.010 * nitro).b, 0.7);
        }
        c += texture2D(bloom, vUv).rgb * 0.13;
        c *= 1.0 - 0.34 * smoothstep(0.35, 0.95, length(vUv - 0.5) * 1.15);
        gl_FragColor = vec4(nlOut(c), 1.0);
        gl_FragColor.rgb += (h(gl_FragCoord.xy + fract(time) * 91.0) - 0.5) * 0.022;
      }`,
    );
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
  }

  setSize(w: number, h: number): void {
    this.scene.setSize(w, h);
    this.chain.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }

  private pass(gl: WebGLRenderer, mat: ShaderMaterial, to: WebGLRenderTarget | null): void {
    this.quad.material = mat;
    gl.setRenderTarget(to);
    gl.render(this.stage, this.cam);
  }

  compile(gl: WebGLRenderer): void {
    for (const m of [this.down, this.up, this.final]) {
      this.quad.material = m;
      gl.setRenderTarget(m === this.final ? null : this.chain[0]!);
      gl.compile(this.stage, this.cam);
    }
    gl.setRenderTarget(null);
  }

  finish(gl: WebGLRenderer, time: number): void {
    output.uScreen.value = 1;
    const auto = gl.autoClear;
    gl.autoClear = false;
    let from = this.scene;
    this.chain.forEach((to, i) => {
      this.down.uniforms.t!.value = from.texture;
      this.down.uniforms.px!.value.set(1 / from.width, 1 / from.height);
      this.down.uniforms.first!.value = i === 0 ? 1 : 0;
      this.pass(gl, this.down, to);
      from = to;
    });
    for (let i = LEVELS - 1; i > 0; i--) {
      const small = this.chain[i]!;
      this.up.uniforms.t!.value = small.texture;
      this.up.uniforms.px!.value.set(1 / small.width, 1 / small.height);
      this.pass(gl, this.up, this.chain[i - 1]!);
    }
    const u = this.final.uniforms;
    u.t!.value = this.scene.texture;
    u.bloom!.value = this.chain[0]!.texture;
    u.speed!.value = this.speed;
    u.nitro!.value = this.nitro;
    u.time!.value = time % 60;
    this.pass(gl, this.final, null);
    gl.autoClear = auto;
  }

  dispose(): void {
    this.scene.dispose();
    for (const t of this.chain) t.dispose();
    for (const m of [this.down, this.up, this.final]) m.dispose();
    this.quad.geometry.dispose();
  }
}
