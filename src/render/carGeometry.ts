import type { BufferGeometry } from 'three';
import { PLAYER_CAR, VEHICLES, type VehicleKind } from '../config/vehicles';
import { GeoBuilder } from './GeoBuilder';

/** aPart values, read by the car shader. */
export const PART = { TRIM: 0, PAINT: 1, HEAD: 2, TAIL: 3, LEFT: 4, RIGHT: 5 } as const;

const WHITE = '#ffffff';
const GLASS = '#0a0f18';
const RUBBER = '#0b0d11';
const HUB = '#59616e';

/** Nose points to -z. Grey-box shapes with true sizes; the lofted bodies come in Phase 2. */
export const trafficGeometry = (kind: VehicleKind): BufferGeometry => {
  const spec = VEHICLES.find((v) => v.kind === kind)!;
  const L = spec.halfL * 2;
  const W = spec.halfW * 2;
  const H = spec.height;
  const g = new GeoBuilder();
  if (kind === 'semi') {
    g.taper(-L / 2 + 1.35, 2.5, 2.2, 0.15, 0.55, 3.0, W, W * 0.92, WHITE, PART.PAINT);
    g.box(0, 2.25, -L / 2 + 0.12, W * 0.84, 0.95, 0.12, GLASS);
    g.box(0, H / 2 + 0.55, 1.5, W, H - 1.1, L - 3.2, '#8b95a5');
    g.box(0, 0.85, 1.5, W * 0.9, 0.35, L - 3.4, '#1a1f28');
    for (let z = -L / 2 + 4; z < L / 2; z += 2.6) {
      for (const s of [-1, 1]) g.box((s * W) / 2, 1.18, z, 0.05, 0.1, 0.3, '#ffb14a', PART.HEAD);
    }
    for (const z of [-L / 2 + 1.3, -L / 2 + 3.4, L / 2 - 2.6, L / 2 - 1.3]) wheels(g, W, z, 0.5);
  } else if (kind === 'bus') {
    g.taper(0, L, L * 0.985, 0, 0.35, H, W, W * 0.95, WHITE, PART.PAINT);
    for (const s of [-1, 1]) g.box((s * W) / 2, H * 0.64, 0, 0.05, H * 0.3, L * 0.9, '#e8c890', PART.HEAD);
    g.box(0, H * 0.62, -L / 2 - 0.01, W * 0.86, H * 0.36, 0.06, GLASS);
    for (const z of [-L / 2 + 2.4, L / 2 - 2.8]) wheels(g, W, z, 0.48);
  } else {
    const van = kind === 'van';
    const tall = kind === 'suv' || van;
    const belt = van ? 1.15 : tall ? 0.98 : 0.8;
    const y0 = tall ? 0.32 : 0.24;
    g.taper(0, L, L * 0.955, 0, y0, belt, W * 0.97, W, WHITE, PART.PAINT);
    const cabin = van
      ? { z: 0.35, b: L * 0.8, t: L * 0.7, shift: 0.18 }
      : kind === 'sedan' || kind === 'police'
        ? { z: 0.22, b: L * 0.56, t: L * 0.32, shift: 0.05 }
        : { z: 0.42, b: L * 0.66, t: L * 0.48, shift: 0.12 };
    g.taper(cabin.z, cabin.b, cabin.t, cabin.shift, belt, H - 0.05, W * 0.93, W * 0.74, GLASS);
    g.taper(cabin.z + cabin.shift, cabin.t * 1.02, cabin.t * 0.96, 0, H - 0.07, H, W * 0.76, W * 0.7, WHITE, PART.PAINT);
    if (kind === 'police') {
      g.box(-0.3, H + 0.07, cabin.z, 0.5, 0.13, 0.26, '#ff2b1f');
      g.box(0.3, H + 0.07, cabin.z, 0.5, 0.13, 0.26, '#2f6bff');
    }
    const r = tall ? 0.36 : 0.32;
    for (const z of [-L * 0.31, L * 0.31]) wheels(g, W, z, r);
  }
  shadow(g, W, L);
  const y = kind === 'semi' ? 0.95 : kind === 'bus' ? 0.85 : spec.height * 0.45;
  lamps(g, W, L, y, kind === 'semi' || kind === 'bus' ? 0.42 : 0.4);
  // Number plate and rear bumper shadow line give the tail some scale.
  g.box(0, y - 0.2, L / 2 + 0.01, 0.5, 0.12, 0.03, '#c9cfd8');
  return g.build();
};

