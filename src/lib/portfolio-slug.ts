/**
 * Portfolio subdomain slug — the `businessname` in `businessname.ryzionos.com`.
 *
 * A slug becomes a public subdomain, so the rules are stricter than a display name: it has to
 * be a valid DNS label AND not collide with a system host. All the logic is here so it is
 * unit-tested in isolation and shared by the client (live availability field) and the server
 * (the authoritative check before it is saved).
 */

/** DNS label limits. 63 is the hard DNS maximum; 30 keeps subdomains readable. */
export const PORTFOLIO_SLUG_MIN = 3;
export const PORTFOLIO_SLUG_MAX = 30;

/**
 * Hosts that must never be claimable as a portfolio, because they are (or could become) real
 * subdomains of the app, or are the kind of name a phisher would want. Checked case-folded.
 */
export const RESERVED_PORTFOLIO_SLUGS: ReadonlySet<string> = new Set([
  // Environments / app surfaces
  "app",
  "api",
  "www",
  "admin",
  "dev",
  "test",
  "testing",
  "staging",
  "stage",
  "prod",
  "production",
  "portal",
  "client",
  "clients",
  "studio",
  "dashboard",
  // Auth / account
  "signup",
  "signin",
  "login",
  "logout",
  "auth",
  "account",
  "accounts",
  "verify",
  "reset",
  "password",
  // Marketing / content
  "pricing",
  "help",
  "support",
  "status",
  "blog",
  "docs",
  "doc",
  "about",
  "contact",
  "home",
  "pricing",
  "terms",
  "privacy",
  "legal",
  // Infra
  "cdn",
  "cdn-dev",
  "static",
  "assets",
  "media",
  "img",
  "images",
  "video",
  "mail",
  "smtp",
  "imap",
  "ftp",
  "ns",
  "ns1",
  "ns2",
  "dns",
  "mx",
  "vpn",
  "proxy",
  "gateway",
  // Brand
  "ryzion",
  "ryzionos",
  "ryzionoss",
  "official",
  "team",
  "billing",
  "invoice",
  "invoices",
  "pay",
  "payment",
  "payments",
  "webhook",
  "webhooks",
  "r", // /r/:code referral redirect path — keep the subdomain free too
]);

/**
 * Coerce arbitrary input toward a valid slug: lowercase, spaces/underscores → hyphens, drop
 * anything that isn't [a-z0-9-], collapse repeated hyphens, trim leading/trailing hyphens.
 * Does NOT enforce length or reserved words — that is `validatePortfolioSlug`'s job. Use this
 * to power a "live" field and to seed a suggestion from a business name.
 */
export function normalizePortfolioSlug(input: string | null | undefined): string {
  return String(input ?? "")
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type SlugRejection = "too_short" | "too_long" | "invalid_chars" | "bad_edges" | "reserved";

/**
 * Whether a slug is a legal, non-reserved portfolio subdomain. Returns the first failing
 * reason so the UI can explain it. The input is normalized first, and callers should store the
 * normalized form (so `Anjali Photo` and `anjali-photo` resolve to one canonical slug).
 */
export function validatePortfolioSlug(
  raw: string | null | undefined,
): { ok: true; slug: string } | { ok: false; reason: SlugRejection; slug: string } {
  const slug = normalizePortfolioSlug(raw);

  if (slug.length < PORTFOLIO_SLUG_MIN) return { ok: false, reason: "too_short", slug };
  if (slug.length > PORTFOLIO_SLUG_MAX) return { ok: false, reason: "too_long", slug };
  // Belt-and-suspenders: normalize already guarantees this, but the check documents the rule
  // and protects a caller that skipped normalization.
  if (!/^[a-z0-9-]+$/.test(slug)) return { ok: false, reason: "invalid_chars", slug };
  if (slug.startsWith("-") || slug.endsWith("-")) return { ok: false, reason: "bad_edges", slug };
  if (RESERVED_PORTFOLIO_SLUGS.has(slug)) return { ok: false, reason: "reserved", slug };

  return { ok: true, slug };
}

/** Human-readable reason for a rejected slug, for the availability field. */
export function slugRejectionText(reason: SlugRejection): string {
  switch (reason) {
    case "too_short":
      return `Too short — at least ${PORTFOLIO_SLUG_MIN} characters.`;
    case "too_long":
      return `Too long — at most ${PORTFOLIO_SLUG_MAX} characters.`;
    case "invalid_chars":
      return "Use only lowercase letters, numbers and hyphens.";
    case "bad_edges":
      return "Cannot start or end with a hyphen.";
    case "reserved":
      return "That name is reserved. Try another.";
  }
}

/** Seed a slug candidate from a studio/business name (for the editor's default). */
export function suggestPortfolioSlug(businessName: string | null | undefined): string {
  const s = normalizePortfolioSlug(businessName).slice(0, PORTFOLIO_SLUG_MAX);
  return s.length >= PORTFOLIO_SLUG_MIN ? s : "";
}
