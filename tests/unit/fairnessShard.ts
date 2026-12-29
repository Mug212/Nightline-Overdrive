import { appendFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CAR_IDS } from '../../src/config/vehicles';
import { Bot } from '../../src/sim/Bot';
import { Sim } from '../../src/sim/Sim';
import { NULL_SINK, newInput, type SimSink } from '../../src/sim/types';

/** The proof covers 1,000 seeds: a third with the coupe, the rest shared by the other cars. It is split into files so Vitest can run them on separate cores. */
export const SHARDS = 10;
const SEEDS = Number(process.env.FAIR_SEEDS ?? 1000);
const SECONDS = 60;
const MIN_MEAN_KMH = 205;
const MIN_PASS_KMH = 140;

const play = (seed: number, difficulty: number, side: 1 | -1, pass = false): { car: string; crashedAt: number; touches: number; kmh: number; pieces: number; during: string } => {
  let touches = 0;
  let pieces = 0, during = '';
  const sink: SimSink = {
    ...NULL_SINK, scrape: () => void touches++, bump: () => void touches++,
    piece: (kind, stage) => {
      during = stage === 'clear' ? '' : kind;
      if (stage === 'clear') pieces++;
    },
  };
  const sim = new Sim(sink);
  const bot = new Bot(false);
  const input = newInput();
  // A third of the seeds each on dry, wet and snowy road. The slippery ones also get a storm wind.
  const weather = seed % 3;
  // Every car gets a share of the roads, a third of them the coupe.
  const n = Math.floor(seed / 7919 / SHARDS), others = CAR_IDS.filter((id) => id !== 'coupe');
  const car = n % 3 ? others[(n - Math.ceil(n / 3)) % others.length]! : 'coupe';
  // A third of the roads each carry the traffic of the world, of India and of its mountains. The shift keeps cars and roads mixed.
  const region = pass ? 'hills' : (['india', 'world', 'hills'] as const)[(n + Math.floor(n / 3)) % 3]!;
  // On the pass each run starts at another place, so that every hairpin gets its turn.
  sim.reset(seed, { route: pass ? 'pass' : 'plain', startAt: pass ? 1100 + ((seed * 37) % 5200) : 0, region, car, driveSide: side, fixedDifficulty: difficulty, grip: [1, 0.88, 0.78][weather]!, wind: weather / 2 });
  bot.reset(sim);
  let kmh = 0;
  for (let i = 0; i < SECONDS * 60; i++) {
    bot.drive(sim, input);
    sim.step(input);
    if (sim.player.crashed) return { car, crashedAt: i / 60, touches, kmh: kmh / i, pieces, during };
    kmh += sim.player.kmh;
  }
  return { car, crashedAt: -1, touches, kmh: kmh / (SECONDS * 60), pieces, during };
};

export const fairnessShard = (shard: number): void => {
  it(`a bot survives shard ${shard + 1}/${SHARDS} of ${SEEDS} seeds at full difficulty`, { timeout: 300_000 }, () => {
    const failures: string[] = [];
    let runs = 0;
    let touched = 0;
    let speed = 0;
    let pieces = 0;
    let slowest = Infinity;
    for (let seed = shard + 1; seed <= SEEDS; seed += SHARDS) {
      const r = play(seed * 7919, 1, seed % 2 ? 1 : -1);
      runs++;
      if (r.crashedAt >= 0) failures.push(`${seed}@${r.crashedAt.toFixed(1)}s ${r.during}`);
      pieces += r.pieces;
      if (r.touches) touched++;
      if (r.touches && process.env.FAIR_LOG) appendFileSync(process.env.FAIR_LOG, `touched ${r.car} seed ${seed}\n`);
      speed += r.kmh;
      slowest = Math.min(slowest, r.kmh);
    }
    const line = `shard ${shard + 1}: ${runs} runs x ${SECONDS}s, crashes ${failures.length}, touched ${touched}, set pieces ${pieces}, mean ${(speed / runs).toFixed(0)} km/h, slowest run ${slowest.toFixed(0)} km/h`;
    if (process.env.FAIR_LOG) appendFileSync(process.env.FAIR_LOG, line + '\n');
    expect(failures).toEqual([]);
    // Surviving by crawling would prove nothing. The path has to exist at speed.
    expect(speed / runs).toBeGreaterThan(MIN_MEAN_KMH);
    // And the set pieces have to be part of it.
    expect(pieces).toBeGreaterThan(runs);
    // Light contact without harm, about one road in a hundred. A shard of 100 can by chance hold a few of them.
    expect(touched).toBeLessThanOrEqual(Math.max(2, runs * 0.05));
  });
};

/** The same on the mountain pass. Hairpins at 104 km/h take the mean down, so what counts is the time without a crash. */
export const PASS_SHARDS = 4;
export const passShard = (shard: number): void => {
  const seeds = Number(process.env.FAIR_SEEDS ?? 1000) * 0.4;
  it(`a bot survives shard ${shard + 1}/${PASS_SHARDS} of ${seeds} seeds on the pass`, { timeout: 300_000 }, () => {
    const failures: string[] = [];
    let runs = 0, touched = 0, speed = 0;
    for (let seed = shard + 1; seed <= seeds; seed += PASS_SHARDS) {
      const r = play(seed * 7919, 1, seed % 2 ? 1 : -1, true);
      runs++;
      if (r.crashedAt >= 0) failures.push(`${seed}@${r.crashedAt.toFixed(1)}s ${r.during}`);
      if (r.touches) touched++;
      speed += r.kmh;
    }
    if (process.env.FAIR_LOG) appendFileSync(process.env.FAIR_LOG, `pass ${shard + 1}: ${runs} runs, crashes ${failures.length}, touched ${touched}, mean ${(speed / runs).toFixed(0)} km/h\n`);
    expect(failures).toEqual([]);
    expect(speed / runs).toBeGreaterThan(MIN_PASS_KMH);
    expect(touched).toBeLessThanOrEqual(Math.max(2, runs * 0.05));
  });
};
