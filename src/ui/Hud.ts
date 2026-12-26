import type { NearMissEvent } from '../core/events';
import type { ViewSetting } from '../safety/SafeStorage';
import type { Mission } from '../services/Missions';
import type { DriveMode, PieceKind } from '../sim/types';
import type { Sim } from '../sim/Sim';
import { TUNING } from '../config/tuning';
import { TOP_GEAR } from '../sim/Player';
import { fmt, t, type TextKey } from './i18n';
import { icon, type IconName } from './icons';
import { missionText } from './missionList';
import { News } from './News';

const POPS = 4;
/** Seconds a road sign and a mission notice stay. */
const SIGN_MS = 3200;

/** The rev counter: how far it turns in degrees, and its scale with the red end. */
const SWEEP = 250;
const RED = 0.88;
const DIAL = ((): string => {
  const at = (k: number, r: number): string => {
    const a = ((k - 0.5) * SWEEP * Math.PI) / 180;
    return `${(50 + Math.sin(a) * r).toFixed(1)} ${(50 - Math.cos(a) * r).toFixed(1)}`;
  };
  const arc = (from: number, to: number): string => `M${at(from, 43)}A43 43 0 ${(to - from) * SWEEP > 180 ? 1 : 0} 1 ${at(to, 43)}`;
  let marks = '';
  for (let i = 0; i <= 16; i++) marks += `M${at(i / 16, 40)}L${at(i / 16, i % 2 ? 37.5 : 35)}`;
  return `<svg viewBox="0 0 100 100" fill="none" aria-hidden="true"><path class="arc" d="${arc(0, RED - 0.01)}"/><path class="red" d="${arc(RED, 1)}"/><path class="marks" d="${marks}"/></svg>`;
})();

const make = (root: HTMLElement, cls: string, html = ''): HTMLElement => {
  const el = document.createElement('div');
  el.className = cls;
  el.innerHTML = html;
  root.appendChild(el);
  return el;
};

/** Replays a CSS animation without forcing layout. */
const replay = (el: HTMLElement, cls: string): void => {
  el.classList.remove(cls);
  for (const a of el.getAnimations({ subtree: true })) a.cancel();
  requestAnimationFrame(() => el.classList.add(cls));
};

/** In-race readouts. The DOM is touched only when a shown value actually changes. */
export class Hud {
  private el: HTMLElement;
  private score: HTMLElement;
  private dist: HTMLElement;
  private speed: HTMLElement;
  private gear: HTMLElement;
  private needle: HTMLElement;
  private bar: HTMLElement;
  private barFill: HTMLElement;
  private body: HTMLElement;
  private bodyFill: HTMLElement;
  private combo: HTMLElement;
  private comboN: HTMLElement;
  private drain: HTMLElement;
  private count: HTMLElement;
  private nitroFx: HTMLElement;
  private hitFx: HTMLElement;
  private overFx: HTMLElement;
  private overName: HTMLElement;
  private overShown = 0;
  private viewName: HTMLElement;
  private sign: HTMLElement;
  private toast: HTMLElement;
  private news: News;
  private pops: HTMLElement[] = [];
  private popNext = 0;
  private shown = { score: -1, dist: -1, kmh: -1, gear: -1, rpm: -1, nitro: -1, body: -1, combo: -1, drain: -1, late: false, up: false, x: -1, y: -1 };
  private lostUntil = 0;
  private tick = 0;

