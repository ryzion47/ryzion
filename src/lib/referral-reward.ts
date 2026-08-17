/**
 * Referral reward — the pure decision logic for phase 2b.
 *
 * Separated from the DB glue in referral-rewards.functions.ts so the rules that decide
 * whether money moves are unit-tested in isolation: the 7-day hold and the per-referrer cap.
 */

import { REFERRER_REWARD, REFERRER_REWARD_CAP } from "@/lib/referral-code";

export { REFERRER_REWARD, REFERRER_REWARD_CAP };

/** Clawback hold: a qualified referral only pays out after this many days with no void. */
export const REWARD_HOLD_DAYS = 7;

/**
 * Whether a qualified referral's hold has elapsed.
 *
 * `now` is injected so the rule is testable without faking the clock. A missing/garbled
 * qualified_at is treated as NOT due — fail closed, never pay on a referral we can't date.
 */
export function isRewardDue(
  qualifiedAt: string | null | undefined,
  now: Date = new Date(),
  holdDays: number = REWARD_HOLD_DAYS,
): boolean {
  if (!qualifiedAt) return false;
  const t = new Date(qualifiedAt).getTime();
  if (!Number.isFinite(t)) return false;
  return now.getTime() - t >= holdDays * 86_400_000;
}

/**
 * How many more rewards a referrer may still earn, given how many they have already been
 * paid. Never negative; capped at REFERRER_REWARD_CAP. The cap bounds both abuse and the
 * ₹ liability a single referrer can generate.
 */
export function rewardsRemaining(
  alreadyRewarded: number,
  cap: number = REFERRER_REWARD_CAP,
): number {
  return Math.max(0, cap - Math.max(0, alreadyRewarded));
}

/** Whether this referrer is still under the cap. */
export function underRewardCap(
  alreadyRewarded: number,
  cap: number = REFERRER_REWARD_CAP,
): boolean {
  return rewardsRemaining(alreadyRewarded, cap) > 0;
}
