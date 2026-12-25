import type { RunSummary } from '../core/events';
import { errorLog } from '../safety/ErrorLog';
import type { QualitySetting, SafeStorage, Settings, TouchScheme } from '../safety/SafeStorage';
import { fmt, t, type TextKey } from './i18n';
import { icon } from './icons';

export interface ScreenActions {
  play(): void;
  resume(): void;
  menu(): void;
  contextTap(): void;
  settingsChanged(key: keyof Settings): void;
  enableTilt(): Promise<boolean>;
  calibrateTilt(): void;
}

type ScreenName = 'menu' | 'pause' | 'results' | 'settings' | 'lost';

const COUNT_UP_MS = 700;
/** Ignore taps that were really the last brake or steer input before the crash. */
const TAP_GUARD_MS = 350;

/** Everything that is not the HUD. Plain DOM, one element per screen, toggled with `hidden`. */
export class Screens {
  private els: Record<ScreenName, HTMLElement>;
  private shownAt = 0;
  private countRaf = 0;
  private returnTo: ScreenName = 'menu';

  constructor(
    private root: HTMLElement,
    private store: SafeStorage,
    private act: ScreenActions,
  ) {
    this.els = {
      menu: this.add(
        'menu',
        `<h1 class="title">NIGHTLINE<br><i>//</i> OVERDRIVE</h1>
         <div class="best"></div>
         <div class="row"><button class="primary" data-a="play">${icon('play')}${t('play')}</button>
         <button class="square" data-a="settings" aria-label="${t('settings')}">${icon('settings')}</button></div>
         <p class="hint"></p>`,
      ),
      pause: this.add(
        'center',
        `<div class="card stack" role="dialog" aria-label="${t('paused')}"><h2>${t('paused')}</h2>
         <button class="primary" data-a="resume">${t('resume')}</button>
         <div class="two"><button data-a="settings">${icon('settings')}${t('settings')}</button>
         <button data-a="menu">${icon('home')}${t('menu')}</button></div></div>`,
      ),
      results: this.add(
        'results',
        `<div class="inner"><div><div class="big">0</div><div class="note"></div></div>
         <dl><div><dt>${t('distance')}</dt><dd data-r="distance"></dd></div>
         <div><dt>${t('topSpeed')}</dt><dd data-r="top"></dd></div>
         <div><dt>${t('nearMisses')}</dt><dd data-r="near"></dd></div>
         <div><dt>${t('bestCombo')}</dt><dd data-r="combo"></dd></div></dl>
         <div class="stack"><button class="primary" data-a="play">${t('driveAgain')}</button>
         <button data-a="menu">${icon('home')}${t('menu')}</button></div></div>`,
      ),
      settings: this.add('center', this.settingsHtml()),
      lost: this.add('center', `<div class="card lost" role="alert">${t('graphicsPaused')}</div>`),
    };
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.els.settings.addEventListener('change', (e) => void this.onSetting(e.target as HTMLInputElement));
  }

  private add(cls: string, html: string): HTMLElement {
    const el = document.createElement('section');
    el.className = `screen ${cls}`;
    el.hidden = true;
    el.innerHTML = html;
    this.root.appendChild(el);
    return el;
  }

  private settingsHtml(): string {
    const s = this.store.data.settings;
    const select = (key: string, label: TextKey, opts: TextKey[], value: string): string =>
      `<label>${t(label)}<select data-s="${key}">${opts
        .map((o) => `<option value="${o}"${o === value ? ' selected' : ''}>${t(o)}</option>`)
        .join('')}</select></label>`;
    const check = (key: keyof Settings, label: TextKey): string =>
      `<label>${t(label)}<input type="checkbox" data-s="${key}"${s[key] ? ' checked' : ''}></label>`;
    return `<div class="card settings" role="dialog" aria-label="${t('settings')}"><h2>${t('settings')}</h2>
      ${select('touch', 'steering', ['slide', 'buttons', 'tilt'], s.touch)}
      <div class="field" data-tilt hidden><span></span><button data-a="calibrate">${t('recentre')}</button></div>
      ${check('autoThrottle', 'autoThrottle')}
      ${select('quality', 'quality', ['auto', 'low', 'medium', 'high'], s.quality)}
      ${check('reducedMotion', 'reducedMotion')}
      ${typeof navigator.vibrate === 'function' ? check('haptics', 'haptics') : ''}
      <p class="msg" role="status"></p>
      <div class="foot"><button data-a="log">${t('copyLog')}</button><button data-a="close">${t('close')}</button></div></div>`;
  }

