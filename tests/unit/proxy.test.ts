import { afterEach, expect, it, vi } from 'vitest';
// @ts-expect-error plain JavaScript example, meant to be copied to a server.
import worker, { target } from '../../examples/weather-proxy/worker.js';

const url = (s: string): URL => new URL(`https://proxy.test${s}`);
const env = { OPEN_METEO_KEY: 'secret', ALLOWED_ORIGIN: 'https://game.test' };
afterEach(() => vi.unstubAllGlobals());

it('asks for one cell and passes nothing else on', () => {
  const a = target(url('/v1/forecast?latitude=18.523&longitude=73.86&hourly=everything&apikey=mine'), 'k') as string;
  expect(a).toContain('latitude=18.5&longitude=73.9&');
  expect(a).toContain('apikey=k');
  expect(a).not.toMatch(/hourly|mine/);
});

it.each(['/', '/v1/forecast', '/v1/forecast?latitude=99&longitude=0', '/v1/forecast?latitude=a&longitude=0', '/v1/forecast?latitude=&longitude=', '/v1/search?name=a', '/v1/archive?latitude=1&longitude=1'])('refuses %s', (s) => {
  expect(target(url(s), 'k')).toBeNull();
});

it('asks once per cell, then answers from the cache, without leaking the key', async () => {
  const store = new Map<string, Response>();
  vi.stubGlobal('caches', { default: { match: async (r: Request) => store.get(r.url)?.clone(), put: async (r: Request, v: Response) => void store.set(r.url, v) } });
  const net = vi.fn(async () => new Response('{"current":{"weather_code":3}}'));
  vi.stubGlobal('fetch', net);
  const ctx = { waitUntil: (p: Promise<unknown>) => p };
  const get = (s: string): Promise<Response> => worker.fetch(new Request(url(s)), env, ctx);
  expect(await (await get('/v1/forecast?latitude=18.52&longitude=73.86')).json()).toEqual({ current: { weather_code: 3 } });
  const again = await get('/v1/forecast?latitude=18.49&longitude=73.88');
  expect(again.status).toBe(200);
  expect(again.headers.get('access-control-allow-origin')).toBe('https://game.test');
  expect(net).toHaveBeenCalledOnce();
  expect([...store.keys()].join()).not.toContain('secret');
  expect((await get('/nope')).status).toBe(400);
  net.mockRejectedValueOnce(new Error('down'));
  expect((await get('/v1/forecast?latitude=1&longitude=1')).status).toBe(502);
});
