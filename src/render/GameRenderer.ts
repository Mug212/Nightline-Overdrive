import { ACESFilmicToneMapping, Color, DirectionalLight, FogExp2, HemisphereLight, Scene, Vector3, WebGLRenderer } from 'three';
import { PLAYER_CAR } from '../config/vehicles';
import { lerp } from '../core/math';
import { Rng } from '../core/Rng';
import type { QualityState } from '../safety/QualityScaler';
import type { Sim } from '../sim/Sim';
import { updateBend } from './bend';
import { Cars } from './Cars';
import { ChaseCamera } from './ChaseCamera';
import { Glows } from './Glows';
import { Particles } from './Particles';
import { RoadMesh } from './RoadMesh';
import { World } from './World';

const FOG = 0.0034;

export class NoWebGL2Error extends Error {}

/** Owns everything Three.js. Reads the simulation, never writes to it. */
export class GameRenderer {
  readonly gl: WebGLRenderer;
  readonly camera = new ChaseCamera();
  readonly gpu: string;
  private scene = new Scene();
  private rng = new Rng(20260101);
  private glows = new Glows();
  private particles = new Particles(this.rng);
  private road!: RoadMesh;
  private world!: World;
  private cars!: Cars;
  private lost = false;
  private time = 0;
  private w = 1;
  private h = 1;
  private anchor = new Vector3();
  private flameT = 0;

  constructor(canvas: HTMLCanvasElement) {
    // Ask for the context ourselves, so a missing WebGL2 is a clear signal and not a thrown string.
    const attrs: WebGLContextAttributes = { antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' };
    const ctx = canvas.getContext('webgl2', attrs);
    if (!ctx) throw new NoWebGL2Error('WebGL2 is not available');
    this.gl = new WebGLRenderer({ canvas, context: ctx, antialias: true });
    this.gl.toneMapping = ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.15;
    this.gl.info.autoReset = true;
    const info = ctx.getExtension('WEBGL_debug_renderer_info');
    this.gpu = String(info ? ctx.getParameter(info.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER));
  }

  buildRoad(): void {
    const fog = new Color('#0b1322');
    this.scene.background = fog;
    this.scene.fog = new FogExp2(fog, FOG);
    this.scene.add(new HemisphereLight('#a9bdea', '#4a3826', 2.3));
    const key = new DirectionalLight('#ffd9ae', 1.5);
    key.position.set(4, 9, 7);
    this.scene.add(key);
    this.road = new RoadMesh(fog, FOG);
    this.world = new World(7);
    this.scene.add(this.road.mesh, this.world.group);
  }

  buildFleet(): void {
    this.cars = new Cars(this.glows);
    this.scene.add(this.cars.group, this.glows.points, this.particles.points);
  }

  /** Compiles every shader and draws once, so the first real frame does not stutter. */
  async warmUp(sim: Sim): Promise<void> {
    this.draw(sim, 1, 0, true);
    await this.gl.compileAsync(this.scene, this.camera.cam);
    this.draw(sim, 1, 0, true);
  }

  onLost(): void {
    this.lost = true;
  }

  /** Three re-uploads geometry and programs by itself. Render targets will be rebuilt here in Phase 2. */
  onRestored(): void {
    this.lost = false;
    this.resize(this.w, this.h);
  }

  get contextLost(): boolean {
    return this.lost;
  }

  applyQuality(q: QualityState): void {
    this.particles.density = q.particles;
    this.world?.setCount(q.chunks);
    if (this.gl.getPixelRatio() !== q.dpr) {
      this.gl.setPixelRatio(q.dpr);
      this.resize(this.w, this.h);
    }
  }

  resize(w: number, h: number): void {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.gl.setSize(this.w, this.h, false);
    this.camera.resize(this.w / this.h);
  }

  // --- Effects, called by the engine from bus events ---------------------------------------------

  scrapeFx(sim: Sim, side: number, hard: boolean): void {
    this.particles.sparks(sim.player.d + side * PLAYER_CAR.halfW, 0.6, 0, side, sim.player.v, hard ? 34 : 16);
    this.camera.hit(hard ? 0.7 : 0.35);
  }

  crashFx(sim: Sim): void {
    const p = sim.player;
    this.particles.sparks(p.d, 0.7, -PLAYER_CAR.halfL, 1, p.v * 2, 60);
    this.particles.sparks(p.d, 0.7, -PLAYER_CAR.halfL, -1, p.v * 2, 60);
    for (let i = 0; i < 14; i++) this.particles.smoke(p.d, -PLAYER_CAR.halfL, p.v, 1.2);
    this.camera.hit(1);
  }

  resetFx(sim: Sim): void {
    this.particles.clear();
    this.camera.snap(sim.player);
  }

  // --- Frame ------------------------------------------------------------------------------------

  /** dt is simulated seconds since the last frame: zero when paused, shorter in slow motion. */
  draw(sim: Sim, alpha: number, dt: number, onMenu: boolean): void {
    if (this.lost) return;
    const p = sim.player;
    const s = lerp(p.prevS, p.s, alpha);
    this.time += dt;
    updateBend(s);
    const x = lerp(p.prevD, p.d, alpha);
    this.road.update(s, x, p.crashed || sim.parked ? 0 : p.yaw - p.driftAngle * 0.4, p.braking || p.crashed ? 1 : 0);
    this.world.update(s);
    this.cars.update(p, sim.traffic.cars, alpha, this.time, dt);
    this.emit(sim, x, dt);
    this.particles.update(dt, p.v);
    this.camera.update(p, alpha, dt, onMenu);
    const fov = (this.camera.cam.fov * Math.PI) / 180;
    const px = this.gl.domElement.height;
    this.glows.setViewport(px, fov);
    this.particles.setViewport(px, fov);
    this.gl.render(this.scene, this.camera.cam);
  }

  private emit(sim: Sim, x: number, dt: number): void {
    if (dt <= 0) return;
    const p = sim.player;
    const back = PLAYER_CAR.halfL;
    if (p.drifting) {
      const lean = Math.sin(p.yaw) * back;
      for (const side of [-0.75, 0.75]) this.particles.smoke(x + side - lean, back * 0.65, p.v, 0.85);
    }
    if (p.nitroOn) {
      this.flameT += dt;
      while (this.flameT > 0.008) {
        this.flameT -= 0.008;
        this.particles.flame(x - 0.42, 0.28, back + 0.1, p.v);
        this.particles.flame(x + 0.42, 0.28, back + 0.1, p.v);
      }
    }
  }

  /** Where the combo readout sits: on the dark rear glass, in CSS pixels, so it never covers the road. */
  carAnchor(sim: Sim, alpha: number, out: { x: number; y: number }): void {
    const p = sim.player;
    this.anchor.set(lerp(p.prevD, p.d, alpha), 1.02, 0.95).project(this.camera.cam);
    out.x = (this.anchor.x * 0.5 + 0.5) * this.w;
    out.y = (0.5 - this.anchor.y * 0.5) * this.h;
  }
}
