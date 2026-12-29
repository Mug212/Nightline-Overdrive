import { TUNING } from '../config/tuning';
import { FACTORY, type Look } from '../config/style';
import { type CarId, CARS, type Region, VEHICLES } from '../config/vehicles';
import type { GameEngine } from '../core/GameEngine';
import { WEATHER, type WeatherKind } from '../config/weather';
import { type View, VIEWS } from '../render/CameraRig';
import { DISTRICT_LENGTH, ORDER } from '../config/road';
import { errorLog } from '../safety/ErrorLog';
import { CITIES } from '../services/cities';
import './dev.css';

/** Values worth offering in the panel, grouped. Range is derived from the shipped value. */
type Group = Record<string, number>;
const SHIPPED = structuredClone(TUNING) as unknown as Record<string, Group>;
const LIVE = TUNING as unknown as Record<string, Group>;

export const installDevTools = (engine: GameEngine): void => {
  const params = new URLSearchParams(location.search);
  const seed = params.get('seed');
  if (seed) engine.nextSeed = Number(seed) >>> 0;
  if (params.get('side') === 'left') engine.runOptions.driveSide = -1;

  const { gl } = engine.render;
  const api = {
    engine,
    tuning: TUNING,
    log: errorLog,
    state: () => ({ state: engine.fsm.state, overlay: engine.fsm.overlay }),
    seed: (n: number | null) => void (engine.nextSeed = n),
    difficulty: (n?: number) => void (engine.runOptions.fixedDifficulty = n),
    side: (s: 1 | -1) => void (engine.runOptions.driveSide = s),
    /** Moves the game to a listed city, without asking for its weather. */
    place: (name: string) => {
      const c = CITIES.find((x) => x.name === name);
      if (!c) return;
      engine.outside.sync.place = { name: c.name, country: c.country, lat: c.lat, lon: c.lon, badge: 'manual' };
      engine.outside.sync.onChange?.();
    },
    region: (r: Region) => void (engine.runOptions.region = r),
    bot: (on: boolean) => void (engine.autopilot = on),
    /** Forces a sky. sunDeg is the height of the sun, azimuth 0 is straight ahead. */
    weather: (kind: WeatherKind, sunDeg: number, azimuth = 0.5) => engine.forceWeather(kind, sunDeg, azimuth),
    credits: (n: number) => {
      engine.garage.own.credits = n;
      if (engine.fsm.state === 'MENU' && !engine.screens.panel) engine.screens.show('menu');
    },
    view: (v: View) => engine.setView(v),
    /** Drives a car without buying it, in any look, until the page is loaded again. */
    car: (id: CarId, look: Partial<Look> = {}) => {
      engine.runOptions.car = id;
      engine.render.dress(CARS[id], { ...FACTORY[id], ...look });
    },
    /** Jumps down the road, for looking at one district. */
    start: (s: number) => void (engine.runOptions.startAt = s),
    play: () => engine.play(),
    step: (n: number) => engine.advance(n),
    sound: () => engine.sound.info,
    warmed: () => engine.warmed,
    counters: () => ({
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      programs: gl.info.programs?.length ?? 0,
      simMs: engine.simMs,
      fps: engine.quality.fps,
      tier: engine.quality.state.tier,
      level: engine.quality.level,
      errors: errorLog.errors,
    }),
    loseContext: (restoreAfterMs: number) => {
      const ext = gl.getContext().getExtension('WEBGL_lose_context');
      ext?.loseContext();
      if (restoreAfterMs >= 0) setTimeout(() => ext?.restoreContext(), restoreAfterMs);
    },
  };
  (window as unknown as { __NIGHTLINE__: typeof api }).__NIGHTLINE__ = api;

  Object.assign(window, { __kinds: VEHICLES.map((v) => v.kind), __specs: VEHICLES });

  // Local storage of tuning is deliberate: a tuned feel should survive a reload while testing.
  const saved = load();
  for (const g in saved) for (const k in saved[g]) if (LIVE[g] && k in LIVE[g]) LIVE[g][k] = saved[g]![k]!;
  if (params.has('debug')) openPanel(engine, api.counters);
  else if (import.meta.env.MODE === 'playtest') addTuneButton(engine, api.counters);
};

const KEY = 'nightline.tuning';

const load = (): Record<string, Group> => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Record<string, Group>) : {};
  } catch {
    return {};
  }
};

const changes = (): Record<string, Group> => {
  const out: Record<string, Group> = {};
  for (const g in LIVE) for (const k in LIVE[g]) if (LIVE[g]![k] !== SHIPPED[g]![k]) (out[g] ??= {})[k] = LIVE[g]![k]!;
  return out;
};

const save = (): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(changes()));
  } catch {
    // Storage is blocked. The values still apply until reload.
  }
};

const addTuneButton = (engine: GameEngine, counters: () => Record<string, unknown>): void => {
  const b = document.createElement('button');
  b.className = 'dev-open';
  b.textContent = 'Tune';
  b.onclick = () => {
    b.remove();
    openPanel(engine, counters);
  };
  document.body.appendChild(b);
  // Offered on menus only, so it never covers the road.
  engine.bus.on('state', ({ to }) => (b.hidden = to !== 'MENU' && to !== 'RESULTS'));
};

