// Originally scaffolded by a generator that no longer exists — this file is
// hand-maintained now (see 74f41e9d, d35b1ef9). Edit it directly.
import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { createSupabaseFetch } from "./fetch";
import { serverTimer } from "@/lib/server-timing";

function parseUserAgent(ua: string | null) {
  if (!ua) return { browser: "Unknown", os: "Unknown", device: "Desktop" };
  let os = "Unknown";
  if (/windows/i.test(ua)) os = "Windows";
  else if (/macintosh|mac os x/i.test(ua)) os = "macOS";
  else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/android/i.test(ua)) os = "Android";
  else if (/linux/i.test(ua)) os = "Linux";

  let browser = "Unknown";
  if (/chrome|crios/i.test(ua)) browser = "Chrome";
  else if (/safari/i.test(ua) && !/chrome/i.test(ua)) browser = "Safari";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/edge|edg/i.test(ua)) browser = "Edge";

  let device = "Desktop";
  if (/mobile|iphone|ipod/i.test(ua)) device = "Phone";
  else if (/ipad|tablet/i.test(ua)) device = "Tablet";

  return { browser, os, device };
}

function clientLocationFromHeaders(headers: Headers): string {
  const city = headers.get("x-vercel-ip-city");
  const region = headers.get("x-vercel-ip-country-region");
  const country = headers.get("x-vercel-ip-country");
  if (city && country) return `${city}, ${region || ""} ${country}`;
  return country || "Unknown";
}

function clientIpFromHeaders(headers: Headers): string {
  const xff = headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return (
    headers.get("cf-connecting-ip") ||
    headers.get("x-real-ip") ||
    headers.get("fly-client-ip") ||
    "unknown"
  );
}

/**
 * Shared body for both auth middlewares.
 *
 * `enforceSubscription` is the FREE-trial lock. It is on by default so that
 * gating is default-deny: a new server function is locked for expired trials
 * unless someone deliberately opts it out. The alternative — opting each
 * gated function in — means the one function nobody remembered to annotate is
 * the hole, which is how QA-001 happened.
 */
