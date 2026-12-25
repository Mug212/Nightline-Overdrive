const RAD = Math.PI / 180;
const DAY = 86_400_000;

export interface SkyBody {
  /** Degrees above the horizon. */
  elevation: number;
  /** Degrees clockwise from north. */
  azimuth: number;
}

/** Low-precision solar position, good to about 0.3 degrees. No network needed. */
export const sunAt = (time: number, lat: number, lon: number): SkyBody => {
  const n = time / DAY + 2440587.5 - 2451545;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = (gmst * 15 + lon) * RAD - ra;
  const phi = lat * RAD;
  const elevation = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  return { elevation: elevation / RAD, azimuth: (az / RAD + 360) % 360 };
};

/** 0 new, 0.5 full, 1 new again. */
export const moonPhase = (time: number): number => {
  const synodic = 29.530588853;
  const p = ((time / DAY + 2440587.5 - 2451550.26) / synodic) % 1;
  return p < 0 ? p + 1 : p;
};
