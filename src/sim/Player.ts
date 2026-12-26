import { CARS, type PlayerCar } from '../config/vehicles';
import { BARRIER_D, curvatureAt } from '../config/road';
import { KMH, TUNING } from '../config/tuning';
import { approach, clamp } from '../core/math';
import type { DriveInput, SimSink } from './types';

/** Top speed of each gear, km/h. */
const GEARS = [72, 108, 146, 188, 232, 278, 330];
const DOWNSHIFT_MARGIN = 14;

export class Player {
  car: PlayerCar = CARS.coupe;

  s = 0;
  prevS = 0;
  d = 0;
  prevD = 0;
  v = 0;
  /** Sideways speed, m/s. */
  vl = 0;
  steer = 0;

  yaw = 0;
  prevYaw = 0;
  roll = 0;
  prevRoll = 0;
  pitch = 0;
  prevPitch = 0;
  heave = 0;
  prevHeave = 0;

  accel = 0;
  gear = 1;
  /** 0 to 1 within the current gear. */
  rpm = 0;
  nitro = 0;
  nitroOn = false;
  braking = false;
  drifting = false;
  driftAngle = 0;

  crashed = false;
  crashTime = 0;

  /** Set by the weather: 1 is dry road, less is slippery. */
  grip = 1;
  /** Set by the weather: 0 calm to 1 storm. */
  wind = 0;
  /** Sideways push from the bend and the wind, m/s. */
  pull = 0;
  /** 0 to 1 while tucked in behind a vehicle. */
  draft = 0;
  /** 0 is a clean car, 1 is a wreck. */
  damage = 0;
  sinceTouch = 99;

  /** Set for one step whenever the car is rubbing the barrier. */
  touchedBarrier = false;

  private nitroArmed = true;
  private shiftT = 0;
  private rollV = 0;
  private pitchV = 0;
  private driftV = 0;
  private spin = 0;
  private barrierTick = 0;
  private lateralAccel = 0;

  reset(s: number, d: number, kmh: number): void {
    this.s = this.prevS = s;
    this.d = this.prevD = d;
    this.v = kmh * KMH;
    this.vl = this.steer = this.accel = 0;
    this.yaw = this.prevYaw = this.roll = this.prevRoll = 0;
    this.pitch = this.prevPitch = this.heave = this.prevHeave = 0;
    this.rollV = this.pitchV = this.driftV = this.driftAngle = this.spin = 0;
    this.nitro = TUNING.nitro.start;
    this.nitroOn = this.braking = this.drifting = this.crashed = false;
    this.nitroArmed = true;
    this.draft = this.damage = this.pull = 0;
    this.sinceTouch = 99;
    this.crashTime = this.shiftT = this.barrierTick = 0;
    this.gear = 1;
    while (this.gear < GEARS.length && kmh > GEARS[this.gear - 1]!) this.gear++;
    this.updateRpm(kmh);
  }

  park(d: number, yaw: number): void {
    this.d = this.prevD = d;
    this.yaw = this.prevYaw = yaw;
    this.v = 0;
  }

  get halfL(): number {
    return this.car.halfL;
  }

  get halfW(): number {
    return this.car.halfW;
  }

  /** Speed the engine alone can hold, m/s. */
  get topSpeed(): number {
    return TUNING.speed.softCapKmh * KMH * this.car.stats.top;
  }

  get kmh(): number {
    return this.v / KMH;
  }

  /** Returns true when the body has had enough. */
  hurt(amount: number): boolean {
    this.sinceTouch = 0;
    this.damage = Math.min(1, this.damage + amount);
    return this.damage >= 1;
  }

  addNitro(amount: number): void {
    this.nitro = clamp(this.nitro + amount, 0, 1);
  }

  savePrev(): void {
    this.prevS = this.s;
    this.prevD = this.d;
    this.prevYaw = this.yaw;
    this.prevRoll = this.roll;
    this.prevPitch = this.pitch;
    this.prevHeave = this.heave;
  }

  step(input: DriveInput, dt: number, sink: SimSink): void {
    if (this.crashed) {
      this.stepWreck(dt);
      return;
    }
    this.sinceTouch += dt;
    if (this.sinceTouch > TUNING.collision.repairAfter) {
      this.damage = Math.max(0, this.damage - TUNING.collision.repairPerSec * dt);
    }
    this.stepSteering(input, dt, sink);
    this.stepSpeed(input, dt, sink);
    this.s += this.v * dt;
    this.stepBarrier(dt, sink);
    this.stepBody(dt);
  }

