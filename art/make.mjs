// Makes the pictures in src/assets again. Only needed after a change in this folder: the results are
// checked in. Needs Blender, and Python with numpy and Pillow.
// npm run art [trees|peaks|tiles] [plant names...]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const raw = join(here, 'raw'), out = join(here, '..', 'src', 'assets');
for (const d of [raw, out]) mkdirSync(d, { recursive: true });

const run = (program, args) => {
  const r = spawnSync(program, args, { stdio: 'inherit' });
  if (r.error || r.status) throw new Error(`${program} failed: ${r.error?.message ?? `exit ${r.status}`}`);
};
const blender = () => {
  if (process.env.BLENDER) return process.env.BLENDER;
  const home = 'C:/Program Files/Blender Foundation';
  const found = existsSync(home) ? readdirSync(home).sort().reverse().map((v) => `${home}/${v}/blender.exe`).find(existsSync) : null;
  return found ?? 'blender';
};
const python = process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');

const [what = 'all', ...names] = process.argv.slice(2);
if (!['all', 'trees', 'peaks', 'tiles'].includes(what)) throw new Error('Say trees, peaks, tiles or nothing.');
if (what === 'all' || what === 'trees') {
  run(blender(), ['-b', '--python', join(here, 'trees.py'), '--', raw, ...names]);
  run(python, [join(here, 'sheet.py'), raw, out]);
}
if (what === 'all' || what === 'peaks') run(python, [join(here, 'peaks.py'), raw, out]);
if (what === 'all' || what === 'tiles') run(python, [join(here, 'tiles.py'), raw, out]);
