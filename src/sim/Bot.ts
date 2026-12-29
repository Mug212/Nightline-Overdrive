import { bendLimit, LANES, LANE_W, laneCentre, route } from '../config/road';
import { KMH, TUNING } from '../config/tuning';
import { clamp } from '../core/math';
import type { Sim } from './Sim';
import { LaneState, type DriveInput } from './types';

const DT = 0.05;
const STEPS = 120; // 6 s of planning
const REPLAN_EVERY = 4;
/**
 * A lane change in planning steps. The car still blocks its old lane until LEAVE and starts to
 * block the new one at ENTER. Measured from steerTo() at speed, then padded.
 */
const ENTER = 4;
const LEAVE = 11;
const CHANGE = 14;
const MAX_CHANGE = 20;
const HIT = 1000;
const BRAKE_WITHIN = 2.4;

/**
 * Drives through the same inputs a player has. Used to prove fairness, to run smoke tests and to
 * drive the car behind the menu. It searches a grid of lane and time, so it can thread several
 * cars in a row at full speed, and brakes only when no fast line exists.
 */
export class Bot {
  private target = 0;
  private brake = false;
  private tick = 0;
  /** blocked[lane * STEPS + step] */
  private blocked = new Uint8Array(LANES * STEPS);
  private value = new Float64Array(LANES * (STEPS + MAX_CHANGE + 1));
  private path = new Float64Array(STEPS);
  private firstMove = 0;
  /** Lane change length, stretched on slippery road. */
  private leave = LEAVE;
  private change = CHANGE;

  /** With useOncoming the bot also takes the oncoming lanes. */
  constructor(
    private useOncoming = false,
    /** Drives like a good player: leans toward each car it passes to score near misses. */
    public shave = false,
  ) {}

  reset(sim: Sim): void {
    this.target = nearest(sim.player.d);
    this.tick = 0;
    this.brake = false;
  }

  drive(sim: Sim, out: DriveInput): void {
    if (this.tick++ % REPLAN_EVERY === 0) this.plan(sim);
    // The rows have parted: straight through the middle.
    const middle = sim.traffic.corridor(sim.player);
    const parted = !Number.isNaN(middle);
    if (parted) {
      this.target = nearest(middle + 0.5);
      this.brake = false;
    }
    const goal = parted ? middle : laneCentre(this.target) + (this.shave ? this.lean(sim) : 0);
    // Hold against the bend and the wind, as any driver would.
    out.steer = clamp(steerTo(goal, sim.player.d, sim.player.vl) - sim.player.pull / (TUNING.steer.lateralMax * sim.player.car.stats.lateral), -1, 1);
    out.throttle = true;
    out.brake = this.brake;
    out.nitro = false;
    out.shift = sim.player.mode === 'gears' && sim.player.rpm > 0.93 ? 1 : 0;
  }

  /** Sideways offset toward the next car alongside, held until it is behind us. */
  private lean(sim: Sim): number {
    const p = sim.player;
    let best = Infinity;
    let offset = 0;
    for (const c of sim.traffic.cars) {
      if (!c.active || c.laneState !== LaneState.Cruise || Math.abs(c.lane - this.target) !== 1) continue;
      const rel = c.s - p.s;
      if (rel < -c.halfL || rel > (p.v - c.v * c.dir) * 0.9 || rel > best) continue;
      best = rel;
      offset = (c.lane - this.target) * (LANE_W - c.halfW - p.halfW - 0.5);
    }
    return offset;
  }

  private plan(sim: Sim): void {
    // Finish a lane change before thinking again; the search already checked it was clear.
    const settled = Math.abs(sim.player.d - laneCentre(this.target)) < (this.shave ? 1.6 : 0.45);
    if (!settled) return;
    const flat = this.search(sim, false);
    const move = this.firstMove;
    this.brake = false;
    // The value of a doomed line encodes when it hits. Only brake for something close.
    const hitIn = flat >= HIT ? (2 - flat / HIT) * STEPS * DT : Infinity;
    if (hitIn < BRAKE_WITHIN && this.search(sim, true) < flat) {
      this.brake = true;
      this.target = this.firstMove;
      return;
    }
    this.target = move;
  }