  private stepSteering(input: DriveInput, dt: number, sink: SimSink): void {
    const T = TUNING.steer;
    const D = TUNING.drift;
    const kmh = this.kmh;
    const want = clamp(input.steer, -1, 1);

    const growing = Math.abs(want) > Math.abs(this.steer) || want * this.steer < 0;
    this.steer = approach(this.steer, want, dt / (growing ? T.attack : T.release));

    const canDrift = input.brake && kmh > D.minKmh;
    const wasDrifting = this.drifting;
    this.drifting = canDrift && Math.abs(this.steer) > (wasDrifting ? 0.1 : D.minSteer);
    if (this.drifting !== wasDrifting) sink.drift(this.drifting);
    const { slide, lateral, response } = this.car.stats;
    const driftTarget = this.drifting ? this.steer * D.maxAngle * slide : 0;
    this.driftV += ((driftTarget - this.driftAngle) * D.stiffness - this.driftV * D.damping) * dt;
    this.driftAngle += this.driftV * dt;
    if (this.drifting) this.addNitro((D.nitroPerSec * dt * Math.abs(this.driftAngle)) / D.maxAngle);

    const grip = this.grip;
    const lowSpeed = Math.min(1, kmh / T.lateralFullKmh);
    const taper = 1 - T.highSpeedTaper * clamp((kmh - 200) / 110, 0, 1);
    const boost = this.drifting ? D.slideBoost : input.brake ? T.brakeBoost : 1;
    const target = this.steer * T.lateralMax * lateral * lowSpeed * taper * boost * (0.5 + 0.5 * grip) + this.sidePush(grip);
    const blend = 1 - Math.exp((-dt * grip) / (T.response * response));
    const maxDelta = T.gripAccel * grip * dt;
    const dv = clamp((target - this.vl) * blend, -maxDelta, maxDelta);
    this.vl += dv;
    this.lateralAccel = dv / dt;
    this.d += this.vl * dt;
  }

  /** Bends throw the car outward and gusts shove it. Slippery roads make both worse. */
  private sidePush(grip: number): number {
    const T = TUNING.steer;
    const bend = (-curvatureAt(this.s) * this.v * this.v * T.curvePull) / grip;
    const gust = Math.sin(this.s * 0.011) * Math.sin(this.s * 0.0037 + 1.3);
    this.pull = bend + this.wind * T.windPush * gust;
    return this.pull;
  }

  private stepSpeed(input: DriveInput, dt: number, sink: SimSink): void {
    const T = TUNING.speed;
    const N = TUNING.nitro;
    const { stats } = this.car;
    const cap = this.topSpeed;
    const floor = T.brakeFloorKmh * KMH;

    // Nitro must be released and pressed again after running dry, so it does not stutter.
    if (!input.nitro) this.nitroArmed = true;
    const wasOn = this.nitroOn;
    this.nitroOn =
      input.nitro && !input.brake && this.nitroArmed && (wasOn ? this.nitro > 0 : this.nitro >= N.minToFire);
    if (wasOn && !this.nitroOn && this.nitro <= 0) this.nitroArmed = false;
    if (this.nitroOn !== wasOn) {
      if (this.nitroOn) this.v += T.nitroKick;
      sink.nitro(this.nitroOn);
    }

    this.braking = input.brake;
    let a: number;
    if (input.brake) {
      a = -T.brakeDecel * stats.brake * this.grip * (this.drifting ? TUNING.drift.brakeScale : 1);
      if (this.v <= floor) a = Math.min(2, (floor - this.v) / dt);
    } else if (this.nitroOn) {
      this.nitro = Math.max(0, this.nitro - (N.burnPerSec / stats.tank) * dt);
      a = T.nitroAccel * Math.max(0, 1 - Math.pow(this.v / (T.nitroCapKmh * KMH * stats.top), 4));
    } else if (this.v > cap) {
      a = -(this.v - cap) * T.overCapDrag - 0.8;
    } else if (input.throttle) {
      a = T.accel * stats.accel * (1 - Math.pow(this.v / cap, T.accelCurve));
      if (this.shiftT > 0) a *= 1 - T.shiftCutDepth;
      a += this.draft * TUNING.draft.pull * stats.draft * Math.max(0, 1 - this.v / (cap * 1.08));
    } else {
      a = this.v > floor ? -T.coastDecel : 0;
    }
    this.shiftT = Math.max(0, this.shiftT - dt);
    const before = this.v;
    this.v = Math.max(0, this.v + a * dt);
    if (input.brake && before > floor && this.v < floor) this.v = floor;
    this.accel = (this.v - before) / dt;
    this.stepGearbox(sink);
  }

  private stepGearbox(sink: SimSink): void {
    const kmh = this.kmh;
    if (this.gear < GEARS.length && kmh > GEARS[this.gear - 1]!) {
      this.gear++;
      this.shiftT = TUNING.speed.shiftCut;
      sink.gear(this.gear, true);
    } else if (this.gear > 1 && kmh < GEARS[this.gear - 2]! - DOWNSHIFT_MARGIN) {
      this.gear--;
      sink.gear(this.gear, false);
    }
    this.updateRpm(kmh);
  }

