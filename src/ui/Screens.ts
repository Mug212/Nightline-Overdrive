import type { RunSummary } from '../core/events';
import type { Garage } from '../services/Garage';
import type { Missions } from '../services/Missions';
import type { Pay } from '../sim/economy';
import type { DriveMode } from '../sim/types';
import { carName, type GarageActions, GaragePanel, price, type Tab } from './GaragePanel';
import { errorLog } from '../safety/ErrorLog';
import type { QualitySetting, SafeStorage, Settings, TouchScheme, ViewSetting } from '../safety/SafeStorage';
import { fmt, t, type TextKey } from './i18n';
import { icon, type IconName } from './icons';
import { missionRows } from './missionList';
import { WeatherPanel, type PlaceActions } from './WeatherPanel';

export interface ScreenActions extends PlaceActions {
  play(): void;
  resume(): void;
  menu(): void;
  contextTap(): void;
  settingsChanged(key: keyof Settings): void;
  enableTilt(): Promise<boolean>;
  calibrateTilt(): void;
  /** Any button was pressed. */
  tapped(): void;
  /** Ends the results, if they are up, so that the garage can open. */
  toGarage(): void;
  garage: GarageActions;
}

type ScreenName = 'menu' | 'pause' | 'results' | 'settings' | 'weather' | 'garage' | 'lost';

const MODES: readonly [DriveMode, IconName][] = [['auto', 'play'], ['pedal', 'gas'], ['gears', 'gearbox']];
const STEERS: readonly [TouchScheme, IconName][] = [['slide', 'thumb'], ['buttons', 'arrows'], ['tilt', 'tilt']];
const COUNT_UP_MS = 700;
/** Ignore taps that were really the last brake or steer input before the crash. */
const TAP_GUARD_MS = 350;

const link = (url: string, name: string): string => `<a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>`;

/** Everything that is not the HUD. Plain DOM, one element per screen, toggled with `hidden`. */
export class Screens {
  private els: Record<ScreenName, HTMLElement>;
  private shownAt = 0;
  private countRaf = 0;
  private returnTo: ScreenName = 'menu';
  private weather: WeatherPanel;
  private garage: GaragePanel;
  /** Pictures a second at a quality that is too much for this device, or 0 when all is well. */
  private slowFps = 0;

