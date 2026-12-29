// What the driver sees with the wheel hard over, both ways and straight ahead. Usage: node scripts/turn.mjs [wide|tall|side] [quality]
import { mkdirSync } from 'node:fs';
import { N, play } from './lib.mjs';

const [shape = 'wide', quality = 'high'] = process.argv.slice(2);
mkdirSync('.shots', { recursive: true });
const [width, height, dpr] = { wide: [960, 540, 1], tall: [390, 844, 1], side: [844, 390, 1] }[shape];
await play({ width, height, dpr, touch: shape !== 'wide', limit: 58 }, async (page, { errors }) => {
  for (const [name, steer] of [['left', -1], ['straight', 0], ['right', 1]]) {
    await page.evaluate(([n, quality, steer]) => {
      const g = window[n], E = g.engine;
      window.__tick ??= E.tick;
      E.quality.configure(quality, 'high', devicePixelRatio);
      g.weather('clear', 38); g.view('cockpit'); g.start(1500); g.seed(11);
      if (E.fsm.state !== 'MENU') E.toMenu();
      E.tick = () => {}; E.play(); E.fsm.go('DRIVING'); g.bot(true);
      for (let k = 0; k < 420; k++) E.step();
      for (let k = 0; k < 30; k++) { E.step(); E.renderFrame(1 / 60, performance.now()); }
      const p = E.sim.player;
      p.steer = steer; p.driftAngle = 0;
      for (let k = 0; k < 40; k++) { p.steer = steer; E.renderFrame(1 / 60, performance.now()); }
      E.tick = () => { p.steer = steer; E.renderFrame(0, performance.now()); };
      document.querySelector('.viewName').style.display = 'none';
    }, [N, quality, steer]);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `.shots/turn-${shape}-${name}.png` });
    await page.evaluate((n) => { window[n].engine.tick = window.__tick; }, N);
  }
  console.log('errors', [...errors]);
});
