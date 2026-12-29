/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * FREE-trial expiry and plan-cap enforcement.
 *
 * These assert the *decisions* — who is locked, who is exempt, what counts
 * against a cap. The wiring (which middleware each server function uses) is
 * covered separately by `subscription.wiring.test.ts`, because a correct
 * decision on a function nobody guards is worth nothing.
 */
import { describe, test, expect, vi, beforeEach } from "vitest";

type Fixture = {
  org: {
    plan: string;
    trial_ends_at: string | null;
    company_type: string;
    settings?: Record<string, unknown> | null;
  } | null;
  superadmin: boolean;
  limits: any[];
  counts: Record<string, number>;
  countError: boolean;
};

const fx: Fixture = {
  org: null,
  superadmin: false,
  limits: [],
  counts: {},
  countError: false,
};

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: vi.fn().mockImplementation((table: string) => {
      if (table === "profiles") {
        // Doubles as the profile lookup and the CLIENT count, which differ by
        // whether the chain ends in maybeSingle() or is awaited for a count.
        const chain: any = {
          select: vi.fn().mockImplementation((_sel: string, opts: any) => {
            if (opts?.head) {
              return {
                eq: vi.fn().mockReturnThis(),
                then: (res: any) =>
                  res(
                    fx.countError
                      ? { count: null, error: new Error("boom") }
                      : { count: fx.counts.clients ?? 0, error: null },
                  ),
              };
            }
            return chain;
          }),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi
            .fn()
            .mockResolvedValue({ data: { current_organization_id: fx.org ? "org-1" : null } }),
        };
        return chain;
      }

      if (table === "user_roles") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi
            .fn()
            .mockResolvedValue({ data: fx.superadmin ? { role: "superadmin" } : null }),
        };
      }

      if (table === "organizations") {
        return {
          select: vi.fn().mockImplementation((_sel: string, opts: any) => {
            if (opts?.head) {
              return {
                eq: vi.fn().mockReturnThis(),
                then: (res: any) =>
                  res(
                    fx.countError
                      ? { count: null, error: new Error("boom") }
                      : { count: fx.counts.organizations ?? 0, error: null },
                  ),
              };
            }
            return {
              eq: vi.fn().mockReturnThis(),
              maybeSingle: vi.fn().mockResolvedValue({ data: fx.org }),
            };
          }),
        };
      }

      if (table === "subscription_limits") {
        return {
          select: vi.fn().mockResolvedValue({ data: fx.limits, error: null }),
        };
      }

      // organization_members / projects — count-only tables
      const key = table === "organization_members" ? "team_members" : "events";
      return {
        select: vi.fn().mockImplementation(() => ({
          eq: vi.fn().mockReturnThis(),
          then: (res: any) =>
            res(
              fx.countError
                ? { count: null, error: new Error("boom") }
                : { count: fx.counts[key] ?? 0, error: null },
            ),
        })),
      };
    }),
  },
}));

import {
  assertSubscriptionActive,
  assertWithinLimit,
  getSubscriptionState,
  invalidateSubscriptionState,
  trialEndsAtFromNow,
  TRIAL_DAYS,
} from "../lib/subscription.server";

const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
const ahead = (d: number) => new Date(Date.now() + d * DAY).toISOString();

const FREE_LIMITS = {
  plan_code: "FREE",
  max_organizations: 1,
  max_team_members: 1,
  max_clients: 1,
  max_events: 1,
  max_storage_mb: 5120,
};

beforeEach(() => {
  fx.org = { plan: "FREE", trial_ends_at: null, company_type: "photography" };
  fx.superadmin = false;
  fx.limits = [FREE_LIMITS];
  fx.counts = {};
  fx.countError = false;
  invalidateSubscriptionState();
});

