# Manual QA

Things automated tests cannot confirm. Everything here is **untested** until someone ticks it.

## Sound (nobody has listened to it yet)

- [ ] The engine sounds like one V8 climbing through the gears, without steps, whine or a buzz
- [ ] Rain, wind, tyres, passing cars, horns, scrape, crash and thunder are believable and in balance
- [ ] Cockpit is muffled, bonnet is loud, helicopter has the rotor on top
- [ ] No click when pausing, resuming, or switching tabs. Phone in silent mode behaves as expected

## Live weather and cameras

- [ ] The menu names your city, and its weather and daylight match what is outside
- [ ] "Use my exact location" asks for permission, and refusing it leaves everything working
- [ ] Traffic drives on the correct side for your country
- [ ] The cockpit does not cause motion sickness after ten minutes. Try it with Reduced motion as well
- [ ] On a laptop with two graphics chips, Windows Settings > Display > Graphics > browser > High performance gives a sharper picture
- [ ] No pauses of about a second during a 3-minute run with other programs closed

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
