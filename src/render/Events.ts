import { type BufferGeometry, Group, type Material, Mesh, type MeshDepthMaterial } from 'three';
import { BARRIER_D, CHUNK_LENGTH, LANE_W, LANES, laneCentre } from '../config/road';
import { TUNING } from '../config/tuning';
import type { Traffic } from '../sim/Traffic';
import type { Glows } from './Glows';
import { FAC, GeoBuilder, type V3 } from './GeoBuilder';
import { DRAW, TUBE, world } from './uniforms';

const D = TUNING.director;
const STEEL = '#2a2f36';
const ORANGE = '#e0560f';
const WHITE = '#d9d9d3';
const AMBER = '#ff8a12';
/** The board with the big arrow: where it stands, and when each chevron is lit. */
const ARROW = { x: 5.7, s: D.worksTaper + 5, y: 2.75, phase: (c: number) => 0.36 - c * 0.18 };
/** Length of one plastic barrier, and which of them carry a lamp. */
const STEP = 2.5;
const runs = (k: number): number => k * 0.055;
/** Whether a flashing lamp is on. The world shader counts the same way. */
const flash = (phase: number): boolean => {
  const t = world.uTime.value * 1.15 - phase;
  return t - Math.floor(t) < 0.42;
};
/** Inner edge of the shut lane, s metres into the works. */
const edge = (s: number): number => {
  const inner = LANE_W + D.worksGrace;
  return s < D.worksTaper ? BARRIER_D + (inner - BARRIER_D) * (s / D.worksTaper) : inner;
};

/** What the set pieces put on the road: roadworks, a warning triangle and a tunnel. One mesh each, built once. */
export class Events {
  readonly group = new Group();
  private works: Mesh;
  private triangle: Mesh;
  private tunnel: Mesh;
  private closed: BufferGeometry;
  private open: BufferGeometry;

  constructor(mat: Material, depth: MeshDepthMaterial) {
    const add = (shape: BufferGeometry, shadow: boolean): Mesh => {
      const m = new Mesh(shape, mat);
      m.customDepthMaterial = depth;
      m.renderOrder = DRAW.HOUSES - 1;
      m.frustumCulled = false;
      m.castShadow = shadow;
      m.visible = false;
      this.group.add(m);
      return m;
    };
    const tube = tunnelShape();
    this.closed = tube.near;
    this.open = tube.far;
    this.works = add(worksShape(), true);
    this.triangle = add(triangleShape(), true);
    this.tunnel = add(this.closed, false);
  }

  set shaded(on: boolean) {
    this.works.receiveShadow = this.triangle.receiveShadow = this.tunnel.receiveShadow = on;
  }

  /** Halos keep the lamps in sight long before the barriers themselves are more than a few pixels. */
  private shine(glows: Glows, z: number, side: number): void {
    for (let k = 0; k * STEP < D.worksTaper; k += 4) {
      if (flash(runs(k))) glows.add(side * (edge(k * STEP) + 0.32), 1.14, z - (k + 0.5) * STEP, 1, 0.5, 0.06, 1.5, 0.95);
    }
    for (let c = 0; c < 3; c++) {
      if (!flash(ARROW.phase(c))) continue;
      for (const y of [-0.6, 0, 0.6]) glows.add(side * (ARROW.x + 0.82 - c * 0.82 + (y ? 0.14 : -0.34)), ARROW.y + y, z - ARROW.s + 0.2, 1, 0.5, 0.06, 1.3, 0.7);
    }
  }

