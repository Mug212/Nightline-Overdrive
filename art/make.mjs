// Makes the pictures in src/assets again. Only needed after a change in this folder: the results are
// checked in. Needs Blender, and Python with numpy and Pillow.
// npm run art [trees|peaks|tiles|surfaces|clouds|car] [plant or surface names...]
// car makes assets/cars/coupe.glb, the detailed shape of the first car.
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
if (!['all', 'trees', 'peaks', 'tiles', 'surfaces', 'clouds', 'car'].includes(what)) throw new Error('Say trees, peaks, tiles, surfaces, clouds, car or nothing.');
if (what === 'all' || what === 'trees') {
  run(blender(), ['-b', '--python', join(here, 'trees.py'), '--', raw, ...names]);
  run(python, [join(here, 'sheet.py'), raw, out]);
}
if (what === 'all' || what === 'peaks') run(python, [join(here, 'peaks.py'), raw, out]);
if (what === 'all' || what === 'tiles') run(python, [join(here, 'tiles.py'), raw, out]);
if (what === 'all' || what === 'surfaces') run(python, [join(here, 'surfaces.py'), raw, out, ...names]);
if (what === 'all' || what === 'clouds') {
  // About six minutes on a small graphics card.
  for (const sky of ['fair', 'closed']) run(blender(), ['-b', '--python', join(here, 'clouds.py'), '--', raw, sky, '2048', '64']);
  run(python, [join(here, 'sky.py'), raw, out]);
}
if (what === 'all' || what === 'car') {
  const cars = join(here, '..', 'assets', 'cars');
  mkdirSync(cars, { recursive: true });
  run(python, [join(here, 'car_tex.py'), raw]);
  run(blender(), ['-b', '--python', join(here, 'car.py'), '--', raw]);
  // Fewer triangles where the body is nearly flat, places to half a millimetre, and packed. It keeps the names, which the game goes by.
  run(python, [join(here, 'car_pack.py'), raw, 'coupe']);
  // Paths from the project folder have no spaces in them, whatever the folder itself is called.
  const r = spawnSync('npx --yes gltfpack@1.3.0 -i art/raw/coupe.glb -o assets/cars/coupe.glb -cz -kn -km -vp 13 -vn 9 -vt 11 -vc 6 -si 0.7', { cwd: join(here, '..'), shell: true, stdio: 'inherit' });
  if (r.status) throw new Error('gltfpack failed');
}
