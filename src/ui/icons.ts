import type { WeatherKind } from '../config/weather';

/** One set: 24 px grid, 1.75 stroke, round joins. */
const PATHS = {
  left: 'M14.5 5 7.5 12l7 7',
  right: 'M9.5 5l7 7-7 7',
  brake: 'M12 7.5v5.5M12 16.4v.1M7.2 4.8a8.6 8.6 0 0 0 0 14.4M16.8 4.8a8.6 8.6 0 0 1 0 14.4',
  nitro: 'M13.2 3 6.5 13.2h5L10.6 21l7-10.6h-5.2z',
  gas: 'M8 4h8l1.2 14.5a1.5 1.5 0 0 1-1.5 1.5H8.3a1.5 1.5 0 0 1-1.5-1.5zM10 8h4M9.8 12h4.4M9.6 16h4.8',
  thumb: 'M12 9.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6zM6.2 8.6 3 12l3.2 3.4M17.8 8.6 21 12l-3.2 3.4',
  arrows: 'M4 6h6.5v12H4zM13.5 6H20v12h-6.5zM8.2 10 6.2 12l2 2M15.8 10l2 2-2 2',
  tilt: 'M7 7.1l10.6-2.9 2.9 10.7L9.9 17.8zM3.6 11.5c-.5 3.6 1.3 7 4.6 8.4M8.6 17.4l-.2 2.7-2.7.3',
  up: 'M5.5 14.8 12 8.3l6.5 6.5',
  down: 'M5.5 9.2l6.5 6.5 6.5-6.5',
  gearbox: 'M6 5.5v13M12 5.5v13M18 5.5V12M6 12h12M6 3.6v.1M12 3.6v.1M18 3.6v.1',
  flag: 'M6 21V4.2M6 5h11.5l-2.4 4 2.4 4H6',
  check: 'M5 12.6l4.6 4.6L19 7.6',
  warn: 'M12 4.2 21 19.5H3zM12 10v4.4M12 17v.1',
  pause: 'M8.5 5.5v13M15.5 5.5v13',
  play: 'M8 5.2v13.6L18.6 12z',
  settings: 'M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9M15.2 5.3a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM8.8 14.3a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z',
  home: 'M4.5 11 12 4.5l7.5 6.5M6.5 9.8V19h11V9.8',
  credits: 'M12 3.6a8.4 8.4 0 1 1 0 16.8 8.4 8.4 0 0 1 0-16.8zM9.3 15.6V8.4l5.4 7.2V8.4',
  garage: 'M3.5 20V9.6L12 4.4l8.5 5.2V20M7 20v-7.6h10V20M7 16.2h10',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  back: 'M10.5 5.5 4 12l6.5 6.5M4.5 12H20',
  camera: 'M4 8.2h3.4l1.5-2.4h6.2l1.5 2.4H20v10.3H4zM12 10.2a3.1 3.1 0 1 1 0 6.2 3.1 3.1 0 0 1 0-6.2z',
  pin: 'M12 20.5c-3.8-4.3-5.8-7.4-5.8-10.2a5.8 5.8 0 0 1 11.6 0c0 2.8-2 5.9-5.8 10.2zM12 8.2a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2z',
  search: 'M10.8 4.8a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM15.3 15.3l4.4 4.4',
  sun: 'M12 8.2a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4',
  moon: 'M19.6 14.4A8 8 0 0 1 9.6 4.4a8 8 0 1 0 10 10z',
  cloud: 'M7.2 18a3.9 3.9 0 0 1-.4-7.8 5.6 5.6 0 0 1 10.8-1 4.4 4.4 0 0 1-.4 8.8z',
  rain: 'M7.2 14.4a3.7 3.7 0 0 1-.4-7.4 5.5 5.5 0 0 1 10.6-1 4.2 4.2 0 0 1-.4 8.4zM8.6 17.4l-1 3M12.6 17.4l-1 3M16.6 17.4l-1 3',
  snow: 'M7.2 14.4a3.7 3.7 0 0 1-.4-7.4 5.5 5.5 0 0 1 10.6-1 4.2 4.2 0 0 1-.4 8.4zM8 17.6v.1M12 17.6v.1M16 17.6v.1M10 20.6v.1M14 20.6v.1',
  fog: 'M4 7.5h11M8 11.5h12M4 15.5h12M9 19.5h8',
  storm: 'M7.2 14.4a3.7 3.7 0 0 1-.4-7.4 5.5 5.5 0 0 1 10.6-1 4.2 4.2 0 0 1-.4 8.4M12.8 11.4l-2.7 4.8h3.8l-2.6 4.6',
  dusk: 'M3.5 17.5h17M6.6 14.2a5.4 5.4 0 0 1 10.8 0M12 4.5v2.2M5.2 7.4l1.5 1.5M18.8 7.4l-1.5 1.5M7.5 20.5h9',
} as const;

export type IconName = keyof typeof PATHS;

/** The right little picture for a sky. */
export const skyIcon = (kind: WeatherKind, sunDeg: number): IconName =>
  kind === 'clear' ? (sunDeg > 12 ? 'sun' : sunDeg > -7 ? 'dusk' : 'moon') : kind === 'cloudy' ? 'cloud' : kind;

/** The bare outline, for drawing on a canvas. */
export const iconPath = (name: IconName): string => PATHS[name];

export const icon = (name: IconName): string =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
