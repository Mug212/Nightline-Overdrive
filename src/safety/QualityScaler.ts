import type { QualitySetting } from './SafeStorage';

export type Tier = 'low' | 'medium' | 'high';

export interface TierSpec {
  dprCap: number;
  /** Below this average the scaler steps down. */
  minFps: number;
  particles: number;
  /** World chunks drawn ahead. */
  chunks: number;
}

export const TIERS: Record<Tier, TierSpec> = {
  low: { dprCap: 1, minFps: 28, particles: 0.5, chunks: 5 },
  medium: { dprCap: 1.5, minFps: 45, particles: 1, chunks: 6 },
  high: { dprCap: 1.75, minFps: 45, particles: 1, chunks: 6 },
};

/** What the renderer applies. */
export interface QualityState {
  tier: Tier;
  dpr: number;
  particles: number;
  chunks: number;
}

/**
 * Sacrifices in the order the brief asks for. Post, reflections and shadows join the ladder in
 * Phase 2, when they exist.
 */
const LADDER: ((q: QualityState) => void)[] = [
  (q) => (q.dpr = Math.max(0.85, q.dpr * 0.8)),
  (q) => (q.dpr = Math.max(0.7, q.dpr * 0.8)),
  (q) => (q.particles *= 0.5),
  (q) => (q.chunks = Math.max(4, q.chunks - 1)),
];

const BAD_SECONDS = 3;
const GOOD_SECONDS = 20;

export class QualityScaler {
  readonly state: QualityState = { tier: 'medium', dpr: 1, particles: 1, chunks: 6 };
  level = 0;
  private bad = 0;
  private good = 0;
  private avg = 60;
  private steppedUp = false;
  private deviceDpr = 1;
  private setting: QualitySetting = 'auto';
  private detected: Tier = 'medium';

  constructor(private apply: (q: QualityState) => void) {}

  configure(setting: QualitySetting, detected: Tier, deviceDpr: number): void {
    this.setting = setting;
    this.detected = detected;
    this.deviceDpr = deviceDpr;
    this.level = 0;
    this.bad = this.good = 0;
    this.rebuild();
  }

  setDeviceDpr(dpr: number): void {
    if (dpr === this.deviceDpr) return;
    this.deviceDpr = dpr;
    this.rebuild();
  }

  get fps(): number {
    return this.avg;
  }

  /** Call once per rendered frame while driving. Returns true when quality dropped. */
  sample(frameSeconds: number): boolean {
    // Ignore stalls such as tab switches; they say nothing about the GPU.
    if (frameSeconds <= 0 || frameSeconds > 0.25) return false;
    this.avg += (1 / frameSeconds - this.avg) * Math.min(1, frameSeconds * 2);
    const min = TIERS[this.state.tier].minFps;
    this.bad = this.avg < min ? this.bad + frameSeconds : 0;
    this.good = this.avg > min * 1.25 ? this.good + frameSeconds : 0;
    if (this.setting !== 'auto' || this.bad < BAD_SECONDS || this.level >= LADDER.length) return false;
    this.level++;
    this.bad = 0;
    this.rebuild();
    return true;
  }

  /** Between runs only, and once per session, so quality never oscillates. */
  betweenRuns(): void {
    if (this.setting !== 'auto' || this.steppedUp || this.level === 0 || this.good < GOOD_SECONDS) return;
    this.steppedUp = true;
    this.level--;
    this.rebuild();
  }

  private rebuild(): void {
    const tier = this.setting === 'auto' ? this.detected : this.setting;
    const spec = TIERS[tier];
    this.state.tier = tier;
    this.state.dpr = Math.min(this.deviceDpr, spec.dprCap);
    this.state.particles = spec.particles;
    this.state.chunks = spec.chunks;
    for (let i = 0; i < this.level; i++) LADDER[i]!(this.state);
    this.apply(this.state);
  }
}

export interface DeviceHints {
  gpu: string;
  memoryGb: number | undefined;
  cores: number | undefined;
  coarsePointer: boolean;
}

export const detectTier = (h: DeviceHints): Tier => {
  if (/swiftshader|llvmpipe|software|basic render/i.test(h.gpu)) return 'low';
  if (h.coarsePointer) {
    if ((h.memoryGb ?? 4) <= 3 || (h.cores ?? 8) <= 4) return 'low';
    return 'medium';
  }
  if ((h.cores ?? 4) <= 2) return 'low';
  if (/intel|uhd|iris|mali|adreno/i.test(h.gpu) || (h.cores ?? 4) <= 4) return 'medium';
  return 'high';
};
