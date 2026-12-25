import { LANES, LANE_W, laneCentre } from '../config/road';
import { KMH, TUNING } from '../config/tuning';
import { VEHICLES } from '../config/vehicles';
import { clamp, lerp, smoothstep } from '../core/math';
import type { Rng } from '../core/Rng';
import type { Player } from './Player';
import { LaneState, type Vehicle } from './types';

export const MAX_VEHICLES = 56;
const PAINTS = 8;
const PARKED_BEHIND = 160;

const newVehicle = (): Vehicle => ({
  active: false,
  id: 0,
  type: 0,
  dir: 1,
  halfL: 2,
  halfW: 1,
  s: 0,
  prevS: 0,
  d: 0,
  prevD: 0,
  v: 0,
  cruise: 0,
  lane: 0,
  fromLane: 0,
  laneState: LaneState.Cruise,
  laneT: 0,
  accel: 0,
  braking: false,
  wanderPhase: 0,
  paint: 0,
  minGap: Infinity,
  settled: false,
  yaw: 0,
  yawRate: 0,
  slide: 0,
});

/**
 * Traffic that is dense but always passable.
 *
 * The fairness rule: vehicles on one side of the road form a single stream ordered by distance.
 * Two neighbours in different lanes always keep a "weave gap": the distance the player covers,
 * relative to them, in the time a lane change needs. So the player's own side never becomes a
 * wall, whatever the oncoming side is doing. The gap is set at spawn and maintained by driving.
 */
export class Traffic {
  readonly cars: Vehicle[] = Array.from({ length: MAX_VEHICLES }, newVehicle);
  private nextId = 1;
  private gap: [number, number] = [0, 0];
  private lastLane: [number, number] = [0, 0];
  /** Menu scene: the player is parked, so traffic on their side has to arrive from behind. */
  parked = false;

  constructor(private rng: Rng) {}

  /** Which two lanes run with the player. driveSide 1 is right-hand traffic, -1 is left-hand. */
  static isForward(lane: number, driveSide: 1 | -1): boolean {
    return lane >= LANES / 2 === (driveSide === 1);
  }

  reset(): void {
    for (const c of this.cars) c.active = false;
    this.nextId = 1;
    this.gap = [0, 0];
    this.lastLane = [0, 0];
  }

  /** Bumper-to-bumper distance the player needs to weave between two staggered cars. */
  static weaveGap(theirSpeedAlongRoad: number, difficulty: number, grip: number): number {
    const T = TUNING.traffic;
    // Slippery roads slow a lane change by about this much, so everyone leaves more room.
    const time = lerp(T.weaveTimeEasy, T.weaveTimeHard, difficulty) / (0.35 + 0.65 * grip);
    return (TUNING.speed.softCapKmh * KMH - theirSpeedAlongRoad) * time;
  }

  step(dt: number, time: number, player: Player, driveSide: 1 | -1, difficulty: number): void {
    this.spawnStream(1, player, driveSide, difficulty);
    this.spawnStream(-1, player, driveSide, difficulty);
    const T = TUNING.traffic;
    for (const c of this.cars) {
      if (!c.active) continue;
      this.drive(c, dt, player, difficulty);
      if (c.dir === 1 && c.yawRate === 0) this.changeLanes(c, dt, player, driveSide, difficulty);
      this.steer(c, dt, time);
      const rel = c.s - player.s;
      const behind = this.parked ? PARKED_BEHIND + 80 : T.despawnBehind;
      if (rel < -behind - c.halfL || rel > T.spawnAhead * 1.7) c.active = false;
    }
  }

  // --- Spawning -------------------------------------------------------------------------------

