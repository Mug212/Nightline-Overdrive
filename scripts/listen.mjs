// Records a drive without speakers and measures the mix. Usage: node scripts/listen.mjs [seconds] [song|alone|engine] [coupe|drift|track|hyper]
// song climbs to OVERDRIVE and crashes. alone is the same with the engine and the road turned off.
// Writes .shots/drive.wav to listen to, and .shots/drive.png: loudness on top, spectrogram below.
import { mkdirSync, writeFileSync } from 'node:fs';
import { play } from './lib.mjs';

const T = Number(process.argv[2] ?? 32), mode = process.argv[3] ?? '', car = process.argv[4] ?? 'coupe';
const file = ['drive', mode, process.argv[4]].filter(Boolean).join('-');
await play({ width: 1400, height: 560, limit: 170 }, async (page) => {
const out = await page.evaluate(async ([T, mode, car]) => {
  const ENGINE = { coupe: 'v8', drift: 'six', track: 'four', hyper: 'twelve' };
  const g = window.__NIGHTLINE__, E = g.engine;
  const { Sound } = await import('/src/audio/Sound.ts');
  E.tick = () => {};
  const SR = 44100, ctx = new OfflineAudioContext(2, SR * T, SR);
  Object.defineProperty(ctx, 'state', { get: () => 'running' });
  const errs = [], log = [], settings = E.store.data.settings;
  if (mode === 'alone') Object.assign(settings, { engineVolume: 0, effectsVolume: 0 });
  if (mode === 'engine') settings.musicVolume = 0;
  const snd = new Sound(settings, (e) => errs.push(String(e?.stack ?? e)), () => ctx);
  // Without a worker, so the recordings are there before the first moment is drawn.
  const { Worker } = window;
  window.Worker = class { constructor() { throw new Error('off'); } };
  g.car(car);
  snd.prepare(ENGINE[car]);
  window.Worker = Worker;
  while (!snd.build(50));
  snd.wire(E.bus);
  snd.unlock();
  const say = (t, m) => log.push([+t.toFixed(2), m]);
  let now = 0;
  for (const k of ['nearMiss', 'scrape', 'crash', 'nitro', 'overdrive', 'gear', 'drift', 'thunder', 'bump']) E.bus.on(k, (e) => say(now, k + (k === 'gear' ? e.gear : k === 'nitro' || k === 'overdrive' ? (e.on ? '+' : '-') : '')));
  g.weather('clear', 38); g.view('chase'); g.seed(7); g.difficulty(0.6); g.bot(true); g.start(1500);
  const close = () => { const s = E.sim; s.scoring.nearMiss(0.5, false, 1, s.sink); };
  const plan = mode ? [
    [0, 'menu', () => E.fsm.go('MENU')],
    [3, 'run', () => { E.fsm.go('COUNTDOWN'); E.fsm.go('DRIVING'); }],
    ...Array.from({ length: 9 }, (_, i) => [4 + i * 1.3, `x${i + 2}`, close]),
    [25, 'scrape', () => { E.sim.scoring.breakCombo('scrape', E.sim.sink); E.bus.emit('scrape', { side: 1, hard: true, barrier: false }); }],
    [28, 'crash', () => { g.bot(false); E.sim.scoring.breakCombo('crash', E.sim.sink); E.bus.emit('crash', { impactKmh: 300, oncoming: true, kind: 'sedan' }); E.sim.player.crashed = true; }],
  ] : [
    [0, 'menu', () => E.fsm.go('MENU')],
    [3, 'run', () => { E.fsm.go('COUNTDOWN'); E.fsm.go('DRIVING'); }],
    [T * 0.42, 'cockpit', () => E.setView('cockpit')],
    [T * 0.55, 'rain', () => g.weather('storm', -20)],
    [T * 0.68, 'heli', () => E.setView('heli')],
    [T * 0.76, 'hood', () => E.setView('hood')],
    [T * 0.84, 'crash', () => { const s = E.sim, c = s.traffic.cars.find((c) => c.active && c.dir === -1); g.bot(false); E.bus.emit('crash', { impactKmh: 300, oncoming: true, kind: 'sedan' }); s.player.crashed = true; }],
  ];
  const steps = Math.floor(T * 60) - 2;
  let cost = 0, aim = 0;
  for (let k = 0; k < steps; k++) {
    ctx.suspend(k / 60 + 1e-4).then(() => {
      now = k / 60;
      while (plan.length && now >= plan[0][0]) { const [, name, go] = plan.shift(); say(now, '#' + name); go(); }
      // Now and then a car is moved right beside our line, half a second before it is passed.
      if (!mode && k % 80 === 0 && E.fsm.state === 'DRIVING' && !E.sim.player.crashed) aim = 60;
      if (aim-- > 0) {
        const p = E.sim.player, c = E.sim.traffic.cars.find((c) => c.active && c.s > p.s && (c.s - p.s) / (p.v - c.v * c.dir) < 0.4);
        if (c) { c.d = c.prevD = p.d + (k % 160 ? 1 : -1) * (c.halfW + p.halfW + 0.6); aim = 0; }
      }
      E.step();
      const t = performance.now();
      snd.update(E.sim, 1 / 60, E.fsm.state === 'MENU');
      cost += performance.now() - t;
      ctx.resume();
    });
  }
  const buf = await ctx.startRendering();
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  let peak = 0, bad = 0, clip = 0;
  for (const d of [L, R]) for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (!(a >= 0)) bad++; if (a > 1) clip++; if (a > peak) peak = a; }
  const loud = [];
  for (let i = 0; i + SR / 2 <= L.length; i += SR / 2) { let s = 0; for (let j = i; j < i + SR / 2; j++) s += L[j] ** 2 + R[j] ** 2; loud.push(+(10 * Math.log10(s / SR + 1e-9)).toFixed(1)); }
  // Picture.
  const W = 1400, H = 560, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  const N = 4096, re = new Float32Array(N), im = new Float32Array(N), img = c.createImageData(W, 400);
  for (let x = 0; x < W; x++) {
    const at = Math.floor((x / W) * (L.length - N));
    for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 12; b++) if (i & (1 << b)) r |= 1 << (11 - b); re[r] = (L[at + i] + R[at + i]) * 0.5 * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); im[r] = 0; }
    for (let s = 2; s <= N; s <<= 1) { const h = s >> 1; for (let k = 0; k < h; k++) { const p = Math.cos((-2 * Math.PI * k) / s), q = Math.sin((-2 * Math.PI * k) / s); for (let i = k; i < N; i += s) { const a = re[i + h] * p - im[i + h] * q, b = re[i + h] * q + im[i + h] * p; re[i + h] = re[i] - a; im[i + h] = im[i] - b; re[i] += a; im[i] += b; } } }
    for (let y = 0; y < 400; y++) {
      const f = (30 * (16000 / 30) ** (1 - y / 400) * N) / SR, k = Math.floor(f), m = Math.hypot(re[k], im[k]) / (N / 4);
      const v = Math.max(0, Math.min(255, 255 + 3.3 * 20 * Math.log10(m + 1e-7) + 60)), o = (y * W + x) * 4;
      img.data[o] = Math.min(255, v * 1.5); img.data[o + 1] = Math.max(0, v * 1.7 - 170); img.data[o + 2] = Math.min(255, 40 + (v < 128 ? v : 255 - v) * 0.9); img.data[o + 3] = 255;
    }
  }
  c.putImageData(img, 0, 160);
  c.strokeStyle = '#9f6'; c.beginPath();
  loud.forEach((v, i) => c.lineTo(((i + 0.5) / loud.length) * W, 150 - (v + 60) * 2.4)); c.stroke();
  c.fillStyle = '#fff'; c.font = '11px sans-serif';
  let row = 0;
  for (const [t, m] of log) { c.fillStyle = m[0] === '#' ? '#ff6' : '#bbb'; c.fillText(m, (t / T) * W, m[0] === '#' ? 12 : 26 + (row++ % 6) * 12); }
  document.body.replaceChildren(cv);
  document.body.style.cssText = 'margin:0;background:#000';
  // 16-bit WAV.
  const pcm = new Int16Array(L.length * 2);
  for (let i = 0; i < L.length; i++) { pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
  const bytes = new Uint8Array(pcm.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { peak, bad, clip, loud, errs: errs.slice(0, 3), log, cost: cost / steps, wav: btoa(bin) };
}, [T, mode, car]);
mkdirSync('.shots', { recursive: true });
await page.screenshot({ path: `.shots/${file}.png` });
const data = Buffer.from(out.wav, 'base64'), head = Buffer.alloc(44);
head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
head.writeUInt32LE(44100, 24); head.writeUInt32LE(44100 * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
writeFileSync(`.shots/${file}.wav`, Buffer.concat([head, data]));
delete out.wav;
console.log(`peak ${out.peak.toFixed(2)} clipped ${out.clip} bad ${out.bad} update ${out.cost.toFixed(3)} ms`, out.errs);
console.log('dB per half second', out.loud.join(' '));
console.log(out.log.map((l) => l.join(' ')).join(', ').slice(0, 1500));
});
