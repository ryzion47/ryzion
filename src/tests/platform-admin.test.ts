/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi } from "vitest";

// Mock TanStack Start server function builder
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    createServerFn: vi.fn().mockImplementation(() => {
      let validator: any = null;
      const builder = {
        middleware: vi.fn().mockImplementation(() => builder),
        validator: vi.fn().mockImplementation((val) => {
          validator = val;
          return builder;
        }),
        handler: vi.fn().mockImplementation((handlerFn) => {
          const fn = async (args: any) => {
            let payload = args;
            if (args && typeof args === "object" && "data" in args) {
              payload = args.data;
            }
            if (validator) {
              validator(payload);
            }
            return handlerFn({
              data: payload,
              context: {
                userId: "admin-super-id",
                supabase: {
                  rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
                },
              },
            });
          };
          return fn;
        }),
      };
      return builder;
    }),
  };
});

vi.mock("@tanstack/react-start/server", () => {
  return {
    getRequest: vi.fn().mockReturnValue({
      headers: {
        get: vi.fn().mockReturnValue("mock-user-agent"),
      },
    }),
  };
});

// Mock Supabase Admin Client
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: vi.fn().mockImplementation((table) => {
      const queryBuilder: any = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        // Asset totals are read a page at a time now (ISSUE-076).
        range: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: "test-user-id", email: "client@test.com" },
          error: null,
        }),
        single: vi.fn().mockResolvedValue({
          data: { id: "test-user-id", email: "client@test.com", full_name: "Test Client" },
          error: null,
        }),
        insert: vi.fn().mockImplementation(() => ({
          select: vi.fn().mockImplementation(() => ({
            single: vi.fn().mockResolvedValue({ data: { id: "purchase-123" }, error: null }),
          })),
          then: vi
            .fn()
            .mockImplementation((resolve) => resolve({ data: [{ id: "aud-1" }], error: null })),
        })),
        update: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        upsert: vi.fn().mockResolvedValue({ error: null }),
        delete: vi.fn().mockReturnThis(),
        then: vi.fn().mockImplementation((resolve) => resolve({ data: [], count: 5, error: null })),
      };
      return queryBuilder;
    }),
    auth: {
      admin: {
        listUsers: vi.fn().mockResolvedValue({
          data: {
            users: [
              {
                id: "test-user-id",
                email: "client@test.com",
                email_confirmed_at: "2026-07-20T00:00:00Z",
              },
            ],
          },
          error: null,
        }),
        getUserById: vi.fn().mockResolvedValue({
          data: { user: { id: "test-user-id", email: "client@test.com" } },
          error: null,
        }),
        updateUserById: vi.fn().mockResolvedValue({ data: {}, error: null }),
      },
    },
  },
}));

import {
  adminListCustomers,
  adminGetCustomerDetails,
  adminCustomerAction,
  adminSubscriptionAction,
  adminGrantPurchase,
  adminStartImpersonation,
  adminExitImpersonation,
  adminUpdateUserModules,
} from "../lib/platform-admin.functions";

describe("Platform Administration Unit Tests", () => {
  test("adminListCustomers returns customers list for Platform Admin", async () => {
    const res = await adminListCustomers();
    expect(Array.isArray(res)).toBe(true);
  });

  test("adminGetCustomerDetails fetches 11-tab dataset for customer", async () => {
    const res = await adminGetCustomerDetails({ data: { userId: "test-user-id" } });
    expect(res.profile).toBeDefined();
    expect(res.subscriptions).toBeDefined();
    expect(res.purchases).toBeDefined();
    expect(res.invitations).toBeDefined();
    expect(res.billing).toBeDefined();
    expect(res.storage).toBeDefined();
    expect(res.sessions).toBeDefined();
    expect(res.permissions).toBeDefined();
    expect(res.modules).toBeDefined();
    expect(res.audit).toBeDefined();
    expect(res.notifications).toBeDefined();
  });

  test("adminCustomerAction executes suspend and unlock actions", async () => {
    const suspendRes = await adminCustomerAction({
      data: { userId: "test-user-id", action: "suspend" },
    });
    expect(suspendRes.ok).toBe(true);

    const unlockRes = await adminCustomerAction({
      data: { userId: "test-user-id", action: "unlock_account" },
    });
    expect(unlockRes.ok).toBe(true);
  });

  test("adminSubscriptionAction processes subscription upgrades and plan extensions with reason", async () => {
    const upgradeRes = await adminSubscriptionAction({
      data: {
        userId: "test-user-id",
        action: "upgrade",
        targetPlan: "STUDIO",
        reason: "Customer requested upgrade",
      },
    });
    expect(upgradeRes.ok).toBe(true);
    expect(upgradeRes.plan).toBe("STUDIO");

    const extendRes = await adminSubscriptionAction({
      data: {
        userId: "test-user-id",
        action: "extend",
        extendDays: 30,
        reason: "Compensatory extension",
      },
    });
    expect(extendRes.ok).toBe(true);
  });

  test("adminGrantPurchase processes offline payments with mandatory reference number and reason", async () => {
    const res = await adminGrantPurchase({
      data: {
        userId: "test-user-id",
        itemType: "Publish Invitation",
        amount: 499,
        paymentMethod: "UPI",
        referenceNumber: "UPI/9840192401",
        reason: "Offline payment received via PhonePe QR",
      },
    });
    expect(res.ok).toBe(true);
    expect(res.invoiceId).toMatch(/^INV-/);
  });

  test("adminGrantPurchase validates mandatory fields", async () => {
    await expect(
      adminGrantPurchase({
        data: {
          userId: "test-user-id",
          itemType: "Premium Invitation",
          amount: 899,
          paymentMethod: "Cash",
          referenceNumber: "",
          reason: "",
        },
      }),
    ).rejects.toThrow();
  });

  test("adminStartImpersonation & adminExitImpersonation start and end impersonation sessions cleanly", async () => {
    const startRes = await adminStartImpersonation({
      data: { targetUserId: "test-user-id", reason: "Debugging invitation rendering" },
    });
    expect(startRes.ok).toBe(true);
    expect(startRes.impersonatedUser.email).toBe("client@test.com");

    const exitRes = await adminExitImpersonation();
    expect(exitRes.ok).toBe(true);
  });

  test("adminUpdateUserModules updates per-user module permissions", async () => {
    const res = await adminUpdateUserModules({
      data: { userId: "test-user-id", disabledModules: ["crm", "finance"] },
    });
    expect(res.ok).toBe(true);
    expect(res.disabledModules).toEqual(["crm", "finance"]);
  });
});
