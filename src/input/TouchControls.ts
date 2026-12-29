import { clamp } from '../core/math';
import type { Settings } from '../safety/SafeStorage';
import { icon } from '../ui/icons';
import { t } from '../ui/i18n';

/** Thumb travel for full lock, in CSS pixels. */
const SLIDE_RANGE = 58;

/** On-screen controls. The pedals sit under the right thumb, steering is on the left. */
export class TouchControls {
  analog = 0;
  digital = 0;
  brake = false;
  gas = false;
  nitro = false;
  /** Set once a finger touches the screen, so mouse players never see the pads. */
  used = false;

  private el: HTMLElement;
  private knob: HTMLElement;
  private slideId = -1;
  private anchorX = 0;
  private buttons: { el: HTMLElement; set: (on: boolean) => void; id: number }[] = [];
  private active = false;

  constructor(
    root: HTMLElement,
    private settings: Settings,
    private onGear: (way: number) => void,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'touch';
    this.el.innerHTML = `
      <div class="touch-slide"></div>
      <div class="touch-knob" aria-hidden="true"><i></i></div>
      <div class="touch-left">
        <div class="pad" data-k="left">${icon('left')}</div>
        <div class="pad" data-k="right">${icon('right')}</div>
      </div>
      <div class="touch-right">
        <div class="pad brake" data-k="brake">${icon('brake')}<span>${t('brake')}</span></div>
        <div class="pad nitro" data-k="nitro">${icon('nitro')}<span>${t('nitro')}</span></div>
        <div class="pad gas" data-k="gas">${icon('gas')}<span>${t('gas')}</span></div>
        <div class="levers"><div class="pad" data-k="up">${icon('up')}</div><div class="pad" data-k="down">${icon('down')}</div></div>
      </div>`;
    root.appendChild(this.el);
    this.knob = this.el.querySelector('.touch-knob')!;

    const slide = this.el.querySelector<HTMLElement>('.touch-slide')!;
    slide.addEventListener('pointerdown', (e) => this.slideStart(slide, e));
    slide.addEventListener('pointermove', (e) => this.slideMove(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      slide.addEventListener(type, (e) => e.pointerId === this.slideId && this.slideEnd());
    }

    this.bind('left', (on) => (this.digital = on ? -1 : this.digital < 0 ? 0 : this.digital));
    this.bind('right', (on) => (this.digital = on ? 1 : this.digital > 0 ? 0 : this.digital));
    this.bind('brake', (on) => (this.brake = on));
    this.bind('nitro', (on) => (this.nitro = on));
    this.bind('gas', (on) => (this.gas = on));
    this.bind('up', (on) => on && this.onGear(1));
    this.bind('down', (on) => on && this.onGear(-1));

    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType !== 'touch' || this.used) return;
        this.used = true;
        this.refresh();
      },
      { capture: true },
    );
    if (matchMedia('(pointer: coarse)').matches) this.used = true;
    this.refresh();
  }

  setActive(on: boolean): void {
    this.active = on;
    this.refresh();
  }

  refresh(): void {
    this.el.dataset.scheme = this.settings.touch;
    this.el.dataset.drive = this.settings.drive;
    this.el.hidden = !(this.active && this.used);
  }

  release(): void {
    this.slideEnd();
    for (const b of this.buttons) {
      b.id = -1;
      b.el.classList.remove('on');
      b.set(false);
    }
    this.digital = 0;
  }

  private bind(key: string, set: (on: boolean) => void): void {
    const el = this.el.querySelector<HTMLElement>(`[data-k="${key}"]`)!;
    const b = { el, set, id: -1 };
    this.buttons.push(b);
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.id = e.pointerId;
      capture(el, e.pointerId);
      el.classList.add('on');
      set(true);
    });
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== b.id) return;
      b.id = -1;
      el.classList.remove('on');
      set(false);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }

  private slideStart(el: HTMLElement, e: PointerEvent): void {
    if (this.settings.touch !== 'slide' || this.slideId !== -1) return;
    e.preventDefault();
    this.slideId = e.pointerId;
    this.anchorX = e.clientX;
    capture(el, e.pointerId);
    this.knob.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    this.knob.style.setProperty('--x', '0px');
    this.knob.classList.add('on');
  }

  private slideMove(e: PointerEvent): void {
    if (e.pointerId !== this.slideId) return;
    let dx = e.clientX - this.anchorX;
    // Past full lock the anchor follows the thumb, so reversing responds at once.
    if (Math.abs(dx) > SLIDE_RANGE) {
      this.anchorX = e.clientX - Math.sign(dx) * SLIDE_RANGE;
      dx = Math.sign(dx) * SLIDE_RANGE;
    }
    this.analog = clamp(dx / SLIDE_RANGE, -1, 1);
    this.knob.style.setProperty('--x', `${(this.analog * 26).toFixed(1)}px`);
  }

  private slideEnd(): void {
    this.slideId = -1;
    this.analog = 0;
    this.knob.classList.remove('on');
  }
}

const capture = (el: HTMLElement, id: number): void => {
  try {
    el.setPointerCapture(id);
  } catch {
    // The pointer is already gone. The up event has been handled or will never come.
  }
};
