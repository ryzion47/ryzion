// Runtime environment helper.
// Set VITE_APP_ENV in .env per project: "development" | "staging" | "production".

export type AppEnv = "development" | "staging" | "production";

/**
 * Resolve a raw VITE_APP_ENV string to an AppEnv, FAILING CLOSED to production.
 *
 * Pure and exported so the fail-closed rule is unit-tested directly, without the
 * import.meta/process indirection getAppEnv() needs.
 *
 * The old version defaulted the *other* way: anything it did not recognise — an
 * empty value, a typo, a trailing space — fell through to "development". That
 * default is the only thing gating the seed endpoints (seed-demo plants a
 * known-password superadmin), so a production deploy that forgot to set
 * VITE_APP_ENV, or mis-set it, silently ran in development mode with those
 * endpoints live. "development" is now an explicit allow-list; everything else,
 * including empty, resolves to production — the least-privileged mode.
 */
export function normalizeAppEnv(raw: string | null | undefined): AppEnv {
  const v = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (v === "development" || v === "dev" || v === "local") return "development";
  if (v === "staging" || v === "stage" || v === "test" || v === "qa") return "staging";
  // Fail closed: production, prod, live, unknown values, and unset all land here.
  return "production";
}

export function getAppEnv(): AppEnv {
  const raw =
    (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_APP_ENV) ||
    (typeof process !== "undefined" && process.env?.VITE_APP_ENV) ||
    "";
  return normalizeAppEnv(raw);
}

export const isProduction = () => getAppEnv() === "production";
export const isStaging = () => getAppEnv() === "staging";
export const isDevelopment = () => getAppEnv() === "development";

/**
 * Whether the destructive dev-seeding endpoints may run.
 *
 * Two INDEPENDENT gates, both required — a single misconfiguration must not open
 * a superadmin-seeding endpoint:
 *   1. the resolved environment is development (fails closed to production above), AND
 *   2. an explicit opt-in flag, ENABLE_DEV_SEEDING="true", is present.
 *
 * seed-demo.ts and seed-dev-admin.ts create accounts with credentials that are
 * either hardcoded in source or read from env; either way they are catastrophic
 * if reachable in a deployed environment. Requiring the explicit flag means that
 * even if VITE_APP_ENV is wrong and the app resolves to development in a place it
 * should not, seeding still stays off unless someone deliberately enabled it.
 */
export function computeDevSeedingAllowed(env: AppEnv, flag: string | null | undefined): boolean {
  return env === "development" && String(flag ?? "").toLowerCase() === "true";
}

export function isDevSeedingEnabled(): boolean {
  return computeDevSeedingAllowed(getAppEnv(), readViteVar("ENABLE_DEV_SEEDING"));
}

/** Reads a VITE_* var on either side of the SSR boundary. */
function readViteVar(name: string): string | undefined {
  // Ternaries, not `&&`: in the browser `process` is undefined, and the old
  // `typeof process !== "undefined" && …` short-circuited to `false`, which String()
  // turned into "false" — so every UNSET var read as the string "false" on the client
  // (e.g. the Google button sent client_id=false).
  const fromMeta =
    typeof import.meta !== "undefined" ? (import.meta as any).env?.[name] : undefined;
  const fromProcess = typeof process !== "undefined" ? process.env?.[name] : undefined;
  const raw = fromMeta ?? fromProcess;
  if (raw === undefined || raw === null || raw === "") return undefined;
  return String(raw);
}

/**
 * The domain this environment is served from — `dev.ryzionos.com`, `ryzionos.com`, and so on.
 *
 * Set `VITE_BASE_DOMAIN` per Vercel environment (branch-scoped for Preview, since dev and
 * test share that scope). Until every environment sets it, an unset value means "fall back
 * to the legacy hardcoded ladder in domain.ts", which is what keeps this refactor
 * behaviour-neutral while the domains run in parallel.
 *
 * Returns undefined rather than a default on purpose: the old `getBaseDomain()` silently
 * returned the legacy domain for any unrecognised host, which is precisely why a half-migrated
 * app looked healthy while emitting links to the old domain. Callers have to decide.
 */
export function getConfiguredBaseDomain(): string | undefined {
  return readViteVar("VITE_BASE_DOMAIN")?.toLowerCase();
}

/**
 * Whether this environment routes contexts onto subdomains (`app.`, `login.`, …) or serves
 * everything from one host on paths.
 *
 * Returns null when unset, meaning "no explicit answer" — domain.ts then derives it the old
 * way. Set it to "false" for any single-host environment.
 */
export function getSubdomainsEnabled(): boolean | null {
  const raw = readViteVar("VITE_ENABLE_SUBDOMAINS");
  if (raw === undefined) return null;
  return raw.toLowerCase() !== "false";
}