  private spawnStream(dir: 1 | -1, player: Player, driveSide: 1 | -1, difficulty: number): void {
    const T = TUNING.traffic;
    const k = dir === 1 ? 0 : 1;
    for (let guard = 0; guard < 12; guard++) {
      let lead: Vehicle | null = null;
      const fromBehind = this.parked && dir === 1;
      const way = fromBehind ? -1 : 1;
      for (const c of this.cars) if (c.active && c.dir === dir && (!lead || (c.s - lead.s) * way > 0)) lead = c;
      if (lead && (lead.s - player.s) * way > (fromBehind ? PARKED_BEHIND : T.spawnAhead)) return;
      const slot = this.cars.find(isFree);
      if (!slot) return;

      const spec = this.pickType(difficulty);
      const type = VEHICLES[spec]!;
      const sameLane = lead !== null && this.rng.chance(T.sameLaneChance);
      const inner = sameLane ? this.lastLane[k] : this.rng.chance(0.5) && lead === null ? 1 : 1 - this.lastLane[k];
      this.lastLane[k] = inner;
      const lane = laneIndex(inner === 1, dir, driveSide);

      const flow = dir === -1 ? T.oncomingKmh : inner === 1 ? T.innerLaneKmh : T.outerLaneKmh;
      const cruise = (flow * type.pace + this.rng.range(-T.speedJitterKmh, T.speedJitterKmh)) * KMH;

      let s: number;
      if (!lead) {
        const first = this.parked ? (dir === 1 ? 420 : -30) : T.firstCarAt + (dir === -1 ? 90 : 0);
        s = player.s + first + type.halfL;
      } else {
        this.gap[k] = sameLane ? this.rng.range(20, 46) : this.streamGap(dir, cruise, difficulty, player.grip);
        s = lead.s + (lead.halfL + type.halfL + this.gap[k]) * way;
      }

      slot.active = true;
      slot.id = this.nextId++;
      slot.type = spec;
      slot.dir = dir;
      slot.halfL = type.halfL;
      slot.halfW = type.halfW;
      slot.s = slot.prevS = s;
      slot.lane = slot.fromLane = lane;
      slot.d = slot.prevD = laneCentre(lane);
      slot.v = slot.cruise = cruise;
      slot.laneState = LaneState.Cruise;
      slot.laneT = 0;
      slot.accel = 0;
      slot.braking = false;
      slot.wanderPhase = this.rng.range(0, Math.PI * 2);
      slot.paint = this.rng.int(PAINTS);
      slot.minGap = Infinity;
      slot.settled = false;
      slot.yaw = slot.yawRate = slot.slide = 0;
    }
  }

  private streamGap(dir: 1 | -1, cruise: number, difficulty: number, grip: number): number {
    const T = TUNING.traffic;
    const spread = this.rng.range(1, lerp(T.spreadEasy, T.spreadHard, difficulty));
    if (dir === 1) return Traffic.weaveGap(cruise, difficulty, grip) * spread;
    const time = lerp(T.oncomingWeaveEasy, T.oncomingWeaveHard, difficulty);
    return (TUNING.speed.softCapKmh * KMH + cruise) * time * spread;
  }

  private pickType(difficulty: number): number {
    let total = 0;
    for (const v of VEHICLES) total += lerp(v.weight[0], v.weight[1], difficulty);
    let r = this.rng.next() * total;
    for (let i = 0; i < VEHICLES.length; i++) {
      r -= lerp(VEHICLES[i]!.weight[0], VEHICLES[i]!.weight[1], difficulty);
      if (r <= 0) return i;
    }
    return 1;
  }

  // --- Driving --------------------------------------------------------------------------------

  private drive(c: Vehicle, dt: number, player: Player, difficulty: number): void {
    if (c.yawRate !== 0) {
      c.v = Math.max(0, c.v - 9 * dt);
      c.accel = -9;
      c.braking = true;
      return;
    }
    // Intelligent Driver Model against the nearest leader in our lane, the player included.
    const maxA = 1.8;
    let accel = maxA * (1 - Math.pow(c.v / c.cruise, 4));
    let followA = Infinity;
    for (const o of this.cars) {
      if (!o.active || o === c || o.dir !== c.dir) continue;
      const centre = (o.s - c.s) * c.dir;
      if (centre <= 0) continue;
      const room = centre - o.halfL - c.halfL;
      if (sharesLane(c, o)) {
        followA = Math.min(followA, idm(c.v, c.cruise, room, o.v, maxA));
      } else if (c.dir === 1 && centre < 160 && c.s - player.s > -12) {
        // Keep the weave gap open to the car ahead in the other lane by easing off. Fast drivers
        // must give way too, or they drift alongside a truck and close both lanes.
        const need = Traffic.weaveGap(c.v, difficulty, player.grip) * 0.98;
        if (room < need) {
          const target = Math.max(o.v - (need - room) * 0.22, 12);
          followA = Math.min(followA, clamp((target - c.v) * 1.2, -3.2, maxA));
        }
      }
    }
    const pc = (player.s - c.s) * c.dir;
    if (pc > 0 && pc < 140 && Math.abs(player.d - c.d) < player.halfW + c.halfW + 0.1) {
      const pv = player.v * c.dir;
      // Oncoming drivers cannot follow the player, but they do brake for a wreck.
      if (c.dir === 1 || player.crashed) {
        followA = Math.min(followA, idm(c.v, c.cruise, pc - player.halfL - c.halfL, pv, maxA));
      }
    }
    accel = clamp(Math.min(accel, followA), -9, maxA);
    c.accel = accel;
    c.braking = c.braking ? accel < -0.5 : accel < -1.1;
    c.v = Math.max(0, c.v + accel * dt);
  }

