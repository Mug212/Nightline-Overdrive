import { CHOICES, type WeatherChoice } from '../config/weather';
import { newOwned, type Owned, parseOwned } from '../services/Garage';
import { type MissionSave, newMissions, parseMissions } from '../services/Missions';
import type { SideSetting } from '../services/Outside';
import { parseSavedPlace, type SavedPlace } from '../services/WeatherSync';
import type { DriveMode } from '../sim/types';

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
  where: SavedPlace;
  garage: Owned;
  missions: MissionSave;
}

export type TouchScheme = 'slide' | 'buttons' | 'tilt';
export type QualitySetting = 'auto' | 'low' | 'medium' | 'high';

export type ViewSetting = 'chase' | 'hood' | 'cockpit' | 'heli';

export interface Settings {
  touch: TouchScheme;
  /** Who works the accelerator and the gears. */
  drive: DriveMode;
  quality: QualitySetting;
  reducedMotion: boolean;
  haptics: boolean;
  /** No strobing: softened lightning and steady police lights. */
  calmLights: boolean;
  weather: WeatherChoice;
  view: ViewSetting;
  side: SideSetting;
  /** 0 to 1. */
  volume: number;
  engineVolume: number;
  effectsVolume: number;
  musicVolume: number;
}

export const SAVE_VERSION = 2;

export const defaultSave = (): SaveData => ({
  version: SAVE_VERSION,
  best: 0,
  runs: 0,
  settings: {
    touch: 'slide', drive: 'auto', quality: 'auto', reducedMotion: false, haptics: true, calmLights: false,
    weather: 'live', view: 'chase', side: 'auto', volume: 0.8, engineVolume: 0.8, effectsVolume: 0.9, musicVolume: 0.75,
  },
  where: { place: null, cache: null },
  garage: newOwned(),
  missions: newMissions(),
});

/** Each entry upgrades a save from that version to the next. */
const MIGRATIONS: Record<number, (d: Record<string, unknown>) => Record<string, unknown>> = {
  // The throttle was a yes or no before gears could be changed by hand.
  1: (d) => {
    const s = d.settings as Record<string, unknown> | undefined;
    return s && typeof s === 'object' ? { ...d, settings: { ...s, drive: s.autoThrottle === false ? 'pedal' : 'auto' } } : d;
  },
};

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const share = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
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
      drive: pick(s.drive, ['auto', 'pedal', 'gears'], base.settings.drive),
      quality: pick(s.quality, ['auto', 'low', 'medium', 'high'], base.settings.quality),
      reducedMotion: bool(s.reducedMotion, base.settings.reducedMotion),
      haptics: bool(s.haptics, base.settings.haptics),
      calmLights: bool(s.calmLights, base.settings.calmLights),
      weather: pick(s.weather, CHOICES, base.settings.weather),
      view: pick(s.view, ['chase', 'hood', 'cockpit', 'heli'], base.settings.view),
      side: pick(s.side, ['auto', 'left', 'right'], base.settings.side),
      volume: share(s.volume, base.settings.volume),
      engineVolume: share(s.engineVolume, base.settings.engineVolume),
      effectsVolume: share(s.effectsVolume, base.settings.effectsVolume),
      musicVolume: share(s.musicVolume, base.settings.musicVolume),
    },
    where: parseSavedPlace(data.where),
    garage: parseOwned(data.garage),
    missions: parseMissions(data.missions),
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