  /** Cheapest line from here. Sets firstMove to the lane to head for right now. */
  private search(sim: Sim, brake: boolean): number {
    const slow = 1 / ((0.5 + 0.5 * sim.player.grip) * Math.min(1, sim.player.car.stats.lateral));
    this.leave = Math.ceil(LEAVE * slow);
    this.change = Math.min(MAX_CHANGE, Math.ceil(CHANGE * slow));
    this.predict(sim, brake);
    const V = this.value;
    const W = STEPS + MAX_CHANGE + 1;
    V.fill(0);
    for (let k = STEPS - 1; k >= 0; k--) {
      for (let lane = 0; lane < LANES; lane++) {
        const own = lane >= LANES / 2 === (sim.driveSide === 1);
        if (this.blocked[lane * STEPS + k]) {
          V[lane * W + k] = HIT * (2 - k / STEPS);
          continue;
        }
        if (!own && !this.useOncoming) {
          V[lane * W + k] = HIT * 3;
          continue;
        }
        let best = V[lane * W + k + 1]! + (own ? 0 : 0.01);
        let go = lane;
        for (let side = -1; side <= 1; side += 2) {
          const to = lane + side;
          if (to < 0 || to >= LANES) continue;
          // Going later costs slightly more, otherwise the bot waits until the gap has closed.
          const cost = V[to * W + k + this.change]! + 0.3 + k * 0.006;
          if (cost < best && this.clear(lane, to, k)) {
            best = cost;
            go = to;
          }
        }
        V[lane * W + k] = best;
        if (k === 0 && lane === this.target) this.firstMove = go;
      }
    }
    if (this.blocked[this.target * STEPS]) this.firstMove = this.target;
    return V[this.target * W]!;
  }

  private clear(from: number, to: number, k: number): boolean {
    for (let i = 0; i < this.change && k + i < STEPS; i++) {
      if (i < this.leave && this.blocked[from * STEPS + k + i]) return false;
      if (i >= ENTER && this.blocked[to * STEPS + k + i]) return false;
    }
    return true;
  }

  private predict(sim: Sim, brake: boolean): void {
    const p = sim.player;
    const cap = p.topSpeed;
    const { stats } = p.car;
    const floor = TUNING.speed.brakeFloorKmh * KMH;
    const pass = route.id === 'pass', H = TUNING.hairpin;
    let s = p.s;
    let v = p.v;
    for (let k = 0; k < STEPS; k++) {
      this.path[k] = s;
      if (brake && k * DT < 1.5 / p.grip) v = Math.max(floor, v - TUNING.speed.brakeDecel * stats.brake * p.grip * DT);
      else if (v < cap) v += TUNING.speed.accel * stats.accel * (1 - (v / cap) ** 2) * DT;
      if (pass) v = Math.min(v, bendLimit(s, H.kmh * KMH, H.brake));
      s += v * DT;
    }
    this.blocked.fill(0);
    const { works } = sim.traffic;
    if (works.on) {
      const outer = works.side === 1 ? LANES - 1 : 0;
      for (let k = 0; k < STEPS; k++) if (this.path[k]! > works.s0 - 16 && this.path[k]! < works.s1 + 6) this.blocked[outer * STEPS + k] = 1;
    }
    const parting = sim.traffic.staged.kind === 'sea';
    for (const c of sim.traffic.cars) {
      // The rows will part, so they are no wall.
      if (!c.active || (parting && c.staged)) continue;
      const rel = c.s - p.s;
      // Oncoming cars never leave their own half, so they only matter if the bot goes there.
      if (rel < -60 || rel > (c.dir === 1 ? 420 : 700) || (c.dir === -1 && !this.useOncoming)) continue;
      const reach = (c.halfL + p.halfL) * TUNING.collision.hitboxScale + 1.2;
      let at = c.s, cv = c.v;
      for (let k = 0; k < STEPS; k++) {
        if (k) at += cv * c.dir * DT;
        // It slows down for the next hairpin and picks up speed behind it.
        if (pass) cv = Math.min(Math.max(cv, Math.min(cv + 1.2 * DT, c.halted ? 0 : c.cruise)), bendLimit(at, H.trafficKmh * KMH, H.trafficBrake, c.dir));
        if (Math.abs(at - this.path[k]!) > reach) continue;
        this.blocked[c.lane * STEPS + k] = 1;
        if (c.laneState !== LaneState.Cruise) this.blocked[c.fromLane * STEPS + k] = 1;
      }
    }
  }
}

const steerTo = (goal: number, d: number, vl: number): number => clamp((goal - d - vl * 0.15) * 1.1, -1, 1);

const nearest = (d: number): number => clamp(Math.round(d / LANE_W + (LANES - 1) / 2), 0, LANES - 1);
