import { describe, it, expect } from "vitest";
import {
  getPermissionsForPlan,
  resolveStorageAllowanceMb,
  isStorageAddonActive,
  computeStorageExpiresAt,
} from "../lib/permissions";

describe("Ryzion Centralized Permission System (V3)", () => {
  it("should return correct capabilities for Creator plan", () => {
    const creator = getPermissionsForPlan("creator");
    expect(creator.canUseCRM).toBe(false);
    expect(creator.canUseWebsiteBuilder).toBe(false);
    expect(creator.canUseInvitations).toBe(false);
    expect(creator.canUseGallery).toBe(false);
    expect(creator.canUseAIFaceScan).toBe(false);
    expect(creator.canUseFinance).toBe(true);
    expect(creator.canUsePayroll).toBe(false);
    expect(creator.canUseAttendance).toBe(false);
    expect(creator.canUseAutomation).toBe(false);
    expect(creator.canUseAPI).toBe(false);

    // Creator is a solo tier: one seat, the owner/admin. It previously advertised and
    // granted three, at a plan level with no team features to use them on.
    expect(creator.maxTeamMembers).toBe(1);
    expect(creator.maxClients).toBe(100);
    expect(creator.maxEvents).toBe(25);
  });

  it("should return correct capabilities for Studio plan", () => {
    const studio = getPermissionsForPlan("studio");
    expect(studio.canUseCRM).toBe(true);
    expect(studio.canUseWebsiteBuilder).toBe(true);
    expect(studio.canUseInvitations).toBe(true);
    expect(studio.canUseGallery).toBe(true);
    expect(studio.canUseAIFaceScan).toBe(false);
    expect(studio.canUseFinance).toBe(true);
    expect(studio.canUsePayroll).toBe(false);
    expect(studio.canUseAttendance).toBe(false);
    expect(studio.canUseAutomation).toBe(false);
    expect(studio.canUseAPI).toBe(false);

    expect(studio.maxTeamMembers).toBe(10);
    expect(studio.maxClients).toBe(99999);
    expect(studio.maxEvents).toBe(99999);
  });

  it("should return correct capabilities for Growth plan", () => {
    const growth = getPermissionsForPlan("growth");
    expect(growth.canUseCRM).toBe(true);
    expect(growth.canUseWebsiteBuilder).toBe(true);
    expect(growth.canUseInvitations).toBe(true);
    expect(growth.canUseGallery).toBe(true);
    expect(growth.canUseAIFaceScan).toBe(true);
    expect(growth.canUseFinance).toBe(true);
    expect(growth.canUsePayroll).toBe(true);
    expect(growth.canUseAttendance).toBe(true);
    expect(growth.canUseAutomation).toBe(true);
    expect(growth.canUseAPI).toBe(true);

    expect(growth.maxTeamMembers).toBe(30);
  });

  it("should return correct capabilities for Enterprise plan", () => {
    const enterprise = getPermissionsForPlan("enterprise");
    expect(enterprise.canUseCRM).toBe(true);
    expect(enterprise.canUseAIFaceScan).toBe(true);
    expect(enterprise.canUsePayroll).toBe(true);
    expect(enterprise.maxTeamMembers).toBe(99999);
    expect(enterprise.maxOrganizations).toBe(99999);
  });
});

