import type { QualitySetting } from './SafeStorage';

export type Tier = 'low' | 'medium' | 'high';

export interface TierSpec {
  dprCap: number;
  /** Below this average the scaler steps down. */
  minFps: number;
  particles: number;
  /** World chunks drawn ahead. */
  chunks: number;
  /** Bloom, vignette, grain and speed blur. */
  post: boolean;
  /** Size of the wet-road reflection as a share of the screen. Zero turns it off. */
  mirror: number;
  /** Shadow map size. Zero leaves only the soft contact shadow. */
  shadow: number;
  /** Falling streaks. */
  rain: number;
}

export const TIERS: Record<Tier, TierSpec> = {
  low: { dprCap: 1, minFps: 28, particles: 0.5, chunks: 5, post: false, mirror: 0.25, shadow: 0, rain: 400 },
  medium: { dprCap: 1.5, minFps: 45, particles: 1, chunks: 7, post: false, mirror: 0.35, shadow: 1024, rain: 1200 },
  high: { dprCap: 1.75, minFps: 45, particles: 1, chunks: 9, post: true, mirror: 0.5, shadow: 2048, rain: 3000 },
};

/** What the renderer applies. */
export interface QualityState extends Omit<TierSpec, 'dprCap' | 'minFps'> {
  tier: Tier;
  dpr: number;
}

/** Sacrifices in the order the brief asks for: DPR, post, reflections, particles, shadows, skyline. */
const LADDER: ((q: QualityState) => void)[] = [
  (q) => (q.dpr = Math.min(q.dpr, Math.max(0.75, q.dpr * 0.8))),
  (q) => (q.dpr = Math.min(q.dpr, Math.max(0.6, q.dpr * 0.8))),
  (q) => (q.post = false),
  (q) => (q.mirror = q.mirror > 0.25 ? 0.25 : 0),
  (q) => (q.mirror = 0),
  (q) => {
    q.particles *= 0.5;
    q.rain *= 0.5;
  },
  (q) => (q.shadow = 0),
  (q) => (q.chunks = Math.max(4, q.chunks - 2)),
];

/** What the graphics card may take for a frame, ms. Well inside the target rate, because a card without a pause falls behind. */
const FRAME_BUDGET: Record<Tier, number> = { low: 26, medium: 12.4, high: 12.4 };
/** Share of the work that grows with the number of pixels. The rest is shapes. */
const PIXEL_SHARE = 0.85;
/** The coarsest picture worth choosing beforehand, as a share of the full one. */
const MIN_FIT = 0.64;
const BAD_SECONDS = 3;
const GOOD_SECONDS = 20;

export class QualityScaler {
  readonly state: QualityState = { ...TIERS.medium, tier: 'medium', dpr: 1 };
  level = 0;
  /** What fit() settled on, as a share of the full picture. */
  scale = 1;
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
    this.scale = 1;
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

  /**
   * Told how long a frame of a scene takes at the present size, chooses the sharpest picture that still fits,
   * so a run need not stutter for seconds before anything happens. Call it at a cut only, never while driving.
   * Returns how long a frame should take now.
   */
  fit(frameMs: number): number {
    if (this.setting !== 'auto' || !(frameMs > 0)) return frameMs;
    const share = (scale: number): number => 1 - PIXEL_SHARE + PIXEL_SHARE * scale * scale;
    const full = frameMs / share(this.scale);
    const area = (FRAME_BUDGET[this.state.tier] / full - (1 - PIXEL_SHARE)) / PIXEL_SHARE;
    this.resize(Math.min(1, Math.max(MIN_FIT, Math.sqrt(Math.max(0, area)))));
    return full * share(this.scale);
  }

  /** Back to a size that fit() chose for this kind of scene before. */
  resize(scale: number): void {
    // A small change is not worth new picture buffers.
    if (Math.abs(scale - this.scale) < 0.04 && scale !== 1) return;
    if (scale === this.scale) return;
    this.scale = scale;
    this.bad = 0;
    this.rebuild();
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
    this.state.dpr = Math.min(this.deviceDpr, spec.dprCap) * this.scale;
    for (const k of ['particles', 'chunks', 'post', 'mirror', 'shadow', 'rain'] as const) (this.state as unknown as Record<string, unknown>)[k] = spec[k];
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
