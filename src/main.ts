import './ui/styles.css';
import { CONFIG } from './config/config';
import { landFor } from './config/places';
import { loadPictures } from './render/pictures';
import { loadModels } from './render/models';
import { GameEngine } from './core/GameEngine';
import { GameRenderer, NoWebGL2Error } from './render/GameRenderer';
import { errorLog } from './safety/ErrorLog';
import { SafeStorage } from './safety/SafeStorage';
import { cityForZone } from './services/cities';
import { t } from './ui/i18n';

declare global {
  interface Window {
    __nlAlive?: boolean;
    __nlFail(title: string, text: string, tips: string[]): void;
  }
}

window.__nlAlive = true;
errorLog.install(window);

const boot = document.getElementById('boot')!;
const bootText = document.getElementById('bootText')!;

/** Shows the stage, then lets the browser paint before the work blocks the main thread. */
const stage = async (label: string, progress: number, work: () => void | Promise<void>, limitMs = 4000): Promise<void> => {
  bootText.textContent = label;
  boot.style.setProperty('--p', String(progress));
  await new Promise((r) => setTimeout(r, 0));
  let timer = 0;
  const limit = new Promise<void>((r) => {
    timer = window.setTimeout(() => {
      errorLog.add('warn', `boot stage timed out: ${label}`);
      r();
    }, limitMs);
  });
  await Promise.race([work(), limit]);
  clearTimeout(timer);
};

const main = async (): Promise<void> => {
  const store = new SafeStorage(CONFIG.storageKey, () => window.localStorage);
  let engine: GameEngine | undefined;
  let late = false;

  const open = (): void => {
    if (!engine || engine.fsm.state !== 'BOOT') return;
    engine.start();
    boot.classList.add('gone');
    setTimeout(() => boot.remove(), 400);
  };
  /** Waited long enough. Low needs the least, and the real quality follows when the shaders are ready. */
  const openLate = (): void => {
    late = true;
    if (!engine || engine.fsm.state !== 'BOOT') return;
    errorLog.add('warn', 'boot watchdog opened the menu in Low quality');
    engine.configureQuality(true);
    open();
  };
  setTimeout(openLate, CONFIG.bootWatchdogMs);

  // Fetched while the shapes are built. The first real frame waits for them, but not for ever.
  const pictures = loadPictures(), cars = loadModels();
  let renderer!: GameRenderer;
  await stage(t('bootGpu'), 0.2, () => {
    renderer = new GameRenderer(document.getElementById('view') as HTMLCanvasElement);
  });
  // The country is known before any answer from the network: the last one, or the one of the time zone.
  const place = store.data.where.place ?? cityForZone(Intl.DateTimeFormat().resolvedOptions().timeZone, new Date().getTimezoneOffset());
  await stage(t('bootRoad'), 0.45, () => renderer.buildRoad(landFor(place.country, place)));
  await stage(t('bootFleet'), 0.7, () => renderer.buildFleet());
  const game = (engine = new GameEngine(renderer, store, document.getElementById('ui')!));
  game.configureQuality();
  if (__DEV_TOOLS__) {
    const { installDevTools } = await import('./dev/DevTools');
    installDevTools(game);
  }
  // The shaders of this quality first, so that leaving Low later costs nothing.
  renderer.prepare();
  // The time may have run out while there was nothing to open yet.
  if (late) openLate();
  await stage(t('bootShaders'), 0.92, async () => {
    for (const name of await pictures) errorLog.add('warn', `picture missing: ${name}`);
    const { models, missing } = await cars;
    for (const car of missing) errorLog.add('warn', `car keeps its simple shape: ${car}`);
    renderer.setModels(models, !game.busy);
    const refused = await renderer.warmUp(game.sim, () => !game.busy);
    for (const bad of refused) errorLog.add('error', `shader refused: ${bad}`);
    game.warm();
  });
  await stage(t('bootReady'), 1, () => undefined);
  open();
};

main().catch((e: unknown) => {
  errorLog.capture('boot', e);
  if (e instanceof NoWebGL2Error) {
    window.__nlFail(t('noGl'), t('noGlWhy'), [t('noGlTip1'), t('noGlTip2'), t('noGlTip3')]);
  } else {
    window.__nlFail(t('noStart'), t('noStartWhy'), [t('noStartTip1'), t('noStartTip2')]);
  }
});
