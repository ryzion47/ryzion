import { describe, it, expect } from "vitest";
import {
  isRewardDue,
  rewardsRemaining,
  underRewardCap,
  REWARD_HOLD_DAYS,
  REFERRER_REWARD,
  REFERRER_REWARD_CAP,
} from "@/lib/referral-reward";

/**
 * Phase 2b — the two rules that decide whether referral money moves: the 7-day clawback hold
 * and the per-referrer cap of 10. The reward worker's own idempotency (conditional
 * qualified→rewarded update) is a DB behaviour and is verified live once the DB is reachable.
 */

const at = (isoDaysAgo: number, now: Date) =>
  new Date(now.getTime() - isoDaysAgo * 86_400_000).toISOString();

describe("isRewardDue — 7-day hold", () => {
  const now = new Date("2026-08-18T00:00:00Z");

  it("pays only once the hold has fully elapsed", () => {
    expect(REWARD_HOLD_DAYS).toBe(7);
    expect(isRewardDue(at(8, now), now)).toBe(true);
    expect(isRewardDue(at(7, now), now)).toBe(true); // exactly 7 days
    expect(isRewardDue(at(6, now), now)).toBe(false);
    expect(isRewardDue(at(0, now), now)).toBe(false); // just qualified
  });

  it("fails closed on a missing or unparseable date — never pays what it cannot date", () => {
    expect(isRewardDue(null, now)).toBe(false);
    expect(isRewardDue(undefined, now)).toBe(false);
    expect(isRewardDue("not-a-date", now)).toBe(false);
  });
});

describe("per-referrer cap", () => {
  it("caps rewards at 10", () => {
    expect(REFERRER_REWARD_CAP).toBe(10);
    expect(rewardsRemaining(0)).toBe(10);
    expect(rewardsRemaining(9)).toBe(1);
    expect(rewardsRemaining(10)).toBe(0);
    expect(rewardsRemaining(11)).toBe(0); // never negative
  });

  it("underRewardCap flips exactly at the cap", () => {
    expect(underRewardCap(9)).toBe(true);
    expect(underRewardCap(10)).toBe(false);
  });

  it("treats a nonsensical negative count as zero rewarded", () => {
    expect(rewardsRemaining(-3)).toBe(10);
  });
});

describe("reward amount", () => {
  it("is the locked ₹998", () => {
    expect(REFERRER_REWARD).toBe(998);
  });
});
