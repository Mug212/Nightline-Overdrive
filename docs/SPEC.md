# NIGHTLINE // OVERDRIVE: build brief for Claude Code

You are the lead engineer, technical artist and game designer on **NIGHTLINE // OVERDRIVE**, a 3D highway-traffic racing game that runs in mobile and desktop browsers. The player threads a fast car through night traffic, under the weather that is actually outside their window.

**The one-sentence test for every decision:** does it make the player lean forward at 250 km/h and say "one more run"?

Priorities, highest first. When two conflict, the higher one wins.

1. It never crashes, hangs or shows a blank screen.
2. Driving feels superb.
3. It looks like a real art-directed game, not a Three.js demo.
4. It runs smoothly on a mid-range Android phone.
5. Retention and monetization.
6. Feature count.

A smaller game that is excellent beats a complete one that is mediocre.

---

## 0. How to work

**Start in an empty folder.** Before writing game code:

1. Save this brief as `docs/SPEC.md`.
2. Write a short `CLAUDE.md`: commands, architecture rules from section 2, budgets from section 3.
3. Write `docs/PROGRESS.md`: the phase checklist from section 12, plus a decisions log.
4. Show me a one-page plan and anything in this brief you think is wrong. Then start Phase 1 without waiting, unless something truly blocks you.

**Working rules**

- Build in the phase order of section 12. Do not start a phase until the previous gate passes.
- **Look at your work.** After each visual change, take Playwright screenshots, open them, and criticise them as an art director would: silhouette, value contrast, colour, scale, readability. Name the three weakest things and fix them. Do this at least three times per visual phase.
- No placeholder functions, no `TODO` in shipped paths, no buttons that do nothing. If something is deferred, leave it out of the UI and list it in `PROGRESS.md`.
- Before writing any ad SDK, weather or Three.js code you are unsure of, read the current docs or the installed source. Do not guess an API. Links are in section 13.
- Make routine calls yourself and log them. Ask me only when a choice costs money, needs an account, or is hard to undo.
- Commit at every gate with a clear message.
- Report honestly. If you could not test something (real iPhone, real ads), say so and list it in `docs/MANUAL_QA.md`.

---

## 1. The game in one minute

- Endless four-lane highway at night. Auto-accelerate, steer, brake, nitro.
- Passing close to traffic scores a **near miss** and builds a combo (x2 to x10). Hitting something ends the run.
- The oncoming lanes pay double. Nitro refills from near misses and slipstreaming, so **risk is the fuel**.
- The music, city lights and camera intensify as the combo climbs. At x10 the world hits **OVERDRIVE**.
- Runs last 1 to 4 minutes. Restarting takes under a second.

**Core loop:** drive → take risks → fill nitro → go faster → bigger risks → crash → "I nearly had it" → again.
**Meta loop:** credits and missions → cars and looks → daily run and ghost challenges → come back tomorrow.

---

## 2. Stack and architecture

- **Vite + TypeScript (strict) + `three@0.188.0` from npm**, pinned exactly. Vitest for logic, Playwright for smoke tests and screenshots. Scripts must work on Windows, macOS and Linux.
- No runtime CDN. Three.js and fonts are bundled, because Poki blocks external libraries by default.
- `three@0.188.0` is **WebGL2 only**. WebGL1 was removed in r163, so there is no WebGL1 fallback. A device without WebGL2 gets the recovery card in section 3.
- Addons from `three/addons/` are allowed because they are now bundled and versioned with the core. Import only what is used, and lazy-load post-processing on High tier only.
- `PCFSoftShadowMap` no longer exists in this release. Use `PCFShadowMap`.
- Asset paths are relative (`base: './'`). Portals host the game in a subfolder.

**Builds**

| Command | Output |
|---|---|
| `npm run dev` | Local development with mock ads |
| `npm run build:web` | Own website: AdSense H5, live weather, sponsors |
| `npm run build:poki` | Poki rules |
| `npm run build:crazygames` | CrazyGames rules |
| `npm run build:single` | One self-contained `nightline.html` that runs by double-click (`vite-plugin-singlefile`) |

**Modules** (`src/`)

