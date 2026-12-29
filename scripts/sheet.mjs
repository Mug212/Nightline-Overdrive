// Many looks from one page load, on one contact sheet. Usage: node scripts/sheet.mjs <set> [quality]
// ONLY=0,3 picks shots by number, W=1280 sets the width of each, OUT=before changes the file name.
import { mkdirSync } from 'node:fs';
import { N, play } from './lib.mjs';

const [set = 'car', quality = 'high'] = process.argv.slice(2);
mkdirSync('.shots', { recursive: true });
/** w weather, at road position, v view, e fixed eye [x, y, z, look x, y, z, fov], k vehicle to show, steps, side */
const day = ['clear', 38], gold = ['clear', 4, 0.15], rain = ['rain', -40], night = ['clear', -30];
const IND = ['mini', 'zip', 'premium', 'cross', 'midsuv', 'ladder', 'taxi', 'auto', 'tempo', 'truck', 'tipper', 'citybus'];
const size = (k) => ({ truck: 1.65, sacks: 1.75, tipper: 1.45, citybus: 1.7 })[k] ?? (k === 'auto' ? 0.8 : 1);
const NEW = ['classic', 'maxi', 'trail', 'pickup', 'jeep', 'sacks'];
const SETS = {
  newfront: NEW.map((k) => ({ w: day, at: 1500, k, r: 'hills', e: [-3.5, 1.3, -5.2, 0, 0.75, 0, 42], far: size(k) })),
  newback: NEW.map((k) => ({ w: day, at: 1500, k, r: 'hills', e: [3.3, 1.4, 5.4, 0, 0.75, 0, 42], far: size(k) })),
  india: IND.map((k) => ({ w: day, at: 1500, k, r: 'india', e: [-3.5, 1.3, -5.2, 0, 0.75, 0, 42], far: size(k) })),
  indiaback: IND.map((k) => ({ w: day, at: 1500, k, r: 'india', e: [3.3, 1.4, 5.4, 0, 0.75, 0, 42], far: size(k) })),
  indiaside: IND.map((k) => ({ w: ['cloudy', 30], at: 1500, k, r: 'india', e: [-6, 1.0, 0.3, 0, 0.75, 0, 44], far: size(k) })),
  indianight: ['zip', 'midsuv', 'auto', 'truck', 'tipper', 'citybus'].map((k) => ({ w: rain, at: 200, k, r: 'india', e: [2.8, 1.4, 5.8, 0, 0.75, 0, 42], far: size(k) })),
  indiachase: [{ w: day, at: 1500 }, { w: gold, at: 200 }, { w: rain, at: 200 }, { w: day, at: 5200, v: 'cockpit' }].map((s) => ({ ...s, r: 'india', side: -1 })),
  india2: [200, 1700, 4700, 6000, 900, 2300].map((at, i) => ({ w: i > 3 ? rain : day, at, c: ['Mumbai', 'Chennai', 'Delhi', 'Mumbai', 'Kolkata', 'Bengaluru'][i], side: -1 })),
  kashmir: [day, gold].flatMap((w) => [300, 1700, 3100, 4600, 6000].map((at) => ({ w, at, c: 'Srinagar', r: 'india', side: -1 }))),
  // The road up from Gulmarg: s in pieces of 160 m. Hairpins are pieces 11, 14, 17, 20, 28, 31, 34, 37.
  hairpins: [[10.3, day], [11.35, day], [12.4, day], [13.4, gold], [17.5, day], [24.4, day], [32.6, gold], [3.4, day], [42.5, gold]].map(([k, w]) => ({ w, at: k * 160 - 1100, m: k * 160, c: 'Gulmarg', r: 'hills', side: -1 })),
  hairviews: [[11.3, 'cockpit', day], [11.6, 'hood', day], [14.5, 'heli', day], [20.4, 'heli', gold], [17.5, 'chase', ['snow', 20]], [12.6, 'chase', night], [28.4, 'chase', rain], [29.4, 'chase', ['fog', 12]]].map(([k, v, w]) => ({ w, v, at: k * 160 - 1100, m: k * 160, c: 'Pahalgam', r: 'hills', side: -1 })),
  valley: [[1500, day], [1700, gold], [1880, gold], [2300, day], [2500, ['fog', 9]], [2650, ['cloudy', 30]]].map(([m, w]) => ({ w, m, at: m - 900, c: 'Srinagar', r: 'hills', side: -1 })),
  above: [12.5, 17.5, 32.6, 33.5].map((k) => ({ w: day, at: k * 160 - 1100, m: k * 160, c: 'Gulmarg', r: 'hills', side: -1, e: [0, 60, 40, 0, 0, -120, 70] })),
  homes: [[0, [6, 6, 26, 24, 5, 0, 60]], [1, [-4, 3, 20, -30, 5, -10, 60]]].flatMap(([, e]) => [1560, 1720, 1880].map((m) => ({ w: day, m, at: m - 200, c: 'Srinagar', r: 'hills', side: -1, e }))),
  hillsky: [
    { w: ['snow', 20], at: 1700 }, { w: rain, at: 4600 }, { w: night, at: 6000 }, { w: ['fog', 12], at: 3100 },
    { w: day, at: 3100, v: 'cockpit' }, { w: gold, at: 6000, v: 'hood' }, { w: ['snow', -16], at: 300 }, { w: day, at: 210, steps: 1, e: [0, 3.2, 0, 0, 6.6, -28, 34] },
  ].map((s) => ({ ...s, c: 'Srinagar', r: 'india', side: -1 })),
  fields: [4600, 6000, 4600, 6000].map((at, i) => ({ w: i > 1 ? gold : day, at, c: 'Lucknow', r: 'india', side: -1 })),
  woods: ['Paris', 'Paris', 'Dubai', 'Bangkok'].map((c, i) => ({ w: i === 1 ? ['snow', 10] : day, at: 6000, c })),
  lands: ['Dubai', 'Bangkok', 'Tokyo', 'Paris', 'Moscow', 'Lagos'].map((c, i) => ({ w: i % 2 ? rain : day, at: i % 3 === 0 ? 1700 : 300, c })),
  gantry: ['Mumbai', 'Chennai', 'London', 'Tokyo'].map((c) => ({ w: day, at: 210, c, side: -1, steps: 1, e: [0, 3.2, 0, 0, 6.6, -28, 34] })),
  events: [
    ...['clear', 'rain'].flatMap((w, i) => [110, 20, -60].map((gap) => ({ w: i ? rain : day, at: 5300, p: 'works', gap, r: 'india', side: -1 }))),
  ],
  tunnel: [
    { w: day, at: 5300, p: 'tunnel', gap: 60 }, { w: day, at: 5300, p: 'tunnel', gap: -120 }, { w: day, at: 5300, p: 'tunnel', gap: -285 },
    { w: rain, at: 5300, p: 'tunnel', gap: 60 }, { w: rain, at: 5300, p: 'tunnel', gap: -120 }, { w: rain, at: 5300, p: 'tunnel', gap: -120, v: 'cockpit', side: -1 },
    { w: day, at: 5300, p: 'tunnel', gap: -120, v: 'cockpit' }, { w: rain, at: 5300, p: 'tunnel', gap: -120, v: 'heli' }, { w: rain, at: 5300, p: 'stalled', gap: 45 },
  ],
  car: [
    { w: day, at: 1500, e: [1.7, 1.15, 4.6, 0.1, 0.55, 1.2, 40] },
    { w: day, at: 1500, e: [-2.7, 0.95, -4.7, 0, 0.5, -1, 40] },
    { w: day, at: 1500, e: [-5.2, 0.9, 0.2, 0, 0.6, 0, 46] },
    { w: gold, at: 1500, e: [2.4, 0.7, -4.6, 0, 0.5, -0.8, 42] },
    { w: rain, at: 200, e: [-2.9, 1.0, 4.0, 0, 0.55, 0.2, 45] },
    { w: rain, at: 200, e: [0, 1.0, 5.4, 0, 0.65, 0, 38] },
  ],
  ours4: ['zip', 'mini', 'midsuv', 'ladder'].flatMap((car) => [
    { car, w: day, at: 1500, r: 'india', e: [2.0, 1.45, 4.9, 0.1, 0.75, 0.9, 42] },
    { car, w: day, at: 1500, r: 'india', e: [-2.9, 1.2, -4.9, 0, 0.7, -0.8, 42] },
    { car, w: day, at: 1500, r: 'india', v: 'cockpit', side: -1 },
  ]),
  roofs: ['zip', 'mini', 'midsuv', 'ladder'].flatMap((car) => [{ car, w: rain, at: 200, r: 'india', side: -1 }, { car, w: gold, at: 200, r: 'india', side: -1, v: 'hood' }]),
  heroes: ['coupe', 'drift', 'track', 'hyper'].flatMap((car) => [
    { car, w: day, at: 1500, e: [2.0, 1.25, 4.9, 0.1, 0.55, 0.9, 40] },
    { car, w: day, at: 1500, e: [-2.9, 1.0, -4.9, 0, 0.5, -0.8, 40] },
    { car, w: day, at: 1500, e: [-5.4, 0.9, 0.1, 0, 0.6, 0, 46] },
  ]),
  backs: ['coupe', 'drift', 'track', 'hyper'].map((car) => ({ car, w: rain, at: 200, e: [0, 1.15, 5.2, 0, 0.62, 0, 38], look: { glow: 'ice' } })),
  ours: ['coupe', 'drift', 'track', 'hyper'].map((car) => ({ car, w: rain, at: 200 })),
  seats: ['drift', 'track', 'hyper'].flatMap((car) => [{ car, w: day, at: 1500, v: 'cockpit' }, { car, w: day, at: 1500, v: 'hood' }]),
  traffic: ['hatch', 'sedan', 'suv', 'van', 'semi', 'bus', 'police', 'bus', 'suv'].map((k, i) => ({
    w: i > 6 ? rain : day, at: 1500, k, e: i % 2 ? [-3.6, 1.3, -5.4, 0, 0.8, 0, 46] : [3.4, 1.4, 5.6, 0, 0.8, 0, 46], far: k === 'semi' ? 2.1 : k === 'bus' ? 1.7 : 1,
  })),
  tails: ['hatch', 'suv', 'van', 'semi', 'bus', 'police'].map((k) => ({ w: day, at: 1500, k, e: [-3.0, 1.7, 6.2, 0, 1, 0, 42], far: k === 'semi' ? 2.1 : k === 'bus' ? 1.7 : 1 })),
  chase: [
    { w: rain, at: 200 }, { w: day, at: 1500 }, { w: gold, at: 200 }, { w: night, at: 2900 }, { w: ['snow', -16], at: 6000 }, { w: ['fog', 9], at: 4400 },
    { w: ['storm', -14], at: 1500 }, { w: ['cloudy', 30], at: 4400 }, { w: ['rain', 30], at: 2900 },
  ],
  bus: [1, -1].flatMap((side) => [[4.6, 1.8, -7.4], [-4.6, 1.8, -7.4]].map(([x, y, z]) => ({ w: day, at: 1500, k: 'bus', side, e: [x, y, z, 0, 1.3, 0, 46], far: 1.4 }))),
  snow: [
    { w: ['snow', -16], at: 200 }, { w: ['snow', 25], at: 1500 }, { w: ['snow', -4], at: 2900 }, { w: ['snow', 25], at: 6000 }, { w: ['snow', -16], at: 4600 }, { w: ['snow', -16], at: 200, v: 'heli' },
  ],
  docks: [
    { w: day, at: 4700 }, { w: ['cloudy', 30], at: 5000 }, { w: rain, at: 4800 }, { w: gold, at: 5150 },
  ],
  cockpit: [
    { w: rain, at: 200, v: 'cockpit' }, { w: day, at: 1500, v: 'cockpit' }, { w: gold, at: 200, v: 'cockpit', side: -1 }, { w: ['snow', -16], at: 6000, v: 'cockpit' },
  ],
  views: [
    { w: rain, at: 200, v: 'hood' }, { w: rain, at: 200, v: 'cockpit' }, { w: rain, at: 200, v: 'heli' },
    { w: day, at: 1500, v: 'hood' }, { w: day, at: 1500, v: 'cockpit' }, { w: day, at: 2900, v: 'heli' },
    { w: gold, at: 200, v: 'cockpit', side: -1 }, { w: ['snow', -16], at: 6000, v: 'cockpit' }, { w: night, at: 200, v: 'heli' },
  ],
};
const pick = process.env.ONLY?.split(',').map(Number);
const shots = SETS[set].filter((_, i) => !pick || pick.includes(i));
const cols = shots.length > 6 ? 3 : shots.length > 1 ? 2 : 1;
const W = Number(process.env.W ?? (cols === 3 ? 640 : 800)), H = Math.round((W * 9) / 16);
await play({ width: W, height: H, limit: 100 }, async (page, { errors }) => {
  const info = await page.evaluate(async ([n, shots, cols, q]) => {
    const g = window[n], E = g.engine, R = E.render, gl = R.gl.domElement;
    E.quality.configure(q, 'high', 2);
    const sheet = document.createElement('canvas');
    const w = innerWidth, h = innerHeight;
    sheet.width = w * cols; sheet.height = h * Math.ceil(shots.length / cols);
    const c2 = sheet.getContext('2d');
    const update = R.camera.update;
    const out = [];
    // Off the clock: the sheet decides when a frame is drawn.
    E.tick = () => {};
    for (const [i, s] of shots.entries()) {
      g.weather(...s.w); g.view(s.v ?? 'chase'); g.side(s.side ?? 1); g.region(s.c ? undefined : s.r ?? 'world'); if (s.c) g.place(s.c); g.start(Math.max(0, s.at)); g.car(s.car ?? 'coupe', s.look); g.seed(s.seed ?? 11); g.difficulty(0.7);
      E.fsm.go('MENU'); E.fsm.go('COUNTDOWN'); g.bot(true);
      R.camera.update = update;
      for (let k = 0; k < (s.steps ?? (s.p ? 300 : s.m ? 60 : 700)); k++) E.step();
      for (let k = 0; k < 40; k++) { E.step(); R.draw(E.sim, 1, 1 / 60, false); }
      // Drive on to an exact spot.
      if (s.m) {
        for (let k = 0; k < 6000 && E.sim.player.s < s.m && !E.sim.player.crashed; k++) E.step();
        for (let k = 0; k < 60; k++) R.draw(E.sim, 1, 1 / 30, false);
      }
      if (s.p) {
        // A set piece, seen from a chosen distance to where it begins.
        const { traffic, player } = E.sim;
        E.sim.director.force(s.p, player, traffic, E.sim.rng);
        for (let k = 0; k < 5000 && traffic.staged.from - player.s > s.gap && !player.crashed; k++) E.step();
        // The eye needs a moment to get used to the light.
        for (let k = 0; k < 20; k++) R.draw(E.sim, 1, 1 / 15, false);
      }
      let ox = E.sim.player.d, oz = 0;
      if (s.k) {
        // Put one vehicle beside the camera and hide the rest.
        const car = E.sim.traffic.cars.find((c) => c.active);
        E.sim.traffic.cars.forEach((c) => (c.active = c === car));
        const spec = window.__kinds.indexOf(s.k);
        Object.assign(car, { type: spec, d: 1.8, prevD: 1.8, s: E.sim.player.s + 16, prevS: E.sim.player.s + 16, dir: 1, yaw: 0, braking: false, paint: i % 8 });
        car.halfL = window.__specs[spec].halfL; car.halfW = window.__specs[spec].halfW;
        ox = 1.8; oz = -16;
      }
      if (s.e) {
        const e = s.e, f = s.far ?? 1;
        R.camera.update = () => {
          const c = R.camera.cam;
          c.position.set(ox + e[0] * f, e[1] * (f > 1 ? 1.5 : 1), oz + e[2] * f); c.up.set(0, 1, 0); c.lookAt(ox + e[3], e[4] * (f > 1 ? 1.8 : 1), oz + e[5]);
          c.fov = e[6]; c.updateProjectionMatrix();
        };
      }
      for (let k = 0; k < 3; k++) R.draw(E.sim, 1, 0.0001, false);
      c2.drawImage(gl, (i % cols) * w, Math.floor(i / cols) * h, w, h);
      const r = R.gl.info.render;
      out.push(`${i}:${r.calls}c/${(r.triangles / 1000) | 0}k${s.p ? ` ${s.p} ${(E.sim.traffic.staged.from - E.sim.player.s) | 0} m` : ''}`);
    }
    sheet.style.cssText = 'position:fixed;inset:0;z-index:99999;width:auto;height:auto';
    document.body.replaceChildren(sheet);
    document.body.style.cssText = 'overflow:visible;position:static';
    return { out, gpu: R.gpu, size: [sheet.width, sheet.height], errors: g.log.errors };
  }, [N, shots, cols, quality]);
  await page.setViewportSize({ width: info.size[0], height: info.size[1] });
  await page.screenshot({ path: `.shots/${process.env.OUT ?? 'sheet'}-${set}-${quality}.png` });
  console.log(info.gpu, info.out.join(' '), 'errors', info.errors, [...errors].slice(0, 4).join(' | ').slice(0, 1200));
});
