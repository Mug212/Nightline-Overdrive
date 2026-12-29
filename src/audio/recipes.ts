import type { EngineKind } from '../config/vehicles';
import { SONG_RECIPES } from './music';
import {
  airLoop, chime, click, crash, ENGINE_RPM, engineLoop, horn, ignite, type Job, jetLoop, joint, pop, rainLoop, roadLoop, rotorLoop, scrape, shift, squealLoop, thud, thunder, whoosh,
} from './synth';

type Recipe = [name: string, make: () => Job];

/** Everything except the engines, in the order it is needed: what runs all the time first, rare things last. */
export const RECIPES: Recipe[] = [
  ['air', () => airLoop(3)], ['road', () => roadLoop(5)], ['rain', () => rainLoop(41)], ['squeal', () => squealLoop(43)], ['jet', () => jetLoop(49)], ['rotor', () => rotorLoop(59)],
  ['click', () => click(1)], ['whoosh0', () => whoosh(false, 21)], ['whoosh1', () => whoosh(false, 22)], ['whooshBig', () => whoosh(true, 23)], ['chime', () => chime()], ['shift', () => shift(9)],
  ['pop0', () => pop(31)], ['pop1', () => pop(35)], ['joint', () => joint(7)], ['ignite', () => ignite(47)], ['scrape0', () => scrape(false, 51)], ['scrape1', () => scrape(true, 53)], ['thud', () => thud(55)],
  ['crash', () => crash(57)], ['horn', () => horn(false)], ['hornBig', () => horn(true)], ['thunderNear', () => thunder(true, 61)], ['thunderFar', () => thunder(false, 63)],
  ...SONG_RECIPES,
];
/** The first of them that must exist before the car can make a sound. */
export const NEEDED = 6;

/** One engine: foot down and foot off, at every speed that has a recording. */
export const engineRecipes = (kind: EngineKind): Recipe[] =>
  ENGINE_RPM.flatMap((rpm, i): Recipe[] => [[`${kind}.on${i}`, () => engineLoop(rpm, 1, 11, kind)], [`${kind}.off${i}`, () => engineLoop(rpm, 0, 11, kind)]]);

/** What a worker is asked for: an engine, and everything else as well the first time. */
export interface Order {
  engine: EngineKind;
  rest: boolean;
}
export const listOf = (o: Order): Recipe[] => [...engineRecipes(o.engine), ...(o.rest ? RECIPES : [])];
