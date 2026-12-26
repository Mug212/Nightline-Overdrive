import { Rng } from '../../src/core/Rng';
import { runPay } from '../../src/sim/economy';
import { Bot } from '../../src/sim/Bot';
import { Sim } from '../../src/sim/Sim';
import { newInput } from '../../src/sim/types';

/** Menu, results and the look around between two runs. */
export const BETWEEN = 9;
/** Nobody plays longer than this without a mistake. */
const LONGEST = 240;

export interface Outing { seconds: number; pay: number; near: number; overdrives: number }

/**
 * One run of an ordinary player: finds the gaps like the bot, passes close about half of the time, uses
 * nitro when the tank is full enough, and now and then looks away for a moment, more often in dense traffic.
 */
export const outing = (seed: number, skill: number): Outing => {
  const sim = new Sim(), bot = new Bot(), input = newInput(), mind = new Rng(seed ^ 0x5bd1);
  sim.reset(seed);
  bot.reset(sim);
  let away = 0, mood = 0, steer = 0;
  while (!sim.player.crashed && sim.time < LONGEST) {
    if (mood-- <= 0) {
      bot.shave = mind.chance(0.5);
      mood = 60 * mind.range(3, 8);
    }
    const p = sim.player;
    bot.drive(sim, input);
    if (away > 0) {
      away--;
      input.steer = steer;
      input.brake = false;
    } else if (mind.chance((0.35 + 0.9 * sim.difficulty) / (60 * skill))) {
      away = 60 * mind.range(0.35, 1.0);
      // The hands keep doing what they did, and drift a little.
      steer = input.steer * 0.5 + mind.range(-0.3, 0.3);
    }
    input.nitro = p.nitroOn ? p.nitro > 0.02 : p.nitro > 0.55 && !bot.shave;
    sim.step(input);
  }
  const s = sim.scoring;
  return { seconds: sim.time, near: s.nearMisses, overdrives: s.overdrives, pay: runPay({ distance: s.distance, nearMisses: s.nearMisses, insane: s.insane, overdrives: s.overdrives }).total };
};
