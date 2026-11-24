import {
  getConfiguredBaseDomain,
  getRootDomain,
  getSubdomainsEnabled,
  LEGACY_BASE_DOMAINS,
} from "./env";
import { RESERVED_PORTFOLIO_SLUGS } from "./portfolio-slug";

/**
 * The domain the app falls back to when nothing is configured.
 *
 * This is the pre-migration value and exists only so an unconfigured environment keeps
 * behaving exactly as it did before `VITE_BASE_DOMAIN` was introduced. Once every
 * environment sets that variable, this constant and the `legacy*` helpers below can go.
 */
const LEGACY_DEFAULT_BASE = "ryzionos.com";

export type DomainContext =
  | "marketing"
  | "login"
  | "app"
  | "studio"
  | "client"
  | "invitation"
  | "event"
  | "api"
  | "docs"
  | "status"
  | "cdn";

/**
 * Retrieves the current hostname.
 */
export function getHostname(hostFromContext?: string): string {
  if (hostFromContext) return hostFromContext;
  if (typeof window !== "undefined") {
    return window.location.hostname;
  }
  // SSR with no request host: the configured domain is the best available answer.
  return getConfiguredBaseDomain() ?? LEGACY_DEFAULT_BASE;
}

/**
 * Resolves the DomainContext based on the hostname.
 * Works seamlessly with local developer subdomains (e.g., app.localhost).
 */
export function detectDomainContext(host: string): DomainContext {
  const h = host.toLowerCase();

  if (h.startsWith("login.")) return "login";
  if (h.startsWith("app.")) return "app";
  if (h.startsWith("studio.")) return "studio";
  if (h.startsWith("client.")) return "client";
  if (h.startsWith("invitation.")) return "invitation";
  if (h.startsWith("event.")) return "event";
  if (h.startsWith("api.")) return "api";
  if (h.startsWith("docs.")) return "docs";
  if (h.startsWith("status.")) return "status";
  if (h.startsWith("cdn.")) return "cdn";

  return "marketing";
}

/**
 * Resolves the base domain name (e.g., dev.ryzionos.com, test.ryzionos.com, or ryzionos.com) for multi-environment subdomains.
 */
export function getBaseDomain(host?: string): string {
  const h = getHostname(host).toLowerCase();

  if (h === "localhost" || h === "127.0.0.1" || h.includes("localhost") || h.endsWith(".local")) {
    return "localhost";
  }

  if (h.endsWith(".vercel.app")) {
    return h;
  }

  // Configured environments are authoritative about their own domain. This is what makes
  // the app renameable: point VITE_BASE_DOMAIN at the new domain and every generated link
  // follows, with no per-file edits.
  const configured = getConfiguredBaseDomain();
  if (configured) return configured;

  return legacyBaseDomain(h);
}

/**
 * The pre-`VITE_BASE_DOMAIN` behaviour, kept verbatim so an unconfigured environment is
 * unchanged by the refactor. Delete once every environment sets the variable.
 *
 * Note this is where the old silent fallback lived: any unrecognised host resolved to
 * `ryzionos.com`, so a half-migrated app emitted old-domain links while looking healthy.
 * It still does that, but only when nothing is configured, and now it says so.
 */
function legacyBaseDomain(h: string): string {
  if (h.endsWith("ryzionos.com")) {
    if (h.endsWith("dev.ryzionos.com")) return "dev.ryzionos.com";
    if (h.endsWith("test.ryzionos.com")) return "test.ryzionos.com";
    if (h.endsWith("testing.ryzionos.com")) return "testing.ryzionos.com";
    return "ryzionos.com";
  }

  warnUnconfiguredHost(h);
  return LEGACY_DEFAULT_BASE;
}

let warnedHost = "";
function warnUnconfiguredHost(h: string) {
  if (warnedHost === h) return;
  warnedHost = h;
  console.warn(
    `[domain] Host "${h}" is not recognised and VITE_BASE_DOMAIN is not set, so links will ` +
      `be generated against "${LEGACY_DEFAULT_BASE}". Set VITE_BASE_DOMAIN for this environment.`,
  );
}

