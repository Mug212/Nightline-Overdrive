import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { t } from '../ui/i18n';

/** Fictional brands only. */
const BRANDS: [name: string, line: string, bg: string, fg: string, accent: string][] = [
  ['VORTEX ENERGY', 'Sleep is a rumour.', '#0c0f16', '#ffffff', '#38d6ff'],
  ['KAIRO WHEELS', 'Round since day one.', '#d8261c', '#ffffff', '#ffd23c'],
  ['MOTH & LAMP', 'Lighting for bad decisions.', '#f0b429', '#1a1206', '#1a1206'],
  ['PADDOCK NOODLES', 'Pit stop: 4 minutes.', '#b3121f', '#fff3dc', '#ffcf4a'],
  ['HALCYON AIR', 'You could be flying.', '#0d4c8c', '#ffffff', '#9fdcff'],
  ['BRICK TELECOM', 'Five bars. One of them ours.', '#f4f4f0', '#16181d', '#e8422c'],
  ['TAR PIT COFFEE', 'Darker than this road.', '#1d120c', '#f3dfc3', '#d9772b'],
  ['SLOW LORIS INSURANCE', 'We saw that.', '#0f6b4f', '#f4ffe9', '#c9f26b'],
];
const NEON: [text: string, colour: string][] = [
  ['HOTEL', '#ff5a4d'], ['NOODLES', '#ffb03a'], ['24H', '#5affc8'], ['BAR', '#ff4f9a'], ['PHARMACY', '#58ff7a'], ['CINEMA', '#ffd75a'],
  ['KARAOKE', '#ff62c8'], ['TYRES', '#6ab8ff'], ['DINER', '#ff7a3a'], ['ARCADE', '#7af0ff'], ['LAUNDRY', '#e8f2ff'], ['PARKING', '#5a9bff'],
  ['TAXI', '#ffd23a'], ['GYM', '#ff4a3a'], ['BOOKS', '#ffe2a8'], ['MARKET', '#8dff6a'],
];
export const BRAND_COUNT = BRANDS.length;
export const NEON_COUNT = NEON.length;
export const GANTRIES = 3;

export type Cell = [u0: number, v0: number, u1: number, v1: number];
/** Layout in units of the atlas. Gantry signs on top, billboards in the middle, neon at the bottom. */
const cell = (x: number, y: number, w: number, h: number): Cell => {
  const p = 0.002;
  return [x + p, 1 - y - h + p, x + w - p, 1 - y - p];
};
export const gantryCell = (i: number): Cell => cell((i % 3) / 3, 0, 1 / 3, 0.2);
export const brandCell = (i: number): Cell => cell((i % 4) / 4, 0.2 + Math.floor(i / 4) * 0.2, 0.25, 0.2);
export const neonCell = (i: number): Cell => cell((i % 4) / 4, 0.6 + Math.floor(i / 4) * 0.1, 0.25, 0.1);

export interface GantryText {
  city: string;
  temp: string;
  near: { name: string; km: number }[];
}

/** One texture for every sign in the city, painted in code. */
export class Signs {
  readonly texture: CanvasTexture;
  private canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private text: GantryText = { city: t('signCentre'), temp: '', near: [] };

  constructor(size: number, anisotropy: number) {
    this.canvas.width = this.canvas.height = size;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = anisotropy;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.paint();
    // The web font may arrive after the first paint.
    document.fonts?.load('700 40px Overpass').then(() => this.paint(), () => {});
  }

  setGantry(text: GantryText): void {
    if (JSON.stringify(text) === JSON.stringify(this.text)) return;
    this.text = text;
    this.paint();
  }

  private inCell(c: Cell, draw: (w: number, h: number) => void): void {
    const { g } = this;
    const S = this.canvas.width;
    const w = (c[2] - c[0]) * S;
    const h = (c[3] - c[1]) * S;
    g.save();
    g.translate(c[0] * S, (1 - c[3]) * S);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    draw(w, h);
    g.restore();
  }

  private fit(text: string, x: number, y: number, max: number, px: number, style = '700'): void {
    const { g } = this;
    const font = (size: number): string => `${style} ${size}px Overpass, Arial, sans-serif`;
    g.font = font(px);
    const wide = g.measureText(text).width;
    // Letters scale evenly, so one measurement says how far to shrink.
    if (wide > max) g.font = font(Math.max(8, Math.floor((px * max) / wide)));
    g.fillText(text, x, y);
  }

