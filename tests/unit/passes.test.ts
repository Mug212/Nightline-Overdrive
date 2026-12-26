import { describe, expect, it } from 'vitest';
import { BARRIER_D, LANE_W, laneCentre } from '../../src/config/road';
import { KMH, TUNING } from '../../src/config/tuning';
import { Bot } from '../../src/sim/Bot';
import { Sim, type SimOptions } from '../../src/sim/Sim';
import { LaneState, NULL_SINK, newInput, type PassKind, type PieceKind, type SimSink, type Vehicle } from '../../src/sim/types';

const pull = TUNING.steer.curvePull;
const still = (): void => void (TUNING.steer.curvePull = 0);
const bendy = (): void => void (TUNING.steer.curvePull = pull);

/** An empty road with cars placed by hand, d measured as the gap to the player's side. */
const scene = (cars: Partial<Vehicle>[], sink: Partial<SimSink> = {}): Sim => {
  still();
  const sim = new Sim({ ...NULL_SINK, ...sink });
  sim.reset(1, { fixedDifficulty: 0, director: false });
  for (const c of sim.traffic.cars) c.active = false;
  sim.traffic.step = (dt) => {
    for (const c of sim.traffic.cars) if (c.active) c.s += c.v * c.dir * dt;
  };
  sim.player.v = 200 * KMH;
  cars.forEach((spec, i) => {
    const c = sim.traffic.cars[i]!;
    Object.assign(c, {
      active: true, type: 1, dir: 1, halfL: 2.3, halfW: 0.91, lane: 3, fromLane: 3, laneState: LaneState.Cruise, settled: false,
      minGap: Infinity, maxGap: 0, ttc: Infinity, dodge: Infinity, staged: false, halted: false, hazard: false, edge: 0, edgeTo: 0, v: 25, cruise: 25, yawRate: 0, ...spec,
    });
    c.prevS = c.s;
    c.prevD = c.d;
  });
  return sim;
};
const beside = (gap: number, side: 1 | -1, halfW = 0.91): number => laneCentre(2) + side * (0.95 + halfW + gap);
const passes = (cars: Partial<Vehicle>[], steer?: (sim: Sim) => number): PassKind[] => {
  const seen: PassKind[] = [];
  const sim = scene(cars, { nearMiss: (_g, kind) => void seen.push(kind) });
  for (let i = 0; i < 260 && !sim.player.crashed; i++) sim.step({ ...newInput(), steer: steer?.(sim) ?? 0 });
  expect(sim.player.crashed).toBe(false);
  bendy();
  return seen;
};

describe('named passes', () => {
  it('two cars at once, one on each side, are threaded', () => {
    expect(passes([{ s: 60, d: beside(0.6, 1) }, { s: 62, d: beside(0.6, -1) }])).toEqual(['near', 'thread']);
  });
  it('two cars on the same side are not, and neither are two a second apart', () => {
    expect(passes([{ s: 60, d: beside(0.6, 1) }, { s: 67, d: beside(0.6, 1) }])).toEqual(['near', 'near']);
    expect(passes([{ s: 60, d: beside(0.6, 1) }, { s: 120, d: beside(0.6, -1) }])).toEqual(['near', 'near']);
  });
  it('a hair from an oncoming car is a ghost pass', () => {
    expect(passes([{ s: 260, d: beside(0.2, -1), dir: -1 }])).toEqual(['ghost']);
    expect(passes([{ s: 260, d: beside(0.7, -1), dir: -1 }])).toEqual(['near']);
  });
  it('the whole side of a trailer is a kiss', () => {
    expect(passes([{ s: 70, d: beside(0.5, 1, 1.25), halfL: 8, halfW: 1.25 }])).toEqual(['kiss']);
  });
  it('out of the way with a quarter of a second left is the last second', () => {
    const late = (left: number) => (sim: Sim): number => {
      const c = sim.traffic.cars[0]!, p = sim.player;
      const time = (c.s - p.s - c.halfL - p.halfL) / (p.v - c.v);
      return time < left && c.s > p.s - 6 ? -1 : 0;
    };
    // Half a car's width in the way, so a sharp pull is enough.
    const offset = laneCentre(2) + 1.25;
    expect(passes([{ s: 90, d: offset }], late(0.36))).toEqual(['last']);
    expect(passes([{ s: 90, d: offset }], late(0.6))).toEqual([]);
  });
});

describe('slingshot', () => {
  const swing = (room: number): { sim: Sim; slung: number[] } => {
    const slung: number[] = [];
    const sim = scene([{ s: 2.3 + 2.3 + room, d: laneCentre(2), v: 199 * KMH }], { slingshot: (points) => void slung.push(points) });
    for (let i = 0; i < 70; i++) {
      sim.player.v = 200 * KMH;
      sim.step(newInput());
    }
    for (let i = 0; i < 40; i++) sim.step({ ...newInput(), steer: 1 });
    bendy();
    return { sim, slung };
  };
  it('comes from pulling out of a slipstream at the last moment', () => {
    const { sim, slung } = swing(10);
    expect(slung).toHaveLength(1);
    expect(sim.scoring.combo).toBe(2);
    expect(sim.player.v).toBeGreaterThan(200 * KMH + TUNING.draft.slingKick);
  });
  it('and not from pulling out far behind', () => expect(swing(24).slung).toEqual([]));
});