  constructor(
    private root: HTMLElement,
    private store: SafeStorage,
    private bay: Garage,
    private missions: Missions,
    private act: ScreenActions,
  ) {
    this.weather = new WeatherPanel(act);
    this.garage = new GaragePanel(bay, missions, act.garage);
    this.els = {
      menu: this.add(
        'menu',
        `<button class="chip" data-a="weather"></button>
         <h1 class="title">NIGHTLINE <br><i>//</i> OVERDRIVE</h1>
         <div class="best"></div>
         <div class="row"><button class="primary" data-a="play">${icon('play')}${t('play')}</button>
         <button class="toGarage" data-a="garage"><canvas aria-hidden="true"></canvas><span></span></button>
         <button class="toMissions" data-a="missions"></button>
         <button class="square" data-a="settings" aria-label="${t('settings')}">${icon('settings')}</button></div>
         <div class="speedBy"><h2>${t('drive_label')}</h2>
         <div class="modes" role="group" aria-label="${t('drive_label')}">${MODES.map(([m, i]) => `<button data-mode="${m}">${icon(i)}<span>${t(`drive_${m}`)}</span></button>`).join('')}</div>
         <div class="steerBy"><h2>${t('steer_label')}</h2>
         <div class="modes" role="group" aria-label="${t('steer_label')}">${STEERS.map(([m, i]) => `<button data-steer="${m}">${icon(i)}<span>${t(m)}</span></button>`).join('')}</div></div>
         <p class="hint" role="status"></p></div>
         <div class="today"><h2>${t('missionsToday')}</h2><ul class="missions"></ul></div>`,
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
         <div class="pay"><b></b><small></small></div>
         <ul class="missions"></ul>
         <div class="goal"><span></span><i><b></b></i></div>
         <div class="stack"><button class="primary" data-a="play">${t('driveAgain')}</button>
         <div class="two"><button data-a="garage">${icon('garage')}${t('garage')}</button><button data-a="menu">${icon('home')}${t('menu')}</button></div></div></div>`,
      ),
      settings: this.add('center', this.settingsHtml()),
      weather: this.add('center clearView', this.weather.html),
      garage: this.add('garage', this.garage.html),
      lost: this.add('center', `<div class="card lost" role="alert">${t('graphicsPaused')}</div>`),
    };
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.weather.attach(this.els.weather, this.els.menu.querySelector('.chip')!);
    this.garage.attach(this.els.garage);
    this.els.settings.addEventListener('change', (e) => void this.onSetting(e.target as HTMLInputElement));
    // Sliders are heard while they move, and saved when they are let go.
    this.els.settings.addEventListener('input', (e) => (e.target as HTMLInputElement).type === 'range' && this.slide(e.target as HTMLInputElement));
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
    const select = (key: keyof Settings, label: TextKey, opts: string[], prefix = ''): string =>
      `<label>${t(label)}<select data-s="${key}">${opts
        .map((o) => `<option value="${o}"${o === s[key] ? ' selected' : ''}>${t(`${prefix}${o}` as TextKey)}</option>`)
        .join('')}</select></label>`;
    const slider = (key: keyof Settings, label: TextKey): string =>
      `<label>${t(label)}<input type="range" min="0" max="1" step="0.05" data-s="${key}" value="${s[key]}"></label>`;
    const check = (key: keyof Settings, label: TextKey): string =>
      `<label>${t(label)}<input type="checkbox" data-s="${key}"${s[key] ? ' checked' : ''}></label>`;
    return `<div class="card settings" role="dialog" aria-label="${t('settings')}"><h2>${t('settings')}</h2>
      <div class="cols"><div>
      ${slider('volume', 'volume')}
      ${slider('engineVolume', 'engineVolume')}
      ${slider('effectsVolume', 'effectsVolume')}
      ${slider('musicVolume', 'musicVolume')}
      ${select('view', 'view', ['chase', 'hood', 'cockpit', 'heli'], 'view_')}
      ${select('side', 'side', ['auto', 'left', 'right'], 'side_')}
      </div><div>
      ${select('drive', 'drive_label', ['auto', 'pedal', 'gears'], 'drive_')}
      ${select('quality', 'quality', ['auto', 'low', 'medium', 'high'])}
      ${select('touch', 'steering', ['slide', 'buttons', 'tilt'])}
      <div class="field" data-tilt${s.touch === 'tilt' ? '' : ' hidden'}><span></span><button data-a="calibrate">${t('recentre')}</button></div>
      ${check('reducedMotion', 'reducedMotion')}
      ${check('calmLights', 'calmLights')}
      ${typeof navigator.vibrate === 'function' ? check('haptics', 'haptics') : ''}
      </div></div>
      <p class="msg" role="status"></p>
      <p class="fine">${t('dataCredits', { weather: link('https://open-meteo.com/', 'Open-Meteo.com'), lookup: link('https://www.bigdatacloud.com/', 'BigDataCloud') })}</p>
      <div class="foot"><button data-a="log">${t('copyLog')}</button><button data-a="close">${t('close')}</button></div></div>`;
  }

  /** Shows one screen, or none while driving. */
  show(name: ScreenName | null, tab: Tab = 'cars'): void {
    if (name !== 'garage') this.garage.leave();
    for (const k in this.els) this.els[k as ScreenName].hidden = k !== name;
    cancelAnimationFrame(this.countRaf);
    this.shownAt = performance.now();
    if (name === 'menu') this.refreshMenu();
    if (name === 'settings') this.refreshSettings();
    if (name === 'weather') this.weather.reset();
    if (name === 'garage') this.garage.enter(tab);
    if (name) this.els[name].querySelector<HTMLElement>('.primary, [data-a="close"]')?.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur?.();
  }

  get current(): ScreenName | null {
    for (const k in this.els) if (!this.els[k as ScreenName].hidden) return k as ScreenName;
    return null;
  }

  /** A panel with its own controls is open, so keys and pads must not start or resume a run. */
  get panel(): boolean {
    return this.current === 'settings' || this.current === 'weather' || this.current === 'garage';
  }

  /** Closes an open panel. Returns true when it did something. */
  back(): boolean {
    if (!this.panel) return false;
    this.show(this.returnTo);
    return true;
  }

  get tapReady(): boolean {
    return performance.now() - this.shownAt > TAP_GUARD_MS;
  }

  lostMessage(stuck: boolean): void {
    this.els.lost.firstElementChild!.textContent = t(stuck ? 'graphicsStuck' : 'graphicsPaused');
  }

  results(r: RunSummary, previousBest: number, pay: Pay, missionPay: number): void {
    const el = this.els.results;
    const set = (k: string, v: string): void => void (el.querySelector(`[data-r="${k}"]`)!.textContent = v);
    set('distance', `${(r.distance / 1000).toFixed(2)} ${t('km')}`);
    set('top', `${Math.round(r.topKmh)} ${t('kmh')}`);
    set('near', String(r.nearMisses));
    set('combo', `x${r.bestCombo}`);
    const note = el.querySelector('.note')!;
    const isBest = r.score > previousBest;
    note.classList.toggle('best', isBest);
    note.textContent = isBest ? t('newBest') : r.score >= previousBest ? t('sameBest') : t('toBest', { n: fmt(previousBest - r.score) });
    this.earned(pay, missionPay);
    el.querySelector('.missions')!.innerHTML = missionRows(this.missions);
    const total = pay.total + missionPay;
    this.show('results');
    const big = el.querySelector('.big')!;
    const sum = el.querySelector('.pay b')!;
    const t0 = performance.now();
    const tick = (now: number): void => {
      const k = Math.min(1, Math.max(0, (now - t0) / COUNT_UP_MS));
      const up = 1 - Math.pow(1 - k, 3);
      big.textContent = fmt(r.score * up);
      sum.innerHTML = `+${price(total * up)}`;
      if (k < 1) this.countRaf = requestAnimationFrame(tick);
    };
    tick(t0);
  }

  /** What the run paid, for what, and how far it is to the next car. */
  private earned(pay: Pay, missionPay: number): void {
    const el = this.els.results;
    const parts: [n: number, text: TextKey][] = [[pay.distance, 'earnedDistance'], [pay.near, 'earnedNear'], [pay.insane, 'earnedInsane'], [pay.overdrive, 'earnedOver'], [pay.named, 'earnedNamed'], [pay.pieces, 'earnedPieces'], [missionPay, 'earnedMissions']];
    el.querySelector('.pay small')!.textContent = parts.filter(([n]) => n > 0).map(([n, k]) => t(k, { n: fmt(n) })).join(', ');
    const goal = this.bay.goal(), box = el.querySelector<HTMLElement>('.goal')!;
    box.hidden = !goal;
    if (!goal) return;
    const ready = goal.missing === 0;
    box.classList.toggle('ready', ready);
    box.querySelector('span')!.innerHTML = ready
      ? t('canBuy', { name: carName(goal.car) })
      : `${carName(goal.car)} <em>${t('goal', { have: fmt(goal.price - goal.missing), price: fmt(goal.price) })}</em>`;
    box.querySelector<HTMLElement>('i b')!.style.transform = `scaleX(${(1 - goal.missing / goal.price).toFixed(4)})`;
  }

  private refreshMenu(): void {
    const go = this.els.menu.querySelector('.toGarage')!, ready = this.bay.goal()?.missing === 0;
    go.querySelector('span')!.innerHTML = `${t('garage')}${price(this.bay.own.credits)}`;
    // Only the player's own words and numbers decide whether the picture has to be taken again.
    const car = this.bay.own.car, look = JSON.stringify([car, this.bay.look]);
    const photo = go.querySelector('canvas')!;
    if (photo.dataset.of !== look) {
      photo.dataset.of = look;
      this.act.garage.photo(car, this.bay.look, photo);
    }
    go.classList.toggle('ready', ready);
    if (ready) go.setAttribute('aria-description', t('canBuy', { name: carName(this.bay.goal()!.car) }));
    else go.removeAttribute('aria-description');
    const best = this.els.menu.querySelector('.best')!;
    best.innerHTML = this.store.data.best > 0 ? `${t('best')} <b>${fmt(this.store.data.best)}</b>` : '';
    this.missions.refresh();
    this.els.menu.querySelector('.missions')!.innerHTML = missionRows(this.missions);
    const { paid } = this.missions.own;
    this.els.menu.querySelector('.toMissions')!.innerHTML = `${icon('flag')}<span>${t('missions')}<small>${paid.filter(Boolean).length} / ${paid.length}</small></span>`;
    this.refreshMode();
  }

  private refreshMode(): void {
    const { drive, touch } = this.store.data.settings;
    for (const b of this.els.menu.querySelectorAll<HTMLElement>('[data-steer]')) b.setAttribute('aria-pressed', String(b.dataset.steer === touch));
    for (const b of this.els.menu.querySelectorAll<HTMLElement>('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === drive));
    const coarse = matchMedia('(pointer: coarse)').matches;
    this.els.menu.querySelector('.hint')!.textContent = coarse ? `${t(`steerBy_${touch}`)} ${t(`hintTouch_${drive}`)}` : t(`hintKeys_${drive}`);
  }

  /** The city or its weather changed. */
  refreshPlace(): void {
    this.weather.refresh();
  }

  /** The camera can be changed with a key while driving, and the save may have been refused. */
  private refreshSettings(): void {
    const s = this.store.data.settings;
    this.els.settings.querySelector<HTMLElement>('[data-tilt]')!.hidden = s.touch !== 'tilt';
    for (const key of ['view', 'drive', 'touch'] as const) this.els.settings.querySelector<HTMLSelectElement>(`[data-s="${key}"]`)!.value = s[key];
    this.message(!this.store.persistent ? t('storageOff') : this.slowFps ? t('tooHeavy', { n: this.slowFps }) : '');
  }

  /** The engine timed a scene at the chosen quality. Zero means the device keeps up. */
  heavy(fps: number): void {
    if (fps === this.slowFps) return;
    this.slowFps = fps;
    if (this.current === 'settings') this.refreshSettings();
  }

  private message(text: string): void {
    this.els.settings.querySelector('.msg')!.textContent = text;
  }

  private onClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    const a = target.closest<HTMLElement>('[data-a]')?.dataset.a;
    const mode = target.closest<HTMLElement>('[data-mode]')?.dataset.mode as DriveMode | undefined;
    const steer = target.closest<HTMLElement>('[data-steer]')?.dataset.steer as TouchScheme | undefined;
    if (a || mode || steer) this.act.tapped();
    if (steer) return void this.steerBy(steer);
    if (mode) {
      this.store.data.settings.drive = mode;
      this.store.save();
      this.act.settingsChanged('drive');
      return this.refreshMode();
    }
    if (a === 'play') {
      // The results button accepts a click at once from keyboard focus, but not from a stray tap.
      if (this.current !== 'results' || e.detail === 0 || this.tapReady) {
        // The road has to be open again before the run is set up.
        this.garage.leave();
        this.act.play();
      }
    } else if (a === 'resume') this.act.resume();
    else if (a === 'menu') this.act.menu();
    else if (a === 'garage') {
      this.act.toGarage();
      this.returnTo = 'menu';
      this.show(a);
    } else if (a === 'missions') {
      this.returnTo = 'menu';
      this.show('garage', a);
    } else if (a === 'settings' || a === 'weather') {
      this.returnTo = this.current === 'pause' ? 'pause' : 'menu';
      this.show(a);
    } else if (a === 'close') this.back();
    else if (a === 'calibrate') {
      this.act.calibrateTilt();
      this.message(t('recentred'));
    } else if (a === 'log') void this.copyLog();
    else if (this.els.lost.contains(target)) this.act.contextTap();
    else if (this.els.results.contains(target) && this.tapReady) this.act.play();
  }

  /** Tilt needs the phone's consent, which it only gives in answer to a tap like this one. */
  private async steerBy(scheme: TouchScheme): Promise<void> {
    const hint = this.els.menu.querySelector('.hint')!, s = this.store.data.settings;
    let refused = false;
    if (scheme === 'tilt') {
      hint.textContent = t('tiltAsking');
      refused = !(await this.act.enableTilt());
    }
    s.touch = refused ? 'slide' : scheme;
    this.store.save();
    this.act.settingsChanged('touch');
    this.refreshMode();
    if (refused) hint.textContent = t('tiltOff');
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

  private slide(input: HTMLInputElement): void {
    const key = input.dataset.s as 'volume' | 'engineVolume' | 'effectsVolume' | 'musicVolume';
    this.store.data.settings[key] = Number(input.value);
    this.act.settingsChanged(key);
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
    else if (key === 'view') s.view = input.value as ViewSetting;
    else if (key === 'drive') s.drive = input.value as DriveMode;
    else if (key === 'side') s.side = input.value as Settings['side'];
    else if (input.type === 'range') return this.store.save();
    else (s as unknown as Record<string, unknown>)[key] = (input as HTMLInputElement).checked;
    this.store.save();
    this.act.settingsChanged(key);
  }
}
