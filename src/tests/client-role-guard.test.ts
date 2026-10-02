import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Regression guard for the client-portal CRM leak.
 *
 * A converted CRM client is created inside the studio's OWN organization, so its
 * `current_organization_id` is a CRM-enabled org and it sails through
 * `assertModuleAccess(userId, "crm")` — that check is plan-based, never
 * role-based. getCrmBoard / getUpcomingWeddings then read every lead in the org
 * via the service-role client (bypassing RLS). Verified live: signed in as a
 * client, getCrmBoard returned the studio's entire pipeline — every other
 * couple's email, budget and notes — in the network payload. assertNotClientRole
 * is the server-side gate every studio-only CRM serverFn now calls. These lock
 * in the role decision off the same `user_roles` source the convert flow writes.
 */

// The user_roles rows the mocked service-role client returns for the queried user.
let rolesResult: Array<{ role: string }> = [];

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table !== "user_roles") throw new Error(`unexpected table ${table}`);
      return {
        select: () => ({
          eq: () => Promise.resolve({ data: rolesResult, error: null }),
        }),
      };
    },
  },
}));

import { assertNotClientRole, assertStaffCanMutate } from "../lib/staff-guard.server";

describe("assertNotClientRole (studio-only CRM guard)", () => {
  beforeEach(() => {
    rolesResult = [];
  });

  it("throws for a client-role caller — the exact leak that was open", async () => {
    rolesResult = [{ role: "client" }];
    await expect(assertNotClientRole("client-uid")).rejects.toThrow(/client accounts/i);
  });

  it("passes for the studio owner (no client role)", async () => {
    rolesResult = [{ role: "owner" }];
    await expect(assertNotClientRole("owner-uid")).resolves.toBeUndefined();
  });

  it("passes for staff — staff are studio members; only destructive writes are gated, elsewhere", async () => {
    rolesResult = [{ role: "staff" }];
    await expect(assertNotClientRole("staff-uid")).resolves.toBeUndefined();
  });

  it("passes when the user carries no role rows at all", async () => {
    rolesResult = [];
    await expect(assertNotClientRole("no-roles-uid")).resolves.toBeUndefined();
  });

  it("blocks a client even when they also carry another role", async () => {
    rolesResult = [{ role: "member" }, { role: "client" }];
    await expect(assertNotClientRole("dual-uid")).rejects.toThrow();
  });

  it("the sibling staff guard still fires off the same table — shared-shape regression", async () => {
    rolesResult = [{ role: "staff" }];
    await expect(assertStaffCanMutate("staff-uid", "delete this lead")).rejects.toThrow();
    rolesResult = [{ role: "owner" }];
    await expect(assertStaffCanMutate("owner-uid", "delete this lead")).resolves.toBeUndefined();
  });
});
