import type { NearMissEvent } from '../core/events';
import type { Sim } from '../sim/Sim';
import { TUNING } from '../config/tuning';
import { fmt, t } from './i18n';
import { icon } from './icons';

const POPS = 4;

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
  private bar: HTMLElement;
  private barFill: HTMLElement;
  private combo: HTMLElement;
  private comboN: HTMLElement;
  private drain: HTMLElement;
  private count: HTMLElement;
  private nitroFx: HTMLElement;
  private hitFx: HTMLElement;
  private pops: HTMLElement[] = [];
  private popNext = 0;
  private shown = { score: -1, dist: -1, kmh: -1, gear: -1, nitro: -1, combo: -1, drain: -1, late: false, x: -1, y: -1 };
  private lostUntil = 0;
  private tick = 0;

  constructor(root: HTMLElement, onPause: () => void) {
    this.el = make(root, 'hud');
    this.nitroFx = make(this.el, 'nitroFx');
    this.hitFx = make(this.el, 'hitFx');
    const score = make(this.el, 'score', '<b>0</b><span></span>');
    this.score = score.querySelector('b')!;
    this.dist = score.querySelector('span')!;
    const speed = make(
      this.el,
      'speed',
      `<span class="gear">1</span><b>0</b><small>${t('kmh')}</small><div class="bar"><i></i></div>`,
    );
    this.speed = speed.querySelector('b')!;
    this.gear = speed.querySelector('.gear')!;
    this.bar = speed.querySelector('.bar')!;
    this.barFill = speed.querySelector('.bar i')!;
    this.combo = make(this.el, 'combo', '<b>x1</b><div class="drain"><i></i></div>');
    this.comboN = this.combo.querySelector('b')!;
    this.drain = this.combo.querySelector('.drain i')!;
    for (let i = 0; i < POPS; i++) this.pops.push(make(this.el, 'pop'));
    this.count = make(this.el, 'count');
    const pause = document.createElement('button');
    pause.className = 'pauseBtn';
    pause.setAttribute('aria-label', t('paused'));
    pause.innerHTML = icon('pause');
    pause.addEventListener('click', onPause);
    // Keep Space as the brake: the button must not hold focus while driving.
    pause.addEventListener('pointerup', () => pause.blur());
    this.el.appendChild(pause);
    this.setVisible(false);
  }

  setVisible(on: boolean): void {
    this.el.hidden = !on;
    if (!on) {
      this.nitroFx.classList.remove('on');
      this.combo.classList.remove('on', 'lost');
    }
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
    }
    const nitro = Math.round(p.nitro * 200) / 200;
    if (nitro !== w.nitro) {
      w.nitro = nitro;
      this.barFill.style.transform = `scaleX(${nitro})`;
      this.bar.classList.toggle('ready', nitro >= TUNING.nitro.minToFire * 2);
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
    const el = this.pops[this.popNext++ % POPS]!;
    el.classList.toggle('insane', e.insane);
    el.innerHTML = '';
    el.append(t(e.insane ? 'insane' : 'nearMiss'), ' ');
    const b = document.createElement('b');
    b.textContent = `+${fmt(e.points)}`;
    el.append(b);
    if (e.oncoming) {
      const tag = document.createElement('em');
      tag.textContent = `${t('oncoming')} x2`;
      el.append(tag);
    }
    // Shown on the side the car passed, clear of the lane ahead.
    const room = Math.min(innerWidth * 0.17, 190);
    const x = Math.max(12, Math.min(innerWidth - 190, anchor.x + (e.side < 0 ? -room - 150 : room)));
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

  hit(): void {
    replay(this.hitFx, 'go');
  }
}