  private updateRpm(kmh: number): void {
    const low = this.gear > 1 ? GEARS[this.gear - 2]! * 0.62 : 0;
    this.rpm = clamp((kmh - low) / (GEARS[this.gear - 1]! - low), 0, 1);
  }

  /** How far out the car can sit before a corner touches, given how far it is turned. */
  private barrierLimit(angle: number): number {
    return BARRIER_D - this.halfW * Math.abs(Math.cos(angle)) - this.halfL * 0.92 * Math.abs(Math.sin(angle));
  }

  private stepBarrier(dt: number, sink: SimSink): void {
    const C = TUNING.collision;
    const limit = this.barrierLimit(this.driftAngle);
    this.barrierTick = Math.max(0, this.barrierTick - dt);
    this.touchedBarrier = Math.abs(this.d) > limit;
    if (!this.touchedBarrier) return;
    const side = Math.sign(this.d);
    const outward = this.vl * side;
    this.d = side * limit;
    if (outward > 1.2) {
      this.v *= 1 - C.barrierSpeedLoss * Math.min(1, outward / 6);
      this.vl = -side * outward * 0.3;
      this.rollV += side * outward * 0.12;
      this.barrierTick = 0.2;
      sink.scrape(side, outward > 5, true);
      if (outward > 3) this.hurt(C.damageBarrier * Math.min(1, outward / 6));
    } else {
      this.vl = Math.min(outward, 0) * side;
      if (this.v > TUNING.speed.brakeFloorKmh * KMH) this.v -= C.barrierDragPerSec * dt;
      if (this.barrierTick === 0) {
        this.barrierTick = 0.2;
        sink.scrape(side, false, true);
      }
    }
  }

  /** A side touch with another vehicle: shove away, shake the body, lose a little speed. */
  scrapeOff(side: number, hard: boolean): void {
    const C = TUNING.collision;
    this.v *= 1 - C.scrapeSpeedLoss * (hard ? 1.6 : 1);
    this.vl = -side * C.bounce * (hard ? 1.35 : 1);
    this.rollV += side * (hard ? 1.1 : 0.6);
  }

  bumpTo(v: number): void {
    this.pitchV -= (this.v - v) * 0.12;
    this.v = v;
  }

  crash(side: number, impact: number): void {
    this.crashed = true;
    this.crashTime = 0;
    this.nitroOn = this.drifting = this.braking = false;
    this.spin = (side || 1) * clamp(impact * 0.055, 0.8, 4.2);
    this.v *= 0.42;
    this.vl = -(side || 1) * clamp(impact * 0.05, 1, 4);
    this.pitchV = -clamp(impact * 0.045, 0.6, 2.6);
    this.rollV = (side || 1) * 1.6;
  }

  private stepWreck(dt: number): void {
    this.crashTime += dt;
    this.v = Math.max(0, this.v - (9 + this.v * 0.35) * dt);
    const slow = Math.exp(-1.5 * dt);
    this.vl *= slow;
    this.spin *= slow;
    this.d += this.vl * dt;
    this.s += this.v * dt;
    const limit = this.barrierLimit(this.yaw);
    if (Math.abs(this.d) > limit) {
      this.d = Math.sign(this.d) * limit;
      this.vl *= -0.3;
    }
    this.accel = 0;
    this.lateralAccel = 0;
    this.yaw += this.spin * dt;
    this.heave = Math.max(0, Math.sin(Math.min(this.crashTime * 5, Math.PI)) * 0.22);
    this.stepSprings(0, 0, dt);
  }

  private stepBody(dt: number): void {
    const B = TUNING.body;
    // Yaw follows the real path angle, exaggerated a little. Positive yaw points right.
    const path = Math.atan2(this.vl, Math.max(this.v, 18)) * B.yawGain;
    this.yaw = path + this.steer * B.yawLead + this.driftAngle;
    const rollTarget = -(this.vl * B.rollPerLateral + this.lateralAccel * B.rollPerAccel) - curvatureAt(this.s) * this.v * this.v * B.curveLean;
    const pitchTarget = clamp(this.accel, -22, 22) * B.pitchPerAccel;
    this.stepSprings(rollTarget, pitchTarget, dt);
    this.heave = -Math.abs(this.roll) * 0.25 + Math.sin(this.s * 0.31) * B.heave + Math.sin(this.s * 0.173) * B.heave;
  }

  private stepSprings(rollTarget: number, pitchTarget: number, dt: number): void {
    const B = TUNING.body;
    this.rollV += ((rollTarget - this.roll) * B.rollStiffness - this.rollV * B.rollDamping) * dt;
    this.roll = clamp(this.roll + this.rollV * dt, -0.3, 0.3);
    this.pitchV += ((pitchTarget - this.pitch) * B.pitchStiffness - this.pitchV * B.pitchDamping) * dt;
    this.pitch = clamp(this.pitch + this.pitchV * dt, -0.2, 0.2);
  }
}
