import { describe, expect, it } from 'vitest';
import { cleanPlate, FACTORY, PLATE_PRICE, STYLE, STYLE_KINDS } from '../../src/config/style';
import { CAR_IDS, CARS } from '../../src/config/vehicles';
import { parseSave } from '../../src/safety/SafeStorage';
import { Garage, newOwned, parseOwned } from '../../src/services/Garage';
import { runPay } from '../../src/sim/economy';

const rich = (credits: number): { g: Garage; saves: () => number } => {
  let n = 0;
  const g = new Garage({ ...newOwned(), credits }, () => void n++);
  return { g, saves: () => n };
};

describe('pay', () => {
  it('adds up, line by line', () => {
    const p = runPay({ distance: 3200, nearMisses: 17, insane: 2, overdrives: 1, threads: 2, ghosts: 1, kisses: 1, lasts: 1, slingshots: 2, pieces: 3 });
    expect(p).toEqual({ distance: 192, near: 120, insane: 60, overdrive: 150, named: 210, pieces: 135, total: 867 });
  });
  it('is never negative and never NaN', () => {
    expect(runPay({ distance: NaN, nearMisses: 0, insane: 3, overdrives: -1, threads: 0, ghosts: 0, kisses: 0, lasts: 0, slingshots: 0, pieces: NaN }).total).toBe(90);
  });
});

describe('buying', () => {
  it('takes the price once, and only when there is enough', () => {
    const { g, saves } = rich(CARS.drift.price - 1);
    expect(g.buyCar('drift')).toBe(false);
    expect(g.own.credits).toBe(CARS.drift.price - 1);
    expect(saves()).toBe(0);
    g.earn(1);
    expect(g.buyCar('drift')).toBe(true);
    expect(g.own.credits).toBe(0);
    expect(g.own.car).toBe('drift');
    g.earn(CARS.drift.price);
    expect(g.buyCar('drift')).toBe(false);
    expect(g.own.credits).toBe(CARS.drift.price);
    expect(saves()).toBe(1);
  });
  it('cannot drive or wear what is not owned', () => {
    const { g } = rich(0);
    expect(g.chooseCar('hyper')).toBe(false);
    expect(g.wear('paint', 'black')).toBe(false);
    expect(g.wear('paint', 'nonsense')).toBe(false);
    expect(g.buyStyle('paint', 'nonsense')).toBe(false);
    expect(g.setPlate('HELLO')).toBe(false);
    expect(g.own).toEqual({ ...newOwned(), credits: 0 });
  });
  it('a bought look fits every car, and each car remembers its own', () => {
    const { g } = rich(CARS.drift.price + 20000);
    expect(g.buyStyle('paint', 'black')).toBe(true);
    g.buyCar('drift');
    expect(g.look.paint).toBe('white');
    expect(g.wear('paint', 'black')).toBe(true);
    g.wear('paint', 'graphite');
    g.chooseCar('coupe');
    expect(g.look.paint).toBe('black');
  });
  it('the factory colour of a car is always free for that car', () => {
    const { g } = rich(CARS.track.price);
    g.buyCar('track');
    expect(g.wear('paint', 'graphite')).toBe(true);
    expect(g.wear('paint', FACTORY.track.paint)).toBe(true);
    expect(g.has('paint', 'amber', 'coupe')).toBe(false);
  });
  it('plates take capital letters, digits and one space', () => {
    expect(cleanPlate('  night  77!<b>')).toBe('NIGHT 7');
    const { g } = rich(PLATE_PRICE);
    expect(g.buyPlate('go 4 it')).toBe(true);
    expect(g.look.plate).toBe('GO 4 IT');
    expect(g.setPlate('???')).toBe(true);
    expect(g.look.plate).toBe('OVERDRV');
  });
  it('names the cheapest missing car as the goal, and none when all are owned', () => {
    const { g } = rich(4000);
    expect(g.goal()).toEqual({ car: 'drift', price: CARS.drift.price, missing: CARS.drift.price - 4000 });
    g.earn(1e6);
    for (const id of CAR_IDS) g.buyCar(id);
    expect(g.goal()).toBeNull();
  });
});

describe('the garage in the save', () => {
  it('survives being written and read again', () => {
    const { g } = rich(1e6);
    g.buyCar('hyper');
    g.buyStyle('glow', 'ice');
    g.buyPlate('NL 1');
    expect(parseOwned(JSON.parse(JSON.stringify(g.own)))).toEqual(g.own);
  });
  it('an old save without a garage gets an empty one and keeps its best', () => {
    const s = parseSave(JSON.stringify({ version: 1, best: 777, runs: 3, settings: { volume: 0.2 } }));
    expect(s.best).toBe(777);
    expect(s.garage).toEqual(newOwned());
    expect(s.settings.musicVolume).toBeGreaterThan(0);
  });
  it.each([
    [null], [[]], ['x'], [{ credits: -5 }], [{ credits: 'lots' }], [{ credits: Infinity }], [{ car: 'hyper' }], [{ cars: 'hyper', car: 'hyper' }],
    [{ cars: ['__proto__', 7, 'tank'], styles: ['paint:gold', null], looks: { coupe: { paint: 'black', rims: 3, plate: 'HACK' } } }],
  ])('%j becomes a garage that works', (raw) => {
    const o = parseOwned(raw);
    expect(o).toEqual(newOwned());
  });
});

it('every look has a name of its own and at least one free choice', () => {
  for (const k of STYLE_KINDS) {
    expect(new Set(STYLE[k].map((s) => s.id)).size).toBe(STYLE[k].length);
    expect(STYLE[k][0]!.price).toBe(0);
    for (const id of CAR_IDS) expect(STYLE[k].some((s) => s.id === FACTORY[id][k])).toBe(true);
  }
});
