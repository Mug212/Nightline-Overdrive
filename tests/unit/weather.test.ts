import { describe, expect, it, vi } from 'vitest';
import { CHOICES, PRESETS, WEATHER } from '../../src/config/weather';
import { CITIES, cityForZone, distanceKm, driveSideFor, nearestCities, searchCities } from '../../src/services/cities';
import { Outside } from '../../src/services/Outside';
import { moonPhase, sunAt } from '../../src/services/SunMoon';
import { parseForecast, parseSavedPlace, WeatherSync, type SavedPlace, type WeatherDeps } from '../../src/services/WeatherSync';
import { kindFromWmo } from '../../src/services/wmo';

describe('weather codes', () => {
  // Every code Open-Meteo documents.
  const table = { clear: [0, 1], cloudy: [2, 3], fog: [45, 48], rain: [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82], snow: [71, 73, 75, 77, 85, 86], storm: [95, 96, 99] };
  it.each(Object.entries(table))('%s', (kind, codes) => {
    for (const c of codes) expect(kindFromWmo(c)).toBe(kind);
  });
  it('knows nothing about the rest', () => {
    const known = new Set(Object.values(table).flat());
    for (let c = -1; c <= 120; c++) if (!known.has(c)) expect(kindFromWmo(c)).toBeNull();
  });
});

describe('forecast', () => {
  const now = { weather_code: 3, temperature_2m: 21.4, cloud_cover: 80, wind_speed_10m: 14, rain: 0, showers: 0, snowfall: 0 };
  it('reads a good one', () => {
    expect(parseForecast({ utc_offset_seconds: 19800, current: now })).toEqual({ kind: 'cloudy', tempC: 21.4, cloud: 0.8, windKmh: 14, utcOffset: 19800, live: true });
  });
  it.each([null, {}, { current: null }, { current: 4 }, { current: {} }, { current: { ...now, weather_code: 'rain' } }, { current: { ...now, weather_code: 42 } }])('refuses %j', (bad) => {
    expect(parseForecast(bad as Record<string, unknown> | null)).toBeNull();
  });
  it('drops nonsense numbers but keeps the weather', () => {
    const r = parseForecast({ utc_offset_seconds: 1e9, current: { ...now, temperature_2m: 900, cloud_cover: -4, wind_speed_10m: NaN } });
    expect(r).toMatchObject({ kind: 'cloudy', tempC: null, cloud: 0.5, windKmh: 0, utcOffset: null });
  });
  it('believes the gauge when the code says dry', () => {
    expect(parseForecast({ current: { ...now, rain: 0.6 } })?.kind).toBe('rain');
    expect(parseForecast({ current: { ...now, snowfall: 0.3 } })?.kind).toBe('snow');
  });
});

describe('sun and moon', () => {
  it('is overhead on the equator at the equinox and low at the poles', () => {
    expect(sunAt(Date.UTC(2026, 2, 20, 12, 7), 0, 0).elevation).toBeGreaterThan(88);
    expect(Math.abs(sunAt(Date.UTC(2026, 2, 20, 12), 90, 0).elevation)).toBeLessThan(1);
  });
  it('gives London its midsummer and midwinter noon', () => {
    // 90 - 51.51 + 23.44 and 90 - 51.51 - 23.44.
    expect(sunAt(Date.UTC(2026, 5, 21, 12, 2), 51.51, -0.13).elevation).toBeCloseTo(61.93, 0);
    expect(sunAt(Date.UTC(2026, 11, 21, 11, 58), 51.51, -0.13).elevation).toBeCloseTo(15.05, 0);
  });
  it('rises in the east and sets in the west', () => {
    expect(sunAt(Date.UTC(2026, 2, 20, 6, 30), 19.08, 0).azimuth).toBeCloseTo(93, -1);
    expect(sunAt(Date.UTC(2026, 2, 20, 17, 30), 19.08, 0).azimuth).toBeCloseTo(268, -1);
  });
  it('is dark in Mumbai at local midnight', () => {
    expect(sunAt(Date.UTC(2026, 11, 26, 18, 30), 19.08, 72.88).elevation).toBeLessThan(-60);
  });
  it('knows a new and a full moon', () => {
    // New moon 2000-01-06 18:14 UTC, full moon 2000-01-21 04:40 UTC.
    const p = moonPhase(Date.UTC(2000, 0, 6, 18, 14));
    expect(Math.min(p, 1 - p)).toBeLessThan(0.02);
    expect(Math.abs(moonPhase(Date.UTC(2000, 0, 21, 4, 40)) - 0.5)).toBeLessThan(0.03);
  });
});

