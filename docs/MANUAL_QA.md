# Manual QA

Things automated tests cannot confirm. Everything here is **untested** until someone ticks it.

## Phase 1, on a real Android phone (mid-range)

- [ ] Frame rate stays at 60 on Medium, or a stable 30 on Low, for a full 3-minute run (the playtest build's **Tune** button opens the readout)
- [ ] The phone does not get hot or throttle after 10 minutes
- [ ] Thumb slide feels immediate, and nitro and brake can be held while steering
- [ ] Vibration on near miss, scrape and crash feels right, not annoying
- [ ] Rotating the phone mid-run keeps everything on screen
- [ ] Locking the phone pauses. Unlocking and tapping Resume counts 3-2-1

## Phase 1, on a real iPhone (Safari)

- [ ] The menu appears and a run starts with one tap
- [ ] Nothing hides under the notch or home bar, in both orientations
- [ ] No page bounce, zoom or text selection while playing
- [ ] Tilt asks for permission on tap, "Set straight ahead" works, and refusing falls back to thumb slide
- [ ] Coming back from another app shows the pause screen, not a blank canvas

## Phase 1, on desktop

- [ ] Gamepad: left stick or d-pad steers, right trigger is throttle, left trigger or B brakes, A or RB fires nitro, Start pauses
- [ ] 120 Hz and 144 Hz monitors look smooth and handle the same as 60 Hz
- [ ] Firefox and Safari (automated tests cover Chromium only)
