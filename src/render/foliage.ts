/**
 * The plants in src/assets/trees.avif. Each one is a flat card that turns toward the eye, so a whole
 * tree costs two triangles. art/sheet.py lays the picture out and has the same numbers.
 */
const W = 2048, H = 1024;

export interface PlantCard {
  /** Corner values in the picture: left, bottom, right, top. */
  uv: readonly [number, number, number, number];
  /** What the picture shows, m. */
  w: number;
  h: number;
}
const card = (x: number, y: number, pw: number, ph: number, w: number, h: number): PlantCard => {
  // A little inside, or the neighbours in the sheet show at the edge when the picture is drawn small.
  const p = 6, foot = 0.75;
  return { uv: [(x + p) / W, 1 - (y + ph - foot) / H, (x + pw - p) / W, 1 - (y + p) / H], w: w * (1 - (2 * p) / pw), h: h * (1 - (p + foot) / ph) };
};

export const PLANTS = {
  deodar: card(0, 0, 256, 512, 11, 22),
  spruce: card(256, 0, 256, 512, 11.2, 22.4),
  kail: card(512, 0, 256, 512, 11.2, 22.4),
  poplar: card(768, 0, 256, 512, 10.5, 21),
  eucalyptus: card(1024, 0, 256, 512, 10, 20),
  snag: card(1280, 0, 256, 512, 7.2, 14.4),
  bamboo: card(1536, 0, 256, 384, 8.8, 13.2),
  reeds: card(1536, 388, 256, 124, 2.6, 1.9),
  bush: card(1792, 0, 256, 150, 3.6, 2.1),
  oleander: card(1792, 154, 256, 156, 3.6, 2.2),
  grass: card(1792, 314, 256, 128, 2.4, 1.2),
  neem: card(0, 512, 512, 512, 13.4, 13.4),
  chinar: card(512, 512, 512, 512, 13, 13),
  willow: card(1024, 512, 512, 432, 11.4, 9.6),
  apple: card(1536, 512, 512, 432, 5.4, 4.556),
} as const;
export type Plant = keyof typeof PLANTS;
