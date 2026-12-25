export interface LogEntry {
  at: number;
  level: 'error' | 'warn' | 'info';
  message: string;
}

const LIMIT = 50;

/** Keeps the last 50 problems in memory so a player can copy them from Settings. */
class ErrorLog {
  private entries: LogEntry[] = [];
  errors = 0;

  add(level: LogEntry['level'], message: string): void {
    if (level === 'error') this.errors++;
    this.entries.push({ at: Math.round(performance.now()), level, message: message.slice(0, 600) });
    if (this.entries.length > LIMIT) this.entries.shift();
  }

  capture(where: string, e: unknown): void {
    const text = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
    this.add('error', `${where}: ${text}`);
  }

  list(): readonly LogEntry[] {
    return this.entries;
  }

  toText(): string {
    return this.entries.map((e) => `[${(e.at / 1000).toFixed(1)}s] ${e.level} ${e.message}`).join('\n');
  }

  install(target: Window): void {
    target.addEventListener('error', (e) => this.capture('window', e.error ?? e.message));
    target.addEventListener('unhandledrejection', (e) => this.capture('promise', e.reason));
  }
}

export const errorLog = new ErrorLog();
