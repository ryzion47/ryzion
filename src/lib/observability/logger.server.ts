/**
 * Structured logger with request/correlation IDs and pluggable sinks.
 * Server-only. No Redis, no external deps required.
 */
export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

export interface LogSink {
  name: string;
  write(entry: LogEntry): void | Promise<void>;
}

export interface LogEntry {
  ts: string;
  level: LogLevel;
  msg: string;
  service: string;
  env: string;
  request_id?: string;
  correlation_id?: string;
  user_id?: string;
  org_id?: string;
  route?: string;
  duration_ms?: number;
  fields?: LogFields;
  error?: { name: string; message: string; stack?: string };
}

const SERVICE = "ryzion-api";
const ENV = process.env.VITE_APP_ENV ?? process.env.NODE_ENV ?? "development";

const consoleSink: LogSink = {
  name: "console",
  write(entry) {
    const line = JSON.stringify(entry);
    // eslint-disable-next-line no-console
    (entry.level === "error" ? console.error : console.log)(line);
  },
};

const sinks: LogSink[] = [consoleSink];

export function registerSink(sink: LogSink) {
  if (!sinks.find((s) => s.name === sink.name)) sinks.push(sink);
}

function emit(level: LogLevel, msg: string, fields?: LogFields, ctx?: Partial<LogEntry>) {
  const entry: LogEntry = {
    ts: new Date().toISOString(),
    level,
    msg,
    service: SERVICE,
    env: ENV,
    ...ctx,
    fields,
  };
  for (const s of sinks) {
    try {
      void s.write(entry);
    } catch {
      /* sink must never throw */
    }
  }
}

export const log = {
  debug: (msg: string, fields?: LogFields, ctx?: Partial<LogEntry>) =>
    emit("debug", msg, fields, ctx),
  info: (msg: string, fields?: LogFields, ctx?: Partial<LogEntry>) =>
    emit("info", msg, fields, ctx),
  warn: (msg: string, fields?: LogFields, ctx?: Partial<LogEntry>) =>
    emit("warn", msg, fields, ctx),
  error: (msg: string, err?: unknown, fields?: LogFields, ctx?: Partial<LogEntry>) => {
    const e =
      err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : undefined;
    emit("error", msg, fields, { ...ctx, error: e });
  },
};

/** Generate a short opaque request/correlation id. */
export function newId(prefix = "req"): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, "");
  return `${prefix}_${b64}`;
}

/** Wrap a handler with timing + error capture. Returns a plain callable. */
export async function timeIt<T>(
  name: string,
  fn: () => Promise<T>,
  ctx?: Partial<LogEntry>,
): Promise<T> {
  const start = performance.now();
  try {
    const out = await fn();
    log.info(`op.ok ${name}`, undefined, {
      ...ctx,
      duration_ms: Math.round(performance.now() - start),
      route: name,
    });
    return out;
  } catch (err) {
    log.error(`op.err ${name}`, err, undefined, {
      ...ctx,
      duration_ms: Math.round(performance.now() - start),
      route: name,
    });
    throw err;
  }
}

/** Slow-query helper: log queries above threshold_ms. */
export function slowQuery(
  label: string,
  duration_ms: number,
  threshold_ms = 500,
  fields?: LogFields,
) {
  if (duration_ms >= threshold_ms) {
    log.warn(`slow_query ${label}`, { ...fields, duration_ms, threshold_ms });
  }
}
