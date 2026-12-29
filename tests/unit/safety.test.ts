import { describe, expect, it, vi } from 'vitest';
import { Pace } from '../../src/core/Pace';
import { EventBus } from '../../src/core/events';
import { StateMachine } from '../../src/core/StateMachine';
import { detectTier, QualityScaler } from '../../src/safety/QualityScaler';
import { defaultSave, parseSave, SafeStorage, type StorageLike } from '../../src/safety/SafeStorage';

describe('state machine', () => {
  const make = (): { m: StateMachine; bad: string[] } => {
    const bad: string[] = [];
    return { m: new StateMachine(() => {}, (x) => bad.push(x)), bad };
  };
  it('plays a full run and restarts', () => {
    const { m, bad } = make();
    for (const s of ['MENU', 'COUNTDOWN', 'DRIVING', 'CRASH', 'RESULTS', 'COUNTDOWN', 'DRIVING'] as const) expect(m.go(s)).toBe(true);
    expect(bad).toEqual([]);
  });
  it('logs and ignores illegal moves', () => {
    const { m, bad } = make();
    expect(m.go('DRIVING')).toBe(false);
    expect(m.state).toBe('BOOT');
    expect(bad).toHaveLength(1);
  });
  it('pauses only where it makes sense, and blocks moves during an ad', () => {
    const { m } = make();
    expect(m.setOverlay('PAUSED')).toBe(false);
    m.go('MENU');
    m.go('COUNTDOWN');
    m.go('DRIVING');
    expect(m.setOverlay('PAUSED')).toBe(true);
    expect(m.setOverlay('AD_BREAK')).toBe(false);
    m.setOverlay('NONE');
    m.setOverlay('AD_BREAK');
    expect(m.go('CRASH')).toBe(false);
  });
});

describe('storage', () => {
  it.each([null, '', '{', '[]', '7', 'null', '{"settings":5,"best":"x"}', '{"best":-3,"runs":1e999}'])('survives %j', (raw) => {
    expect(parseSave(raw)).toEqual(defaultSave());
  });
  it('keeps good fields next to bad ones', () => {
    const s = parseSave('{"version":1,"best":1234,"settings":{"touch":"buttons","quality":"ultra","haptics":false}}');
    expect(s.best).toBe(1234);
    expect(s.settings).toMatchObject({ touch: 'buttons', quality: 'auto', haptics: false });
  });
  it('falls back to memory when storage throws on access, read or write', () => {
    const denied = new SafeStorage('k', () => {
      throw new Error('denied');
    });
    denied.data.best = 5;
    expect(() => denied.save()).not.toThrow();
    expect(denied.persistent).toBe(false);
    const full: StorageLike = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    const s = new SafeStorage('k', () => full);
    expect(() => s.save()).not.toThrow();
    expect(s.persistent).toBe(false);
  });
});

