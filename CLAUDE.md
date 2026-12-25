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
| `npm run test:fair` | Only the 1,000-seed fairness proof |
| `npm run test:e2e` | Playwright smoke tests |
| `npm run build:web` | Website build into `dist/web` |
| `npm run build:single` | One self-contained `dist/single/nightline.html` |
| `npm run build:playtest` | Single file with the tuning panel included, for phone playtests |

`build:poki` and `build:crazygames` arrive in Phase 6.

## Architecture rules

- `src/sim/` never imports Three.js and never touches the DOM. It runs headless in Vitest. A unit test enforces this.
- Modules talk through the typed `EventBus` (`src/core/events.ts`), not by reaching into each other.
- One state machine (`src/core/StateMachine.ts`). Illegal transitions are logged and ignored.
- Simulation is fixed 60 Hz with an accumulator and render interpolation. Frame time is clamped to 0.05 s.
- The sim runs on a straight road: `s` distance, `d` lateral (right is positive), speeds in m/s. Curves and hills exist only in the shared vertex chunk `src/render/bend.ts`. Every world material must use it.
- Floating origin: the player is at world z = 0, forward is -Z, and the world scrolls.
- Gameplay randomness uses the seeded `Rng` in the sim. Visual randomness uses a separate `Rng`. Never call `Math.random` in `sim/`.
- Every tunable number is in `src/config/tuning.ts`.
- No runtime CDN and no external asset files. `base: './'`.
- Dev tools (`__NIGHTLINE__`, tuning panel) sit behind the `__DEV_TOOLS__` compile-time flag.
- No allocation in the drive loop. Pool everything.
- All user-facing text goes through `src/ui/i18n.ts`.
- Read the installed Three.js source before using an API you are unsure of. `three` is pinned to 0.188.0, WebGL2 only.

## Budgets

| | Low | Medium | High |
|---|---|---|---|
| Target FPS | 30 | 60 | 60+ |
| DPR cap | 1.0 | 1.5 | 1.75 |
| Draw calls | 90 | 150 | 250 |
| Triangles | 120k | 300k | 700k |

At most 1 directional and 1 hemisphere light (plus 1 spot on High). JS under 500 KB gzipped, initial download under 3 MB.
