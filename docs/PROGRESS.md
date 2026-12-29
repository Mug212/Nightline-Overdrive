# Progress

## Phase checklist

- [x] **Phase 1: Feel.** Built and shown. The verdict: "feel is not that good", "looks very basic", make it harder, more realistic, with live weather and more camera views. The rework below is the answer
- [x] **Phase 2: One beautiful kilometre.** Approved by the user on 2026-12-26, with one correction: in the cockpit the turning wheel hid the road. Fixed
- [ ] **Phase 3: Sound and OVERDRIVE.** Built: music in layers that follow the combo, near-miss notes in key and on the beat, OVERDRIVE at x10. Named near misses, Slingshot and the Director are in. **Waiting for the user to listen**
- [ ] **Phase 4: World.** Built: six weathers, sun and moon, live location, drive side by country, four cameras, tunnel, road works. Six kinds of land (temperate, India, desert, tropics, the Kashmir valley, the snowy pass of Gulmarg and Pahalgam) with their own streets, plants, traffic, boards and scripts. 25 kinds of traffic, 18 of them only on Indian roads. Eight player cars. Still missing: look-back and photo cameras
- [ ] **Phase 5: Game.** Built: Night Credits, eight cars, garage with Cars and Style, missions, speed control (automatic, pedal, pedal and gears), steering choice on the phone menu (thumb, buttons, tilt), pay and next goal on the results screen. **Gate waits for a person:** first load to buying a car without explanation. Still missing: gems, the shop with its test checkout
- [ ] **Phase 6: Ship.** Gate: everything in SPEC section 14
- [ ] **Phase 7: Second wave.** One at a time, order chosen by the user

## Measurements

On the user's own laptop: Intel UHD graphics, 1920x1080 at 125 %, 120 Hz screen.

| What | Target | Measured |
|---|---|---|
| Fairness | a survivable path always exists | 1,000 seeds x 60 s at full difficulty: passes, a third each on dry, wet and snowy road, and a third each with the traffic of the world, India and the hills. 400 more seeds on the pass, no crash, above 140 km/h on average |
| Frame rate, Medium | 60 | 60 drawn pictures a second on a quiet PC in eight scenes including Kashmir and India, longest pause 30 ms, with the picture scaled to 0.64 to 0.8 each way. 13 to 46, with pauses of about a second, while the PC is short of memory or another program uses the graphics chip |
| Start to menu | under 10 s | 3 to 7 s on a quiet PC, over 45 s when it is out of memory |
| Cost of the photo look and the curved road, Medium at 1280x720 | as little as possible | about 0.8 ms a frame more than on 2026-12-28 (10 to 12 ms before and after), nearly all of it in pixels |
| Triangles, Low | 120k | enforced by test in Reykjavik, Mumbai, Srinagar and Gulmarg |
| Triangles and calls, Medium | 300k, 150 | enforced by test from the chase camera. Cockpit in the rain: 281k seen in `perf.mjs`, not enforced |
| Player's coupe, whole car | under 100k triangles | 55,176, before 13,672. Enforced by test. Costs 0.5 to 0.9 ms a frame while driving on this laptop, 1.5 ms in the garage on High |
| JS, gzipped | 500 KB | 365 KB, 21 KB of it the reader for GLB files |
| Whole website | 3 MB | 2.4 MB. The single file is 2.9 MB, close to its limit: it carries pictures and models as text, a third larger |
| First new car | about 20 minutes | 14 to 26 minutes, all four cars after 5 to 7 hours. Worked out with a bot that drives like a typical player, enforced by test |
| Memory of the test browser | flat | about 0.8 GB, half of it for graphics, flat over ten tests in a row |
| Restart | under 1 s | 0.5 s rolling start, enforced by test |
| Memory over 10 minutes | flat | geometries, textures and programs unchanged, enforced by test. Also flat over 22 minutes by hand, and after trying on every car and rim |

## Known weak spots

