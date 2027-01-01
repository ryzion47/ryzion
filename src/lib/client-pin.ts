/**
 * Client-portal PIN: generation, strength, and constant-time comparison.
 *
 * The client gallery/portal (getClientProjectDetails, toggleClientPhotoStar, setClientPhotoPick) is an
 * UNAUTHENTICATED, RLS-bypassing path — the PIN is the only secret between the public
 * internet and a couple's photos and project details. It used to default to "0000" on
 * every project (F2 in the 2026-08-13 assessment): a studio that never changed it
 * protected its client's data with a publicly-known code, and 4 digits is only 10,000
 * combinations.
 *
 * The PIN is now server-generated per project, 6 random digits from a CSPRNG (1,000,000
 * combinations), and never a shared default. At the public_form rate limit of 20
 * attempts/hour that is ~5.7 years to exhaust — brute force is off the table.
 */

/** Digits in a generated PIN. Six, not four: 100x the space at no real UX cost. */
export const CLIENT_PIN_LENGTH = 6;

/**
 * A cryptographically random 6-digit PIN, uniformly distributed.
 *
 * Rejection sampling removes the modulo bias a naive `random % 1_000_000` would leave —
 * without it the low PINs would be marginally likelier, and a PIN scheme should not hand
 * an attacker even a small head start. Web Crypto so it works the same on server and client.
 */
export function generateClientPin(): string {
  const ceiling = 10 ** CLIENT_PIN_LENGTH; // 1_000_000
  // Largest multiple of `ceiling` that fits in a uint32; values at or above it are rejected.
  const limit = Math.floor(0x1_0000_0000 / ceiling) * ceiling;
  const buf = new Uint32Array(1);
  // Reject on TWO grounds: modulo bias (n >= limit) and weakness. Without the weakness
  // reject, ~13 of a million draws are all-same-digit or a sequence — which isWeakClientPin
  // flags, so the generator would occasionally emit a PIN its own strength check condemns.
  // The weak set is vanishingly small, so this loop effectively never iterates twice.
  for (;;) {
    crypto.getRandomValues(buf);
    const n = buf[0];
    if (n >= limit) continue;
    const pin = String(n % ceiling).padStart(CLIENT_PIN_LENGTH, "0");
    if (!isWeakClientPin(pin)) return pin;
  }
}

/**
 * Whether a PIN is too guessable to protect a public portal.
 *
 * Flags the empty/unset case, the legacy "0000"/"000000" defaults, any single repeated
 * digit (000000, 111111…), and the obvious sequential runs. Used to decide which existing
 * projects to re-key in the backfill and to stop a studio saving a weak PIN by hand.
 */
export function isWeakClientPin(pin: string | null | undefined): boolean {
  const p = String(pin ?? "").trim();
  if (p.length < 4) return true; // includes empty
  if (/^(\d)\1*$/.test(p)) return true; // all one digit
  const SEQUENTIAL = new Set(["1234", "123456", "0123", "012345", "4321", "654321"]);
  if (SEQUENTIAL.has(p)) return true;
  return false;
}

/**
 * Constant-time PIN comparison.
 *
 * A plain `a === b` short-circuits at the first differing character, leaking through
 * response timing how many leading digits were right — turning a 6-digit guess into a
 * digit-at-a-time attack. This compares in time independent of where the mismatch is.
 * A length difference still returns false, but only after a full scan so the early length
 * check does not itself become the oracle.
 */
export function pinsEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = String(a ?? "");
  const y = String(b ?? "");
  const len = Math.max(x.length, y.length);
  let diff = x.length ^ y.length;
  for (let i = 0; i < len; i++) {
    diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  }
  return diff === 0;
}
