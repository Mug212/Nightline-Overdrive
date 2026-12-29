import { listOf, type Order } from './recipes';
import type { Clip } from './synth';

/** Runs in a worker: calculates the recordings on another core, so the menu never drops a frame for it. */
export interface Baked {
  name: string;
  clip: Clip;
}

const port = self as unknown as { postMessage(m: Baked, move: Transferable[]): void; onmessage: ((e: MessageEvent<Order>) => void) | null };
port.onmessage = (e) => {
  for (const [name, make] of listOf(e.data)) {
    const job = make();
    let r = job.next();
    while (!r.done) r = job.next();
    port.postMessage({ name, clip: r.value }, r.value.ch.map((c) => c.buffer));
  }
};
