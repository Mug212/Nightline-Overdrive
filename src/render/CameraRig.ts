import { PerspectiveCamera } from 'three';
import { TUNING } from '../config/tuning';
import { clamp, damp, lerp } from '../core/math';
import type { ViewSetting } from '../safety/SafeStorage';
import type { PlayerCar } from '../config/vehicles';
import type { Player } from '../sim/Player';
import { bendAt } from './bend';

export type View = ViewSetting;
export const VIEWS: readonly View[] = ['chase', 'hood', 'cockpit', 'heli'];
/** Where the driver's eyes are, on the car's own axes. x is flipped for right-hand drive. */
export const EYE = { x: 0.36, y: 1.025, z: 0.25 };

/** Every way to watch the car. One camera, so nothing else needs to know which view is on. */
export class CameraRig {
  readonly cam = new PerspectiveCamera(TUNING.camera.fovMin, 1, 0.08, 1500);
  view: View = 'chase';
  /** 1 when the driver sits on the right. */
  seat: 1 | -1 = -1;
  reducedMotion = false;
  /** 0 to 1 in OVERDRIVE. */
  over = 0;
  private x = 0;
  private look = 0;
  private fov = TUNING.camera.fovMin;
  private kick = 0;
  private punch = 0;
  private surge = 0;
  private swing = 0;
  private head = 0;
  private t = 0;
  private portrait = false;
  private seatUp = 0;
  private seatIn = 1;
  private roof = 0;
  private orbit = 0;
  /** The garage: one car on an empty road, turned by hand. */
  showroom = false;
  private turn = 2.45;
  private goal = 2.45;
  private lift = 0.2;
  private liftGoal = 0.2;
  /** Seconds since the player last touched the picture. */
  private idle = 0;
  private free = { x0: 0, y0: 0, x1: 1, y1: 1 };

  get inside(): boolean {
    return this.view === 'cockpit';
  }

  /** A higher seat, and a chase camera that still sees over the roof. */
  fit(car: PlayerCar): void {
    this.seatUp = car.lift;
    this.seatIn = car.cabin;
    this.roof = Math.max(0, car.height - 1.27);
  }

  resize(aspect: number): void {
    this.cam.aspect = aspect;
    this.portrait = aspect < 0.9;
    this.cam.updateProjectionMatrix();
  }

  snap(p: Player): void {
    this.x = p.d * TUNING.camera.lateralFollow;
    this.look = p.d;
    this.kick = this.punch = this.surge = this.swing = this.head = 0;
    this.fov = 0;
  }

  /** A short shove for impacts and scrapes, 0 to 1. */
  /** Flung out of a slipstream: the view opens for a moment. */
  fling(): void {
    this.kick = Math.min(1, this.kick + 0.8);
  }

  hit(amount: number): void {
    if (!this.reducedMotion) this.punch = Math.min(1, Math.max(this.punch, amount));
  }

  private setFov(fov: number, dt: number): void {
    this.fov = this.fov === 0 ? fov : damp(this.fov, fov, 7, dt);
    if (Math.abs(this.cam.fov - this.fov) < 0.005) return;
    this.cam.fov = this.fov;
    this.cam.updateProjectionMatrix();
  }

  /** Low three-quarter view: the parked car on the right, traffic streaming away on the left. */
  private menuShot(d: number, dt: number): void {
    this.orbit += dt * 0.16;
    const sway = this.reducedMotion ? 0 : Math.sin(this.orbit);
    const wide = !this.portrait;
    this.cam.up.set(0, 1, 0);
    // The title covers the left half, so the car has to fit into what is left of a narrow frame.
    const room = wide ? clamp((this.cam.aspect - 1.3) / 0.5, 0, 1) : 0;
    this.cam.position.set(d + (wide ? -2.4 : -1.5) + sway * 0.3, wide ? 0.72 : 1.3, wide ? lerp(9.4, 8.0, room) : 9.2);
    this.cam.lookAt(d + (wide ? lerp(-1.9, -2.2, room) : 0.12) + sway * 0.1, wide ? 1.2 : 0.05, 0);
    this.fov = 0;
    this.cam.fov = wide ? 40 : 58;
    this.cam.updateProjectionMatrix();
  }

  /** The part of the picture that no panel covers. */
  frame(x0: number, y0: number, x1: number, y1: number): void {
    Object.assign(this.free, { x0, y0, x1: Math.max(x0 + 0.1, x1), y1: Math.max(y0 + 0.1, y1) });
  }

