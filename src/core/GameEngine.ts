import { CONFIG } from '../config/config';
import { TUNING } from '../config/tuning';
import { VEHICLES } from '../config/vehicles';
import { InputManager, type InputAction } from '../input/InputManager';
import type { GameRenderer } from '../render/GameRenderer';
import { errorLog } from '../safety/ErrorLog';
import { detectTier, QualityScaler } from '../safety/QualityScaler';
import type { SafeStorage, Settings } from '../safety/SafeStorage';
import { Bot } from '../sim/Bot';
import { Sim, type SimOptions } from '../sim/Sim';
import { newInput, type SimSink } from '../sim/types';
import { Hud } from '../ui/Hud';
import { Screens } from '../ui/Screens';
import { EventBus, type PauseReason } from './events';
import { FixedStep, MAX_FRAME } from './FixedStep';
import { StateMachine, type BaseState } from './StateMachine';

const MENU_DIFFICULTY = 0.8;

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
  private dirty = true;
  private anchor = { x: 0, y: 0 };
  private loopErrors = 0;
  private lostTaps = 0;

  constructor(
    readonly render: GameRenderer,
    private store: SafeStorage,
    ui: HTMLElement,
  ) {
    this.sim = new Sim(this.makeSink());
    this.quality = new QualityScaler((q) => {
      this.render.applyQuality(q);
      this.dirty = true;
    });
    this.hud = new Hud(ui, () => this.pause('user'));
    this.input = new InputManager(ui, store.data.settings, (a) => this.onAction(a));
    this.screens = new Screens(ui, store, {
      play: () => this.play(),
      resume: () => this.resume(),
      menu: () => this.toMenu(),
      contextTap: () => this.onContextTap(),
      settingsChanged: (k) => this.applySettings(k),
      enableTilt: () => this.input.tilt.enable(),
      calibrateTilt: () => this.input.tilt.calibrate(),
    });
    this.wireEffects();
    this.wireWindow();
    this.applySettings();
    this.resize();
  }

  /** Leaves BOOT. Safe to call twice, because the watchdog may win the race. */
  start(): void {
    if (this.fsm.state !== 'BOOT') return;
    this.fsm.go('MENU');
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  configureQuality(forceLow = false): void {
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
    this.input.setDriving(true);
    this.bus.emit('resuming', { seconds: this.resumeLeft });
  }

  private finishResume(): void {
    this.resumeLeft = 0;
    this.hud.setCount('');
    this.fsm.setOverlay('NONE');
    this.loop.reset();
    if (this.fsm.state === 'MENU') this.screens.show('menu');
    this.bus.emit('resumed', {});
  }

  toMenu(): void {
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
      if (this.screens.current === 'settings') return;
      if (paused && this.resumeLeft <= 0) this.resume();
      else this.pause('user');
    } else if (this.screens.current === 'lost') this.onContextTap();
    else if (this.screens.current === 'settings') return;
    else if (paused) this.resume();
    else if (this.fsm.state === 'MENU') this.play();
    else if (this.fsm.state === 'CRASH') this.skipCrash();
    else if (this.fsm.state === 'RESULTS' && this.screens.tapReady) this.play();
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
      this.quality.betweenRuns();
      this.resetSim({ ...this.runOptions, fixedDifficulty: MENU_DIFFICULTY, parked: true });
      this.screens.show('menu');
    } else if (to === 'COUNTDOWN') {
      if (from === 'RESULTS') this.quality.betweenRuns();
      const seed = this.resetSim(this.runOptions);
      this.screens.show(null);
      this.bus.emit('runStart', { seed });
    } else if (to === 'RESULTS') {
      this.showResults();
    }
    this.bus.emit('state', { from, to });
  }

  private resetSim(opts: SimOptions): number {
    const seed = this.nextSeed ?? (Date.now() ^ (performance.now() * 1000)) >>> 0;
    this.sim.reset(seed, opts);
    this.bot.reset(this.sim);
    this.loop.reset();
    this.alpha = 1;
    this.render.resetFx(this.sim);
    return seed;
  }

  private showResults(): void {
    const s = this.sim.scoring;
    const data = this.store.data;
    const summary = {
      score: Math.floor(s.score),
      distance: s.distance,
      seconds: this.sim.time,
      topKmh: s.topKmh,
      bestCombo: s.bestCombo,
      nearMisses: s.nearMisses,
      insane: s.insane,
    };
    const before = data.best;
    data.runs++;
    data.best = Math.max(before, summary.score);
    this.store.save();
    this.screens.results(summary, before);
    this.bus.emit('runEnd', summary);
  }

  // --- Loop -------------------------------------------------------------------------------------

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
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
        this.hud.setCount(String(Math.max(1, Math.ceil(this.resumeLeft / CONFIG.resumeCountSeconds))));
        if (this.resumeLeft <= 0) this.finishResume();
      }
      // Nothing moves, so the last frame stays on screen and the phone stays cool.
      if (this.dirty) this.renderFrame(0, now);
      return;
    }

    this.stateTime += dt;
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
  }

  private step = (): void => {
    const state = this.fsm.state;
    if (this.autopilot && state !== 'MENU') this.bot.drive(this.sim, this.drive);
    this.sim.step(this.drive);
  };

  private renderFrame(dt: number, now: number): void {
    this.dirty = false;
    const state = this.fsm.state;
    this.render.draw(this.sim, this.alpha, dt, state === 'MENU');
    if (state === 'COUNTDOWN' || state === 'DRIVING' || state === 'CRASH') {
      this.render.carAnchor(this.sim, this.alpha, this.anchor);
      this.hud.update(this.sim, this.anchor, now);
    }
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
      nearMiss: (gap, insane, oncoming, side, points, combo) =>
        send('nearMiss', { gap, insane, oncoming, side, points, combo }),
      comboBreak: (reason, from) => send('comboBreak', { reason, from }),
      scrape: (side, hard, barrier) => send('scrape', { side, hard, barrier }),
      bump: (rear) => send('bump', { rear }),
      crash: (impactKmh, oncoming, type) => send('crash', { impactKmh, oncoming, kind: VEHICLES[type]!.kind }),
      gear: (gear, up) => send('gear', { gear, up }),
      nitro: (on) => send('nitro', { on }),
      drift: (on) => send('drift', { on }),
    };
  }

  private wireEffects(): void {
    const { bus, hud, render, sim } = this;
    bus.on('nearMiss', (e) => {
      hud.nearMiss(e, this.anchor);
      this.buzz(e.insane ? 28 : 12);
    });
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
    document.addEventListener('visibilitychange', () => document.hidden && this.pause('hidden'));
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
    document.documentElement.classList.toggle('still', s.reducedMotion);
    this.input.touch.refresh();
    if (changed === 'quality') this.configureQuality();
    this.dirty = true;
  }
}
