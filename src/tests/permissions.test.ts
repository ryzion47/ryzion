import { describe, it, expect } from "vitest";
import { getPermissionsForPlan } from "../lib/permissions";

describe("Ryzion Centralized Permission System (V3)", () => {
  it("should return correct capabilities for Creator plan", () => {
    const creator = getPermissionsForPlan("creator");
    expect(creator.canUseCRM).toBe(false);
    expect(creator.canUseWebsiteBuilder).toBe(false);
    expect(creator.canUseInvitations).toBe(false);
    expect(creator.canUseGallery).toBe(false);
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
    expect(enterprise.canUsePayroll).toBe(true);
    expect(enterprise.maxTeamMembers).toBe(99999);
    expect(enterprise.maxOrganizations).toBe(99999);
  });
});
