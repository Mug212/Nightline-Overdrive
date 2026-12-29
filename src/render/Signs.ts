import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { isHills, shopWords, type SignText } from '../config/places';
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
/** The same number of them for the Indian road. */
const DESI: typeof BRANDS = [
  ['CHAI TRAIN', 'Next stop: one more cup.', '#5a2410', '#fff1d6', '#ffb02e'],
  ['GOLGAPPA WHEELS', 'Round. Crisp. Fast.', '#0f3d8c', '#ffffff', '#ffcf33'],
  ['MONSOON PAINTS', 'Dries. Eventually.', '#f7c51e', '#1d1409', '#d4145a'],
  ['DHOOM DHAAM MASALA', 'Your mouth will honk.', '#b1121b', '#fff4dc', '#ffc928'],
  ['BALLE FAN & COOLER', 'Summer is only a rumour.', '#0b7a75', '#ffffff', '#bdf5ff'],
  ['TRING TRONG MOBILE', 'Full signal. On the roof.', '#f4f4f0', '#17181c', '#e4322b'],
  ['LOHA SINGH CEMENT', "Stronger than uncle's advice.", '#3b3f45', '#ffffff', '#ff7a1a'],
  ['HAATHI INSURANCE', 'We never forget.', '#176b3a', '#f6ffe9', '#ffd84a'],
];
/** And for the mountain road, where every second board is a word of warning. */
const HILL: typeof BRANDS = [
  ['KEHWA KETTLE', 'Saffron in. Cold out.', '#7a2f12', '#fff1d6', '#ffc04a'],
  ['EASY ON THE BENDS', 'The valley is patient. Be the same.', '#f2c417', '#15120a', '#15120a'],
  ['SHIKARA TELECOM', 'Our signal floats.', '#0c5a72', '#ffffff', '#ffd23c'],
  ['BETTER LATE', 'Than down there.', '#f2c417', '#15120a', '#b3201a'],
  ['WALNUT BROTHERS', 'Hard to crack since 1961.', '#4a2e1b', '#f6e7cd', '#d79a52'],
  ['THESE ROCKS FALL', 'They never look first.', '#f2c417', '#15120a', '#15120a'],
  ['ORCHARD APPLE JUICE', 'From that tree. No, that one.', '#a3161f', '#ffffff', '#9fd64a'],
  ['PASHMINA PIT STOP', 'Warm hands, warm engine.', '#20406b', '#ffffff', '#f0a9c0'],
];
/** One colour for each of the sixteen words of config/places.ts. */
const NEON = ['#ff5a4d', '#ffb03a', '#5affc8', '#ff4f9a', '#58ff7a', '#ffd75a', '#ff62c8', '#6ab8ff', '#ff7a3a', '#7af0ff', '#e8f2ff', '#5a9bff', '#ffd23a', '#ff4a3a', '#ffe2a8', '#8dff6a'];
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

/** One texture for every sign in the city, painted in code. */
export class Signs {
  readonly texture: CanvasTexture;
  private canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private text: SignText = { city: t('signCentre'), local: '', third: '', temp: '', near: [], away: [], colour: '#0a5a3c', lang: 'en', land: 'temperate' };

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

  setText(text: SignText): void {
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
    const font = (size: number): string => `${style} ${size}px Overpass, 'Nirmala UI', 'Noto Sans', Arial, sans-serif`;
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
    (this.text.land === 'india' ? DESI : isHills(this.text.land) ? HILL : BRANDS).forEach((b, i) => this.inCell(brandCell(i), (w, h) => this.board(b, i, w, h)));
    const words = shopWords(this.text.lang);
    NEON.forEach((c, i) => {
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
        // Scripts with marks above and below the letters need more air.
        const tall = /[^ -ɏͰ-ϿЀ-ӿ]/.test(words[i]!);
        this.fit(words[i]!, w / 2, h * (tall ? 0.55 : 0.54), w * 0.82, h * (tall ? 0.5 : 0.62));
      });
    });
    this.texture.needsUpdate = true;
  }

  /** Real road-sign manners: one plain colour, a white border, arrows over the lanes, distances on the right, two scripts. */
  private gantry(i: number, w: number, h: number): void {
    const { g } = this;
    const { city, local, third, temp, near, away, colour } = this.text;
    g.fillStyle = colour;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = '#f2f7f4';
    g.lineWidth = h * 0.022;
    g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9);
    g.textAlign = 'left';
    if (i === 0) {
      const low = temp || t('signSafe');
      if (local && third) {
        this.fit(local, w * 0.08, h * 0.2, w * 0.5, h * 0.19);
        this.fit(third, w * 0.08, h * 0.39, w * 0.5, h * 0.17);
        this.fit(city, w * 0.08, h * 0.57, w * 0.6, h * 0.18);
        g.textAlign = 'right';
        if (temp) this.fit(temp, w * 0.92, h * 0.4, w * 0.28, h * 0.22, '400');
      } else if (local) {
        this.fit(local, w * 0.08, h * 0.23, w * 0.84, h * 0.22);
        this.fit(city, w * 0.08, h * 0.47, w * (temp ? 0.6 : 0.84), h * 0.21);
        g.textAlign = 'right';
        if (temp) this.fit(temp, w * 0.92, h * 0.47, w * 0.24, h * 0.17, '400');
      } else {
        this.fit(city, w * 0.08, h * 0.3, w * 0.84, h * 0.27);
        this.fit(low, w * 0.08, h * 0.56, w * 0.6, h * 0.17, '400');
      }
      for (const x of [0.3, 0.7]) this.arrow(w * x, h * 0.8, h * 0.12);
      return;
    }
    const rows = i === 2 && away.length ? away : near;
    const list = rows.length ? rows : [{ name: t('signRing'), local: '', far: 4 }, { name: t('signHarbour'), local: '', far: 9 }, { name: t('signAirport'), local: '', far: 17 }];
    list.forEach((r, k) => {
      const y = h * (0.22 + k * 0.285);
      g.textAlign = 'left';
      if (r.local && r.third) {
        this.fit(r.local, w * 0.08, y - h * 0.075, w * 0.3, h * 0.12);
        this.fit(r.third, w * 0.4, y - h * 0.075, w * 0.32, h * 0.115);
        this.fit(r.name, w * 0.08, y + h * 0.065, w * 0.64, h * 0.125);
      } else if (r.local) {
        this.fit(r.local, w * 0.08, y - h * 0.065, w * 0.62, h * 0.125);
        this.fit(r.name, w * 0.08, y + h * 0.07, w * 0.62, h * 0.125);
      } else this.fit(r.name, w * 0.08, y, w * 0.62, h * 0.19);
      g.textAlign = 'right';
      this.fit(String(r.far), w * 0.92, y, w * 0.22, h * 0.2);
    });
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
    const cut = words.length > 2 ? words.length - 1 : 1;
    const top = words.slice(0, cut).join(' ');
    const low = words.slice(cut).join(' ');
    this.fit(top, w * 0.06, h * 0.28, w * 0.54, h * 0.26);
    this.fit(low, w * 0.06, h * 0.54, w * 0.54, h * 0.26);
    this.fit(line, w * 0.06, h * 0.83, w * 0.88, h * 0.13, '400');
  }
}
