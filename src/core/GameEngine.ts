import { localName, routeFor } from '../config/places';
import type { RouteId } from '../config/road';
import { Sound } from '../audio/Sound';
import { CONFIG } from '../config/config';
import { TUNING } from '../config/tuning';
import { CARS, type Region, VEHICLES } from '../config/vehicles';
import { InputManager, type InputAction } from '../input/InputManager';
import type { GameRenderer } from '../render/GameRenderer';
import { CHOICES, WEATHER, type WeatherChoice, type WeatherKind } from '../config/weather';
import { VIEWS, type View } from '../render/CameraRig';
import { errorLog } from '../safety/ErrorLog';
import { detectTier, QualityScaler } from '../safety/QualityScaler';
import type { SafeStorage, Settings } from '../safety/SafeStorage';
import { Outside, type OutsideNow } from '../services/Outside';
import { Garage } from '../services/Garage';
import { Missions, type Where } from '../services/Missions';
import { fetchJson } from '../services/SafeNetwork';
import { WeatherSync } from '../services/WeatherSync';
import { Bot } from '../sim/Bot';
import { runPay } from '../sim/economy';
import { Sim, type SimOptions } from '../sim/Sim';
import { newInput, type SimSink } from '../sim/types';
import { Hud } from '../ui/Hud';
import { t } from '../ui/i18n';
import { skyIcon } from '../ui/icons';
import { Screens } from '../ui/Screens';
import type { PlaceInfo } from '../ui/WeatherPanel';
import { damp } from './math';
import { EventBus, type PauseReason } from './events';
import { FixedStep, MAX_FRAME, STEP } from './FixedStep';
import { Pace } from './Pace';
import { StateMachine, type BaseState } from './StateMachine';

const MENU_DIFFICULTY = 0.8;
/** Seconds the sky takes to change: when a report arrives, between screens, and while the player picks one. */
const FADE = { report: 8, screen: 2.5, picked: 1.4 };

/** Wires the modules together and owns the frame loop. */
export class GameEngine {
  readonly bus = new EventBus((e, type) => errorLog.capture(`listener ${type}`, e));
  readonly fsm = new StateMachine(
    (from, to) => this.onState(from, to),
    (msg) => errorLog.add('warn', `illegal transition ${msg}`),
  );
  readonly sim: Sim;
  readonly quality: QualityScaler;
  readonly input: InputManager;
  readonly hud: Hud;
  readonly screens: Screens;
  readonly outside: Outside;
  readonly sound: Sound;
  readonly garage: Garage;
  readonly missions: Missions;
  private where: Where = { view: 'chase', mode: 'auto', kind: 'clear', city: '' };
  readonly drive = newInput();
  /** Dev and tests only: options for the next run, and a bot at the wheel. */
  runOptions: SimOptions = {};
  nextSeed: number | null = null;
  autopilot = false;
  simMs = 0;
  onFrame: ((dt: number) => void) | null = null;

  private loop = new FixedStep();
  private bot = new Bot();
  private alpha = 1;
  private last = 0;
  private stateTime = 0;
  /** Counts down 3-2-1 after a pause. Zero or less when not counting. */
  private resumeLeft = 0;
  private counted = 0;
  private dirty = true;
  private anchor = { x: 0, y: 0 };
  private loopErrors = 0;
  private lostTaps = 0;
  private sky: OutsideNow;
  private side: 1 | -1 = 1;
  private region: Region = 'world';
  private route: RouteId = 'plain';
  private skyAge = 0;
  /** Kinds of picture whose cost is known. */
  private timed = new Map<string, { cost: number; scale: number; rough: boolean }>();
  private pace = new Pace();
  private rhythm = { beat: 0, dropped: true };
  private asked = 0;
  /** The menu had to open before the shaders were ready, so it runs in Low for the moment. */
  private hurried = false;
  /** Every shader and shape is on the graphics card. */
  warmed = false;
  /** Dev and tests only: a sky that nothing else may change. */
  private forced: OutsideNow | null = null;
  /** The garage is open, so the road is closed. */
  private showroom = false;
  /** What missions paid in this run. */
  private earned = 0;