describe("FREE trial expiry", () => {
  test("an elapsed trial is locked out", async () => {
    fx.org = { plan: "FREE", trial_ends_at: ago(1), company_type: "photography" };
    await expect(assertSubscriptionActive("u1")).rejects.toThrow(/free trial has ended/i);
  });

  test("a trial still running is allowed", async () => {
    fx.org = { plan: "FREE", trial_ends_at: ahead(3), company_type: "photography" };
    await expect(assertSubscriptionActive("u1")).resolves.toBeUndefined();
  });

  test("NULL trial_ends_at never expires — every pre-existing org relies on this", async () => {
    fx.org = { plan: "FREE", trial_ends_at: null, company_type: "photography" };
    await expect(assertSubscriptionActive("u1")).resolves.toBeUndefined();
  });

  test("superadmins are exempt, so a locked tenant stays reachable", async () => {
    fx.org = { plan: "FREE", trial_ends_at: ago(90), company_type: "photography" };
    fx.superadmin = true;
    await expect(assertSubscriptionActive("u1")).resolves.toBeUndefined();
  });

  test("invitation orgs are pay-to-publish and never trial-locked", async () => {
    fx.org = { plan: "FREE", trial_ends_at: ago(90), company_type: "invitation" };
    await expect(assertSubscriptionActive("u1")).resolves.toBeUndefined();
  });

  test("a user with no organization is not locked out", async () => {
    fx.org = null;
    await expect(assertSubscriptionActive("u1")).resolves.toBeUndefined();
  });

  test("a paid studio with an old trial date left on it is not locked", async () => {
    // Production, Dec 2026: superadmin moved a trial studio to STUDIO and marked it paid but
    // left trial_ends_at; when that date passed, every data request said "free trial has ended".
    fx.org = {
      plan: "STUDIO",
      trial_ends_at: ago(3),
      company_type: "photography",
      settings: { is_paid: true },
    };
    await expect(assertSubscriptionActive("u1")).resolves.toBeUndefined();
    const s = await getSubscriptionState("u1");
    expect(s.isPaid).toBe(true);
    expect(s.isExpired).toBe(false);
  });

  test("is_paid must be exactly true; an unpaid or missing flag still locks", async () => {
    for (const settings of [{ is_paid: false }, { is_paid: "true" }, {}, null]) {
      invalidateSubscriptionState();
      fx.org = { plan: "STUDIO", trial_ends_at: ago(1), company_type: "photography", settings };
      await expect(assertSubscriptionActive("u1")).rejects.toThrow(/free trial has ended/i);
    }
  });

  test("expiry is judged on the instant, not the day", async () => {
    fx.org = {
      plan: "FREE",
      trial_ends_at: new Date(Date.now() - 1000).toISOString(),
      company_type: "photography",
    };
    await expect(assertSubscriptionActive("u1")).rejects.toThrow(/free trial has ended/i);

    invalidateSubscriptionState();
    fx.org = {
      plan: "FREE",
      trial_ends_at: new Date(Date.now() + 60_000).toISOString(),
      company_type: "photography",
    };
    await expect(assertSubscriptionActive("u2")).resolves.toBeUndefined();
  });
});

describe("plan caps", () => {
  test("under the cap is allowed", async () => {
    fx.counts = { events: 0 };
    await expect(assertWithinLimit("u1", "events")).resolves.toBeUndefined();
  });

  test("at the cap is refused, and the message names the limit", async () => {
    fx.counts = { events: 1 };
    await expect(assertWithinLimit("u1", "events")).rejects.toThrow(/allows 1 event\b/i);
  });

  test("over the cap is refused", async () => {
    fx.counts = { events: 5 };
    await expect(assertWithinLimit("u1", "events")).rejects.toThrow(/allows 1 event/i);
  });

  test("each resource is capped independently", async () => {
    fx.counts = { events: 1, team_members: 0 };
    await expect(assertWithinLimit("u1", "events")).rejects.toThrow(/allows 1 event/i);
    await expect(assertWithinLimit("u1", "team_members")).resolves.toBeUndefined();
  });

  test("team_members and clients are capped at 1 on FREE", async () => {
    fx.counts = { team_members: 1, clients: 1 };
    await expect(assertWithinLimit("u1", "team_members")).rejects.toThrow(/allows 1 team member/i);
    await expect(assertWithinLimit("u1", "clients")).rejects.toThrow(/allows 1 client/i);
  });

  test("a plan with no limits row is unlimited", async () => {
    fx.org = { plan: "STUDIO", trial_ends_at: null, company_type: "photography" };
    fx.counts = { events: 999 };
    await expect(assertWithinLimit("u1", "events")).resolves.toBeUndefined();
  });

  test("superadmins bypass caps", async () => {
    fx.superadmin = true;
    fx.counts = { events: 99 };
    await expect(assertWithinLimit("u1", "events")).resolves.toBeUndefined();
  });

  test("invitation orgs bypass caps", async () => {
    fx.org = { plan: "FREE", trial_ends_at: null, company_type: "invitation" };
    fx.counts = { events: 99 };
    await expect(assertWithinLimit("u1", "events")).resolves.toBeUndefined();
  });

  test("fails OPEN when the count cannot be established", async () => {
    // A failed count must not block creation — locking a paying studio out of
    // its own workspace over a transient query error is the worse failure.
    fx.counts = { events: 99 };
    fx.countError = true;
    await expect(assertWithinLimit("u1", "events")).resolves.toBeUndefined();
  });
});

describe("state and helpers", () => {
  test("getSubscriptionState reports the plan, trial and exemptions", async () => {
    fx.org = { plan: "free", trial_ends_at: ago(2), company_type: "invitation" };
    const s = await getSubscriptionState("u1");
    expect(s.plan).toBe("FREE"); // uppercased
    expect(s.isExpired).toBe(true);
    expect(s.isInvitation).toBe(true);
    expect(s.isSuperadmin).toBe(false);
  });

  test("trialEndsAtFromNow lands TRIAL_DAYS ahead", () => {
    expect(TRIAL_DAYS).toBe(14);
    const ms = new Date(trialEndsAtFromNow()).getTime() - Date.now();
    expect(ms).toBeGreaterThan(13.9 * DAY);
    expect(ms).toBeLessThan(14.1 * DAY);
  });
});
