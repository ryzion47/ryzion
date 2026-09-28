// Originally scaffolded by a generator that no longer exists — this file is
// hand-maintained now. Edit it directly.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { getConfiguredBaseDomain } from "@/lib/env";
import { createSupabaseFetch } from "./fetch";

function getCookieDomain() {
  if (typeof window === "undefined") return undefined;
  const host = window.location.hostname.toLowerCase();

  if (host === "localhost" || host === "127.0.0.1" || host.includes("localhost")) {
    // Host-only cookie on localhost. A `.localhost` domain attribute is a single-label
    // domain that browsers reject, so the session cookie was silently dropped and the
    // login did not survive a full page reload. Returning undefined stores it host-only,
    // which persists correctly for local development.
    return undefined;
  }

  // Scope the session cookie to whatever domain this environment is configured for, so
  // dev/test/prod stop sharing a cookie domain. Only takes effect once VITE_BASE_DOMAIN is
  // set — which is the same deploy that moves the hostname, so nobody is logged out twice.
  const configured = getConfiguredBaseDomain();
  if (configured && (host === configured || host.endsWith(`.${configured}`))) {
    return `.${configured}`;
  }

  if (host.endsWith("ryzionos.com")) {
    return ".ryzionos.com";
  }

  const parts = host.split(".");
  if (parts.length > 2) {
    return "." + parts.slice(-2).join(".");
  }
  return undefined;
}

const cookieStorage = {
  getItem: (key: string) => {
    if (typeof document === "undefined") return null;
    const match = document.cookie.match(new RegExp("(^|;\\s*)" + key + "=([^;]*)"));
    return match ? decodeURIComponent(match[2]) : null;
  },
  setItem: (key: string, value: string) => {
    if (typeof document === "undefined") return;

    // Trim the session payload to keep it under 4KB (Google OAuth contains large metadata)
    let cookieValue = value;
    try {
      const session = JSON.parse(value);
      if (session && session.access_token) {
        if (session.user) {
          session.user = {
            id: session.user.id,
            email: session.user.email,
            role: session.user.role,
            user_metadata: {}, // Strip massive Google provider metadata
            app_metadata: session.user.app_metadata || {},
          };
        }
        cookieValue = JSON.stringify(session);
      }
    } catch (e) {
      // Fallback
    }

    const domain = getCookieDomain();
    const domainStr = domain ? `; domain=${domain}` : "";
    const secureFlag = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${key}=${encodeURIComponent(cookieValue)}; path=/; max-age=31536000${domainStr}; SameSite=Lax${secureFlag}`;
  },
  removeItem: (key: string) => {
    if (typeof document === "undefined") return;
    const domain = getCookieDomain();
    const domainStr = domain ? `; domain=${domain}` : "";
    const secureFlag = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${key}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT${domainStr}; SameSite=Lax${secureFlag}`;
  },
};

function createSupabaseClient() {
  const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
  const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    const missing = [
      ...(!SUPABASE_URL ? ["VITE_SUPABASE_URL"] : []),
      ...(!SUPABASE_ANON_KEY ? ["VITE_SUPABASE_ANON_KEY"] : []),
    ];
    const message = `Missing Supabase environment variable(s): ${missing.join(", ")}.`;
    console.error(`[Supabase] ${message}`);
    throw new Error(message);
  }

  return createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: {
      fetch: createSupabaseFetch(SUPABASE_ANON_KEY),
    },
    auth: {
      storage: cookieStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

// Eagerly instantiate to capture OAuth hash fragments before client routers boot
export const supabase = createSupabaseClient();
