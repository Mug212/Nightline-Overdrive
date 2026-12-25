import { errorLog } from '../safety/ErrorLog';

/** Fetches JSON with a hard time limit. Never throws: any trouble comes back as null. */
export const fetchJson = async (url: string, timeoutMs = 4000): Promise<Record<string, unknown> | null> => {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: abort.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: unknown = await res.json();
    return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch (e) {
    // The host is enough for the log. The query may hold a position.
    errorLog.add('warn', `network: ${new URL(url).host} ${e instanceof Error ? e.name : 'failed'}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
};
