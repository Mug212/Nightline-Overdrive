/** What the sky does to the road, the light and the driving. One object per state. */
export type WeatherKind = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';

export interface WeatherLook {
  /** 0 empty sky to 1 closed cloud. */
  cloud: number;
  /** Haze density by day and by night. */
  fogDay: number;
  fogNight: number;
  wet: number;
  snow: number;
  /** Falling rain and snow, 0 to 1. */
  rain: number;
  flakes: number;
  /** Share of sunlight that gets through. */
  sun: number;
  /** Darkens the whole sky. */
  dim: number;
  grip: number;
  wind: number;
  thunder: number;
}

export const WEATHER: Record<WeatherKind, WeatherLook> = {
  clear: { cloud: 0.18, fogDay: 0.0011, fogNight: 0.0017, wet: 0, snow: 0, rain: 0, flakes: 0, sun: 1, dim: 1, grip: 1, wind: 0, thunder: 0 },
  cloudy: { cloud: 0.8, fogDay: 0.0018, fogNight: 0.0024, wet: 0.12, snow: 0, rain: 0, flakes: 0, sun: 0.3, dim: 0.82, grip: 1, wind: 0.15, thunder: 0 },
  fog: { cloud: 0.95, fogDay: 0.0078, fogNight: 0.0066, wet: 0.35, snow: 0, rain: 0, flakes: 0, sun: 0.08, dim: 0.85, grip: 0.96, wind: 0, thunder: 0 },
  rain: { cloud: 0.96, fogDay: 0.0036, fogNight: 0.0032, wet: 1, snow: 0, rain: 0.75, flakes: 0, sun: 0.08, dim: 0.55, grip: 0.88, wind: 0.3, thunder: 0 },
  snow: { cloud: 0.94, fogDay: 0.0048, fogNight: 0.0042, wet: 0.3, snow: 1, rain: 0, flakes: 1, sun: 0.14, dim: 0.8, grip: 0.78, wind: 0.35, thunder: 0 },
  storm: { cloud: 1, fogDay: 0.0044, fogNight: 0.0036, wet: 1, snow: 0, rain: 1, flakes: 0, sun: 0.02, dim: 0.34, grip: 0.86, wind: 1, thunder: 1 },
};

/** Forced looks. Live follows the player's own sky. */
export type WeatherChoice = 'live' | 'clearNight' | 'goldenSunset' | 'clearDay' | 'midnightRain' | 'heavySnow' | 'denseFog' | 'thunderstorm';

/** clock is what the dashboard shows, so it never argues with the sky. */
export const PRESETS: Record<Exclude<WeatherChoice, 'live'>, { kind: WeatherKind; sunDeg: number; clock: string }> = {
  clearNight: { kind: 'clear', sunDeg: -30, clock: '23:20' },
  goldenSunset: { kind: 'clear', sunDeg: 4, clock: '18:45' },
  clearDay: { kind: 'clear', sunDeg: 42, clock: '13:10' },
  midnightRain: { kind: 'rain', sunDeg: -40, clock: '00:07' },
  heavySnow: { kind: 'snow', sunDeg: -16, clock: '18:30' },
  denseFog: { kind: 'fog', sunDeg: 9, clock: '07:50' },
  thunderstorm: { kind: 'storm', sunDeg: -14, clock: '21:15' },
};
export const CHOICES: WeatherChoice[] = ['live', 'clearNight', 'goldenSunset', 'clearDay', 'midnightRain', 'heavySnow', 'denseFog', 'thunderstorm'];
