import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, UnsignedByteType } from 'three';
import peaks from '../assets/peaks.webp';
import rock from '../assets/rock.webp';
import shape from '../assets/shape.webp';
import soil from '../assets/soil.webp';
import trees from '../assets/trees.webp';
import turf from '../assets/turf.webp';
import wall from '../assets/wall.webp';

/** One dot of colour that stands in until the real picture is there, and for good if it never comes. */
const dot = (r: number, g: number, b: number, a: number, srgb: boolean): Texture => {
  const t = new DataTexture(new Uint8Array([r, g, b, a]), 1, 1, RGBAFormat, UnsignedByteType);
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.needsUpdate = true;
  return t;
};

/** The pictures made by the scripts in art/. Without them trees and far mountains are missing, and nothing else is. */
export const pictures = {
  /** Colour and outline of every plant, and which way each spot of it faces. */
  uTrees: { value: dot(0, 0, 0, 0, true) },
  uShape: { value: dot(128, 160, 255, 255, false) },
  /** The snow peaks round the valley: across, up, what it is made of, how near. */
  uPeaks: { value: dot(128, 255, 0, 0, false) },
  uRock: { value: dot(134, 134, 134, 255, true) },
  uStones: { value: dot(134, 134, 134, 255, true) },
  uTurf: { value: dot(134, 150, 90, 255, true) },
  uSoil: { value: dot(150, 134, 118, 255, true) },
};

const FILES: [keyof typeof pictures, string, srgb: boolean, tiled: boolean][] = [
  ['uTrees', trees, true, false], ['uShape', shape, false, false], ['uPeaks', peaks, false, true],
  ['uRock', rock, true, true], ['uStones', wall, true, true], ['uTurf', turf, true, true], ['uSoil', soil, true, true],
];

const load = async (url: string): Promise<HTMLImageElement> => {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
};

/** Fetches them all. Returns the names of those that did not come. */
export const loadPictures = async (): Promise<string[]> => {
  const missing: string[] = [];
  await Promise.all(FILES.map(async ([name, url, srgb, tiled]) => {
    try {
      const t = new Texture(await load(url));
      t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
      t.minFilter = LinearMipmapLinearFilter;
      t.magFilter = LinearFilter;
      if (tiled) t.wrapS = RepeatWrapping;
      if (tiled && name !== 'uPeaks') {
        t.wrapT = RepeatWrapping;
        // The ground is seen at a flat angle.
        t.anisotropy = 4;
      }
      t.needsUpdate = true;
      pictures[name].value = t;
    } catch {
      missing.push(name);
    }
  }));
  return missing;
};
