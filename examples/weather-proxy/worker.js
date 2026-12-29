/**
 * Example weather proxy for NIGHTLINE // OVERDRIVE.
 *
 * Open-Meteo's free service is for non-commercial use, and a site with ads counts as commercial. A public build
 * therefore talks to this small function, which holds the paid key and shares one answer between everybody
 * within the same 0.1 degree cell for 15 minutes.
 *
 * Written against the standard Request, Response and Cache interfaces, for Cloudflare Workers.
 * Secrets and settings: OPEN_METEO_KEY, and ALLOWED_ORIGIN such as https://nightline.example
 */
const MINUTES = 15;
const FIELDS = 'temperature_2m,relative_humidity_2m,is_day,rain,showers,snowfall,weather_code,cloud_cover,wind_speed_10m';

const reply = (body, status, env, seconds = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': env.ALLOWED_ORIGIN,
      vary: 'Origin',
      'cache-control': seconds ? `public, max-age=${seconds}` : 'no-store',
    },
  });

/** Builds the address to ask, from checked values only. Nothing else the caller sends is passed on. Null when it makes no sense. */
export const target = (url, key) => {
  const q = url.searchParams;
  if (url.pathname === '/v1/forecast') {
    const raw = [q.get('latitude'), q.get('longitude')];
    if (raw.some((v) => !v)) return null;
    const [lat, lon] = raw.map(Number);
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
    return `https://customer-api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}&current=${FIELDS}&timezone=auto&apikey=${encodeURIComponent(key)}`;
  }
  if (url.pathname === '/v1/search') {
    const name = (q.get('name') ?? '').trim().toLowerCase().slice(0, 40);
    if (name.length < 2) return null;
    return `https://customer-geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=5&language=en&format=json&apikey=${encodeURIComponent(key)}`;
  }
  return null;
};

export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'GET') return reply({ error: 'method' }, 405, env);
    if (!env.OPEN_METEO_KEY || !env.ALLOWED_ORIGIN) return reply({ error: 'not configured' }, 500, { ALLOWED_ORIGIN: 'null' });
    const url = new URL(request.url);
    const ask = target(url, env.OPEN_METEO_KEY);
    if (!ask) return reply({ error: 'bad request' }, 400, env);

    // The cache key is the cleaned question without the secret, so 18.52 and 18.49 share one answer.
    const clean = new URL(ask);
    clean.searchParams.delete('apikey');
    const key = new Request(`${url.origin}${clean.pathname}${clean.search}`);
    const hit = await caches.default.match(key);
    if (hit) return hit;

    try {
      const res = await fetch(ask, { signal: AbortSignal.timeout(3500) });
      if (!res.ok) return reply({ error: 'weather service' }, 502, env);
      const out = reply(await res.json(), 200, env, MINUTES * 60);
      ctx.waitUntil(caches.default.put(key, out.clone()));
      return out;
    } catch {
      return reply({ error: 'weather service' }, 502, env);
    }
  },
};