  private steer(c: Vehicle, dt: number, time: number): void {
    c.s += c.v * c.dir * dt;
    if (c.yawRate !== 0) {
      c.yaw += c.yawRate * dt;
      c.d += c.slide * dt;
      const slow = Math.exp(-1.6 * dt);
      c.yawRate *= slow;
      c.slide *= slow;
      return;
    }
    const wander = Math.sin(time * 0.7 + c.wanderPhase) * TUNING.traffic.wander;
    if (c.laneState === LaneState.Move) {
      const t = smoothstep(c.laneT / TUNING.traffic.laneChangeTime);
      c.d = lerp(laneCentre(c.fromLane), laneCentre(c.lane), t) + wander;
    } else {
      c.d = laneCentre(c.laneState === LaneState.Signal ? c.fromLane : c.lane) + wander;
    }
  }

  // --- Lane changes ---------------------------------------------------------------------------

  private changeLanes(c: Vehicle, dt: number, player: Player, driveSide: 1 | -1, difficulty: number): void {
    const T = TUNING.traffic;
    if (c.laneState === LaneState.Cruise) {
      if (!this.rng.chance(T.laneChangePerSec * dt)) return;
      const target = Traffic.otherLane(c.lane, driveSide);
      if (!this.mayMove(c, target, player, difficulty, T.signalTime + T.laneChangeTime)) return;
      c.fromLane = c.lane;
      c.lane = target;
      c.laneState = LaneState.Signal;
      c.laneT = 0;
      return;
    }
    c.laneT += dt;
    if (c.laneState === LaneState.Signal) {
      if (c.laneT < T.signalTime) return;
      if (this.mayMove(c, c.lane, player, difficulty, T.laneChangeTime)) {
        c.laneState = LaneState.Move;
      } else {
        // Conditions changed while signalling: switch the blinker off and stay put.
        c.lane = c.fromLane;
        c.laneState = LaneState.Cruise;
      }
      c.laneT = 0;
    } else if (c.laneT >= T.laneChangeTime) {
      c.fromLane = c.lane;
      c.laneState = LaneState.Cruise;
      c.laneT = 0;
    }
  }

  private static otherLane(lane: number, driveSide: 1 | -1): number {
    const base = driveSide === 1 ? LANES / 2 : 0;
    return base + (1 - (lane - base));
  }

  /** True when the whole move ends before the player is within reaction distance and stays weavable. */
  private mayMove(c: Vehicle, target: number, player: Player, difficulty: number, seconds: number): boolean {
    const rel = c.s - c.halfL - player.s - player.halfL;
    if (rel < 0) return false;
    // Allow for the player firing nitro during the manoeuvre.
    const closing = Math.max(player.v, TUNING.speed.softCapKmh * KMH) + 8 - c.v;
    if (rel / closing < seconds + TUNING.traffic.reactionWindow) return false;
    const need = Traffic.weaveGap(c.v, difficulty, player.grip);
    for (const o of this.cars) {
      if (!o.active || o === c || o.dir !== c.dir) continue;
      const room = Math.abs(o.s - c.s) - o.halfL - c.halfL;
      if (o.laneState !== LaneState.Cruise && room < need * 2) return false;
      if (room < (o.lane === target ? 20 : need)) return false;
    }
    return true;
  }
}

const isFree = (c: Vehicle): boolean => !c.active;

const laneIndex = (inner: boolean, dir: 1 | -1, driveSide: 1 | -1): number => {
  const rightHalf = (dir === 1) === (driveSide === 1);
  if (rightHalf) return inner ? 2 : 3;
  return inner ? 1 : 0;
};

const sharesLane = (a: Vehicle, b: Vehicle): boolean => {
  if (a.lane === b.lane) return true;
  // A car occupies both lanes while it moves, and one that spun out blocks whatever it covers.
  if (a.laneState !== LaneState.Cruise && a.fromLane === b.lane) return true;
  if (b.laneState !== LaneState.Cruise && b.fromLane === a.lane) return true;
  return Math.abs(a.d - b.d) < LANE_W * 0.55;
};

const idm = (v: number, cruise: number, room: number, leadV: number, maxA: number): number => {
  const comfy = 2.6;
  const want = 4 + v * 0.62 + (v * (v - leadV)) / (2 * Math.sqrt(maxA * comfy));
  const r = Math.max(room, 0.5);
  return maxA * (1 - Math.pow(v / cruise, 4) - Math.pow(Math.max(want, 4) / r, 2));
};
