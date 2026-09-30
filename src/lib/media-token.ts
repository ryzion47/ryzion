/**
 * Short-lived access tokens for media served through the Cloudflare Worker.
 *
 * This is the contract between Ryzion and the Worker, and it is the only thing standing
 * between a guest and every other wedding in the bucket — so it lives in one file that both
 * sides import rather than being written twice.
 *
 * Why not just use the B2 signed URL we already produce? Because the browser must not hold
 * anything derived from the B2 application key, and because an AWS signature changes on
 * every request: the URL would be a different cache key each time and Cloudflare would never
 * serve a repeat. This token is verified and then *stripped from the cache key*, so one
 * object caches once and every subsequent guest is served from the edge.
 *
 * Web Crypto only — the same code runs in Node (the app) and in a Cloudflare Worker.
 */

/** Seconds. Long enough to load a gallery and start a download, short enough to be useless if leaked. */
export const MEDIA_TOKEN_TTL = 3600;

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

/**
 * The signed message. The object key is included so a token minted for one photo cannot be
 * replayed against another, and the expiry is included so it cannot be extended by editing
 * the query string.
 */
function message(objectKey: string, exp: number): string {
  return `${objectKey}\n${exp}`;
}

export async function signMediaToken(
  secret: string,
  objectKey: string,
  exp: number,
): Promise<string> {
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message(objectKey, exp)),
  );
  return toHex(sig);
}

/**
 * Build the full delivery URL a browser should request.
 *
 * `width`, when given, is appended as `&w=<px>`. It sits outside the signed message on purpose:
 * the token authorises access to the object, not to a particular rendition, so a caller can ask
 * the media proxy for any size of an object it is already allowed to see. The proxy resizes only
 * for widths on its own allowlist and only when Image Resizing is enabled, so an arbitrary value
 * costs nothing.
 */
export async function buildMediaUrl(
  cdnOrigin: string,
  secret: string,
  objectKey: string,
  ttlSeconds: number = MEDIA_TOKEN_TTL,
  width?: number,
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const token = await signMediaToken(secret, objectKey, exp);
  const base = cdnOrigin.replace(/\/+$/, "");
  // The key is already a path; encode each segment but keep the separators.
  const path = objectKey.split("/").map(encodeURIComponent).join("/");
  const w = width && width > 0 ? `&w=${Math.round(width)}` : "";
  return `${base}/${path}?exp=${exp}&token=${token}${w}`;
}

export type VerifyResult = { ok: true } | { ok: false; reason: "expired" | "bad-signature" };

/**
 * Constant-time comparison. A plain `===` on a hex string leaks how many leading characters
 * matched, which is enough to forge a signature one byte at a time given enough attempts.
 */
function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyMediaToken(
  secret: string,
  objectKey: string,
  exp: number,
  token: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<VerifyResult> {
  // Expiry first: it is the cheap check, and a stale token should not consume an HMAC.
  if (!Number.isFinite(exp) || exp <= nowSeconds) return { ok: false, reason: "expired" };
  const expected = await signMediaToken(secret, objectKey, exp);
  if (!timingSafeEqualHex(expected, token)) return { ok: false, reason: "bad-signature" };
  return { ok: true };
}
