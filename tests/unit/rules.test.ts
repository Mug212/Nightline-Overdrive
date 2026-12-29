import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { laneCentre } from '../../src/config/road';
import { KMH, TUNING } from '../../src/config/tuning';
import { Bot } from '../../src/sim/Bot';
import { Scoring } from '../../src/sim/Scoring';
import { Sim } from '../../src/sim/Sim';
import { LaneState, NULL_SINK, newInput, type PassKind, type SimSink, type Vehicle } from '../../src/sim/types';

// These tests check geometry, so the road must not push the car sideways.
TUNING.steer.curvePull = 0;

/** An empty road with one car placed by hand. */
const scene = (car: Partial<Vehicle>, sink: Partial<SimSink> = {}): { sim: Sim; car: Vehicle } => {
  const sim = new Sim({ ...NULL_SINK, ...sink });
  sim.reset(1, { fixedDifficulty: 0, director: false });
  for (const c of sim.traffic.cars) c.active = false;
  const c = sim.traffic.cars[0]!;
  // Constant speed, moved inside the step exactly where real traffic moves.
  sim.traffic.step = (dt) => void (c.s += c.v * c.dir * dt);
  Object.assign(c, {
    active: true, type: 1, dir: 1, halfL: 2.3, halfW: 0.91, lane: 3, fromLane: 3, laneState: LaneState.Cruise,
    settled: false, minGap: Infinity, maxGap: 0, ttc: Infinity, dodge: Infinity, staged: false, halted: false, hazard: false, edge: 0, edgeTo: 0, v: 25, cruise: 25, yawRate: 0, ...car,
  });
  c.prevS = c.s;
  c.prevD = c.d;
  return { sim, car: c };
};

const drive = (sim: Sim, steps: number): void => {
  for (let i = 0; i < steps && !sim.player.crashed; i++) sim.step(newInput());
};

const passAt = (gap: number, extra: Partial<Vehicle> = {}): { sim: Sim; hits: { kind: PassKind; oncoming: boolean; points: number }[] } => {
  const hits: { kind: PassKind; oncoming: boolean; points: number }[] = [];
  const { sim, car } = scene(
    { s: 40, ...extra },
    { nearMiss: (_g, kind, oncoming, _s, points) => void hits.push({ kind, oncoming, points }) },
  );
  sim.player.v = 200 * KMH;
  car.d = car.prevD = sim.player.d + sim.player.halfW + car.halfW + gap;
  drive(sim, 150);
  return { sim, hits };
};

describe('near misses', () => {
  it('scores under 0.9 m, once per car', () => {
    const { sim, hits } = passAt(0.7);
    expect(hits).toEqual([{ kind: 'near', oncoming: false, points: 200 }]);
    expect(sim.scoring.combo).toBe(2);
    expect(sim.player.nitro).toBeCloseTo(TUNING.nitro.start + TUNING.nitro.nearMiss, 5);
  });
  it('is insane under 0.35 m', () => expect(passAt(0.2).hits[0]?.kind).toBe('insane'));
  it('ignores a wide pass', () => expect(passAt(1.1).hits).toEqual([]));
  it('ignores a slow pass', () => expect(passAt(0.5, { v: 190 * KMH, s: 6 }).hits).toEqual([]));
  it('pays double for oncoming cars', () => {
    const { hits } = passAt(0.5, { dir: -1, s: 120 });
    expect(hits).toEqual([{ kind: 'near', oncoming: true, points: 400 }]);
  });
});

describe('contact', () => {
  it('a square hit ends the run', () => {
    let kmh = 0;
    const { sim } = scene({ s: 60, d: laneCentre(2) }, { crash: (k) => void (kmh = k) });
    sim.player.v = 220 * KMH;
    drive(sim, 200);
    expect(sim.player.crashed).toBe(true);
    expect(kmh).toBeGreaterThan(100);
  });
  it('a corner clip only scrapes and breaks the combo', () => {
    let scrapes = 0;
    let broke = '';
    const { sim, car } = scene({ s: 40 }, { scrape: () => void scrapes++, comboBreak: (r) => void (broke = r) });
    sim.scoring.combo = 5;
    sim.scoring.comboT = 9;
    sim.player.v = 200 * KMH;
    car.d = sim.player.d + (sim.player.halfW + car.halfW) * TUNING.collision.hitboxScale - 0.2;
    drive(sim, 150);
    expect(sim.player.crashed).toBe(false);
    expect(scrapes).toBeGreaterThan(0);
    expect(broke).toBe('scrape');
  });
  it('knocks add up to a wreck, and clean driving repairs the car', () => {
    const sim = new Sim();
    sim.traffic.step = () => {};
    sim.player.hurt(0.5);
    for (let i = 0; i < 60 * 10; i++) sim.step(newInput());
    expect(sim.player.damage).toBeLessThan(0.4);
    expect(sim.player.hurt(0.3)).toBe(false);
    expect(sim.player.hurt(0.9)).toBe(true);
  });
  it('tucking in behind a truck fills nitro', () => {
    const { sim } = scene({ s: 18, d: laneCentre(2), v: 200 * KMH });
    sim.player.v = 200 * KMH;
    sim.player.nitro = 0;
    drive(sim, 120);
    expect(sim.player.draft).toBeGreaterThan(0.5);
    expect(sim.player.nitro).toBeGreaterThan(0.05);
  });
  it('a slow nudge from behind is forgiven', () => {
    const { sim } = scene({ s: 5, d: laneCentre(2), v: 26 });
    sim.player.v = 27.5;
    drive(sim, 90);
    expect(sim.player.crashed).toBe(false);
  });
  it('never tunnels through a car at the highest closing speed', () => {
    for (let offset = 0; offset < 4; offset += 0.13) {
      const { sim } = scene({ s: 150 + offset, d: laneCentre(2), dir: -1, v: 33 });
      sim.player.v = 310 * KMH;
      drive(sim, 200);
      expect(sim.player.crashed).toBe(true);
    }
  });
  it('the barrier stops the car and breaks the combo, and only long grinding wrecks it', () => {
    let broke = '';
    const sim = new Sim({ ...NULL_SINK, comboBreak: (r) => void (broke = r) });
    sim.traffic.step = () => {};
    sim.scoring.combo = 3;
    sim.scoring.comboT = 9;
    for (let i = 0; i < 180; i++) sim.step({ ...newInput(), steer: 1 });
    expect(broke).toBe('barrier');
    expect(sim.player.crashed).toBe(false);
    expect(sim.player.d).toBeLessThan(7);
    for (let i = 0; i < 600; i++) sim.step({ ...newInput(), steer: 1 });
    expect(sim.player.crashed).toBe(true);
  });
  it('hugging the barrier still touches cars in the outer lane, so it is no safe farm', () => {
    const { sim } = scene({ s: 60, d: laneCentre(3) });
    sim.player.d = 6.85;
    sim.player.v = 220 * KMH;
    let touched = false;
    sim.sink = { ...NULL_SINK, scrape: (_s, _h, barrier) => void (touched ||= !barrier) };
    for (let i = 0; i < 200 && !sim.player.crashed; i++) {
      sim.step({ ...newInput(), steer: 1 });
    }
    expect(touched || sim.player.crashed).toBe(true);
  });
});

