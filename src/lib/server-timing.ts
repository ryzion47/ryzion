/**
 * Server-Timing entries for one request: how long each step took on the server, shown in the
 * browser (DevTools → Network → Timing, or `performance.getEntriesByType("resource")[i]
 * .serverTiming`). Durations and step names only, nothing about the data. A failure to record
 * never fails the request.
 */
export function serverTimer() {
  const entries: string[] = [];
  const record = (name: string, ms: number) => entries.push(`${name};dur=${ms.toFixed(1)}`);
  return {
    record,
    /** Time a promise from now until it settles. */
    time<T>(name: string, p: PromiseLike<T>): Promise<T> {
      const start = performance.now();
      return Promise.resolve(p).finally(() => record(name, performance.now() - start));
    },
    /** Add the recorded steps to the response's Server-Timing header. */
    async flush() {
      if (entries.length === 0) return;
      try {
        // The auth middleware and the handler each add theirs to the same header.
        const { getResponseHeader, setResponseHeader } =
          await import("@tanstack/react-start/server");
        const before = getResponseHeader("Server-Timing");
        setResponseHeader("Server-Timing", [before, ...entries].filter(Boolean).join(", "));
      } catch {
        /* timing is best-effort */
      }
    },
  };
}
