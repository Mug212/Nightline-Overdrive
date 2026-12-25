/** One set: 24 px grid, 1.75 stroke, round joins. */
const PATHS = {
  left: 'M14.5 5 7.5 12l7 7',
  right: 'M9.5 5l7 7-7 7',
  brake: 'M12 7.5v5.5M12 16.4v.1M7.2 4.8a8.6 8.6 0 0 0 0 14.4M16.8 4.8a8.6 8.6 0 0 1 0 14.4',
  nitro: 'M13.2 3 6.5 13.2h5L10.6 21l7-10.6h-5.2z',
  pause: 'M8.5 5.5v13M15.5 5.5v13',
  play: 'M8 5.2v13.6L18.6 12z',
  settings: 'M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9M15.2 5.3a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM8.8 14.3a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z',
  home: 'M4.5 11 12 4.5l7.5 6.5M6.5 9.8V19h11V9.8',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
} as const;

export type IconName = keyof typeof PATHS;

export const icon = (name: IconName): string =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
