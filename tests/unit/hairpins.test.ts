import { afterEach, describe, expect, it } from 'vitest';
import { BARRIER_D, bendLimit, CHUNK_LENGTH, curvatureAt, HAIRPIN, headingAt, isHairpin, LAP, passPiece, route, straightFrom } from '../../src/config/road';
import { TUNING } from '../../src/config/tuning';
import { Bot } from '../../src/sim/Bot';
import { Sim } from '../../src/sim/Sim';
import { NULL_SINK, newInput } from '../../src/sim/types';

const slots = Array.from({ length: LAP }, (_, k) => k), bends = slots.filter((k) => passPiece(k).kind === 'hairpin');
afterEach(() => { route.id = 'plain'; });

describe('the pass', () => {
  it('has hairpins that nearly turn the road back, right and left in turn', () => {
    expect(bends.length).toBeGreaterThanOrEqual(8);
    expect(bends.map((k) => passPiece(k).hill)).toEqual(bends.map((_, i) => (i % 2 ? -1 : 1)));
    // An even number, or the road would not point forward again when it repeats.
    expect(bends.length % 2).toBe(0);
    route.id = 'pass';
    for (const k of bends) expect(Math.abs(headingAt((k + 1) * CHUNK_LENGTH) - headingAt(k * CHUNK_LENGTH))).toBeGreaterThan(HAIRPIN.turn - 0.35);
  });

  it('has a heading that belongs to its curvature, without a jump anywhere', () => {
    route.id = 'pass';
    let h = headingAt(0), worst = 0;
    for (let s = 0; s < LAP * CHUNK_LENGTH; s += 0.5) {
      h += curvatureAt(s + 0.25) * 0.5;
      worst = Math.max(worst, Math.abs(h - headingAt(s + 0.5)));
    }
    expect(worst).toBeLessThan(0.05);
  });

  it('never comes back onto itself', () => {
    route.id = 'pass';
    const line: [number, number][] = [];
    let x = 0, z = 0;
    for (let s = 0; s < LAP * CHUNK_LENGTH; s += 8) {
      line.push([x, z]);
      x += Math.sin(headingAt(s + 4)) * 8;
      z += Math.cos(headingAt(s + 4)) * 8;
    }
    let least = Infinity;
    for (let i = 0; i < line.length; i++) for (let k = i + 20; k < line.length; k++) least = Math.min(least, Math.hypot(line[i]![0] - line[k]![0], line[i]![1] - line[k]![1]));
    expect(least).toBeGreaterThan(BARRIER_D * 2 + 20);
  });

  it('leaves the plain road as it was', () => {
    for (const k of bends) {
      expect(isHairpin(k)).toBe(false);
      expect(Math.abs(curvatureAt((k + 0.5) * CHUNK_LENGTH))).toBeLessThan(1 / 800);
    }
    expect([bendLimit(bends[0]! * CHUNK_LENGTH, 20, 5), straightFrom(1234, 100, 300)]).toEqual([Infinity, 1234]);
  });

  it('finds a stretch for obstacles clear of every hairpin', () => {
    route.id = 'pass';
    for (let s = 0; s < LAP * CHUNK_LENGTH; s += 37) {
      const from = straightFrom(s, 120, TUNING.hairpin.clear);
      expect(from).toBeGreaterThanOrEqual(s);
      for (let at = from; at <= from + 120; at += 10) expect(isHairpin(Math.floor(at / CHUNK_LENGTH)), `${s}`).toBe(false);
    }
  });

  it('slows the car for a hairpin even at full throttle, and lets it go after', () => {
    const sim = new Sim(NULL_SINK), input = newInput(), at = bends[0]! * CHUNK_LENGTH;
    sim.reset(5, { route: 'pass', startAt: at - 900, region: 'hills', fixedDifficulty: 0 });
    // The bot only steers. Its foot stays down.
    const bot = new Bot(false);
    bot.reset(sim);
    let before = 0, within = 0, after = 0;
    for (let i = 0; i < 60 * 45 && !sim.player.crashed; i++) {
      bot.drive(sim, input);
      input.throttle = true;
      input.brake = input.nitro = false;
      sim.step(input);
      const s = sim.player.s, v = sim.player.kmh;
      if (s < at - 100) before = Math.max(before, v);
      else if (s > at + 40 && s < at + 130) within = Math.max(within, v);
      else if (s > at + CHUNK_LENGTH && s < at + CHUNK_LENGTH * 2) after = Math.max(after, v);
    }
    expect(before).toBeGreaterThan(140);
    expect(within).toBeGreaterThan(80);
    expect(within).toBeLessThan(TUNING.hairpin.kmh * 1.15);
    expect(after).toBeGreaterThan(within + 10);
  });
});