```
config/        CONFIG, tuning tables, STORE_CATALOG, platform capability matrix
core/          GameEngine, fixed-step loop, state machine, EventBus, seeded RNG, Pool
safety/        SafeStorage, SafeAudio, SafeNetwork, error log, context-loss, QualityScaler
sim/           player, traffic, collision, near miss, director, scoring (NO Three.js, NO DOM)
render/        renderer, WorldBuilder, VehicleFactory, sky, weather FX, cameras, shaders, post
audio/         AudioEngine, engine synth, music director, ambience
services/      WeatherSync, SunMoon, Analytics, Leaderboard
monetization/  MonetizationManager + adapters, StoreManager, SponsorManager
ui/            UIManager, screens, HUD, touch controls, icons
```

**Rules that keep it stable**

- `sim/` never imports Three.js or touches the DOM. It must run headless in Vitest.
- Modules talk through a typed `EventBus`, not by reaching into each other.
- One explicit state machine: `BOOT → MENU → COUNTDOWN → DRIVING → CRASH → REVIVE_OFFER → RESULTS`, plus `PAUSED` and `AD_BREAK` overlays. Illegal transitions are logged and ignored.
- **Fixed 60 Hz simulation with an accumulator and render interpolation.** Clamp frame time to 0.05 s and cap catch-up steps. Handling must be identical at 60, 120 and 165 Hz.
- **Simulate on a straight road, bend it visually.** Positions are `s` (distance), `d` (lateral) and `h`. Curves and hills are a shared vertex-shader chunk that offsets by depth and is zero near the player. Collisions stay simple and bulletproof. Every world material needs the chunk, including instanced meshes, particles, sprites and depth materials. Expand bounds so frustum culling does not pop objects.
- **Floating origin.** The player stays near the world origin and the world scrolls, so an hour-long run has no precision jitter.
- All randomness that affects gameplay goes through one seeded RNG. Visual randomness uses another.

---

## 3. Stability and performance

**Boot**

- A CSS-only branded loader is inlined in the HTML and paints before any JS. Stages reflect real work: Checking GPU → Building Highway → Generating Fleet → Tuning Audio → Syncing Weather → Ready.
- Network never blocks boot. Every stage has a timeout and a fallback. An 8-second watchdog forces the menu open in Low quality.
- Precompile with `renderer.compileAsync` and draw one hidden frame of each car, weather state and effect, so the first rain or first crash does not stutter.

**Defence**

- `SafeStorage` (falls back to memory, versioned schema with migrations, survives corrupt JSON), `SafeAudio` and `SafeNetwork` (AbortController, timeouts, response validation) wrap every risky call. The game is fully playable in incognito, in a sandboxed iframe, offline and with an ad blocker.
- Global `error` and `unhandledrejection` handlers log to a 50-entry ring buffer that can be copied from Settings. A failing optional system (weather, audio, ads) is switched off, and the loop continues.
- `webglcontextlost`: prevent default, pause, show "Graphics paused. Tap to resume". `webglcontextrestored`: rebuild render targets and the PMREM map, then resume paused. Test this with `WEBGL_lose_context`.
- No WebGL2: a styled card explaining what to try, never a black screen.
- Auto-pause on tab hide, blur and phone lock. Resume through a 3-2-1.

**Budgets**

| | Low | Medium | High |
|---|---|---|---|
| Target device | 3-year-old budget Android | mid phone, old laptop | desktop, flagship phone |
| Target FPS | 30 stable | 60 | 60 or more |
| DPR cap | 1.0 | 1.5 | 1.75 |
| Draw calls | 90 | 150 | 250 |
| Triangles | 120k | 300k | 700k |
| Real-time shadow | baked blob | 1024 map | 2048 map |
| Rain streaks | 400 | 1200 | 3000 |
| Post-processing | none | none | bloom, vignette, slight grain |

- **Lights:** at most 1 directional and 1 hemisphere, plus 1 spotlight on High only. Everything else that glows is emissive or additive. Fake headlight pools and streetlight pools inside the road shader.
- **Zero allocation in the drive loop.** Pool chunks, vehicles, particles and popups. Use `InstancedMesh` or `BatchedMesh` for traffic and roadside props. After 10 minutes of driving, `renderer.info.memory` must be flat.
- Total JS under 500 KB gzipped. Whole initial download under 3 MB.
- **Auto quality:** if average FPS stays under 28 for 3 seconds on Low, or under 45 on Medium or High, step down in this order: DPR, post, reflections, particles, shadows, skyline. Step up at most once per session, and only between runs. Never oscillate. Manual override: AUTO / LOW / MEDIUM / HIGH.

