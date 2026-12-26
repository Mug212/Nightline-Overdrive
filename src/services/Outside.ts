import { PRESETS, WEATHER, type WeatherChoice, type WeatherKind } from '../config/weather';
import { clamp } from '../core/math';
import type { Region } from '../config/vehicles';
import { driveSideFor, nearestCities, regionFor } from './cities';
import { moonPhase, sunAt } from './SunMoon';
import type { WeatherSync } from './WeatherSync';

/** Everything the game needs to know about the sky it is driving under. */
export interface OutsideNow {
  kind: WeatherKind;
  /** Degrees above the horizon. */
  sunDeg: number;
  /** Radians. 0 is straight ahead, positive is right. */
  azimuth: number;
  moon: number;
  grip: number;
  wind: number;
}

export type SideSetting = 'auto' | 'left' | 'right';

/** Joins the real place, the real clock and the player's own choice into one sky. */
export class Outside {
  constructor(
    readonly sync: WeatherSync,
    private now: () => number,
  ) {}

  read(choice: WeatherChoice): OutsideNow {
    const { place, report } = this.sync;
    const time = this.now();
    let kind: WeatherKind;
    let sunDeg: number;
    let azimuth = -0.34;
    let wind: number | null = null;
    if (choice === 'live') {
      kind = report.kind;
      const sun = sunAt(time, place.lat, place.lon);
      // Midnight Rain stands in when there is no report. With one, the clock outside decides.
      sunDeg = report.live ? sun.elevation : -40;
      // The road is taken to run toward the sun's half of the sky, so a low sun is always in view.
      azimuth = clamp(Math.sin((sun.azimuth * Math.PI) / 180) * 0.6, -0.6, 0.6);
      if (report.live) wind = clamp((report.windKmh - 12) / 60, 0, 1);
    } else ({ kind, sunDeg } = PRESETS[choice]);
    const look = WEATHER[kind];
    return { kind, sunDeg, azimuth, moon: moonPhase(time), grip: look.grip, wind: Math.max(look.wind, wind ?? 0) };
  }

  /** Hours and minutes at the place itself, or a time that fits a forced sky. */
  clock(choice: WeatherChoice): string {
    if (choice !== 'live') return PRESETS[choice].clock;
    const { report } = this.sync;
    if (!report.live) return PRESETS.midnightRain.clock;
    const offset = report.utcOffset ?? -new Date(this.now()).getTimezoneOffset() * 60;
    return new Date(this.now() + offset * 1000).toISOString().slice(11, 16);
  }

  /** Road signs: this city, its temperature and the three nearest others with true distances. A forced sky has no temperature. */
  signs(choice: WeatherChoice): { city: string; temp: string; near: { name: string; km: number }[] } {
    const { place, report } = this.sync;
    return {
      city: place.name,
      temp: report.tempC === null || choice !== 'live' ? '' : `${Math.round(report.tempC)}°C`,
      near: nearestCities(place, 4).map((n) => ({ name: n.city.name, km: n.km })),
    };
  }

  region(): Region {
    return regionFor(this.sync.place.country);
  }

  side(setting: SideSetting): 1 | -1 {
    return setting === 'auto' ? driveSideFor(this.sync.place.country) : setting === 'left' ? -1 : 1;
  }
}
