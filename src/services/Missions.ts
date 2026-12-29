import type { WeatherKind } from '../config/weather';
import { Rng } from '../core/Rng';
import type { ViewSetting } from '../safety/SafeStorage';
import type { Scoring } from '../sim/Scoring';
import type { DriveMode } from '../sim/types';
import { CITIES } from './cities';

/** Where and how the player is driving at this moment. */
export interface Where {
  view: ViewSetting;
  mode: DriveMode;
  kind: WeatherKind;
  city: string;
}

type Level = 'easy' | 'skill' | 'explore';

interface Template {
  id: string;
  level: Level;
  /** What to reach, the easy one first, and the pay for each. */
  goals: readonly (readonly [goal: number, pay: number])[];
  /** Adds up over the day. Otherwise it has to happen in one run. */
  sum?: boolean;
  /** Measured in metres and shown in kilometres. */
  km?: boolean;
  /** What the run has counted so far. */
  of?: (s: Scoring) => number;
  /** Or metres driven while this is true. */
  while?: (w: Where, city: string) => boolean;
}

/**
 * Everything here can be done today, with the first car, in the only mode there is. Weather missions
 * count under a sky the player picks, and the city can be picked by hand.
 */
const TEMPLATES: readonly Template[] = [
  { id: 'distance', level: 'easy', goals: [[8000, 150], [12000, 200], [16000, 250]], sum: true, km: true, of: (s) => s.distance },
  { id: 'near', level: 'easy', goals: [[25, 150], [40, 200], [60, 250]], sum: true, of: (s) => s.nearMisses },
  { id: 'pieces', level: 'easy', goals: [[3, 150], [5, 220]], sum: true, of: (s) => s.pieces },
  { id: 'combo', level: 'easy', goals: [[4, 150], [6, 220]], of: (s) => s.bestCombo },
  { id: 'insane', level: 'easy', goals: [[4, 180], [7, 240]], sum: true, of: (s) => s.passes.insane },

  { id: 'thread', level: 'skill', goals: [[1, 260], [2, 380]], sum: true, of: (s) => s.passes.thread },
  { id: 'ghost', level: 'skill', goals: [[1, 280], [3, 420]], sum: true, of: (s) => s.passes.ghost },
  { id: 'kiss', level: 'skill', goals: [[2, 260], [4, 380]], sum: true, of: (s) => s.passes.kiss },
  { id: 'last', level: 'skill', goals: [[1, 280], [2, 400]], sum: true, of: (s) => s.passes.last },
  { id: 'sling', level: 'skill', goals: [[3, 260], [6, 380]], sum: true, of: (s) => s.slingshots },
  { id: 'overdrive', level: 'skill', goals: [[1, 380], [2, 520]], sum: true, of: (s) => s.overdrives },
  { id: 'clean', level: 'skill', goals: [[3000, 280], [5000, 420]], km: true, of: (s) => s.clean },
  { id: 'wrong', level: 'skill', goals: [[500, 260], [1200, 400]], sum: true, km: true, of: (s) => s.wrongSide },
  { id: 'top', level: 'skill', goals: [[270, 260], [285, 380]], of: (s) => s.topKmh },

  { id: 'cockpit', level: 'explore', goals: [[3000, 260]], sum: true, km: true, while: (w) => w.view === 'cockpit' },
  { id: 'hood', level: 'explore', goals: [[3000, 260]], sum: true, km: true, while: (w) => w.view === 'hood' },
  { id: 'heli', level: 'explore', goals: [[2000, 260]], sum: true, km: true, while: (w) => w.view === 'heli' },
  { id: 'rain', level: 'explore', goals: [[4000, 280]], sum: true, km: true, while: (w) => w.kind === 'rain' || w.kind === 'storm' },
  { id: 'snow', level: 'explore', goals: [[4000, 320]], sum: true, km: true, while: (w) => w.kind === 'snow' },
  { id: 'fog', level: 'explore', goals: [[4000, 300]], sum: true, km: true, while: (w) => w.kind === 'fog' },
  { id: 'pedal', level: 'explore', goals: [[3000, 280]], sum: true, km: true, while: (w) => w.mode !== 'auto' },
  { id: 'gears', level: 'explore', goals: [[3000, 340]], sum: true, km: true, while: (w) => w.mode === 'gears' },
  { id: 'city', level: 'explore', goals: [[3000, 300]], sum: true, km: true, while: (w, city) => w.city === city },
];

