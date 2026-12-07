/**
 * Retry rules for gallery uploads. A photographer uploads hundreds of large files over home
 * internet; a dropped connection or a laptop that slept used to fail each photo for good. Each
 * upload step now retries with growing pauses, waits for the connection to come back, and gives up
 * only on errors that a retry can't fix (a full storage plan, a rejected file).
 */

/** Pauses between attempts. Five tries over ~50 s ride out a Wi-Fi blip or a short sleep. */
export const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000];

/** An error no retry will fix (quota exceeded, file rejected). */
export class PermanentUploadError extends Error {
  readonly permanent = true;
}

export function isPermanent(err: unknown): boolean {
  return Boolean((err as { permanent?: boolean } | null)?.permanent);
}

export type RetryDeps = {
  delays?: number[];
  sleep?: (ms: number) => Promise<void>;
  /** Resolves once the browser is online again. */
  waitOnline?: () => Promise<void>;
};

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function waitUntilOnline(): Promise<void> {
  // Only an explicit "offline" waits; anything without the signal (servers, tests) carries on.
  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    navigator.onLine !== false
  )
    return Promise.resolve();
  return new Promise((resolve) =>
    window.addEventListener("online", () => resolve(), { once: true }),
  );
}

/** Run `step`, retrying transient failures. Permanent errors are thrown at once. */
export async function withRetries<T>(step: () => Promise<T>, deps: RetryDeps = {}): Promise<T> {
  const delays = deps.delays ?? RETRY_DELAYS_MS;
  const sleep = deps.sleep ?? realSleep;
  const waitOnline = deps.waitOnline ?? waitUntilOnline;
  for (let attempt = 0; ; attempt++) {
    await waitOnline();
    try {
      return await step();
    } catch (err) {
      if (isPermanent(err) || attempt >= delays.length) throw err;
      // A rate-limited request says how long to wait; never retry sooner than that.
      const asked = (err as { retryAfterMs?: number } | null)?.retryAfterMs ?? 0;
      await sleep(Math.max(delays[attempt]!, asked));
    }
  }
}

/**
 * requestUploadUrl reports a refusal as a message instead of throwing. "Too many uploads" clears
 * up after a pause; anything else (storage full, no storage plan, bad file) won't.
 */
export function reservationError(message: string): Error {
  if (!/too many/i.test(message)) return new PermanentUploadError(message);
  const err = new Error(message) as Error & { retryAfterMs?: number };
  const seconds = Number(/(\d+)\s*s\b/.exec(message)?.[1]);
  if (seconds > 0) err.retryAfterMs = seconds * 1000;
  return err;
}
