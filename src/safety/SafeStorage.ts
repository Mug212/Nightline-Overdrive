/** The part of Storage we use, so tests can pass a broken one. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SaveData {
  version: number;
  best: number;
  runs: number;
  settings: Settings;
}

export type TouchScheme = 'slide' | 'buttons' | 'tilt';
export type QualitySetting = 'auto' | 'low' | 'medium' | 'high';

export interface Settings {
  touch: TouchScheme;
  autoThrottle: boolean;
  quality: QualitySetting;
  reducedMotion: boolean;
  haptics: boolean;
}

export const SAVE_VERSION = 1;

export const defaultSave = (): SaveData => ({
  version: SAVE_VERSION,
  best: 0,
  runs: 0,
  settings: { touch: 'slide', autoThrottle: true, quality: 'auto', reducedMotion: false, haptics: true },
});

/** Each entry upgrades a save from that version to the next. Empty while the schema is at version 1. */
const MIGRATIONS: Record<number, (d: Record<string, unknown>) => Record<string, unknown>> = {};

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const count = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), Number.MAX_SAFE_INTEGER) : 0;

/** Turns anything found in storage into a valid save. Unknown or broken fields fall back one by one. */
export const parseSave = (raw: string | null): SaveData => {
  const base = defaultSave();
  if (!raw) return base;
  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base;
    data = parsed as Record<string, unknown>;
  } catch {
    return base;
  }
  let version = count(data.version);
  while (version < SAVE_VERSION && MIGRATIONS[version]) data = MIGRATIONS[version++]!(data);
  const s = (data.settings && typeof data.settings === 'object' ? data.settings : {}) as Record<string, unknown>;
  return {
    version: SAVE_VERSION,
    best: count(data.best),
    runs: count(data.runs),
    settings: {
      touch: pick(s.touch, ['slide', 'buttons', 'tilt'], base.settings.touch),
      autoThrottle: bool(s.autoThrottle, base.settings.autoThrottle),
      quality: pick(s.quality, ['auto', 'low', 'medium', 'high'], base.settings.quality),
      reducedMotion: bool(s.reducedMotion, base.settings.reducedMotion),
      haptics: bool(s.haptics, base.settings.haptics),
    },
  };
};

/** Persistent save that silently becomes in-memory when storage is blocked, full or missing. */
export class SafeStorage {
  readonly data: SaveData;
  persistent = true;

  constructor(
    private key: string,
    private getStorage: () => StorageLike,
  ) {
    let raw: string | null = null;
    try {
      // Merely touching localStorage can throw in a sandboxed frame.
      raw = this.getStorage().getItem(key);
    } catch {
      this.persistent = false;
    }
    this.data = parseSave(raw);
  }

  save(): void {
    if (!this.persistent) return;
    try {
      this.getStorage().setItem(this.key, JSON.stringify(this.data));
    } catch {
      this.persistent = false;
    }
  }
}
