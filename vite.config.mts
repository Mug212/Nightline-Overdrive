import { rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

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
            'A playable 3D night highway racing game, early grey-box playtest. Steer a fast car through two-way traffic, pass close to score near misses, build a combo and fire nitro. Dark blue city, amber street lamps, lime buttons. An endless traffic racer with keyboard, gamepad and touch controls and a live tuning panel.',
        },
        injectTo: 'head',
      },
    ],
  };
  return {
    base: './',
    define: { __DEV_TOOLS__: JSON.stringify(command === 'serve' || mode === 'playtest') },
    plugins: oneFile ? [viteSingleFile({ removeViteModuleLoader: true }), nameIt, ...(mode === 'playtest' ? [describeIt] : [])] : [],
    server: { port: 5173, strictPort: false },
    build: {
      outDir,
      target: 'es2022',
      assetsInlineLimit: oneFile ? 100_000_000 : 0,
      chunkSizeWarningLimit: 900,
    },
  };
});