  /** Turns to an angle by the shorter way. 0 looks at the tail, half a turn at the nose. */
  face(angle: number): void {
    this.goal = angle + Math.round((this.turn - angle) / (2 * Math.PI)) * 2 * Math.PI;
    this.liftGoal = 0.2;
    this.idle = 0;
  }

  spin(x: number, y: number): void {
    this.goal -= x * 4.2;
    this.liftGoal = clamp(this.liftGoal + y * 1.4, 0.05, 0.75);
    this.idle = 0;
  }

  private garageShot(d: number, dt: number): void {
    const { cam, free } = this;
    this.idle += dt;
    // Slowly round and round when nobody is turning it, as on a motor show stand.
    if (this.idle > 5 && !this.reducedMotion) this.goal -= dt * 0.12 * Math.min(1, (this.idle - 5) / 2);
    this.turn = damp(this.turn, this.goal, 7, dt);
    this.lift = damp(this.lift, this.liftGoal, 7, dt);
    const fw = free.x1 - free.x0, fh = free.y1 - free.y0;
    // A narrow picture needs a wide lens, or the camera would stand behind the barrier.
    const fov = this.portrait ? 64 : 38;
    const tall = Math.tan((fov * Math.PI) / 360);
    const far = clamp(Math.max(2.3 / (tall * cam.aspect * fw), 1.15 / (tall * fh)) + 1.1, 4.6, 9);
    const up = this.lift + (this.portrait ? 0.12 : 0);
    const flat = Math.cos(up) * far;
    cam.position.set(d + Math.sin(this.turn) * flat, 0.62 + Math.sin(up) * far, Math.cos(this.turn) * flat);
    cam.up.set(0, 1, 0);
    cam.lookAt(d, 0.55, 0);
    this.fov = 0;
    cam.fov = fov;
    // Slides the picture so that the car stands in the middle of the free part.
    cam.setViewOffset(cam.aspect, 1, (0.5 - (free.x0 + free.x1) / 2) * cam.aspect, 0.5 - (free.y0 + free.y1) / 2, cam.aspect, 1);
  }

  update(p: Player, alpha: number, dt: number, onMenu: boolean): void {
    const C = TUNING.camera;
    this.t += dt;
    const d = lerp(p.prevD, p.d, alpha);
    if (onMenu && this.showroom) {
      this.garageShot(d, dt);
      return;
    }
    if (this.cam.view?.enabled) this.cam.clearViewOffset();
    if (onMenu) {
      this.menuShot(d, dt);
      return;
    }
    const s = lerp(p.prevS, p.s, alpha);
    const pace = clamp((p.kmh - 90) / (TUNING.speed.nitroCapKmh - 90), 0, 1);
    this.x = damp(this.x, d * C.lateralFollow, C.lateralLag, dt);
    this.look = damp(this.look, d, C.lateralLag * 0.8, dt);
    this.kick = damp(this.kick, p.nitroOn ? 1 : 0, p.nitroOn ? 6 : 2.2, dt);
    this.punch = damp(this.punch, 0, 6, dt);
    this.surge = damp(this.surge, p.crashed ? 0 : clamp(p.accel, -20, 20), 4.5, dt);
    this.swing = damp(this.swing, p.crashed ? 0 : p.driftAngle, 5, dt);
    this.head = damp(this.head, p.steer, 5, dt);

    const motion = this.reducedMotion ? 0.2 : 1;
    const fast = clamp((p.kmh - C.shakeStartKmh) / 150, 0, 1);
    const amp = (fast * fast + this.punch * 4.5) * motion;
    if (this.view === 'chase' || p.crashed) this.chase(p, s, alpha, dt, pace, amp, motion);
    else if (this.view === 'heli') this.heli(s, dt, pace, motion);
    else this.onboard(p, s, d, alpha, dt, pace, amp, motion);
  }

  /** Incommensurate sines read as vibration without looking like noise. */
  private jit(a: number, b: number): number {
    return (Math.sin(this.t * a) + Math.sin(this.t * b)) * 0.5;
  }