**Viewport:** `100dvh`, safe-area insets, `overflow: hidden`, `touch-action: none`, `user-select: none`. Designed layouts for both portrait and landscape: portrait raises the camera and widens the vertical FOV so the player still sees traffic early.

---

## 4. Art direction

The look is **a wet highway at 1 a.m., shot on film**: deep ink-blue darkness, sodium-amber pools of light, cold white headlights, red taillights smeared across wet asphalt. Avoid the default purple-and-cyan synthwave grid. Neon belongs to signs and cars, not to everything.

- **Palette:** ink `#070B14`, asphalt `#12161F`, sodium amber `#FFA53C`, headlight white `#EAF2FF`, brake red `#FF2B1F`, and one signal colour, acid lime `#D4FF3A`, kept for player feedback (combo, nitro, PLAY).
- **Type:** Overpass for text and gantry signs, since it descends from highway-sign lettering. Barlow Condensed for speed and score, with tabular numerals. Both are self-hosted through `@fontsource`, subset to the glyphs used.
- **Contrast is gameplay.** Traffic must read instantly in every weather. Check it by blurring a screenshot: can you still find every car?

**Road.** One shader does the heavy lifting: procedural asphalt grain, worn wheel tracks, patches and seams, anti-aliased lane paint that does not shimmer at distance, puddles from a noise mask, and a `wetness` uniform that drives roughness and reflection. On wet roads, every light source gets a stretched, rippling reflection streak. High tier adds a half-resolution planar reflection. This single effect sells the game, so spend time on it.

**Cars must not look like stacked boxes.** Build bodies by lofting: 14 to 20 cross-sections along the length, driven by side-profile and plan-profile curves, with a crisp shoulder line, tucked sills, real wheel arches and a separate tinted greenhouse. Bake ambient occlusion into vertex colours. Clearcoat paint with a metallic flake normal, inset light clusters with depth, dark panel gaps, mirrors, splitter, diffuser, plate. Wheels: lathed tyre with sidewall, instanced spokes, visible disc and caliper, blur disc at speed. All hero cars come from one parametric builder with different curve data.

| Car | Character |
|---|---|
| Street Coupe | Balanced, forgiving, free |
| Drift GT | Loose rear, long bonnet, best slipstream gain |
| Track Spec | Big wing, best grip and brakes, small nitro tank |
| Cyber Hypercar | Low wedge, highest top speed, hardest to stop |

Cars are side-grades. Use fictional names and shapes only, with no real brands or recognisable models.

**World.** Recycled chunks assembled from a district grammar: *Downtown canyon, Harbour bridge, Sodium tunnel, Industrial belt, Mountain pass, Coastal straight, Toll plaza*. Each has its own light rhythm, silhouette and sound, lasts 1.5 to 3 km, and is announced by a gantry. The skyline uses three parallax layers with lit window masks.

**Environment lighting.** `PMREMGenerator.fromScene()` on a small procedural scene (sky gradient, light strips, city glow band), regenerated only when the weather or district changes, never per frame. `ACESFilmicToneMapping`, `FogExp2`, sRGB output handled exactly once.

**Weather states.** Clear, Cloudy, Fog, Rain, Snow, Thunderstorm, each for day, golden hour and night. Each is one data object (sky, fog, wetness, wind, grip, particle and light values), and states cross-fade over about 8 seconds. Rain leans with speed and wind. Snow frosts barrier tops and narrows the clean wheel tracks. Lightning is directional, and thunder arrives late according to distance.

---

## 5. Driving feel

This decides whether the game is good. Tune it before building anything decorative. Put every number in `config/tuning.ts` and add a live tuning panel in dev (`?debug`).

**Starting values, to be tuned by play**

| Parameter | Start |
|---|---|
| Lane width | 3.6 m |
| Opening speed / soft cap / nitro cap | 110 / 240 / 310 km/h |
| 0 to 200 km/h | about 9 s |
| Lane change at 200 km/h | about 0.55 s |
| Rain / snow grip | 0.88 / 0.78 |
| Near miss | gap under 0.9 m and closing speed over 30 km/h |
| Insane near miss | gap under 0.35 m |
| Combo window | 3.0 s, shrinking to 1.8 s at x10 |
| Hitbox | 88% of visible width |

