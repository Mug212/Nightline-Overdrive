import {
  type BufferGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial,
} from 'three';
import { PLAYER_CAR, VEHICLES } from '../config/vehicles';
import { lerp } from '../core/math';
import type { Player } from '../sim/Player';
import { MAX_VEHICLES } from '../sim/Traffic';
import { LaneState, type Vehicle } from '../sim/types';
import { bendable } from './bend';
import { heroGeometry, heroShadow, trafficGeometry, wheelGeometry } from './carGeometry';
import type { Glows } from './Glows';

/** Muted on purpose: light and shape separate traffic from the road, not candy colours. */
const PAINTS: [number, number, number][] = [
  [0.62, 0.64, 0.67], [0.3, 0.33, 0.38], [0.75, 0.74, 0.7], [0.12, 0.2, 0.36],
  [0.4, 0.09, 0.07], [0.16, 0.17, 0.19], [0.5, 0.42, 0.3], [0.2, 0.3, 0.27],
];
/** Red clips to orange in the ACES curve above about 1, so extra brightness comes from the halo. */
const TAIL_GLOW = 0.42;
const BRAKE_GLOW = 0.9;
const HERO_PAINT: [number, number, number] = [0.78, 0.8, 0.84];

const carMaterial = (): MeshLambertMaterial =>
  bendable(new MeshLambertMaterial({ vertexColors: true }), {
    key: 'car',
    // aLamp: head, tail, left blinker, right blinker brightness.
    vertexPars: `
      attribute float aPart;
      attribute vec3 aPaint;
      attribute vec4 aLamp;
      varying vec3 vEmit;`,
    vertexColor: `
      if (aPart > 0.5 && aPart < 1.5) vColor.rgb *= aPaint;
      vEmit = vec3(0.0);
      if (aPart > 1.5 && aPart < 2.5) vEmit = vColor.rgb * vec3(0.92, 0.96, 1.0) * aLamp.x;
      else if (aPart > 2.5 && aPart < 3.5) { vColor.rgb = vec3(0.30, 0.01, 0.01); vEmit = vec3(1.0, 0.012, 0.008) * aLamp.y; }
      else if (aPart > 3.5) { vColor.rgb = vec3(0.35, 0.16, 0.02); vEmit = vec3(1.0, 0.42, 0.04) * (aPart < 4.5 ? aLamp.z : aLamp.w); }`,
    fragmentPars: 'varying vec3 vEmit;',
    fragmentEmissive: 'totalEmissiveRadiance += vEmit;',
  });

class Fleet {
  readonly mesh: InstancedMesh;
  private paint: InstancedBufferAttribute;
  private lamp: InstancedBufferAttribute;
  n = 0;

  constructor(geo: BufferGeometry, mat: MeshLambertMaterial, readonly capacity: number) {
    this.paint = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.lamp = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.paint.setUsage(DynamicDrawUsage);
    this.lamp.setUsage(DynamicDrawUsage);
    geo.setAttribute('aPaint', this.paint);
    geo.setAttribute('aLamp', this.lamp);
    this.mesh = new InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
  }

  push(m: Matrix4, paint: [number, number, number], head: number, tail: number, left: number, right: number): void {
    if (this.n >= this.capacity) return;
    m.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    this.paint.setXYZ(this.n, paint[0], paint[1], paint[2]);
    this.lamp.setXYZW(this.n, head, tail, left, right);
    this.n++;
  }

  flush(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.paint.needsUpdate = true;
    this.lamp.needsUpdate = true;
    this.n = 0;
  }
}

const m = new Matrix4();
const r = new Matrix4();

/** Draws every vehicle from interpolated simulation state. */
export class Cars {
  readonly group = new Group();
  readonly body = new Group();
  private fleets: Fleet[];
  private hero: Fleet;
  private wheels: Mesh[] = [];
  private steerWheels: Group[] = [];
  private car = new Group();
  private heroLit = 0;