  /** s is the player's place. all shows everything once, so it is on the graphics card before a run. view is how far one can see. */
  update(traffic: Traffic, glows: Glows, s: number, driveSide: 1 | -1, view: number, fromAbove: boolean, all: boolean): void {
    const { works, tunnel } = traffic;
    const w = this.works, t = this.tunnel, h = this.triangle;
    w.visible = all || (works.on && works.s0 - s < view);
    w.position.z = s - works.s0;
    w.scale.x = works.side;
    if (w.visible && !all) this.shine(glows, w.position.z, works.side);
    t.visible = all || (tunnel.on && tunnel.s0 - s < view);
    t.position.z = s - tunnel.s0;
    t.scale.x = driveSide;
    // The helicopter looks in from above, so the lid comes off.
    t.geometry = fromAbove && !all ? this.open : this.closed;
    if (tunnel.on) world.uTunnel.value.set(s - tunnel.s0, s - tunnel.s1);
    else world.uTunnel.value.set(-1e5, 1e5);
    h.visible = all;
    for (const c of traffic.cars) {
      if (!c.active || !c.halted || c.s - s > view) continue;
      h.visible = true;
      h.position.set(c.d, 0, s - (c.s - c.halfL));
      h.scale.x = driveSide;
      break;
    }
  }
}

/** How far a spot is inside the tunnel, m. Negative outside. */
export const tunnelDepth = (z = 0): number => Math.min(world.uTunnel.value.x - z, z - world.uTunnel.value.y);

/** A traffic cone: seven sides and two white bands. */
const cone = (g: GeoBuilder, x: number, z: number, h = 0.72): void => {
  g.as(FAC.PLAIN);
  g.box(x, 0.02, z, h * 0.55, 0.04, h * 0.55, '#1c1c1d');
  const ring = (i: number, y: number): V3 => {
    const a = (i / 7) * Math.PI * 2, r = h * (0.2 - 0.17 * (y / h));
    return [x + Math.cos(a) * r, y, z - Math.sin(a) * r];
  };
  const cuts: [number, string][] = [[0, ORANGE], [0.36, WHITE], [0.54, ORANGE], [0.68, WHITE], [0.8, ORANGE], [1, '']];
  for (let k = 0; k < cuts.length - 1; k++) {
    const y0 = cuts[k]![0] * h + 0.03, y1 = cuts[k + 1]![0] * h + 0.03;
    for (let i = 0; i < 7; i++) g.quad(ring(i, y0), ring(i + 1, y0), ring(i + 1, y1), ring(i, y1), cuts[k]![1]);
  }
};

/** A red and white warning sign on a post, facing the driver. */
const warning = (g: GeoBuilder, x: number, z: number): void => {
  g.as(FAC.METAL);
  g.box(x, 1.2, z - 0.05, 0.07, 2.4, 0.07, '#8a9098');
  const tri = (r: number, dz: number, c: string, glow: number): void => {
    const y = 2.15;
    g.as(FAC.TUBE, glow);
    const a: V3 = [x - r, y - r * 0.62, z + dz], b: V3 = [x + r, y - r * 0.62, z + dz], t: V3 = [x, y + r * 1.12, z + dz];
    g.quad(a, b, t, t, c);
  };
  tri(0.62, 0.02, '#b3160f', 0.35);
  tri(0.42, 0.035, '#e8e6de', 0.3);
  // A worker, a spade and a heap, as on the real sign.
  g.as(FAC.PLAIN);
  const dot = (dx: number, y: number, w: number, h: number): void => {
    g.quad([x + dx - w, y - h, z + 0.05], [x + dx + w, y - h, z + 0.05], [x + dx + w, y + h, z + 0.05], [x + dx - w, y + h, z + 0.05], '#111');
  };
  dot(-0.04, 2.3, 0.035, 0.035);
  dot(-0.03, 2.14, 0.04, 0.11);
  dot(-0.07, 1.98, 0.022, 0.08);
  dot(0.04, 1.98, 0.022, 0.08);
  dot(0.1, 2.08, 0.07, 0.014);
  dot(0.2, 1.95, 0.07, 0.045);
};