/**
 * Extra domains accepted as redirect targets beyond the configured base.
 *
 * Empty, and it should stay that way unless a domain is genuinely being run in
 * parallel. This existed to keep the previous domain accepted during the migration.
 * That domain is now retired — every host on it answers 308 to its ryzionos.com
 * counterpart — so a `redirectTo` pointing at it would bounce the user through a
 * dead hop, and leaving it whitelisted only widens the open-redirect surface that
 * `isRedirectAllowed` exists to narrow.
 */
export const LEGACY_BASE_DOMAINS = [] as const as readonly string[];

/**
 * The registrable domain, with any environment prefix stripped:
 * `dev.ryzionos.com` -> `ryzionos.com`.
 *
 * For things that belong to the company rather than the environment — the contact mailbox
 * being the one that matters. Deriving those straight from VITE_BASE_DOMAIN produces
 * `hello@dev.ryzionos.com`, an address nobody reads, on the paywall of a customer who is
 * actively trying to pay.
 *
 * The unconfigured fallback is the *current* domain, not the legacy one. It used to be
 * the legacy domain, which meant a missing VITE_BASE_DOMAIN silently advertised a mailbox
 * on a retired host in the footer and on the trial paywall. That domain now only 308s
 * to ryzionos.com, and a redirect does nothing for email — mail to that address depends
 * on MX records for a domain being retired. Wrong-but-reachable beats wrong-and-bouncing.
 */
export function getRootDomain(): string {
  const base = getConfiguredBaseDomain() ?? "ryzionos.com";
  const parts = base.split(".");
  return parts.length > 2 ? parts.slice(-2).join(".") : base;
}

/**
 * The one mailbox that exists. Sales, support, privacy, security and legal all
 * land here, so everything customer-facing points at the same place rather than
 * inventing role addresses (`privacy@`, `security@`) that nobody receives — a
 * policy naming an unmonitored address is worse than one naming a real inbox.
 *
 * Built on getRootDomain() so it stays `hello@ryzionos.com` on dev, rather than
 * `hello@dev.ryzionos.com`.
 */
export function getContactEmail(): string {
  return `hello@${getRootDomain()}`;
}

/**
 * Whether to offer "Sign in with Google" on the auth screens.
 *
 * The button uses Google Identity Services + signInWithIdToken (see
 * google-sign-in-button.tsx), so Google's popup runs on our own origin and shows
 * "Ryzion OS" — never the <project-ref>.supabase.co host the old redirect flow exposed.
 *
 * Turn on per environment with VITE_ENABLE_GOOGLE_AUTH="true". Prerequisites: the
 * environment's origin is an Authorized JavaScript origin on the Google OAuth client,
 * and that Supabase project lists the client ID under Auth → Providers → Google →
 * Authorized Client IDs. Accounts don't fork: Supabase links a Google identity to the
 * existing user when the email matches AND that email is already confirmed — so keep
 * "Confirm email" enabled in Supabase Auth.
 */
export function isGoogleAuthEnabled(): boolean {
  return readViteVar("VITE_ENABLE_GOOGLE_AUTH")?.toLowerCase() === "true";
}

/**
 * Google OAuth web client ID for the Sign in with Google button. Public by design (it is in
 * every page that renders the button). One client ("Ryzion OS - Production", GCP project
 * ryzion-crm) serves every environment; VITE_GOOGLE_CLIENT_ID overrides it if an env ever
 * gets its own client.
 */
const DEFAULT_GOOGLE_CLIENT_ID =
  "428439823638-b21uvu203rgm50frk3ffn8keal3ir4es.apps.googleusercontent.com";

export function getGoogleClientId(): string {
  return readViteVar("VITE_GOOGLE_CLIENT_ID") || DEFAULT_GOOGLE_CLIENT_ID;
}

/**
 * Coming-soon / waitlist gate for the PUBLIC marketing site.
 *
 * When VITE_COMING_SOON="true", the bare marketing landing at `/` renders the Ryzion Waitlist
 * page instead of the full site — so production can collect early-access signups before launch
 * while the real app keeps shipping to develop/dev. Off everywhere by default; turn it on for the
 * prod Vercel project, then flip it off (one env var) on launch day. Published portfolio hosts
 * (`<slug>.ryzionos.com`, custom domains) and the app/login subdomains are unaffected.
 */
export function isComingSoon(): boolean {
  return readViteVar("VITE_COMING_SOON")?.toLowerCase() === "true";
}

// Validate Supabase environment variables on startup.
// We check window presence so this only logs on the client side, avoiding double execution.
if (typeof window !== "undefined") {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (supabaseUrl) {
    if (import.meta.env.DEV) console.log("✓ Supabase URL loaded");
  } else {
    console.error(
      "✗ Supabase URL is missing (VITE_SUPABASE_URL is not set). Please check your environment variables.",
    );
  }

  if (supabaseAnonKey) {
    if (import.meta.env.DEV) console.log("✓ Supabase key loaded");
  } else {
    console.error(
      "✗ Supabase key is missing (VITE_SUPABASE_ANON_KEY is not set). Please check your environment variables.",
    );
  }
}