  /** Shows one screen, or none while driving. */
  show(name: ScreenName | null): void {
    for (const k in this.els) this.els[k as ScreenName].hidden = k !== name;
    cancelAnimationFrame(this.countRaf);
    this.shownAt = performance.now();
    if (name === 'menu') this.refreshMenu();
    if (name === 'settings') this.message(this.store.persistent ? '' : t('storageOff'));
    if (name) this.els[name].querySelector<HTMLElement>('.primary, [data-a="close"]')?.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur?.();
  }

  get current(): ScreenName | null {
    for (const k in this.els) if (!this.els[k as ScreenName].hidden) return k as ScreenName;
    return null;
  }

  /** Closes settings if it is open. Returns true when it did something. */
  back(): boolean {
    if (this.current !== 'settings') return false;
    this.show(this.returnTo);
    return true;
  }

  get tapReady(): boolean {
    return performance.now() - this.shownAt > TAP_GUARD_MS;
  }

  lostMessage(stuck: boolean): void {
    this.els.lost.firstElementChild!.textContent = t(stuck ? 'graphicsStuck' : 'graphicsPaused');
  }

  results(r: RunSummary, previousBest: number): void {
    const el = this.els.results;
    const set = (k: string, v: string): void => void (el.querySelector(`[data-r="${k}"]`)!.textContent = v);
    set('distance', `${(r.distance / 1000).toFixed(2)} ${t('km')}`);
    set('top', `${Math.round(r.topKmh)} ${t('kmh')}`);
    set('near', String(r.nearMisses));
    set('combo', `x${r.bestCombo}`);
    const note = el.querySelector('.note')!;
    const isBest = r.score > previousBest;
    note.classList.toggle('best', isBest);
    note.textContent = isBest ? t('newBest') : t('toBest', { n: fmt(previousBest - r.score) });
    this.show('results');
    const big = el.querySelector('.big')!;
    const t0 = performance.now();
    const tick = (now: number): void => {
      const k = Math.min(1, Math.max(0, (now - t0) / COUNT_UP_MS));
      big.textContent = fmt(r.score * (1 - Math.pow(1 - k, 3)));
      if (k < 1) this.countRaf = requestAnimationFrame(tick);
    };
    tick(t0);
  }

  private refreshMenu(): void {
    const best = this.els.menu.querySelector('.best')!;
    best.innerHTML = this.store.data.best > 0 ? `${t('best')} <b>${fmt(this.store.data.best)}</b>` : '';
    const coarse = matchMedia('(pointer: coarse)').matches;
    this.els.menu.querySelector('.hint')!.textContent = t(coarse ? 'hintTouch' : 'hintKeys');
  }

  private message(text: string): void {
    this.els.settings.querySelector('.msg')!.textContent = text;
  }

  private onClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    const a = target.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'play') {
      // The results button accepts a click at once from keyboard focus, but not from a stray tap.
      if (this.current !== 'results' || e.detail === 0 || this.tapReady) this.act.play();
    } else if (a === 'resume') this.act.resume();
    else if (a === 'menu') this.act.menu();
    else if (a === 'settings') {
      this.returnTo = this.current === 'pause' ? 'pause' : 'menu';
      this.show('settings');
    } else if (a === 'close') this.back();
    else if (a === 'calibrate') {
      this.act.calibrateTilt();
      this.message(t('recentred'));
    } else if (a === 'log') void this.copyLog();
    else if (this.els.lost.contains(target)) this.act.contextTap();
    else if (this.els.results.contains(target) && this.tapReady) this.act.play();
  }

  private async copyLog(): Promise<void> {
    const text = errorLog.toText();
    if (!text) return this.message(t('logEmpty'));
    try {
      await navigator.clipboard.writeText(text);
      this.message(t('copied'));
    } catch {
      this.message(t('copyFailed'));
    }
  }

  private async onSetting(input: HTMLInputElement | HTMLSelectElement): Promise<void> {
    const key = input.dataset.s as keyof Settings | undefined;
    if (!key) return;
    const s = this.store.data.settings;
    this.message('');
    if (key === 'touch') {
      let scheme = input.value as TouchScheme;
      if (scheme === 'tilt' && !(await this.act.enableTilt())) {
        scheme = 'slide';
        input.value = scheme;
        this.message(t('tiltDenied'));
      }
      s.touch = scheme;
      this.els.settings.querySelector<HTMLElement>('[data-tilt]')!.hidden = scheme !== 'tilt';
    } else if (key === 'quality') s.quality = input.value as QualitySetting;
    else s[key] = (input as HTMLInputElement).checked;
    this.store.save();
    this.act.settingsChanged(key);
  }
}