  constructor(
    readonly render: GameRenderer,
    private store: SafeStorage,
    ui: HTMLElement,
  ) {
    this.sim = new Sim(this.makeSink());
    const sync = new WeatherSync({
      fetchJson,
      now: () => Date.now(),
      zone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
      offset: () => new Date().getTimezoneOffset(),
      load: () => store.data.where,
      save: (w) => {
        store.data.where = w;
        store.save();
      },
    });
    sync.onChange = () => this.onPlace();
    this.outside = new Outside(sync, () => Date.now());
    this.sky = this.outside.read(store.data.settings.weather);
    this.quality = new QualityScaler((q) => {
      this.render.applyQuality(q);
      this.dirty = true;
    });
    this.sound = new Sound(store.data.settings, (e) => errorLog.capture('sound', e));
    this.sound.wire(this.bus);
    this.garage = new Garage(store.data.garage, () => store.save());
    this.missions = new Missions(store.data.missions, () => Date.now());
    this.missions.onDone = (m) => {
      // Paid at once, so it is safe even when the player leaves in the middle of the run.
      this.garage.earn(m.pay);
      this.earned += m.pay;
      this.store.save();
      this.hud.mission(m);
      this.bus.emit('mission', { id: m.id, pay: m.pay });
    };
    this.sound.prepare(CARS[this.garage.own.car].engine);
    this.hud = new Hud(ui, () => this.pause('user'), () => this.onAction('view'));
    this.input = new InputManager(ui, store.data.settings, (a) => this.onAction(a));
    render.dress(CARS[this.garage.own.car], this.garage.look);
    this.screens = new Screens(ui, store, this.garage, this.missions, {
      play: () => this.play(),
      resume: () => this.resume(),
      menu: () => this.toMenu(),
      contextTap: () => this.onContextTap(),
      settingsChanged: (k) => this.applySettings(k),
      enableTilt: () => this.input.tilt.enable(),
      calibrateTilt: () => this.input.tilt.calibrate(),
      tapped: () => this.sound.click(),
      place: () => this.place(),
      setSky: (c) => this.setWeather(c),
      useGps: () => sync.useGps(navigator.geolocation),
      useAuto: () => void sync.useAuto(),
      useCity: (c) => void sync.useCity(c),
      search: (q) => sync.search(q),
      searchOnline: (q) => sync.searchOnline(q),
      toGarage: () => this.fsm.state === 'RESULTS' && this.toMenu(),
      garage: {
        showroom: (on) => this.setShowroom(on),
        show: (car, look) => render.dress(CARS[car], look),
        photo: (car, look, into) => render.studio.order(CARS[car], look, into),
        face: (angle) => render.camera.face(angle),
        spin: (x, y) => render.camera.spin(x, y),
        flames: () => (render.flames = 1.8),
        frame: (x0, y0, x1, y1) => render.camera.frame(x0, y0, x1, y1),
        bought: (big) => this.sound.bought(big),
        engine: (car) => this.sound.setEngine(CARS[car].engine, true),
      },
    });
    this.wireEffects();
    this.wireWindow();
    this.render.lightning.onStrike = (km) => this.bus.emit('thunder', { km });
    this.applySettings();
    this.setSky(0);
    this.resize();
  }

  /** Leaves BOOT. Safe to call twice, because the watchdog may win the race. */
  start(): void {
    if (this.fsm.state !== 'BOOT') return;
    this.fsm.go('MENU');
    this.last = performance.now();
    requestAnimationFrame(this.frame);
    // After the menu is up, so the network can never hold up the start.
    void this.outside.sync.start();
  }

  /** On the road, or watching how it ended: no moment for a stutter or a stray picture. */
  get busy(): boolean {
    return this.fsm.state !== 'BOOT' && this.fsm.state !== 'MENU';
  }

