# Progress

## Phase checklist

- [x] **Phase 1: Feel.** Built and shown. The verdict: "feel is not that good", "looks very basic", make it harder, more realistic, with live weather and more camera views. The rework below is the answer
- [ ] **Phase 2: One beautiful kilometre.** Built. **Waiting for the user to approve the pictures**
- [ ] **Phase 3: Sound and OVERDRIVE.** Sound effects, engine and slipstream are built early. Still missing: music, combo escalation, OVERDRIVE, named near misses, the Director
- [ ] **Phase 4: World.** Built early: six weathers, sun and moon, five districts, live location, road signs, drive side by country, four cameras. Still missing: tunnel, more player cars, look-back and photo cameras
- [ ] **Phase 5: Game.** Gate: first load to buying a car without explanation
- [ ] **Phase 6: Ship.** Gate: everything in SPEC section 14
- [ ] **Phase 7: Second wave.** One at a time, order chosen by the user

## Measurements

On the user's own laptop: Intel UHD graphics, 1920x1080 at 125 %, 120 Hz screen.

| What | Target | Measured |
|---|---|---|
| Fairness | a survivable path always exists | 1,000 seeds x 60 s at full difficulty: 0 crashes, 0 touches, mean 232 km/h, a third each on dry, wet and snowy road |
| Frame rate, Medium | 60 | 56 to 60, after the picture is scaled to 0.64 to 0.8 of the pixels each way |
| Start to menu | under 10 s | 3 to 5 s on a quiet PC, up to 20 s when it is out of memory |
| Triangles, Low | 120k | up to 113k, enforced by test |
| Triangles and calls, Medium | 300k, 150 | enforced by test |
| JS, gzipped | 500 KB | 247 KB |
| Restart | under 1 s | 0.5 s rolling start, enforced by test |
| Memory over 10 minutes | flat | geometries, textures and programs unchanged, enforced by test |

## Known weak spots

- When the PC is nearly out of memory or another program uses the graphics chip, single pauses of about a second can still happen.
- Nobody has listened to the sound yet. It is only measured: no clipping, no broken samples, clean loop seams.
- No real phone, no iPhone, no Firefox and no gamepad has been tried.
- The weather comes from Open-Meteo's free service. That is fine for testing, but not for a site with ads (see `examples/weather-proxy`).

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
| 2026-12-25 | Pulled the look of Phase 2, most of Phase 4 and the sound of Phase 3 forward | The user's verdict on Phase 1 asked for realism, live weather, difficulty and cameras at once |
| 2026-12-25 | Curves now push the car outward, and wind pushes it in storms | Feel: the road has to fight back. Replaces "curves do not push the car sideways" |
| 2026-12-25 | Traffic may leave 0.75 s to weave at full difficulty (was 0.86 s), and touches now add damage | "Make it more hard". The fairness proof still holds |
| 2026-12-25 | Four cameras: chase, bonnet, cockpit with working instruments and mirror, and a news helicopter with headlines about the drive | The helicopter is the "something unique" |
| 2026-12-25 | Location comes from the time zone, then the network address. GPS only after a tap | Brief: never prompt for GPS on load |
| 2026-12-25 | All sounds are calculated in a worker while the menu shows | No audio files are allowed, and calculating them on the main thread made the menu stutter |
| 2026-12-25 | Own light model instead of the one in three.js (`src/render/light.ts`), and all light on the road painted once per frame into one small picture (`GroundLight.ts`) | Took a rain frame on the Intel chip from 25.6 to about 20 ms with the same look |
| 2026-12-25 | The picture is timed once per kind of scene and scaled to fit, and a fast screen is drawn on every second refresh (`Pace.ts`) | A saturated graphics chip builds a queue: late steering and one-second pauses. Even 60 beats uneven 80 |
| 2026-12-26 | Start-up asks the driver one question at a time and waits without blocking | With another program using the graphics chip the page froze for up to a minute, and the watchdog could not run either |
| 2026-12-26 | Start and crash scenes run by the real clock | On a starved PC a two-second crash scene took 40 s |
| 2026-12-26 | A third, very simple car for the far distance, and no car bodies in the reflection on Low | Low drew 240k triangles against a budget of 120k |
| 2026-12-26 | `build:web` prints a loud warning while the free weather service is selected | Brief, section 7 |
