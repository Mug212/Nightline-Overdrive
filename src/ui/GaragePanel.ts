import { cleanPlate, FACTORY, type FinishOption, type FlameOption, type GlowOption, type Look, option, type PaintOption, PLATE_MAX, PLATE_PRICE, type RimOption, STYLE, type StyleKind } from '../config/style';
import { CAR_IDS, CARS, type CarId, type CarStats } from '../config/vehicles';
import { clamp } from '../core/math';
import type { Garage } from '../services/Garage';
import type { Missions } from '../services/Missions';
import { fmt, t, type TextKey } from './i18n';
import { icon } from './icons';
import { missionRows } from './missionList';

export interface GarageActions {
  /** Opens or closes the closed-off road where the car stands. */
  showroom(on: boolean): void;
  /** Takes a picture of a car for a button. It appears a moment later. */
  photo(car: CarId, look: Look, into: HTMLCanvasElement): void;
  /** Puts a car and a look on show, owned or not. */
  show(car: CarId, look: Look): void;
  /** Turns the car toward the viewer: 0 shows the tail, half a turn the nose. */
  face(angle: number): void;
  /** The player drags the picture. In fractions of the screen. */
  spin(x: number, y: number): void;
  /** Lights the exhaust for a moment. */
  flames(): void;
  /** The part of the screen the car has to itself, 0 to 1: left, top, right, bottom. */
  frame(x0: number, y0: number, x1: number, y1: number): void;
  /** Something was bought. */
  bought(big: boolean): void;
  /** Another engine to be heard. */
  engine(car: CarId): void;
}

export type Tab = 'cars' | 'style' | 'missions';
type Wish = { kind: 'car'; id: CarId } | { kind: StyleKind; id: string } | { kind: 'plate' };

/** Each value tells more is better, so the bars can be compared at a glance. */
const STATS: [name: TextKey, of: (s: CarStats) => number][] = [
  ['statTop', (s) => s.top], ['statAccel', (s) => s.accel], ['statGrip', (s) => s.lateral / s.response ** 0.5 / s.slide ** 0.3],
  ['statBrakes', (s) => s.brake], ['statDraft', (s) => s.draft], ['statTank', (s) => s.tank], ['statTough', (s) => s.tough],
];
const RANGE = STATS.map(([, of]) => {
  const all = CAR_IDS.map((id) => of(CARS[id].stats));
  return [Math.min(...all), Math.max(...all)] as const;
});
const share = (id: CarId, i: number): number => {
  const [lo, hi] = RANGE[i]!;
  return 0.22 + (0.78 * (STATS[i]![1](CARS[id].stats) - lo)) / (hi - lo);
};

const KINDS: [kind: StyleKind, title: TextKey][] = [['paint', 'paint'], ['finish', 'finish'], ['rims', 'rims'], ['glow', 'glow'], ['flame', 'flame']];
/** Which side of the car shows this best. */
const FACE: Record<StyleKind | 'car' | 'plate', number> = { car: 2.45, paint: 2.45, finish: 2.2, rims: 1.72, glow: 0.8, flame: 0.42, plate: 0.2 };

/** A wheel as small as a button, drawn from the same numbers as the real one. */
const wheel = (r: RimOption): string => {
  let d = '';
  for (let i = 0; i < r.spokes; i++) {
    for (const off of r.twin ? [-0.13, 0.13] : [0]) {
      const a = (i / r.spokes) * 6.2832, b = a + off * 1.6;
      d += `M${(16 + Math.sin(a + off) * 3).toFixed(1)} ${(16 - Math.cos(a + off) * 3).toFixed(1)}L${(16 + Math.sin(b) * 11).toFixed(1)} ${(16 - Math.cos(b) * 11).toFixed(1)}`;
    }
  }
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14.4" fill="#0b0d11" stroke="#2a3445" stroke-width="1"/><circle cx="16" cy="16" r="11" fill="${parseInt(r.color.slice(1, 3), 16) < 60 ? '#8a94a3' : '#1a2230'}" stroke="${r.color}" stroke-width="2"/><path d="${d}" stroke="${r.color}" stroke-width="${r.spokes < 5 ? 2.8 : 1.9}" stroke-linecap="round"/><circle cx="16" cy="16" r="2.6" fill="${r.color}"/></svg>`;
};

