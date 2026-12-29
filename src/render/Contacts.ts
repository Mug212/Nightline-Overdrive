import { DynamicDrawUsage, InstancedMesh, type Matrix4, PlaneGeometry, ShaderMaterial } from 'three';
import { BEND_PARS, bendUniforms } from './bend';
import { world } from './uniforms';

/** How far the soft edge reaches past the body, m. */
const SOFT = 0.55;

/** The dark patch under every car that stands beside the road. The road shader draws its own for the cars on it. */
export class Contacts {
  readonly mesh: InstancedMesh;
  private n = 0;

  constructor(private capacity: number) {
    const geo = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.mesh = new InstancedMesh(
      geo,
      new ShaderMaterial({
        uniforms: { ...bendUniforms, uFogD: world.uFogD },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          ${BEND_PARS}
          varying vec2 vAt;
          varying vec2 vHalf;
          varying float vFar;
          void main() {
            // The matrix is scaled to half the length and width of the car.
            vHalf = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz));
            vec2 grow = (vHalf + ${SOFT}) / vHalf;
            vAt = position.xz * (vHalf + ${SOFT});
            vec4 w = modelMatrix * instanceMatrix * vec4(position.x * grow.x, 0.0, position.z * grow.y, 1.0);
            w.xyz = nlBend(w.xyz);
            vec4 mv = viewMatrix * w;
            vFar = -mv.z;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uFogD;
          varying vec2 vAt;
          varying vec2 vHalf;
          varying float vFar;
          void main() {
            vec2 q = abs(vAt) - vHalf + 0.3;
            float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
            float haze = uFogD * vFar;
            gl_FragColor = vec4(0.0, 0.0, 0.0, 0.86 * smoothstep(${(SOFT + 0.25).toFixed(2)}, -0.1, d) * exp(-haze * haze));
          }`,
      }),
      capacity,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // After the ground it darkens, before haze sprites and glows.
    this.mesh.renderOrder = -1;
  }

  /** at is where the car stands and which way it points. */
  push(at: Matrix4, halfW: number, halfL: number): void {
    if (this.n >= this.capacity) return;
    const a = this.mesh.instanceMatrix.array;
    const o = this.n * 16;
    at.toArray(a, o);
    for (let i = 0; i < 3; i++) {
      a[o + i]! *= halfW;
      a[o + 8 + i]! *= halfL;
    }
    // Just above the service road, which lies 2 cm below the asphalt.
    a[o + 13] = 0.008;
    this.n++;
  }

  flush(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.n = 0;
  }
}
