import { describe, expect, it } from 'vitest';
import { laneCentre } from '../../src/config/road';
import { TUNING } from '../../src/config/tuning';
import { Bot } from '../../src/sim/Bot';
import { Sim } from '../../src/sim/Sim';
import { LaneState, newInput } from '../../src/sim/types';

describe('traffic is fair', () => {
  it('is not trivially easy: driving straight on crashes', () => {
    let crashed = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const sim = new Sim();
      sim.reset(seed, { fixedDifficulty: 1 });
      for (let i = 0; i < 40 * 60 && !sim.player.crashed; i++) sim.step(newInput());
      if (sim.player.crashed) crashed++;
    }
    expect(crashed).toBe(60);
  });

  it('signals for at least 1.2 s and never moves over inside the reaction window', { timeout: 60_000 }, () => {
    let moves = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const sim = new Sim();
      const bot = new Bot();
      const input = newInput();
      sim.reset(seed * 31, { fixedDifficulty: 0.7, startKmh: 240 });
      bot.reset(sim);
      const signalled = new Map<number, number>();
      const was = new Map<number, LaneState>();
      for (let i = 0; i < 60 * 60; i++) {
        bot.drive(sim, input);
        sim.step(input);
        if (sim.player.crashed) break;
        for (const c of sim.traffic.cars) {
          if (!c.active) continue;
          const prev = was.get(c.id) ?? LaneState.Cruise;
          if (c.laneState === LaneState.Signal) signalled.set(c.id, (signalled.get(c.id) ?? 0) + 1 / 60);
          if (c.laneState === LaneState.Cruise) signalled.set(c.id, 0);
          if (c.laneState === LaneState.Move) {
            if (prev !== LaneState.Move) {
              moves++;
              expect(signalled.get(c.id) ?? 0).toBeGreaterThanOrEqual(1.2);
            }
            const gap = c.s - c.halfL - sim.player.s - sim.player.halfL;
            const closing = sim.player.v - c.v;
            if (closing > 0) expect(gap / closing).toBeGreaterThan(TUNING.traffic.reactionWindow * 0.8);
          }
          was.set(c.id, c.laneState);
        }
      }
    }
    expect(moves).toBeGreaterThan(50);
  });

  it('spawns out of sight and in the middle of a lane', () => {
    const sim = new Sim();
    sim.reset(5, { fixedDifficulty: 1 });
    const seen = new Set<number>();
    for (const c of sim.traffic.cars) seen.add(c.id);
    sim.step(newInput());
    for (const c of sim.traffic.cars) seen.add(c.id);
    const bot = new Bot();
    bot.reset(sim);
    const input = newInput();
    for (let i = 0; i < 60 * 60; i++) {
      bot.drive(sim, input);
      sim.step(input);
      for (const c of sim.traffic.cars) {
        if (!c.active || seen.has(c.id)) continue;
        seen.add(c.id);
        expect(c.s - sim.player.s).toBeGreaterThan(TUNING.traffic.spawnAhead - 10);
        // A broken-down car has pulled over a little.
        expect(Math.abs(c.d - laneCentre(c.lane))).toBeLessThan(c.halted ? 0.45 : 0.2);
      }
    }
    expect(seen.size).toBeGreaterThan(40);
  });
});