describe("storage allowance", () => {
  // Regression: every paid organization without a storage add-on got maxStorageMb 0 and a
  // hard 402 NO_STORAGE_PLAN on every upload. studios.storage_gb is NOT NULL DEFAULT 0 and a
  // trigger creates a row per organization, so 0 was the ordinary case — and `0 ?? planMb`
  // is 0, not planMb. Five of seven organizations on dev were sitting at 0.
  const CREATOR_PLAN_MB = 10240;
  const BASE_MB = 500 * 1024;

  it("falls back to the plan allowance when no add-on is purchased", () => {
    expect(resolveStorageAllowanceMb(0, CREATOR_PLAN_MB, BASE_MB)).toBe(CREATOR_PLAN_MB);
  });

  it("never resolves to zero just because storage_gb is zero", () => {
    // The exact shape of the bug: a real plan allowance existed and was discarded.
    expect(resolveStorageAllowanceMb(0, CREATOR_PLAN_MB, BASE_MB)).not.toBe(0);
  });

  it("honours a purchased add-on", () => {
    expect(resolveStorageAllowanceMb(500, CREATOR_PLAN_MB, BASE_MB)).toBe(500 * 1024);
  });

  it("falls back for null, undefined and negative add-ons", () => {
    expect(resolveStorageAllowanceMb(null, CREATOR_PLAN_MB, BASE_MB)).toBe(CREATOR_PLAN_MB);
    expect(resolveStorageAllowanceMb(undefined, CREATOR_PLAN_MB, BASE_MB)).toBe(CREATOR_PLAN_MB);
    expect(resolveStorageAllowanceMb(-5, CREATOR_PLAN_MB, BASE_MB)).toBe(CREATOR_PLAN_MB);
  });

  it("falls back to the base allowance when the plans table has no row", () => {
    expect(resolveStorageAllowanceMb(0, null, BASE_MB)).toBe(BASE_MB);
    expect(resolveStorageAllowanceMb(0, undefined, BASE_MB)).toBe(BASE_MB);
  });

  // Storage add-ons are cycle-bound: a lapsed add-on must revert to the plan's included GB.
  const now = Date.UTC(2026, 9, 14);
  const future = new Date(now + 5 * 86400000).toISOString();
  const past = new Date(now - 5 * 86400000).toISOString();

  it("honours an add-on whose cycle has not lapsed", () => {
    expect(resolveStorageAllowanceMb(1000, CREATOR_PLAN_MB, BASE_MB, future, now)).toBe(
      1000 * 1024,
    );
  });

  it("reverts to the plan allowance once the add-on has lapsed", () => {
    expect(resolveStorageAllowanceMb(1000, CREATOR_PLAN_MB, BASE_MB, past, now)).toBe(
      CREATOR_PLAN_MB,
    );
  });

  it("treats a null/undefined expiry as never-expiring (grandfathered)", () => {
    expect(resolveStorageAllowanceMb(1000, CREATOR_PLAN_MB, BASE_MB, null, now)).toBe(1000 * 1024);
    expect(resolveStorageAllowanceMb(1000, CREATOR_PLAN_MB, BASE_MB, undefined, now)).toBe(
      1000 * 1024,
    );
  });
});

describe("storage add-on activity + expiry math", () => {
  const now = Date.UTC(2026, 9, 14);

  it("is inactive without an add-on regardless of expiry", () => {
    expect(isStorageAddonActive(0, null, now)).toBe(false);
    expect(isStorageAddonActive(0, new Date(now + 86400000).toISOString(), now)).toBe(false);
  });

  it("is active when gb>0 and expiry is null (grandfathered) or in the future", () => {
    expect(isStorageAddonActive(1000, null, now)).toBe(true);
    expect(isStorageAddonActive(1000, new Date(now + 86400000).toISOString(), now)).toBe(true);
  });

  it("is inactive when the expiry is in the past", () => {
    expect(isStorageAddonActive(1000, new Date(now - 1).toISOString(), now)).toBe(false);
  });

  it("fails open on an unparseable expiry (never silently strips paid storage)", () => {
    expect(isStorageAddonActive(1000, "not-a-date", now)).toBe(true);
  });

  it("computes a 30-day monthly and 365-day yearly cycle", () => {
    expect(computeStorageExpiresAt("monthly", now)).toBe(
      new Date(now + 30 * 86400000).toISOString(),
    );
    expect(computeStorageExpiresAt("yearly", now)).toBe(
      new Date(now + 365 * 86400000).toISOString(),
    );
  });
});