  constructor(root: HTMLElement, onPause: () => void, onView: () => void) {
    this.el = make(root, 'hud');
    this.nitroFx = make(this.el, 'nitroFx');
    this.hitFx = make(this.el, 'hitFx');
    this.overFx = make(this.el, 'overFx');
    this.overName = make(this.el, 'overName', `${t('overdrive')} <b>x2</b>`);
    const score = make(this.el, 'score', '<b>0</b><span></span>');
    this.score = score.querySelector('b')!;
    this.dist = score.querySelector('span')!;
    const speed = make(
      this.el,
      'speed',
      `<div class="dial">${DIAL}<i class="needle"></i><b>0</b><small>${t('kmh')}</small><span class="gear">1</span></div><div class="bar"><i></i></div><div class="body"><span>${t('body')}</span><em><i></i></em></div>`,
    );
    this.speed = speed.querySelector('b')!;
    this.gear = speed.querySelector('.gear')!;
    this.needle = speed.querySelector('.needle')!;
    this.bar = speed.querySelector('.bar')!;
    this.barFill = speed.querySelector('.bar i')!;
    this.body = speed.querySelector('.body')!;
    this.bodyFill = speed.querySelector('.body i')!;
    this.combo = make(this.el, 'combo', '<b>x1</b><div class="drain"><i></i></div>');
    this.comboN = this.combo.querySelector('b')!;
    this.drain = this.combo.querySelector('.drain i')!;
    for (let i = 0; i < POPS; i++) this.pops.push(make(this.el, 'pop'));
    this.count = make(this.el, 'count');
    this.viewName = make(this.el, 'viewName');
    this.sign = make(this.el, 'roadSign');
    this.sign.setAttribute('role', 'status');
    this.toast = make(this.el, 'toast');
    this.toast.setAttribute('role', 'status');
    this.news = new News(this.el);
    const button = (cls: string, label: string, name: IconName, act: () => void): void => {
      const b = document.createElement('button');
      b.className = cls;
      b.setAttribute('aria-label', label);
      b.innerHTML = icon(name);
      b.addEventListener('click', act);
      // Keep Space as the brake: a button must not hold focus while driving.
      b.addEventListener('pointerup', () => b.blur());
      this.el.appendChild(b);
    };
    button('hudBtn pauseBtn', t('paused'), 'pause', onPause);
    button('hudBtn viewBtn', t('camera'), 'camera', onView);
    this.setVisible(false);
  }

  setVisible(on: boolean): void {
    this.el.hidden = !on;
    if (!on) {
      this.nitroFx.classList.remove('on');
      this.combo.classList.remove('on', 'lost', 'over');
      this.overName.classList.remove('go');
      this.sign.classList.remove('go');
      this.toast.classList.remove('go');
      this.glow(0);
    }
  }

  /** The car's own dials show speed and nitro in the cockpit, so the overlay leaves them out there. */
  setView(view: ViewSetting, announce = false): void {
    this.el.dataset.view = view;
    if (!announce) return;
    this.viewName.textContent = t(`view_${view}`);
    replay(this.viewName, 'go');
  }

  setMode(mode: DriveMode): void {
    this.el.dataset.drive = mode;
  }

  /** What comes next on this road, on a sign of its own, and what it paid afterwards. */
  piece(kind: PieceKind, stage: 'ahead' | 'start' | 'clear', points: number, side: 1 | -1): void {
    if (stage === 'start') return;
    const el = this.sign, clear = stage === 'clear';
    if (!clear) this.news.piece(kind);
    el.classList.toggle('clear', clear);
    // The closed lane is the outer one, so its side depends on the country.
    const key: TextKey = clear ? 'pieceClear' : kind === 'works' ? (side === 1 ? 'piece_worksL' : 'piece_worksR') : `piece_${kind}`;
    el.innerHTML = `${icon(clear ? 'check' : 'warn')}<span>${t(key)}</span>${clear ? `<b>+${fmt(points)}</b>` : ''}`;
    el.style.setProperty('--ms', `${clear ? 1500 : SIGN_MS}ms`);
    replay(el, 'go');
  }

  mission(m: Mission): void {
    this.toast.innerHTML = `${icon('check')}<span><small>${t('missionDone')}</small>${missionText(m)}</span><b class="price">${icon('credits')}${fmt(m.pay)}</b>`;
    replay(this.toast, 'go');
  }

  setPlace(city: string, clock: string): void {
    this.news.setPlace(city, clock);
    this.news.reset();
  }

  setCount(text: string): void {
    if (this.count.textContent !== text) this.count.textContent = text;
  }