/**
 * Checks if the current host environment supports wildcard subdomains (all domains except Vercel preview branches).
 */
export function isSubdomainEnvironment(host?: string): boolean {
  const h = getHostname(host).toLowerCase();
  return !h.endsWith(".vercel.app");
}

/**
 * Centrally determines whether the application should enforce subdomain routing in the active host context.
 * Bypasses redirects on localhost, vercel.app, and staging domains that aren't configured with wildcards.
 */
export function shouldUseSubdomains(host?: string): boolean {
  const h = getHostname(host).toLowerCase();

  if (h.includes("localhost") || h.endsWith(".vercel.app") || h.endsWith(".emergentagent.com")) {
    return false;
  }

  // This used to read `process.env.VITE_ENABLE_SUBDOMAINS` (not substituted into a Vite
  // client bundle) and `window.__ENV__` (never written anywhere in the repo), so the switch
  // only ever worked during SSR. It now reads import.meta.env on both sides.
  const configured = getSubdomainsEnabled();
  if (configured !== null) return configured;

  // If on dev/staging environment, only enforce subdomains if we are already visiting a subdomain host (e.g. login.dev.ryzionos.com)
  if (
    h.endsWith("dev.ryzionos.com") ||
    h.endsWith("test.ryzionos.com") ||
    h.endsWith("testing.ryzionos.com")
  ) {
    const parts = h.split(".");
    return parts.length > 3; // e.g. dev.ryzionos.com is length 3, login.dev.ryzionos.com is length 4
  }

  return true;
}

// Subdomain Context Helpers
export const isMarketing = (host?: string) =>
  detectDomainContext(getHostname(host)) === "marketing";
export const isLogin = (host?: string) => detectDomainContext(getHostname(host)) === "login";
export const isCRM = (host?: string) => detectDomainContext(getHostname(host)) === "app";
export const isStudio = (host?: string) => detectDomainContext(getHostname(host)) === "studio";
export const isClient = (host?: string) => detectDomainContext(getHostname(host)) === "client";
export const isInvitation = (host?: string) =>
  detectDomainContext(getHostname(host)) === "invitation";
export const isEvent = (host?: string) => detectDomainContext(getHostname(host)) === "event";

/**
 * Returns the absolute URL for a given context and target environment, resolved dynamically based on active domain.
 */
export function getDomainUrl(context: DomainContext, currentHost?: string): string {
  const host = getHostname(currentHost);
  const base = getBaseDomain(host);

  // If subdomains are disabled in this environment (e.g. single domain staging test), route to the current base domain
  if (!shouldUseSubdomains(host)) {
    const port = typeof window !== "undefined" ? window.location.port : "";
    const portSuffix = port ? `:${port}` : "";
    const protocol = base === "localhost" ? "http" : "https";
    return `${protocol}://${base}${portSuffix}`;
  }

  // 1. Localhost
  if (base === "localhost") {
    const port = typeof window !== "undefined" ? window.location.port : "8080";
    const portSuffix = port ? `:${port}` : "";
    if (context === "marketing") return `http://localhost${portSuffix}`;
    return `http://${context}.localhost${portSuffix}`;
  }

  // 2. Vercel deployment preview domain
  if (base.endsWith(".vercel.app")) {
    return `https://${base}`;
  }

  // 3. Every real domain — production, staging and dev alike. There used to be a separate
  //    `base === "ryzionos.com"` branch here, but it expanded to exactly these two lines.
  if (context === "marketing") return `https://${base}`;
  return `https://${context}.${base}`;
}

/**
 * The public address of an invitation website: invitation.<domain>/<slug> where subdomains are on
 * (production), the current base domain otherwise (dev/staging, localhost). `label` is the same
 * address without the scheme, for showing to people.
 */