  /** Every shader is ready. After a slow start, this lets the game leave Low again. */
  warm(): void {
    this.warmed = true;
    this.settle();
  }

  private settle(): void {
    if (!this.hurried || !this.warmed || this.busy) return;
    errorLog.add('info', 'shaders ready, leaving Low quality');
    this.configureQuality();
  }

  /** Times each kind of picture once, at a cut, where a fifth of a second goes unseen. */
  private fitQuality(): void {
    const { state } = this.quality;
    const key = `${state.tier} ${this.render.camera.view} ${this.sky.kind} ${this.sky.sunDeg > 0}`;
    let known = this.timed.get(key);
    if (known && !known.rough) this.quality.resize(known.scale);
    else {
      const ms = this.render.clock(this.sim);
      const before = this.quality.scale;
      const cost = this.quality.fit(ms);
      // While the sounds are being calculated, or another program is busy, everything looks slow. Good enough for now, but look again next time.
      known = { cost, scale: this.quality.scale, rough: this.sound.info.missing > 0 || ms > 50 };
      this.timed.set(key, known);
      if (known.scale !== before) errorLog.add('info', `a frame took ${ms.toFixed(1)} ms, picture scaled to ${known.scale.toFixed(2)}`);
      this.last = performance.now();
    }
    this.pace.cost = known.cost;
    // Whoever picks a quality by hand keeps it, and is told when it is more than this device can do.
    this.screens.heavy(this.store.data.settings.quality !== 'auto' && known.cost > 30 && !this.sound.info.missing ? Math.round(1000 / known.cost) : 0);
  }

  configureQuality(forceLow = false): void {
    this.hurried = forceLow;
    this.timed.clear();
    const nav = navigator as Navigator & { deviceMemory?: number };
    const tier = forceLow
      ? 'low'
      : detectTier({
          gpu: this.render.gpu,
          memoryGb: nav.deviceMemory,
          cores: nav.hardwareConcurrency,
          coarsePointer: matchMedia('(pointer: coarse)').matches,
        });
    this.quality.configure(this.store.data.settings.quality, tier, window.devicePixelRatio || 1);
  }

  // --- Commands ---------------------------------------------------------------------------------

  play(): void {
    if (this.fsm.overlay !== 'NONE' || !this.fsm.go('COUNTDOWN')) return;
    const s = this.store.data.settings;
    // iOS forgets motion permission between visits, and asks again only from a tap.
    if (s.touch === 'tilt' && !this.input.tilt.active) {
      void this.input.tilt.enable().then((ok) => {
        if (ok) return;
        s.touch = 'slide';
        this.input.touch.refresh();
      });
    }
  }

  pause(reason: PauseReason): void {
    if (this.fsm.overlay === 'PAUSED') {
      if (this.resumeLeft > 0 || reason === 'context') {
        this.resumeLeft = 0;
        this.hud.setCount('');
        this.screens.show(this.render.contextLost ? 'lost' : 'pause');
      }
      return;
    }
    const state = this.fsm.state;
    if (reason !== 'context' && state !== 'DRIVING' && state !== 'COUNTDOWN') return;
    if (!this.fsm.setOverlay('PAUSED')) return;
    this.input.setDriving(false);
    this.hud.nitro(false);
    this.bus.emit('paused', { reason });
    this.screens.show(this.render.contextLost ? 'lost' : 'pause');
  }

  resume(): void {
    if (this.fsm.overlay !== 'PAUSED' || this.render.contextLost || this.resumeLeft > 0) return;
    this.screens.show(null);
    if (this.fsm.state === 'MENU' || this.fsm.state === 'CRASH') {
      this.finishResume();
      return;
    }
    this.resumeLeft = CONFIG.resumeCountSeconds * 3;
    this.counted = 0;
    this.input.setDriving(true);
    this.bus.emit('resuming', { seconds: this.resumeLeft });
  }

