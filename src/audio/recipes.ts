import { SONG_RECIPES } from './music';
import {
  airLoop, chime, click, crash, ENGINE_RPM, engineLoop, horn, ignite, type Job, jetLoop, joint, pop, rainLoop, roadLoop, rotorLoop, scrape, shift, squealLoop, thud, thunder, whoosh,
} from './synth';

/** In the order they are needed: everything that runs all the time first, rare things last. */
export const RECIPES: [name: string, make: () => Job][] = [
  ...ENGINE_RPM.flatMap((rpm, i): [string, () => Job][] => [[`on${i}`, () => engineLoop(rpm, 1, 11)], [`off${i}`, () => engineLoop(rpm, 0, 11)]]),
  ['air', () => airLoop(3)], ['road', () => roadLoop(5)], ['rain', () => rainLoop(41)], ['squeal', () => squealLoop(43)], ['jet', () => jetLoop(49)], ['rotor', () => rotorLoop(59)],
  ['click', () => click(1)], ['whoosh0', () => whoosh(false, 21)], ['whoosh1', () => whoosh(false, 22)], ['whooshBig', () => whoosh(true, 23)], ['chime', () => chime()], ['shift', () => shift(9)],
  ['pop0', () => pop(31)], ['pop1', () => pop(35)], ['joint', () => joint(7)], ['ignite', () => ignite(47)], ['scrape0', () => scrape(false, 51)], ['scrape1', () => scrape(true, 53)], ['thud', () => thud(55)],
  ['crash', () => crash(57)], ['horn', () => horn(false)], ['hornBig', () => horn(true)], ['thunderNear', () => thunder(true, 61)], ['thunderFar', () => thunder(false, 63)],
  ...SONG_RECIPES,
];
/** How many of them, from the start of the list, must exist before the car can make a sound. */
export const NEEDED = ENGINE_RPM.length * 2 + 6;