describe('cities', () => {
  it('has only sound rows', () => {
    for (const c of CITIES) {
      expect(c.name && c.tz, JSON.stringify(c)).toBeTruthy();
      expect(c.country, c.name).toMatch(/^[A-Z]{2}$/);
      expect(Math.abs(c.lat), c.name).toBeLessThanOrEqual(90);
      expect(Math.abs(c.lon), c.name).toBeLessThanOrEqual(180);
      expect(() => new Intl.DateTimeFormat('en', { timeZone: c.tz }), c.name).not.toThrow();
    }
  });
  it('guesses from the time zone, old names and unknown zones', () => {
    expect(cityForZone('Asia/Calcutta', -330).country).toBe('IN');
    expect(cityForZone('Europe/Berlin', -60).country).toBe('DE');
    expect(cityForZone('Mars/Base', 0).name).toBeTruthy();
    expect(cityForZone('', 300).lon).toBeLessThan(-50);
  });
  it('covers every zone the browser knows with some city', () => {
    for (const z of Intl.supportedValuesOf('timeZone')) expect(cityForZone(z, 0).name).toBeTruthy();
  });
  it('searches by start, middle and without accents', () => {
    expect(searchCities('mum')[0]?.name).toBe('Mumbai');
    expect(searchCities('sao p')[0]?.name).toMatch(/^S.o Paulo$/);
    expect(searchCities('  ')).toEqual([]);
    expect(searchCities('zzzzz')).toEqual([]);
  });
  it('measures distance and drives on the right side', () => {
    const at = (n: string) => CITIES.find((c) => c.name === n)!;
    expect(distanceKm(at('Mumbai'), at('Delhi'))).toBeCloseTo(1150, -2);
    expect(nearestCities(at('Mumbai'), 4)).toHaveLength(4);
    expect(nearestCities(at('Mumbai'), 1)[0]!.city.name).not.toBe('Mumbai');
    expect(['IN', 'GB', 'JP', 'AU'].map(driveSideFor)).toEqual([-1, -1, -1, -1]);
    expect(['US', 'DE', 'CN', 'BR'].map(driveSideFor)).toEqual([1, 1, 1, 1]);
  });
});

const sky = (code = 61) => ({ utc_offset_seconds: 19800, current: { weather_code: code, temperature_2m: 24, cloud_cover: 90, wind_speed_10m: 10 } });
const PUNE = { latitude: 18.52, longitude: 73.86, city: 'Pune', countryCode: 'IN' };

const make = (answer: (url: string) => unknown, saved: SavedPlace = { place: null, cache: null }) => {
  const urls: string[] = [];
  let time = Date.UTC(2026, 6, 1, 12);
  const save = vi.fn();
  const deps: WeatherDeps = {
    fetchJson: async (url) => {
      urls.push(url);
      return (await answer(url)) as Record<string, unknown> | null;
    },
    now: () => time,
    zone: () => 'Asia/Kolkata',
    offset: () => -330,
    load: () => saved,
    save,
  };
  return { sync: new WeatherSync(deps), urls, save, wait: (min: number) => void (time += min * 60_000) };
};
const online = (code?: number) => (url: string): unknown => (url.includes('bigdatacloud') ? PUNE : sky(code));