  private paint(): void {
    const { g } = this;
    g.fillStyle = '#05070b';
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.textBaseline = 'middle';
    for (let i = 0; i < GANTRIES; i++) this.inCell(gantryCell(i), (w, h) => this.gantry(i, w, h));
    BRANDS.forEach((b, i) => this.inCell(brandCell(i), (w, h) => this.board(b, i, w, h)));
    NEON.forEach(([t, c], i) => {
      this.inCell(neonCell(i), (w, h) => {
        g.textAlign = 'center';
        g.fillStyle = '#0a0b10';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = c;
        g.lineWidth = h * 0.035;
        g.strokeRect(h * 0.08, h * 0.08, w - h * 0.16, h * 0.84);
        g.fillStyle = c;
        g.shadowColor = c;
        g.shadowBlur = h * 0.18;
        this.fit(t, w / 2, h * 0.54, w * 0.82, h * 0.62);
      });
    });
    this.texture.needsUpdate = true;
  }

  /** Real road-sign manners: green panel, white border, arrows over lanes, distances on the right. */
  private gantry(i: number, w: number, h: number): void {
    const { g } = this;
    g.fillStyle = '#0a5a3c';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = '#f2f7f4';
    g.lineWidth = h * 0.022;
    g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9);
    g.textAlign = 'left';
    if (i === 0) {
      this.fit(this.text.city, w * 0.08, h * 0.3, w * 0.84, h * 0.27);
      this.fit(this.text.temp || t('signSafe'), w * 0.08, h * 0.56, w * 0.6, h * 0.17, '400');
      for (const x of [0.3, 0.7]) this.arrow(w * x, h * 0.81, h * 0.13);
    } else {
      const rows = i === 1 ? this.text.near.slice(0, 3) : this.text.near.slice(1, 4);
      const list = rows.length ? rows : [{ name: t('signRing'), km: 4 }, { name: t('signHarbour'), km: 9 }, { name: t('signAirport'), km: 17 }];
      list.forEach((r, k) => {
        const y = h * (0.23 + k * 0.27);
        g.textAlign = 'left';
        this.fit(r.name, w * 0.08, y, w * 0.6, h * 0.2);
        g.textAlign = 'right';
        this.fit(String(Math.round(r.km)), w * 0.92, y, w * 0.24, h * 0.2);
      });
    }
  }

  private arrow(x: number, y: number, r: number): void {
    const { g } = this;
    g.beginPath();
    g.moveTo(x, y + r);
    g.lineTo(x - r * 0.75, y);
    g.lineTo(x - r * 0.24, y);
    g.lineTo(x - r * 0.24, y - r);
    g.lineTo(x + r * 0.24, y - r);
    g.lineTo(x + r * 0.24, y);
    g.lineTo(x + r * 0.75, y);
    g.fill();
  }

  private board([name, line, bg, fg, accent]: (typeof BRANDS)[number], i: number, w: number, h: number): void {
    const { g } = this;
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = accent;
    // One bold shape per brand, so a board reads before its words do.
    g.beginPath();
    const s = h * 0.36;
    const x = w * 0.79;
    const y = h * 0.4;
    if (i % 4 === 0) for (let k = 0; k < 3; k++) g.ellipse(x, y, s * (1 - k * 0.28), s * (0.42 - k * 0.1), 0.6, 0, 7);
    else if (i % 4 === 1) {
      g.arc(x, y, s, 0, 7);
      g.arc(x, y, s * 0.55, 0, 7, true);
    } else if (i % 4 === 2) {
      g.moveTo(x, y - s);
      g.lineTo(x + s, y + s * 0.8);
      g.lineTo(x - s, y + s * 0.8);
    } else for (let k = 0; k < 4; k++) g.rect(x - s + k * s * 0.52, y + s * 0.8 - (k + 1) * s * 0.42, s * 0.36, (k + 1) * s * 0.42);
    g.fill('evenodd');
    g.fillStyle = fg;
    g.textAlign = 'left';
    const words = name.split(' ');
    const cut = words.length > 2 ? 2 : 1;
    const top = words.slice(0, cut).join(' ');
    const low = words.slice(cut).join(' ');
    this.fit(top, w * 0.06, h * 0.28, w * 0.54, h * 0.26);
    this.fit(low, w * 0.06, h * 0.54, w * 0.54, h * 0.26);
    this.fit(line, w * 0.06, h * 0.83, w * 0.88, h * 0.13, '400');
  }
}
