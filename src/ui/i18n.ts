/** All player-facing text. Hindi is added in Phase 6 together with a Devanagari font. */
const en = {
  play: 'Play',
  best: 'Best',
  brake: 'Brake',
  nitro: 'Nitro',
  hintKeys: 'Steer A D or arrows. Space brakes. Shift fires nitro.',
  hintTouch: 'Slide your left thumb to steer. Pass close to fill nitro.',
  km: 'km',
  kmh: 'km/h',
  score: 'Score',
  distance: 'Distance',
  topSpeed: 'Top speed',
  bestCombo: 'Best combo',
  nearMisses: 'Near misses',
  newBest: 'New personal best',
  toBest: '{n} short of your best',
  driveAgain: 'Drive again',
  menu: 'Menu',
  paused: 'Paused',
  resume: 'Resume',
  settings: 'Settings',
  close: 'Close',
  nearMiss: 'Near miss',
  insane: 'Insane',
  oncoming: 'Oncoming',
  comboLost: 'Combo lost',
  graphicsPaused: 'Graphics paused. Tap to resume',
  graphicsStuck: 'Your browser has not given the graphics back yet. Tap to reload the game.',
  steering: 'Touch steering',
  slide: 'Thumb slide',
  buttons: 'Buttons',
  tilt: 'Tilt',
  recentre: 'Set straight ahead',
  recentred: 'Straight ahead is set',
  tiltDenied: 'Tilt is not available on this device, so thumb slide stays on.',
  autoThrottle: 'Automatic throttle',
  reducedMotion: 'Reduced motion',
  haptics: 'Vibration',
  quality: 'Graphics quality',
  auto: 'Auto',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  copyLog: 'Copy error log',
  copied: 'Copied',
  copyFailed: 'Could not copy',
  logEmpty: 'No errors logged',
  storageOff: 'Your browser is blocking storage, so scores last until you close this tab.',
} as const;

export type TextKey = keyof typeof en;

export const t = (key: TextKey, vars?: Record<string, string | number>): string => {
  let s: string = en[key];
  if (vars) for (const k in vars) s = s.replace(`{${k}}`, String(vars[k]));
  return s;
};

export const fmt = (n: number): string => Math.floor(n).toLocaleString('en-US');
