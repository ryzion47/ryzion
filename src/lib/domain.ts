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
 * Checks if the host is a production domain (not local dev, staging, dev, test, or preview branches).
 */
export function isProductionDomain(host?: string): boolean {
  const hostname = getHostname(host).toLowerCase();
  
  // Local host check
  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.includes("localhost") ||
    hostname.endsWith(".local")
  ) {
    return false;
  }
  
  // Vercel preview domains check
  if (hostname.endsWith(".vercel.app")) {
    return false;
  }
  
  // Staging/Dev subdomains check (dev.*, test.*, testing.*)
  if (
    hostname.startsWith("dev.") ||
    hostname.startsWith("test.") ||
    hostname.startsWith("testing.")
  ) {
    return false;
  }
  
  // Check if it's our apex or a production subdomain of ryzion.site
  if (hostname === "ryzion.site" || hostname === "www.ryzion.site" || hostname.endsWith(".ryzion.site")) {
    return true;
  }
  
  return false;
}

// Subdomain Context Helpers
export const isMarketing = (host?: string) => detectDomainContext(getHostname(host)) === "marketing";
export const isLogin = (host?: string) => detectDomainContext(getHostname(host)) === "login";
export const isCRM = (host?: string) => detectDomainContext(getHostname(host)) === "app";
export const isStudio = (host?: string) => detectDomainContext(getHostname(host)) === "studio";
export const isClient = (host?: string) => detectDomainContext(getHostname(host)) === "client";
export const isInvitation = (host?: string) => detectDomainContext(getHostname(host)) === "invitation";
export const isEvent = (host?: string) => detectDomainContext(getHostname(host)) === "event";

/**
 * Returns the absolute URL for a given context and target environment.
 */
export function getDomainUrl(
  context: DomainContext,
  env?: "development" | "staging" | "production"
): string {
  const currentEnv =
    env ||
    (import.meta.env?.VITE_APP_ENV as any) ||
    process.env?.VITE_APP_ENV ||
    "development";

  if (currentEnv === "development") {
    const port = typeof window !== "undefined" ? window.location.port : "8080";
    const portSuffix = port ? `:${port}` : "";
    if (context === "marketing") return `http://localhost${portSuffix}`;
    return `http://${context}.localhost${portSuffix}`;
  }

  // Production and Staging URLs map to standard domain configuration
  switch (context) {
    case "login":
      return import.meta.env?.VITE_LOGIN_URL || "https://login.ryzion.site";
    case "app":
      return import.meta.env?.VITE_APP_URL || "https://app.ryzion.site";
    case "studio":
      return import.meta.env?.VITE_STUDIO_URL || "https://studio.ryzion.site";
    case "client":
      return import.meta.env?.VITE_CLIENT_URL || "https://client.ryzion.site";
    case "invitation":
      return import.meta.env?.VITE_INVITATION_URL || "https://invitation.ryzion.site";
    case "event":
      return import.meta.env?.VITE_EVENT_URL || "https://event.ryzion.site";
    case "api":
      return import.meta.env?.VITE_API_URL || "https://api.ryzion.site";
    case "docs":
      return import.meta.env?.VITE_DOCS_URL || "https://docs.ryzion.site";
    case "status":
      return import.meta.env?.VITE_STATUS_URL || "https://status.ryzion.site";
    case "cdn":
      return "https://cdn.ryzion.site";
    case "marketing":
    default:
      return "https://ryzion.site";
  }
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
      return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname.endsWith("ryzion.site");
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

  if (isProductionDomain(host)) {
    if (isSuperadmin) {
      window.location.href = "https://app.ryzion.site/app/admin";
    } else if (profile?.user_type === "STUDIO") {
      window.location.href = "https://studio.ryzion.site/app";
    } else if (profile?.user_type === "INVITATION") {
      const { data: orgs } = await supabase.from("organization_members").select("role").eq("user_id", uid);
      const isClientRole = (orgs ?? []).some((o: any) => o.role === "client");
      if (isClientRole) {
        window.location.href = "https://client.ryzion.site/invitations";
      } else {
        window.location.href = "https://invitation.ryzion.site/invitations";
      }
    } else {
      navigate({ to: "/app" });
    }
  } else {
    // Localhost or Vercel preview branch: route internally
    if (isSuperadmin) {
      navigate({ to: "/app/admin" });
    } else if (profile?.user_type === "INVITATION") {
      navigate({ to: "/invitations" });
    } else {
      navigate({ to: "/app" });
    }
  }
}
