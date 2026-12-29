import { describe, expect, it } from 'vitest';
import { parseSave } from '../../src/safety/SafeStorage';
import { CITIES } from '../../src/services/cities';
import { ALL_MISSIONS, type Mission, Missions, missionsOf, newMissions, parseMissions, type Where } from '../../src/services/Missions';
import { Scoring } from '../../src/sim/Scoring';
import { missionText } from '../../src/ui/missionList';

const DAY = 86400_000;
const dayOf = (i: number): string => new Date(Date.UTC(2026, 11, 26) + i * DAY).toISOString().slice(0, 10);
const here = (w: Partial<Where> = {}): Where => ({ view: 'chase', mode: 'auto', kind: 'clear', city: 'Nowhere', ...w });
/** The first day on which this mission is up. */
const dayWith = (id: string): number => {
  for (let i = 0; i < 4000; i++) if (missionsOf(dayOf(i)).some((m) => m.id === id)) return i;
  throw new Error(`${id} never comes up`);
};
const on = (i: number): { m: Missions; done: Mission[]; clock: { t: number } } => {
  const clock = { t: Date.UTC(2026, 11, 26, 10) + i * DAY };
  const m = new Missions(newMissions(), () => clock.t), done: Mission[] = [];
  m.onDone = (x) => void done.push(x);
  return { m, done, clock };
};

describe('missions of the day', () => {
  it('are the same all day and three of a different sort', () => {
    for (let i = 0; i < 400; i++) {
      const a = missionsOf(dayOf(i));
      expect(a).toEqual(missionsOf(dayOf(i)));
      expect(new Set(a.map((m) => m.id)).size).toBe(3);
      expect(a.map((m) => ALL_MISSIONS.find((t) => t.id === m.id)!.level)).toEqual(['easy', 'skill', 'explore']);
      for (const m of a) {
        expect(CITIES.some((c) => c.name === m.city)).toBe(true);
        expect(m.pay).toBeGreaterThanOrEqual(150);
        expect(m.pay).toBeLessThanOrEqual(600);
        expect(missionText(m)).not.toMatch(/[{}]|undefined/);
      }
    }
  });
  it('all come up, and two days in a row are rarely alike', () => {
    for (const { id } of ALL_MISSIONS) expect(dayWith(id)).toBeGreaterThanOrEqual(0);
    let same = 0;
    for (let i = 0; i < 300; i++) if (missionsOf(dayOf(i)).map((m) => m.id).join() === missionsOf(dayOf(i + 1)).map((m) => m.id).join()) same++;
    expect(same).toBeLessThan(8);
  });
});

describe('following a run', () => {
  it('distance adds up over runs, pays once, and is kept in the save', () => {
    const { m, done } = on(dayWith('distance'));
    const i = m.list.findIndex((x) => x.id === 'distance'), goal = m.list[i]!.goal;
    for (let run = 0; run < 3; run++) {
      const s = new Scoring();
      m.begin();
      s.distance = goal * 0.4;
      m.look(s, here());
      m.look(s, here());
    }
    expect(done.filter((x) => x.id === 'distance')).toHaveLength(1);
    expect(m.own.done[i]).toBe(goal);
    expect(parseMissions(JSON.parse(JSON.stringify(m.own)))).toEqual(m.own);
  });
  it('a clean drive has to happen in one run', () => {
    const { m, done } = on(dayWith('clean'));
    const goal = m.list.find((x) => x.id === 'clean')!.goal;
    for (let run = 0; run < 3; run++) {
      const s = new Scoring();
      m.begin();
      s.clean = goal * 0.6;
      m.look(s, here());
    }
    expect(done.some((x) => x.id === 'clean')).toBe(false);
  });
  it.each([
    ['cockpit', { view: 'cockpit' }], ['rain', { kind: 'storm' }], ['snow', { kind: 'snow' }], ['gears', { mode: 'gears' }], ['pedal', { mode: 'gears' }],
  ] as [string, Partial<Where>][])('%s counts only the metres driven that way', (id, right) => {
    const { m, done } = on(dayWith(id));
    const goal = m.list.find((x) => x.id === id)!.goal, s = new Scoring();
    m.begin();
    s.distance = goal * 2;
    m.look(s, here());
    expect(done.some((x) => x.id === id)).toBe(false);
    s.distance += goal * 0.99;
    m.look(s, here(right));
    expect(done.some((x) => x.id === id)).toBe(false);
    s.distance += goal * 0.02;
    m.look(s, here(right));
    expect(done.some((x) => x.id === id)).toBe(true);
  });
  it('the city of the mission can be driven in', () => {
    const { m, done } = on(dayWith('city'));
    const mission = m.list.find((x) => x.id === 'city')!, s = new Scoring();
    m.begin();
    s.distance = mission.goal;
    m.look(s, here({ city: mission.city }));
    expect(done).toContain(mission);
  });
  it('a new day starts at zero, but not in the middle of a run', () => {
    const { m, clock } = on(0);
    const first = m.list;
    m.begin();
    clock.t += DAY;
    m.look(new Scoring(), here());
    expect(m.list).toBe(first);
    m.own.done[0] = 5;
    m.own.paid[1] = true;
    m.begin();
    expect(m.list).not.toBe(first);
    expect(m.own).toEqual({ day: dayOf(1), done: [0, 0, 0], paid: [false, false, false] });
  });
});

describe('the save', () => {
  it.each([[null], ['x'], [{ day: 5 }], [{ day: '2026-12-26<b>' }], [[]]])('%j becomes an empty day', (raw) => expect(parseMissions(raw)).toEqual(newMissions()));
  it('broken numbers fall back one by one', () => {
    expect(parseMissions({ day: '2026-12-26', done: [NaN, -4, 7], paid: [1, true] })).toEqual({ day: '2026-12-26', done: [0, 0, 7], paid: [false, true, false] });
  });
  it('the old throttle switch becomes the pedal', () => {
    expect(parseSave(JSON.stringify({ version: 1, settings: { autoThrottle: false } })).settings.drive).toBe('pedal');
    expect(parseSave(JSON.stringify({ version: 1, settings: { autoThrottle: true } })).settings.drive).toBe('auto');
    expect(parseSave(JSON.stringify({ version: 1, best: 5 })).settings.drive).toBe('auto');
    expect(parseSave(JSON.stringify({ version: 2, settings: { drive: 'fly' } })).settings.drive).toBe('auto');
  });
});
