// OVERDRIVE, off the beat and on it. Usage: node scripts/over.mjs [wide|tall] [quality] [weather] [sun] → .shots/over-<shape>.png
import { mkdirSync } from 'node:fs';
import { N, play } from './lib.mjs';

const [shape = 'wide', quality = 'medium', sky = 'rain', sun = '-30'] = process.argv.slice(2);
mkdirSync('.shots', { recursive: true });
const [width, height, dpr] = { wide: [900, 506, 1], tall: [390, 844, 1] }[shape];
await play({ width, height, dpr, touch: shape === 'tall', limit: 58 }, async (page, { errors }) => {
  await page.evaluate(([n, quality, sky, sun]) => {
    const g = window[n], E = g.engine;
    document.querySelector('.viewName').style.display = 'none';
    E.quality.configure(quality, 'high', devicePixelRatio);
    g.weather(sky, Number(sun)); g.view('chase'); g.start(1500); g.seed(11);
    E.tick = () => {}; E.play(); E.fsm.go('DRIVING'); g.bot(true);
    for (let k = 0; k < 420; k++) E.step();
    const draw = (on, beat) => {
      E.beat = () => { E.render.over = on; E.render.beat = beat; E.hud.glow(on * (0.35 + 0.65 * beat)); };
      for (let k = 0; k < 20; k++) E.renderFrame(1 / 60, performance.now());
    };
    window.__draw = draw;
    draw(0, 0);
  }, [N, quality, sky, sun]);
  const shots = [];
  const take = async (name) => { await page.waitForTimeout(150); await page.screenshot({ path: `.shots/over-${shape}-${name}.png` }); shots.push(name); };
  await take('before');
  await page.evaluate((n) => { const s = window[n].engine.sim; s.scoring.combo = 9; s.scoring.nearMiss(0.5, false, 1, s.sink); s.scoring.overT = 6; window.__draw(1, 0); }, N);
  await take('off');
  await page.evaluate(() => { window.__draw(1, 1); });
  await take('beat');
  console.log('errors', [...errors], shots.join(' '), await page.evaluate((n) => JSON.stringify(window[n].engine.render.gl.info.render), N));
});