/** Weather, time of day, place and camera, for looking at any combination without waiting for it. */
const scenePanel = (engine: GameEngine): HTMLElement => {
  const box = document.createElement('details');
  box.open = true;
  const head = document.createElement('summary');
  head.textContent = 'scene';
  box.appendChild(head);
  const pick = (name: string, options: readonly string[], fn: (v: string) => void): HTMLSelectElement => {
    const row = document.createElement('label'), sel = document.createElement('select');
    for (const o of options) sel.add(new Option(o));
    sel.onchange = () => {
      fn(sel.value);
      sel.blur();
    };
    row.append(name, sel);
    box.appendChild(row);
    return sel;
  };
  const LIVE_SKY = 'live';
  const apply = (): void => {
    if (sky.value === LIVE_SKY) engine.releaseWeather();
    else engine.forceWeather(sky.value as WeatherKind, Number(sun.value), Number(way.value));
  };
  const sky = pick('weather', [LIVE_SKY, ...Object.keys(WEATHER)], apply);
  const slide = (name: string, min: number, max: number, step: number, value: number): HTMLInputElement => {
    const row = document.createElement('label'), input = document.createElement('input'), out = document.createElement('output');
    Object.assign(input, { type: 'range', min, max, step });
    input.value = out.textContent = String(value);
    input.oninput = () => {
      out.textContent = input.value;
      if (sky.value === LIVE_SKY) sky.value = 'clear';
      apply();
    };
    input.onchange = () => input.blur();
    row.append(name, input, out);
    box.appendChild(row);
    return input;
  };
  const sun = slide('sun height', -40, 70, 1, 38);
  const way = slide('sun side', -3.1, 3.1, 0.1, 0.5);
  pick('district', ORDER, (v) => {
    engine.runOptions.startAt = ORDER.findIndex((d) => d === v) * DISTRICT_LENGTH + 100;
    if (engine.fsm.state !== 'MENU') engine.toMenu();
    engine.play();
  });
  pick('camera', VIEWS, (v) => engine.setView(v as View));
  return box;
};

const openPanel = (engine: GameEngine, counters: () => Record<string, unknown>): void => {
  const el = document.createElement('aside');
  el.className = 'dev';
  const stats = document.createElement('pre');
  el.appendChild(stats);

  const bar = document.createElement('div');
  bar.className = 'dev-bar';
  const button = (label: string, fn: (b: HTMLButtonElement) => void): void => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => {
      fn(b);
      b.blur();
    };
    bar.appendChild(b);
  };
  const body = document.createElement('div');
  body.className = 'dev-body';
  button('Hide', () => (body.hidden = !body.hidden));
  button('Bot', (b) => {
    engine.autopilot = !engine.autopilot;
    b.textContent = engine.autopilot ? 'Bot on' : 'Bot';
  });
  button('Copy changes', (b) => {
    const text = JSON.stringify(changes(), null, 2);
    const done = (ok: boolean): void => void (b.textContent = ok ? 'Copied' : 'See console');
    console.info(text);
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => done(true), () => done(false));
    else done(false);
  });
  const refresh: (() => void)[] = [];
  button('Reset', () => {
    for (const g in LIVE) Object.assign(LIVE[g]!, SHIPPED[g]);
    save();
    for (const f of refresh) f();
  });
  el.append(bar, body);
  body.appendChild(scenePanel(engine));

  for (const g in LIVE) {
    const d = document.createElement('details');
    d.open = g === 'steer';
    const s = document.createElement('summary');
    s.textContent = g;
    d.appendChild(s);
    for (const k in LIVE[g]) {
      const base = SHIPPED[g]![k]!;
      const max = base === 0 ? 1 : base * 2.5;
      const row = document.createElement('label');
      const out = document.createElement('output');
      const input = document.createElement('input');
      input.type = 'range';
      input.min = '0';
      input.max = String(max);
      input.step = String(max / 250);
      const paint = (): void => {
        const v = LIVE[g]![k]!;
        input.value = String(v);
        out.textContent = String(Number(v.toPrecision(3)));
        row.classList.toggle('changed', v !== base);
      };
      input.oninput = () => {
        LIVE[g]![k] = Number(input.value);
        out.textContent = String(Number(LIVE[g]![k]!.toPrecision(3)));
        row.classList.toggle('changed', LIVE[g]![k] !== base);
        save();
      };
      // Arrow keys belong to the car, not to the last slider touched.
      input.onchange = () => input.blur();
      row.append(k, input, out);
      paint();
      refresh.push(paint);
      d.appendChild(row);
    }
    body.appendChild(d);
  }
  document.body.appendChild(el);
  setInterval(() => {
    const c = counters() as Record<string, number | string>;
    stats.textContent =
      `${Number(c.fps).toFixed(0)} fps  ${c.tier} -${c.level}  sim ${Number(c.simMs).toFixed(2)} ms\n` +
      `${c.calls} calls  ${(Number(c.triangles) / 1000).toFixed(0)}k tris  ${c.geometries} geo  ${c.errors} err`;
  }, 250);
};