  constructor(private glows: Glows) {
    const mat = carMaterial();
    this.fleets = VEHICLES.map((v) => new Fleet(trafficGeometry(v.kind), mat, MAX_VEHICLES));
    for (const f of this.fleets) this.group.add(f.mesh);

    this.hero = new Fleet(heroGeometry(), mat, 1);
    this.body.add(this.hero.mesh);
    this.car.add(this.body);
    const wheelMat = bendable(new MeshLambertMaterial({ vertexColors: true }));
    this.car.add(new Mesh(heroShadow(), wheelMat));
    const wheelGeo = wheelGeometry();
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const hub = new Group();
      const wheel = new Mesh(wheelGeo, wheelMat);
      hub.position.set((x * PLAYER_CAR.track) / 2, PLAYER_CAR.wheelR, (z * PLAYER_CAR.wheelBase) / 2);
      hub.add(wheel);
      this.car.add(hub);
      this.wheels.push(wheel);
      if (z < 0) this.steerWheels.push(hub);
    }
    this.group.add(this.car);
  }

  update(player: Player, cars: readonly Vehicle[], alpha: number, time: number, dt: number): void {
    const ps = lerp(player.prevS, player.s, alpha);
    this.updateHero(player, alpha, dt);
    // 1.5 Hz: a normal indicator, and safely under three flashes a second.
    const blink = (time * 1.5) % 1 < 0.55 ? 1 : 0;
    this.glows.begin();
    if (this.heroLit) this.addHeroGlow();
    for (const c of cars) {
      if (!c.active) continue;
      const z = ps - lerp(c.prevS, c.s, alpha);
      if (z > 30) continue;
      const x = lerp(c.prevD, c.d, alpha);
      const heading = c.dir === 1 ? 0 : Math.PI;
      // Lean into a lane change so it reads as intent, not sliding.
      const drift = c.laneState === LaneState.Move ? -Math.atan2(c.d - c.prevD, Math.max(c.v, 8) / 60) : 0;
      m.makeRotationY(heading + drift - c.yaw);
      m.setPosition(x, 0, z);
      const moving = c.laneState !== LaneState.Cruise ? Math.sign(c.lane - c.fromLane) : 0;
      const left = moving < 0 ? blink * 4 : 0;
      const right = moving > 0 ? blink * 4 : 0;
      const tail = c.braking ? BRAKE_GLOW : TAIL_GLOW;
      this.fleets[c.type]!.push(m, PAINTS[c.paint]!, 5, tail, left, right);
      this.addGlows(c, x, z, left, right);
    }
    for (const f of this.fleets) f.flush();
    this.glows.end();
  }

  /** The player's light bar blooms under braking. */
  private addHeroGlow(): void {
    const { position, rotation } = this.car;
    const back = PLAYER_CAR.halfL + 0.15;
    for (const side of [-0.6, 0.6]) {
      const x = position.x + Math.cos(rotation.y) * side + Math.sin(rotation.y) * back;
      const z = -Math.sin(rotation.y) * side + Math.cos(rotation.y) * back;
      this.glows.add(x, 0.78 + this.body.position.y, z, 1, 0.03, 0.02, 1.5, 0.9);
    }
  }

  /** Lamps stay visible as points far beyond the range where the bodies are readable. */
  private addGlows(c: Vehicle, x: number, z: number, left: number, right: number): void {
    const w = c.halfW * 0.78;
    const y = VEHICLES[c.type]!.height * (c.halfL > 5 ? 0.27 : 0.46);
    if (c.dir === -1) {
      const face = z + c.halfL + 0.15;
      this.glows.add(x - w, y, face, 0.86, 0.93, 1, 1.5, 1.25);
      this.glows.add(x + w, y, face, 0.86, 0.93, 1, 1.5, 1.25);
      return;
    }
    const face = z + c.halfL + 0.12;
    const b = c.braking ? 1.3 : 0.62;
    const size = c.braking ? 1.5 : 0.95;
    this.glows.add(x - w, y, face, 1, 0.03, 0.02, size, b);
    this.glows.add(x + w, y, face, 1, 0.03, 0.02, size, b);
    if (left > 0) this.glows.add(x - w * 1.15, y - 0.1, face, 1, 0.5, 0.08, 1.5, 1.5);
    if (right > 0) this.glows.add(x + w * 1.15, y - 0.1, face, 1, 0.5, 0.08, 1.5, 1.5);
  }

  private updateHero(p: Player, alpha: number, dt: number): void {
    const x = lerp(p.prevD, p.d, alpha);
    const yaw = lerp(p.prevYaw, p.yaw, alpha);
    this.car.position.set(x, 0, 0);
    this.car.rotation.y = -yaw;
    this.body.position.y = lerp(p.prevHeave, p.heave, alpha);
    this.body.rotation.x = lerp(p.prevPitch, p.pitch, alpha);
    this.body.rotation.z = lerp(p.prevRoll, p.roll, alpha);
    // Above ~100 km/h a real spin rate aliases into a slow backwards roll, so cap what is drawn.
    const maxStep = 0.9;
    const step = Math.min((p.v / PLAYER_CAR.wheelR) * dt, maxStep);
    for (const w of this.wheels) w.rotation.x -= step;
    for (const h of this.steerWheels) h.rotation.y = -p.steer * 0.3 + p.driftAngle * 0.9;

    const lit = p.braking || p.crashed;
    this.hero.push(r.identity(), HERO_PAINT, 5, lit ? BRAKE_GLOW : TAIL_GLOW, 0, 0);
    this.hero.flush();
    this.heroLit = lit ? 1 : 0;
  }
}

