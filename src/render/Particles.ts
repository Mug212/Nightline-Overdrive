import { BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial } from 'three';
import type { Rng } from '../core/Rng';
import { BEND_PARS, bendUniforms } from './bend';
import { OUT_PARS, output } from './output';

const MAX = 420;

/**
 * One pool for sparks, smoke and nitro flame. Velocities are relative to the ground, and the
 * world's scroll is added on update. Premultiplied blending lets smoke cover while sparks glow.
 */
export class Particles {
  readonly points: Points;
  density = 1;
  private pos = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private span = new Float32Array(MAX).fill(1);
  private size = new Float32Array(MAX);
  private grow = new Float32Array(MAX);
  private fall = new Float32Array(MAX);
  private rgb = new Float32Array(MAX * 3);
  private cover = new Float32Array(MAX);
  private outCol = new Float32Array(MAX * 4);
  private outSize = new Float32Array(MAX);
  private next = 0;
  private uniforms = { ...bendUniforms, ...output, uScale: { value: 500 } };
  private attrs: BufferAttribute[];

  constructor(private rng: Rng) {
    const geo = new BufferGeometry();
    const p = new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage) as BufferAttribute;
    const c = new BufferAttribute(this.outCol, 4).setUsage(DynamicDrawUsage) as BufferAttribute;
    const s = new BufferAttribute(this.outSize, 1).setUsage(DynamicDrawUsage) as BufferAttribute;
    geo.setAttribute('position', p);
    geo.setAttribute('aColor', c);
    geo.setAttribute('aSize', s);
    this.attrs = [p, c, s];
    this.points = new Points(
      geo,
      new ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        vertexShader: /* glsl */ `
          ${BEND_PARS}
          attribute vec4 aColor;
          attribute float aSize;
          uniform float uScale;
          varying vec4 vCol;
          void main() {
            vec4 w = modelMatrix * vec4(position, 1.0);
            w.xy += nlBend(w.z);
            vec4 mv = viewMatrix * w;
            gl_Position = projectionMatrix * mv;
            gl_PointSize = min(aSize * uScale / max(-mv.z, 0.4), 240.0);
            vCol = aColor;
          }`,
        fragmentShader: /* glsl */ `
          ${OUT_PARS}
          varying vec4 vCol;
          void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0;
            float a = smoothstep(1.0, 0.1, r);
            gl_FragColor = vec4(nlAdd(vCol.rgb * a), vCol.a * a);
          }`,
      }),
    );
    this.points.frustumCulled = false;
  }

  setViewport(heightPx: number, fovRad: number): void {
    this.uniforms.uScale.value = heightPx / (2 * Math.tan(fovRad / 2));
  }

  clear(): void {
    this.life.fill(0);
  }

  private spawn(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, size: number, grow: number, fall: number, r: number, g: number, b: number, cover: number,
  ): void {
    const i = this.next;
    this.next = (i + 1) % MAX;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.life[i] = this.span[i] = life;
    this.size[i] = size;
    this.grow[i] = grow;
    this.fall[i] = fall;
    this.rgb[i * 3] = r;
    this.rgb[i * 3 + 1] = g;
    this.rgb[i * 3 + 2] = b;
    this.cover[i] = cover;
  }

  /** forward is the ground speed of the car, m/s. Sparks leave slower than the car and stream back. */
  sparks(x: number, y: number, z: number, side: number, forward: number, count: number): void {
    const n = Math.round(count * this.density);
    for (let i = 0; i < n; i++) {
      const R = this.rng;
      const hot = R.next();
      this.spawn(
        x, y + R.range(-0.2, 0.3), z + R.range(-1.4, 1.4),
        -side * R.range(0.5, 6), R.range(0.5, 5), -forward * R.range(0.55, 0.95),
        R.range(0.18, 0.6), R.range(0.05, 0.13), 0, 14,
        3, 1.2 + hot, 0.25 + hot * 0.7, 0,
      );
    }
  }

  smoke(x: number, z: number, forward: number, strength: number, night: number): void {
    const R = this.rng;
    if (!R.chance(this.density)) return;
    // Premultiplied: how bright it is, times how much it covers.
    const c = 0.2 * strength * (0.42 - 0.31 * night);
    this.spawn(
      x + R.range(-0.2, 0.2), 0.42, z, R.range(-1, 1), R.range(0.6, 1.8), -forward * R.range(0.12, 0.32),
      R.range(0.45, 0.95), R.range(0.5, 0.8), 2.6, -1.6, c, c * 1.03, c * 1.12, 0.2 * strength,
    );
  }

  spray(x: number, z: number, forward: number, night: number): void {
    const R = this.rng;
    if (!R.chance(this.density)) return;
    // Thinner by day, when it stands against a bright road.
    const cover = 0.036 + 0.039 * night;
    const c = cover * (0.4 - 0.355 * night);
    this.spawn(
      x + R.range(-0.12, 0.12), 0.12, z, R.range(-0.9, 0.9), R.range(0.8, 2.4), -forward * R.range(0.15, 0.45),
      R.range(0.25, 0.6), R.range(0.2, 0.42), 2.6, 2.4, c * (1 + night * 0.5), c, c * 1.02, cover,
    );
  }

  flame(x: number, y: number, z: number, forward: number): void {
    const R = this.rng;
    this.spawn(
      x, y, z, R.range(-0.3, 0.3), R.range(-0.1, 0.5), -forward + R.range(9, 17),
      R.range(0.05, 0.12), R.range(0.2, 0.36), -1.2, 0, 0.55, 0.95, 2.4, 0,
    );
  }

  /** worldSpeed is how fast the ground slides toward the camera. */
  update(dt: number, worldSpeed: number): void {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i]! <= 0) {
        this.outSize[i] = 0;
        continue;
      }
      this.life[i]! -= dt;
      const k = Math.max(0, this.life[i]! / this.span[i]!);
      this.vel[i * 3 + 1]! -= this.fall[i]! * dt;
      this.pos[i * 3]! += this.vel[i * 3]! * dt;
      this.pos[i * 3 + 1]! += this.vel[i * 3 + 1]! * dt;
      this.pos[i * 3 + 2]! += (this.vel[i * 3 + 2]! + worldSpeed) * dt;
      if (this.pos[i * 3 + 1]! < 0.03) {
        this.pos[i * 3 + 1] = 0.03;
        this.vel[i * 3 + 1]! *= -0.35;
      }
      this.size[i] = Math.max(0.02, this.size[i]! + this.grow[i]! * dt);
      this.outSize[i] = this.size[i]!;
      const f = k * k * (3 - 2 * k);
      for (let c = 0; c < 3; c++) this.outCol[i * 4 + c] = this.rgb[i * 3 + c]! * f;
      this.outCol[i * 4 + 3] = this.cover[i]! * f;
    }
    for (const a of this.attrs) a.needsUpdate = true;
  }
}