describe('combo', () => {
  it('caps at x10 and its window shrinks from 3.0 s to 1.8 s', () => {
    const s = new Scoring();
    s.nearMiss(0.5, 'near', false, 1, NULL_SINK);
    expect(s.window()).toBeCloseTo(3.0);
    for (let i = 0; i < 20; i++) s.nearMiss(0.5, 'near', false, 1, NULL_SINK);
    expect(s.combo).toBe(10);
    expect(s.window()).toBeCloseTo(1.8);
  });
  it('expires', () => {
    const s = new Scoring();
    let from = 0;
    s.nearMiss(0.5, 'near', false, 1, NULL_SINK);
    for (let i = 0; i < 190; i++) s.step(1 / 60, 1, 200, false, false, { ...NULL_SINK, comboBreak: (_r, f) => void (from = f) });
    expect(s.combo).toBe(1);
    expect(from).toBe(2);
  });
  it('OVERDRIVE starts at x10, doubles the score, lives on near misses and falls back to x6', () => {
    const s = new Scoring();
    const log: boolean[] = [];
    const sink = { ...NULL_SINK, overdrive: (on: boolean) => void log.push(on) };
    for (let i = 0; i < 9; i++) s.nearMiss(0.5, 'near', false, 1, sink);
    expect(log).toEqual([true]);
    const before = s.score;
    s.step(1 / 60, 10, 200, false, false, sink);
    expect(s.score - before).toBeCloseTo(10 * 10 * 2);
    for (let i = 0; i < 60 * 7; i++) s.step(1 / 60, 1, 200, false, false, sink);
    // The combo cannot run out while it lasts, and a near miss buys more time.
    expect(s.combo).toBe(10);
    s.nearMiss(0.5, 'near', false, 1, sink);
    for (let i = 0; i < 90; i++) s.step(1 / 60, 1, 200, false, false, sink);
    expect(s.overdrive).toBe(true);
    for (let i = 0; i < 90; i++) s.step(1 / 60, 1, 200, false, false, sink);
    expect(log).toEqual([true, false]);
    expect(s.combo).toBe(6);
    expect(s.overdrives).toBe(1);
  });
  it('a touch ends OVERDRIVE at once', () => {
    const s = new Scoring();
    const log: string[] = [];
    const sink = { ...NULL_SINK, overdrive: (on: boolean) => void log.push(`over ${on}`), comboBreak: (_r: string, f: number) => void log.push(`lost ${f}`) };
    for (let i = 0; i < 9; i++) s.nearMiss(0.5, 'near', false, 1, sink);
    s.breakCombo('scrape', sink);
    expect(log).toEqual(['over true', 'over false', 'lost 10']);
    expect(s.overdrive).toBe(false);
  });
  it('a player who drives close can reach x10', () => {
    let reached = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const sim = new Sim();
      const bot = new Bot(false, true);
      const input = newInput();
      sim.reset(seed * 991);
      bot.reset(sim);
      for (let i = 0; i < 100 * 60 && !sim.player.crashed; i++) {
        bot.drive(sim, input);
        sim.step(input);
      }
      if (sim.scoring.bestCombo === 10) reached++;
    }
    expect(reached).toBeGreaterThanOrEqual(5);
  });
});

describe('determinism', () => {
  const run = (seed: number): string => {
    const sim = new Sim();
    const bot = new Bot(true);
    const input = newInput();
    sim.reset(seed);
    bot.reset(sim);
    for (let i = 0; i < 3000; i++) {
      bot.drive(sim, input);
      sim.step(input);
    }
    return `${sim.player.s}|${sim.player.d}|${sim.scoring.score}`;
  };
  it('same seed, same run; other seed, other run', () => {
    expect(run(42)).toBe(run(42));
    expect(run(42)).not.toBe(run(43));
  });
});

it('sim/ never touches Three.js, the DOM or Math.random', () => {
  for (const f of readdirSync('src/sim')) {
    const code = readFileSync(`src/sim/${f}`, 'utf8');
    expect(code, f).not.toMatch(/from 'three|document\.|window\.|Math\.random|\/render\/|\/ui\//);
  }
});
