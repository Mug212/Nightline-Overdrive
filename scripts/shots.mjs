// Store-page pictures with the display on, from one page load per shape. Usage: node scripts/shots.mjs wide|tall [quality] [regex]
import { mkdirSync } from 'node:fs';
import { N, play } from './lib.mjs';

const [shape = 'wide', quality = 'high', filter = '.'] = process.argv.slice(2);
mkdirSync('.shots', { recursive: true });
/** name, weather, road position, view, seed, steps, extras */
const SHOTS = [
  ['menu', ['rain', -40], 0, 'chase', 11, 0, { menu: true }],
  ['rain', ['rain', -40], 200, 'chase', 11, 700, { combo: 5 }],
  ['sunset', ['clear', 4, 0.15], 200, 'chase', 23, 820, { combo: 3 }],
  ['cockpit', ['rain', -40], 200, 'cockpit', 11, 700, {}],
  ['heli', ['clear', -30], 200, 'heli', 11, 760, {}],
  ['snow', ['snow', -16], 6000, 'chase', 5, 640, {}],
  ['day', ['clear', 38], 1500, 'chase', 11, 700, { nitro: true, combo: 6 }],
  ['bridge', ['cloudy', 12], 2900, 'hood', 11, 420, {}],
].filter(([name]) => new RegExp(filter).test(name));
const tall = shape === 'tall';
await play({ width: tall ? 390 : 1280, height: tall ? 844 : 720, dpr: tall ? 2 : 1.5, limit: 110 }, async (page, { errors }) => {
  await page.evaluate(([n, q]) => {
    const E = window[n].engine;
    E.quality.configure(q, 'high', devicePixelRatio);
    window.__tick = E.tick;
  }, [N, quality]);
  for (const [name, weather, at, view, seed, steps, x] of SHOTS) {
    await page.evaluate(async ([n, weather, at, view, seed, steps, x]) => {
      const g = window[n], E = g.engine;
      g.weather(...weather); g.view(view); g.start(at); g.seed(seed); g.difficulty(0.7);
      if (E.fsm.state !== 'MENU') E.toMenu();
      // Off the clock from here on, so a slow computer takes the same picture as a fast one.
      E.tick = () => {};
      if (!x.menu) {
        E.play(); E.fsm.go('DRIVING'); g.bot(true);
        for (let k = 0; k < steps; k++) E.step();
      }
      const nitro = E.sim.player.nitro;
      for (let k = 0; k < 40; k++) {
        if (x.combo) { E.sim.scoring.combo = x.combo; E.sim.scoring.comboT = 2; }
        if (x.nitro) { E.sim.player.nitro = 0.8; E.sim.player.nitroOn = true; }
        else E.sim.player.nitro = Math.max(nitro, 0.4);
        E.step();
        if (x.nitro) E.sim.player.nitroOn = true;
        E.alpha = 1;
        E.renderFrame(1 / 60, performance.now());
      }
    }, [N, weather, at, view, seed, steps, x]);
    // The canvas forgets its picture after a screenshot, so draw it in the same moment.
    await page.evaluate((n) => { const E = window[n].engine; E.tick = () => E.renderFrame(0, performance.now()); }, N);
    await page.waitForTimeout(350);
    await page.screenshot({ path: `.shots/store-${shape}-${name}.png` });
    await page.evaluate((n) => { window[n].engine.tick = window.__tick; }, N);
  }
  console.log('errors', [...errors]);
});