  private finishResume(): void {
    this.resumeLeft = 0;
    this.hud.setCount('');
    this.fsm.setOverlay('NONE');
    this.loop.reset();
    this.input.tilt.calibrate();
    if (this.fsm.state === 'MENU') this.screens.show('menu');
    this.bus.emit('resumed', {});
  }

  toMenu(): void {
    // What the run has counted for the missions stays, even when the player gives up.
    if (this.fsm.state === 'DRIVING') this.store.save();
    if (this.fsm.overlay === 'PAUSED') this.fsm.setOverlay('NONE');
    this.fsm.go('MENU');
  }

  private onAction(a: InputAction): void {
    const paused = this.fsm.overlay === 'PAUSED';
    if (a === 'back') {
      if (this.screens.back()) return;
      if (paused) this.resume();
      else this.pause('user');
    } else if (a === 'pause') {
      if (this.screens.panel) return;
      if (paused && this.resumeLeft <= 0) this.resume();
      else this.pause('user');
    } else if (a === 'view') {
      if (this.live && !paused) this.nextView();
    } else if (this.screens.current === 'lost') this.onContextTap();
    else if (this.screens.panel) return;
    else if (paused) this.resume();
    else if (this.fsm.state === 'MENU') this.play();
    else if (this.fsm.state === 'CRASH') this.skipCrash();
    else if (this.fsm.state === 'RESULTS' && this.screens.tapReady) this.play();
  }

  setView(v: View): void {
    this.render.camera.view = v;
    this.render.camera.snap(this.sim.player);
    this.store.data.settings.view = v;
    this.dirty = true;
    if (this.live) this.fitQuality();
    this.hud.setView(v, true);
    this.bus.emit('view', { view: v });
  }

  nextView(): void {
    this.setView(VIEWS[(VIEWS.indexOf(this.render.camera.view) + 1) % VIEWS.length]!);
    this.store.save();
  }

  // --- Sky --------------------------------------------------------------------------------------

  setWeather(choice: WeatherChoice): void {
    if (!CHOICES.includes(choice)) return;
    this.store.data.settings.weather = choice;
    this.store.save();
    this.setSky(FADE.picked);
    this.showPlace();
    this.screens.refreshPlace();
  }

  forceWeather(kind: WeatherKind, sunDeg: number, azimuth: number): void {
    this.forced = { kind, sunDeg, azimuth, moon: 0.35, grip: WEATHER[kind].grip, wind: WEATHER[kind].wind };
    this.setSky(0);
  }

  releaseWeather(): void {
    this.forced = null;
    this.setSky(0);
  }

  /** What the menu says about the world outside. */
  private place(): PlaceInfo {
    const { place, report, busy } = this.outside.sync;
    const choice = this.store.data.settings.weather;
    const { kind, sunDeg } = this.outside.read(choice);
    const temp = report.tempC === null ? '' : `${Math.round(report.tempC)}°C`;
    return { city: place.name, local: localName(place.name, place.country), badge: place.badge, temp, kind, sunDeg, live: report.live, busy, choice };
  }

  /** The big green signs and the screen in the car. Repainted between runs, never during one. */
  private showPlace(): void {
    const choice = this.store.data.settings.weather;
    const signs = this.outside.signs(choice);
    const { kind, sunDeg } = this.sky;
    this.render.setSigns(signs);
    const clock = this.outside.clock(choice);
    this.render.setDash({ city: signs.city, temp: signs.temp, sky: t(kind), icon: skyIcon(kind, sunDeg), clock });
    this.hud.setPlace(signs.city, clock);
  }

  private setSky(seconds: number): void {
    const old = this.sky;
    this.sky = this.forced ?? this.outside.read(this.store.data.settings.weather);
    const { kind, sunDeg, azimuth, moon } = this.sky;
    this.skyAge = 0;
    this.render.setWeather(kind, sunDeg, azimuth, seconds, moon);
    this.dirty = true;
    if (seconds === 0 || kind !== old.kind) this.bus.emit('weather', { kind });
  }