/** The outer lane on the right is shut. Local z is 0 where the edge starts to move in, forward is -z. */
const worksShape = (): BufferGeometry => {
  const g = new GeoBuilder();
  const L = D.worksLength, T = D.worksTaper;
  // Plastic barriers full of water, one behind the other, right where the car is stopped.
  for (let k = 0; k * STEP < L; k++) {
    const s0 = k * STEP + 0.05, s1 = (k + 1) * STEP - 0.05;
    const c = k % 2 ? WHITE : ORANGE;
    const xa = edge(s0) + 0.04, xb = edge(s1) + 0.04;
    const slab = (y0: number, y1: number, i0: number, i1: number, w0: number, w1: number): void => {
      g.hexa(
        [[xb + i0, y0, -s1], [xb + i0 + w0, y0, -s1], [xa + i0 + w0, y0, -s0], [xa + i0, y0, -s0]],
        [[xb + i1, y1, -s1], [xb + i1 + w1, y1, -s1], [xa + i1 + w1, y1, -s0], [xa + i1, y1, -s0]],
        c,
      );
    };
    g.as(FAC.PLAIN);
    slab(0, 0.3, 0, 0.1, 0.56, 0.36);
    slab(0.3, 0.86, 0.1, 0.16, 0.36, 0.24);
    const lit = s0 < T ? k % 2 === 0 : k % 6 === 0;
    if (lit) {
      const x = xa + 0.28, z = -(s0 + s1) / 2;
      g.as(FAC.PLAIN);
      g.box(x, 0.93, z, 0.2, 0.16, 0.14, '#1a1b1d');
      // One after the other, so the light runs along the taper to the open lane.
      g.as(FAC.FLASH, s0 < T ? runs(k) : 0.5);
      g.box(x, 1.14, z, 0.28, 0.28, 0.12, AMBER);
    }
  }
  for (const z of [-L + 1, -L - 0.4]) for (let x = 4.9; x < 7.5; x += 0.8) cone(g, x, z);
  warning(g, BARRIER_D + 0.32, 60);
  warning(g, BARRIER_D + 0.32, 120);
  arrow(g, ARROW.x, -ARROW.s);
  mast(g, 6.75, -T - 22);
  digger(g, 5.95, -T - 46);
  // What was dug out, the pipes that go in, and a stack of kerb stones.
  g.as(FAC.CONCRETE, 0.4);
  g.blob(5.9, 0, -T - 60, 1.15, 1.05, 2.6, '#6b5640', 9, 6);
  g.blob(6.2, 0, -T - 66, 1.0, 0.7, 1.8, '#7d6a50', 8, 6);
  for (const [x, y] of [[5.1, 0.24], [5.62, 0.24], [6.14, 0.24], [5.36, 0.68], [5.88, 0.68]] as const) g.bar([x, y, -T - 78], [x, y, -T - 84], 0.21, '#3b6f8c');
  for (let k = 0; k < 3; k++) g.box(6, 0.2 + k * 0.4, -T - 92 - k * 0.1, 1.5 - k * 0.2, 0.36, 1.2, k % 2 ? '#8f8d86' : '#a19f97');
  return g.build().near;
};

/** The trailer with the big arrow. It points at the lane that is left. */
const arrow = (g: GeoBuilder, x: number, z: number): void => {
  g.as(FAC.METAL);
  g.box(x, 0.5, z - 0.4, 2.3, 0.16, 1.7, ORANGE);
  for (const dx of [-1.05, 1.05]) {
    g.box(x + dx, 0.28, z - 0.4, 0.2, 0.56, 0.56, '#151617');
    g.box(x + dx, 1.2, z - 0.12, 0.1, 1.4, 0.1, STEEL);
  }
  g.as(FAC.PLAIN);
  const Y = ARROW.y, w = 3.1, h = 2.1;
  g.box(x, Y, z, w, h, 0.14, '#0b0c0e');
  for (const [dx, dy, a, b] of [[0, h / 2, w, 0.09], [0, -h / 2, w, 0.09], [-w / 2, 0, 0.09, h], [w / 2, 0, 0.09, h]] as const) g.box(x + dx, Y + dy, z + 0.02, a, b, 0.2, ORANGE);
  // Three chevrons that light up one after the other.
  for (let c = 0; c < 3; c++) {
    g.as(FAC.FLASH, ARROW.phase(c));
    for (let i = -3; i <= 3; i++) {
      const px = x + 0.82 - c * 0.82 + (Math.abs(i) - 1.5) * 0.23, py = Y + i * 0.26, r = 0.1;
      g.quad([px - r, py - r, z + 0.09], [px + r, py - r, z + 0.09], [px + r, py + r, z + 0.09], [px - r, py + r, z + 0.09], AMBER);
    }
  }
};