const LEVELS: readonly Level[] = ['easy', 'skill', 'explore'];
/** How often a run is looked at, s. */
const EVERY = 0.4;

export interface MissionSave {
  day: string;
  done: number[];
  paid: boolean[];
}

export const newMissions = (): MissionSave => ({ day: '', done: [0, 0, 0], paid: [false, false, false] });

export const parseMissions = (raw: unknown): MissionSave => {
  const base = newMissions();
  const d = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (typeof d.day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(d.day)) return base;
  const done: unknown[] = Array.isArray(d.done) ? d.done : [], paid: unknown[] = Array.isArray(d.paid) ? d.paid : [];
  return {
    day: d.day,
    done: base.done.map((_, i) => (typeof done[i] === 'number' && Number.isFinite(done[i]) ? Math.max(0, done[i]) : 0)),
    paid: base.paid.map((_, i) => paid[i] === true),
  };
};

export interface Mission {
  id: string;
  goal: number;
  pay: number;
  km: boolean;
  city: string;
}

interface Task extends Mission {
  rule: Template;
}

/** Three for a day, the same for everybody: one easy, one that takes skill, one off the usual road. */
export const missionsOf = (day: string): Mission[] => tasksOf(day);

const tasksOf = (day: string): Task[] => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const rng = new Rng((y * 372 + m * 31 + d) * 2654435 + 97);
  for (let i = 0; i < 4; i++) rng.next();
  return LEVELS.map((level) => {
    const all = TEMPLATES.filter((t) => t.level === level);
    const rule = all[rng.int(all.length)]!;
    const [goal, pay] = rule.goals[rng.int(rule.goals.length)]!;
    return { id: rule.id, goal, pay, km: !!rule.km, city: CITIES[rng.int(CITIES.length)]!.name, rule };
  });
};

/** Follows the three missions of the day through every run, and says when one is done. */
export class Missions {
  list: readonly Mission[] = [];
  /** What the day had counted before this run. */
  private base = [0, 0, 0];
  /** Metres of this run on which the condition held. */
  private held = [0, 0, 0];
  private seen = 0;
  private wait = 0;
  private tasks: Task[] = [];
  /** Set when the player has something new to look at. */
  onDone: (m: Mission) => void = () => {};

  constructor(
    readonly own: MissionSave,
    private now: () => number,
  ) {
    this.refresh();
  }

  /** A new day brings new missions, but never in the middle of a run. */
  refresh(): void {
    const day = new Date(this.now()).toISOString().slice(0, 10);
    if (this.own.day !== day) {
      this.own.day = day;
      this.own.done.fill(0);
      this.own.paid.fill(false);
      this.tasks = [];
    }
    if (!this.tasks.length) this.list = this.tasks = tasksOf(day);
  }

  begin(): void {
    this.refresh();
    for (let i = 0; i < 3; i++) {
      this.base[i] = this.own.done[i]!;
      this.held[i] = 0;
    }
    this.seen = this.wait = 0;
  }

  step(dt: number, s: Scoring, w: Where): void {
    if ((this.wait -= dt) > 0) return;
    this.wait = EVERY;
    this.look(s, w);
  }

  /** Counts what the run has done until now. */
  look(s: Scoring, w: Where): void {
    const metres = s.distance - this.seen;
    this.seen = s.distance;
    for (let i = 0; i < this.tasks.length; i++) {
      const task = this.tasks[i]!, { rule } = task;
      if (this.own.paid[i]) continue;
      if (rule.while?.(w, task.city)) this.held[i]! += metres;
      const n = rule.of ? rule.of(s) : this.held[i]!;
      const now = rule.sum ? this.base[i]! + n : Math.max(this.base[i]!, n);
      this.own.done[i] = Math.min(now, task.goal);
      if (now < task.goal) continue;
      this.own.paid[i] = true;
      this.onDone(task);
    }
  }

  get allDone(): boolean {
    return this.own.paid.every(Boolean);
  }
}

/** For the tests: every template there is. */
export const ALL_MISSIONS: readonly { id: string; level: string; goals: readonly (readonly [number, number])[] }[] = TEMPLATES;