  /** A new city or a new report arrived. A run keeps the sky it started with. */
  private onPlace(): void {
    const s = this.fsm.state;
    if (s === 'MENU' || s === 'RESULTS') this.lookOutside(FADE.report);
    this.screens.refreshPlace();
  }

  /** Takes over the sky, the signs and the drive side of the place, if they have changed. */
  private lookOutside(seconds: number): void {
    const before = `${this.side}${this.region}${this.route}`;
    this.applySide();
    const next = this.forced ?? this.outside.read(this.store.data.settings.weather);
    if (next.kind !== this.sky.kind || Math.abs(next.sunDeg - this.sky.sunDeg) > 0.5) this.setSky(seconds);
    this.showPlace();
    if (`${this.side}${this.region}${this.route}` !== before && this.fsm.state === 'MENU') this.fillMenuRoad();
  }

  private fillMenuRoad(): void {
    this.resetSim({ ...this.runOptions, fixedDifficulty: MENU_DIFFICULTY, parked: true, showroom: this.showroom });
  }

  private setShowroom(on: boolean): void {
    this.showroom = this.render.camera.showroom = on;
    if (this.fsm.state === 'MENU') this.fillMenuRoad();
  }

  private applySide(): void {
    const side = this.outside.side(this.store.data.settings.side);
    if (this.runOptions.driveSide === undefined) this.side = side;
    this.region = this.runOptions.region ?? this.outside.region();
    const land = this.runOptions.region === undefined ? this.outside.land() : ({ india: 'india', hills: 'himalaya', world: 'temperate' } as const)[this.region];
    this.route = this.runOptions.route ?? routeFor(land);
    this.render.setRegion(this.region, land);
    // The driver sits next to the centre line.
    this.render.setSeat((this.runOptions.driveSide ?? side) === 1 ? -1 : 1);
  }

  private skipCrash(): void {
    if (this.stateTime > TUNING.crash.skipAfter) this.fsm.go('RESULTS');
  }

  // --- State ------------------------------------------------------------------------------------

  private onState(from: BaseState, to: BaseState): void {
    this.stateTime = 0;
    this.resumeLeft = 0;
    this.dirty = true;
    this.hud.setCount('');
    this.input.setDriving(to === 'COUNTDOWN' || to === 'DRIVING');
    this.hud.setVisible(to === 'COUNTDOWN' || to === 'DRIVING' || to === 'CRASH');

    if (to === 'MENU') {
      this.settle();
      this.quality.betweenRuns();
      this.lookOutside(FADE.screen);
      this.fillMenuRoad();
      this.screens.show('menu');
    } else if (to === 'COUNTDOWN') {
      if (from === 'RESULTS') this.quality.betweenRuns();
      this.lookOutside(FADE.screen);
      // However the phone is held now, that is straight ahead.
      this.input.tilt.calibrate();
      const seed = this.resetSim(this.runOptions);
      this.missions.begin();
      this.earned = 0;
      this.fitQuality();
      this.screens.show(null);
      this.bus.emit('runStart', { seed });
    } else if (to === 'RESULTS') {
      this.showResults();
    }
    this.bus.emit('state', { from, to });
  }

  private resetSim(opts: SimOptions): number {
    const seed = this.nextSeed ?? (Date.now() ^ (performance.now() * 1000)) >>> 0;
    this.applySide();
    this.sim.reset(seed, { driveSide: this.side, region: this.region, route: this.route, grip: this.sky.grip, wind: this.sky.wind, car: this.garage.own.car, mode: this.store.data.settings.drive, ...opts });
    this.sound.setEngine(this.sim.player.car.engine, false);
    this.bot.reset(this.sim);
    this.loop.reset();
    this.alpha = 1;
    this.render.resetFx(this.sim);
    return seed;
  }

