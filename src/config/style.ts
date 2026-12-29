import type { CarId } from './vehicles';

/** Everything that changes how a car looks and nothing about how it drives. Prices are Night Credits. */
type Rgb = readonly [number, number, number];
interface Option {
  id: string;
  price: number;
}
/** Colours are linear light, as the shaders want them. css is the same colour for the button. */
export interface PaintOption extends Option { rgb: Rgb; css: string }
export interface FinishOption extends Option { rough: number; metal: number; coat: number }
export interface RimOption extends Option { spokes: number; twin: boolean; color: string }
export interface GlowOption extends Option { rgb: Rgb; css: string }
export interface FlameOption extends Option { root: Rgb; tip: Rgb; css: string }

const linear = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number): number => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return [f(n >> 16), f((n >> 8) & 255), f(n & 255)];
};
const paint = (id: string, css: string, price: number, rgb = linear(css)): PaintOption => ({ id, css, price, rgb });
const glow = (id: string, css: string, price: number): GlowOption => ({ id, css, price, rgb: linear(css) });

export const PAINTS: readonly PaintOption[] = [
  paint('red', '#c0161d', 0, [0.52, 0.008, 0.012]), paint('white', '#e8ebee', 0), paint('graphite', '#33383f', 0), paint('blue', '#1746a8', 900),
  paint('amber', '#ef8a14', 900), paint('lime', '#a9d61c', 900), paint('teal', '#0c7f80', 1400), paint('forest', '#17492f', 1400),
  paint('plum', '#571b52', 1400), paint('sand', '#b59a6b', 1400), paint('black', '#0b0c0e', 2200), paint('sky', '#7db7dc', 2200),
];
export const FINISHES: readonly FinishOption[] = [
  { id: 'metallic', price: 0, rough: 0.24, metal: 0.16, coat: 1 },
  { id: 'gloss', price: 0, rough: 0.32, metal: 0, coat: 0.85 },
  { id: 'satin', price: 2500, rough: 0.42, metal: 0.55, coat: 0.12 },
  { id: 'matte', price: 2500, rough: 0.72, metal: 0, coat: 0 },
  { id: 'chrome', price: 9000, rough: 0.08, metal: 0.96, coat: 0.3 },
];
export const RIMS: readonly RimOption[] = [
  { id: 'twin5', price: 0, spokes: 5, twin: true, color: '#7d848c' },
  { id: 'mesh10', price: 2000, spokes: 10, twin: false, color: '#8f959c' },
  { id: 'black7', price: 2000, spokes: 7, twin: true, color: '#17191c' },
  { id: 'gold6', price: 4000, spokes: 6, twin: true, color: '#a87a2c' },
  { id: 'white3', price: 4000, spokes: 3, twin: true, color: '#cfd4d8' },
];
export const GLOWS: readonly GlowOption[] = [
  glow('none', '#000000', 0), glow('ice', '#5fc8ff', 3000), glow('amber', '#ff9a2e', 3000), glow('lime', '#c4ff2a', 3000), glow('red', '#ff2a1e', 3000), glow('white', '#dfeaff', 3000),
];
export const FLAMES: readonly FlameOption[] = [
  { id: 'blue', price: 0, css: '#3f8cff', root: [0.10, 0.36, 1.0], tip: [0.42, 0.16, 1.0] },
  { id: 'orange', price: 1800, css: '#ff8a1f', root: [1.0, 0.42, 0.06], tip: [1.0, 0.09, 0.02] },
  { id: 'green', price: 1800, css: '#49ff6a', root: [0.10, 1.0, 0.28], tip: [0.02, 0.55, 0.42] },
  { id: 'white', price: 3600, css: '#eef4ff', root: [0.75, 0.85, 1.0], tip: [0.35, 0.45, 0.9] },
];
export const PLATE_MAX = 7;
export const PLATE_PRICE = 1000;
export const PLATE_FIRST = 'OVERDRV';

export const STYLE = { paint: PAINTS, finish: FINISHES, rims: RIMS, glow: GLOWS, flame: FLAMES } as const;
export type StyleKind = keyof typeof STYLE;
export const STYLE_KINDS = Object.keys(STYLE) as StyleKind[];

export type Look = Record<StyleKind, string> & { plate: string };

/** Each car leaves the factory in a colour of its own, which comes with the car. */
export const FACTORY: Record<CarId, Look> = {
  coupe: { paint: 'red', finish: 'metallic', rims: 'twin5', glow: 'none', flame: 'blue', plate: PLATE_FIRST },
  zip: { paint: 'sky', finish: 'metallic', rims: 'twin5', glow: 'none', flame: 'blue', plate: PLATE_FIRST },
  mini: { paint: 'white', finish: 'gloss', rims: 'twin5', glow: 'none', flame: 'blue', plate: PLATE_FIRST },
  midsuv: { paint: 'teal', finish: 'metallic', rims: 'twin5', glow: 'none', flame: 'blue', plate: PLATE_FIRST },
  ladder: { paint: 'forest', finish: 'metallic', rims: 'twin5', glow: 'none', flame: 'blue', plate: PLATE_FIRST },
  drift: { paint: 'white', finish: 'gloss', rims: 'twin5', glow: 'none', flame: 'blue', plate: PLATE_FIRST },
  track: { paint: 'amber', finish: 'gloss', rims: 'twin5', glow: 'none', flame: 'blue', plate: PLATE_FIRST },
  hyper: { paint: 'graphite', finish: 'metallic', rims: 'twin5', glow: 'none', flame: 'blue', plate: PLATE_FIRST },
};

/** The option with this name, or the first one. */
export const option = <K extends StyleKind>(kind: K, id: string): (typeof STYLE)[K][number] =>
  ((STYLE[kind] as readonly Option[]).find((o) => o.id === id) ?? STYLE[kind][0]) as (typeof STYLE)[K][number];

/** Capital letters, digits and single spaces, as on a real plate. */
export const cleanPlate = (text: string): string => text.toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/ +/g, ' ').trimStart().slice(0, PLATE_MAX);
