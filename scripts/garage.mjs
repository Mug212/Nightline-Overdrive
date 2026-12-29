// The garage from one page load: buys, tries on, drives, and photographs. Usage: node scripts/garage.mjs [desk|tall|wide]
// Prints what the save holds at the end, so a purchase that did not stick shows up.
import { mkdirSync } from 'node:fs';
import { N, play } from './lib.mjs';

const size = process.argv[2] ?? 'desk';
const [width, height] = { desk: [1280, 720], tall: [390, 844], wide: [844, 390] }[size];
mkdirSync('.shots', { recursive: true });
await play({ width, height, limit: 100 }, async (page, { errors }) => {
  const shot = async (name, wait = 1500) => { await page.waitForTimeout(wait); await page.screenshot({ path: `.shots/garage-${name}-${size}.png` }); };
  const tap = (sel) => page.locator(sel).click();
  await page.evaluate(([n]) => { window[n].weather('rain', -40); window[n].credits(300000); }, [N]);
  await tap('.toGarage');
  for (const car of ['track', 'hyper', 'drift']) {
    await tap(`[data-car=${car}]`);
    await shot(car);
    await tap('[data-go]');
  }
  await tap('[data-tab=style]');
  await tap('[data-kind=paint][data-id=plum]');
  await tap('[data-go]');
  await tap('[data-kind=finish][data-id=chrome]');
  await shot('chrome');
  await tap('[data-kind=rims][data-id=gold6]');
  await shot('rims');
  await tap('[data-kind=flame][data-id=green]');
  await shot('flames', 900);
  await page.locator('.plateIn').fill('go 4 it!');
  await shot('plate');
  await tap('[data-go]');
  await page.waitForTimeout(300);
  await tap('[data-go]');
  await page.waitForFunction((n) => window[n].state().state === 'DRIVING', N);
  await page.evaluate((n) => { const E = window[n].engine; window[n].bot(true); for (let i = 0; i < 900; i++) E.step(); }, N);
  await shot('drive', 400);
  const car = await page.evaluate((n) => window[n].engine.sim.player.car.id, N);
  await page.evaluate((n) => { const E = window[n].engine; E.fsm.go('CRASH'); E.fsm.go('RESULTS'); }, N);
  await shot('results', 1200);
  const own = await page.evaluate((n) => window[n].engine.garage.own, N);
  console.log('drove', car, JSON.stringify(own).slice(0, 700), 'errors', errors.size, [...errors].slice(0, 4));
});