describe('quality scaler', () => {
  const feed = (q: QualityScaler, fps: number, seconds: number): number => {
    let drops = 0;
    for (let i = 0; i < fps * seconds; i++) if (q.sample(1 / fps)) drops++;
    return drops;
  };
  it('steps down after 3 s of low frame rate, resolution first', () => {
    const q = new QualityScaler(() => {});
    q.configure('auto', 'medium', 3);
    expect(q.state.dpr).toBe(1.5);
    expect(feed(q, 60, 10)).toBe(0);
    expect(feed(q, 30, 2)).toBe(0);
    expect(feed(q, 30, 3)).toBe(1);
    expect(q.state.dpr).toBeCloseTo(1.2);
  });
  it('accepts 30 fps on Low', () => {
    const q = new QualityScaler(() => {});
    q.configure('auto', 'low', 2);
    expect(feed(q, 30, 20)).toBe(0);
  });
  it('steps up once per session at most', () => {
    const q = new QualityScaler(() => {});
    q.configure('auto', 'medium', 2);
    feed(q, 25, 10);
    const low = q.level;
    expect(low).toBeGreaterThan(1);
    feed(q, 60, 30);
    q.betweenRuns();
    q.betweenRuns();
    expect(q.level).toBe(low - 1);
  });
  it('leaves a manual choice alone and ignores stalls', () => {
    const q = new QualityScaler(() => {});
    q.configure('high', 'low', 3);
    expect(feed(q, 12, 20)).toBe(0);
    expect(q.state.tier).toBe('high');
    q.configure('auto', 'medium', 1);
    for (let i = 0; i < 50; i++) expect(q.sample(1.5)).toBe(false);
  });
  it('chooses the sharpest picture that fits the card', () => {
    const q = new QualityScaler(() => {});
    q.configure('auto', 'medium', 1.25);
    expect(q.fit(12)).toBe(12);
    expect(q.state.dpr).toBe(1.25);
    const ms = q.fit(20);
    expect(ms).toBeLessThan(14.5);
    const dpr = q.state.dpr;
    expect(dpr).toBeLessThan(1.05);
    // The same scene timed again at its new size changes nothing.
    q.fit(ms);
    expect(q.state.dpr).toBe(dpr);
    // An easy scene gets the full picture back.
    q.fit(5);
    expect(q.state.dpr).toBe(1.25);
    q.resize(0.8);
    expect(q.state.dpr).toBeCloseTo(1);
    q.fit(400);
    expect(q.state.dpr).toBeCloseTo(1.25 * 0.64);
    expect(q.fit(NaN)).toBeNaN();
    expect(q.state.dpr).toBeCloseTo(1.25 * 0.64);
    q.configure('high', 'medium', 1.25);
    expect(q.fit(60)).toBe(60);
    expect(q.state.dpr).toBe(1.25);
  });
  it('gives up everything before it gives up, and never sharpens on the way', () => {
    const q = new QualityScaler(() => {});
    q.configure('auto', 'high', 2);
    q.fit(60);
    let last = { ...q.state };
    for (let i = 0; i < 40; i++) {
      feed(q, 15, 4);
      expect(q.state.dpr).toBeLessThanOrEqual(last.dpr);
      last = { ...q.state };
    }
    expect(last).toMatchObject({ post: false, mirror: 0, shadow: 0 });
    expect(last.dpr).toBeGreaterThanOrEqual(0.6);
    expect(last.chunks).toBeGreaterThanOrEqual(4);
  });
  it('guesses sensible tiers', () => {
    expect(detectTier({ gpu: 'SwiftShader', memoryGb: 16, cores: 16, coarsePointer: false })).toBe('low');
    expect(detectTier({ gpu: 'Mali-G52', memoryGb: 3, cores: 8, coarsePointer: true })).toBe('low');
    expect(detectTier({ gpu: 'Adreno 730', memoryGb: 8, cores: 8, coarsePointer: true })).toBe('medium');
    expect(detectTier({ gpu: 'NVIDIA GeForce RTX 3060', memoryGb: 8, cores: 12, coarsePointer: false })).toBe('high');
  });
});

it('one broken listener does not stop the others', () => {
  const onError = vi.fn();
  const bus = new EventBus(onError);
  const good = vi.fn();
  bus.on('bump', () => {
    throw new Error('x');
  });
  bus.on('bump', good);
  bus.emit('bump', { rear: false });
  expect(good).toHaveBeenCalledOnce();
  expect(onError).toHaveBeenCalledOnce();
});

describe('pacing', () => {
  /** Runs a screen for some seconds and counts what was drawn per second. */
  const drawn = (hz: number, cost: number): number => {
    const p = new Pace();
    p.cost = cost;
    let n = 0;
    for (let i = 0; i < hz * 6; i++) if (p.due((i * 1000) / hz + (i % 3) * 0.3, 1000 / hz) && i >= hz * 2) n++;
    return n / 4;
  };
  it.each([[60, 12, 60], [60, 25, 60], [120, 5, 120], [120, 14, 60], [120, 40, 60], [144, 6, 144], [144, 9, 72], [90, 14, 90], [75, 30, 75]])('%i Hz, %i ms per frame: about %i fps', (hz, cost, fps) => {
    expect(drawn(hz, cost)).toBeCloseTo(fps, -0.5);
  });
  it('draws everything while it knows nothing', () => {
    expect(drawn(120, 0)).toBe(120);
  });
});
