import type { Sim } from '../sim/Sim';
import type { PieceKind } from '../sim/types';
import { t, type TextKey } from './i18n';

/** How long a headline stays, ms, so it can be read. */
const HOLD = 3400;

/** Lower third of the news helicopter: the place, the time and a headline that follows the drive. */
export class News {
  private el: HTMLElement;
  private line: HTMLElement;
  private place: HTMLElement;
  private until = 0;
  private idle = 0;
  private shown: TextKey | '' = '';

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'news';
    this.el.innerHTML = `<div class="tag"><b>${t('live')}</b><span></span></div><p></p>`;
    this.place = this.el.querySelector('span')!;
    this.line = this.el.querySelector('p')!;
    root.appendChild(this.el);
  }

  setPlace(city: string, clock: string): void {
    this.place.textContent = `${city} ${clock}`;
  }

  reset(): void {
    this.until = 0;
    this.shown = '';
  }

  /** A set piece is news of its own. */
  piece(kind: PieceKind): void {
    this.until = 0;
    this.show(`news_${kind}`, performance.now());
  }

  update(sim: Sim, now: number): void {
    const p = sim.player;
    if (p.crashed) return this.show('newsCrash', now);
    if (now < this.until) return;
    const S = sim.scoring;
    if (p.damage > 0.5) this.show('newsDamage', now);
    else if (sim.oncoming) this.show('newsWrongSide', now);
    else if (p.nitroOn) this.show('newsNitro', now);
    else if (p.drifting) this.show('newsDrift', now);
    else if (S.combo >= 4) this.show('newsCombo', now);
    else if (p.kmh > 255) this.show('newsFast', now);
    else this.show(IDLE[this.idle++ % IDLE.length]!, now);
  }

  private show(key: TextKey, now: number): void {
    if (key === this.shown) return;
    this.shown = key;
    this.until = now + HOLD;
    this.line.textContent = t(key);
  }
}

const IDLE: TextKey[] = ['newsIdle1', 'newsIdle2', 'newsIdle3'];