- Steering is analogue with a fast attack and slightly slower return. The car yaws, rolls and squats, and the body moves on springs over fixed wheels. Input to visible response within one simulation step plus one frame.
- Drift: brake while steering at speed. The rear steps out, smoke and squeal, small nitro gain, always recoverable.
- Bias collisions to the player. A light side touch scrapes with sparks and breaks the combo. Only a real hit ends the run.
- **Traffic is fair.** Vehicles have lane-keeping, following distance, braking and lane changes signalled for at least 1.2 s. They never change into the player's space inside the reaction window. The spawner always leaves at least one survivable path. **Prove this with a headless test that runs a bot through 1,000 seeds.**
- Traffic types: hatchback, sedan, SUV, van, semi-truck with side markers, bus, police cruiser.

**Cameras** (spring-interpolated, `C` or button)

1. **Chase:** lag, banking, FOV from 62 to 82 with speed, restrained shake above 180 km/h.
2. **Hood:** low and violent.
3. **Cockpit:** 3D dash, A-pillars, live gauges, synced wheel, working wipers that clear droplets from the glass.

**Controls**

- Keyboard: WASD or arrows, `Space` brake/drift, `Shift` nitro, `C` camera, `P` pause.
- Gamepad through the Gamepad API.
- Touch: three schemes to pick from. *Thumb slide* (default, relative drag anywhere on the left), *Buttons*, and *Tilt* (asks for iOS motion permission on tap, with calibration). Auto-throttle is on by default for touch. Nitro and brake sit under the right thumb.
- Haptics where `navigator.vibrate` exists.

**Modes:** **Endless Two-Way** (two lanes each way, painted centre line, barriers on the outer edges only, double score in oncoming). **Time Attack** (60 s, checkpoints add time). **Zen Cruise** (no crashes, no score pressure, traffic parts gently, best music). **Daily Run** (section 6).

---

## 6. Signature ideas

These give the game its own identity. **Core** ones ship in the first release. **Second wave** ones start only after the Phase 5 gate.

### Core

1. **OVERDRIVE.** At x10 combo, the music drops, streetlights and signs pulse on the beat, taillights stretch, colour deepens and score doubles for 8 seconds. Extend it with more near misses. This is the moment people will clip and share.
2. **Music that plays you.** One procedural track with layered stems: bass at x1, drums at x3, arpeggio at x5, lead at x8, everything in OVERDRIVE. Near misses trigger notes in key and quantised to the beat. A crash cuts to a low-passed tail and rain.
3. **Slipstream.** Tuck behind a truck to charge nitro. Air streaks converge and wind noise drops. Pull out at the last moment for a **Slingshot** bonus.
4. **Named near misses.** *Thread* (between two vehicles at once), *Ghost Pass* (oncoming, insane gap), *Trailer Kiss* (full length of a semi), *Last Second* (inside 0.25 s of impact). Each has its own score, sound and popup.
5. **The Director.** Traffic comes in waves of build, peak, release and set piece instead of a straight difficulty ramp. Set pieces: truck convoy, roadworks funnel, tunnel sprint, stalled car, a parting sea of brake lights.
6. **The sky outside your window.** Compute real sun elevation and moon phase from approximate location and time, with no network. Golden hour in the game is golden hour outside.
7. **Real road signs.** Gantries show the player's city and three real nearby cities with true great-circle distances, from a bundled table of about 250 world cities. Signs also carry live °C.
8. **Drive on your side.** Traffic side and cockpit steering-wheel side follow the player's country (left in India, UK, Japan, Australia and so on), with a manual override.
9. **Daily Run.** 90 seconds, one shared seed for everyone based on the UTC date, fixed weather, unlimited practice, first attempt marked as official.
10. **Beat my ghost.** After a Daily Run, a challenge link carries the seed, score and a compact ghost **inside the URL**: lateral position and speed at 5 Hz for 90 s is about 900 bytes. A friend opens it from WhatsApp and races the translucent ghost at once. No server needed. Validate and clamp everything decoded from a link, and treat it as untrusted. Never render its text as HTML.

### Second wave

11. **Heat.** Sustained risk raises a wanted level. Cruisers join, box you in and set rolling roadblocks. Shaking them pays a large bonus. Zen is exempt.
12. **Storm front.** A visible weather wall on the horizon that you drive into, with grip, light and sound changing as you cross it.
13. **Last six seconds.** A ring buffer replays the crash or best near miss from a cinematic angle in slow motion, always skippable.
14. **Photo mode.** Free camera, focal length, exposure, weather, plate text, PNG export.
15. **Car stories.** Each car has 5 mastery challenges that unlock a unique cosmetic, never power.

