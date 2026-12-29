import {
  BackSide, DirectionalLight, DoubleSide, FrontSide, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, type Material, type Mesh, PCFShadowMap, Scene, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { headingAt, route } from '../config/road';
import { type Look, option } from '../config/style';
import type { Land, SignText } from '../config/places';
import type { PlayerCar, Region } from '../config/vehicles';
import type { WeatherKind } from '../config/weather';
import { clamp, lerp } from '../core/math';
import { Rng } from '../core/Rng';
import type { QualityState } from '../safety/QualityScaler';
import type { Sim } from '../sim/Sim';
import { Backlog } from './Backlog';
import { Atmosphere } from './Atmosphere';
import { updateBend } from './bend';
import { CameraRig } from './CameraRig';
import { Cars } from './Cars';
import { Cockpit, REAR_VIEW } from './Cockpit';
import type { DashInfo } from './dashArt';
import { Events, tunnelDepth } from './Events';
import { Glows } from './Glows';
import { GroundLight } from './GroundLight';
import { Jets } from './Jets';
import { ambient } from './light';
import type { Models } from './models';
import { Lightning } from './Lightning';
import { output } from './output';
import { Particles } from './Particles';
import { PostFx } from './PostFx';
import { Precip } from './Precip';
import { RoadMesh } from './RoadMesh';
import { Signs } from './Signs';
import { Sky } from './Sky';
import { Studio } from './Studio';
import { LAMP_SPACING, LAMP_X, LAMP_Y, mirrored, world } from './uniforms';
import { World } from './World';

/** Below this the sun or moon is too weak to throw a visible shadow. */
const SHADOW_SUN = 0.4;
/** How far the light stands from the middle of its shadow map, m. */
const SUN_FAR = 130;
/** On the menu nothing further than this from the car, toward the sun, may shade it: no houses, no passing trucks. */
const MENU_CLEAR = 7;
/** Which faces three draws into the shadow map. Each choice is a shader of its own. */
const SHADOW_SIDE = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide };

export class NoWebGL2Error extends Error {}

/** Owns everything Three.js. Reads the simulation, never writes to it. */
export class GameRenderer {
  readonly gl: WebGLRenderer;
  readonly camera = new CameraRig();
  readonly gpu: string;
  readonly air = new Atmosphere();
  readonly lightning: Lightning;
  private scene = new Scene();
  private rng = new Rng(20260101);
  private glows = new Glows();
  private particles = new Particles(this.rng);
  private precip = new Precip(3000);
  private sky!: Sky;
  private signs!: Signs;
  private road!: RoadMesh;
  private world!: World;
  private events!: Events;
  /** How far the eye has got used to the dark of a tunnel, 0 to 1. */
  private dim = 0;
  private cars!: Cars;
  private cockpit!: Cockpit;
  private sun = new DirectionalLight('#ffffff', 1);
  private ground = new GroundLight();
  private jets = new Jets();
  readonly studio = new Studio();
  private mirror: WebGLRenderTarget | null = null;
  private post: PostFx | null = null;
  private q: QualityState | null = null;
  private shadowReady = false;
  private bakeAt = 0;
  private bakeGap = 0;
  private lost = false;
  /** New shapes wait to be sent to the graphics card, which happens in the next picture. */
  private fresh = true;
  /** The roadside was built anew, so all of it goes to the card with the next picture. */
  private moved = false;
  private resets = 0;
  readonly backlog: Backlog;
  private time = 0;
  private w = 1;
  private h = 1;
  private px = new Vector2();
  private pixel = new Uint8Array(4);
  private anchor = new Vector3();
  private sprayT = 0;
  /** OVERDRIVE: how much of it shows, 0 to 1, and how hard the beat is hitting. Set before each frame. */
  over = 0;
  beat = 0;
  /** Seconds the exhaust still burns in the garage, for a look at the flames. */
  flames = 0;

