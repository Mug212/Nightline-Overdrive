import { CHOICES, PRESETS, type WeatherChoice, type WeatherKind } from '../config/weather';
import type { City } from '../services/cities';
import type { Badge } from '../services/WeatherSync';
import { t } from './i18n';
import { icon, skyIcon, type IconName } from './icons';

/** What the menu shows about the world outside. */
export interface PlaceInfo {
  city: string;
  /** The same name in the script of the country, or nothing. */
  local: string;
  badge: Badge;
  /** Empty when nobody knows. */
  temp: string;
  kind: WeatherKind;
  sunDeg: number;
  /** A real report is behind the sky. */
  live: boolean;
  busy: boolean;
  choice: WeatherChoice;
}

export interface PlaceActions {
  place(): PlaceInfo;
  setSky(choice: WeatherChoice): void;
  useGps(): Promise<boolean>;
  useAuto(): void;
  useCity(city: City): void;
  /** Bundled table: instant, works offline. */
  search(query: string): City[];
  /** Smaller towns, over the network. Empty when that is not possible. */
  searchOnline(query: string): Promise<City[]>;
}

/** Places worth a drive, one tap away. All of them are in the bundled table. */
export const ROADS = ['Srinagar', 'Gulmarg', 'Pahalgam', 'Sonamarg', 'Manali', 'Mumbai', 'Delhi'] as const;

const presetIcon = (c: WeatherChoice): IconName => (c === 'live' ? 'pin' : skyIcon(PRESETS[c].kind, PRESETS[c].sunDeg));

/** The weather chip on the menu, and the panel behind it. */
export class WeatherPanel {
  readonly html: string;
  private card!: HTMLElement;
  private chip!: HTMLElement;
  private results: City[] = [];
  private ticket = 0;
  private timer = 0;

  constructor(private act: PlaceActions) {
    this.html = `<div class="card weatherCard" role="dialog" aria-label="${t('weather')}">
      <div class="now"></div>
      <div class="skies" role="group" aria-label="${t('weather')}">${CHOICES.map((c) => `<button data-sky="${c}">${icon(presetIcon(c))}<span>${t(`sky_${c}`)}</span></button>`).join('')}</div>
      <label class="find">${icon('search')}<input type="text" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="words" spellcheck="false" maxlength="40" placeholder="${t('searchCity')}" aria-label="${t('searchCity')}"></label>
      <div class="found" hidden></div>
      <div class="roads" role="group" aria-label="${t('famousRoads')}"><small>${t('famousRoads')}</small>${ROADS.map((r) => `<button data-road="${r}">${r}</button>`).join('')}</div>
      <div class="two"><button data-w="gps">${icon('pin')}${t('useGps')}</button><button data-w="auto">${t('findAuto')}</button></div>
      <p class="msg" role="status"></p>
      <p class="fine">${t('privacy')}</p>
      <button data-a="close">${t('close')}</button></div>`;
  }

  attach(card: HTMLElement, chip: HTMLElement): void {
    this.card = card;
    this.chip = chip;
    card.addEventListener('click', (e) => void this.onClick(e));
    const input = card.querySelector('input')!;
    input.addEventListener('input', () => this.onType(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !this.results[0]) return;
      e.preventDefault();
      this.pick(0);
    });
    this.refresh();
  }

  /** The city, the report or the chosen sky changed. */
  refresh(): void {
    const p = this.act.place();
    const forced = p.choice !== 'live';
    const status = forced ? t(`sky_${p.choice}`) : p.live ? t(p.kind) : t(p.busy ? 'skyChecking' : 'skyNoReport');
    const pic = icon(skyIcon(p.kind, p.sunDeg));
    const temp = forced ? '' : p.temp;
    // The name as it stands on the signs there, where that is another script.
    const city = p.local && p.local !== p.city ? `${p.city}  ${p.local}` : p.city;
    // Names come from a web service. They are placed as text, never as markup.
    const put = (root: HTMLElement, html: string, texts: string[]): void => {
      root.innerHTML = html;
      root.querySelectorAll('[data-t]').forEach((el, i) => (el.textContent = texts[i] ?? ''));
    };
    put(this.chip, `${pic}${temp ? '<b data-t></b>' : ''}<span><strong data-t></strong><small data-t></small></span>`, [...(temp ? [temp] : []), city, forced ? status : p.live ? t(`badge_${p.badge}`) : t(p.busy ? 'skyChecking' : 'skyOffline')]);
    this.chip.setAttribute('aria-label', `${t('weather')}: ${[p.city, temp, status].filter(Boolean).join(', ')}`);
    put(
      this.card.querySelector('.now')!,
      `${pic}${temp ? '<b data-t></b>' : ''}<span><strong data-t></strong><small data-t></small></span>`,
      [...(temp ? [temp] : []), city, `${status}${forced ? '' : `. ${cap(t(`from_${p.badge}`))}`}`],
    );
    for (const b of this.card.querySelectorAll<HTMLElement>('[data-sky]')) b.setAttribute('aria-pressed', String(b.dataset.sky === p.choice));
    this.card.querySelector<HTMLElement>('[data-w="auto"]')!.hidden = p.badge === 'approx' || p.badge === 'ip';
  }

  /** Leaves nothing behind for the next visit. */
  reset(): void {
    this.say('');
    this.list([]);
    this.card.querySelector('input')!.value = '';
  }

  private say(text: string): void {
    this.card.querySelector('.msg')!.textContent = text;
  }

  private onType(raw: string): void {
    const q = raw.trim();
    const mine = ++this.ticket;
    clearTimeout(this.timer);
    const near = q ? this.act.search(q) : [];
    this.list(near);
    this.say('');
    if (q.length < 3 || near.length >= 4) {
      if (q.length >= 3 && !near.length) this.say(t('noCity'));
      return;
    }
    // Wait for a pause in the typing, so one search is one request.
    this.timer = window.setTimeout(() => {
      void this.act.searchOnline(q).then((more) => {
        if (mine !== this.ticket) return;
        const all = [...near, ...more.filter((m) => !near.some((n) => Math.abs(n.lat - m.lat) < 0.3 && Math.abs(n.lon - m.lon) < 0.3))].slice(0, 6);
        this.list(all);
        if (!all.length) this.say(t('noCity'));
      });
    }, 350);
  }

  private list(cities: City[]): void {
    this.results = cities;
    const box = this.card.querySelector<HTMLElement>('.found')!;
    box.hidden = !cities.length;
    box.replaceChildren(
      ...cities.map((c, i) => {
        const b = document.createElement('button');
        b.dataset.city = String(i);
        const code = document.createElement('small');
        code.textContent = c.country;
        b.append(c.name, code);
        return b;
      }),
    );
  }

  private pick(i: number): void {
    const c = this.results[i];
    if (!c) return;
    this.reset();
    this.card.querySelector('input')!.blur();
    this.act.useCity(c);
  }

  private async onClick(e: MouseEvent): Promise<void> {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.sky) this.act.setSky(b.dataset.sky as WeatherChoice);
    else if (b.dataset.road) {
      const city = this.act.search(b.dataset.road)[0];
      if (city) this.act.useCity(city);
    } else if (b.dataset.city) this.pick(Number(b.dataset.city));
    else if (b.dataset.w === 'auto') this.act.useAuto();
    else if (b.dataset.w === 'gps') {
      b.disabled = true;
      this.say(t('gpsAsking'));
      const ok = await this.act.useGps();
      b.disabled = false;
      this.say(ok ? '' : t('gpsDenied'));
    }
  }
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
