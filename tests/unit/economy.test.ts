import { expect, it } from 'vitest';
import { CAR_IDS, CARS } from '../../src/config/vehicles';
import { newOwned, Garage } from '../../src/services/Garage';
import { BETWEEN, outing } from './typical';

it('a typical player has a new car after about 20 minutes and all of them after about 6 hours', { timeout: 60_000 }, () => {
  const runs = Array.from({ length: 36 }, (_, i) => outing((i + 1) * 104729, 6));
  const sold = CAR_IDS.filter((id) => CARS[id].price > 0);
  const garage = new Garage(newOwned(), () => {});
  const at: number[] = [];
  let minutes = 0;
  for (let i = 0; at.length < sold.length && i < 5000; i++) {
    const r = runs[i % runs.length]!;
    minutes += (r.seconds + BETWEEN) / 60;
    garage.earn(r.pay);
    const goal = garage.goal()!;
    if (goal.missing === 0 && garage.buyCar(goal.car)) at.push(minutes);
  }
  if (process.env.SIZES) console.info(at.map((m) => m.toFixed(0)).join(' / '), 'minutes');
  expect(at).toHaveLength(sold.length);
  expect(at[0]).toBeGreaterThan(14);
  expect(at[0]).toBeLessThan(26);
  expect(at.at(-1)! / 60).toBeGreaterThan(5);
  expect(at.at(-1)! / 60).toBeLessThan(7);
  expect(CARS.coupe.price).toBe(0);
});