const chip = (kind: StyleKind, o: PaintOption | FinishOption | RimOption | GlowOption | FlameOption): string => {
  if (kind === 'rims') return wheel(o as RimOption);
  if (kind === 'finish') return `<i class="dot ${o.id}"></i>`;
  const { css, id } = o as PaintOption;
  return `<i class="dot ${kind === 'paint' ? 'metallic' : id === 'none' ? 'none' : 'lit'}" style="--c:${css}"></i>`;
};

export const price = (n: number): string => `<span class="price">${icon('credits')}${fmt(n)}</span>`;
export const styleName = (kind: StyleKind, id: string): string => t(`${kind}_${id}` as TextKey);
export const carName = (id: CarId): string => t(`car_${id}`);

/** Cars and looks. Everything can be tried on. Only what is bought stays. */
export class GaragePanel {
  readonly html: string;
  private el!: HTMLElement;
  private tab: Tab = 'cars';
  private car: CarId = 'coupe';
  private look: Look = { ...FACTORY.coupe };
  private wish: Wish | null = null;
  private open = false;
  private said = '';
  private typing = 0;

  constructor(
    private garage: Garage,
    private missions: Missions,
    private act: GarageActions,
  ) {
    const cars = CAR_IDS.map((id) => `<button data-car="${id}"><canvas aria-hidden="true"></canvas><strong>${carName(id)}</strong><small></small></button>`).join('');
    const stats = STATS.map(([name]) => `<div class="stat" role="img"><span>${t(name)}</span><i><b></b><u></u></i></div>`).join('');
    const styles = KINDS.map(
      ([kind, title]) => `<section><h3>${t(title)}<em data-name="${kind}"></em></h3><div class="options ${kind}" role="group" aria-label="${t(title)}">${STYLE[kind]
        .map((o) => `<button data-kind="${kind}" data-id="${o.id}">${chip(kind, o)}<small></small></button>`)
        .join('')}</div></section>`,
    ).join('');
    this.html = `<div class="shown"><h2></h2><p></p></div><div class="stats wideStats">${stats}</div>
      <div class="bay" role="dialog" aria-label="${t('garage')}">
      <header><button class="square" data-a="close" aria-label="${t('back')}">${icon('back')}</button><h2>${t('garage')}</h2><span class="wallet" role="status"></span></header>
      <div class="tabs" role="tablist"><button role="tab" data-tab="cars">${t('cars')}</button><button role="tab" data-tab="style">${t('style')}</button><button role="tab" data-tab="missions">${t('missions')}</button></div>
      <div class="body"><div data-page="cars"><div class="fleet">${cars}</div><div class="stats">${stats}</div><p class="fine">${t('statsNote')}</p></div>
      <div data-page="style">${styles}
        <section><h3>${t('plate')}</h3><input class="plateIn" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" maxlength="${PLATE_MAX}" aria-label="${t('plate')}"></section></div>
      <div data-page="missions"><ul class="missions"></ul><p class="fine">${t('missionsNote')}</p></div></div>
      <footer><p class="say" role="status"></p><button class="primary" data-go></button></footer></div>`;
  }

