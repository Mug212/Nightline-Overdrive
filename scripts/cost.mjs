// What each part of the picture costs, by leaving it out. Usage: node scripts/cost.mjs [medium|high] [rain|day] [chase|cockpit]
// W, H and DPR set the window, MORE=1 looks closer at the cars, AA=0 starts without edge smoothing, BRIEF=1 times only the whole.
import { N, others, play } from './lib.mjs';

const [tier = 'medium', kind = 'rain', view = 'chase'] = process.argv.slice(2);
const { W = 1280, H = 720, DPR = 1 } = process.env;
console.log(tier, kind, view, `${W}x${H}x${DPR}`, others());
const before = (page) => page.addInitScript((aa) => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, o) { return get.call(this, kind, aa === '0' && o ? { ...o, antialias: false } : o); };
}, process.env.AA);
await play({ width: Number(W), height: Number(H), dpr: Number(DPR), before, args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] }, async (page) => {
  const out = await page.evaluate(async ([n, tier, kind, view, process_more, brief]) => {
    const g = window[n], E = g.engine, R = E.render, gl = R.gl, ctx = gl.getContext();
    E.quality.configure(tier, tier, devicePixelRatio);
    g.view(view); g.weather(...(kind === 'rain' ? ['rain', -40] : ['clear', 38])); g.start(kind === 'rain' ? 200 : 1500); g.seed(11); g.difficulty(0.7); g.play(); g.bot(true); g.step(500);
    E.tick = () => {};
    const px = new Uint8Array(4);
    // Draws the same frame many times and waits for the card to finish.
    const time = () => {
      const run = (k) => { for (let i = 0; i < k; i++) R.draw(E.sim, 1, 0.0001, false); ctx.bindFramebuffer(ctx.FRAMEBUFFER, null); ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px); };
      run(4);
      const best = [];
      for (let i = 0; i < 3; i++) { const t = performance.now(); run(12); best.push((performance.now() - t) / 12); }
      return Math.min(...best);
    };
    const res = [['all', time()]];
    if (brief) return [...res, ['samples', ctx.getParameter(ctx.SAMPLES)], ['again', time()]];
    const hide = (name, on, off) => { on(); res.push([name, time()]); off(); };
    const q = R.q;
    const vis = (o) => [() => { o.visible = false; }, () => { o.visible = true; }];
    const dm = R.drawMirror;
    hide('no mirror pass', () => { R.drawMirror = () => {}; }, () => { R.drawMirror = dm; });
    hide('no road', ...vis(R.road.mesh));
    hide('no roadside', ...vis(R.world.group));
    hide('no sky', ...vis(R.sky.mesh));
    hide('no cars', ...vis(R.cars.group));
    hide('no precipitation', () => { R.precip.setShare(0); }, () => { R.precip.setShare(q.rain / 3000); });
    hide('no glows, particles', () => { R.glows.points.visible = R.particles.points.visible = false; }, () => { R.glows.points.visible = R.particles.points.visible = true; });
    const C = R.cars, fleets = [...C.close, ...C.far, ...C.kerb];
    const cut = (list) => { const old = list.map((f) => f.flush); list.forEach((f) => { f.flush = () => { f.n = 0; f.mesh.visible = false; f.mesh.count = 0; }; f.show = () => { f.mesh.visible = false; }; }); return () => list.forEach((f, i) => { delete f.flush; delete f.show; }); };
    if (process_more) {
      let undo;
      hide('  no player car', () => { C.car.visible = false; }, () => { C.car.visible = true; });
      hide('  no near bodies', () => { undo = cut(C.close); }, () => undo());
      hide('  no far bodies', () => { undo = cut(C.far); }, () => undo());
      hide('  no kerb cars', () => { undo = cut(C.kerb); }, () => undo());
      hide('  plain paint', () => { C.hero.mesh.material = C.plain; }, () => { C.hero.mesh.material = C.coated; });
      const t = performance.now(); for (let i = 0; i < 60; i++) R.draw(E.sim, 1, 0.0001, false); res.push(['  (CPU per frame)', (performance.now() - t) / 60]);
    }
    if (view === 'cockpit') {
      const K = R.cockpit, dr = R.drawRear;
      hide('  no rear picture', () => { R.drawRear = () => {}; }, () => { R.drawRear = dr; });
      hide('  no windscreen', () => { K.glass.material.visible = false; }, () => { K.glass.material.visible = true; });
      hide('  no cabin', ...vis(K.hand));
      hide('  no screens', ...vis(K.panels));
      hide('  no mirrors', () => { K.faces.visible = K.mirror.visible = false; }, () => { K.faces.visible = K.mirror.visible = true; });
    }
    const dpr = gl.getPixelRatio();
    hide('half resolution', () => { gl.setPixelRatio(dpr * 0.5); R.resize(R.w, R.h); }, () => { gl.setPixelRatio(dpr); R.resize(R.w, R.h); });
    res.push(['all again', time()]);
    return res;
  }, [N, tier, kind, view, !!process.env.MORE, !!process.env.BRIEF]);
  for (const [name, ms] of out) console.log(name.padEnd(22), ms.toFixed(1), 'ms', name === 'all' ? '' : `saves ${(out[0][1] - ms).toFixed(1)}`);
});