---

## 7. Location and weather

**Never prompt for GPS on load.** A permission popup before the first run costs players. Resolve in this order and upgrade silently:

1. **Time zone, instant and offline.** Map `Intl.DateTimeFormat().resolvedOptions().timeZone` to a representative city from the bundled table. Handle legacy names such as `Asia/Calcutta`. Badge: `APPROX`.
2. **IP lookup** through BigDataCloud without coordinates, web build only. Badge: `IP LIVE`.
3. **GPS**, only when the player taps "Use my exact city": `{ enableHighAccuracy: false, timeout: 4000, maximumAge: 600000 }`. Badge: `GPS LIVE`.
4. **Manual** search or override. Badge: `MANUAL`.

- `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude={LAT}&longitude={LON}&localityLanguage=en` is for the device's current location only. Do not send searched, cached or test coordinates to it. Mock it in all automated tests.
- Forecast: `{baseUrl}/v1/forecast?latitude={LAT}&longitude={LON}&current=temperature_2m,relative_humidity_2m,is_day,rain,showers,snowfall,weather_code,cloud_cover,wind_speed_10m&timezone=auto`
- `CONFIG.weather.provider`: `'open_meteo_free'` for development only, `'custom_proxy'` for any public build. **Open-Meteo counts a site with ads as commercial, so the free endpoint cannot ship in a monetized build.** Make `build:web` print a loud warning if it is still selected. Include a small example proxy (serverless function, 15-minute cache per 0.1° cell, key in an environment variable) in `examples/weather-proxy/`.
- City search uses the bundled table first. Online geocoding (`https://geocoding-api.open-meteo.com/v1/search?name={QUERY}&count=5`) follows the same dev-only rule and goes through the proxy in production.
- 4 s timeout. Cache for 15 minutes with coordinates rounded to 0.1°. Validate every field. On failure use **Midnight Rain**.
- Map all WMO codes to the section 4 states, with a unit test covering every code.
- Overrides: Live Auto, Clear Night, Golden Sunset, Midnight Rain, Heavy Snow, Dense Fog, Thunderstorm.
- Put weather attribution in Settings, and a plain line on what location is used for and that it stays on the device apart from the lookup.

---

## 8. Audio (all synthesised with WebAudio)

- **Engine:** layered oscillators plus filtered noise mapped to RPM, load and gear, with audible upshifts, overrun crackle and turbo flutter. Different character per car. It must not sound like a buzzing sine wave. Render it offline, inspect the spectrum, and compare idle, mid and redline.
- **World:** Doppler pass-bys panned by side, tyre squeal, scrape, crunch, rain on roof (muffled in cockpit), winter wind, rolling thunder, tunnel reverb from a generated impulse response.
- **Music:** the stem system from section 6 on a look-ahead scheduler, never `setTimeout` alone.
- Buses for engine, effects, music and UI into a master limiter. Duck music slightly on impacts. Separate volume sliders.
- Unlock on first gesture. Handle iOS `interrupted` and `suspended` states. Cap voices at 24.

---

## 9. Interface

- **One tap from the menu to driving.** The menu is the game: your car idling on the shoulder in live weather, traffic streaming past, one large PLAY button.
- **First run teaches by doing.** Steer, near miss, nitro: three short prompts in the first 15 seconds of a real run, with no tutorial screen.
- **HUD:** speed and gear, nitro, combo with a draining timer, score, distance. Nothing else. Keep it out of the road's centre. The combo lives near the car, where the eyes already are.
- **Dark glass panels** with `1px solid rgba(255,255,255,0.14)` borders. Use `backdrop-filter: blur(12px)` on menus only. Over a live WebGL canvas it is expensive, so in-race HUD panels use a flat translucent fill.
- **Icons:** one consistent inline SVG set on a 24 px grid with a single stroke weight, covering speed, nitro, camera, all weather states, location badge, credits, gems, garage, sound, share, quality and pause.
- **Garage:** orbit the car by drag. Paint, finish, rims, underglow, plate and flames preview instantly. Tabs for Cars, Style, Missions, Shop and Weather, shown according to platform.
- **Results:** score counts up, personal best marked, what you were closest to unlocking, then **Drive again** as the largest button. `Space` or a tap restarts in under a second.
- **Accessibility:** reduced motion (no shake, no FOV kick), photosensitive mode (no strobing, softened lightning and police lights, and never above 3 flashes per second in any mode), colour-blind-safe signals, full keyboard navigation, visible focus, text at least 11 px at an 800×450 frame, tap targets at least 44 px.
- All text goes through an `i18n` file. Ship English and Hindi, and make sure the fonts used cover Devanagari.

