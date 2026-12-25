// Takes art-review screenshots in parallel. Usage: node scripts/shots.mjs [baseUrl]
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:5173/';
mkdirSync('.shots', { recursive: true });
const N = '__NIGHTLINE__';
const run = (steps, seed, diff = 0.7) => [([n, s, sd, df]) => {
  const g = window[n];
  g.seed(sd); g.difficulty(df); g.play(); g.bot(true);
  g.step(s);
}, [N, steps, seed, diff]];

const SHOTS = [
  { name: 'menu-desktop', w: 1280, h: 720, wait: 1500 },
  { name: 'menu-portrait', w: 390, h: 844, touch: true, wait: 1500 },
  { name: 'drive-desktop', w: 1280, h: 720, run: run(1100, 11) },
  { name: 'drive-desktop2', w: 1280, h: 720, run: run(1740, 23) },
  { name: 'drive-portrait', w: 390, h: 844, touch: true, run: run(1100, 11) },
  { name: 'drive-landscape-phone', w: 844, h: 390, touch: true, run: run(900, 5) },
  { name: 'nitro-desktop', w: 1280, h: 720, run: run(1000, 8), key: 'nitro' },
  { name: 'results-desktop', w: 1280, h: 720, run: run(1400, 11), key: 'crash' },
];

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chromium', args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const one = async (s) => {
  const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, hasTouch: !!s.touch, isMobile: !!s.touch, deviceScaleFactor: s.touch ? 2 : 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(base);
  await page.waitForFunction((n) => window[n]?.state().state === 'MENU', N, { timeout: 20000 });
  if (s.run) await page.evaluate(...s.run);
  if (s.key === 'nitro') {
    await page.evaluate((n) => {
      const g = window[n]; g.bot(false);
      const drive = g.engine.input.read.bind(g.engine.input);
      g.engine.input.read = (o) => { drive(o); o.nitro = true; };
      g.engine.sim.player.nitro = 1; g.engine.sim.scoring.combo = 6; g.engine.sim.scoring.comboT = 2;
    }, N);
    await page.waitForTimeout(500);
  } else if (s.key === 'crash') {
    await page.evaluate((n) => { const g = window[n]; g.bot(false); g.engine.fsm.go('DRIVING'); g.engine.fsm.go('CRASH'); g.engine.fsm.go('RESULTS'); }, N);
    await page.waitForTimeout(1000);
  } else await page.waitForTimeout(s.wait ?? 350);
  await page.screenshot({ path: `.shots/${s.name}.png` });
  const c = await page.evaluate((n) => window[n].counters(), N);
  console.log(s.name, `calls ${c.calls} tris ${c.triangles} sim ${c.simMs.toFixed(2)}ms fps ${c.fps.toFixed(0)} ${c.tier}-${c.level} err ${c.errors}`, errors.slice(0, 2).join(' | ').slice(0, 300));
  await ctx.close();
};
const only = process.argv[3];
const list = SHOTS.filter((s) => !only || s.name.includes(only));
// Two at a time: they share one GPU.
for (let i = 0; i < list.length; i += 3) await Promise.all(list.slice(i, i + 3).map(one));
await browser.close();