describe('who works the pedal and the gears', () => {
  const alone = (mode: SimOptions['mode']): Sim => {
    still();
    const sim = new Sim();
    sim.reset(1, { mode, director: false });
    sim.traffic.step = () => {};
    return sim;
  };
  const run = (sim: Sim, seconds: number, input: Partial<ReturnType<typeof newInput>>): void => {
    for (let i = 0; i < seconds * 60; i++) sim.step({ ...newInput(), ...input });
    bendy();
  };
  it('automatic: the car drives on its own', () => {
    const sim = alone('auto');
    run(sim, 20, { throttle: true });
    expect(sim.player.kmh).toBeGreaterThan(230);
  });
  it('pedal: letting go slows it down, but it never stands in the road', () => {
    const sim = alone('pedal');
    run(sim, 8, { throttle: true });
    const fast = sim.player.kmh;
    run(sim, 3, { throttle: false });
    expect(sim.player.kmh).toBeLessThan(fast - 15);
    run(sim, 60, { throttle: false });
    expect(sim.player.kmh).toBeCloseTo(TUNING.speed.pedalFloorKmh, 0);
    run(sim, 3, { throttle: false, brake: true });
    expect(sim.player.kmh).toBeCloseTo(TUNING.speed.pedalFloorKmh, 0);
  });
  it('gears: held too long the engine runs into its limit, changed at the top it is as quick as the automatic', () => {
    const lazy = alone('gears'), gear = lazy.player.gear;
    run(lazy, 12, { throttle: true });
    expect(lazy.player.gear).toBe(gear);
    expect(lazy.player.rpm).toBe(1);
    expect(lazy.player.kmh).toBeLessThan(150);

    const good = alone('gears'), auto = alone('auto');
    for (let i = 0; i < 12 * 60; i++) good.step({ ...newInput(), shift: good.player.rpm > 0.95 ? 1 : 0 });
    run(auto, 12, {});
    expect(good.player.kmh).toBeGreaterThan(auto.player.kmh - 6);
  });
  it('gears: a change down that would break the engine is refused, and it never stalls', () => {
    const sim = alone('gears');
    sim.player.v = 240 * KMH;
    sim.player.gear = 6;
    sim.step({ ...newInput(), shift: -1 });
    expect(sim.player.gear).toBe(6);
    run(sim, 8, { throttle: false, brake: true });
    expect(sim.player.gear).toBeLessThanOrEqual(2);
    run(sim, 6, { throttle: true });
    expect(sim.player.kmh).toBeGreaterThan(50);
  });
});

describe('set pieces', () => {
  const KINDS: PieceKind[] = ['convoy', 'works', 'sea', 'stalled', 'tunnel'];
  it.each(KINDS.flatMap((k) => ([1, -1] as const).map((side) => [k, side] as const)))('%s is announced, driven through and counted, driving side %i', (kind, side) => {
    for (let seed = 1; seed <= 6; seed++) {
      const log: string[] = [];
      let paid = 0;
      const sim = new Sim({ ...NULL_SINK, piece: (k, stage, points) => {
        log.push(`${k} ${stage}`);
        paid += points;
      } });
      const bot = new Bot(), input = newInput();
      sim.reset(seed * 313, { driveSide: side, region: seed % 2 ? 'india' : 'world' });
      bot.reset(sim);
      for (let i = 0; i < 120; i++) sim.step(newInput());
      sim.director.force(kind, sim.player, sim.traffic, sim.rng);
      for (let i = 0; i < 60 * 60 && !log.includes(`${kind} clear`); i++) {
        bot.drive(sim, input);
        sim.step(input);
        expect(sim.player.crashed, `${kind} seed ${seed}`).toBe(false);
      }
      expect(log).toEqual([`${kind} ahead`, `${kind} start`, `${kind} clear`]);
      expect(paid).toBeGreaterThanOrEqual(TUNING.scoring.piecePoints);
      expect(sim.scoring.pieces).toBe(1);
    }
  });
  it('roadworks close the outer lane and leave the inner one whole', () => {
    const sim = new Sim();
    for (const side of [1, -1] as const) {
      sim.reset(5, { driveSide: side });
      sim.director.force('works', sim.player, sim.traffic, sim.rng);
      const { works } = sim.traffic, p = sim.player;
      p.s = (works.s0 + works.s1) / 2;
      expect(p.edge(side)).toBeCloseTo(LANE_W + TUNING.director.worksGrace);
      expect(p.edge(-side)).toBe(BARRIER_D);
      p.s = works.s1 + 1;
      expect(p.edge(side)).toBe(BARRIER_D);
    }
  });
  it('the parted rows leave room for the widest car', () => {
    const sim = new Sim(), input = newInput(), bot = new Bot();
    sim.reset(77, { driveSide: -1, region: 'india', car: 'hyper' });
    bot.reset(sim);
    sim.director.force('sea', sim.player, sim.traffic, sim.rng);
    let tightest = Infinity;
    for (let i = 0; i < 40 * 60 && sim.scoring.pieces === 0; i++) {
      bot.drive(sim, input);
      sim.step(input);
      const { player: p, traffic } = sim, middle = traffic.corridor(p);
      if (Number.isNaN(middle)) continue;
      for (const c of traffic.cars) if (c.active && c.staged && Math.abs(c.s - p.s) < c.halfL + p.halfL) tightest = Math.min(tightest, Math.abs(c.d - middle) - c.halfW - p.halfW);
    }
    expect(sim.scoring.pieces).toBe(1);
    expect(tightest).toBeGreaterThan(0.2);
  });
});