/** Floodlights on a mast. */
const mast = (g: GeoBuilder, x: number, z: number): void => {
  g.as(FAC.METAL);
  g.box(x, 0.55, z, 1.0, 0.9, 1.6, '#c9a21c');
  g.bar([x, 1, z], [x, 5.4, z], 0.06, '#9aa0a6');
  g.box(x, 5.4, z, 1.5, 0.08, 0.08, '#9aa0a6');
  for (const dx of [-0.55, 0.55]) {
    for (const y of [5.15, 5.65]) {
      g.as(FAC.METAL);
      g.box(x + dx, y, z, 0.5, 0.36, 0.14, STEEL);
      g.as(FAC.LAMP, 9);
      g.quad([x + dx - 0.21, y - 0.14, z + 0.08], [x + dx + 0.21, y - 0.14, z + 0.08], [x + dx + 0.21, y + 0.14, z + 0.08], [x + dx - 0.21, y + 0.14, z + 0.08], '#fff2dc');
    }
  }
};

const digger = (g: GeoBuilder, x: number, z: number): void => {
  const Y = '#dba017', K = '#17181a';
  g.as(FAC.PLAIN);
  for (const dx of [-0.8, 0.8]) {
    g.taper(z, 3.0, 3.4, 0, 0, 0.4, 0.46, 0.46, K, x + dx);
    g.taper(z, 3.4, 2.9, 0, 0.4, 0.78, 0.46, 0.46, K, x + dx);
  }
  g.box(x, 0.62, z, 1.2, 0.3, 1.6, '#3a3c40');
  g.as(FAC.METAL);
  g.taper(z + 0.45, 2.5, 2.3, 0, 0.86, 1.75, 2.0, 1.9, Y, x);
  g.box(x + 0.3, 1.86, z + 1.0, 1.2, 0.24, 1.1, K);
  // Cab: dark glass inside a yellow frame.
  g.as(FAC.METAL);
  g.taper(z - 0.35, 1.35, 1.2, 0.05, 1.7, 2.75, 0.92, 0.86, '#10161b', x - 0.52);
  for (const [dx, dz] of [[-0.97, -1.0], [-0.09, -1.0], [-0.97, 0.3], [-0.09, 0.3]] as const) g.bar([x + dx, 1.7, z + dz], [x + dx * 0.97, 2.78, z + dz * 0.94], 0.045, Y);
  g.box(x - 0.52, 2.82, z - 0.33, 1.0, 0.1, 1.45, Y);
  g.as(FAC.FLASH, 0.3);
  g.box(x - 0.52, 2.98, z - 0.1, 0.16, 0.2, 0.16, AMBER);
  g.as(FAC.METAL);
  const a: V3 = [x + 0.3, 1.5, z - 0.7], b: V3 = [x + 0.3, 3.7, z - 2.6], c: V3 = [x + 0.3, 3.3, z - 3.9], d: V3 = [x + 0.3, 1.1, z - 4.7];
  g.bar(a, b, 0.17, Y);
  g.bar(b, c, 0.16, Y);
  g.bar(c, d, 0.13, Y);
  g.bar([x + 0.3, 1.9, z - 0.95], [x + 0.3, 2.9, z - 2.2], 0.06, '#c8ccd0');
  g.bar([x + 0.3, 3.75, z - 3.0], [x + 0.3, 2.5, z - 4.3], 0.055, '#c8ccd0');
  g.taper(z - 4.75, 0.8, 0.5, 0.15, 0.45, 1.15, 0.9, 0.9, '#33363a', x + 0.3);
};

