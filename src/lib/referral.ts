/**
 * Referral system — pure logic for the free-months, two-sided model.
 *
 * Drives the schema in 20260819000000_referral_schema.sql. All the rules that decide who
 * gets what live here so they are unit-tested in isolation; the DB glue is in
 * referral.functions.ts (issuance + attribution/conversion) and referral-rewards.functions.ts
 * (the reward worker + clawback).
 */

/** Referral lifecycle. `pending_trial` is the table default. */
export type ReferralStatus = "pending_trial" | "converted" | "rewarded" | "void";

/**
 * Free months each side earns on a qualifying (annual) referral. Two-sided and symmetric now:
 * the REFERRER earns 2 months (paid by the worker after the hold) and the REFEREE earns 2
 * months added to their own new subscription at signup. There is NO referee discount — the
 * referee pays full price and gets extra time instead (14 months for the price of 12).
 * Both only apply when the referee buys an ANNUAL plan.
 */
export const REFERRER_REWARD_MONTHS = 2;
export const REFEREE_REWARD_MONTHS = 2;

/** Clawback hold before a converted referral pays out, and the per-referrer reward cap. */
export const REWARD_HOLD_DAYS = 7;
export const REWARD_CAP = 10;

// No I/O/0/1/L — codes get read off screens and cards.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** A random, unambiguous referral code like `RYZ-7K3MQ9`. Callers insert under the UNIQUE
 *  constraint and retry on the rare collision. */
export function generateReferralCode(prefix = "RYZ"): string {
  const buf = new Uint32Array(6);
  crypto.getRandomValues(buf);
  let body = "";
  for (let i = 0; i < 6; i++) body += ALPHABET[buf[i] % ALPHABET.length];
  return `${prefix}-${body}`;
}

/** Cheap shape pre-filter before a DB lookup. Lenient enough to accept legacy codes
 *  (e.g. `RYZ-RC-B4C7366`) as well as freshly generated ones. */
export function isValidReferralCodeFormat(code: string | null | undefined): boolean {
  return /^[A-Z0-9][A-Z0-9-]{3,30}$/.test(
    String(code ?? "")
      .trim()
      .toUpperCase(),
  );
}

/** Only an annual purchase qualifies a referral for a reward. */
export function isQualifyingPurchase(billing: string | null | undefined): boolean {
  const b = String(billing ?? "").toLowerCase();
  return b === "yearly" || b === "annual" || b === "annually";
}

/** Months owed to the referrer for a qualifying (annual) referral — a flat REFERRER_REWARD_MONTHS. */
export function referrerMonths(): number {
  return REFERRER_REWARD_MONTHS;
}

/**
 * Free months the REFEREE gets on their own signup — REFEREE_REWARD_MONTHS on an annual plan,
 * nothing otherwise. Applied at signup by extending renews_at; the referee pays full price.
 */
export function refereeMonths(billing: string | null | undefined): number {
  return isQualifyingPurchase(billing) ? REFEREE_REWARD_MONTHS : 0;
}

/** A user cannot refer themselves. */
export function isSelfReferral(referrerId: string, refereeId: string): boolean {
  return referrerId === refereeId;
}

/**
 * Whether a converted referral's hold has elapsed. `now` injectable for tests; a missing or
 * unparseable `convertedAt` is NOT due — fail closed, never pay what we cannot date.
 */
export function isRewardDue(
  convertedAt: string | null | undefined,
  now: Date = new Date(),
  holdDays: number = REWARD_HOLD_DAYS,
): boolean {
  if (!convertedAt) return false;
  const t = new Date(convertedAt).getTime();
  if (!Number.isFinite(t)) return false;
  return now.getTime() - t >= holdDays * 86_400_000;
}

/** Rewards a referrer may still earn given how many they've been paid. Never negative. */
export function rewardsRemaining(alreadyRewarded: number, cap: number = REWARD_CAP): number {
  return Math.max(0, cap - Math.max(0, alreadyRewarded));
}

/** Add whole months to a date, clamping day-of-month overflow (Jan 31 + 1mo → Feb 28/29). */
export function addMonths(iso: string, months: number): string {
  const d = new Date(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.toISOString();
}

/**
 * Extending a subscription by free months adds to the END of the current term, not from now
 * — so a customer with three months left who earns two ends up with five, never loses the
 * three. If the current expiry is already in the past, extend from now instead.
 */
export function computeExtension(
  currentRenewsAt: string | null | undefined,
  months: number,
  now: Date = new Date(),
): { oldRenewsAt: string; newRenewsAt: string } {
  const base =
    currentRenewsAt && new Date(currentRenewsAt).getTime() > now.getTime()
      ? currentRenewsAt
      : now.toISOString();
  return { oldRenewsAt: base, newRenewsAt: addMonths(base, months) };
}
