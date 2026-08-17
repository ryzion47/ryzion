import { describe, it, expect } from "vitest";
import { getPermissionsForPlan, resolveStorageAllowanceMb } from "../lib/permissions";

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
});