/** Behind the broken-down car. Local z is 0 at its rear bumper. */
const triangleShape = (): BufferGeometry => {
  const g = new GeoBuilder();
  const z = 26, r = 0.36;
  g.as(FAC.TUBE, 1.3);
  const a: V3 = [-r, 0.1, z], b: V3 = [r, 0.1, z], c: V3 = [0, 0.1 + r * 1.75, z - 0.06];
  g.bar(a, b, 0.045, '#e01408').bar(b, c, 0.045, '#e01408').bar(c, a, 0.045, '#e01408');
  g.as(FAC.PLAIN);
  g.box(0, 0.03, z, 0.6, 0.05, 0.12, '#1a1a1b');
  for (const at of [18, 11, 5]) cone(g, -1.05 - at * 0.012, at, 0.6);
  return g.build().near;
};

/** Local z is 0 at the mouth and runs to -L. The road runs with the player on the right half. */
const tunnelShape = (): { near: BufferGeometry; far: BufferGeometry } => {
  const g = new GeoBuilder();
  const L = D.tunnelChunks * CHUNK_LENGTH, W = TUBE.half - 0.2, H = TUBE.high - 0.25, STEP = 10;
  const OUT = W + 2.1, TOP = H + 2.1;
  /** A face of the side wall, looking at the road. */
  const wall = (side: number, x: number, y0: number, y1: number, z0: number, z1: number, c: string): void => {
    const X = side * x;
    if (side > 0) g.quad([X, y0, z1], [X, y0, z0], [X, y1, z0], [X, y1, z1], c, [0, y0, z0 - z1, y1]);
    else g.quad([X, y0, z0], [X, y0, z1], [X, y1, z1], [X, y1, z0], c, [0, y0, z0 - z1, y1]);
  };
  for (let k = 0; k * STEP < L; k++) {
    const z0 = -k * STEP, z1 = z0 - STEP, mid = z0 - STEP / 2;
    for (const side of [-1, 1]) {
      g.as(FAC.TILE, (k % 8) / 8);
      wall(side, W, 0, 3.3, z0, z1, '#a9a79c');
      g.as(FAC.TILE, 0.4);
      wall(side, W - 0.01, 3.02, 3.3, z0, z1, side > 0 ? '#b8560f' : '#1c5f86');
      g.as(FAC.CONCRETE, (k % 5) / 5);
      wall(side, W, 3.3, H, z0, z1, '#4c4d4e');
      wall(-side, -OUT, 0, TOP, z0, z1, '#7a7a76');
      g.as(FAC.METAL);
      g.box(side * (W - 0.12), 3.72, mid, 0.22, 0.12, STEP, '#565c63');
      // The lights over the road, six metres on and four off.
      const x = side * TUBE.lampX;
      g.box(x, TUBE.lampY + 0.09, mid, 0.62, 0.14, 6.2, '#33373c');
      g.as(FAC.TUBE, 6);
      const y = TUBE.lampY, w = 0.21;
      g.quad([x - w, y, mid - 3], [x + w, y, mid - 3], [x + w, y, mid + 3], [x - w, y, mid + 3], '#ffd49a');
      g.quad([x - w, y - 0.03, mid + 3], [x + w, y - 0.03, mid + 3], [x + w, y + 0.08, mid + 3], [x - w, y + 0.08, mid + 3], '#ffd49a');
      // Small lamps low on the wall. They are what the eye counts at speed.
      g.as(FAC.TUBE, 2.2);
      for (const dz of [2.5, 7.5]) g.box(side * (W - 0.03), 1.28, z0 - dz, 0.07, 0.09, 0.3, side > 0 ? '#ff8a1c' : '#cfe4ff');
      if (k % 4 === (side > 0 ? 1 : 3)) {
        g.as(FAC.TUBE, 1.1);
        g.box(side * (W - 0.06), 2.45, z0 - 5, 0.12, 0.42, 1.1, '#0c9a4c');
        g.as(FAC.TUBE, 2);
        g.box(side * (W - 0.13), 2.45, z0 - 4.8, 0.02, 0.2, 0.34, '#e9fff2');
        g.as(FAC.TILE, 0.9);
        wall(side, W - 0.02, 0, 2.15, z0 - 4.4, z0 - 5.6, '#26694a');
      }
    }
    g.as(FAC.CONCRETE, 0.6);
    g.box(0, H - 0.17, z0 - 0.25, W * 2, 0.36, 0.5, '#5d5d5b');
    g.detail(() => {
      g.as(FAC.CONCRETE, (k % 6) / 6);
      g.quad([-W, H, z1], [W, H, z1], [W, H, z0], [-W, H, z0], '#3f4041');
      g.quad([-OUT, TOP, z0], [OUT, TOP, z0], [OUT, TOP, z1], [-OUT, TOP, z1], '#6b6c69');
    });
    if (k % 8 === 4) for (const x of [-1.05, 1.05]) fan(g, x, H - 0.68, mid);
  }
  for (const [z, front] of [[-0.6, true], [-L + 0.6, false]] as const) {
    g.as(FAC.CONCRETE, 0.25);
    g.box(0, H + 1.15, z, OUT * 2 + 0.5, 2.3, 1.3, '#8d8c86');
    for (const side of [-1, 1]) g.box(side * (W + 1.2), TOP / 2, z, 2.3, TOP, 1.3, '#86857f');
    if (!front) continue;
    const f = z + 0.66;
    g.as(FAC.TUBE, 0.3);
    g.quad([-W, H - 0.02, f], [W, H - 0.02, f], [W, H + 0.42, f], [-W, H + 0.42, f], '#e8a80e');
    g.as(FAC.PLAIN);
    for (let x = -W; x < W - 0.8; x += 1.1) g.quad([x, H - 0.02, f + 0.01], [x + 0.5, H - 0.02, f + 0.01], [x + 0.94, H + 0.42, f + 0.01], [x + 0.44, H + 0.42, f + 0.01], '#14120d');
    for (const side of [-1, 1]) {
      g.as(FAC.TUBE, 0.35);
      for (let i = 0; i < 4; i++) {
        const y = 0.9 + i * 0.62, a = side * (W + 0.12), b = side * (W + 0.62), lo = Math.min(a, b), hi = Math.max(a, b);
        g.quad([lo, y, f], [hi, y, f], [hi, y + 0.42, f], [lo, y + 0.42, f], i % 2 ? '#d8d8d2' : '#c41d10');
      }
    }
    // Over each lane, whether it is yours.
    for (let lane = 0; lane < LANES; lane++) {
      const x = laneCentre(lane), y = H + 1.32;
      g.as(FAC.PLAIN);
      g.box(x, y, f + 0.05, 1.3, 1.3, 0.16, '#0a0b0d');
      const c = f + 0.15;
      if (lane >= LANES / 2) {
        g.as(FAC.TUBE, 3.4);
        g.bar([x, y + 0.42, c], [x, y - 0.4, c], 0.055, '#19ff74');
        for (const dx of [-0.32, 0.32]) g.bar([x, y - 0.42, c], [x + dx, y - 0.08, c], 0.055, '#19ff74');
      } else {
        g.as(FAC.TUBE, 3);
        for (const dx of [-0.36, 0.36]) g.bar([x - dx, y - 0.36, c], [x + dx, y + 0.36, c], 0.06, '#ff2413');
      }
    }
  }
  return g.build();
};

/** A fan under the ceiling. */
const fan = (g: GeoBuilder, x: number, y: number, z: number): void => {
  const n = 10, r = 0.5, l = 1.7;
  const at = (i: number, k: number, dz: number): V3 => [x + Math.cos((i / n) * Math.PI * 2) * k, y + Math.sin((i / n) * Math.PI * 2) * k, z + dz];
  for (let i = 0; i < n; i++) {
    g.as(FAC.METAL);
    g.quad(at(i, r, l), at(i + 1, r, l), at(i + 1, r, -l), at(i, r, -l), '#8c9196');
    g.quad(at(i, r * 0.82, l), at(i + 1, r * 0.82, l), at(i + 1, r, l), at(i, r, l), '#a7abb0');
    g.as(FAC.PLAIN);
    g.quad([x, y, z + l - 0.1], [x, y, z + l - 0.1], at(i + 1, r * 0.82, l - 0.1), at(i, r * 0.82, l - 0.1), '#0c0d0f');
  }
};
