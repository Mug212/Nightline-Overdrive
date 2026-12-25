import { PerspectiveCamera } from 'three';
import { TUNING } from '../config/tuning';
import { clamp, damp, lerp } from '../core/math';
import type { Player } from '../sim/Player';
import { bendAt } from './bend';

export class ChaseCamera {
  readonly cam = new PerspectiveCamera(TUNING.camera.fovMin, 1, 0.2, 900);
  reducedMotion = false;
  private x = 0;
  private look = 0;
  private fov = TUNING.camera.fovMin;
  private kick = 0;
  private punch = 0;
  private t = 0;
  private portrait = false;
  private orbit = 0;

  resize(aspect: number): void {
    this.cam.aspect = aspect;
    this.portrait = aspect < 0.9;
    this.cam.updateProjectionMatrix();
  }

  snap(p: Player): void {
    this.x = p.d * TUNING.camera.lateralFollow;
    this.look = p.d;
    this.kick = this.punch = 0;
    this.fov = TUNING.camera.fovMin + (this.portrait ? TUNING.camera.portraitFov : 0);
  }

  /** A short shove for impacts and scrapes, 0 to 1. */
  hit(amount: number): void {
    if (!this.reducedMotion) this.punch = Math.min(1, Math.max(this.punch, amount));
  }

  /** Low three-quarter view: the parked car on the right, traffic streaming away on the left. */
  private menuShot(d: number, dt: number): void {
    this.orbit += dt * 0.16;
    const sway = this.reducedMotion ? 0 : Math.sin(this.orbit);
    const wide = !this.portrait;
    this.cam.position.set(d + (wide ? -1.1 : 0.4) + sway * 0.35, wide ? 1.15 : 1.5, wide ? 7.4 : 10.4);
    this.cam.lookAt(d + (wide ? -1.9 : -0.35) + sway * 0.1, wide ? 1.35 : -0.6, 0);
    this.fov = wide ? 48 : 58;
    this.cam.fov = this.fov;
    this.cam.updateProjectionMatrix();
  }

  update(p: Player, alpha: number, dt: number, onMenu: boolean): void {
    const C = TUNING.camera;
    this.t += dt;
    const d = lerp(p.prevD, p.d, alpha);
    const s = lerp(p.prevS, p.s, alpha);
    const kmh = p.kmh;
    const pace = clamp((kmh - TUNING.speed.openingKmh * 0.8) / (TUNING.speed.nitroCapKmh - TUNING.speed.openingKmh * 0.8), 0, 1);

    if (onMenu) {
      this.menuShot(d, dt);
      return;
    }
    this.x = damp(this.x, d * C.lateralFollow, C.lateralLag, dt);
    this.look = damp(this.look, d, C.lateralLag * 0.8, dt);
    this.kick = damp(this.kick, p.nitroOn ? 1 : 0, p.nitroOn ? 5 : 2.2, dt);
    this.punch = damp(this.punch, 0, 6, dt);

    const motion = this.reducedMotion ? 0.25 : 1;
    const fovWant =
      lerp(C.fovMin, C.fovMax, Math.pow(pace, 1.15) * (this.reducedMotion ? 0.35 : 1)) +
      this.kick * C.nitroFov * motion +
      (this.portrait ? C.portraitFov : 0);
    this.fov = damp(this.fov, fovWant, 7, dt);

    const height = C.height + (this.portrait ? C.portraitHeight : 0);
    const dist = C.distance + (this.portrait ? C.portraitDistance : 0) - C.dollyIn * pace + this.kick * 0.55 * motion;

    // Two incommensurate sines per axis read as vibration without looking like noise.
    const fast = clamp((kmh - C.shakeStartKmh) / 130, 0, 1);
    const amp = (C.shake * fast * fast + this.punch * 0.16) * motion;
    const jx = (Math.sin(this.t * 71) + Math.sin(this.t * 47.3)) * 0.5 * amp;
    const jy = (Math.sin(this.t * 83.1) + Math.sin(this.t * 59.7)) * 0.5 * amp;

    this.cam.position.set(this.x + jx, height + jy, dist);

    const ahead = C.lookAhead;
    const road = bendAt(s, ahead * 2.2, 0) * 0.42;
    const rise = bendAt(s, ahead * 2.2, 1) * 0.5;
    const tx = this.look * 0.86 + road;
    const ty = (this.portrait ? 0.2 : 0.75) + rise;
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(tx + jx * 0.5, ty, -ahead);
    const roll = lerp(p.prevRoll, p.roll, alpha) * C.bank * motion;
    this.cam.rotateZ(clamp(roll, -0.08, 0.08) * -1);

    if (Math.abs(this.cam.fov - this.fov) > 0.005) {
      this.cam.fov = this.fov;
      this.cam.updateProjectionMatrix();
    }
  }
}
