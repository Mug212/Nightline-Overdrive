/** Road geometry shared by the simulation and the renderer. Fixed at build time. */
export const LANE_W = 3.6;
export const LANES = 4;
export const HALF_ROAD = (LANE_W * LANES) / 2;
/** The barrier is close on purpose: a wide shoulder would be a safe place to farm near misses. */
export const BARRIER_D = HALF_ROAD + 0.6;

/** Length of one piece of roadside, m. Tunnels begin and end where a piece does. */
export const CHUNK_LENGTH = 160;
/** What stands beside the road, in turn. */
export type District = 'downtown' | 'midtown' | 'bridge' | 'industrial' | 'park';
export const ORDER: readonly District[] = ['downtown', 'midtown', 'bridge', 'industrial', 'park'];
/** Pieces in one district: about 1.4 km. */
const RUN = 9;
export const DISTRICT_LENGTH = RUN * CHUNK_LENGTH;
export const districtOf = (slot: number): District => ORDER[Math.floor(Math.max(0, slot) / RUN) % ORDER.length]!;

export const laneCentre = (lane: number): number => (lane - (LANES - 1) / 2) * LANE_W;

/**
 * Visual curves and hills as sums of sines, sampled by the vertex shader and the camera.
 * Radius of curvature is 1 / (A·w²). Hills stay gentle enough that a crest never hides
 * traffic closer than about 450 m.
 */
export const BEND = {
  amp: [62, 16, 3.4, 0.9],
  freq: [(2 * Math.PI) / 1730, (2 * Math.PI) / 910, (2 * Math.PI) / 1390, (2 * Math.PI) / 720],
};

/**
 * Which road this is. The plain one only sweeps. The pass climbs through hairpins, as above Gulmarg and
 * Pahalgam. Set by Sim.reset, read by everything that asks for the shape of the road.
 */
export type RouteId = 'plain' | 'pass';
export const route: { id: RouteId } = { id: 'plain' };

/** Pieces after which the whole road repeats. */
export const LAP = ORDER.length * RUN;
/** A hairpin fills one piece of road. Between two of them lie two pieces of straight climb. */
const HAIRPINS = [11, 14, 17, 20, 28, 31, 34, 37];
/** Where the mountain ends. Late enough that its flat top does not hang over the last hairpins. */
const LEAVE = 41;
export const HAIRPIN = {
  /** Radians turned in one, and the share of it at each end where the wheel goes over. */
  turn: 2.9, ease: 0.25,
  /** Climb on the straights and in the bends themselves. */
  grade: 0.085, bendGrade: 0.045,
} as const;
/** Tightest radius, m. */
export const HAIRPIN_R = (CHUNK_LENGTH * (1 - HAIRPIN.ease)) / HAIRPIN.turn;

/**
 * What a piece of the pass is. hill says on which side the slope goes up: 1 right, -1 left. The other
 * side falls away. A hairpin turns toward the hill, so the sides change over in it. On enter and leave the
 * mountain rises out of the flat and sinks back into it.
 */
export type Pass = 'open' | 'enter' | 'leave' | 'hairpin' | 'after' | 'before' | 'ledge';
export interface PassPiece { kind: Pass; hill: 1 | -1 }
const PASS: PassPiece[] = Array.from({ length: LAP }, (_, k) => {
  const hill = HAIRPINS.filter((h) => h < k).length % 2 ? -1 : 1;
  const kind: Pass = HAIRPINS.includes(k) ? 'hairpin' : HAIRPINS.includes(k - 1) ? 'after' : HAIRPINS.includes(k + 1) ? 'before' : k === RUN ? 'enter' : k === LEAVE ? 'leave' : k > RUN && k < LEAVE ? 'ledge' : 'open';
  return { kind, hill };
});
export const passPiece = (slot: number): PassPiece => PASS[((slot % LAP) + LAP) % LAP]!;
export const isHairpin = (slot: number): boolean => route.id === 'pass' && passPiece(slot).kind === 'hairpin';