export function invitationSiteUrl(
  slug: string,
  currentHost?: string,
): { href: string; label: string } {
  const href = `${getDomainUrl("invitation", currentHost)}/${slug}`;
  return { href, label: href.replace(/^https?:\/\//, "") };
}

/**
 * Open-redirect allowlist for the `?redirectTo=` parameter.
 *
 * The allowlist falls back to the registrable domain rather than to nothing. An empty
 * list rejects every absolute URL, which does not fail loudly — it drops the user on the
 * default route after login with no message, and looks like a routing bug rather than a
 * config one. LEGACY_BASE_DOMAINS is empty now that the previous domain is retired, so
 * without this fallback an unconfigured environment would allow no external host at all.
 *
 * The suffix test is dot-anchored. The previous implementation used a bare
 * `hostname.endsWith("ryzionos.com")`, which also accepts `evil-ryzionos.com` — an
 * attacker-registrable domain, and an open redirect out of the login flow.
 */
export function isRedirectAllowed(url: string): boolean {
  if (!url) return false;
  if (url.startsWith("/")) return true;
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === "localhost" || hostname === "127.0.0.1") return true;

    const allowed = [getConfiguredBaseDomain() ?? getRootDomain(), ...LEGACY_BASE_DOMAINS].filter(
      Boolean,
    ) as string[];
    return allowed.some((d) => hostname === d || hostname.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

/**
 * Centrally manages role-based redirects after login, signup, or password reset.
 */

/**
 * Whether an INVITATION user is a photography studio's client, who belongs in the studio's photo
 * portal rather than the invitation-website product.
 *
 * The workspace must be a real studio. Every self-serve invitation customer also gets their own
 * workspace (company_type "invitation") in which they are a "client", and business_type defaults
 * to "photography" — so without the company_type check every invitation customer was sent to the
 * studio Client Portal ("Add an upcoming wedding in CRM…") after signing in.
 */
export function isPhotographyStudioClient(ws: {
  isClientRole: boolean;
  businessType?: string | null;
  companyType?: string | null;
}): boolean {
  return (
    ws.isClientRole &&
    (ws.businessType ?? "").toLowerCase() === "photography" &&
    (ws.companyType ?? "").toLowerCase() !== "invitation"
  );
}

export async function performRoleBasedRedirect(
  uid: string,
  navigate: any,
  /** Signup intent (plan/billing/storage/studio) to carry when it isn't in the current URL. */
  carry?: Partial<Record<"plan" | "billing" | "storage" | "studio", string>>,
) {
  const { supabase } = await import("../integrations/supabase/client");

  // 1. Check for custom redirectTo parameter first
  let redirectTo = "";
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    redirectTo = params.get("redirectTo") || "";
  }

  const isValidRedirect = isRedirectAllowed;

  if (redirectTo && isValidRedirect(redirectTo)) {
    if (typeof window !== "undefined") {
      window.location.href = redirectTo;
      return;
    }
  }

  // 2. Fallback to default subdomain routing based on profile and roles
  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase
      .from("profiles")
      .select("user_type, current_organization_id")
      .eq("id", uid)
      .maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", uid),
  ]);

  const isSuperadmin = (roles ?? []).some((r: any) => r.role === "superadmin");

  // A converted CRM client is created as user_type INVITATION so it lands in the couple's
  // wedding-site product. For a PHOTOGRAPHY studio the deliverable is the delivered gallery,
  // not a website, so send that studio's clients to their photo portal instead. Other
  // verticals (planners, venues, …) keep the invitation product.
  let photographyClientHome: string | null = null;
  if (profile?.user_type === "INVITATION" && profile.current_organization_id) {
    const [{ data: orgMembers }, { data: org }] = await Promise.all([
      supabase.from("organization_members").select("role").eq("user_id", uid),
      supabase
        .from("organizations")
        .select("business_type, company_type")
        .eq("id", profile.current_organization_id)
        .maybeSingle(),
    ]);
    const members = (orgMembers ?? []) as Array<{ role: string | null }>;
    const o = org as { business_type?: string | null; company_type?: string | null } | null;
    if (
      isPhotographyStudioClient({
        isClientRole: members.some((m) => m.role === "client"),
        businessType: o?.business_type,
        companyType: o?.company_type,
      })
    ) {
      photographyClientHome = "/app/client-portal";
    }
  }

  const host = typeof window !== "undefined" ? window.location.hostname : "ryzionos.com";

  // Carry the signup intent across the hop.
  //
  // Google signup stashes the chosen plan in sessionStorage (and passes it as `carry`), but
  // this function then sends the user to a DIFFERENT ORIGIN (login.<domain> -> app.<domain>), and sessionStorage is
  // per-origin, so the plan was silently lost and a paid signup landed on FREE without ever
  // being charged. welcome.tsx already prefers ?plan= over sessionStorage; it was simply
  // never populated. Only these four keys travel, and only onto our own generated hosts.
  const carriedParams = (() => {
    if (typeof window === "undefined") return "";
    const src = new URLSearchParams(window.location.search);
    const out = new URLSearchParams();
    for (const key of ["plan", "billing", "storage", "studio"] as const) {
      const v = carry?.[key] || src.get(key);
      if (v) out.set(key, v);
    }
    const s = out.toString();
    return s ? `?${s}` : "";
  })();

  if (shouldUseSubdomains(host)) {
    const getTargetUrl = (context: DomainContext, path: string) => {
      return getDomainUrl(context, host) + path + carriedParams;
    };

    if (isSuperadmin) {
      window.location.href = getTargetUrl("app", "/app/admin");
    } else if (profile?.user_type === "STUDIO") {
      window.location.href = getTargetUrl("studio", "/app");
    } else if (profile?.user_type === "INVITATION") {
      if (photographyClientHome) {
        window.location.href = getTargetUrl("app", photographyClientHome);
      } else {
        const { data: orgs } = await supabase
          .from("organization_members")
          .select("role")
          .eq("user_id", uid);
        const isClientRole = (orgs ?? []).some((o: any) => o.role === "client");
        if (isClientRole) {
          window.location.href = getTargetUrl("client", "/invitations");
        } else {
          window.location.href = getTargetUrl("invitation", "/invitations");
        }
      }
    } else {
      window.location.href = getTargetUrl("app", "/app");
    }
  } else {
    // Vercel preview branch or staging single domain mode: route internally
    if (isSuperadmin) {
      navigate({ to: "/app/admin" });
    } else if (profile?.user_type === "INVITATION") {
      navigate({ to: photographyClientHome || "/invitations" });
    } else {
      navigate({ to: "/app" });
    }
  }
}

