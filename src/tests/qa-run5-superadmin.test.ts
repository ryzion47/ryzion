// Regression: QA run 5 (superadmin console), ISSUE-091 to ISSUE-097
// Found by /qa on 2026-12-31
// Report: .gstack/qa-reports/qa-report-ryzion-2026-12-31-superadmin.md
import { describe, expect, it } from "vitest";
import { razorpayMode, PAYMENTS_MODE_LABEL } from "@/lib/platform-status";
import { normalizePlanCode, orgStorageAllowanceMb } from "@/lib/permissions";
import { auditEventLabel, auditEventSummary, auditEventWhen } from "@/lib/audit-display";

const GB = 1024; // in MB

describe("razorpayMode (ISSUE-093: no fixed 'Connected (Production)')", () => {
  it("reads the mode from the key prefix", () => {
    expect(razorpayMode("rzp_live_abc", "s")).toBe("live");
    expect(razorpayMode("rzp_test_abc", "s")).toBe("test");
    expect(razorpayMode("other_abc", "s")).toBe("configured");
  });
  it("is not configured without both key and secret", () => {
    expect(razorpayMode("rzp_live_abc", "")).toBe("not_configured");
    expect(razorpayMode(undefined, "s")).toBe("not_configured");
    expect(razorpayMode("  ", "  ")).toBe("not_configured");
    expect(PAYMENTS_MODE_LABEL.not_configured).toBe("Not configured");
  });
});

describe("orgStorageAllowanceMb (ISSUE-092/095: no flat 10 GB)", () => {
  const future = new Date(Date.now() + 7 * 86400000).toISOString();
  const past = new Date(Date.now() - 86400000).toISOString();

  it("gives a paid Studio org its plan allowance when it has no add-on (storage_gb 0)", () => {
    expect(
      orgStorageAllowanceMb({
        plan: "STUDIO",
        isPaid: true,
        trialEndsAt: null,
        studioStorageGb: 0,
      }),
    ).toBe(250 * GB);
  });
  it("prefers the plan's DB allowance over the code default", () => {
    expect(
      orgStorageAllowanceMb({
        plan: "CREATOR",
        isPaid: true,
        trialEndsAt: null,
        dbPlanMaxStorageMb: 120 * GB,
      }),
    ).toBe(120 * GB);
  });
  it("uses an add-on in force, and drops it once it has lapsed", () => {
    const base = { plan: "STUDIO", isPaid: true, trialEndsAt: null, studioStorageGb: 500 };
    expect(orgStorageAllowanceMb({ ...base, storageExpiresAt: future })).toBe(500 * GB);
    expect(orgStorageAllowanceMb({ ...base, storageExpiresAt: past })).toBe(250 * GB);
  });
  it("caps an unpaid trial at 5 GB and gives an ended trial nothing", () => {
    expect(orgStorageAllowanceMb({ plan: "STUDIO", isPaid: false, trialEndsAt: future })).toBe(
      5120,
    );
    expect(orgStorageAllowanceMb({ plan: "STUDIO", isPaid: false, trialEndsAt: null })).toBe(5120);
    expect(orgStorageAllowanceMb({ plan: "STUDIO", isPaid: false, trialEndsAt: past })).toBe(0);
  });
  it("maps legacy plan names", () => {
    expect(normalizePlanCode("premium")).toBe("STUDIO");
    expect(normalizePlanCode("Starter")).toBe("CREATOR");
    expect(normalizePlanCode("business")).toBe("GROWTH");
    expect(normalizePlanCode(null)).toBe("FREE");
  });
});

describe("audit display (ISSUE-097: no raw codes, JSON or ids)", () => {
  it("names known events and humanises unknown ones", () => {
    expect(auditEventLabel("onboard_studio_selected")).toBe("Studio onboarding started");
    expect(auditEventLabel("subscription_upgrade")).toBe("Plan changed");
    expect(auditEventLabel("some_new_event")).toBe("Some new event");
    expect(auditEventLabel("")).toBe("Event");
  });
  it("summarises details without internal ids", () => {
    expect(
      auditEventSummary({
        reason: "zxcvb",
        new_plan: "GROWTH",
        performed_by: "e429769c-62d7-46c1-8d7a-4e33050b1ae2",
      }),
    ).toBe("Reason: zxcvb · New plan: GROWTH");
    expect(
      auditEventSummary({
        target_email: "a@b.c",
        target_user_id: "cfec18ed-189d-4384-9d9a-343103108056",
      }),
    ).toBe("User: a@b.c");
    expect(auditEventSummary({ slug: null })).toBe("");
    expect(auditEventSummary(null)).toBe("");
  });
  it("always includes the date", () => {
    const when = auditEventWhen("2026-10-29T10:18:14Z");
    expect(when).toMatch(/29/);
    expect(when).toMatch(/Oct/);
    expect(auditEventWhen("not a date")).toBe("");
  });
});
