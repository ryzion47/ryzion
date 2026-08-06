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
  return "ryzion.site";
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
 * Resolves the base domain name (e.g., dev.ryzion.site, test.ryzion.site, or ryzion.site) for multi-environment subdomains.
 */
export function getBaseDomain(host?: string): string {
  const h = getHostname(host).toLowerCase();

  if (h === "localhost" || h === "127.0.0.1" || h.includes("localhost") || h.endsWith(".local")) {
    return "localhost";
  }

  if (h.endsWith(".vercel.app")) {
    return h;
  }

  if (h.endsWith("ryzion.site")) {
    if (h.endsWith("dev.ryzion.site")) return "dev.ryzion.site";
    if (h.endsWith("test.ryzion.site")) return "test.ryzion.site";
    if (h.endsWith("testing.ryzion.site")) return "testing.ryzion.site";
    return "ryzion.site";
  }

  return "ryzion.site";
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

  if (typeof process !== "undefined" && process.env.VITE_ENABLE_SUBDOMAINS === "false") {
    return false;
  }
  if (
    typeof window !== "undefined" &&
    (window as any).__ENV__?.VITE_ENABLE_SUBDOMAINS === "false"
  ) {
    return false;
  }

  // If on dev/staging environment, only enforce subdomains if we are already visiting a subdomain host (e.g. login.dev.ryzion.site)
  if (
    h.endsWith("dev.ryzion.site") ||
    h.endsWith("test.ryzion.site") ||
    h.endsWith("testing.ryzion.site")
  ) {
    const parts = h.split(".");
    return parts.length > 3; // e.g. dev.ryzion.site is length 3, login.dev.ryzion.site is length 4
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

  // 3. Staging & Production domains (e.g. dev.ryzion.site, test.ryzion.site, testing.ryzion.site, ryzion.site)
  if (base === "ryzion.site") {
    if (context === "marketing") return "https://ryzion.site";
    return `https://${context}.ryzion.site`;
  }

  // Staging environments (e.g. dev.ryzion.site, test.ryzion.site, testing.ryzion.site)
  if (context === "marketing") return `https://${base}`;
  return `https://${context}.${base}`;
}

/**
 * Centrally manages role-based redirects after login, signup, or password reset.
 */
export async function performRoleBasedRedirect(uid: string, navigate: any) {
  const { supabase } = await import("../integrations/supabase/client");

  // 1. Check for custom redirectTo parameter first
  let redirectTo = "";
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    redirectTo = params.get("redirectTo") || "";
  }

  const isValidRedirect = (url: string) => {
    if (!url) return false;
    if (url.startsWith("/")) return true;
    try {
      const parsed = new URL(url);
      return (
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname.endsWith("ryzion.site")
      );
    } catch {
      return false;
    }
  };

  if (redirectTo && isValidRedirect(redirectTo)) {
    if (typeof window !== "undefined") {
      window.location.href = redirectTo;
      return;
    }
  }

  // 2. Fallback to default subdomain routing based on profile and roles
  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase.from("profiles").select("user_type").eq("id", uid).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", uid),
  ]);

  const isSuperadmin = (roles ?? []).some((r: any) => r.role === "superadmin");

  const host = typeof window !== "undefined" ? window.location.hostname : "ryzion.site";

  if (shouldUseSubdomains(host)) {
    const getTargetUrl = (context: DomainContext, path: string) => {
      return getDomainUrl(context, host) + path;
    };

    if (isSuperadmin) {
      window.location.href = getTargetUrl("app", "/app/admin");
    } else if (profile?.user_type === "STUDIO") {
      window.location.href = getTargetUrl("studio", "/app");
    } else if (profile?.user_type === "INVITATION") {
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
    } else {
      window.location.href = getTargetUrl("app", "/app");
    }
  } else {
    // Vercel preview branch or staging single domain mode: route internally
    if (isSuperadmin) {
      navigate({ to: "/app/admin" });
    } else if (profile?.user_type === "INVITATION") {
      navigate({ to: "/invitations" });
    } else {
      navigate({ to: "/app" });
    }
  }
}
