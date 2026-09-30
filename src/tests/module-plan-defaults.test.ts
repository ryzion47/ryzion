import { describe, it, expect } from "vitest";
import { platformDefaultModuleState, MODULE_CODE_CAPABILITY } from "@/lib/module-plan-defaults";
import { getPermissionsForPlan } from "@/lib/permissions";

/**
 * Server-side module entitlement (assertModuleAccess) resolves each module's
 * Platform Default through platformDefaultModuleState. This used to be a blanket
 * "Visible": `plan_module_defaults` is seeded only with the LEGACY plan codes
 * (Free/Professional/Business/Enterprise), but resolveUserModuleAccess normalizes
 * the org plan to the CURRENT codes (Creator/Studio/Growth) before the lookup, so
 * every paid plan matched no rows and fell through to Visible — letting a caller
 * invoke premium serverFns above their tier by calling the API directly. These
 * lock in the plan-aware default.
 */
describe("platformDefaultModuleState (server Platform Default gate)", () => {
  it("locks premium modules on FREE", () => {
    for (const code of ["crm", "gallery", "ai", "team", "client-portal"]) {
      expect(platformDefaultModuleState(code, "FREE")).toBe("Upgrade Required");
    }
  });

  it("gates by the NEW plan codes — the exact regression that was open", () => {
    // Creator: finance included, Studio/Growth capabilities are not.
    expect(platformDefaultModuleState("finance", "CREATOR")).toBe("Visible");
    expect(platformDefaultModuleState("crm", "CREATOR")).toBe("Upgrade Required");
    expect(platformDefaultModuleState("gallery", "CREATOR")).toBe("Upgrade Required");
    expect(platformDefaultModuleState("ai", "CREATOR")).toBe("Upgrade Required");

    // Studio: CRM/gallery/finance/portals yes; AI (Growth) no.
    expect(platformDefaultModuleState("crm", "STUDIO")).toBe("Visible");
    expect(platformDefaultModuleState("gallery", "STUDIO")).toBe("Visible");
    expect(platformDefaultModuleState("finance", "STUDIO")).toBe("Visible");
    expect(platformDefaultModuleState("team", "STUDIO")).toBe("Visible");
    expect(platformDefaultModuleState("ai", "STUDIO")).toBe("Upgrade Required");

    // Growth: everything above plus AI.
    expect(platformDefaultModuleState("ai", "GROWTH")).toBe("Visible");
    expect(platformDefaultModuleState("crm", "GROWTH")).toBe("Visible");
  });

  it("leaves base (non-plan-gated) modules Visible on every plan", () => {
    for (const plan of ["FREE", "CREATOR", "STUDIO", "GROWTH", "ENTERPRISE"]) {
      expect(platformDefaultModuleState("dashboard", plan)).toBe("Visible");
      expect(platformDefaultModuleState("projects", plan)).toBe("Visible");
      expect(platformDefaultModuleState("calendar", plan)).toBe("Visible");
      expect(platformDefaultModuleState("settings", plan)).toBe("Visible");
    }
  });

  it("treats an unknown or missing plan as least privileged, not most", () => {
    expect(platformDefaultModuleState("crm", "SOMETHING_ELSE")).toBe("Upgrade Required");
    expect(platformDefaultModuleState("ai", null)).toBe("Upgrade Required");
    expect(platformDefaultModuleState("crm", undefined)).toBe("Upgrade Required");
  });

  it("maps every gated module to a real capability on the plan matrix", () => {
    // A typo in the map would read as undefined and silently leave a module Visible.
    const perms = getPermissionsForPlan("STUDIO") as unknown as Record<string, unknown>;
    for (const cap of Object.values(MODULE_CODE_CAPABILITY)) {
      expect(perms).toHaveProperty(cap);
    }
  });
});
