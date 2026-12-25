import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * A signed pass for the client portal, kept on the couple's device instead of the PIN itself
 * (QA 25 Dec, ISSUE-070). It names the project, carries a fixed expiry and is keyed on the
 * current PIN, so changing the PIN signs every device out.
 *
 * Shape: `pt1.<expiresAtMs>.<base64url hmac>`. Not a secret on its own: without the server key
 * it can't be forged or extended.
 */
export const PORTAL_PASS_TTL_MS = 30 * 86400000;
const PREFIX = "pt1.";

function serverKey(): string {
  const key = process.env.PORTAL_PASS_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Portal access is not configured");
  // Derived, so the service-role key itself is never the HMAC key.
  return createHmac("sha256", key).update("ryzion-portal-pass-v1").digest("hex");
}

function mac(projectId: string, pin: string, expiresAt: number): string {
  return createHmac("sha256", serverKey())
    .update(`${projectId}.${pin}.${expiresAt}`)
    .digest("base64url");
}

export function isPortalPass(value: string | null | undefined): boolean {
  return !!value && value.startsWith(PREFIX);
}

export function signPortalPass(projectId: string, pin: string, now = Date.now()): string {
  const expiresAt = now + PORTAL_PASS_TTL_MS;
  return `${PREFIX}${expiresAt}.${mac(projectId, pin, expiresAt)}`;
}

/** True when the pass was signed for this project and PIN and hasn't expired. */
export function verifyPortalPass(
  pass: string,
  projectId: string,
  pin: string,
  now = Date.now(),
): boolean {
  if (!isPortalPass(pass)) return false;
  const [expRaw, sig] = pass.slice(PREFIX.length).split(".");
  const expiresAt = Number(expRaw);
  if (!sig || !Number.isFinite(expiresAt) || expiresAt < now) return false;
  // A pass can't claim to outlive the TTL (a forged far-future expiry still fails the MAC,
  // but this keeps a leaked old-format pass from lasting longer than intended).
  if (expiresAt > now + PORTAL_PASS_TTL_MS + 60_000) return false;
  const want = Buffer.from(mac(projectId, pin, expiresAt));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}
