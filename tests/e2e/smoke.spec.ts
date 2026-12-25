import { expect, test, type Page } from '@playwright/test';

interface Hook {
  engine: { sim: { player: { d: number; v: number; nitro: number; crashed: boolean; s: number }; time: number }; drive: { steer: number; brake: boolean; nitro: boolean } };
  state(): { state: string; overlay: string };
  seed(n: number): void;
  difficulty(n?: number): void;
  bot(on: boolean): void;
  play(): void;
  step(n: number): void;
  counters(): Record<string, number>;
  loseContext(ms: number): void;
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
const waitState = (page: Page, state: string, overlay = 'NONE'): Promise<unknown> =>
  page.waitForFunction(([s, o]) => {
    const now = window.__NIGHTLINE__?.state();
    return now?.state === s && now.overlay === o;
  }, [state, overlay]);
const boot = async (page: Page): Promise<string[]> => {
  const errors = watch(page);
  await page.goto('/');
  await waitState(page, 'MENU');
  return errors;
};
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
    for (const name of ['Drive again', 'Menu']) {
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
    expect(await page.evaluate(() => window.__NIGHTLINE__.counters().errors)).toBe(0);
  });
}

test('every screen opens and closes', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Graphics quality').selectOption('low');
  await page.getByLabel('Touch steering').selectOption('buttons');
  await page.getByText('Reduced motion').click();
  await page.getByRole('button', { name: 'Copy error log' }).click();
  await expect(page.locator('.msg')).not.toBeEmpty();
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
  await page.waitForTimeout(60);
  expect((await read()).drive.brake).toBe(true);
  await page.keyboard.up('Space');
});

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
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

test('plays offline, makes no outside request and never asks for location', async ({ page, context }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    if (!/^(http:\/\/localhost|data:|blob:)/.test(r.url())) outside.push(r.url());
  });
  await page.addInitScript(() => {
    (window as unknown as { geoAsked: number }).geoAsked = 0;
    navigator.geolocation.getCurrentPosition = () => void (window as unknown as { geoAsked: number }).geoAsked++;
  });
  const errors = await boot(page);
  await context.setOffline(true);
  await fullRun(page);
  expect(outside).toEqual([]);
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

test('memory stays flat over ten minutes, inside the draw budget', async ({ page }) => {
  await boot(page);
  await startRun(page);
  const r = await page.evaluate(async () => {
    const n = window.__NIGHTLINE__;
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
  expect(r.calls).toBeLessThan(90);
  expect(r.tris).toBeLessThan(120_000);
});