async function resolveAuthContext(enforceSubscription: boolean) {
  const SUPABASE_URL =
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL;
  const SUPABASE_ANON_KEY =
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    const missing = [
      ...(!SUPABASE_URL ? ["SUPABASE_URL"] : []),
      ...(!SUPABASE_ANON_KEY ? ["SUPABASE_ANON_KEY"] : []),
    ];
    const message = `Missing Supabase environment variable(s): ${missing.join(", ")}.`;
    console.error(`[Supabase] ${message}`);
    throw new Error(message);
  }

  const request = getRequest();
  let token = "";

  const authHeader = request?.headers?.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const extractedToken = authHeader.replace("Bearer ", "");
    if (extractedToken && extractedToken.split(".").length === 3) {
      token = extractedToken;
    }
  }

  if (!token) {
    throw new Error("Unauthorized: Missing or invalid authentication token");
  }

  const supabase = createClient<Database>(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    global: {
      fetch: createSupabaseFetch(SUPABASE_ANON_KEY!),
      headers: { Authorization: `Bearer ${token}` },
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  let userId: string;
  let sessionId: string | null = null;
  try {
    const { data } = await supabase.auth.getClaims(token);
    if (!data?.claims?.sub) {
      throw new Error("Unauthorized: Invalid token claims");
    }
    userId = data.claims.sub;
    sessionId = (data.claims as { session_id?: string }).session_id ?? null;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("Unauthorized:")) {
      throw err;
    }
    throw new Error("Unauthorized: Token validation failed");
  }

  // The checks below are independent of each other, so they run concurrently.
  // Each is a network round-trip to Supabase, and run one after another they
  // were the bulk of every server function's latency.
  const sessionCheck = (async () => {
    // Active session lookup and revocation validation.
    // Keyed on the GoTrue session_id claim, which is stable across token
    // refreshes. The previous key was token.slice(-32) — a slice of the
    // signature, which changes on every refresh, so a revocation only held
    // until the next refresh and user_sessions grew a row per refresh.
    // No session_id claim (e.g. a non-GoTrue token) means there is nothing
    // stable to key on, so skip tracking rather than invent an identifier.
    try {
      const sessionTokenId = sessionId;
      const { data: dbSession } = sessionTokenId
        ? await supabase
            .from("user_sessions")
            .select("revoked")
            .eq("session_id", sessionTokenId)
            .maybeSingle()
        : { data: null };

      if (dbSession && dbSession.revoked) {
        throw new Error("Unauthorized: Session has been revoked");
      }

      if (sessionTokenId && !dbSession && request?.headers) {
        const uaStr = request.headers.get("user-agent");
        const ua = parseUserAgent(uaStr);
        const ip = clientIpFromHeaders(request.headers);
        const loc = clientLocationFromHeaders(request.headers);

        await supabase.from("user_sessions").insert({
          user_id: userId,
          session_id: sessionTokenId,
          device_name: ua.device,
          browser: ua.browser,
          os: ua.os,
          ip_address: ip,
          location: loc,
          last_activity: new Date().toISOString(),
        });
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Unauthorized:")) {
        throw err;
      }
      // Ignore non-auth session tracking errors
    }
  })();

  const resolveActiveUserId = (async () => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const admin = supabaseAdmin as any;

      // Check if the user is a superadmin
      const { data: roleData } = await admin
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .eq("role", "superadmin")
        .maybeSingle();

      if (roleData) {
        // Check for active impersonation log
        const { data: impLog } = await admin
          .from("impersonation_logs")
          .select("target_user_id")
          .eq("impersonator_id", userId)
          .is("ended_at", null)
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (impLog?.target_user_id) return impLog.target_user_id as string;
      }
    } catch (err) {
      console.error("[Auth Middleware] Impersonation check error:", err);
    }
    return userId;
  })();

  // Warm the subscription-state cache for the caller while the other checks
  // run. In the common case (no impersonation) the assert below is then a
  // cache hit; when impersonating it looks up the target as before.
  const subscriptionModule = enforceSubscription ? import("@/lib/subscription.server") : null;
  const subscriptionPrefetch = subscriptionModule
    ? subscriptionModule.then((m) => m.getSubscriptionState(userId)).catch(() => undefined)
    : null;

  const [, activeUserId] = await Promise.all([
    sessionCheck,
    resolveActiveUserId,
    subscriptionPrefetch,
  ]);
  const realUserId = userId;

  // The FREE-trial lock. Placed here, after impersonation resolves, so a
  // superadmin impersonating a locked tenant is judged on the *target*
  // account — assertSubscriptionActive exempts superadmins by their own role,
  // not by whoever they are currently acting as.
  if (subscriptionModule) {
    const { assertSubscriptionActive } = await subscriptionModule;
    await assertSubscriptionActive(activeUserId);
  }

  return {
    supabase,
    userId: activeUserId,
    realUserId,
    claims: null,
  };
}

/**
 * Authenticated, and blocked once a FREE trial has expired. Use this for
 * everything that touches workspace data.
 */
export const requireSupabaseAuth = createMiddleware({ type: "function" }).server(async ({ next }) =>
  next({ context: await timedAuthContext(true) }),
);

/** resolveAuthContext, with its time added to the response as Server-Timing `auth`. */
async function timedAuthContext(blockExpired: boolean) {
  const timer = serverTimer();
  const context = await timer.time("auth", resolveAuthContext(blockExpired));
  await timer.flush();
  return context;
}

/**
 * Authenticated, but still reachable after a trial expires.
 *
 * Only for the paths a locked-out user needs in order to *stop* being locked
 * out — viewing the plan, paying, signing out. Anything that returns workspace
 * data belongs on `requireSupabaseAuth` instead.
 */
export const requireSupabaseAuthAllowExpired = createMiddleware({ type: "function" }).server(
  async ({ next }) => next({ context: await timedAuthContext(false) }),
);
