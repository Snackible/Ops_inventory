"use client";

// A fetch wrapper for client components on a patchy floor-wifi connection: a
// hung request is aborted instead of spinning forever, and a transient drop
// (timeout, network error, 5xx) is retried with backoff before giving up —
// so a blip doesn't surface as an error the person has to notice and retry
// by hand. 4xx failures (bad input, wrong role) are not retried — they won't
// succeed on a second try, and retrying would just delay the real message.

export interface FetchJSONOptions extends RequestInit {
  /** Abort and (if retries remain) retry after this long. Default 8s. */
  timeoutMs?: number;
  /** Extra attempts after the first, each with backoff. Default 2. */
  retries?: number;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Same contract as the ok/fail JSON envelope every route() handler returns:
 *  resolves with `data`, throws Error(message) on failure. */
export async function fetchJSON<T = unknown>(url: string, opts: FetchJSONOptions = {}): Promise<T> {
  const { timeoutMs = 8000, retries = 2, ...init } = opts;
  let lastError: Error = new Error("Request failed");

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok !== false) return json.data as T;

      const message = typeof json.error === "string" ? json.error : `Request failed (${res.status})`;
      if (res.status >= 500 && attempt < retries) {
        lastError = new Error(message);
        await wait(500 * 2 ** attempt);
        continue;
      }
      throw new Error(message);
    } catch (e) {
      clearTimeout(timer);
      const aborted = e instanceof DOMException && e.name === "AbortError";
      const networkDown = e instanceof TypeError;
      if ((aborted || networkDown) && attempt < retries) {
        lastError = aborted ? new Error("Request timed out") : (e as Error);
        await wait(500 * 2 ** attempt);
        continue;
      }
      throw aborted ? new Error("Request timed out — check your connection") : e;
    }
  }
  throw lastError;
}
