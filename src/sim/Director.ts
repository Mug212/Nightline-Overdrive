import { TUNING } from '../config/tuning';
import { clamp, lerp } from '../core/math';
import type { Rng } from '../core/Rng';
import type { Player } from './Player';
import { Traffic } from './Traffic';
import type { PieceKind, SimSink } from './types';

type Phase = 'build' | 'peak' | 'piece';
const PIECES: readonly PieceKind[] = ['convoy', 'works', 'sea', 'stalled', 'tunnel'];

/**
 * Traffic comes in waves: it builds, peaks, lets go for a breath, and then something happens. Every set
 * piece is announced before it comes into reach, and all of them leave a way through on the player's own side.
 */
export class Director {
  phase: Phase = 'build';
  piece: PieceKind | null = null;
  /** 0 to 1: how much of the difficulty of the moment is in force. */
  intensity = 1;
  private t = 0;
  private bag: PieceKind[] = [];
  private announced = false;
  private begun = false;
  private on = true;
  private first = true;

  reset(on: boolean): void {
    this.on = on;
    this.phase = 'build';
    this.piece = null;
    this.t = 0;
    this.intensity = 1;
    this.bag.length = 0;
    this.announced = this.begun = false;
    this.first = true;
  }

  step(dt: number, player: Player, traffic: Traffic, rng: Rng, sink: SimSink): void {
    if (!this.on || player.crashed) return;
    const D = TUNING.director;
    this.t += dt;
    if (this.phase === 'build') {
      const long = this.first ? D.firstBuild : D.build;
      this.intensity = lerp(D.buildFrom, 1, clamp(this.t / long, 0, 1));
      if (this.t >= long) this.begin(player, traffic, rng);
    } else {
      // The wave stands at its peak while the next set piece draws near, and lets go when it is announced.
      this.intensity = this.phase === 'peak' ? 1 : Math.max(D.calm, this.intensity - dt * 0.3);
      this.watch(player, traffic, sink);
    }
  }

  /** Tests and tools: the next piece will be this one, right away. */
  force(kind: PieceKind, player: Player, traffic: Traffic, rng: Rng): void {
    this.on = true;
    this.bag.length = 0;
    this.bag.push(kind);
    this.begin(player, traffic, rng);
  }

  private go(phase: Phase): void {
    this.phase = phase;
    this.t = 0;
  }

  private begin(player: Player, traffic: Traffic, rng: Rng): void {
    this.first = false;
    // Every piece comes once before any comes twice.
    if (!this.bag.length) this.bag.push(...PIECES);
    let at = rng.int(this.bag.length);
    if (this.bag[at] === 'tunnel' && this.bag.length > 1 && !Traffic.tunnelFits(player)) at = (at + 1) % this.bag.length;
    const kind = this.bag.splice(at, 1)[0]!;
    this.piece = kind;
    this.announced = this.begun = false;
    traffic.stage(kind, player);
    this.go('peak');
  }

  private watch(player: Player, traffic: Traffic, sink: SimSink): void {
    const kind = this.piece!, D = TUNING.director;
    const { from, to } = traffic.staged;
    const away = from - player.s;
    // Announced early enough to read it and choose a lane.
    if (!this.announced && away < Math.max(player.v, 30) * D.warnSeconds) {
      this.announced = true;
      this.go('piece');
      sink.piece(kind, 'ahead', 0);
    }
    if (!this.begun && away < 0) {
      this.begun = true;
      sink.piece(kind, 'start', 0);
    }
    if (player.s - player.halfL > to || this.t > D.giveUp) {
      if (this.begun) sink.piece(kind, 'clear', 0);
      traffic.unstage();
      this.piece = null;
      this.go('build');
    }
  }
}
