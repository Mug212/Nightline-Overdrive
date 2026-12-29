import { bendLimit, CHUNK_LENGTH, districtOf, isHairpin, LANES, LANE_W, laneCentre, route, straightFrom } from '../config/road';
import { KMH, TUNING } from '../config/tuning';
import { type Region, VEHICLES } from '../config/vehicles';
import { approach, clamp, lerp, smoothstep } from '../core/math';
import type { Rng } from '../core/Rng';
import type { Player, Works } from './Player';
import { LaneState, type PieceKind, type Vehicle } from './types';

export const MAX_VEHICLES = 56;
const PAINTS = 8;
const PARKED_BEHIND = 160;
/** Tunnels line up with the pieces the roadside is made of. */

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
  maxGap: 0,
  ttc: Infinity,
  dodge: Infinity,
  staged: false,
  halted: false,
  hazard: false,
  edge: 0,
  edgeTo: 0,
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
  region: Region = 'world';
  /** The set piece that is on, and the stretch of road it covers. */
  readonly staged: { kind: PieceKind | null; from: number; to: number } = { kind: null, from: 0, to: 0 };
  readonly works: Works = { on: false, s0: 0, s1: 0, side: 1 };
  readonly tunnel = { on: false, s0: 0, s1: 0 };
  /** Vehicles of the set piece that have yet to be put on the road. */
  private left = 0;
  side: 1 | -1 = 1;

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
    this.unstage();
    this.works.on = this.tunnel.on = false;
  }

  /** Middle of the way through the parted rows, m from the middle of the road. NaN when there is none. */
  corridor(player: Player): number {
    if (this.staged.kind !== 'sea') return NaN;
    const { from, to } = this.staged;
    return from - player.s < Math.max(player.v, 20) * 2.2 && player.s < to + 6 ? this.side * LANE_W : NaN;
  }

  /** Puts a set piece on the road, far enough ahead that everyone in between is gone when the player gets there. */
  stage(kind: PieceKind, player: Player): void {
    const D = TUNING.director, T = TUNING.traffic;
    this.unstage();
    let lead: Vehicle | null = null;
    for (const c of this.cars) if (c.active && c.dir === 1 && (!lead || c.s > lead.s)) lead = c;
    const far = Math.max(T.spawnAhead, lead ? lead.s - player.s : 0);
    const v = lead?.v ?? T.innerLaneKmh * KMH;
    // Where the player catches up with the farthest car, so that nobody has to queue at an obstacle.
    const caught = route.id === 'pass' ? Traffic.meet(player, player.s + far, lead ? lead.cruise : v) : player.s + (far * player.topSpeed) / Math.max(player.topSpeed - v, 20);
    const st = this.staged;
    st.kind = kind;
    if (kind === 'works') {
      st.from = straightFrom(caught + D.clearRun, D.worksLength, TUNING.hairpin.clear);
      st.to = st.from + D.worksLength;
      Object.assign(this.works, { on: true, s0: st.from, s1: st.to, side: this.side });
    } else if (kind === 'stalled') {
      st.from = st.to = straightFrom(caught + D.clearRun, 20, TUNING.hairpin.clear);
      this.left = 1;
    } else if (kind === 'tunnel') {
      st.from = Traffic.mouth(player);
      st.to = st.from + D.tunnelChunks * CHUNK_LENGTH;
      Object.assign(this.tunnel, { on: true, s0: st.from, s1: st.to });
    } else {
      // A convoy too close to the car behind it would make everyone queue up and shut both lanes.
      const room = Traffic.weaveGap(D.convoyKmh * KMH, 1, player) * 1.5;
      st.from = st.to = (lead ? lead.s + lead.halfL : player.s) + (kind === 'sea' ? 280 : room);
      this.left = kind === 'sea' ? D.seaPairs * 2 : D.convoy;
    }
  }

  /** The same on the pass, where everyone slows down again and again: both drive there in thought. */
  private static meet(player: Player, there: number, cruise: number): number {
    const H = TUNING.hairpin, dt = 0.25;
    let s = player.s, v = player.v, vc = cruise;
    for (let t = 0; t < 75 && s < there; t += dt) {
      v = Math.min(v + 5 * dt, player.topSpeed * 0.94, bendLimit(s, H.kmh * KMH, H.brake));
      vc = Math.min(vc + 1.4 * dt, cruise, bendLimit(there, H.trafficKmh * KMH, H.trafficBrake));
      s += v * dt;
      there += vc * dt;
    }
    return there;
  }

  /** Where a tunnel would begin. It starts out of sight. */
  private static mouth(player: Player): number {
    return Math.ceil((player.s + TUNING.traffic.spawnAhead * 1.25) / CHUNK_LENGTH) * CHUNK_LENGTH;
  }

  /** A tunnel needs ground around it, so there is none on the bridge, and it is too straight for a hairpin. */
  static tunnelFits(player: Player): boolean {
    const slot = Traffic.mouth(player) / CHUNK_LENGTH;
    for (let k = 0; k < TUNING.director.tunnelChunks; k++) if (districtOf(slot + k) === 'bridge' || isHairpin(slot + k)) return false;
    return true;
  }

  unstage(): void {
    this.staged.kind = null;
    this.left = 0;
  }

  /** Bumper-to-bumper distance the player needs to weave between two staggered cars. */
  static weaveGap(theirSpeedAlongRoad: number, difficulty: number, player: Player): number {
    const T = TUNING.traffic;
    // Slippery roads slow a lane change by about this much, so everyone leaves more room.
    const time = lerp(T.weaveTimeEasy, T.weaveTimeHard, difficulty) / ((0.35 + 0.65 * player.grip) * Math.min(1, player.car.stats.lateral));
    return (player.topSpeed - theirSpeedAlongRoad) * time;
  }

  step(dt: number, time: number, player: Player, driveSide: 1 | -1, difficulty: number): void {
    if (this.works.on && player.s > this.works.s1 + 60) this.works.on = false;
    if (this.tunnel.on && player.s > this.tunnel.s1 + 120) this.tunnel.on = false;
    this.spawnStaged(driveSide);
    if (this.staged.kind) this.follow(player);
    this.spawnStream(1, player, driveSide, difficulty);
    this.spawnStream(-1, player, driveSide, difficulty);
    const T = TUNING.traffic;
    for (const c of this.cars) {
      if (!c.active) continue;
      this.drive(c, dt, player, difficulty);
      if (c.dir === 1 && c.yawRate === 0 && !c.staged) this.changeLanes(c, dt, player, driveSide, difficulty);
      this.steer(c, dt, time);
      const rel = c.s - player.s;
      const behind = this.parked ? PARKED_BEHIND + 80 : T.despawnBehind;
      if (rel < -behind - c.halfL || (rel > T.spawnAhead * 1.7 && !c.staged)) c.active = false;
    }
  }

  // --- Set pieces -----------------------------------------------------------------------------

  private spawnStaged(driveSide: 1 | -1): void {
    const st = this.staged, D = TUNING.director;
    while (this.left > 0) {
      const slot = this.cars.find(isFree);
      if (!slot) return;
      const kind = st.kind!;
      const total = kind === 'sea' ? D.seaPairs * 2 : kind === 'convoy' ? D.convoy : 1;
      const i = total - this.left;
      const spec = this.pickType(0.6, kind === 'convoy');
      const type = VEHICLES[spec]!;
      // The two cars of a pair stand side by side, almost.
      const pair = kind === 'sea' && i % 2 === 1;
      const s = i === 0 ? st.from + type.halfL : pair ? st.to - type.halfL - this.rng.range(0, 1) : st.to + type.halfL + (kind === 'sea' ? this.rng.range(9, 13) : this.rng.range(18, 25));
      const lane = laneIndex(kind === 'sea' && i % 2 === 0, 1, driveSide);
      const v = kind === 'stalled' ? 0 : (kind === 'sea' ? D.seaKmh : D.convoyKmh) * KMH;
      this.put(slot, spec, 1, lane, s, v);
      slot.staged = true;
      slot.halted = slot.hazard = kind === 'stalled';
      if (kind === 'stalled') slot.edge = slot.edgeTo = 0.3 * driveSide;
      st.to = Math.max(st.to, s + type.halfL);
      this.left--;
    }
  }

  /** The stretch a moving set piece covers moves with it. */
  private follow(player: Player): void {
    const st = this.staged;
    if (st.kind !== 'sea' && st.kind !== 'convoy') return;
    let from = Infinity, to = -Infinity;
    for (const c of this.cars) {
      if (!c.active || !c.staged) continue;
      from = Math.min(from, c.s - c.halfL);
      to = Math.max(to, c.s + c.halfL);
    }
    if (to < from) return;
    st.from = from;
    st.to = to;
    if (st.kind !== 'sea') return;
    for (const c of this.cars) {
      if (!c.active || c.dir !== 1) continue;
      // Whoever has caught up with the rows joins them.
      if (!c.staged && (c.s < from - 90 || c.s > to)) continue;
      const closing = Math.max(player.v - c.v, 8);
      if ((c.s - c.halfL - player.s) / closing < TUNING.director.seaPartAt) {
        c.hazard = true;
        c.edgeTo = Math.sign(laneCentre(c.lane) - this.side * LANE_W) * TUNING.director.seaPart;
      }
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
      // Nobody is put into the roadworks or right behind them.
      if (dir === 1 && this.works.on && this.works.s1 + 60 > player.s + T.spawnAhead) return;
      const slot = this.cars.find(isFree);
      if (!slot) return;

      const spec = this.pickType(difficulty, false);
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
        this.gap[k] = sameLane ? this.rng.range(20, 46) : this.streamGap(dir, cruise, difficulty, player);
        // After a set piece the road stays open for a moment.
        if (lead.staged) this.gap[k] = Math.max(this.gap[k]!, 110);
        s = lead.s + (lead.halfL + type.halfL + this.gap[k]!) * way;
      }
      if (dir === 1 && this.works.on) s = Math.max(s, this.works.s1 + 60);
      this.put(slot, spec, dir, lane, s, cruise);
    }
  }

  private put(slot: Vehicle, spec: number, dir: 1 | -1, lane: number, s: number, cruise: number): void {
    const type = VEHICLES[spec]!;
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
    slot.minGap = slot.ttc = slot.dodge = Infinity;
    slot.maxGap = 0;
    slot.staged = slot.halted = slot.hazard = false;
    slot.edge = slot.edgeTo = 0;
    slot.settled = false;
    slot.yaw = slot.yawRate = slot.slide = 0;
  }

  private streamGap(dir: 1 | -1, cruise: number, difficulty: number, player: Player): number {
    const T = TUNING.traffic;
    const spread = this.rng.range(1, lerp(T.spreadEasy, T.spreadHard, difficulty));
    if (dir === 1) return Traffic.weaveGap(cruise, difficulty, player) * spread;
    const time = lerp(T.oncomingWeaveEasy, T.oncomingWeaveHard, difficulty);
    return (player.topSpeed + cruise) * time * spread;
  }

  private pickType(difficulty: number, heavy: boolean): number {
    const { region } = this;
    const share = (i: number): number => {
      const v = VEHICLES[i]!, w = v[region];
      return w && (!heavy || v.heavy) ? lerp(w[0], w[1], difficulty) : 0;
    };
    let total = 0;
    for (let i = 0; i < VEHICLES.length; i++) total += share(i);
    let r = this.rng.next() * total;
    for (let i = 0; i < VEHICLES.length; i++) {
      const w = share(i);
      if (w > 0 && (r -= w) <= 0) return i;
    }
    return 1;
  }

  // --- Driving --------------------------------------------------------------------------------

  private drive(c: Vehicle, dt: number, player: Player, difficulty: number): void {
    if (c.halted && c.yawRate === 0) {
      c.v = 0;
      c.braking = false;
      return;
    }
    if (c.yawRate !== 0) {
      c.v = Math.max(0, c.v - 9 * dt);
      c.accel = -9;
      c.braking = true;
      return;
    }
    // Intelligent Driver Model against the nearest leader in our lane, the player included.
    const maxA = 1.8, H = TUNING.hairpin;
    // Everyone slows down for a hairpin. In time all gaps stay as they are, so in metres they shrink with the speed.
    const limit = bendLimit(c.s, H.trafficKmh * KMH, H.trafficBrake, c.dir), tight = Math.min(1, limit / c.cruise);
    let accel = maxA * (1 - Math.pow(c.v / c.cruise, 4));
    if (c.v > limit) accel = Math.max(-6, (limit - c.v) / dt);
    let followA = Infinity;
    for (const o of this.cars) {
      if (!o.active || o === c || o.dir !== c.dir) continue;
      const centre = (o.s - c.s) * c.dir;
      if (centre <= 0) continue;
      const room = centre - o.halfL - c.halfL;
      if (sharesLane(c, o)) {
        followA = Math.min(followA, idm(c.v, c.cruise, room, o.v, maxA));
      } else if (c.dir === 1 && !c.staged && centre < 160 && c.s - player.s > -12) {
        // Keep the weave gap open to the car ahead in the other lane by easing off. Fast drivers
        // must give way too, or they drift alongside a truck and close both lanes.
        const need = Traffic.weaveGap(tight < 1 ? c.cruise : c.v, difficulty, player) * 0.98 * tight;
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
    // The end of a closed lane is as good as a standing car.
    if (c.dir === 1 && this.works.on && c.s < this.works.s0 && laneCentre(c.lane) * this.works.side > LANE_W) {
      followA = Math.min(followA, idm(c.v, c.cruise, this.works.s0 - c.s - c.halfL, 0, maxA));
    }
    accel = clamp(Math.min(accel, followA), -9, maxA);
    c.accel = accel;
    c.braking = (c.staged && c.hazard) || (c.braking ? accel < -0.5 : accel < -1.1);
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
    if (c.edge !== c.edgeTo) c.edge = approach(c.edge, c.edgeTo, 0.95 * dt);
    const wander = (c.staged ? 0.35 : 1) * Math.sin(time * 0.7 + c.wanderPhase) * TUNING.traffic.wander + c.edge;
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
    const closing = Math.max(player.v, player.topSpeed) + 8 - c.v;
    if (rel / closing < seconds + TUNING.traffic.reactionWindow) return false;
    const need = Traffic.weaveGap(c.v, difficulty, player);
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
