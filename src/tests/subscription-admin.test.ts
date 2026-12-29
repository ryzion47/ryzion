/**
 * Superadmin subscription actions must leave is_paid and trial_ends_at agreeing, because the
 * server lock reads both. Dec 2026: "upgrade" set is_paid but kept the trial date, and the studio
 * was locked out of its data once that date passed.
 */
import { describe, test, expect } from "vitest";
import { orgBillingUpdateFor } from "../lib/subscription-admin";

const NOW = Date.parse("2026-12-30T00:00:00Z");
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const trialOrg = { isPaid: false, trialEndsAt: iso(NOW - 3 * DAY) };
const paidOrg = { isPaid: true, trialEndsAt: null };
const opts = { trialDays: 14, now: NOW };

describe("orgBillingUpdateFor", () => {
  test.each(["upgrade", "downgrade", "renew", "resume", "pause"] as const)(
    "%s makes the org paid and clears the trial clock",
    (action) => {
      expect(orgBillingUpdateFor(action, trialOrg, opts)).toEqual({
        isPaid: true,
        trialEndsAt: null,
      });
    },
  );

  test.each(["expire", "cancel"] as const)(
    "%s marks the org unpaid and leaves the trial date alone",
    (action) => {
      const u = orgBillingUpdateFor(action, paidOrg, opts);
      expect(u).toEqual({ isPaid: false });
      expect("trialEndsAt" in u).toBe(false);
    },
  );

  test("grant_trial starts a fresh unpaid trial from today", () => {
    expect(orgBillingUpdateFor("grant_trial", paidOrg, opts)).toEqual({
      isPaid: false,
      trialEndsAt: iso(NOW + 14 * DAY),
    });
  });

  test("extend on an expired trial adds days from today, and does not make it paid", () => {
    expect(orgBillingUpdateFor("extend", trialOrg, { ...opts, extendDays: 7 })).toEqual({
      isPaid: false,
      trialEndsAt: iso(NOW + 7 * DAY),
    });
  });

  test("extend on a running trial adds days to its end date", () => {
    const running = { isPaid: false, trialEndsAt: iso(NOW + 2 * DAY) };
    expect(orgBillingUpdateFor("extend", running, { ...opts, extendDays: 7 })).toEqual({
      isPaid: false,
      trialEndsAt: iso(NOW + 9 * DAY),
    });
  });

  test("extend on a paid org keeps it paid with no trial clock", () => {
    expect(orgBillingUpdateFor("extend", paidOrg, { ...opts, extendDays: 30 })).toEqual({
      isPaid: true,
      trialEndsAt: null,
    });
  });
});
