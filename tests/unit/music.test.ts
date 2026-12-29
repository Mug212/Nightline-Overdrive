import { describe, expect, it } from 'vitest';
import { arrange, type Mood, onGrid } from '../../src/audio/Band';
import { BEAT, CHORDS, SONG, SONG_RECIPES, STEMS, type Stem } from '../../src/audio/music';

const playing = (m: Partial<Mood>): string[] => {
  const g = arrange({ scene: 'drive', combo: 1, overdrive: false, pace: 0.5, ...m }, {} as Record<Stem, number>);
  return STEMS.filter((s) => g[s] > 0);
};

describe('the song', () => {
  it('has layers of exactly the same length, a whole number of beats', () => {
    for (const [name, make] of SONG_RECIPES) {
      if (!(STEMS as readonly string[]).includes(name)) continue;
      const job = make();
      let r = job.next();
      while (!r.done) r = job.next();
      expect(r.value.ch[0]!.length / r.value.sr, name).toBe(SONG);
    }
    expect(SONG / BEAT).toBeCloseTo(CHORDS.length * 4, 9);
  });
  it('adds a layer at x1, x3, x5 and x8, and everything in OVERDRIVE', () => {
    expect(playing({ combo: 1 })).toEqual(['pad', 'bass']);
    expect(playing({ combo: 3 })).toEqual(['pad', 'bass', 'drums']);
    expect(playing({ combo: 5 })).toEqual(['pad', 'bass', 'drums', 'arp']);
    expect(playing({ combo: 9 })).toEqual(['pad', 'bass', 'drums', 'arp', 'lead']);
    expect(playing({ combo: 10, overdrive: true })).toEqual([...STEMS]);
  });
  it('leaves only the chord after a crash, and no drums on the menu', () => {
    expect(playing({ scene: 'wreck', combo: 9 })).toEqual(['pad']);
    expect(playing({ scene: 'menu', combo: 9 })).not.toContain('drums');
  });
  it('puts changes on the beat, never in the past', () => {
    for (let now = 0; now < 5; now += 0.0137) {
      const at = onGrid(now, 0.08, BEAT, 0.03);
      expect(at).toBeGreaterThanOrEqual(now + 0.03 - 1e-5);
      expect(at - now).toBeLessThan(BEAT + 0.031);
      const beats = (at - 0.08) / BEAT;
      expect(Math.abs(beats - Math.round(beats))).toBeLessThan(1e-6);
    }
  });
});