/** Hard contact shadow. Soft baked blobs replace it in Phase 2. */
const shadow = (g: GeoBuilder, W: number, L: number): void =>
  void g.quad([-W * 0.54, 0.015, -L * 0.52], [-W * 0.54, 0.015, L * 0.52], [W * 0.54, 0.015, L * 0.52], [W * 0.54, 0.015, -L * 0.52], '#010204');

const wheels = (g: GeoBuilder, W: number, z: number, r: number): void => {
  for (const s of [-1, 1]) g.wheel(s * (W / 2 - 0.12), r, z, r, 0.26, RUBBER, HUB, 10);
};

const lamps = (g: GeoBuilder, W: number, L: number, y: number, w: number): void => {
  for (const s of [-1, 1]) {
    const blink = s < 0 ? PART.LEFT : PART.RIGHT;
    const x = s * (W / 2 - w / 2 - 0.05);
    g.box(x, y, -L / 2 - 0.01, w, 0.15, 0.06, WHITE, PART.HEAD);
    g.box(x, y + 0.04, L / 2 + 0.01, w, 0.15, 0.06, WHITE, PART.TAIL);
    g.box(s * (W / 2 - 0.07), y - 0.12, L / 2 + 0.015, 0.16, 0.12, 0.07, WHITE, blink);
    g.box(s * (W / 2 - 0.05), y - 0.12, -L / 2 - 0.015, 0.14, 0.12, 0.07, WHITE, blink);
  }
};

/** The player's body without wheels, so it can lean over them. */
export const heroGeometry = (): BufferGeometry => {
  const L = PLAYER_CAR.halfL * 2;
  const W = PLAYER_CAR.halfW * 2;
  const H = PLAYER_CAR.height;
  const g = new GeoBuilder();
  g.taper(0, L * 0.98, L, 0, 0.17, 0.42, W * 0.9, W * 0.98, '#10141c');
  // Bonnet falls to the nose, haunches rise over the rear wheels.
  g.hexa(
    [[-W * 0.44, 0.34, -L / 2], [W * 0.44, 0.34, -L / 2], [W * 0.49, 0.34, 0.1], [-W * 0.49, 0.34, 0.1]],
    [[-W * 0.4, 0.58, -L / 2 + 0.14], [W * 0.4, 0.58, -L / 2 + 0.14], [W * 0.46, 0.84, 0.1], [-W * 0.46, 0.84, 0.1]],
    WHITE, PART.PAINT,
  );
  g.hexa(
    [[-W * 0.49, 0.34, 0.1], [W * 0.49, 0.34, 0.1], [W * 0.48, 0.4, L / 2], [-W * 0.48, 0.4, L / 2]],
    [[-W * 0.46, 0.84, 0.1], [W * 0.46, 0.84, 0.1], [W * 0.46, 0.93, L / 2 - 0.1], [-W * 0.46, 0.93, L / 2 - 0.1]],
    WHITE, PART.PAINT,
  );
  g.taper(0.38, 2.5, 1.15, 0.12, 0.82, H - 0.04, W * 0.84, W * 0.6, GLASS);
  g.taper(0.5, 1.2, 1.1, 0, H - 0.06, H, W * 0.62, W * 0.56, WHITE, PART.PAINT);
  g.box(0, 1.09, L / 2 - 0.16, W * 0.92, 0.04, 0.3, '#151a23');
  for (const s of [-1, 1]) {
    g.box(s * W * 0.32, 1.0, L / 2 - 0.16, 0.05, 0.18, 0.16, '#151a23');
    g.box(s * W * 0.52, 0.9, -0.42, 0.2, 0.12, 0.16, WHITE, PART.PAINT);
    g.box(s * W * 0.31, 0.53, -L / 2 + 0.05, 0.46, 0.09, 0.1, WHITE, PART.HEAD);
    g.box(s * W * 0.22, 0.27, L / 2 + 0.02, 0.17, 0.1, 0.08, '#5b6472');
  }
  // One full-width light bar, so the player's own car is never confused with traffic.
  g.box(0, 0.76, L / 2 + 0.005, W * 0.86, 0.075, 0.06, WHITE, PART.TAIL);
  g.box(0, 0.55, L / 2 + 0.005, 0.5, 0.12, 0.05, '#c9cfd8');
  return g.build();
};

export const heroShadow = (): BufferGeometry => {
  const g = new GeoBuilder();
  shadow(g, PLAYER_CAR.halfW * 2, PLAYER_CAR.halfL * 2);
  return g.build();
};

export const wheelGeometry = (): BufferGeometry =>
  new GeoBuilder().wheel(0, 0, 0, PLAYER_CAR.wheelR, 0.28, RUBBER, '#7c8696', 18).build();
