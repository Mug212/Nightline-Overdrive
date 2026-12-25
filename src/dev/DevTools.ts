import { TUNING } from '../config/tuning';
import type { GameEngine } from '../core/GameEngine';
import { errorLog } from '../safety/ErrorLog';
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
    bot: (on: boolean) => void (engine.autopilot = on),
    play: () => engine.play(),
    step: (n: number) => engine.advance(n),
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