const ease = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Curvature of the road at a distance, 1/m. Positive bends right. */
export const curvatureAt = (s: number): number => {
  let k = 0;
  for (let i = 0; i < 2; i++) k -= BEND.amp[i]! * BEND.freq[i]! ** 2 * Math.sin(BEND.freq[i]! * s);
  if (route.id === 'pass') {
    const slot = Math.floor(s / CHUNK_LENGTH), u = s / CHUNK_LENGTH - slot, p = passPiece(slot);
    if (p.kind === 'hairpin') k += (p.hill / HAIRPIN_R) * ease(u / HAIRPIN.ease) * ease((1 - u) / HAIRPIN.ease);
    // Along the mountain the road follows every fold of the slope.
    else if (p.kind === 'ledge') k += Math.sin(u * 2 * Math.PI) / 210;
  }
  return k;
};
/** Compass-like heading of the plain road at a distance, radians. Positive points right. */
const sweep = (s: number): number => {
  let k = 0;
  for (let i = 0; i < 2; i++) k += BEND.amp[i]! * BEND.freq[i]! * Math.cos(BEND.freq[i]! * s);
  return Math.atan(k);
};
/** Heading of the road. The light and the peaks turn by this. */
export const headingAt = (s: number): number => {
  let h = sweep(s);
  if (route.id === 'pass') {
    const slot = Math.floor(s / CHUNK_LENGTH), u = s / CHUNK_LENGTH - slot, p = passPiece(slot);
    // Two hairpins in a row undo each other, so before one the road points either forward or almost back.
    if (p.hill < 0) h += HAIRPIN.turn;
    if (p.kind === 'hairpin') h += p.hill * turned(u);
    else if (p.kind === 'ledge') h += ((1 - Math.cos(u * 2 * Math.PI)) * CHUNK_LENGTH) / (2 * Math.PI * 210);
  }
  return h;
};
/** Radians turned in a hairpin so far. The integral of its curvature. */
const turned = (u: number): number => {
  const e = HAIRPIN.ease, top = HAIRPIN.turn / (1 - e);
  const part = (t: number): number => e * (t ** 3 - t ** 4 / 2);
  return u < e ? top * part(u / e) : u > 1 - e ? HAIRPIN.turn - top * part((1 - u) / e) : top * (e / 2 + u - e);
};

const gradeOf = (slot: number): number => {
  const { kind } = passPiece(slot);
  return kind === 'open' || kind === 'leave' ? 0 : kind === 'hairpin' ? HAIRPIN.bendGrade : HAIRPIN.grade;
};
/** Metres climbed per metre driven. The waves of the plain road come on top of the climb of the pass. */
export const gradeAt = (s: number): number => {
  let g = 0;
  for (let i = 2; i < 4; i++) g += BEND.amp[i]! * BEND.freq[i]! * Math.cos(BEND.freq[i]! * s);
  if (route.id === 'pass') {
    const at = s / CHUNK_LENGTH - 0.5, slot = Math.floor(at), t = at - slot;
    g += gradeOf(slot) * (1 - t) + gradeOf(slot + 1) * t;
  }
  return g;
};

/**
 * How fast anyone may go here so as to make the next hairpin, m/s, when they brake for it by decel.
 * way is the direction of travel. Infinity where no hairpin is near.
 */
export const bendLimit = (s: number, corner: number, decel: number, way: 1 | -1 = 1): number => {
  if (route.id !== 'pass') return Infinity;
  const slot = Math.floor(s / CHUNK_LENGTH);
  for (let k = 0; k < 4; k++) {
    const at = slot + k * way;
    if (passPiece(at).kind !== 'hairpin') continue;
    // The first and the last few metres of the piece are still almost straight.
    const from = (at + 0.12) * CHUNK_LENGTH, to = (at + 0.86) * CHUNK_LENGTH;
    const away = way > 0 ? from - s : s - to;
    if (away <= 0 && (way > 0 ? s < to : s > from)) return corner;
    if (away > 0) return Math.sqrt(corner * corner + 2 * decel * away);
  }
  return Infinity;
};
/** The first distance from s on where nothing within length metres is part of a hairpin, and none ends less than clear metres before. */
export const straightFrom = (s: number, length: number, clear: number): number => {
  if (route.id !== 'pass') return s;
  let at = s;
  for (let k = Math.floor((at - clear) / CHUNK_LENGTH); k * CHUNK_LENGTH < at + length + 40 && k < s / CHUNK_LENGTH + LAP; k++) {
    if (passPiece(k).kind === 'hairpin') at = Math.max(at, (k + 1) * CHUNK_LENGTH + clear);
  }
  return at;
};