  attach(el: HTMLElement): void {
    this.el = el;
    el.addEventListener('click', (e) => this.onClick(e));
    const plate = el.querySelector<HTMLInputElement>('.plateIn')!;
    plate.addEventListener('input', () => {
      const text = cleanPlate(plate.value);
      if (text !== plate.value) plate.value = text;
      clearTimeout(this.typing);
      // The letters are part of the body, so wait until the typing stops for a moment.
      this.typing = window.setTimeout(() => this.tryPlate(text), 220);
    });
    plate.addEventListener('focus', () => this.act.face(FACE.plate));
    plate.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      clearTimeout(this.typing);
      this.tryPlate(cleanPlate(plate.value));
      plate.blur();
    });
    this.drag(el);
    el.addEventListener('keydown', (e) => {
      if (e.target === plate || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      this.act.spin(e.key === 'ArrowLeft' ? -0.06 : 0.06, 0);
    });
    window.addEventListener('resize', () => this.open && this.measure());
  }

  private drag(el: HTMLElement): void {
    let id = -1, x = 0, y = 0;
    el.addEventListener('pointerdown', (e) => {
      if (id !== -1 || (e.target as HTMLElement).closest('.bay')) return;
      [id, x, y] = [e.pointerId, e.clientX, e.clientY];
      el.setPointerCapture(id);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const size = Math.min(innerWidth, innerHeight * 1.4);
      this.act.spin((e.clientX - x) / size, (e.clientY - y) / size);
      [x, y] = [e.clientX, e.clientY];
    });
    const end = (e: PointerEvent): void => void (e.pointerId === id && (id = -1));
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  enter(tab: Tab = 'cars'): void {
    this.open = true;
    this.said = '';
    this.act.showroom(true);
    this.setTab(tab);
    this.measure();
    this.act.face(FACE.car);
  }

  /** Takes off everything that was only tried on. */
  leave(): void {
    if (!this.open) return;
    this.open = false;
    clearTimeout(this.typing);
    this.wear();
    this.act.showroom(false);
  }

  private measure(): void {
    const r = this.el.querySelector('.bay')!.getBoundingClientRect();
    const w = innerWidth || 1, h = innerHeight || 1;
    if (r.width > w * 0.8) this.act.frame(0, 0.04, 1, r.top / h);
    // The strip with the numbers lies along the bottom.
    else this.act.frame(r.right / w, 0, 1, (this.el.querySelector('.wideStats')!.getBoundingClientRect().top || h) / h);
  }

  /** Back to the car and the look the player really has. */
  private wear(): void {
    const { own } = this.garage;
    if (this.car !== own.car) this.act.engine(own.car);
    this.car = own.car;
    this.look = { ...own.looks[own.car] };
    this.wish = null;
    this.act.show(this.car, this.look);
  }

  private setTab(tab: Tab): void {
    this.tab = tab;
    this.wear();
    for (const p of this.el.querySelectorAll<HTMLElement>('[data-page]')) p.hidden = p.dataset.page !== tab;
    this.el.querySelector('.body')!.scrollTop = 0;
    this.el.querySelector<HTMLInputElement>('.plateIn')!.value = this.look.plate;
    this.refresh();
  }

  private onClick(e: MouseEvent): void {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const { tab, car, kind, id } = b.dataset;
    if (tab) {
      this.said = '';
      this.setTab(tab as Tab);
    } else if (car) this.tryCar(car as CarId);
    else if (kind) this.tryStyle(kind as StyleKind, id!);
    else if ('go' in b.dataset && this.wish) this.buy();
  }

  private tryCar(id: CarId): void {
    const { garage } = this;
    this.said = '';
    if (garage.hasCar(id)) garage.chooseCar(id);
    if (id !== this.car) this.act.engine(id);
    this.car = id;
    this.look = { ...garage.own.looks[id] };
    this.wish = garage.hasCar(id) ? null : { kind: 'car', id };
    this.act.show(id, this.look);
    this.act.face(FACE.car);
    this.refresh();
  }

  private tryStyle(kind: StyleKind, id: string): void {
    const { garage } = this;
    this.said = '';
    // Something else that was only being tried on comes off again.
    this.look = { ...garage.look };
    if (garage.wear(kind, id)) this.wish = null;
    else this.wish = { kind, id };
    this.look[kind] = id;
    this.act.show(this.car, this.look);
    this.act.face(FACE[kind]);
    if (kind === 'flame') this.act.flames();
    this.refresh();
  }

  private tryPlate(text: string): void {
    const { garage } = this;
    if (!this.open || text === this.look.plate) return;
    this.said = '';
    this.look = { ...garage.look, plate: text };
    if (garage.setPlate(text)) this.wish = null;
    else this.wish = text.trim() && text !== garage.look.plate ? { kind: 'plate' } : null;
    this.act.show(this.car, this.look);
    this.act.face(FACE.plate);
    this.refresh();
  }

  private cost(w: Wish): number {
    return w.kind === 'car' ? CARS[w.id].price : w.kind === 'plate' ? PLATE_PRICE : option(w.kind, w.id).price;
  }

  private nameOf(w: Wish): string {
    if (w.kind === 'car') return carName(w.id);
    if (w.kind === 'plate') return t('plate');
    return `${t(KINDS.find(([k]) => k === w.kind)![1])}: ${styleName(w.kind, w.id)}`;
  }

  private buy(): void {
    const w = this.wish!, { garage } = this;
    const done = w.kind === 'car' ? garage.buyCar(w.id) : w.kind === 'plate' ? garage.buyPlate(this.look.plate) : garage.buyStyle(w.kind, w.id);
    if (!done) return;
    this.said = t(w.kind === 'car' ? 'carYours' : 'styleYours', { name: this.nameOf(w) });
    this.wear();
    this.act.bought(w.kind === 'car');
    this.refresh();
    this.el.querySelector<HTMLElement>('[data-go]')!.focus({ preventScroll: true });
  }

  private refresh(): void {
    const { el, garage, car } = this;
    const all = (q: string): NodeListOf<HTMLElement> => el.querySelectorAll<HTMLElement>(q);
    el.querySelector('.missions')!.innerHTML = missionRows(this.missions);
    el.querySelector('.wallet')!.innerHTML = price(garage.own.credits);
    el.querySelector('.wallet')!.setAttribute('aria-label', t('youHave', { n: fmt(garage.own.credits) }));
    el.querySelector('.shown h2')!.textContent = carName(car);
    el.querySelector('.shown p')!.textContent = t(`about_${car}`);
    for (const b of all('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === this.tab));
    for (const b of all('[data-car]')) {
      const id = b.dataset.car as CarId;
      b.setAttribute('aria-pressed', String(id === car));
      b.classList.toggle('has', garage.hasCar(id));
      b.querySelector('small')!.innerHTML = garage.hasCar(id) ? t(id === garage.own.car ? 'driving' : 'owned') : price(CARS[id].price);
      const photo = b.querySelector('canvas')!, of = JSON.stringify(garage.own.looks[id]);
      if (photo.dataset.of !== of) {
        photo.dataset.of = of;
        this.act.photo(id, garage.own.looks[id], photo);
      }
    }
    all('.stat').forEach((row, n) => {
      const i = n % STATS.length;
      const now = share(car, i);
      row.querySelector<HTMLElement>('b')!.style.transform = `scaleX(${now.toFixed(3)})`;
      const mark = row.querySelector<HTMLElement>('u')!;
      // Where the car you drive now stands, for comparing.
      mark.hidden = car === garage.own.car;
      mark.style.left = `${(share(garage.own.car, i) * 100).toFixed(1)}%`;
      row.setAttribute('aria-label', t('statOf', { name: t(STATS[i]![0]), n: Math.round(clamp(now, 0, 1) * 10) }));
    });
    for (const b of all('[data-kind]')) {
      const kind = b.dataset.kind as StyleKind, id = b.dataset.id!;
      const has = garage.has(kind, id), cost = option(kind, id).price;
      b.setAttribute('aria-pressed', String(this.look[kind] === id));
      b.setAttribute('aria-label', has ? styleName(kind, id) : `${styleName(kind, id)}, ${fmt(cost)} ${t('credits')}`);
      b.querySelector('small')!.innerHTML = has ? '' : price(cost);
    }
    for (const n of all('[data-name]')) n.textContent = styleName(n.dataset.name as StyleKind, this.look[n.dataset.name as StyleKind]);
    this.refreshFoot();
  }

  private refreshFoot(): void {
    const { el, garage, wish } = this;
    const say = el.querySelector<HTMLElement>('.say')!, go = el.querySelector<HTMLElement>('[data-go]')!;
    const missing = wish ? this.cost(wish) - garage.own.credits : 0;
    if (wish && missing <= 0) {
      say.textContent = wish.kind === 'car' ? this.nameOf(wish) : t('fitsAll', { name: this.nameOf(wish) });
      go.innerHTML = `${t('buy')} ${price(this.cost(wish))}`;
      delete go.dataset.a;
    } else {
      say.innerHTML = wish ? `<b>${this.nameOf(wish)}</b> ${t('missing', { n: fmt(missing) })}` : this.said || (this.tab === 'missions' ? '' : t('tryOn'));
      go.innerHTML = `${icon('play')}${this.car === garage.own.car ? t('drive') : t('driveOwn', { name: carName(garage.own.car) })}`;
      go.dataset.a = 'play';
    }
    say.classList.toggle('good', !wish && !!this.said);
  }
}
