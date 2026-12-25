# Progress

## Phase checklist

- [ ] **Phase 1: Feel.** Built. Unit tests, 1,000-seed fairness and restart under 1 s all pass. **Waiting for the user to approve the driving feel**
- [ ] **Phase 2: One beautiful kilometre.** Gate: store-page screenshots, **user approves**
- [ ] **Phase 3: Sound and OVERDRIVE.** Gate: a run has clear build, peak and release
- [ ] **Phase 4: World.** Gate: readable contact sheet of weather × time × camera
- [ ] **Phase 5: Game.** Gate: first load to buying a car without explanation
- [ ] **Phase 6: Ship.** Gate: everything in SPEC section 14
- [ ] **Phase 7: Second wave.** One at a time, order chosen by the user

## Phase 1 measurements

| What | Target | Measured |
|---|---|---|
| 0 to 200 km/h | about 9 s | 8 to 10 s, enforced by test |
| Lane change at 200 km/h | about 0.55 s | 0.48 to 0.62 s, enforced by test |
| Handling at 60 to 240 Hz | identical | same step count and path, enforced by test |
| Fairness | a survivable path always exists | 1,000 seeds x 60 s at full difficulty: 0 crashes, 0 touches, mean 222 km/h |
| Restart | under 1 s | 0.5 s rolling start, enforced by test |
| Draw calls, triangles | 90, 120k (Low) | about 20, 28k |
| JS, gzipped | 500 KB | 163 KB |
| Memory over 10 minutes | flat | geometries, textures and programs unchanged, enforced by test |

## Not in the game yet, on purpose

No sound (Phase 3). No slipstream, named near misses, OVERDRIVE or Director (Phase 3). One camera (Phase 4). Weather,
location, drive side by country (Phase 4). Hindi (Phase 6). The UI does not mention any of them.

## Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-25 | A run opens with a 0.5 s rolling start with live steering. 3-2-1 is used only after a pause | A 3-2-1 before every run breaks the one-second restart |
| 2026-12-25 | CRASH can go straight to RESULTS | The revive offer is conditional |
| 2026-12-25 | The barrier sits 0.6 m outside the lane | A normal shoulder would be a safe place to farm near misses. A test covers it |
| 2026-12-25 | Traffic on each side is one stream with a guaranteed "weave gap" between neighbours in different lanes | Makes passability a property of the traffic, not luck. The gap shrinks from 1.35 s to 0.86 s of player travel as a run goes on |
| 2026-12-25 | The fairness test also demands an average above 205 km/h | The first version passed only because the bot crawled at 90 km/h, which proved nothing |
| 2026-12-25 | Oncoming vehicles never change lane | At over 300 km/h closing speed no signal gives fair warning |
| 2026-12-25 | Hits from behind and nudges under 24 km/h never end a run | Bias collisions to the player |
| 2026-12-25 | A lost combo drops to zero, not one step | Makes x10 worth protecting. Revisit after playtests |
| 2026-12-25 | The combo counter sits on the car's rear glass | Closest dark surface to the eyes, and it never covers traffic |
| 2026-12-25 | Curves use the exact road shape as sums of sines, not a parabola | Bends arrive and pass like a real road, with zero offset and slope at the car |
| 2026-12-25 | Hills are limited so a crest never hides traffic nearer than about 450 m | Fairness |
| 2026-12-25 | Curves do not push the car sideways | Follows the brief. Open question for the user |
| 2026-12-25 | Added a `playtest` build: single file with the tuning panel | Lets the user judge feel on a phone |
| 2026-12-25 | `build:poki` and `build:crazygames` are not in package.json yet | They would be empty shells before Phase 6 |
| 2026-12-25 | Portal docs read. Poki moved to developers.poki.com | See PLAN.md, points 5 and 6 |
