// Builds every recording and measures it: time, level, seam, spectrum. Usage: node scripts/sound.mjs [regex]
// Writes a sheet of spectrograms to .shots/sound.png (left to right: time, bottom to top: 40 Hz to 11 kHz).
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { rolldown } from 'rolldown';

const only = new RegExp(process.argv[2] ?? '.');
const file = join(tmpdir(), `nl-synth-${process.pid}.mjs`);
const bundle = await rolldown({ input: 'src/audio/recipes.ts', logLevel: 'silent' });
await bundle.write({ file, format: 'esm' });
const { RECIPES } = await import(pathToFileURL(file).href);

const N = 1024;
const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
/** Magnitudes of one window, plain radix-2. */
const fft = (d, at) => {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    let r = 0;
    for (let b = 0; b < 10; b++) if (i & (1 << b)) r |= 1 << (9 - b);
    re[r] = (d[at + i] ?? 0) * win[i];
  }
  for (let s = 2; s <= N; s <<= 1) {
    const h = s >> 1;
    for (let k = 0; k < h; k++) {
      const c = Math.cos((-2 * Math.PI * k) / s), q = Math.sin((-2 * Math.PI * k) / s);
      for (let i = k; i < N; i += s) {
        const x = re[i + h] * c - im[i + h] * q, y = re[i + h] * q + im[i + h] * c;
        re[i + h] = re[i] - x; im[i + h] = im[i] - y; re[i] += x; im[i] += y;
      }
    }
  }
  return Float64Array.from({ length: N / 2 }, (_, i) => Math.hypot(re[i], im[i]) / (N / 4));
};

const W = 230, H = 150, COLS = 8, pics = [];
const rows = [];
let total = 0;
for (const [name, make] of RECIPES) {
  if (!only.test(name)) continue;
  const job = make();
  const t0 = performance.now();
  let slice = 0, last = t0, r;
  do {
    r = job.next();
    const t = performance.now();
    slice = Math.max(slice, t - last); last = t;
  } while (!r.done);
  const ms = performance.now() - t0;
  total += ms;
  const { sr, ch } = r.value, d = ch[0], n = d.length;
  let peak = 0, sum = 0, dc = 0, bad = 0, step = 0;
  for (const c of ch) for (let i = 0; i < n; i++) {
    const v = c[i];
    if (!Number.isFinite(v)) bad++;
    peak = Math.max(peak, Math.abs(v)); sum += v * v; dc += v;
    if (i) step += (v - c[i - 1]) ** 2;
  }
  // A loop is good when the jump from last to first is no bigger than the usual step between samples.
  const seam = Math.max(...ch.map((c) => Math.abs(c[0] - c[n - 1]))) / Math.sqrt(step / (n * ch.length));
  const bands = [0, 0, 0, 0, 0];
  const px = new Uint8Array(W * H);
  let cen = 0, all = 0;
  for (let x = 0; x < W; x++) {
    const m = fft(d, Math.max(0, Math.floor((x / W) * (n - Math.min(n, N)))));
    for (let k = 1; k < N / 2; k++) {
      const hz = (k * sr) / N, p = m[k] ** 2;
      bands[hz < 120 ? 0 : hz < 400 ? 1 : hz < 1500 ? 2 : hz < 5000 ? 3 : 4] += p;
      cen += hz * p; all += p;
    }
    for (let y = 0; y < H; y++) {
      const hz = 40 * (11000 / 40) ** (1 - y / H), k = (hz * N) / sr, i = Math.floor(k), f = k - i;
      const v = (m[i] ?? 0) * (1 - f) + (m[i + 1] ?? 0) * f;
      px[y * W + x] = Math.max(0, Math.min(255, 255 + 20 * Math.log10(v + 1e-7) * 3.4));
    }
  }
  pics.push(px);
  const db = (v) => (20 * Math.log10(v)).toFixed(1);
  rows.push({
    '#': pics.length - 1, name, ms: +ms.toFixed(0), slice: +slice.toFixed(1), sec: +(n / sr).toFixed(2), rms: db(Math.sqrt(sum / (n * ch.length))), peak: db(peak), dc: +(dc / (n * ch.length)).toFixed(4), seam: +seam.toFixed(1), bad,
    '<120': Math.round((100 * bands[0]) / all), '<400': Math.round((100 * bands[1]) / all), '<1.5k': Math.round((100 * bands[2]) / all), '<5k': Math.round((100 * bands[3]) / all), up: Math.round((100 * bands[4]) / all), centre: Math.round(cen / all),
  });
}
console.table(rows);
console.log('total', total.toFixed(0), 'ms');

const gw = W + 6, gh = H + 6, nr = Math.ceil(pics.length / COLS), w = gw * COLS, h = gh * nr;
const raw = Buffer.alloc((w * 3 + 1) * h);
pics.forEach((p, i) => {
  const ox = (i % COLS) * gw, oy = Math.floor(i / COLS) * gh;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = p[y * W + x], o = (oy + y) * (w * 3 + 1) + 1 + (ox + x) * 3;
    raw[o] = Math.min(255, v * 1.5); raw[o + 1] = Math.max(0, v * 1.7 - 170); raw[o + 2] = Math.min(255, 40 + (v < 128 ? v : 255 - v) * 0.9);
  }
});
const crcTable = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const chunk = (type, data) => {
  const b = Buffer.alloc(12 + data.length);
  b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8);
  b.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + data.length);
  return b;
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
mkdirSync('.shots', { recursive: true });
writeFileSync('.shots/sound.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
