// Captures gameplay moments for review. Usage: node scripts/moments.mjs [baseUrl]
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
const base = process.argv[2] ?? 'http://localhost:5173/';
mkdirSync('.shots', { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chromium', args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const MOMENTS = {
  nearmiss: { w: 1280, h: 720, event: 'nearMiss', delay: 130, combo: 4 },
  nearmissPhone: { w: 390, h: 844, event: 'nearMiss', delay: 130, combo: 7 },
  crash: { w: 1280, h: 720, event: 'crash', delay: 330, noBot: true },
  scrape: { w: 1280, h: 720, force: 'right', event: 'scrape', delay: 90 },
  drift: { w: 1280, h: 720, force: 'drift', event: 'drift', delay: 260 },
  curve: { w: 1280, h: 720, at: 430 },
};
const shoot = async ([name, m]) => {
  const page = await browser.newPage({ viewport: { width: m.w, height: m.h } });
  await page.goto(base);
  await page.waitForFunction(() => window.__NIGHTLINE__?.state().state === 'MENU');
  await page.evaluate((m) => new Promise((done) => {
    const n = window.__NIGHTLINE__, e = n.engine;
    n.seed(77); n.difficulty(1); n.play(); n.bot(true); e.bot.shave = true;
    n.step(m.at ?? 700);
    if (m.at) return requestAnimationFrame(() => requestAnimationFrame(done));
    if (m.combo) { e.sim.scoring.combo = m.combo; e.sim.scoring.comboT = 2; }
    const off = e.bus.on(m.event, () => { off(); setTimeout(done, m.delay); });
    if (m.noBot || m.force) n.bot(false);
    if (m.force === 'right') { e.sim.player.d = 6.3; for (const c of e.sim.traffic.cars) if (c.lane === 3) c.active = false; }
    if (m.force) { const read = e.input.read.bind(e.input); e.input.read = (o) => { read(o); o.steer = m.force === 'right' ? 1 : -1; o.brake = m.force === 'drift'; }; }
    setTimeout(done, 12000);
  }), m);
  await page.screenshot({ path: `.shots/m-${name}.png` });
  await page.close();
};
const all = Object.entries(MOMENTS);
for (let i = 0; i < all.length; i += 3) await Promise.all(all.slice(i, i + 3).map(shoot));
await browser.close();
