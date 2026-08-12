import { describe, it, expect } from "vitest";
import { BUSINESS_PLANS, planRank, planMeetsMinimum } from "../lib/pricing.config";

describe("business plan ladder", () => {
  it("ranks every business plan the pricing config defines", () => {
    // If a plan is added to BUSINESS_PLANS without a rank it would silently rank 0 — i.e. a
    // paid plan would fail every gate. This is the test that catches that.
    for (const p of BUSINESS_PLANS) {
      expect(planRank(p.dbKey), `${p.dbKey} has no rank`).toBeGreaterThan(0);
    }
  });

  it("orders FREE below CREATOR below STUDIO below GROWTH below ENTERPRISE", () => {
    const ladder = ["FREE", "CREATOR", "STUDIO", "GROWTH", "ENTERPRISE"];
    const ranks = ladder.map(planRank);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(new Set(ranks).size).toBe(ladder.length);
  });

  it("treats an unknown or missing plan as least privileged, never most", () => {
    expect(planRank(null)).toBe(0);
    expect(planRank(undefined)).toBe(0);
    expect(planRank("")).toBe(0);
    // STARTER and PREMIUM are the one-time personal invitation plans and are deliberately
    // not rungs on the business ladder — they must not clear a STUDIO gate.
    expect(planRank("STARTER")).toBe(0);
    expect(planRank("PREMIUM")).toBe(0);
    expect(planMeetsMinimum("PREMIUM", "STUDIO")).toBe(false);
  });

  it("is case-insensitive, because the DB and the UI disagree on casing", () => {
    expect(planRank("studio")).toBe(planRank("STUDIO"));
    expect(planMeetsMinimum("studio", "STUDIO")).toBe(true);
  });

  it("gates the settings sections the way the plan cards promise", () => {
    // Team & roles is STUDIO: Creator is a single admin seat.
    expect(planMeetsMinimum("FREE", "STUDIO")).toBe(false);
    expect(planMeetsMinimum("CREATOR", "STUDIO")).toBe(false);
    expect(planMeetsMinimum("STUDIO", "STUDIO")).toBe(true);
    expect(planMeetsMinimum("GROWTH", "STUDIO")).toBe(true);

    // API & webhooks is GROWTH.
    expect(planMeetsMinimum("STUDIO", "GROWTH")).toBe(false);
    expect(planMeetsMinimum("GROWTH", "GROWTH")).toBe(true);
    expect(planMeetsMinimum("ENTERPRISE", "GROWTH")).toBe(true);
  });

  it("leaves an ungated setting available on every plan", () => {
    expect(planMeetsMinimum("FREE", undefined)).toBe(true);
    expect(planMeetsMinimum(null, undefined)).toBe(true);
  });
});
