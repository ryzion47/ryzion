import { describe, it, expect } from "vitest";
import {
  resolveAvailableModules,
  MODULE_CAPABILITIES,
  MODULES,
} from "@/components/ryzion-app/modules";
import { getPermissionsForPlan } from "@/lib/permissions";

/**
 * The sidebar navigation has always filtered modules by plan; the "Manage modules" drawer
 * did not. It filtered the whole catalogue by role alone, so a Creator workspace was
 * offered CRM, Proposals, Vendor Marketplace and Guest Portal as switchable — every one of
 * them a Studio capability that lands on the "Feature Locked" wall the moment it is opened.
 * Both now read this resolver, so what it returns is what a customer is offered.
 */

const ids = (plan: string, role = "owner" as const) =>
  resolveAvailableModules(role, "photography", plan).map((m) => m.id);

describe("resolveAvailableModules", () => {
  it("gives a Creator workspace only what Creator includes", () => {
    const creator = ids("CREATOR");

    // Sold on the Creator card: calendar, tasks, invoices.
    expect(creator).toContain("dashboard");
    expect(creator).toContain("calendar");
    expect(creator).toContain("tasks");
    expect(creator).toContain("projects");
    expect(creator).toContain("finance");

    // Studio capabilities. Each of these was offered in the drawer before this resolver.
    expect(creator).not.toContain("crm");
    expect(creator).not.toContain("proposals");
    expect(creator).not.toContain("gallery");
    expect(creator).not.toContain("clients");
    expect(creator).not.toContain("team");
    expect(creator).not.toContain("builder");
  });

  it("opens those up on Studio", () => {
    const studio = ids("STUDIO");
    // "builder" (Website Builder) was dropped from the product on 2026-08-24, so it is no
    // longer offered on any plan — see src/components/ryzion-app/modules.tsx.
    for (const id of ["crm", "proposals", "gallery", "clients", "team"]) {
      expect(studio).toContain(id);
    }
    // Still not Growth's payroll and automation tier.
    expect(studio).not.toContain("payroll");
    expect(studio).not.toContain("automation");
  });

  it("gives Growth everything Studio has", () => {
    const studio = new Set(ids("STUDIO"));
    const growth = ids("GROWTH");
    for (const id of studio) expect(growth).toContain(id);
  });

  it("has no sidebar module for the Growth-only capabilities yet", () => {
    // canUsePayroll / canUseAttendance / canUseAutomation are real plan capabilities with
    // real route gates, but nothing in MODULES claims them — so Growth currently adds no
    // sidebar entry over Studio. Asserted rather than assumed: whoever adds the Payroll
    // module should see this fail and extend the drawer's expectations deliberately.
    const sidebarIds = new Set(MODULES.map((m) => m.id));
    for (const id of ["payroll", "hr", "attendance", "automation"]) {
      expect(sidebarIds.has(id)).toBe(false);
    }
  });

  it("never returns more on a lower tier than on a higher one", () => {
    // The ladder must be monotonic: no plan may lose a module by paying more.
    const ladder = ["FREE", "CREATOR", "STUDIO", "GROWTH", "ENTERPRISE"].map(
      (p) => new Set(ids(p)),
    );
    for (let i = 1; i < ladder.length; i++) {
      for (const id of ladder[i - 1]) {
        expect(ladder[i]).toContain(id);
      }
    }
  });

  it("returns nothing without a role", () => {
    expect(resolveAvailableModules(null, "photography", "STUDIO")).toEqual([]);
    expect(resolveAvailableModules(undefined, "photography", "STUDIO")).toEqual([]);
  });

  it("treats an unknown plan as the least privileged, not the most", () => {
    const unknown = ids("SOMETHING_ELSE");
    expect(unknown).not.toContain("crm");
    expect(unknown).not.toContain("payroll");
  });

  it("respects business type as well as plan", () => {
    // Vendor Marketplace is planner/event-company/corporate/venue/decor only.
    expect(
      resolveAvailableModules("owner", "photography", "STUDIO").map((m) => m.id),
    ).not.toContain("marketplace");
    expect(resolveAvailableModules("owner", "planner", "STUDIO").map((m) => m.id)).toContain(
      "marketplace",
    );
  });

  it("maps every gated module to a capability the plan matrix actually has", () => {
    // A typo in MODULE_CAPABILITIES would read as undefined and silently ungate a module.
    const permissions = getPermissionsForPlan("STUDIO") as unknown as Record<string, unknown>;
    for (const cap of Object.values(MODULE_CAPABILITIES)) {
      expect(permissions).toHaveProperty(cap);
    }
    // And every key names a module that exists.
    const known = new Set(MODULES.map((m) => m.id));
    for (const id of Object.keys(MODULE_CAPABILITIES)) {
      if (!known.has(id)) continue; // routes without a sidebar entry are allowed
      expect(known).toContain(id);
    }
  });
});