- When the PC is nearly out of memory or another program uses the graphics chip, single pauses of about a second can still happen, and the start can take over 45 s.
- High, chosen by hand, runs at 21 to 27 pictures a second on the Intel chip. The settings screen says so. Auto stays on Medium there.
- Pauses of 0.2 to 1 s showed up in 4 of 12 scenes in two runs of `perf.mjs` on 2026-12-26, in a different scene each time. A third run of 56 s in the cockpit had none. The PC had 1.3 GB free, which is the likely cause, but it is not proven.
- Nobody has listened to the sound or the music yet. They are only measured: no clipping, no broken samples, clean loop seams, four engines equally loud and different in tone.
- A gamepad cannot move through the garage. It can only go back.
- Two browser tests at once need more memory than this PC has free. Pages then crash. Use `--workers=1`.
- Only the coupe has a detailed model. A second one of the same size would push the single file over 3 MB.
- The frame rate on a GTX 1650 has not been measured, only on this Intel chip.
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
| 2026-12-26 | At most two unfinished frames wait on the graphics card (`Backlog.ts`), and frame rates are counted in drawn pictures, not screen refreshes | When frames pile up Chromium drops a page to one picture a second. An earlier "92 to 120 fps" counted refreshes and was wrong |
| 2026-12-26 | The picture size is remembered per kind of scene and only changes at a cut. A quality picked by hand is never scaled, but the settings say so when it is too much | Resizing during a drive is visible. The player's own choice is respected |
| 2026-12-26 | Snowy nights have their own sky and whiter lamps | Orange lamps on snow looked like sand |
| 2026-12-26 | Bus doors sit on the kerb side of the country | They opened into traffic wherever people drive on the left |
| 2026-12-26 | Nitro shows as four jets that light the road (`Jets.ts`) instead of particles | Reads as power from behind, also in the wet reflection |
| 2026-12-26 | Parked cars right beside the player use the full model | They pass at two metres |
| 2026-12-26 | Car windows are see-through: seats, a driver and the far windows are worked out in the shader (`cabin.ts`) | Opaque glass is a flat grey panel under an even sky. No extra draw calls. Low keeps plain glass |
| 2026-12-26 | No sharp sun glint on anything under closed cloud | There is no sun disc to mirror |
| 2026-12-26 | On an upright phone the news banner sits below the car | At the top it hid oncoming traffic |
| 2026-12-26 | A site with strict host rules must allow `api.bigdatacloud.net` and `api-bdc.io` | The address service redirects browsers to the second one |
| 2026-12-26 | The wheel turns at most 25 degrees in the cockpit, and the pillar is slimmer | The user: it hides the front view while turning |
| 2026-12-26 | The garage is the street itself with the road closed, not a separate room | No loading, and the car is seen in the light it is driven in. A lamp above it keeps it readable in shade and at night |
| 2026-12-26 | Four cars with their own bodies, engines and handling. Prices 0, 10,000, 50,000 and 120,000 | Each has a trade-off, so the dearest is not simply the best |
| 2026-12-26 | A tap in the garage shows a car or look at once. Only the big button spends | No accidental purchase |
| 2026-12-26 | The garage has two tabs, Cars and Style. No empty Shop or Missions tab | No dead buttons |
| 2026-12-26 | Results on a phone held sideways use two columns | Pay and next goal pushed the buttons off a 360-pixel-high screen |
| 2026-12-26 | Tests that count shapes on the graphics card wait until the game has prepared them all | A slow start opens the menu before that, by design, and the test took late uploads for a leak |
| 2026-12-26 | Indian vehicles have true sizes and familiar shapes, but made-up names and badges | The user asked for Swift, Creta, Scorpio and others. Those names and faces belong to their makers, and the brief forbids real brands |
| 2026-12-26 | Trees, snow peaks, rock, stone wall, grass and soil are pictures made by our own scripts in `art/` (Blender and numpy), bundled with the game | The user asked for Blender. This relaxes "no external asset files": still no third-party material and nothing loaded from elsewhere |
| 2026-12-26 | A tree is one flat card of two triangles that turns to the eye, lit with its own surface directions | Looks like a real tree and costs less than the old solid ones |
| 2026-12-26 | The mountain range is drawn inside the sky, not as shapes | Real light and snow line on the peaks for no extra draw call |
| 2026-12-26 | Mountain land is chosen by height boxes on the map (`HEIGHTS` in `places.ts`) and has its own traffic mix `hills` | Srinagar should not look like Delhi. Jeeps, shared taxis, pickups and lorries rule these roads |
| 2026-12-26 | "Famous roads" buttons in the weather panel | Kashmir can be driven from anywhere, with its live weather, without typing |
| 2026-12-26 | Steering is chosen on the phone menu, one tap for tilt. It starts straight at however the phone is held, and falls back to the thumb if there is no sensor or no permission | The user asked for tilt. In the settings nobody found it |
| 2026-12-26 | The fairness proof also covers a third of its seeds on hill roads with a 2.6 m wide sack lorry | New vehicles must not break the promise |
| 2026-12-29 | Bark, leaves, rock, turf, brick, asphalt, clouds and peaks are rendered in Blender by our own scripts and stored as AVIF | Photo-like surfaces, and the whole website is still 1.9 MB. Browsers without AVIF (iOS before 16) keep the plain placeholder pictures |
| 2026-12-29 | The road is a real curved line, laid out as points in a small picture that the vertex shader reads | Sums of sines cannot turn back on themselves. The sim still runs on a straight road |
| 2026-12-29 | Gulmarg and Pahalgam (with Sonamarg) get their own land: eight hairpins of 166 degrees on a climb of 8.5 %, dense snowy firs and a drop of over 100 m | Asked for by the user |
| 2026-12-29 | The car brakes for hairpins by itself in every drive mode, and traffic does too | Nobody could make a 41 m bend at 250 km/h, and a crash there would not be the player's fault. No obstacle stands within 300 m behind a hairpin |
| 2026-12-29 | Hills sink into the haze near the end of the view | Hides where the last piece of land is cut off |
| 2026-12-29 | Srinagar got a valley of orchards, rice terraces and brick houses. Its meadow moved up to the pass | Asked for by the user |
| 2026-12-29 | Player cars can come from `assets/cars/<car id>.glb`, and the coupe does. The shape built in code stays as fallback, for Low, and for shadow and wet-road reflection | Asked for by the user. Low has 120k triangles for everything, and nobody sees the difference in a shadow |
| 2026-12-29 | The coupe is modelled by `art/car.py` in Blender and thinned out from 79k to 55k triangles | No third-party assets. At 79k Medium went over its 300k budget in the rain, and side by side the two look the same |
| 2026-12-29 | Paint is a `MeshPhysicalMaterial` with the values the user gave (`LACQUER` in `tuning.ts`), but lit by our own light model | One light for the whole world. The other finishes from the garage keep their own values |
