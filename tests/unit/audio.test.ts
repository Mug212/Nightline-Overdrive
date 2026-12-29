import { expect, it } from 'vitest';
import { engineRecipes, NEEDED, RECIPES } from '../../src/audio/recipes';
import { CAR_IDS, CARS } from '../../src/config/vehicles';

const RUNNING = /\.(on|off)\d|^(air|road|rain|squeal|jet|rotor)$/;
/** Horns are held down, so they repeat too. */
const LOOPS = /^(horn|pad$|bass$|drums$|arp$|lead$|over$)/;

it('needs only the running sounds before the car can be heard', () => {
  expect(RECIPES.slice(0, NEEDED).every(([n]) => RUNNING.test(n))).toBe(true);
  expect(RECIPES.slice(NEEDED).some(([n]) => RUNNING.test(n))).toBe(false);
  expect(new Set(RECIPES.map(([n]) => n)).size).toBe(RECIPES.length);
});

it.each([...RECIPES, ...CAR_IDS.flatMap((id) => engineRecipes(CARS[id].engine))])('%s is finite, audible, never clips and has a clean seam', (name, make) => {
  const job = make();
  let r = job.next();
  while (!r.done) r = job.next();
  for (const d of r.value.ch) {
    let peak = 0, sum = 0, step = 0, bad = 0;
    for (let i = 0; i < d.length; i++) {
      const x = d[i]!;
      if (!Number.isFinite(x)) bad++;
      peak = Math.max(peak, Math.abs(x));
      sum += x * x;
      if (i) step = Math.max(step, Math.abs(x - d[i - 1]!));
    }
    expect(bad).toBe(0);
    expect(peak).toBeLessThanOrEqual(1);
    expect(Math.sqrt(sum / d.length)).toBeGreaterThan(0.005);
    // A loop may not jump more at its seam than it does anywhere inside. A one-shot must end in silence.
    if (RUNNING.test(name) || LOOPS.test(name)) expect(Math.abs(d[0]! - d[d.length - 1]!)).toBeLessThanOrEqual(step * 1.05);
    else expect(Math.abs(d[d.length - 1]!)).toBeLessThan(0.03);
  }
});
