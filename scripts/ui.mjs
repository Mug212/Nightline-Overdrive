// Every screen at three sizes, from one page load, with a made-up weather report. Usage: node scripts/ui.mjs [regex]
import { mkdirSync } from 'node:fs';
import { N, play } from './lib.mjs';

const only = new RegExp(process.argv[2] ?? '.');
mkdirSync('.shots', { recursive: true });
const json = (r, body) => r.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } });
const hosts = async (page) => {
await page.route(/bigdatacloud/, (r) => json(r, { city: 'Reykjavik', countryCode: 'IS', latitude: 64.1, longitude: -21.9 }));
await page.route(/api\.open-meteo/, (r) => json(r, { utc_offset_seconds: 0, current: { temperature_2m: -2.4, weather_code: 73, snowfall: 0.4, cloud_cover: 95, wind_speed_10m: 31, rain: 0, showers: 0 } }));
await page.route(/geocoding/, (r) => json(r, { results: [{ name: 'Siliguri', country_code: 'IN', latitude: 26.7, longitude: 88.4, timezone: 'Asia/Kolkata' }] }));
};
// TOUCH=1 behaves like a phone, with the thumb pads. DRIVE=pedal or gears picks the speed control.
await play({ hosts, touch: !!process.env.TOUCH, limit: 150 }, async (page, { errors }) => {
page.setDefaultTimeout(9000);
await page.waitForTimeout(1500);
const go = (fn, arg) => page.evaluate(fn, arg);
if (process.env.DRIVE) await page.locator(`[data-mode=${process.env.DRIVE}]`).click();
const SIZES = { desk: [1280, 720], tall: [390, 844], wide: [844, 390] };
const SCREENS = {
  menu: async () => {},
  garage: async () => { await go((n) => window[n].credits(4200), N); await page.locator('.toGarage').click(); await page.locator('[data-car=drift]').click(); await page.waitForTimeout(1300); },
  style: async () => { await SCREENS.garage(); await page.locator('[data-tab=style]').click(); await page.locator('[data-kind=glow][data-id=ice]').click(); await page.waitForTimeout(1300); },
  missions: async () => { await go((n) => window[n].engine.screens.show('garage', 'missions'), N); await page.waitForTimeout(900); },
  weather: async () => page.locator('.chip').click(),
  find: async () => { await page.locator('.chip').click(); await page.locator('.weatherCard input').fill('sil'); await page.waitForTimeout(700); },
  settings: async () => page.getByRole('button', { name: 'Settings' }).click(),
  drive: async () => {
    await go((n) => { const g = window[n], E = g.engine; g.seed(11); g.start(300); g.play(); g.bot(true); for (let i = 0; i < 500; i++) E.step(); E.sim.player.damage = 0.62; }, N);
    await page.waitForTimeout(350);
    await go((n) => { window[n].engine.sim.player.damage = 0.62; }, N);
    await page.waitForTimeout(60);
  },
  board: async () => {
    await SCREENS.drive();
    await go((n) => { const E = window[n].engine; E.hud.piece('works', 'ahead', 0, 1); E.hud.mission(E.missions.list[0]); document.querySelector('.hud').classList.add('shiftUp'); }, N);
    await page.waitForTimeout(500);
  },
  pause: async () => { await SCREENS.drive(); await go((n) => window[n].engine.pause('user'), N); },
  results: async () => { await SCREENS.drive(); await page.waitForFunction((n) => window[n].state().state === 'DRIVING', N); await go((n) => { const E = window[n].engine; E.fsm.go('CRASH'); E.fsm.go('RESULTS'); }, N); await page.waitForTimeout(1600); },
};
for (const [size, [width, height]] of Object.entries(SIZES)) {
  await page.setViewportSize({ width, height });
  for (const [name, open] of Object.entries(SCREENS)) {
    if (!only.test(`${name}-${size}`)) continue;
    const t0 = Date.now();
    await open().catch((e) => { console.log('FAILED', name, size, e.message.slice(0, 700)); });
    if (Date.now() - t0 > 6000) console.log('slow:', name, size, Date.now() - t0, 'ms');
    await page.waitForTimeout(350);
    await page.screenshot({ path: `.shots/ui-${name}-${size}.png` });
    await go((n) => { const E = window[n].engine; E.screens.back(); window[n].bot(false); if (E.fsm.state !== 'MENU') E.toMenu(); }, N);
    await page.waitForTimeout(150);
  }
}
console.log('errors', errors.size, [...errors].slice(0, 5));
});
