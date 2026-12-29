// Opens the game in a test browser that always closes again, also after an error or when it takes too long.
import { execFileSync } from 'node:child_process';
import { freemem } from 'node:os';
import { chromium } from '@playwright/test';

export const N = '__NIGHTLINE__';
export const BASE = process.env.BASE ?? 'http://localhost:5173/';
const GPU = ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'];

const count = () => {
  const cmd = "@(Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { $_.CommandLine -like '*--headless*' -and $_.CommandLine -notlike '*--type=*' }).Count";
  return Number(execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', timeout: 15000 }).trim());
};

/** Another test browser shares the graphics chip and spoils every timing, so say so. */
export const others = () => {
  try {
    const n = count();
    return `${n} other test browser${n === 1 ? '' : 's'}, ${(freemem() / 2 ** 30).toFixed(1)} GB free`;
  } catch {
    return 'could not look for other test browsers';
  }
};

/** Lets a test browser of another project finish first, for at most QUIET seconds. Two at once make both fail. */
const turn = async () => {
  const until = Date.now() + Number(process.env.QUIET ?? 40) * 1000;
  try {
    while (count() > 0 && Date.now() < until) await new Promise((r) => setTimeout(r, 3000));
  } catch {
    // Not on Windows, or not allowed to look. Then just start.
  }
};

/**
 * o.width, o.height, o.dpr   size of the window and pixels per CSS pixel
 * o.touch                    behaves like a phone
 * o.limit                    seconds until the browser is closed whatever happens
 * o.hosts                    routes instead of the default, which blocks the weather hosts
 * o.before                   runs before the page loads
 * o.wait                     false to skip waiting for the menu
 */
export const play = async (o, work) => {
  await turn();
  const browser = await chromium.launch({ channel: 'chromium', args: [...GPU, ...(o.args ?? [])] });
  const stop = setTimeout(() => {
    console.error(`gave up after ${o.limit ?? 90} s`);
    process.exitCode = 1;
    void browser.close();
  }, (o.limit ?? 90) * 1000);
  try {
    const page = await browser.newPage({ viewport: { width: o.width ?? 1280, height: o.height ?? 720 }, deviceScaleFactor: o.dpr ?? 1, isMobile: !!o.touch, hasTouch: !!o.touch });
    const errors = new Set();
    page.on('pageerror', (e) => errors.add(e.message));
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/ERR_FAILED|GPU stall|AudioContext/.test(m.text()) && errors.add(m.text().slice(0, 400)));
    if (o.hosts) await o.hosts(page);
    else await page.route(/open-meteo|bigdatacloud/, (r) => r.abort());
    await o.before?.(page);
    const t0 = Date.now();
    await page.goto(o.url ?? BASE);
    if (o.wait !== false) {
      // A page that broke while loading never reaches the menu, so say why at once.
      const broken = page.waitForEvent('pageerror', { timeout: 45000 }).then((e) => { throw e; }, () => new Promise(() => {}));
      const ready = page.waitForFunction((n) => window[n]?.state().state === 'MENU', N, { timeout: 45000 }).catch(async (e) => {
        console.error('no menu. Messages so far:', [...errors]);
        const at = page.evaluate((n) => [document.visibilityState, document.body.innerText.slice(0, 160), window[n]?.state(), window[n]?.engine.render.contextLost, performance.getEntriesByType('resource').length], N);
        console.error('stuck at:', JSON.stringify(await Promise.race([at.catch(String), new Promise((r) => setTimeout(r, 4000, 'the page does not answer'))])));
        throw e;
      });
      await Promise.race([ready, broken]);
    }
    return await work(page, { errors, boot: Date.now() - t0, browser });
  } finally {
    clearTimeout(stop);
    await browser.close();
  }
};
