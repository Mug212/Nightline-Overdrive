import './ui/styles.css';
import { CONFIG } from './config/config';
import { GameEngine } from './core/GameEngine';
import { GameRenderer, NoWebGL2Error } from './render/GameRenderer';
import { errorLog } from './safety/ErrorLog';
import { SafeStorage } from './safety/SafeStorage';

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
  let forced = false;

  const open = (): void => {
    if (!engine || engine.fsm.state !== 'BOOT') return;
    engine.start();
    boot.classList.add('gone');
    setTimeout(() => boot.remove(), 400);
  };
  setTimeout(() => {
    if (!engine || engine.fsm.state !== 'BOOT') return;
    errorLog.add('warn', 'boot watchdog opened the menu in Low quality');
    forced = true;
    engine.configureQuality(true);
    open();
  }, CONFIG.bootWatchdogMs);

  let renderer!: GameRenderer;
  await stage('Checking GPU', 0.2, () => {
    renderer = new GameRenderer(document.getElementById('view') as HTMLCanvasElement);
  });
  await stage('Building highway', 0.45, () => renderer.buildRoad());
  await stage('Generating fleet', 0.7, () => renderer.buildFleet());
  engine = new GameEngine(renderer, store, document.getElementById('ui')!);
  engine.configureQuality();
  if (__DEV_TOOLS__) {
    const { installDevTools } = await import('./dev/DevTools');
    installDevTools(engine);
  }
  await stage('Warming up shaders', 0.92, () => renderer.warmUp(engine!.sim));
  await stage('Ready', 1, () => undefined);
  if (!forced) open();
};

main().catch((e: unknown) => {
  errorLog.capture('boot', e);
  if (e instanceof NoWebGL2Error) {
    window.__nlFail('This browser cannot draw the game', 'NIGHTLINE needs WebGL2, which is missing or switched off here.', [
      'Update your browser, or try Chrome, Edge, Firefox or Safari 15 and newer',
      'Turn on hardware acceleration in the browser settings',
      'Close other tabs that use 3D graphics, then try again',
    ]);
  } else {
    window.__nlFail('The game could not start', 'Something failed while loading. Trying again usually fixes it.', [
      'Reload the page',
      'Close other heavy tabs',
    ]);
  }
});
