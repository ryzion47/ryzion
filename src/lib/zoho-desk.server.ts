/**
 * Server-side Zoho Desk ticket creation, over its REST API so we pull in no SDK.
 *
 * Why this exists: today support is one shared mailbox (hello@). This lets a signed-in user file a
 * support ticket from inside the app — the ticket lands in Zoho Desk with their email, name and plan
 * attached, so we get a real queue (status, assignment, history, SLAs) instead of loose email.
 *
 * Best-effort but NOT silent: unlike marketing sync, a failed support ticket matters to the user, so
 * callers surface a fallback ("email us at hello@") on { ok:false }. We still never throw — a Desk
 * outage must not 500 the support form.
 *
 * Setup (one-time, done by the operator, not in code):
 *   1. Create a Zoho Desk portal + department; verify ryzionos.com as a support address if desired.
 *   2. Zoho API console (https://api-console.zoho.com, or .in for the India DC) → Self Client with
 *      scopes `Desk.tickets.CREATE,Desk.contacts.CREATE` → generate a refresh token.
 *   3. Copy the Org ID (Desk → Setup → Developer Space → API, or the `orgId` in Desk URLs) and the
 *      Department ID (Desk → Setup → Departments).
 *   4. Set on each Vercel env that should file tickets:
 *        ZOHO_DESK_CLIENT_ID / ZOHO_DESK_CLIENT_SECRET / ZOHO_DESK_REFRESH_TOKEN
 *        ZOHO_DESK_ORG_ID / ZOHO_DESK_DEPARTMENT_ID
 *      India-DC accounts must also set the data-center domains (defaults are the global .com):
 *        ZOHO_ACCOUNTS_URL=https://accounts.zoho.in
 *        ZOHO_DESK_API_URL=https://desk.zoho.in
 */

const ACCOUNTS_URL = process.env.ZOHO_ACCOUNTS_URL || "https://accounts.zoho.com";
const DESK_API_URL = process.env.ZOHO_DESK_API_URL || "https://desk.zoho.com";

type DeskConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  orgId: string;
  departmentId: string;
};

export type SupportTicketInput = {
  subject: string;
  description: string;
  email: string;
  name?: string;
  /** Free-text context we attach to the description, e.g. plan, userId, app URL. */
  context?: Record<string, string>;
};

/** Returns the full config only when every required var is present; otherwise null (unconfigured). */
function readConfig(): DeskConfig | null {
  const clientId = process.env.ZOHO_DESK_CLIENT_ID;
  const clientSecret = process.env.ZOHO_DESK_CLIENT_SECRET;
  const refreshToken = process.env.ZOHO_DESK_REFRESH_TOKEN;
  const orgId = process.env.ZOHO_DESK_ORG_ID;
  const departmentId = process.env.ZOHO_DESK_DEPARTMENT_ID;
  if (!clientId || !clientSecret || !refreshToken || !orgId || !departmentId) return null;
  return { clientId, clientSecret, refreshToken, orgId, departmentId };
}

/** Zoho's OAuth bearer header scheme (not the usual `Bearer`). */
export function zohoOAuthHeader(accessToken: string): string {
  return `Zoho-oauthtoken ${accessToken}`;
}

/**
 * Builds the ticket body Desk expects. The requester's context (plan, userId, etc.) is appended to
 * the description as a readable block, since those aren't first-class ticket fields without custom
 * field setup. `contact.lastName` is required by Desk, so we fall back to the email's local part.
 */
export function buildTicketBody(cfg: DeskConfig, input: SupportTicketInput) {
  const lastName = (input.name || input.email.split("@")[0] || "User").slice(0, 80);
  const contextLines = Object.entries(input.context ?? {})
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  const description = contextLines
    ? `${input.description}\n\n---\n${contextLines}`
    : input.description;
  return {
    subject: input.subject,
    description,
    departmentId: cfg.departmentId,
    channel: "Web",
    contact: { lastName, email: input.email },
  };
}

// Access tokens live ~1h; cache in module scope and refresh a minute early to avoid clock skew.
let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(cfg: DeskConfig): Promise<string | null> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value;

  const params = new URLSearchParams({
    refresh_token: cfg.refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: "refresh_token",
  });

  try {
    const res = await fetch(`${ACCOUNTS_URL}/oauth/v2/token?${params.toString()}`, {
      method: "POST",
    });
    const body = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
    };
    if (!res.ok || !body.access_token) {
      console.error(
        `[zoho-desk] token refresh failed (${res.status}): ${body.error ?? "no access_token"}`,
      );
      return null;
    }
    const ttlMs = Math.max(0, (body.expires_in ?? 3600) - 60) * 1000;
    cachedToken = { value: body.access_token, expiresAt: Date.now() + ttlMs };
    return body.access_token;
  } catch (err) {
    console.error("[zoho-desk] token refresh threw:", err);
    return null;
  }
}

/**
 * Create a support ticket. Returns the Desk ticket number on success so the UI can show it.
 * Best-effort: { ok:false } on any failure (unconfigured, auth, or API error) — never throws.
 */
export async function createTicket(
  input: SupportTicketInput,
): Promise<{ ok: boolean; ticketNumber?: string }> {
  const cfg = readConfig();
  if (!cfg) {
    console.warn(`[zoho-desk] not configured — skipping ticket for ${input.email}`);
    return { ok: false };
  }

  const token = await getAccessToken(cfg);
  if (!token) return { ok: false };

  try {
    const res = await fetch(`${DESK_API_URL}/api/v1/tickets`, {
      method: "POST",
      headers: {
        Authorization: zohoOAuthHeader(token),
        orgId: cfg.orgId,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(buildTicketBody(cfg, input)),
    });
    const body = (await res.json().catch(() => ({}))) as {
      ticketNumber?: string;
      message?: string;
      errorCode?: string;
    };
    if (!res.ok || !body.ticketNumber) {
      console.error(
        `[zoho-desk] createTicket failed for ${input.email} (${res.status}): ${
          body.errorCode ?? body.message ?? "unknown"
        }`,
      );
      return { ok: false };
    }
    return { ok: true, ticketNumber: body.ticketNumber };
  } catch (err) {
    console.error(`[zoho-desk] createTicket threw for ${input.email}:`, err);
    return { ok: false };
  }
}

/** Test seam: drop the cached access token so the next call re-refreshes. */
export function __resetTokenCacheForTests(): void {
  cachedToken = null;
}
