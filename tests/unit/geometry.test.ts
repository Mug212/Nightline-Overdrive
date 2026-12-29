import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { PLATE_FIRST, RIMS } from '../../src/config/style';
import { CAR_IDS, CARS, VEHICLES } from '../../src/config/vehicles';
import { distantGeometry, LETTERS, trafficGeometry } from '../../src/render/carGeometry';
import { heroGeometry, heroWheel } from '../../src/render/heroes';
import { World } from '../../src/render/World';

const count = (g: BufferGeometry): number => (g.index ? g.index.count : g.attributes.position!.count) / 3;

/** One bad normal turns into a white block in the wet road, so none may exist. */
const sound = (name: string, g: BufferGeometry): void => {
  const p = g.attributes.position!.array, n = g.attributes.normal!.array;
  let bad = 0;
  for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i]!)) bad++;
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!);
    if (!(l > 0.9 && l < 1.1)) bad++;
  }
  expect(bad, name).toBe(0);
};

/** Signed volume is positive when faces look outward. */
const volume = (g: BufferGeometry): number => {
  const p = g.attributes.position!.array, id = g.index!.array;
  let v = 0;
  for (let i = 0; i < id.length; i += 3) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2].flatMap((k) => [0, 1, 2].map((c) => p[id[i + k]! * 3 + c]!)) as [number, number, number, number, number, number, number, number, number];
    v += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return v;
};

describe('generated shapes', () => {
  it('has distant vehicles of a few boxes that fill the same outline', () => {
    for (const v of VEHICLES) {
      const dot = distantGeometry(v.kind), far = trafficGeometry(v.kind, 0);
      sound(`${v.kind} distant`, dot);
      expect(count(dot), v.kind).toBeLessThan(220);
      dot.computeBoundingBox();
      far.computeBoundingBox();
      for (const k of ['x', 'y', 'z'] as const) for (const end of ['min', 'max'] as const) {
        expect(Math.abs(dot.boundingBox![end][k] - far.boundingBox![end][k]), `${v.kind} ${end} ${k}`).toBeLessThan(0.3);
      }
    }
  });
  it('has sound vehicles inside their budget', () => {
    for (const v of VEHICLES) {
      const near = trafficGeometry(v.kind, 0.62), far = trafficGeometry(v.kind, 0);
      sound(`${v.kind} near`, near);
      sound(`${v.kind} far`, far);
      expect(count(near), v.kind).toBeLessThan(9900);
      expect(count(far), v.kind).toBeLessThan(2700);
      expect(volume(near), v.kind).toBeGreaterThan(1);
      near.computeBoundingBox();
      const b = near.boundingBox!;
      // What you see must match what you hit.
      expect(b.max.z - b.min.z, `${v.kind} length`).toBeGreaterThan(v.halfL * 2 - 0.15);
      expect(b.max.z - b.min.z, `${v.kind} length`).toBeLessThan(v.halfL * 2 + 0.3);
      expect(b.max.y, `${v.kind} height`).toBeLessThan(v.height + 0.45);
      expect(b.min.y, `${v.kind} on the ground`).toBeGreaterThan(-0.05);
    }
  });

  it.each(CAR_IDS)('has a sound player car: %s', (id) => {
    const car = CARS[id], g = heroGeometry(id, PLATE_FIRST);
    sound(id, g);
    if (process.env.SIZES) console.info(id, Math.round(count(g)));
    expect(count(g)).toBeLessThan(16000);
    expect(volume(g)).toBeGreaterThan(1);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    // What you see must match what you hit.
    expect(max.z - min.z).toBeGreaterThan(car.halfL * 2 - 0.15);
    expect(max.z - min.z).toBeLessThan(car.halfL * 2 + 0.32);
    expect(max.y).toBeLessThan(car.height + 0.25);
    expect(min.y).toBeGreaterThan(0.03);
    for (const rim of RIMS) for (const side of [-1, 1]) for (const blur of [false, true]) sound(rim.id, heroWheel(id, side, blur, rim));
  });

  it('can write every letter and digit on a plate', () => {
    expect([...LETTERS].sort().join('')).toBe('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    const bare = count(heroGeometry('coupe', ' '));
    expect(count(heroGeometry('coupe', 'QWERTYU'))).toBeGreaterThan(bare + 40);
  });

  it.each(['temperate', 'india', 'desert', 'tropic', 'himalaya', 'alpine'] as const)('has a sound roadside: %s', (land) => {
    const near: number[] = [], far: number[] = [];
    for (const s of new World(7, land).list()) {
      sound('chunk', s.near);
      const green = s.leaves ? count(s.leaves) : 0;
      if (s.leaves) sound('leaves', s.leaves);
      near.push(count(s.near) + green);
      far.push(s.far.drawRange.count / 3 + green);
    }
    if (process.env.SIZES) console.info(land, 'near', near.map(Math.round).join(' '), '\nfar', far.map(Math.round).join(' '));
    // The pass has one shape for each kind of piece and each side the mountain can be on.
    expect(near.length).toBe(land === 'alpine' ? 16 : 15);
    expect(Math.max(...near)).toBeLessThan(17500);
    expect(Math.max(...far)).toBeLessThan(9500);
  });
});