---

## 10. Monetization

One `MonetizationManager` interface with adapters selected by `CONFIG.platform`: `'mock' | 'adsense_h5' | 'poki' | 'crazygames'`. The game asks **capabilities**, not platform names. Mock mode simulates success, no-fill, dismissal, error and timeout, chosen from the debug panel.

**Portal rules differ and conflict, so features switch per platform:**

| Capability | web | poki | crazygames |
|---|---|---|---|
| Ads | AdSense H5 | Poki SDK only | CrazyGames SDK v3 only |
| Own interstitial timer (120 s) | yes | no, portal decides | no, portal decides |
| Currency / remove-ads purchase UI | yes | **hidden** | hidden unless approved |
| Paid sponsor billboards | yes | off, fictional brands only | off unless approved |
| External network calls | yes | off | weather off by default |
| Outgoing links | yes | none | none except policy pages |
| Custom fullscreen button | yes | no | no |
| Location | full chain | time zone only | time zone only |

**Ad lifecycle**

- Every ad call resolves exactly once to `completed | dismissed | unavailable | error`, with a hard timeout before an ad starts. The game can never be stranded behind an ad. Once an ad is playing, wait for its end callback.
- Mute and pause only when the ad actually starts, and restore afterwards. Input is blocked during the break.
- **Reward only on confirmed completion.** Never on error, never for an ad blocker, and never punish an ad blocker either.
- `gameplayStart` and `gameplayStop` are paired exactly and driven by the state machine. Unit test the sequences for run, crash, revive, pause and tab hide.
- AdSense: `preroll` takes only `adBreakDone`. Do not pass `beforeAd` or `afterAd`, or the call fails. Use `next` between runs and `reward` for opt-ins. Leave a documented hook for a consent platform before ads load.

**Interstitials:** never during driving, never on the first run, never straight after a rewarded ad, never on menu or shop buttons.

**Rewarded (always opt-in)**

- **Second Chance:** revive with 3 s of invincibility, score and combo kept, once per run. Offer it only when the run was worth saving (over 60% of personal best, or over 45 s) and not after every crash. Always give a credits alternative.
- **Double credits** on results.
- **Test drive** a locked car for one run.
- **Daily bonus** in the garage.
- One video per reward. The offer button carries a video icon and says what you get. Decline is visible at once and equally prominent. On Poki, the standard continue button is green and at least as large, and the reward button is not green.

**Economy**

- **Night Credits** are earned. **Apex Gems** are the premium currency, web build only. Everything that affects driving can be earned with credits. Gems buy looks.
- Target: first new car after about 20 minutes, all four after about 6 hours. Write a headless simulation of a typical player and tune prices against it.
- `STORE_CATALOG`: Remove Forced Ads, Founder's Hypercar Pack (cosmetic), Neon Overdrive Season (10 tiers), Weather Themes, Gem Packs. All go through an abstract `onCheckout(sku)`.
- **The client never grants a real purchase by itself.** Document the server flow: create order, pay (Razorpay or Stripe), verify webhook signature, grant entitlement, client fetches entitlements. Ship only the mock checkout, clearly labelled as test.
- No loot boxes, no fake countdowns, no invented "was" prices, no pre-ticked options. Show exactly what is being bought.

**SponsorManager:** gantry and roadside screens draw from `sponsors.json` (name, slogan, accent, logo URL). Validate the file, load images with CORS and a timeout, and fall back to fictional brands such as VORTEX ENERGY and KAIRO WHEELS. Write eight of these with real wit. Label paid sponsors as ads. Billboards are not clickable while driving.

---

## 11. Retention, sharing, analytics