/**
 * Resolve a request host to a portfolio target, or null when it is a normal app/marketing host.
 *
 * `<slug>.ryzionos.com` (and the per-env `<slug>.dev.ryzionos.com` etc, plus `<slug>.localhost`
 * for local testing) → a subdomain slug, unless the label is a reserved/system subdomain (app,
 * api, dev, www, …). Any other real domain (a studio's own, e.g. `studio.com`) → a custom
 * domain. The bare env domains and Vercel preview hosts are never portfolios.
 *
 * Pure and host-only so it is unit-tested and safe to call in a route loader on both sides.
 */
export function portfolioTargetFromHost(
  host: string | null | undefined,
): { kind: "subdomain"; slug: string } | { kind: "custom"; domain: string } | null {
  const h = String(host ?? "")
    .toLowerCase()
    .split(":")[0]
    .trim();
  if (!h) return null;

  // Local dev: <slug>.localhost
  if (h === "localhost") return null;
  if (h.endsWith(".localhost")) {
    const label = h.slice(0, h.length - ".localhost".length);
    if (!label || label.includes(".") || RESERVED_PORTFOLIO_SLUGS.has(label)) return null;
    return { kind: "subdomain", slug: label };
  }

  // ryzionos.com family — most specific env bases first so `x.dev.ryzionos.com` → `x`, not `x.dev`.
  const bases = ["dev.ryzionos.com", "test.ryzionos.com", "testing.ryzionos.com", "ryzionos.com"];
  for (const base of bases) {
    if (h === base) return null; // bare env domain = marketing/app root, not a portfolio
    if (h.endsWith("." + base)) {
      const label = h.slice(0, h.length - ("." + base).length);
      if (!label || label.includes(".") || RESERVED_PORTFOLIO_SLUGS.has(label)) return null;
      return { kind: "subdomain", slug: label };
    }
  }

  // Vercel preview branches are never portfolios.
  if (h.endsWith(".vercel.app")) return null;

  // Anything else that looks like a real domain is a candidate custom domain.
  if (h.includes(".")) return { kind: "custom", domain: h };
  return null;
}