  private showResults(): void {
    const s = this.sim.scoring;
    const data = this.store.data;
    const summary = s.summary(this.sim.time);
    this.missions.look(s, this.whereNow());
    const before = data.best;
    data.runs++;
    data.best = Math.max(before, summary.score);
    const pay = runPay(summary);
    this.garage.earn(pay.total);
    this.store.save();
    this.screens.results(summary, before, pay, this.earned);
    this.bus.emit('runEnd', summary);
  }

  // --- Loop -------------------------------------------------------------------------------------

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const due = this.pace.due(now, now - this.asked);
    this.asked = now;
    if (!due || this.render.backlog.full(now)) return;
    const raw = (now - this.last) / 1000;
    this.last = now;
    try {
      this.tick(raw, now);
      this.loopErrors = 0;
    } catch (e) {
      // Log it and keep going. If every frame fails, fall back to the menu instead of freezing.
      if (this.loopErrors < 3) errorLog.capture('frame', e);
      if (++this.loopErrors === 90) this.recover();
    }
  };

  private recover(): void {
    errorLog.add('error', 'frame loop kept failing, returning to menu');
    try {
      if (this.fsm.state === 'DRIVING' || this.fsm.state === 'COUNTDOWN') this.toMenu();
      else if (this.fsm.state === 'CRASH') this.fsm.go('RESULTS');
    } catch (e) {
      errorLog.capture('recover', e);
    }
  }

  private tick(raw: number, now: number): void {
    const dt = Math.min(Math.max(raw, 0), MAX_FRAME);
    const state = this.fsm.state;
    this.input.read(this.drive);
    this.onFrame?.(raw);

    if (this.fsm.overlay === 'PAUSED') {
      if (this.resumeLeft > 0) {
        this.resumeLeft -= dt;
        const left = Math.max(1, Math.ceil(this.resumeLeft / CONFIG.resumeCountSeconds));
        if (left !== this.counted) this.sound.click();
        this.counted = left;
        this.hud.setCount(String(left));
        if (this.resumeLeft <= 0) this.finishResume();
      }
      // Nothing moves, so the last frame stays on screen and the phone stays cool.
      if (this.dirty) this.renderFrame(0, now);
      return;
    }

    // By the real clock, so a computer that can hardly draw does not stretch the start and the crash.
    this.stateTime += Math.min(Math.max(raw, 0), 0.5);
    // The sun moves and reports age. Look out of the window again now and then, between runs only.
    if ((this.skyAge += dt) > 60 && (state === 'MENU' || state === 'RESULTS')) {
      this.skyAge = 0;
      void this.outside.sync.refresh();
    }
    // While nobody is in a hurry, find out what the next run will cost.
    if (state === 'MENU' && this.warmed && this.stateTime > 1.5 && !this.sound.info.missing) this.fitQuality();
    if (state === 'DRIVING' && this.quality.sample(raw)) {
      errorLog.add('info', `quality step ${this.quality.level} at ${this.quality.fps.toFixed(0)} fps`);
    }
    if (state === 'COUNTDOWN' && this.stateTime >= CONFIG.rollingStartSeconds) this.fsm.go('DRIVING');
    if (state === 'CRASH' && this.stateTime >= TUNING.crash.duration) this.fsm.go('RESULTS');

    const scale = state === 'CRASH' || state === 'RESULTS' ? TUNING.crash.slowMo : 1;
    const t0 = performance.now();
    this.alpha = this.loop.advance(dt * scale, this.step);
    this.simMs += (performance.now() - t0 - this.simMs) * 0.05;
    this.renderFrame(dt * scale, now);
    this.sound.update(this.sim, dt * scale, state === 'MENU');
    // Does nothing when a worker has already done the work.
    this.sound.build(state === 'MENU' || state === 'RESULTS' ? 5 : 2);
  }

  private step = (): void => {
    const state = this.fsm.state;
    if (this.autopilot && state !== 'MENU') this.bot.drive(this.sim, this.drive);
    this.sim.step(this.drive);
    this.drive.shift = 0;
    if (state === 'DRIVING' && !this.sim.player.crashed) this.missions.step(STEP, this.sim.scoring, this.whereNow());
  };

  private whereNow(): Where {
    const w = this.where;
    w.view = this.render.camera.view;
    w.mode = this.sim.player.mode;
    w.kind = this.sky.kind;
    w.city = this.outside.sync.place.name;
    return w;
  }

  private renderFrame(dt: number, now: number): void {
    this.dirty = false;
    const state = this.fsm.state;
    this.beat(dt, state);
    this.render.draw(this.sim, this.alpha, dt, state === 'MENU');
    this.render.backlog.add(now);
    if (state === 'COUNTDOWN' || state === 'DRIVING' || state === 'CRASH') {
      this.render.carAnchor(this.sim, this.alpha, this.anchor);
      this.hud.update(this.sim, this.anchor, now);
    }
  }

  /** In OVERDRIVE the lights follow the music, which strikes on a beat of its own a moment after the tenth near miss. */
  private beat(dt: number, state: BaseState): void {
    const { render, rhythm, sim } = this;
    const on = state === 'DRIVING' && sim.scoring.overdrive;
    if (!on && render.over < 0.004) {
      if (render.over > 0) this.hud.glow(0);
      render.over = 0;
      return;
    }
    this.sound.pulse(rhythm);
    const s = this.store.data.settings;
    // About two beats a second, below the three flashes that are safe. Steady for those who asked for no flashing.
    render.beat = s.calmLights ? 0.4 : rhythm.beat;
    render.over = damp(render.over, on && rhythm.dropped ? 1 : 0, on ? 16 : 4, dt);
    this.hud.glow(render.over * (0.35 + 0.65 * render.beat));
  }

  /** Dev and tests: run n steps at once without waiting for the clock. */
  advance(n: number): void {
    for (let i = 0; i < n; i++) this.step();
    this.alpha = 1;
    this.renderFrame(0, performance.now());
  }

  // --- Events -----------------------------------------------------------------------------------

  private get live(): boolean {
    return this.fsm.state === 'DRIVING' || this.fsm.state === 'COUNTDOWN';
  }

  private makeSink(): SimSink {
    const send = <K extends Parameters<EventBus['emit']>[0]>(k: K, p: Parameters<typeof this.bus.emit<K>>[1]): void => {
      // Traffic behind the menu must not trigger effects or scoring.
      if (this.live) this.bus.emit(k, p);
    };
    return {
      nearMiss: (gap, kind, oncoming, side, points, combo) =>
        send('nearMiss', { gap, kind, oncoming, side, points, combo }),
      comboBreak: (reason, from) => send('comboBreak', { reason, from }),
      scrape: (side, hard, barrier) => send('scrape', { side, hard, barrier }),
      bump: (rear) => send('bump', { rear }),
      crash: (impactKmh, oncoming, type) => send('crash', { impactKmh, oncoming, kind: VEHICLES[type]!.kind }),
      gear: (gear, up) => send('gear', { gear, up }),
      nitro: (on) => send('nitro', { on }),
      drift: (on) => send('drift', { on }),
      overdrive: (on) => send('overdrive', { on }),
      slingshot: (points, combo) => send('slingshot', { points, combo }),
      piece: (kind, stage, points) => send('piece', { kind, stage, points, side: this.sim.driveSide }),
    };
  }

  private wireEffects(): void {
    const { bus, hud, render, sim } = this;
    bus.on('nearMiss', (e) => {
      hud.nearMiss(e, this.anchor);
      this.buzz(e.kind === 'near' ? 12 : 28);
    });
    bus.on('slingshot', (e) => {
      hud.slingshot(e.points, this.anchor);
      render.camera.fling();
      this.buzz(24);
    });
    bus.on('piece', (e) => hud.piece(e.kind, e.stage, e.points, e.side));
    bus.on('comboBreak', (e) => hud.comboLost(e.from, performance.now()));
    bus.on('scrape', (e) => {
      render.scrapeFx(sim, e.side, e.hard);
      if (!e.barrier || e.hard) hud.hit();
      this.buzz(e.hard ? 40 : 18);
    });
    bus.on('bump', () => {
      render.camera.hit(0.5);
      hud.hit();
      this.buzz(35);
    });
    bus.on('nitro', (e) => {
      hud.nitro(e.on);
      if (e.on) this.buzz(20);
    });
    bus.on('overdrive', (e) => {
      hud.overdrive(e.on);
      if (e.on) this.buzz(60);
    });
    bus.on('crash', () => {
      render.crashFx(sim);
      hud.hit();
      hud.nitro(false);
      this.buzz(140);
      if (this.fsm.state === 'COUNTDOWN') this.fsm.go('DRIVING');
      this.fsm.go('CRASH');
    });
  }

  private buzz(ms: number): void {
    if (!this.store.data.settings.haptics || !this.input.touch.used) return;
    try {
      navigator.vibrate?.(ms);
    } catch {
      // Some embedded frames forbid vibration. It is only a nicety.
    }
  }

  private wireWindow(): void {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120));
    document.addEventListener('visibilitychange', () => {
      this.sound.away(document.hidden);
      if (document.hidden) this.pause('hidden');
    });
    // Browsers start sound only from a tap or a key, and they disagree about which part of a tap counts.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
      window.addEventListener(type, () => this.sound.unlock(), { capture: true, passive: true });
    }
    window.addEventListener('blur', () => this.pause('hidden'));
    window.addEventListener('pagehide', () => this.pause('hidden'));
    for (const type of ['contextmenu', 'gesturestart', 'dblclick']) {
      document.addEventListener(type, (e) => e.preventDefault());
    }
    // A tap during the crash skips to results.
    document.addEventListener('pointerdown', () => this.fsm.state === 'CRASH' && this.skipCrash());

    const canvas = this.render.gl.domElement;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      errorLog.add('warn', 'WebGL context lost');
      this.render.onLost();
      this.lostTaps = 0;
      this.screens.lostMessage(false);
      if (this.fsm.overlay === 'PAUSED' || ['MENU', 'COUNTDOWN', 'DRIVING', 'CRASH'].includes(this.fsm.state)) this.pause('context');
    });
    canvas.addEventListener('webglcontextrestored', () => {
      errorLog.add('info', 'WebGL context restored');
      this.render.onRestored();
      this.dirty = true;
    });
  }

  private onContextTap(): void {
    if (!this.render.contextLost) {
      this.resume();
      return;
    }
    // Still gone. Say so once, then reload on the next tap, so nobody is stranded.
    if (this.lostTaps++ === 0) this.screens.lostMessage(true);
    else location.reload();
  }

  private resize(): void {
    this.quality.setDeviceDpr(window.devicePixelRatio || 1);
    this.render.resize(window.innerWidth, window.innerHeight);
    this.dirty = true;
  }

  private applySettings(changed?: keyof Settings): void {
    const s = this.store.data.settings;
    this.render.camera.reducedMotion = s.reducedMotion;
    this.render.lightning.soft = s.calmLights;
    this.render.camera.view = s.view;
    this.hud.setView(s.view);
    this.hud.setMode(s.drive);
    // Heard at once, even when it is changed in the middle of a run.
    this.sim.player.mode = s.drive;
    this.applySide();
    if (changed === 'side' && this.fsm.state === 'MENU') this.fillMenuRoad();
    document.documentElement.classList.toggle('still', s.reducedMotion);
    this.input.touch.refresh();
    this.sound.volumes();
    if (changed === 'quality') {
      this.configureQuality();
      if (this.warmed) this.fitQuality();
    }
    this.dirty = true;
  }
}
