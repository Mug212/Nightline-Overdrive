// Frame rate while a bot drives. Usage: node scripts/perf.mjs [auto|low|medium|high] [seconds]
// W, H and DPR set the window, FREE=1 turns the screen's own rate limit off, ONLY=cockpit picks runs by name.
import { N, others, play } from './lib.mjs';

const [tier = 'medium', secs = '4'] = process.argv.slice(2);
const only = new RegExp(process.env.ONLY ?? '.');
const RUNS = [
  ['rain night downtown', ['rain', -40], 200, 'chase'],
  ['clear day midtown', ['clear', 38], 1500, 'chase'],
  ['snow night park', ['snow', -16], 6000, 'chase'],
  ['rain cockpit', ['rain', -40], 200, 'cockpit'],
  ['clear day cockpit', ['clear', 38], 1500, 'cockpit'],
  ['clear night heli', ['clear', -30], 200, 'heli'],
  ['Kashmir forest day', ['clear', 38], 1700, 'chase', 'Srinagar'],
  ['Kashmir meadow gold', ['clear', 4], 6000, 'chase', 'Srinagar'],
  ['Kashmir cockpit', ['clear', 38], 3100, 'cockpit', 'Srinagar'],
  ['Pass day', ['clear', 38], 1700, 'chase', 'Gulmarg'],
  ['Pass cockpit gold', ['clear', 4], 2300, 'cockpit', 'Gulmarg'],
  ['Pass snow', ['snow', -5], 3100, 'chase', 'Gulmarg'],
  ['Indian street day', ['clear', 38], 1500, 'chase', 'Mumbai'],
  ['Indian trees day', ['clear', 38], 6000, 'chase', 'Mumbai'],
].filter(([name]) => only.test(name));
const { W = 1280, H = 720, DPR = 1, FREE } = process.env;

console.log(others());
await play({ width: Number(W), height: Number(H), dpr: Number(DPR), limit: 85, args: FREE ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [] }, async (page, { boot, errors }) => {
  console.log('boot', boot, 'ms', await page.evaluate((n) => `${window[n].engine.render.gpu} starts in ${window[n].engine.quality.state.tier}`, N));
  // Nobody presses Play in the first instant. WAIT=0 does.
  await page.waitForTimeout(Number(process.env.WAIT ?? 3) * 1000);
  for (const [name, w, at, view, place = 'Reykjavik'] of RUNS) {
    const r = await page.evaluate(async ([n, w, at, view, tier, ms, place]) => {
      const g = window[n], E = g.engine;
      if (tier !== 'auto') E.quality.configure(tier, tier, devicePixelRatio);
      g.place(place); g.weather(...w); g.view(view); g.start(at); g.seed(11); g.difficulty(0.7); g.play(); g.bot(true); g.step(300);
      await new Promise((r) => setTimeout(r, 900));
      // Counts the pictures the game draws, not the refreshes of the screen: on a fast screen it draws on every second one.
      const t = [], R = E.render, own = R.draw; let last = 0, refreshes = 0;
      R.draw = function (...a) { const now = performance.now(); if (last) t.push(now - last); last = now; return own.apply(this, a); };
      await new Promise((done) => {
        const end = performance.now() + ms;
        const f = () => { refreshes++; performance.now() < end ? requestAnimationFrame(f) : done(); };
        requestAnimationFrame(f);
      });
      delete R.draw;
      t.sort((a, b) => a - b);
      const c = g.counters();
      const canvas = E.render.gl.domElement;
      E.toMenu();
      return { fps: (1000 * t.length) / t.reduce((a, b) => a + b, 0), mid: t[t.length >> 1], p95: t[Math.floor(t.length * 0.95)], max: t[t.length - 1], calls: c.calls, tris: Math.round(c.triangles / 1000), tier: `${c.tier}-${c.level}`, size: `${canvas.width}x${canvas.height}`, refresh: refreshes / (ms / 1000), every: E.pace.every, cost: E.pace.cost };
    }, [N, w, at, view, tier, Number(secs) * 1000, place]);
    console.log(`${name.padEnd(20)} fps ${r.fps.toFixed(1)}  mid ${r.mid.toFixed(1)}  p95 ${r.p95.toFixed(1)}  max ${r.max.toFixed(0)} ms  ${r.calls} calls  ${r.tris}k tris  ${r.tier} ${r.size}  every ${r.every}. of ${r.refresh.toFixed(0)} Hz, cost ${r.cost.toFixed(1)}`);
  }
  if (errors.size) console.log('errors', [...errors]);
});