  update(sim: Sim, anchor: { x: number; y: number }, now: number): void {
    const p = sim.player;
    const S = sim.scoring;
    const w = this.shown;
    // Digits at 20 Hz are readable and cheap; motion updates every frame.
    if (this.tick++ % 3 === 0) {
      const kmh = Math.round(p.kmh);
      if (kmh !== w.kmh) this.speed.textContent = String((w.kmh = kmh));
      const score = Math.floor(S.score);
      if (score !== w.score) this.score.textContent = fmt((w.score = score));
      const dist = Math.floor(S.distance / 10);
      if (dist !== w.dist) this.dist.textContent = `${((w.dist = dist) / 100).toFixed(2)} ${t('km')}`;
      if (p.gear !== w.gear) this.gear.textContent = String((w.gear = p.gear));
      if (p.mode === 'gears') {
        const up = p.rpm > 0.88 && p.gear < TOP_GEAR;
        if (up !== w.up) this.el.classList.toggle('shiftUp', (w.up = up));
      } else if (w.up) this.el.classList.toggle('shiftUp', (w.up = false));
      if (this.el.dataset.view === 'heli') this.news.update(sim, now);
    }
    const rpm = Math.round((SWEEP * (0.1 + 0.9 * p.rpm) - SWEEP / 2) / 2) * 2;
    if (rpm !== w.rpm) this.needle.style.transform = `rotate(${(w.rpm = rpm)}deg)`;
    const nitro = Math.round(p.nitro * 200) / 200;
    if (nitro !== w.nitro) {
      w.nitro = nitro;
      this.barFill.style.transform = `scaleX(${nitro})`;
      this.bar.classList.toggle('ready', nitro >= TUNING.nitro.minToFire * 2);
    }

    // Only a damaged car needs to be told about it.
    const body = Math.round((1 - p.damage) * 50) / 50;
    if (body !== w.body) {
      w.body = body;
      this.bodyFill.style.transform = `scaleX(${body})`;
      this.body.classList.toggle('on', body < 1);
      this.body.classList.toggle('low', body < 0.45);
    }

    const active = S.combo > 1;
    if (S.combo !== w.combo) {
      w.combo = S.combo;
      if (active) {
        this.comboN.textContent = `x${S.combo}`;
        this.combo.classList.remove('lost');
        this.combo.classList.add('on');
      }
    }
    if (!active && now > this.lostUntil) this.combo.classList.remove('on');
    if (active) {
      const left = Math.round(S.comboLeft * 100) / 100;
      if (left !== w.drain) {
        this.drain.style.transform = `scaleX(${(w.drain = left)})`;
        const late = left < 0.33;
        if (late !== w.late) this.combo.classList.toggle('late', (w.late = late));
      }
    }
    if (active || now <= this.lostUntil) {
      const x = Math.round(anchor.x);
      const y = Math.round(anchor.y);
      if (x !== w.x || y !== w.y) this.combo.style.transform = `translate(${(w.x = x)}px, ${(w.y = y)}px)`;
    }
  }

  nearMiss(e: NearMissEvent, anchor: { x: number; y: number }): void {
    this.pop(t(`pass_${e.kind}`), e.points, e.kind, e.oncoming, e.side, anchor);
  }

  slingshot(points: number, anchor: { x: number; y: number }): void {
    this.pop(t('slingshot'), points, 'sling', false, 1, anchor);
  }

  private pop(name: string, points: number, kind: string, oncoming: boolean, side: number, anchor: { x: number; y: number }): void {
    const el = this.pops[this.popNext++ % POPS]!;
    el.className = `pop ${kind}`;
    el.innerHTML = '';
    el.append(name, ' ');
    const b = document.createElement('b');
    b.textContent = `+${fmt(points)}`;
    el.append(b);
    if (oncoming) {
      const tag = document.createElement('em');
      tag.textContent = `${t('oncoming')} x2`;
      el.append(tag);
    }
    // Shown on the side the car passed, clear of the lane ahead.
    const room = Math.min(innerWidth * 0.17, 190);
    const x = Math.max(12, Math.min(innerWidth - 190, anchor.x + (side < 0 ? -room - 150 : room)));
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(anchor.y - innerHeight * 0.13)}px`;
    replay(el, 'go');
    replay(this.combo, 'bump');
  }

  comboLost(from: number, now: number): void {
    this.comboN.textContent = `x${from}`;
    this.combo.classList.add('lost', 'on');
    this.lostUntil = now + 450;
  }

  nitro(on: boolean): void {
    this.nitroFx.classList.toggle('on', on);
    this.bar.classList.toggle('on', on);
  }

  /** OVERDRIVE: the combo turns amber and its bar now counts down the whole thing. */
  overdrive(on: boolean): void {
    this.combo.classList.toggle('over', on);
    if (on) replay(this.overName, 'go');
  }

  /** Light along the edges of the picture, 0 to 1. */
  glow(v: number): void {
    const to = Math.round(v * 50) / 50;
    if (to === this.overShown) return;
    this.overShown = to;
    this.overFx.style.opacity = String(to);
  }

  hit(): void {
    replay(this.hitFx, 'go');
  }
}
