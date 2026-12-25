# One-page plan

**Shape.** A headless 60 Hz simulation owns all gameplay. The renderer only reads it. That lets a bot prove fairness over 1,000 seeds, and lets art change freely without touching handling.

| Phase | Outcome | You decide |
|---|---|---|
| 1 Feel | Grey-box highway, final handling, traffic, near miss, crash, all inputs, tuning panel | **Does it feel superb? Stop for your verdict** |
| 2 One beautiful kilometre | Road shader, Street Coupe, traffic models, downtown, night rain, HUD | **Store-page quality? Stop for your verdict** |
| 3 Sound and OVERDRIVE | Engine, world audio, stem music, slipstream, the Director | |
| 4 World | Weather, sky, districts, location, signs, cameras, four cars | |
| 5 Game | Garage, economy, missions, modes, Daily Run, ghosts, sharing | |
| 6 Ship | Ads, store, sponsors, analytics, portal builds, accessibility, docs | |
| 7 Second wave | Heat, storm front, replay, photo mode, car stories | Order |

**Biggest risks.** Wet-road reflections on mid-range Android; the 500 KB JS budget once post-processing arrives; synthesised engine sound; iOS Safari behaviour, which I cannot test here.

# What I would change in the brief

1. **3-2-1 countdown versus restart under 1 s.** These conflict. A run opens with a half-second rolling start in which steering already works. 3-2-1 is used only when resuming from pause.
2. **CRASH → REVIVE_OFFER → RESULTS is missing an edge.** The offer appears only sometimes, so CRASH → RESULTS must also be legal.
3. **The hard shoulder is an exploit.** With a normal shoulder, players could hug the barrier and farm near misses. The barrier sits 0.6 m outside the lane, so there is no safe line along the edge.
4. **`PCFSoftShadowMap` still exists as a constant in r188**, but the renderer warns and substitutes `PCFShadowMap`. The conclusion (use `PCFShadowMap`) stands.
5. **Poki's rules have moved and changed** (now developers.poki.com). `gameplayStart` must fire on the first input, not when a run is shown. External links must use `PokiSDK.openExternalLink`. The smallest size to support is 640×360, below the brief's 800×450. Secondary currencies are discouraged.
6. **CrazyGames purchases are invite-only and go through Xsolla**, so `onCheckout(sku)` needs a third implementation if you are ever approved.
7. **Curves are visual only.** The car follows bends by itself, as the brief's architecture implies. It keeps collisions bulletproof, but there is no cornering skill. If you miss it in Phase 1, I can add a gentle outward pull in curves.
