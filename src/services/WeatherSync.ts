import { CONFIG } from '../config/config';
import type { WeatherKind } from '../config/weather';
import { errorLog } from '../safety/ErrorLog';
import { CITIES, cityForZone, searchCities, type City } from './cities';
import { fetchJson } from './SafeNetwork';
import { kindFromWmo } from './wmo';

export type Badge = 'approx' | 'ip' | 'gps' | 'manual';

export interface Place {
  name: string;
  country: string;
  lat: number;
  lon: number;
  badge: Badge;
}

export interface Report {
  kind: WeatherKind;
  tempC: number | null;
  /** 0 to 1. */
  cloud: number;
  windKmh: number;
  /** Seconds the local clock there is ahead of UTC. */
  utcOffset: number | null;
  /** False when nothing could be fetched and Midnight Rain stands in. */
  live: boolean;
}

interface Cached {
  key: string;
  at: number;
  report: Report;
}

export interface SavedPlace {
  place: Place | null;
  cache: Cached | null;
}

export interface WeatherDeps {
  fetchJson: typeof fetchJson;
  now: () => number;
  zone: () => string;
  offset: () => number;
  load: () => SavedPlace;
  save: (s: SavedPlace) => void;
}

const FALLBACK: Report = { kind: 'rain', tempC: null, cloud: 1, windKmh: 15, utcOffset: null, live: false };
const round = (x: number): number => Math.round(x * 10) / 10;
const num = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/[^\p{L}\p{M}\p{N} .,'()-]/gu, '').trim().slice(0, 40) : '');

/** Checks every field of a forecast. Null when it cannot be trusted. */
export const parseForecast = (data: Record<string, unknown> | null): Report | null => {
  const c = data?.current;
  if (!c || typeof c !== 'object') return null;
  const cur = c as Record<string, unknown>;
  const code = num(cur.weather_code, 0, 99);
  let kind = code === null ? null : kindFromWmo(code);
  if (!kind) return null;
  const falling = (num(cur.rain, 0, 500) ?? 0) + (num(cur.showers, 0, 500) ?? 0);
  // Some stations report a dry code while it is measurably raining or snowing.
  if ((kind === 'clear' || kind === 'cloudy') && (num(cur.snowfall, 0, 200) ?? 0) > 0.05) kind = 'snow';
  else if ((kind === 'clear' || kind === 'cloudy') && falling > 0.15) kind = 'rain';
  return {
    kind,
    tempC: num(cur.temperature_2m, -90, 65),
    cloud: (num(cur.cloud_cover, 0, 100) ?? 50) / 100,
    windKmh: num(cur.wind_speed_10m, 0, 400) ?? 0,
    utcOffset: num(data?.utc_offset_seconds, -50_400, 50_400),
    live: true,
  };
};

const IP_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';

/**
 * Finds where the player is, cheaply and without a prompt, then asks for the weather there.
 * Time zone first, then an IP lookup, and GPS only after a tap. Everything degrades to a good default.
 */
export class WeatherSync {
  place: Place;
  report: Report = FALLBACK;
  busy = false;
  onChange: (() => void) | null = null;
  private saved: SavedPlace;
  private ticket = 0;

  constructor(private d: WeatherDeps) {
    this.saved = d.load();
    this.place = this.saved.place ?? this.guess();
    if (this.saved.cache && this.fresh(this.saved.cache)) this.report = this.saved.cache.report;
  }

  private guess(): Place {
    let zone = '';
    try {
      zone = this.d.zone();
    } catch {
      // Very old or locked-down browsers. The offset still gives a sensible city.
    }
    return { ...pickCity(cityForZone(zone, this.d.offset())), badge: 'approx' };
  }

  private key(): string {
    return `${round(this.place.lat)},${round(this.place.lon)}`;
  }

  private fresh(c: Cached): boolean {
    const age = this.d.now() - c.at;
    return c.key === this.key() && age >= 0 && age < CONFIG.weather.cacheMinutes * 60_000;
  }

  /** Call once after boot. Never blocks it. */
  async start(): Promise<void> {
    if (!this.saved.place) await this.locateByIp();
    await this.refresh();
  }

  /** Coarse position from the network address. The request carries no coordinates. */
  private async locateByIp(): Promise<void> {
    const ticket = ++this.ticket;
    const r = await this.d.fetchJson(`${IP_URL}?localityLanguage=en`, CONFIG.weather.timeoutMs);
    if (ticket !== this.ticket) return;
    const place = parsePlace(r, 'ip');
    if (!place) return;
    this.place = place;
    this.onChange?.();
  }

  /** After the player's tap only. Coordinates are the device's own. */
  async useGps(geo: Geolocation | undefined): Promise<boolean> {
    if (!geo) return false;
    const pos = await new Promise<GeolocationPosition | null>((done) => {
      try {
        geo.getCurrentPosition(done, () => done(null), { enableHighAccuracy: false, timeout: 4000, maximumAge: 600_000 });
      } catch {
        done(null);
      }
    });
    if (!pos) return false;
    const ticket = ++this.ticket;
    const lat = round(pos.coords.latitude);
    const lon = round(pos.coords.longitude);
    const r = await this.d.fetchJson(`${IP_URL}?latitude=${lat}&longitude=${lon}&localityLanguage=en`, CONFIG.weather.timeoutMs);
    if (ticket !== this.ticket) return true;
    const named = parsePlace(r, 'gps');
    this.setPlace(named ? { ...named, lat, lon } : { ...nearest(lat, lon), lat, lon, badge: 'gps' });
    await this.refresh();
    return true;
  }

  search(query: string): City[] {
    return searchCities(query);
  }

  /** Towns too small for the bundled table. Only the typed name is sent. */
  async searchOnline(query: string): Promise<City[]> {
    const base = CONFIG.weather.provider === 'custom_proxy' ? CONFIG.weather.proxyUrl : 'https://geocoding-api.open-meteo.com';
    if (!base) return [];
    return parseCities(await this.d.fetchJson(`${base}/v1/search?name=${encodeURIComponent(query.slice(0, 40))}&count=5&language=en&format=json`, CONFIG.weather.timeoutMs));
  }

  async useCity(c: City): Promise<void> {
    this.ticket++;
    this.setPlace({ ...pickCity(c), badge: 'manual' });
    await this.refresh();
  }

  /** Forget the chosen city and go back to automatic. */
  async useAuto(): Promise<void> {
    this.saved.place = null;
    this.place = this.guess();
    this.persist();
    await this.start();
  }

  private setPlace(p: Place): void {
    this.place = this.saved.place = p;
    this.persist();
    this.onChange?.();
  }

  async refresh(): Promise<void> {
    if (this.saved.cache && this.fresh(this.saved.cache)) {
      this.report = this.saved.cache.report;
      this.onChange?.();
      return;
    }
    const base = CONFIG.weather.provider === 'custom_proxy' ? CONFIG.weather.proxyUrl : 'https://api.open-meteo.com';
    if (!base) {
      errorLog.add('warn', 'weather proxy is selected but has no address');
      this.report = FALLBACK;
      this.onChange?.();
      return;
    }
    const key = this.key();
    const [lat, lon] = key.split(',');
    this.busy = true;
    this.onChange?.();
    const data = await this.d.fetchJson(
      `${base}/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,is_day,rain,showers,snowfall,weather_code,cloud_cover,wind_speed_10m&timezone=auto`,
      CONFIG.weather.timeoutMs,
    );
    this.busy = false;
    // The place may have changed while we waited; that newer request will report instead.
    if (key === this.key()) {
      const report = parseForecast(data);
      this.report = report ?? FALLBACK;
      if (report) {
        this.saved.cache = { key, at: this.d.now(), report };
        this.persist();
      }
    }
    this.onChange?.();
  }

  private persist(): void {
    this.d.save(this.saved);
  }
}

const pickCity = (c: City): Omit<Place, 'badge'> => ({ name: c.name, country: c.country, lat: c.lat, lon: c.lon });

const nearest = (lat: number, lon: number): Omit<Place, 'badge'> => {
  let best = CITIES[0]!;
  let d = Infinity;
  for (const c of CITIES) {
    const k = (c.lat - lat) ** 2 + ((c.lon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (k < d) {
      d = k;
      best = c;
    }
  }
  return pickCity(best);
};

const parsePlace = (r: Record<string, unknown> | null, badge: Badge): Place | null => {
  if (!r) return null;
  const lat = num(r.latitude, -90, 90);
  const lon = num(r.longitude, -180, 180);
  const name = text(r.city) || text(r.locality) || text(r.principalSubdivision);
  const country = typeof r.countryCode === 'string' && /^[A-Z]{2}$/.test(r.countryCode) ? r.countryCode : '';
  if (lat === null || lon === null || !name || !country) return null;
  return { name, country, lat: round(lat), lon: round(lon), badge };
};

const parseCities = (r: Record<string, unknown> | null): City[] => {
  const out: City[] = [];
  for (const v of Array.isArray(r?.results) ? r.results.slice(0, 5) : []) {
    const c = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const p = parsePlace({ ...c, city: c.name, countryCode: c.country_code }, 'manual');
    if (p) out.push({ name: p.name, country: p.country, lat: p.lat, lon: p.lon, tz: typeof c.timezone === 'string' ? c.timezone.slice(0, 40) : '' });
  }
  return out;
};

/** Rebuilds what was stored, trusting nothing. */
export const parseSavedPlace = (v: unknown): SavedPlace => {
  const out: SavedPlace = { place: null, cache: null };
  if (!v || typeof v !== 'object') return out;
  const o = v as Record<string, unknown>;
  const p = o.place as Record<string, unknown> | null | undefined;
  if (p && typeof p === 'object') {
    const lat = num(p.lat, -90, 90);
    const lon = num(p.lon, -180, 180);
    const name = text(p.name);
    const badge = p.badge === 'gps' || p.badge === 'manual' ? p.badge : null;
    if (lat !== null && lon !== null && name && badge && typeof p.country === 'string') {
      out.place = { name, country: p.country.slice(0, 2), lat, lon, badge };
    }
  }
  const c = o.cache as Record<string, unknown> | null | undefined;
  const r = c?.report as Record<string, unknown> | undefined;
  if (c && r && typeof c.key === 'string' && typeof c.at === 'number') {
    const kinds: WeatherKind[] = ['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm'];
    if (kinds.includes(r.kind as WeatherKind)) {
      out.cache = {
        key: c.key,
        at: c.at,
        report: { kind: r.kind as WeatherKind, tempC: num(r.tempC, -90, 65), cloud: num(r.cloud, 0, 1) ?? 0.5, windKmh: num(r.windKmh, 0, 400) ?? 0, utcOffset: num(r.utcOffset, -50_400, 50_400), live: true },
      };
    }
  }
  return out;
};
