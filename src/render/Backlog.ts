/** Pictures that may wait for the graphics card. At three the browser starts to hold the whole page back to one per second. */
const MOST = 2;
/** Draw anyway after this long, ms, in case a driver never reports back. */
const PATIENCE = 250;

/** Knows how many pictures the graphics card has been given but not finished. Asking never waits. */
export class Backlog {
  private fences: (WebGLSync | null)[] = [];
  private since = 0;

  constructor(private gl: WebGL2RenderingContext) {}

  /** Call after each picture. */
  add(now: number): void {
    this.since = now;
    if (this.fences.length > 8) this.clear();
    this.fences.push(this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0));
  }

  /** True while another picture would only make the queue longer. */
  full(now: number): boolean {
    const { gl, fences } = this;
    while (fences.length) {
      const first = fences[0];
      if (first && gl.getSyncParameter(first, gl.SYNC_STATUS) === gl.UNSIGNALED) break;
      if (first) gl.deleteSync(first);
      fences.shift();
    }
    return fences.length >= MOST && now - this.since < PATIENCE;
  }

  clear(): void {
    for (const f of this.fences) if (f) this.gl.deleteSync(f);
    this.fences.length = 0;
  }
}
