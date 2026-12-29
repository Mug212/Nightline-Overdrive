import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';
import { BEND_PARS, bendUniforms } from './bend';
import { OUT_PARS, output } from './output';

const MAX = 640;

/** Additive lamp halos with a minimum pixel size, so distant traffic never vanishes between pixels. */
export class Glows {
  readonly points: Points;
  private pos = new BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(DynamicDrawUsage) as BufferAttribute;
  private col = new BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(DynamicDrawUsage) as BufferAttribute;
  private size = new BufferAttribute(new Float32Array(MAX), 1).setUsage(DynamicDrawUsage) as BufferAttribute;
  private uniforms = { ...bendUniforms, ...output, uScale: { value: 500 }, uMin: { value: 3 } };
  private n = 0;

  constructor() {
    const geo = new BufferGeometry();
    geo.setAttribute('position', this.pos);
    geo.setAttribute('aColor', this.col);
    geo.setAttribute('aSize', this.size);
    this.points = new Points(
      geo,
      new ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          ${BEND_PARS}
          attribute vec3 aColor;
          attribute float aSize;
          uniform float uScale;
          uniform float uMin;
          varying vec3 vCol;
          void main() {
            vec4 w = modelMatrix * vec4(position, 1.0);
            w.xyz = nlBend(w.xyz);
            vec4 mv = viewMatrix * w;
            gl_Position = projectionMatrix * mv;
            // Pull halos slightly toward the eye so their own car does not cut them in half.
            gl_Position.z -= 0.0004 * gl_Position.w;
            float d = max(-mv.z, 0.5);
            gl_PointSize = clamp(aSize * uScale / d, uMin, 160.0);
            // Lamps carry further through haze than bodies do.
            vCol = aColor * exp(-d * d * 0.0000052);
          }`,
        fragmentShader: /* glsl */ `
          ${OUT_PARS}
          varying vec3 vCol;
          void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0;
            float a = max(0.0, 1.0 - r);
            float g = a * a * a * 0.55 + smoothstep(0.34, 0.0, r) * 0.9;
            gl_FragColor = vec4(nlAdd(vCol * g), g);
          }`,
      }),
    );
    this.points.frustumCulled = false;
  }

  setViewport(heightPx: number, fovRad: number): void {
    this.uniforms.uScale.value = heightPx / (2 * Math.tan(fovRad / 2));
    this.uniforms.uMin.value = Math.max(2.5, heightPx / 260);
  }

  begin(): void {
    this.n = 0;
  }

  add(x: number, y: number, z: number, r: number, g: number, b: number, size: number, power: number): void {
    if (this.n >= MAX) return;
    this.pos.setXYZ(this.n, x, y, z);
    this.col.setXYZ(this.n, r * power, g * power, b * power);
    this.size.setX(this.n, size);
    this.n++;
  }

  end(): void {
    this.points.geometry.setDrawRange(0, this.n);
    this.pos.needsUpdate = this.col.needsUpdate = this.size.needsUpdate = true;
  }
}
