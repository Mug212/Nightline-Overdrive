import { expect, test, type Page } from '@playwright/test';
import { mockHosts } from './hosts';

interface Hook {
  place(name: string): void;
  engine: { render: { clock(sim: unknown): number; cars: { models: Map<string, { shapes: { triangles: number }; road: { body: { visible: boolean } } }> } }; quality: { configure(setting: string, detected: string, dpr: number): void }; garage: { own: { credits: number; car: string; cars: string[] } }; sim: { player: { car: { id: string }; d: number; v: number; nitro: number; crashed: boolean; s: number }; time: number }; drive: { steer: number; brake: boolean; nitro: boolean } };
  state(): { state: string; overlay: string };
  seed(n: number): void;
  difficulty(n?: number): void;
  bot(on: boolean): void;
  play(): void;
  step(n: number): void;
  warmed(): boolean;
  counters(): Record<string, number>;
  log: { list(): { level: string; message: string }[] };
  loseContext(ms: number): void;
  sound(): { state: string; missing: number; running: boolean; worker: boolean };
  weather(kind: string, sunDeg: number): void;
  view(v: string): void;
  credits(n: number): void;
}
declare global {
  interface Window {
    __NIGHTLINE__: Hook;
  }
}

const watch = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console ${m.text()}`);
  });
  return errors;
};
/** What the game itself noted as an error, which never reaches the console. */
const logged = (page: Page): Promise<string[]> =>
  page.evaluate(() => window.__NIGHTLINE__.log.list().filter((e) => e.level === 'error').map((e) => e.message));
const waitState = (page: Page, state: string, overlay = 'NONE'): Promise<unknown> =>
  page.waitForFunction(([s, o]) => {
    const now = window.__NIGHTLINE__?.state();
    return now?.state === s && now.overlay === o;
  }, [state, overlay]);
const boot = async (page: Page): Promise<string[]> => {
  const errors = watch(page);
  await mockHosts(page);
  await page.goto('/');
  await waitState(page, 'MENU');
  return errors;
};
/** Counting what is on the graphics card makes sense only once everything has been put there. */
const warmed = (page: Page): Promise<unknown> => page.waitForFunction(() => window.__NIGHTLINE__.warmed());
const startRun = async (page: Page, seed = 11): Promise<void> => {
  await page.evaluate((s) => window.__NIGHTLINE__.seed(s), seed);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await waitState(page, 'DRIVING');
};
/** A bot drives a minute of game time in chunks, with real frames in between. */
const botMinute = (page: Page): Promise<boolean> =>
  page.evaluate(async () => {
    const n = window.__NIGHTLINE__;
    n.bot(true);
    for (let i = 0; i < 60; i++) {
      n.step(60);
      if (i % 6 === 0) await new Promise((r) => requestAnimationFrame(r));
    }
    n.bot(false);
    return n.engine.sim.player.crashed;
  });
const crashNow = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const n = window.__NIGHTLINE__;
    for (let i = 0; i < 4000 && !n.engine.sim.player.crashed; i++) n.step(1);
  });
  await waitState(page, 'RESULTS');
};
const fullRun = async (page: Page): Promise<void> => {
  await startRun(page);
  expect(await botMinute(page)).toBe(false);
  await crashNow(page);
  await expect(page.getByRole('button', { name: 'Drive again' })).toBeVisible();
};

const SIZES = [
  { name: 'phone portrait', width: 390, height: 844 },
  { name: 'phone landscape', width: 844, height: 390 },
  { name: 'portal frame', width: 800, height: 450 },
  { name: 'small portal frame', width: 640, height: 360 },
  { name: 'desktop', width: 1920, height: 1080 },
];
for (const s of SIZES) {
  test(`plays, crashes and restarts at ${s.name}`, async ({ page }) => {
    await page.setViewportSize(s);
    const errors = await boot(page);
    await fullRun(page);
    // Nothing important may fall outside the frame.
    for (const name of ['Drive again', 'Garage', 'Menu']) {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(s.height);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await page.waitForTimeout(400);
    const ms = await page.evaluate(async () => {
      const t = performance.now();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
      while (window.__NIGHTLINE__.state().state !== 'DRIVING') await new Promise((r) => requestAnimationFrame(r));
      return performance.now() - t;
    });
    expect(ms).toBeLessThan(1000);
    expect(errors).toEqual([]);
    expect(await logged(page)).toEqual([]);
  });
}

test('every screen opens and closes', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Graphics quality').selectOption('low');
  await page.getByLabel('Touch steering').selectOption('buttons');
  await page.getByText('Reduced motion').click();
  await page.getByRole('button', { name: 'Copy error log' }).click();
  await expect(page.locator('.settings .msg')).not.toBeEmpty();
  await page.getByRole('button', { name: 'Close' }).click();
  await startRun(page);
  await page.keyboard.press('KeyP');
  await waitState(page, 'DRIVING', 'PAUSED');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.locator('.count')).toHaveText('3');
  await waitState(page, 'DRIVING');
  await page.keyboard.press('KeyP');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await waitState(page, 'MENU');
  await page.reload();
  await waitState(page, 'MENU');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Graphics quality')).toHaveValue('low');
  expect(errors).toEqual([]);
});

test('a run earns credits, credits buy a car, and a reload keeps it', async ({ page }) => {
  const errors = await boot(page);
  await fullRun(page);
  const own = (): Promise<{ credits: number; car: string; cars: string[] }> => page.evaluate(() => window.__NIGHTLINE__.engine.garage.own);
  const earned = (await own()).credits;
  expect(earned).toBeGreaterThan(20);
  await expect(page.locator('.pay b')).toHaveText(`+${earned.toLocaleString('en-US')}`);
  await expect(page.locator('.goal')).toContainText('Chhutki');
  await page.getByRole('button', { name: 'Garage' }).click();
  await waitState(page, 'MENU');
  const go = page.locator('.bay footer button');
  // Too expensive: it can be looked at, not bought, and the big button drives the car that is owned.
  await page.getByRole('button', { name: /^Drift GT/ }).click();
  await expect(page.locator('.say')).toContainText('more credits');
  await expect(go).toHaveText('Drive Street Coupe');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__NIGHTLINE__.credits(28_000));
  await page.getByRole('button', { name: /^Garage/ }).click();
  await page.getByRole('button', { name: /^Drift GT/ }).click();
  await go.click();
  await expect(page.locator('.say')).toHaveText('The Drift GT is yours');
  await page.getByRole('tab', { name: 'Style' }).click();
  await page.getByRole('button', { name: 'Racing blue, 900 credits' }).click();
  await go.click();
  // Tried on, not paid for, so it comes off again.
  await page.getByRole('button', { name: 'Lime, 900 credits' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  expect(await own()).toMatchObject({ credits: 1100, car: 'drift', looks: { drift: { paint: 'blue' }, coupe: { paint: 'red' } } });
  await page.reload();
  await waitState(page, 'MENU');
  expect(await own()).toMatchObject({ credits: 1100, car: 'drift', cars: ['coupe', 'zip', 'drift'] });
  await startRun(page);
  expect(await page.evaluate(() => window.__NIGHTLINE__.engine.sim.player.car.id)).toBe('drift');
  expect(errors).toEqual([]);
  expect(await logged(page)).toEqual([]);
});

test('looking at every car and rim leaves nothing behind in the graphics card', async ({ page }) => {
  const errors = await boot(page);
  await warmed(page);
  await page.getByRole('button', { name: /^Garage/ }).click();
  const round = async (): Promise<Record<string, number>> => {
    for (const car of ['zip', 'mini', 'drift', 'midsuv', 'ladder', 'track', 'hyper', 'coupe']) await page.locator(`[data-car=${car}]`).click();
    await page.getByRole('tab', { name: 'Style' }).click();
    for (const rim of ['mesh10', 'white3', 'twin5']) await page.locator(`[data-kind=rims][data-id=${rim}]`).click();
    await page.getByRole('tab', { name: 'Cars' }).click();
    await page.waitForTimeout(400);
    return page.evaluate(() => window.__NIGHTLINE__.counters());
  };
  const a = await round();
  await round();
  const b = await round();
  expect(b.geometries).toBe(a.geometries);
  expect(b.programs).toBe(a.programs);
  // Turning the car by hand and by key.
  await page.mouse.move(1000, 400);
  await page.mouse.down();
  await page.mouse.move(700, 420, { steps: 5 });
  await page.mouse.up();
  await page.locator('[data-car=coupe]').press('ArrowLeft');
  expect(errors).toEqual([]);
});

test('the coupe wears its detailed shape, except in Low', async ({ page }) => {
  const errors = await boot(page);
  await warmed(page);
  const triangles = (tier: string): Promise<number> => page.evaluate(async (t) => {
    const n = window.__NIGHTLINE__;
    n.engine.quality.configure(t, t, 1);
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
    const car = n.engine.render.cars;
    return [...car.models.values()].filter((m) => m.road.body.visible).map((m) => m.shapes.triangles)[0] ?? 0;
  }, tier);
  for (const tier of ['high', 'medium']) {
    expect(await triangles(tier)).toBeGreaterThan(50_000);
    expect(await triangles(tier)).toBeLessThan(100_000);
  }
  expect(await triangles('low')).toBe(0);
  expect(errors).toEqual([]);
  expect(await logged(page)).toEqual([]);
});

for (const [what, answer] of [
  ['is not there', { status: 404, body: 'gone' }],
  ['is broken', { status: 200, contentType: 'model/gltf-binary', body: 'glTF but not really' }],
] as const) {
  test(`the coupe keeps its simple shape when the file ${what}`, async ({ page }) => {
    await page.route(/coupe[^/]*\.glb/, (r) => (r.request().resourceType() === 'script' ? r.continue() : r.fulfill(answer)));
    const errors = await boot(page);
    await warmed(page);
    expect(await page.evaluate(() => window.__NIGHTLINE__.engine.render.cars.models.size)).toBe(0);
    expect(await page.evaluate(() => window.__NIGHTLINE__.log.list().map((e) => e.message).join())).toContain('car keeps its simple shape: coupe');
    await startRun(page);
    expect(await botMinute(page)).toBe(false);
    expect(errors.filter((e) => !/404/.test(e))).toEqual([]);
    expect(await logged(page)).toEqual([]);
  });
}

test('says so when a quality chosen by hand is too much for the device', async ({ page }) => {
  const errors = await boot(page);
  // A device that needs 50 ms for every picture, whatever this computer can do.
  await page.evaluate(() => void (window.__NIGHTLINE__.engine.render.clock = () => 50));
  await page.getByRole('button', { name: 'Settings' }).click();
  const quality = page.getByLabel('Graphics quality'), msg = page.locator('.settings .msg');
  await quality.selectOption('high');
  await expect(msg).toContainText('about 20 pictures a second', { timeout: 20000 });
  await quality.selectOption('auto');
  await expect(msg).toBeEmpty();
  expect(errors).toEqual([]);
});

test('keyboard steers, brakes and fires nitro', async ({ page }) => {
  await boot(page);
  await startRun(page);
  const read = (): Promise<{ d: number; nitro: number; drive: { steer: number; brake: boolean; nitro: boolean } }> =>
    page.evaluate(() => {
      const e = window.__NIGHTLINE__.engine;
      return { d: e.sim.player.d, nitro: e.sim.player.nitro, drive: { ...e.drive } };
    });
  const before = await read();
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(150);
  const left = await read();
  await page.keyboard.up('ArrowLeft');
  expect(left.drive.steer).toBe(-1);
  expect(left.d).toBeLessThan(before.d);
  await page.keyboard.down('ShiftLeft');
  await page.waitForTimeout(200);
  expect((await read()).nitro).toBeLessThan(before.nitro);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.down('Space');
  // Asked again and again, because a busy computer can pause for longer than any fixed wait.
  await expect.poll(async () => (await read()).drive.brake, { timeout: 3000 }).toBe(true);
  await page.keyboard.up('Space');
});

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('tilt is one tap on the menu, starts straight, and steers the way the phone turns', async ({ page }) => {
    await boot(page);
    // Without a sensor the choice falls back, and says why.
    await page.locator('[data-steer=tilt]').tap();
    await expect(page.locator('.menu .hint')).toContainText('tilt sensor');
    await expect(page.locator('[data-steer=slide]')).toHaveAttribute('aria-pressed', 'true');
    // A phone held upright, leaning back a little and a few degrees askew.
    await page.evaluate(() => {
      const w = window as unknown as { roll: number };
      w.roll = 6;
      setInterval(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 35, gamma: w.roll })), 16);
    });
    await page.locator('[data-steer=tilt]').tap();
    await expect(page.locator('[data-steer=tilt]')).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => window.__NIGHTLINE__.seed(11));
    await page.getByRole('button', { name: 'Play', exact: true }).tap();
    await waitState(page, 'DRIVING');
    const steer = (roll: number): Promise<number> => page.evaluate(async (r) => {
      (window as unknown as { roll: number }).roll = r;
      await new Promise((done) => setTimeout(done, 500));
      return window.__NIGHTLINE__.engine.drive.steer;
    }, roll);
    expect(Math.abs(await steer(6))).toBeLessThan(0.02);
    expect(await steer(26)).toBeGreaterThan(0.3);
    expect(await steer(-14)).toBeLessThan(-0.3);
  });
  test('thumb slide steers, and the pedals work with a second finger', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.__NIGHTLINE__.seed(11));
    await page.getByRole('button', { name: 'Play', exact: true }).tap();
    await waitState(page, 'DRIVING');
    const cdp = await page.context().newCDPSession(page);
    const nitro = (await page.locator('[data-k="nitro"]').boundingBox())!;
    const thumb = { x: 90, y: 640, id: 1 };
    const pedal = { x: nitro.x + 30, y: nitro.y + 30, id: 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [thumb] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...thumb, x: 55 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...thumb, x: 55 }, pedal] });
    await page.waitForTimeout(120);
    const on = await page.evaluate(() => ({ ...window.__NIGHTLINE__.engine.drive }));
    expect(on.steer).toBeLessThan(-0.2);
    expect(on.nitro).toBe(true);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(80);
    const off = await page.evaluate(() => ({ ...window.__NIGHTLINE__.engine.drive }));
    expect(off.steer).toBe(0);
    expect(off.nitro).toBe(false);
  });
});

test('plays with storage blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  const errors = await boot(page);
  await fullRun(page);
  expect(errors).toEqual([]);
});

test('plays offline, asks only for the weather and never for the exact location', async ({ page, context }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    if (!/^(http:\/\/localhost|data:|blob:)/.test(r.url())) outside.push(r.url());
  });
  await page.addInitScript(() => {
    (window as unknown as { geoAsked: number }).geoAsked = 0;
    navigator.geolocation.getCurrentPosition = () => void (window as unknown as { geoAsked: number }).geoAsked++;
  });
  const errors = watch(page);
  const asked = await mockHosts(page);
  await page.goto('/');
  await waitState(page, 'MENU');
  await expect(page.locator('.chip')).toContainText('Pune');
  await context.setOffline(true);
  await fullRun(page);
  expect(asked.length).toBeGreaterThan(0);
  expect(outside.filter((u) => !asked.includes(u))).toEqual([]);
  // The lookup by network address may not carry a position.
  expect(asked.filter((u) => /bigdatacloud/.test(u) && /latitude|longitude/.test(u))).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { geoAsked: number }).geoAsked)).toBe(0);
  expect(errors.filter((e) => !/WebSocket|ERR_INTERNET_DISCONNECTED|\[vite\]/.test(e))).toEqual([]);
});

test('survives losing and regaining the graphics context', async ({ page }) => {
  const errors = await boot(page);
  await startRun(page);
  await page.evaluate(() => window.__NIGHTLINE__.loseContext(500));
  await waitState(page, 'DRIVING', 'PAUSED');
  await expect(page.getByText('Graphics paused. Tap to resume')).toBeVisible();
  await page.waitForTimeout(900);
  await page.getByText('Graphics paused. Tap to resume').click();
  await waitState(page, 'DRIVING');
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__NIGHTLINE__.counters().calls)).toBeGreaterThan(5);
  // The picture itself must be back, not just the loop.
  const shot = await page.screenshot({ clip: { x: 300, y: 300, width: 300, height: 200 } });
  expect(shot.length).toBeGreaterThan(8000);
  expect(errors.filter((e) => !/CONTEXT_LOST|Context Lost/i.test(e))).toEqual([]);
});

test('live weather follows the place, a chosen city and a forced sky', async ({ page }) => {
  const errors = watch(page);
  const asked = await mockHosts(page, 73, -2);
  await page.goto('/');
  await waitState(page, 'MENU');
  const chip = page.locator('.chip');
  await expect(chip).toContainText('Pune');
  await expect(chip).toContainText('-2');
  await chip.click();
  const card = page.locator('.weatherCard');
  await card.locator('input').fill('toky');
  await card.getByRole('button', { name: /Tokyo/ }).click();
  await expect(chip).toContainText('Tokyo');
  // A searched place may never reach the service that is meant for the device's own position.
  expect(asked.filter((u) => /bigdatacloud/.test(u))).toHaveLength(1);
  if (!(await card.isVisible())) await chip.click();
  await card.getByRole('button', { name: 'Thunderstorm' }).click();
  await expect(chip).toContainText('Thunderstorm');
  await page.reload();
  await waitState(page, 'MENU');
  await expect(chip).toContainText('Thunderstorm');
  expect(errors).toEqual([]);
});

test('stays playable when the weather services are down', async ({ page }) => {
  await page.route(/bigdatacloud|open-meteo/, (r) => r.abort());
  await page.goto('/');
  await waitState(page, 'MENU');
  await fullRun(page);
});

test('every camera draws in every weather', async ({ page }) => {
  const errors = await boot(page);
  await startRun(page);
  await page.evaluate(() => window.__NIGHTLINE__.bot(true));
  for (const view of ['chase', 'hood', 'cockpit', 'heli']) {
    for (const kind of ['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm']) {
      const calls = await page.evaluate(async ([v, k]) => {
        const n = window.__NIGHTLINE__;
        n.weather(k!, k === 'clear' ? 30 : -20);
        n.view(v!);
        for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
        return n.counters().calls!;
      }, [view, kind]);
      expect(calls, `${view} ${kind}`).toBeGreaterThan(20);
    }
  }
  // The key goes round all four and comes back.
  for (let i = 0; i < 4; i++) await page.keyboard.press('KeyC');
  expect(errors).toEqual([]);
  expect(await logged(page)).toEqual([]);
});

for (const worker of [true, false]) {
  test(`sound is ready and falls silent on pause, ${worker ? 'with' : 'without'} a worker`, async ({ page }) => {
    if (!worker) await page.addInitScript(() => Object.defineProperty(window, 'Worker', { value: undefined }));
    const errors = await boot(page);
    // A crash would end the run, and then there is nothing to pause.
    await page.evaluate(() => window.__NIGHTLINE__.bot(true));
    const sound = (): Promise<ReturnType<Hook['sound']>> => page.evaluate(() => window.__NIGHTLINE__.sound());
    await startRun(page);
    await expect.poll(sound, { timeout: 30_000 }).toEqual({ state: 'running', missing: 0, running: true, worker: false });
    await page.keyboard.press('KeyP');
    await expect.poll(async () => (await sound()).state).toBe('suspended');
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect.poll(async () => (await sound()).state).toBe('running');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => (await sound()).state).toBe('suspended');
    expect(errors).toEqual([]);
  });
}

test('pauses when the tab is hidden, and counts back in', async ({ page }) => {
  await boot(page);
  await startRun(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await waitState(page, 'DRIVING', 'PAUSED');
  const t = await page.evaluate(() => window.__NIGHTLINE__.engine.sim.time);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__NIGHTLINE__.engine.sim.time)).toBe(t);
  await page.getByRole('button', { name: 'Resume' }).click();
  await waitState(page, 'DRIVING');
});

test('shows a helpful card without WebGL2', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (real as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof real;
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'This browser cannot draw the game' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('memory stays flat over ten minutes, inside the draw budget of Medium', async ({ page }) => {
  await boot(page);
  await warmed(page);
  await startRun(page);
  const r = await page.evaluate(async () => {
    const n = window.__NIGHTLINE__;
    n.engine.quality.configure('medium', 'medium', 1);
    n.weather('rain', -40);
    n.bot(true);
    const minute = async (): Promise<void> => {
      for (let i = 0; i < 60; i++) {
        n.step(60);
        if (i % 5 === 0) await new Promise((f) => requestAnimationFrame(f));
      }
    };
    await minute();
    const a = n.counters();
    let calls = 0;
    let tris = 0;
    for (let i = 0; i < 9; i++) {
      await minute();
      const c = n.counters();
      calls = Math.max(calls, c.calls!);
      tris = Math.max(tris, c.triangles!);
    }
    return { a, b: n.counters(), calls, tris, seconds: n.engine.sim.time };
  });
  expect(r.seconds).toBeGreaterThan(590);
  expect(r.b.geometries).toBe(r.a.geometries);
  expect(r.b.textures).toBe(r.a.textures);
  expect(r.b.programs).toBe(r.a.programs);
  expect(r.calls).toBeLessThan(150);
  expect(r.tris).toBeLessThan(300_000);
});

for (const place of ['Reykjavik', 'Mumbai', 'Srinagar', 'Gulmarg']) test(`Low stays inside its draw budget in every district and view: ${place}`, async ({ page }) => {
  await boot(page);
  const worst = await page.evaluate(async (place) => {
    const n = window.__NIGHTLINE__;
    n.place(place);
    n.engine.quality.configure('low', 'low', 1);
    const out = { calls: 0, triangles: 0 };
    n.seed(5);
    n.play();
    n.bot(true);
    for (const view of ['chase', 'hood', 'cockpit', 'heli']) {
      n.view(view);
      // Two minutes at speed go through all five districts.
      for (let i = 0; i < 40; i++) {
        n.step(180);
        await new Promise((f) => requestAnimationFrame(f));
        await new Promise((f) => requestAnimationFrame(f));
        const c = n.counters();
        out.calls = Math.max(out.calls, c.calls!);
        out.triangles = Math.max(out.triangles, c.triangles!);
      }
    }
    return out;
  }, place);
  expect(worst.calls).toBeLessThan(90);
  expect(worst.triangles).toBeLessThan(120_000);
});