  constructor(canvas: HTMLCanvasElement) {
    // Ask for the context ourselves, so a missing WebGL2 is a clear signal and not a thrown string.
    const attrs: WebGLContextAttributes = { antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' };
    const ctx = canvas.getContext('webgl2', attrs);
    if (!ctx) throw new NoWebGL2Error('WebGL2 is not available');
    this.gl = new WebGLRenderer({ canvas, context: ctx, antialias: true });
    // The shaders do the film curve and the screen encoding themselves, see output.ts.
    this.backlog = new Backlog(ctx);
    this.gl.outputColorSpace = LinearSRGBColorSpace;
    // Reading every shader log stalls the start, so the published game checks once, in warmUp.
    this.gl.debug.checkShaderErrors = __DEV_TOOLS__;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;
    this.gl.info.autoReset = false;
    this.lightning = new Lightning(this.rng);
    const info = ctx.getExtension('WEBGL_debug_renderer_info');
    this.gpu = String(info ? ctx.getParameter(info.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER));
  }

  buildRoad(land: Land): void {
    this.sky = new Sky(this.gl, this.air);
    this.signs = new Signs(2048, Math.min(8, this.gl.capabilities.getMaxAnisotropy()));
    world.uAtlas.value = this.signs.texture;
    this.road = new RoadMesh();
    this.world = new World(7, land);
    this.sky.setLand(land);
    this.air.setLand(land);
    this.events = new Events(this.world.material, this.world.depth);
    const sh = this.sun.shadow;
    Object.assign(sh.camera, { left: -26, right: 26, top: 78, bottom: -20, near: 1, far: 260 });
    // Always on, faded or left empty where shadows are off: switching it would rebuild every shader mid-run.
    this.sun.castShadow = true;
    sh.bias = -0.0006;
    sh.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target, this.road.mesh, this.world.group, this.events.group, this.sky.mesh, this.precip.rain, this.precip.snow);
    this.setWeather('rain', -40, 0.6, 0);
    this.prepare();
  }

