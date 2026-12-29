import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, UnsignedByteType } from 'three';
import asphalt from '../assets/asphalt.avif';
import brick from '../assets/brick.avif';
import closed from '../assets/closed.avif';
import concrete from '../assets/concrete.avif';
import lee from '../assets/lee.avif';
import peaks from '../assets/peaks.avif';
import rock from '../assets/rock.avif';
import shape from '../assets/shape.avif';
import soil from '../assets/soil.avif';
import sun from '../assets/sun.avif';
import trees from '../assets/trees.avif';
import turf from '../assets/turf.avif';
import wall from '../assets/wall.avif';
import wear from '../assets/wear.avif';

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
  /** Clouds: how bright they are with the light on the right, ahead, above; on the left, behind, and how solid. */
  uCloudSun: { value: dot(0, 0, 0, 0, false) },
  uCloudLee: { value: dot(0, 0, 0, 0, false) },
  /** Closed cloud from below, brightness only. */
  uClosed: { value: dot(161, 161, 161, 255, false) },
  uRock: { value: dot(134, 134, 134, 255, true) },
  uStones: { value: dot(134, 134, 134, 255, true) },
  uTurf: { value: dot(134, 150, 90, 255, true) },
  uSoil: { value: dot(150, 134, 118, 255, true) },
  /** Relief: how far it leans across and up, and its brightness round one half. */
  uAsphalt: { value: dot(128, 128, 128, 255, false) },
  uBrick: { value: dot(128, 128, 128, 255, false) },
  uConcrete: { value: dot(128, 128, 128, 255, false) },
  /** One lane, 16 m long: stains, cracks, tar. */
  uWear: { value: dot(128, 0, 0, 255, false) },
};

const FILES: [keyof typeof pictures, string, srgb: boolean, tiled: boolean][] = [
  ['uTrees', trees, true, false], ['uShape', shape, false, false], ['uPeaks', peaks, false, true],
  ['uRock', rock, true, true], ['uStones', wall, true, true], ['uTurf', turf, true, true], ['uSoil', soil, true, true],
  ['uCloudSun', sun, false, true], ['uCloudLee', lee, false, true], ['uClosed', closed, false, true],
  ['uAsphalt', asphalt, false, true], ['uBrick', brick, false, true], ['uConcrete', concrete, false, true], ['uWear', wear, false, true],
];

/** Once round the horizon: they repeat sideways only. */
const ROUND = new Set<string>(['uPeaks', 'uCloudSun', 'uCloudLee', 'uClosed']);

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
      if (tiled && !ROUND.has(name)) {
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