  private chase(p: Player, s: number, alpha: number, dt: number, pace: number, amp: number, motion: number): void {
    const C = TUNING.camera;
    const tall = this.portrait;
    this.setFov(
      lerp(C.fovMin, C.fovMax, Math.pow(pace, 1.1) * (motion < 1 ? 0.35 : 1)) + (this.kick * C.nitroFov + this.over * C.overFov) * motion + (tall ? C.portraitFov : 0), dt);
    const height = C.height + this.roof * 0.75 + (tall ? C.portraitHeight : 0);
    // Acceleration lets the car pull away, braking brings it back.
    const dist = C.distance + this.roof * 0.6 + (tall ? C.portraitDistance : 0) - C.dollyIn * pace + this.surge * C.surge * motion + this.kick * 0.5 * motion;
    const jx = this.jit(71, 47.3) * amp * C.shake;
    const jy = this.jit(83.1, 59.7) * amp * C.shake;
    const swing = this.swing * C.swing;
    this.cam.position.set(this.x + jx - Math.sin(swing) * dist, height + jy, Math.cos(swing) * dist);
    const ahead = C.lookAhead;
    const road = bendAt(s, ahead * 2.2, 0) * 0.42;
    const rise = bendAt(s, ahead * 2.2, 1) * 0.5;
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(this.look * 0.88 + road + jx * 0.5 + swing * 6, (tall ? 0.2 : 0.62) + this.roof * 0.5 + rise, -ahead);
    const roll = lerp(p.prevRoll, p.roll, alpha) * C.bank * motion;
    this.cam.rotateZ(-clamp(roll, -0.1, 0.1));
  }

  /** Bolted to the body, so every bump, dive and lean reaches the eye. */
  private onboard(p: Player, s: number, d: number, alpha: number, dt: number, pace: number, amp: number, motion: number): void {
    const C = TUNING.camera;
    const cockpit = this.view === 'cockpit';
    const yaw = lerp(p.prevYaw, p.yaw, alpha);
    const roll = lerp(p.prevRoll, p.roll, alpha);
    const pitch = lerp(p.prevPitch, p.pitch, alpha);
    const heave = lerp(p.prevHeave, p.heave, alpha);
    const base = (cockpit ? 62 : 68) + (this.portrait ? (cockpit ? 14 : 12) : 0);
    this.setFov(base + (pace * 14 + this.kick * C.nitroFov + this.over * C.overFov) * (motion < 1 ? 0.35 : 1), dt);
    const shake = C.hoodShake * (cockpit ? 0.55 : 1);
    const buzz = (0.12 + pace * 0.5) * motion;
    const jx = this.jit(71, 47.3) * amp * shake;
    const jy = this.jit(97, 61.7) * (amp + buzz) * shake;
    // The driver's head lags the car a little under load.
    const lx = cockpit ? EYE.x * this.seatIn * this.seat - p.vl * 0.006 * motion : 0;
    const ly = (cockpit ? EYE.y : 1.12) + this.seatUp;
    const lz = cockpit ? EYE.z + this.surge * 0.0022 * motion : -0.62;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cam = this.cam;
    cam.position.set(d + lx * cy - lz * sy + jx, ly + heave + jy - lx * roll, lz * cy + lx * sy);
    const road = bendAt(s, 40, 0);
    const rise = bendAt(s, 60, 1);
    // Look where the road and the wheel are going, not where the bumper points.
    const aim = yaw * 0.75 + Math.atan2(road, 40) * 0.8 + this.head * 0.035;
    cam.up.set(0, 1, 0);
    cam.rotation.order = 'YXZ';
    cam.rotation.set(Math.atan2(rise, 60) - (cockpit ? 0.045 : 0.06) + pitch * 0.55 * motion + jy * 0.6, -aim, -roll * (cockpit ? 0.55 : 0.8) * motion);
  }

  /** The news helicopter: a long lens, a human operator and a searchlight. */
  private heli(s: number, dt: number, pace: number, motion: number): void {
    this.orbit += dt * 0.23;
    const tall = this.portrait;
    this.setFov((tall ? 62 : 44) + pace * 6 * motion, dt);
    const sway = motion < 1 ? 0 : 1;
    const x = this.x * 0.7 + (Math.sin(this.orbit) * 3.6 + Math.sin(this.orbit * 2.3) * 0.8) * sway;
    const y = (tall ? 25 : 20) + Math.sin(this.orbit * 0.7) * 1.6 * sway;
    const z = (tall ? 19 : 23) + Math.cos(this.orbit * 0.6) * 1.5 * sway;
    this.cam.position.set(x, y, z);
    this.cam.up.set(0, 1, 0);
    const lead = tall ? -19 : -17;
    this.cam.lookAt(this.look * 0.85 + bendAt(s, -lead, 0) + this.jit(1.7, 2.9) * 0.25 * sway, this.jit(2.1, 1.3) * 0.2 * sway, lead);
    this.cam.rotateZ(Math.sin(this.orbit * 0.8) * 0.02 * sway + this.punch * 0.02 * this.jit(40, 31));
  }
}
