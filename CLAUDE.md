# NIGHTLINE // OVERDRIVE

Browser highway-traffic racer. The full brief is `docs/SPEC.md`. Current state and decisions are in `docs/PROGRESS.md`.
Decision test: does it make the player lean forward at 250 km/h and say "one more run"?
Priority order: never crashes > driving feel > art direction > mid-range Android performance > retention > features.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on localhost:5173. Add `?debug` for the tuning panel and stats |
| `npm run dev:lan` | Same, reachable from a phone on the same Wi-Fi |
| `npm run typecheck` | Strict TypeScript check |
| `npm test` | Vitest: logic, handling targets, fairness |
| `npm run test:fair` | Only the fairness proof: 1,000 seeds on the plain roads and 400 on the pass |
| `npm run test:e2e` | Playwright smoke tests. Add `-- --workers=1` when less than 2 GB of memory is free |
| `npm run build:web` | Website build into `dist/web` |
| `npm run build:single` | One self-contained `dist/single/nightline.html` |
| `npm run build:playtest` | Single file with the tuning panel included, for phone playtests |
| `npm run art [job] [names]` | Remakes the pictures in `src/assets/` (AVIF), or with `car` the model `assets/cars/coupe.glb`. The jobs are listed at the top of `art/make.mjs`. Needs Blender 5.3 and Python with PIL and numpy |

`build:poki` and `build:crazygames` arrive in Phase 6.

## Architecture rules

- `src/sim/` never imports Three.js and never touches the DOM. It runs headless in Vitest. A unit test enforces this.
- Modules talk through the typed `EventBus` (`src/core/events.ts`), not by reaching into each other.
- One state machine (`src/core/StateMachine.ts`). Illegal transitions are logged and ignored.
- Simulation is fixed 60 Hz with an accumulator and render interpolation. Frame time is clamped to 0.05 s.
- The sim runs on a straight road: `s` distance, `d` lateral (right is positive), speeds in m/s. Curves and hills exist only in the shared vertex chunk `src/render/bend.ts`, which reads the line of the road from a small picture laid out from `curvatureAt` and `gradeAt` in `src/config/road.ts`. Every world material must use it.
- Floating origin: the player is at world z = 0, forward is -Z, and the world scrolls.
- Gameplay randomness uses the seeded `Rng` in the sim. Visual randomness uses a separate `Rng`. Never call `Math.random` in `sim/`.
- Every tunable number is in `src/config/tuning.ts`.
- No runtime CDN and no third-party assets. Pictures in `src/assets/` come from our own scripts in `art/`. `base: './'`.
- Dev tools (`__NIGHTLINE__`, tuning panel) sit behind the `__DEV_TOOLS__` compile-time flag.
- No allocation in the drive loop. Pool everything.
- All user-facing text goes through `src/ui/i18n.ts`.
- Read the installed Three.js source before using an API you are unsure of. `three` is pinned to 0.188.0, WebGL2 only.

## Rendering notes

- `bendable()` in `src/render/bend.ts` patches every world material. Lighting is our own (`light.ts`), not three's. All light that falls on the road is painted into one picture first (`GroundLight.ts`).
- Draw order comes from `DRAW` in `uniforms.ts`. Shader output, exposure and tone mapping live in `output.ts`.
- The roadside: `World.ts` picks scenes, `roadside.ts` has the city and helpers, `countryside.ts` Kashmir and the plains, `mountains.ts` the hairpin pass of Gulmarg and Pahalgam (land `alpine`, `route.id` `pass`), `foliage.ts` the plant cards, `pictures.ts` the loading. What a country looks like and what its boards say is in `src/config/places.ts`.
- Anything long beside the road must be cut every 10 m (`STEP`), because the road bends only at corners.
- `LEAF` values in `GeoBuilder.ts`: 2.5 and more means a plant card. Keep random parts of a palm leaf below that.
- Traffic is listed in `src/config/vehicles.ts` with weights per region (`world`, `india`, `hills`). Shapes are in `carGeometry.ts` and `indian.ts`; how each part takes the light is in `Fleet.ts`. Names and badges stay made up.
- `assets/cars/<car id>.glb` replaces a player car's shape on Medium and High. What a file must hold is in `assets/cars/README.md`. `models.ts` reads and checks it, `HeroModel.ts` draws it, and the shape from `heroes.ts` stays for Low, for shadows, for the wet road, and for when the file fails.
- Three car shapes by distance: near, far, and a few boxes. Distances per quality are in `Cars.setDetail`.
- Never add a call that waits for the graphics card (`readPixels`, program or shader queries) outside `GameRenderer.clock` and `warmUp`.
- Weather requests are always mocked in tests (`tests/e2e/hosts.ts`). Never send a searched or test position to bigdatacloud.

## Looking at the game from a script

All of these use `scripts/lib.mjs`, which always closes its browser. Pictures go to `.shots/`. Run one at a time: they share the graphics chip.

- `node scripts/sheet.mjs car|heroes|traffic|india|newfront|newback|kashmir|hillsky|hairpins|hairviews|above|valley|homes|fields|woods|lands|tunnel|events|cockpit|views ... [quality]`: contact sheet of many scenes. `ONLY=0,1 W=800` keeps it short
- `node scripts/shots.mjs wide|tall|side [quality] [regex]`: store pictures for a computer and for a phone upright and sideways. Two or three per run when memory is short
- `node scripts/ui.mjs [regex]`: every screen at three window sizes. `TOUCH=1` for phones
- `W=1536 H=730 DPR=1.25 node scripts/perf.mjs auto`: frame rates on this computer
- `node scripts/garage.mjs desk|tall|wide`: buys, tries on, drives, and prints the save
- `node scripts/turn.mjs`: the cockpit with the wheel hard over. `node scripts/over.mjs`: OVERDRIVE
- `node scripts/listen.mjs [seconds] [song|alone|engine] [coupe|drift|track|hyper]`: records a drive to a WAV file with a spectrogram

## Budgets

| | Low | Medium | High |
|---|---|---|---|
| Target FPS | 30 | 60 | 60+ |
| DPR cap | 1.0 | 1.5 | 1.75 |
| Draw calls | 90 | 150 | 250 |
| Triangles | 120k | 300k | 700k |

At most 1 directional light. Sky light comes from two uniforms in `light.ts`. JS under 500 KB gzipped, initial download under 3 MB.
