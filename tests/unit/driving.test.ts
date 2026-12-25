import { describe, expect, it } from 'vitest';
import { FixedStep, STEP } from '../../src/core/FixedStep';
import { Player } from '../../src/sim/Player';
import { NULL_SINK, newInput } from '../../src/sim/types';
import { LANE_W } from '../../src/config/road';
import { KMH, TUNING } from '../../src/config/tuning';

const fresh = (kmh: number): Player => {
  const p = new Player();
  p.reset(0, 1.8, kmh);
  return p;
};

describe('handling targets from the brief', () => {
  it('reaches 200 km/h from standstill in about 9 s', () => {
    const p = fresh(0);
    let t = 0;
    while (p.kmh < 200 && t < 30) {
      p.step({ ...newInput() }, STEP, NULL_SINK);
      t += STEP;
    }
    expect(t).toBeGreaterThan(8);
    expect(t).toBeLessThan(10);
  });

  it('changes one lane at 200 km/h in about 0.55 s', () => {
    const p = fresh(200);
    const from = p.d;
    let t = 0;
    while (from - p.d < LANE_W && t < 3) {
      p.step({ ...newInput(), steer: -1 }, STEP, NULL_SINK);
      t += STEP;
    }
    expect(t).toBeGreaterThan(0.48);
    expect(t).toBeLessThan(0.62);
  });

  it('responds to steering in the very first step', () => {
    const p = fresh(200);
    p.step({ ...newInput(), steer: 1 }, STEP, NULL_SINK);
    expect(p.d).toBeGreaterThan(1.8);
    expect(p.yaw).toBeGreaterThan(0);
  });

  it('respects the soft cap, the nitro cap and the brake floor', () => {
    const p = fresh(110);
    for (let i = 0; i < 60 * 40; i++) p.step(newInput(), STEP, NULL_SINK);
    expect(p.kmh).toBeLessThanOrEqual(TUNING.speed.softCapKmh + 1);
    expect(p.kmh).toBeGreaterThan(TUNING.speed.softCapKmh - 8);
    for (let i = 0; i < 60 * 20; i++) {
      p.nitro = 1;
      p.step({ ...newInput(), nitro: true }, STEP, NULL_SINK);
    }
    expect(p.kmh).toBeLessThanOrEqual(TUNING.speed.nitroCapKmh + 1);
    expect(p.kmh).toBeGreaterThan(TUNING.speed.nitroCapKmh - 12);
    for (let i = 0; i < 60 * 10; i++) p.step({ ...newInput(), brake: true }, STEP, NULL_SINK);
    expect(p.kmh).toBeCloseTo(TUNING.speed.brakeFloorKmh, 0);
  });

  it('drifts on brake plus steer, gains nitro, and always recovers', () => {
    const p = fresh(220);
    p.nitro = 0;
    for (let i = 0; i < 25; i++) p.step({ ...newInput(), steer: -1, brake: true }, STEP, NULL_SINK);
    expect(p.drifting).toBe(true);
    expect(Math.abs(p.driftAngle)).toBeGreaterThan(0.2);
    expect(p.nitro).toBeGreaterThan(0);
    for (let i = 0; i < 70; i++) p.step(newInput(), STEP, NULL_SINK);
    expect(p.drifting).toBe(false);
    expect(Math.abs(p.driftAngle)).toBeLessThan(0.02);
    expect(Math.abs(p.vl)).toBeLessThan(0.05);
  });

  it('nitro needs a fresh press after running dry', () => {
    const p = fresh(200);
    p.nitro = 0.1;
    for (let i = 0; i < 60; i++) p.step({ ...newInput(), nitro: true }, STEP, NULL_SINK);
    expect(p.nitroOn).toBe(false);
    p.nitro = 0.5;
    p.step({ ...newInput(), nitro: true }, STEP, NULL_SINK);
    expect(p.nitroOn).toBe(false);
    p.step(newInput(), STEP, NULL_SINK);
    p.step({ ...newInput(), nitro: true }, STEP, NULL_SINK);
    expect(p.nitroOn).toBe(true);
  });
});

describe('fixed step', () => {
  const run = (hz: number): { s: number; d: number; steps: number } => {
    const p = fresh(150);
    const loop = new FixedStep();
    let steps = 0;
    const input = newInput();
    for (let i = 0; i < hz * 4; i++) {
      loop.advance(1 / hz, () => {
        // A scripted slalom, keyed to simulation time.
        input.steer = Math.sin(steps * STEP * 5);
        p.step(input, STEP, NULL_SINK);
        steps++;
      });
    }
    return { s: p.s, d: p.d, steps };
  };

  it.each([60, 90, 120, 144, 165, 240])('handles the same at %i Hz', (hz) => {
    const ref = run(60);
    const got = run(hz);
    expect(Math.abs(got.steps - ref.steps)).toBeLessThanOrEqual(1);
    expect(Math.abs(got.s - ref.s)).toBeLessThan(240 * KMH * STEP + 0.01);
    expect(Math.abs(got.d - ref.d)).toBeLessThan(0.15);
  });

  it('caps catch-up after a long stall', () => {
    let n = 0;
    new FixedStep().advance(5, () => n++);
    expect(n).toBeLessThanOrEqual(4);
  });
});