- **Daily missions:** three per day from the seed, one easy, one skill, one exploratory. Only issue missions the player can finish today with the cars and modes they have. Weather missions must be completable with a manual override.
- **Streak:** gentle, with one automatic freeze per week. No guilt messaging.
- **Leaderboard:** local best now, plus an abstract `submitScore()`. State in the docs that client scores are untrusted and need server checks.
- **Share card:** 1080×1920 and 1200×630 canvas images with the car, score, best move, city, weather and challenge link. Use Web Share with files where supported, then fall back to download and copy link. Never include the exact location, and let the player hide the city.
- **Analytics:** `Analytics.track(event, props)` typed, batched and no-op by default. Events: `session_start`, `first_input`, `run_start`, `run_end`, `crash`, `near_miss_summary`, `overdrive`, `revive_offered`, `revive_clicked`, `ad_completed`, `purchase_clicked`, `ghost_shared`, `ghost_opened`, `quality_changed`, `fps_drop`. No personal data and no coordinates.

---

## 12. Phases and gates

**Phase 1: Feel.** Project, safe boot, simulation, grey-box road and cars, chase camera, all inputs, near miss and crash.
*Gate:* unit tests pass, the 1,000-seed fairness test passes, and restart is under 1 s. **Stop here and give me the link to play. Driving feel is my call.**

**Phase 2: One beautiful kilometre.** Road shader, Street Coupe, traffic models, one district, night rain, lighting, HUD.
*Gate:* screenshots at desktop landscape and phone portrait that you would put on a store page. **Show me before continuing.**

**Phase 3: Sound and OVERDRIVE.** Engine, world audio, stem music, combo escalation, slipstream, named near misses, the Director.
*Gate:* a full run has a clear build, peak and release.

**Phase 4: World.** All weather and time states, sun and moon, districts, location chain, road signs, drive side, other cameras, all four cars.
*Gate:* contact sheet of every weather × time × camera, each one readable.

**Phase 5: Game.** Garage, economy, missions, modes, Daily Run, ghost links, share card, results.
*Gate:* a new player can go from first load to buying a car without explanation.

**Phase 6: Ship.** All ad adapters, store, sponsors, analytics, platform builds, accessibility, docs.
*Gate:* everything in section 14.

**Phase 7: Second wave.** Items 11 to 15 of section 6, one at a time, in the order I choose.

---

## 13. Testing and references

- Dev-only `window.__NIGHTLINE__`: set seed, weather, time, district, car, camera and state, step N frames, read counters. Strip it from production builds.
- **Playwright smoke test on every build:** boots with no console errors, plays 60 s with a bot, crashes, restarts, opens every screen. Repeat with storage blocked, network offline, ad scripts blocked, geolocation denied, context lost and restored, at 390×844, 844×390, 800×450 and 1920×1080.
- **Headless browsers often render in software, so their FPS means nothing.** Judge automated runs by draw calls, triangles, memory growth and CPU time per simulation step. Put real frame rates in `docs/MANUAL_QA.md` as a checklist for a real Android phone and iPhone, and show FPS and tier in a debug overlay.
- Docs to read before coding against them:
  - AdSense H5: https://developers.google.com/ad-placement/apis
  - Poki: https://sdk.poki.com/new-requirements and https://sdk.poki.com/html5/
  - CrazyGames: https://docs.crazygames.com/requirements/intro/ and https://docs.crazygames.com/sdk/html5-v3/intro
  - Open-Meteo terms: https://open-meteo.com/en/terms
  - BigDataCloud fair use: https://www.bigdatacloud.com/support/fair-use-policy-for-free-client-side-reverse-geocoding-api
  - Three.js: the installed source in `node_modules/three`

If current docs contradict this brief, follow the docs and log it.

---

## 14. Done means

- [ ] All builds succeed, and `nightline.html` runs by double-click.
- [ ] Every smoke-test variant passes with zero uncaught errors.
- [ ] Memory is flat after a 10-minute bot run, and budgets in section 3 are met.
- [ ] Every button works on every platform build, and hidden features leave no empty gaps.
- [ ] The Poki build makes no network request except to its SDK, checked by an automated test.
- [ ] No external image, audio or model files are used.
- [ ] `README.md` opens with a **Go-live checklist** naming the exact file and key for: AdSense client ID, Poki, CrazyGames, checkout endpoint, sponsor JSON, weather proxy, analytics, privacy policy URL.
- [ ] `docs/MANUAL_QA.md` lists what only a human on a real device can confirm.
- [ ] Your final message says plainly what is finished, what is mocked and what is untested.

Begin with section 0.