describe('weather for the place the player is in', () => {
  it('starts with a guess, then the network place, then its weather', async () => {
    const { sync, urls } = make(online());
    expect(sync.place).toMatchObject({ country: 'IN', badge: 'approx' });
    expect(sync.report).toMatchObject({ kind: 'rain', live: false });
    await sync.start();
    expect(sync.place).toMatchObject({ name: 'Pune', badge: 'ip' });
    expect(sync.report).toMatchObject({ kind: 'rain', tempC: 24, live: true });
    expect(urls).toHaveLength(2);
    // The lookup by network address must not carry a position.
    expect(urls[0]).not.toMatch(/latitude|longitude/);
    expect(urls[1]).toMatch(/latitude=18\.5&longitude=73\.9&/);
  });
  it('stays playable when nothing answers', async () => {
    const { sync } = make(() => null);
    await sync.start();
    expect(sync.place.badge).toBe('approx');
    expect(sync.report).toMatchObject({ kind: 'rain', live: false });
    expect(sync.busy).toBe(false);
  });
  it('survives nonsense from the place service', async () => {
    const { sync } = make((u) => (u.includes('bigdatacloud') ? { latitude: 'x', longitude: 9e9, city: '<b>', countryCode: 'india' } : sky(0)));
    await sync.start();
    expect(sync.place.badge).toBe('approx');
    expect(sync.report.kind).toBe('clear');
  });
  it('keeps a report for a quarter of an hour', async () => {
    const { sync, urls, wait } = make(online());
    await sync.start();
    wait(14);
    await sync.refresh();
    expect(urls).toHaveLength(2);
    wait(2);
    await sync.refresh();
    expect(urls).toHaveLength(3);
  });
  it('remembers a chosen city and never sends it to the place service', async () => {
    const a = make(online(71));
    await a.sync.useCity(searchCities('Tokyo')[0]!);
    expect(a.sync.place).toMatchObject({ name: 'Tokyo', badge: 'manual' });
    expect(a.sync.report.kind).toBe('snow');
    expect(a.urls.some((u) => u.includes('bigdatacloud'))).toBe(false);
    const b = make(online(), parseSavedPlace(JSON.parse(JSON.stringify(a.save.mock.lastCall![0]))));
    await b.sync.start();
    expect(b.sync.place.name).toBe('Tokyo');
    expect(b.urls).toEqual([]);
    await b.sync.useAuto();
    expect(b.sync.place).toMatchObject({ name: 'Pune', badge: 'ip' });
  });
  it('lets the last choice win over a slow answer', async () => {
    let release = (_: unknown): void => {};
    const slow = new Promise((r) => (release = r));
    const { sync } = make((u) => (u.includes('latitude=35.7') ? slow : sky(0)));
    const first = sync.useCity(searchCities('Tokyo')[0]!);
    await sync.useCity(searchCities('London')[0]!);
    release(sky(95));
    await first;
    expect(sync.place.name).toBe('London');
    expect(sync.report.kind).toBe('clear');
  });
  it('uses the exact position only when asked, rounded to a tenth of a degree', async () => {
    const { sync, urls } = make(online());
    const geo = { getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: 18.52043, longitude: 73.85674 } } as GeolocationPosition) } as Geolocation;
    expect(await sync.useGps(geo)).toBe(true);
    expect(sync.place).toMatchObject({ name: 'Pune', badge: 'gps', lat: 18.5, lon: 73.9 });
    expect(urls.join()).not.toMatch(/18\.52|73\.85/);
  });
  it('takes no for an answer', async () => {
    const { sync, urls } = make(online());
    const no = { getCurrentPosition: (_: PositionCallback, bad: PositionErrorCallback) => bad({} as GeolocationPositionError) } as Geolocation;
    expect(await sync.useGps(no)).toBe(false);
    expect(await sync.useGps(undefined)).toBe(false);
    expect(urls).toEqual([]);
  });
  it('searches small towns online with the typed name only', async () => {
    const { sync, urls } = make(() => ({ results: [{ name: 'Lonavala', country_code: 'IN', latitude: 18.75, longitude: 73.41, timezone: 'Asia/Kolkata' }, { name: 5 }, null] }));
    expect(await sync.searchOnline('Lona & vala')).toEqual([{ name: 'Lonavala', country: 'IN', lat: 18.8, lon: 73.4, tz: 'Asia/Kolkata' }]);
    expect(urls[0]).toContain('name=Lona%20%26%20vala&');
    expect(urls[0]).not.toMatch(/latitude|longitude/);
  });
  it.each([null, 5, {}, { place: 3 }, { place: { lat: 99, lon: 0, name: 'x', badge: 'gps', country: 'IN' } }, { cache: { key: 'a', at: 1, report: { kind: 'lava' } } }])('ignores a broken save %j', (v) => {
    expect(parseSavedPlace(v)).toEqual({ place: null, cache: null });
  });
});

describe('the sky the game drives under', () => {
  it('follows the real sun and wind there', async () => {
    const { sync } = make((u) => (u.includes('bigdatacloud') ? PUNE : { utc_offset_seconds: 19800, current: { weather_code: 0, temperature_2m: 30, cloud_cover: 0, wind_speed_10m: 72 } }));
    await sync.start();
    const noon = new Outside(sync, () => Date.UTC(2026, 6, 1, 7));
    expect(noon.read('live')).toMatchObject({ kind: 'clear', wind: 1, grip: WEATHER.clear.grip });
    expect(noon.read('live').sunDeg).toBeGreaterThan(75);
    expect(noon.clock('live')).toBe('12:30');
    expect(noon.signs('live')).toMatchObject({ city: 'Pune', temp: '30°C' });
    expect(noon.signs('live').near).toHaveLength(3);
    expect(noon.signs('live').away).toHaveLength(3);
    expect(noon.side('auto')).toBe(-1);
    expect(noon.side('right')).toBe(1);
  });
  it('is Midnight Rain without a report', () => {
    const out = new Outside(make(() => null).sync, () => Date.UTC(2026, 6, 1, 7));
    expect(out.read('live')).toMatchObject({ kind: 'rain', sunDeg: -40 });
    expect(out.clock('live')).toBe(PRESETS.midnightRain.clock);
  });
  it('obeys every forced sky', () => {
    const out = new Outside(make(() => null).sync, () => 0);
    for (const c of CHOICES) {
      const r = out.read(c);
      expect(r.grip).toBeGreaterThan(0.7);
      if (c !== 'live') expect(r).toMatchObject({ kind: PRESETS[c].kind, sunDeg: PRESETS[c].sunDeg });
    }
  });
});
