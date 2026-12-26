/**
 * Rate limit adapter — server only.
 *
 * Today: Postgres-backed via the `rl_hit` SECURITY DEFINER function.
 * Tomorrow: swap `postgresStore` for a Redis/Upstash store implementing
 * the same `RateLimitStore` interface — no call site changes required.
 *
 * ┌───────────────────────────────────────────────────────────────┐
 * │ Buckets & defaults (override via env: RL_<BUCKET>_LIMIT/WINDOW)│
 * └───────────────────────────────────────────────────────────────┘
 */

import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAt: string; // ISO
  retryAfter: number; // seconds; 0 when allowed
  limit: number;
  bucket: string;
  key: string;
};

export interface RateLimitStore {
  hit(bucket: string, key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
}

/* ------------------------- Postgres store ------------------------- */

function serverClient() {
  const url =
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL;
  const anon =
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY! ||
    import.meta.env.VITE_SUPABASE_ANON_KEY;
  const key = anon;
  return createClient<Database>(url!, key!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`)
          h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

export const postgresStore: RateLimitStore = {
  async hit(bucket, key, limit, windowSeconds) {
    const supa = serverClient();
    const { data, error } = await supa.rpc(
      "rl_hit" as never,
      {
        _bucket: bucket,
        _key: key,
        _limit: limit,
        _window_seconds: windowSeconds,
      } as never,
    );

    if (error || !data) {
      // Fail-closed — if the limiter is unreachable, reject the request.
      // All rate-limited endpoints also require database access, so a
      // Postgres outage would cause the handler to fail anyway.
      console.warn("[rate-limit] store error, failing closed:", error?.message);
      return {
        allowed: false,
        remaining: 0,
        resetAt: new Date(Date.now() + windowSeconds * 1000).toISOString(),
        retryAfter: 60,
        limit,
        bucket,
        key,
      };
    }
    const row = (Array.isArray(data) ? data[0] : data) as {
      allowed: boolean;
      remaining: number;
      reset_at: string;
      retry_after: number;
    };
    return {
      allowed: row.allowed,
      remaining: row.remaining,
      resetAt: row.reset_at,
      retryAfter: row.retry_after,
      limit,
      bucket,
      key,
    };
  },
};

/* ------------------------- Buckets ------------------------- */

const num = (v: string | undefined, fallback: number) => {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

// Fixed-window, per-bucket policies. Override with env: RL_<BUCKET>_LIMIT / RL_<BUCKET>_WINDOW (seconds).
export const RL_POLICIES = {
  login: {
    limit: num(process.env.RL_LOGIN_LIMIT, 10),
    windowSeconds: num(process.env.RL_LOGIN_WINDOW, 300),
  }, //  10 / 5 min
  signup: {
    limit: num(process.env.RL_SIGNUP_LIMIT, 5),
    windowSeconds: num(process.env.RL_SIGNUP_WINDOW, 3600),
  }, //   5 / hour
  forgot: {
    limit: num(process.env.RL_FORGOT_LIMIT, 3),
    windowSeconds: num(process.env.RL_FORGOT_WINDOW, 900),
  }, //   3 / 15 min
  reset: {
    limit: num(process.env.RL_RESET_LIMIT, 5),
    windowSeconds: num(process.env.RL_RESET_WINDOW, 900),
  }, //   5 / 15 min
  ai: { limit: num(process.env.RL_AI_LIMIT, 60), windowSeconds: num(process.env.RL_AI_WINDOW, 60) }, //  60 / min
  ai_daily: {
    limit: num(process.env.RL_AI_DAILY_LIMIT, 500),
    windowSeconds: num(process.env.RL_AI_DAILY_WINDOW, 86400),
  }, // 500 / day
  invite: {
    limit: num(process.env.RL_INVITE_LIMIT, 20),
    windowSeconds: num(process.env.RL_INVITE_WINDOW, 3600),
  }, //  20 / hour
  user_create: {
    limit: num(process.env.RL_USER_CREATE_LIMIT, 10),
    windowSeconds: num(process.env.RL_USER_CREATE_WINDOW, 3600),
  }, //  10 / hour
  upload: {
    // Gallery uploads run 4 at a time; small photos on fast internet pass 120/min legitimately.
    limit: num(process.env.RL_UPLOAD_LIMIT, 300),
    windowSeconds: num(process.env.RL_UPLOAD_WINDOW, 60),
  }, // 300 / min
  upload_daily: {
    limit: num(process.env.RL_UPLOAD_DAILY_LIMIT, 2000),
    windowSeconds: num(process.env.RL_UPLOAD_DAILY_WINDOW, 86400),
  },
  signed_url: {
    limit: num(process.env.RL_SIGNED_URL_LIMIT, 300),
    windowSeconds: num(process.env.RL_SIGNED_URL_WINDOW, 60),
  },
  public_form: {
    limit: num(process.env.RL_PUBLIC_FORM_LIMIT, 20),
    windowSeconds: num(process.env.RL_PUBLIC_FORM_WINDOW, 3600),
  },
  // Wrong client-portal PINs (QA 25 Dec, ISSUE-070). Per device+project: 6 guesses, then a
  // 15-minute pause. Per project, from anywhere: 60 a day, so even a 4-digit PIN takes months to
  // walk, while one person's typos can't lock the couple out for the day.
  client_pin: {
    limit: num(process.env.RL_CLIENT_PIN_LIMIT, 6),
    windowSeconds: num(process.env.RL_CLIENT_PIN_WINDOW, 900),
  },
  client_pin_daily: {
    limit: num(process.env.RL_CLIENT_PIN_DAILY_LIMIT, 60),
    windowSeconds: num(process.env.RL_CLIENT_PIN_DAILY_WINDOW, 86400),
  },
  // Client-portal photo downloads: each call signs up to 60 originals (one ZIP batch, or one
  // single photo). 200 an hour per device+project is ~12,000 photos, far past any real album, while
  // a script looping on a valid pass can't burn the media Worker's daily request quota.
  client_download: {
    limit: num(process.env.RL_CLIENT_DOWNLOAD_LIMIT, 200),
    windowSeconds: num(process.env.RL_CLIENT_DOWNLOAD_WINDOW, 3600),
  },
  webhook: {
    limit: num(process.env.RL_WEBHOOK_LIMIT, 600),
    windowSeconds: num(process.env.RL_WEBHOOK_WINDOW, 60),
  },
  lead_create: {
    limit: num(process.env.RL_LEAD_CREATE_LIMIT, 30),
    windowSeconds: num(process.env.RL_LEAD_CREATE_WINDOW, 3600),
  },
  // Unauthenticated guest face-scan. Each call hits a paid GPU worker and returns signed photo
  // URLs, so it is both a cost and a privacy amplifier — keep it tight, keyed by IP+album.
  face_scan: {
    limit: num(process.env.RL_FACE_SCAN_LIMIT, 20),
    windowSeconds: num(process.env.RL_FACE_SCAN_WINDOW, 3600),
  },
} as const;

export type BucketName = keyof typeof RL_POLICIES;

const store: RateLimitStore = postgresStore;

export async function enforce(bucket: BucketName, key: string): Promise<RateLimitResult> {
  const policy = RL_POLICIES[bucket];
  if (
    process.env.NODE_ENV === "development" ||
    process.env.NODE_ENV === "test" ||
    process.env.DISABLE_RATE_LIMIT === "true"
  ) {
    return {
      allowed: true,
      limit: policy.limit,
      remaining: policy.limit,
      resetAt: new Date(Date.now() + policy.windowSeconds * 1000).toISOString(),
      retryAfter: 0,
      bucket,
      key,
    };
  }
  return store.hit(bucket, `${bucket}:${key}`, policy.limit, policy.windowSeconds);
}

/* ------------------------- HTTP helpers ------------------------- */

export function rateLimitHeaders(r: RateLimitResult): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(r.limit),
    "X-RateLimit-Remaining": String(r.remaining),
    "X-RateLimit-Reset": r.resetAt,
    ...(r.retryAfter > 0 ? { "Retry-After": String(r.retryAfter) } : {}),
  };
}

export function tooManyRequests(r: RateLimitResult, message?: string) {
  return new Response(
    JSON.stringify({
      error: "rate_limited",
      message: message ?? `Too many requests. Try again in ${r.retryAfter}s.`,
      retryAfter: r.retryAfter,
      resetAt: r.resetAt,
    }),
    {
      status: 429,
      headers: { "Content-Type": "application/json", ...rateLimitHeaders(r) },
    },
  );
}

/* ------------------------- Security event log ------------------------- */

export async function logSecurityEvent(input: {
  eventType: string;
  severity?: "info" | "warn" | "critical";
  ip?: string | null;
  userId?: string | null;
  email?: string | null;
  bucket?: string | null;
  route?: string | null;
  detail?: Record<string, unknown>;
}) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("security_events").insert({
      event_type: input.eventType,
      severity: input.severity ?? "info",
      ip: input.ip ?? null,
      user_id: input.userId ?? null,
      email: input.email ?? null,
      bucket: input.bucket ?? null,
      route: input.route ?? null,
      detail: (input.detail ?? {}) as never,
    });
  } catch (e) {
    console.warn("[security-events] insert failed:", (e as Error).message);
  }
}

/* ------------------------- Request key helpers ------------------------- */

export function clientIpFromRequest(req: Request): string {
  const h = req.headers;
  const xff = h.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return h.get("cf-connecting-ip") || h.get("x-real-ip") || h.get("fly-client-ip") || "unknown";
}

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}
