import { describe, expect, it } from 'vitest';
import { areas, inMiles, landFor, langFor, localName, routeFor, shopWords, signColour, thirdName, type Lang } from '../../src/config/places';
import { CITIES, distanceKm, searchCities } from '../../src/services/cities';
import { ROADS } from '../../src/ui/WeatherPanel';

const LANGS = 'en hi mr bn ta te kn ml gu pa od ur ne ja zh tw ko ar es fr de it pt ru th tr vi id el fa'.split(' ') as Lang[];

describe('places', () => {
  it('every Indian city has a name in the script of its state', () => {
    // English is the official language in Shillong, and Imphal's own script is missing on many phones.
    const missing = CITIES.filter((c) => c.country === 'IN' && !localName(c.name, 'IN')).map((c) => c.name);
    expect(missing).toEqual(['Shillong', 'Imphal']);
  });
  it('no local name belongs to a city that is not in the table', () => {
    for (const [name, country, local] of [['Mumbai', 'IN', 'मुंबई'], ['Chennai', 'IN', 'சென்னை'], ['Tokyo', 'JP', '東京'], ["Xi'an", 'CN', '西安'], ['Abu Dhabi', 'AE', 'أبوظبي'], ['Goa', 'IN', 'गोंय'], ['London', 'GB', '']] as const) {
      expect(localName(name, country)).toBe(local);
    }
  });
  it('writes signs in Kashmir three times', () => {
    expect([localName('Gulmarg', 'IN'), thirdName('Gulmarg', 'IN'), langFor('IN', 'Gulmarg')]).toEqual(['گلمرگ', 'गुलमर्ग', 'ur']);
    expect(thirdName('Mumbai', 'IN')).toBe('');
  });
  it('has every famous road in the table', () => {
    for (const r of ROADS) expect(searchCities(r)[0]?.name).toBe(r);
  });
  it('has sixteen words for the shops of every language', () => {
    for (const l of LANGS) expect(shopWords(l).filter((w) => w.trim()), l).toHaveLength(16);
  });
  it('knows which language is spoken where', () => {
    expect(['Mumbai', 'Chennai', 'Kolkata', 'Delhi'].map((c) => langFor('IN', c))).toEqual(['mr', 'ta', 'bn', 'hi']);
    expect(langFor('IN', 'Some village', 'Kochi')).toBe('ml');
    expect([langFor('JP', 'Tokyo'), langFor('BR', 'Recife'), langFor('GB', 'London')]).toEqual(['ja', 'pt', 'en']);
  });
  it('every named area lies close to a listed city', () => {
    expect(areas.length).toBeGreaterThan(80);
    for (const a of areas) {
      expect(a.name, JSON.stringify(a)).toMatch(/^[ -ɏ]+$/);
      expect(Math.min(...CITIES.map((c) => distanceKm(a, c))), a.name).toBeLessThan(66);
    }
  });
  it('sends only Gulmarg and the Pahalgam side over the pass', () => {
    const at = (lat: number, lon: number): string[] => { const l = landFor('IN', { lat, lon }); return [l, routeFor(l)]; };
    expect([at(34.05, 74.38), at(34.01, 75.31), at(34.3, 75.29)]).toEqual([['alpine', 'pass'], ['alpine', 'pass'], ['alpine', 'pass']]);
    expect([at(34.08, 74.8), at(34.15, 77.58), at(28.61, 77.21)]).toEqual([['himalaya', 'plain'], ['himalaya', 'plain'], ['india', 'plain']]);
    expect(landFor('CH', { lat: 34.05, lon: 74.38 })).toBe('temperate');
  });

  it('countries get their own land, sign colour and unit', () => {
    expect([landFor('IN'), landFor('AE'), landFor('TH'), landFor('DE')]).toEqual(['india', 'desert', 'tropic', 'temperate']);
    expect([[34.08, 74.8], [34.15, 77.58], [31.1, 77.17], [27.33, 88.61], [28.61, 77.21], [32.73, 74.86], [30.73, 76.78]].map(([lat, lon]) => landFor('IN', { lat: lat!, lon: lon! }))).toEqual(['himalaya', 'himalaya', 'himalaya', 'himalaya', 'india', 'india', 'india']);
    expect(signColour('DE')).not.toBe(signColour('IN'));
    expect([inMiles('US'), inMiles('IN')]).toEqual([true, false]);
  });
});
