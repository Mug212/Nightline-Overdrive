import { rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { CONFIG } from './src/config/config.ts';

/** Modes: development, web, single, playtest. Portal builds join in Phase 6. */
export default defineConfig(({ command, mode }) => {
  const oneFile = mode === 'single' || mode === 'playtest';
  const outDir = `dist/${command === 'build' && mode === 'production' ? 'web' : mode}`;
  const nameIt: Plugin = {
    name: 'nightline-single-name',
    apply: 'build',
    closeBundle: async () => {
      await rename(resolve(outDir, 'index.html'), resolve(outDir, 'nightline.html')).catch(() => {});
    },
  };
  const describeIt: Plugin = {
    name: 'nightline-playtest-meta',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: {
          name: 'claude:search',
          content:
            'A playable 3D highway racing game, playtest build. Weave through two-way traffic, pass close to score near misses, build a combo and fire nitro. The road follows a real place and its live weather and time of day: Kashmir with snow peaks, pine forest, cliffs and signs in Urdu, Hindi and English, Indian highways with tree tunnels, painted lorries, rickshaws and jeeps, or city streets with neon. Eight cars to earn and style in a garage, missions, automatic or manual speed. Chase, bonnet, cockpit and news helicopter cameras, music that grows with the combo. Keyboard, gamepad, touch and phone tilt controls and a live tuning panel.',
        },
        injectTo: 'head',
      },
    ],
  };
  const warnIt: Plugin = {
    name: 'nightline-weather-licence',
    apply: 'build',
    closeBundle: () => {
      if (CONFIG.weather.provider !== 'open_meteo_free') return;
      const line = '!'.repeat(78);
      console.warn(`\n${line}\n  DO NOT PUBLISH THIS BUILD WITH ADS OR PURCHASES.\n  It uses the free Open-Meteo service, which is for non-commercial use only.\n  Set up examples/weather-proxy, then set weather.provider to 'custom_proxy'\n  in src/config/config.ts.\n${line}\n`);
    },
  };
  return {
    base: './',
    define: { __DEV_TOOLS__: JSON.stringify(command === 'serve' || mode === 'playtest') },
    plugins: mode === 'web' ? [warnIt] : oneFile ? [viteSingleFile({ removeViteModuleLoader: true }), nameIt, ...(mode === 'playtest' ? [describeIt] : [])] : [],
    // A build must not reload the page someone is playing on.
    server: { port: 5173, strictPort: false, watch: { ignored: ['**/dist/**', '**/.shots/**', '**/test-results/**'] } },
    build: {
      outDir,
      target: 'es2022',
      assetsInlineLimit: oneFile ? 100_000_000 : 0,
      chunkSizeWarningLimit: 900,
    },
  };
});
