/**
 * Server-side Zoho Campaigns sync (marketing audience), over its REST API so we pull in no SDK.
 *
 * Why this exists: marketing/list email (onboarding drips, launch & feature announcements,
 * newsletter) must NOT go through ZeptoMail — bulk sends there would hurt the deliverability of our
 * transactional mail (OTP, receipts). We keep the marketing audience in Zoho Campaigns and send from
 * there. This module's only job is to push a contact into a Campaigns mailing list; campaigns
 * themselves are composed and sent in the Campaigns dashboard.
 *
 * Everything here is best-effort: if unconfigured (local dev) or a call fails, we log and return
 * { ok:false } — never throw. A caller can sync a contact without risking the primary action.
 *
 * Setup (one-time, done by the operator, not in code):
 *   1. Zoho API console (https://api-console.zoho.com — the global/.com DC, same as Desk/ZeptoMail).
 *      Zoho allows only ONE self-client per account, so reuse the existing (Desk) self-client:
 *      Generate Code with scope `ZohoCampaigns.contact.ALL` → refresh token. The CLIENT_ID and
 *      CLIENT_SECRET below are therefore the SAME values as the Desk ones; only this refresh token
 *      (Campaigns-scoped) and the list key differ. One self-client holds multiple refresh tokens, so
 *      this does not disturb Desk's token.
 *   2. Campaigns → Contacts → Mailing Lists → create a "Customers" list → copy its List Key.
 *      Set the list to SINGLE opt-in so it does not send its own confirmation email (we already
 *      send a welcome via ZeptoMail).
 *   3. Set on each Vercel env that should sync:
 *        ZOHO_CAMPAIGNS_CLIENT_ID / ZOHO_CAMPAIGNS_CLIENT_SECRET / ZOHO_CAMPAIGNS_REFRESH_TOKEN
 *        ZOHO_CAMPAIGNS_LIST_KEY
 *      India-DC accounts only (we are NOT): also set ZOHO_ACCOUNTS_URL=https://accounts.zoho.in and
 *      ZOHO_CAMPAIGNS_API_URL=https://campaigns.zoho.in.
 */

const ACCOUNTS_URL = process.env.ZOHO_ACCOUNTS_URL || "https://accounts.zoho.com";
const CAMPAIGNS_API_URL = process.env.ZOHO_CAMPAIGNS_API_URL || "https://campaigns.zoho.com";

type CampaignsConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  listKey: string;
};

/** Full config only when every required var is present; otherwise null (unconfigured). */
function readConfig(): CampaignsConfig | null {
  const clientId = process.env.ZOHO_CAMPAIGNS_CLIENT_ID;
  const clientSecret = process.env.ZOHO_CAMPAIGNS_CLIENT_SECRET;
  const refreshToken = process.env.ZOHO_CAMPAIGNS_REFRESH_TOKEN;
  const listKey = process.env.ZOHO_CAMPAIGNS_LIST_KEY;
  if (!clientId || !clientSecret || !refreshToken || !listKey) return null;
  return { clientId, clientSecret, refreshToken, listKey };
}

/** Zoho's OAuth bearer scheme (not the usual `Bearer`). */
export function zohoOAuthHeader(accessToken: string): string {
  return `Zoho-oauthtoken ${accessToken}`;
}

/** Split a full name into the "First Name" / "Last Name" fields Campaigns lists carry by default. */
export function splitName(full?: string): { first?: string; last?: string } {
  const t = (full ?? "").trim();
  if (!t) return {};
  const parts = t.split(/\s+/);
  if (parts.length === 1) return { first: parts[0] };
  return { first: parts.slice(0, -1).join(" "), last: parts[parts.length - 1] };
}

/**
 * contactinfo is a JSON object of list-field → value. The email column is the exact default field
 * name "Contact Email". Returns the JSON string ready to be URL-encoded.
 */
export function buildContactInfo(email: string, name?: string): string {
  const info: Record<string, string> = { "Contact Email": email };
  const { first, last } = splitName(name);
  if (first) info["First Name"] = first;
  if (last) info["Last Name"] = last;
  return JSON.stringify(info);
}

// Access tokens live ~1h; cache in module scope and refresh a minute early to avoid clock skew.
let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(cfg: CampaignsConfig): Promise<string | null> {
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
        `[zoho-campaigns] token refresh failed (${res.status}): ${body.error ?? "no access_token"}`,
      );
      return null;
    }
    const ttlMs = Math.max(0, (body.expires_in ?? 3600) - 60) * 1000;
    cachedToken = { value: body.access_token, expiresAt: Date.now() + ttlMs };
    return body.access_token;
  } catch (err) {
    console.error("[zoho-campaigns] token refresh threw:", err);
    return null;
  }
}

/**
 * Subscribe a contact to the configured mailing list. Idempotent on Zoho's side — re-adding an
 * existing contact is a no-op success. Best-effort: { ok:false } on any failure, never throws.
 */
export async function addContactToList(email: string, name?: string): Promise<{ ok: boolean }> {
  const cfg = readConfig();
  if (!cfg) {
    console.warn(`[zoho-campaigns] not configured — skipping sync for ${email}`);
    return { ok: false };
  }

  const token = await getAccessToken(cfg);
  if (!token) return { ok: false };

  const params = new URLSearchParams({
    resfmt: "JSON",
    listkey: cfg.listKey,
    contactinfo: buildContactInfo(email, name),
  });

  try {
    const res = await fetch(
      `${CAMPAIGNS_API_URL}/api/v1.1/json/listsubscribe?${params.toString()}`,
      { method: "POST", headers: { Authorization: zohoOAuthHeader(token) } },
    );
    const body = (await res.json().catch(() => ({}))) as { status?: string; message?: string };
    // Campaigns returns HTTP 200 with a status field; "success" is the only ok value.
    if (!res.ok || body.status !== "success") {
      console.error(
        `[zoho-campaigns] listsubscribe failed for ${email} (${res.status}): ${
          body.message ?? body.status ?? "unknown"
        }`,
      );
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    console.error(`[zoho-campaigns] listsubscribe threw for ${email}:`, err);
    return { ok: false };
  }
}

/** Test seam: drop the cached access token so the next call re-refreshes. */
export function __resetTokenCacheForTests(): void {
  cachedToken = null;
}
