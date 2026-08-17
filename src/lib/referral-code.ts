/**
 * Referral code generation and the referee-discount math.
 *
 * A referral code is a short, human-shareable string tied to one user (referrer). Unlike a
 * phase-1 coupon (a `promotions` row), it lives in `referral_codes` and, when a new customer
 * signs up with it, both discounts the referee AND stages a `referrals` row for the reward.
 *
 * All values here are the locked v1 numbers from REFERRAL_SPEC.md.
 */

/** Referee discount: 20% off the price they would otherwise pay (stacks on the founder
 *  offer — the literal reading of "20% off"). Flip STACKS to false for better-of margin
 *  protection; see applyRefereeDiscount. */
export const REFEREE_DISCOUNT_PCT = 20;
export const REFEREE_DISCOUNT_STACKS = true;

/** Referrer reward per qualified referral, and the per-referrer cap (enforced in 2b). */
export const REFERRER_REWARD = 998;
export const REFERRER_REWARD_CAP = 10;

// No I/O/O/1/L to avoid ambiguity when a couple reads a code off a screen or a card.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/**
 * A random, unambiguous referral code like `RYZ-7K3MQ9`.
 *
 * CSPRNG via Web Crypto (isomorphic). Callers insert with a UNIQUE constraint and retry on
 * the rare collision — 30^6 ≈ 729M for the random part makes that vanishingly unlikely.
 */
export function generateReferralCode(prefix = "RYZ"): string {
  const buf = new Uint32Array(6);
  crypto.getRandomValues(buf);
  let body = "";
  for (let i = 0; i < 6; i++) body += ALPHABET[buf[i] % ALPHABET.length];
  return `${prefix}-${body}`;
}

/** Whether a string is shaped like one of our codes (cheap pre-filter before a DB lookup). */
export function isValidReferralCodeFormat(code: string | null | undefined): boolean {
  return /^[A-Z]{2,5}-[A-Z0-9]{4,10}$/.test(
    String(code ?? "")
      .trim()
      .toUpperCase(),
  );
}

/**
 * The referee's discounted price and the ₹ they save, given the price they'd otherwise pay.
 *
 * `payable` is the post-founder-offer price resolvePromotion already produced; `listPrice`
 * is the undiscounted plan price. With STACKS=true the 20% comes off `payable` (Creator
 * ₹998 → ₹798). With STACKS=false the referee gets the *better of* the founder price and
 * 20%-off-list — margin-protecting, never both discounts at once.
 *
 * Pure and rounding-stable so both the charge and the recorded amount agree.
 */
export function applyRefereeDiscount(
  payable: number,
  listPrice: number,
): { price: number; discount: number } {
  if (!(payable > 0)) return { price: payable, discount: 0 };
  const off = (base: number) => Math.round(base * (1 - REFEREE_DISCOUNT_PCT / 100));
  const price = REFEREE_DISCOUNT_STACKS ? off(payable) : Math.min(payable, off(listPrice));
  const clamped = Math.max(0, price);
  return { price: clamped, discount: Math.max(0, payable - clamped) };
}