  /** Lets the driver start on the shaders that exist so far, while we go on building shapes. */
  prepare(): void {
    const { gl, scene, camera } = this;
    this.updateSky(0, 0);
    gl.compile(scene, camera.cam);
    // The shadow versions too, or the first shadow would stop everything while they are built.
    const shades = new Scene();
    scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.customDepthMaterial) return;
      const own = m.material as Material;
      m.customDepthMaterial.side = own.shadowSide ?? SHADOW_SIDE[own.side];
      shades.children.push(Object.create(m, { material: { value: m.customDepthMaterial } }) as Mesh);
    });
    gl.compile(shades, camera.cam, scene);
    this.ground.compile(gl);
  }

  /** Whose streets these are. Builds what is missing, so only between runs. */
  setRegion(region: Region, land: Land): void {
    if (region !== this.cars.region) {
      this.cars.setRegion(region);
      this.fresh = true;
    }
    if (!this.world.setLand(land)) return;
    this.sky.setLand(land);
    this.air.setLand(land);
    this.fresh = this.moved = true;
  }

  buildFleet(): void {
    this.cars = new Cars(this.glows, this.ground);
    this.cockpit = new Cockpit(this.ground.cars, this.ground.brakes, Math.min(8, this.gl.capabilities.getMaxAnisotropy()));
    this.cars.body.add(this.cockpit.group, this.jets.mesh);
    this.scene.add(this.cars.group, this.glows.points, this.particles.points);
    this.prepare();
  }

  /**
   * Waits for every shader and draws once, so the first real frame does not stutter. free says whether
   * a stray picture is harmless now: a slow start may already be past the menu. Returns what the driver refused.
   */
  async warmUp(sim: Sim, free: () => boolean): Promise<string[]> {
    const { gl } = this;
    this.prepare();
    this.post?.compile(gl);
    // The driver builds them side by side as long as nothing is drawn before they are ready.
    const ready = (): boolean => (gl.info.programs ?? []).every((p) => (p as unknown as { isReady(): boolean }).isReady());
    while (!ready()) await new Promise((r) => setTimeout(r, 16));
    // Asking a shader about itself waits for the graphics card. One question at a time, so a card that
    // another program keeps busy slows the start down but never freezes the page.
    for (const p of [...(gl.info.programs ?? [])]) {
      (p as unknown as { getUniforms(): unknown }).getUniforms();
      await this.caughtUp();
    }
    if (free()) this.rehearse(sim);
    await this.caughtUp();
    const ctx = gl.getContext();
    // A lost card answers no to everything. Three builds the shaders again when it comes back.
    if (this.resets || ctx.isContextLost()) return [];
    return (gl.info.programs ?? []).filter((p) => !ctx.getProgramParameter(p.program as WebGLProgram, ctx.LINK_STATUS)).map((p) => `${p.name} ${ctx.getProgramInfoLog(p.program as WebGLProgram) ?? ''}`.trim());
  }

  /** Resolves when the graphics card has done everything asked so far, without blocking the page. */
  private async caughtUp(): Promise<void> {
    const ctx = this.gl.getContext() as WebGL2RenderingContext;
    const fence = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return;
    ctx.flush();
    while (!ctx.isContextLost() && ctx.getSyncParameter(fence, ctx.SYNC_STATUS) === ctx.UNSIGNALED) await new Promise((r) => setTimeout(r, 4));
    ctx.deleteSync(fence);
  }

  /** Milliseconds the picture of this moment takes, waiting for the graphics card to finish it. */
  clock(sim: Sim): number {
    if (this.lost) return 0;
    const ctx = this.gl.getContext();
    const run = (frames: number): number => {
      const t = performance.now();
      for (let i = 0; i < frames; i++) this.draw(sim, 1, 0, false);
      // Reading one pixel back is the only wait that every browser honours.
      this.gl.setRenderTarget(null);
      ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, this.pixel);
      return (performance.now() - t) / frames;
    };
    // The first also waits for whatever was still going on, so its time says nothing.
    run(1);
    // An idle card runs slowly to save power and takes a while to wake up, so the best of a fifth of a second counts.
    const start = performance.now();
    let best = Infinity;
    let spent = 0;
    // One slow sample may just be another program, so there are at least three, unless this truly is a slide show.
    for (let i = 0; i < 3 ? spent < 700 : spent < 200; i++) {
      best = Math.min(best, run(2));
      spent = performance.now() - start;
    }
    return best;
  }

  private rehearse(sim: Sim): void {
    const { scene, camera } = this;
    // Every district goes to the graphics card now, so driving into one never uploads anything.
    const parade = this.world.parade();
    scene.add(parade);
    // The same for the cockpit, which the menu never shows.
    const { view } = camera;
    camera.view = 'cockpit';
    this.draw(sim, 1, 0, false);
    camera.view = view;
    scene.remove(parade);
    this.draw(sim, 1, 0, true);
  }

  onLost(): void {
    this.backlog.clear();
    this.resets++;
    this.lost = true;
  }

  /** Three uploads geometry, textures and programs again by itself. Baked images are ours to redo. */
  onRestored(): void {
    this.lost = false;
    this.shadowReady = false;
    this.sky.bake(this.scene);
    this.resize(this.w, this.h);
  }

  get contextLost(): boolean {
    return this.lost;
  }

  applyQuality(q: QualityState): void {
    this.q = { ...q };
    this.particles.density = q.particles;
    this.precip.setShare(q.rain / 3000);
    this.world?.setCount(q.chunks, q.tier === 'high' ? 3 : 2);
    this.cars?.setDetail(q.tier);
    this.cockpit?.setDetail(q.tier);
    if (q.shadow !== this.sun.shadow.mapSize.x) {
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.sun.shadow.mapSize.set(Math.max(1, q.shadow), Math.max(1, q.shadow));
      this.shadowReady = false;
    }
    if (this.gl.getPixelRatio() !== q.dpr) this.gl.setPixelRatio(q.dpr);
    if (q.post && !this.post) this.post = new PostFx();
    else if (!q.post && this.post) {
      this.post.dispose();
      this.post = null;
    }
    this.resize(this.w, this.h);
  }

  resize(w: number, h: number): void {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.gl.setSize(this.w, this.h, false);
    this.camera.resize(this.w / this.h);
    this.gl.getDrawingBufferSize(this.px);
    const { x, y } = this.px;
    this.post?.setSize(x, y);
    const share = this.q?.mirror ?? 0;
    if (share === 0) {
      this.mirror?.dispose();
      this.mirror = null;
    } else {
      this.mirror ??= new WebGLRenderTarget(4, 4, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
      this.mirror.setSize(Math.max(8, Math.round(x * share)), Math.max(8, Math.round(y * share)));
    }
    mirrored.tRefl.value = this.mirror?.texture ?? null;
    mirrored.uRes.value.set(x, y);
    mirrored.uLooks.value = this.q?.tier === 'high' ? 7 : 5;
    this.cockpit?.resize(x, y, this.mirror?.texture ?? null);
  }

  // --- Sky --------------------------------------------------------------------------------------

  /** azimuth: 0 is straight ahead, positive is right. */
  /** seconds is how long the old sky takes to become the new one. */
  setWeather(kind: WeatherKind, sunDeg: number, azimuth: number, seconds: number, moon = 0.35): void {
    this.air.moonPhase = moon;
    this.air.set(kind, sunDeg, azimuth, seconds);
    this.bakeAt = this.bakeGap = seconds / 3;
  }

  setSigns(text: SignText): void {
    this.signs.setText(text);
  }

  setDash(info: DashInfo): void {
    this.cockpit.setInfo(info);
  }

  /** Which car stands there, and its paint, rims, plate, underglow and flames. */
  dress(car: PlayerCar, look: Look): void {
    this.cars.dress(car, look);
    this.cockpit.fit(car.lift, car.cabin);
    this.camera.fit(car);
    this.jets.dress(car, option('flame', look.flame));
  }

  /** The detailed cars that came. The rest keep the shapes they have. now: false waits for the next visit to the garage. */
  setModels(models: Models, now: boolean): void {
    this.cars.setModels(models, now);
    this.fresh = true;
  }

  /** -1 when the driver sits on the left, 1 on the right. */
  setSeat(seat: 1 | -1): void {
    this.camera.seat = this.cockpit.seat = seat;
    // The driver sits at the middle of the road, so the kerb is on the other side.
    this.cars.kerbSide.value = -seat;
  }

  private updateSky(dt: number, s: number): void {
    const { air, sun } = this;
    const moving = air.changing;
    air.update(dt);
    output.uOver.value = this.over;
    world.uPulse.value = 1 + this.over * (0.1 + 1.3 * this.beat);
    world.uLampCol.value.copy(air.lamp).multiplyScalar(world.uPulse.value);
    this.lightning.update(dt, air.look.thunder);
    const heading = headingAt(s), free = route.id === 'pass';
    // In a hairpin the sun has to swing round the car. On other roads it stays where it looks best.
    air.face(free ? heading : 0);
    this.sky.setHeading(heading, this.scene, free);
    this.sky.update();
    // Paint and glass reflect the new sky halfway through the change and again at the end.
    if ((this.bakeAt -= dt) <= 0) {
      this.sky.bake(this.scene);
      // Again as the change goes on, once more when it is done, then never.
      this.bakeAt = moving ? Math.max(0.3, this.bakeGap) : Infinity;
    }
    sun.color.copy(air.sunCol);
    sun.intensity = air.sunPower + world.uFlash.value * 1.5;
    sun.position.copy(air.sunDir).multiplyScalar(SUN_FAR);
    // The map reaches ahead of the car. On the menu the car itself is the picture.
    const ahead = air.portrait ? 4 : 26;
    sun.position.z -= ahead;
    sun.target.position.set(0, 0, -ahead);
    const soft = lerp(1.1, 1.5, air.night) + world.uFlash.value * 5;
    ambient.uAmbTop.value.copy(air.low).lerp(air.top, 0.35).multiplyScalar(soft);
    ambient.uAmbLow.value.copy(air.low).multiplyScalar(0.35 * soft);
    this.scene.environmentIntensity = lerp(0.9, 1.35, air.night);
    // Eyes take a moment to open up in a tunnel, and the way out is a flash of white by day.
    const depth = tunnelDepth(-6);
    this.dim += (clamp(depth / 30, 0, 1) - this.dim) * Math.min(1, dt * (depth > 0 ? 2.2 : 1.6));
    const day = 1 - air.night;
    output.uExposure.value = air.exposure * (1 + this.dim * day * 0.9);
    world.uTubeCol.value.setRGB(1, 0.8, 0.56).multiplyScalar(world.uPulse.value * lerp(1.7, 1.35, air.night));
  }

  /** The houses across the street would leave the parked car in the shade for half the day. */
  private clearSun(onMenu: boolean, x: number): void {
    const { camera } = this.sun.shadow;
    const { sunDir } = this.air;
    const near = onMenu ? Math.max(1, SUN_FAR - (x * sunDir.x + this.sun.target.position.z * -sunDir.z) - MENU_CLEAR) : 1;
    if (Math.abs(camera.near - near) < 0.01) return;
    camera.near = near;
    camera.updateProjectionMatrix();
  }

  // --- Effects, called by the engine from bus events ---------------------------------------------

  scrapeFx(sim: Sim, side: number, hard: boolean): void {
    this.particles.sparks(sim.player.d + side * sim.player.halfW, 0.6, 0, side, sim.player.v, hard ? 34 : 16);
    this.camera.hit(hard ? 0.7 : 0.35);
  }

  crashFx(sim: Sim): void {
    const p = sim.player;
    this.particles.sparks(p.d, 0.7, -p.halfL, 1, p.v * 2, 60);
    this.particles.sparks(p.d, 0.7, -p.halfL, -1, p.v * 2, 60);
    for (let i = 0; i < 14; i++) this.particles.smoke(p.d, -p.halfL, p.v, 1.2, this.air.night);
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
    if (this.moved) {
      this.moved = false;
      const parade = this.world.parade();
      this.scene.add(parade);
      this.draw(sim, alpha, 0, onMenu);
      this.scene.remove(parade);
    }
    const { gl, scene, camera } = this;
    const p = sim.player;
    const s = lerp(p.prevS, p.s, alpha);
    this.time += dt;
    world.uTime.value = this.time % 3600;
    updateBend(s);
    const x = lerp(p.prevD, p.d, alpha);
    this.air.portrait = onMenu;
    this.updateSky(dt, s);
    this.clearSun(onMenu, x);
    this.glows.begin();
    this.cars.stretch = camera.reducedMotion ? 0 : this.over;
    camera.over = this.over;
    const heli = camera.view === 'heli' && !onMenu && !p.crashed;
    this.cars.parade = this.fresh;
    this.events.update(sim.traffic, this.glows, s, sim.driveSide, 1250, heli, this.fresh);
    this.fresh = false;
    this.cars.update(p, sim.traffic.cars, alpha, this.time, dt);
    this.lampGlows(s);
    this.flames = onMenu ? Math.max(0, this.flames - dt) : 0;
    this.jets.update((p.nitroOn && !p.crashed) || this.flames > 0, dt);
    this.jets.shine(this.glows, this.cars.car);
    this.glows.end();
    this.road.update(s, x, p.crashed || sim.parked ? 0 : p.yaw - p.driftAngle * 0.4, this.cars.head, p.braking || p.crashed ? 1 : 0);
    const inside = camera.inside && !onMenu && !p.crashed;
    this.cars.setInside(inside);
    this.cockpit.group.visible = inside;
    this.jets.mesh.visible = this.jets.lit && !inside;
    this.world.update(s, inside && this.cockpit.rear ? REAR_VIEW : 0);
    this.emit(sim, x, dt);
    this.particles.update(dt, p.v);
    camera.update(p, alpha, dt, onMenu);
    // The same lamp from above lights the car in the garage.
    // The car on show is lit by day too, because the street around it can lie in shade.
    world.uChop.value = onMenu && camera.showroom ? 1.1 + 0.4 * world.uNight.value : heli ? 2.4 * world.uNight.value : 0;
    this.precip.clearance = inside ? 1.7 : 0.4;
    this.precip.update(dt, p.v, this.air, camera.cam.position);

    gl.info.reset();
    this.ground.draw(gl);
    // A dry road mirrors almost nothing, so only High draws the reflection for it.
    const shine = !this.mirror ? 0 : this.q?.tier === 'high' ? 1 : clamp((world.uWet.value - 0.15) * 6, 0, 1);
    if (inside) {
      this.cockpit.update(p, alpha, dt, this.air, camera.cam, shine);
      if (this.cockpit.due && this.shadowReady) this.drawRear(x, p.yaw);
      this.world.face(false);
    }
    if (shine > 0 && this.shadowReady) this.drawMirror(inside);
    mirrored.uRefl.value = shine;
    // Faded, never switched, because switching would rebuild every shader in the middle of a run.
    const map = (this.q?.shadow ?? 0) > 0;
    const strength = clamp((this.air.sunPower - SHADOW_SUN) * 2.5, 0, 1);
    this.sun.shadow.intensity = strength;
    gl.shadowMap.needsUpdate = map && (strength > 0 || !this.shadowReady);
    this.events.shaded = this.world.shaded = this.cars.shaded = this.road.mesh.receiveShadow = strength > 0;
    this.shadowReady = true;
    const fov = (camera.cam.fov * Math.PI) / 180;
    this.glows.setViewport(this.px.y, fov);
    this.particles.setViewport(this.px.y, fov);
    // The real picture covers this one again before anybody sees it.
    if (onMenu) this.studio.next(gl, scene, this.sun, this.cars);
    output.uScreen.value = this.post ? 0 : 1;
    if (this.post) {
      this.post.speed = camera.reducedMotion || onMenu ? 0 : clamp((p.kmh - 140) / 170, 0, 1) * (heli ? 0.15 : inside ? 0.2 : 1);
      this.post.nitro += ((p.nitroOn && !camera.reducedMotion ? 1 : 0) - this.post.nitro) * Math.min(1, dt * 6);
      gl.setRenderTarget(this.post.scene);
      gl.render(scene, camera.cam);
      this.post.finish(gl, this.time);
    } else {
      gl.setRenderTarget(null);
      gl.render(scene, camera.cam);
    }
  }

  /** A halo round every street lamp, wider when there is something in the air to light up. */
  private lampGlows(s: number): void {
    const night = world.uNight.value;
    if (night < 0.03) return;
    const beat = world.uPulse.value;
    const size = (1.9 + Math.min(4, world.uFogD.value * 420)) * (0.6 + 0.4 * beat);
    const first = Math.floor((s - 20) / LAMP_SPACING);
    for (let k = first; k < first + 15; k++) {
      const side = k % 2 === 0 ? 1 : -1;
      if (tunnelDepth(s - (k + 0.5) * LAMP_SPACING) > 0) continue;
      this.glows.add(side * LAMP_X, LAMP_Y + 0.06, s - (k + 0.5) * LAMP_SPACING, 1, 0.58, 0.24, size, 0.75 * night * beat);
    }
  }

  /** What the inside mirror shows: the road behind, on a small picture of its own. */
  private drawRear(x: number, yaw: number): void {
    const { gl, scene, precip, particles, cockpit } = this;
    const rain = precip.rain.visible, snow = precip.snow.visible;
    const { back, rear } = cockpit;
    precip.rain.visible = precip.snow.visible = particles.points.visible = this.cars.car.visible = false;
    this.world.face(true);
    mirrored.uRefl.value = 0;
    cockpit.aim(x, yaw);
    this.glows.setViewport(rear!.height, (back.fov * Math.PI) / 180);
    gl.shadowMap.needsUpdate = false;
    output.uScreen.value = 0;
    gl.setRenderTarget(rear);
    gl.render(scene, back);
    precip.rain.visible = rain;
    precip.snow.visible = snow;
    particles.points.visible = this.cars.car.visible = true;
  }

  /** The whole world upside down under the road. The wet asphalt looks its pixels up in here. */
  private drawMirror(inside: boolean): void {
    const { gl, scene, precip, particles, road } = this;
    const rain = precip.rain.visible, snow = precip.snow.visible;
    precip.rain.visible = precip.snow.visible = particles.points.visible = road.mesh.visible = false;
    this.cars.setMirror(true);
    this.world.trim(this.q?.tier === 'high' ? 5 : this.q?.tier === 'medium' ? 3 : 1);
    const fov = (this.camera.cam.fov * Math.PI) / 180;
    this.glows.setViewport(this.mirror!.height, fov);
    scene.scale.y = -1;
    world.uFlip.value = -1;
    // A picture must not be read while it is being painted.
    mirrored.uRefl.value = 0;
    mirrored.tRefl.value = null;
    gl.shadowMap.needsUpdate = false;
    output.uScreen.value = 0;
    gl.setRenderTarget(this.mirror);
    gl.render(scene, this.camera.cam);
    scene.scale.y = 1;
    world.uFlip.value = 1;
    mirrored.tRefl.value = this.mirror!.texture;
    precip.rain.visible = rain;
    precip.snow.visible = snow;
    particles.points.visible = road.mesh.visible = true;
    this.cars.setMirror(false);
    if (inside) this.world.face(false);
    else this.world.untrim();
  }

  private emit(sim: Sim, x: number, dt: number): void {
    if (dt <= 0) return;
    const p = sim.player;
    const back = p.halfL;
    if (p.drifting) {
      const lean = Math.sin(p.yaw) * back;
      for (const side of [-0.75, 0.75]) this.particles.smoke(x + side - lean, back * 0.65, p.v, 0.85, this.air.night);
    }
    // Spray off the tyres: the wetter and faster, the thicker.
    const wet = Math.max(world.uWet.value - 0.4, world.uSnow.value * 0.6);
    if (wet > 0 && p.v > 18) {
      this.sprayT += dt * Math.min(1, p.v / 60) * wet;
      while (this.sprayT > 0.02) {
        this.sprayT -= 0.02;
        this.particles.spray(x - 0.78, back * 0.8, p.v, this.air.night);
        this.particles.spray(x + 0.78, back * 0.8, p.v, this.air.night);
      }
    }
    if (p.damage > 0.55) {
      if (this.rng.chance(dt * 26 * p.damage)) this.particles.smoke(x, -back * 0.7, p.v, 0.6 + p.damage * 0.6, this.air.night);
    }
  }

  /** Where the combo readout sits: on the dark rear glass, in CSS pixels, so it never covers the road. */
  carAnchor(sim: Sim, alpha: number, out: { x: number; y: number }): void {
    const p = sim.player;
    const v = this.camera.view;
    if (v === 'hood' || v === 'cockpit') {
      out.x = this.w * 0.5;
      out.y = this.h * (v === 'hood' ? 0.8 : 0.66);
      return;
    }
    this.anchor.set(lerp(p.prevD, p.d, alpha), p.car.height * 0.82, v === 'heli' ? 4 : 0.95).project(this.camera.cam);
    out.x = (this.anchor.x * 0.5 + 0.5) * this.w;
    out.y = (0.5 - this.anchor.y * 0.5) * this.h;
  }
}
