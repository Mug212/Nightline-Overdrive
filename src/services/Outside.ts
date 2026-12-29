import { PRESETS, WEATHER, type WeatherChoice, type WeatherKind } from '../config/weather';
import { clamp } from '../core/math';
import type { Region } from '../config/vehicles';
import { areas, inMiles, isHills, type Land, landFor, langFor, localName, signColour, type SignText, thirdName } from '../config/places';
import { type City, distanceKm, driveSideFor, nearestCities, regionFor } from './cities';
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

  /**
   * Road signs: this city, its temperature, parts of it and the nearest others, all with true distances
   * and in the script of the place. A forced sky has no temperature.
   */
  signs(choice: WeatherChoice): SignText {
    const { place, report } = this.sync;
    const unit = inMiles(place.country) ? 0.6214 : 1;
    const round = areas
      .map((a) => ({ name: a.name, local: a.local, far: distanceKm(place, a) }))
      .filter((a) => a.far > 2.5 && a.far < 45)
      .sort((a, b) => a.far - b.far)
      .slice(0, 3);
    const row = (x: { city: City; km: number }): SignText['near'][number] => ({ name: x.city.name, local: localName(x.city.name, x.city.country), third: thirdName(x.city.name, x.city.country), far: x.km });
    const cities = nearestCities(place, 6).map(row);
    // Where no part of the city is known by name, both signs show other cities.
    const near = [...round, ...cities].slice(0, 3);
    const scale = (list: SignText['near']): SignText['near'] => list.map((x) => ({ ...x, far: Math.max(1, Math.round(x.far * unit)) }));
    return {
      city: place.name,
      local: localName(place.name, place.country),
      third: thirdName(place.name, place.country),
      temp: report.tempC === null || choice !== 'live' ? '' : `${Math.round(report.tempC)}°C`,
      near: scale(near),
      away: scale(cities.filter((c) => !near.includes(c)).slice(0, 3)),
      colour: signColour(place.country),
      lang: langFor(place.country, place.name, nearestCities(place, 1, 0)[0]!.city.name),
      land: this.land(),
    };
  }

  land(): Land {
    return landFor(this.sync.place.country, this.sync.place);
  }

  region(): Region {
    return isHills(this.land()) ? 'hills' : regionFor(this.sync.place.country);
  }

  side(setting: SideSetting): 1 | -1 {
    return setting === 'auto' ? driveSideFor(this.sync.place.country) : setting === 'left' ? -1 : 1;
  }
}
