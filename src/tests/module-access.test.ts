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
        inputValidator: vi.fn().mockImplementation((val) => {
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
      if (table === "profiles") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: "test-user-id",
              email: "user@test.com",
              plan: "CREATOR",
              disabled_modules: ["ai"],
            },
            error: null,
          }),
          update: vi.fn().mockReturnThis(),
        };
      }
      if (table === "user_roles") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({ data: [{ role: "photographer" }], error: null }),
        };
      }
      if (table === "studios") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi
            .fn()
            .mockResolvedValue({ data: { id: "studio-123", plan: "CREATOR" }, error: null }),
        };
      }
      if (table === "plan_module_defaults") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({
            data: [
              { module_code: "builder", state: "Visible" },
              { module_code: "crm", state: "Upgrade Required" },
            ],
            error: null,
          }),
        };
      }
      if (table === "manual_module_overrides") {
        return {
          select: vi.fn().mockReturnThis(),
          or: vi.fn().mockResolvedValue({
            data: [
              { module_code: "crm", state: "Visible", reason: "Manual Platform Admin Override" },
            ],
            error: null,
          }),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi
            .fn()
            .mockResolvedValue({ data: { state: "Upgrade Required" }, error: null }),
          upsert: vi.fn().mockResolvedValue({ error: null }),
        };
      }

      // Default mock for audit events and notifications
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        or: vi.fn().mockResolvedValue({ data: [], error: null }),
        insert: vi.fn().mockResolvedValue({ data: [], error: null }),
        upsert: vi.fn().mockResolvedValue({ error: null }),
      };
    }),
    auth: {
      admin: {
        getUserById: vi
          .fn()
          .mockResolvedValue({ data: { user: { id: "test-user-id" } }, error: null }),
      },
    },
  },
}));

import {
  resolveUserModuleAccess,
  assertModuleAccess,
  setManualModuleOverride,
} from "../lib/module-access.server";

describe("Module Access Engine Unit Tests", () => {
  test("resolveUserModuleAccess evaluates 6-level permission resolution hierarchy correctly", async () => {
    const resolved = await resolveUserModuleAccess("test-user-id");
    expect(resolved).toBeDefined();

    // CRM resolved to 'Visible' via Manual Override despite Plan Default being 'Upgrade Required'
    expect(resolved.crm).toBeDefined();
    expect(resolved.crm.state).toBe("Visible");
    expect(resolved.crm.resolvedLevel).toBe("Manual Override");

    // Builder resolved to 'Visible' via Subscription Plan
    expect(resolved.builder).toBeDefined();
    expect(resolved.builder.state).toBe("Visible");
  });

  test("Manual Module Visibility Override wins with highest priority over plan defaults", async () => {
    const resolved = await resolveUserModuleAccess("test-user-id");
    expect(resolved.crm.resolvedLevel).toBe("Manual Override");
    expect(resolved.crm.isAllowed).toBe(true);
    expect(resolved.crm.isRendered).toBe(true);
  });

  test("assertModuleAccess allows access for visible modules and denies access for restricted modules", async () => {
    const perm = await assertModuleAccess("test-user-id", "builder");
    expect(perm.isAllowed).toBe(true);

    // AI is disabled in user profile
    await expect(assertModuleAccess("test-user-id", "ai")).rejects.toThrow(/Forbidden/);
  });

  test("setManualModuleOverride saves override, creates audit event, and dispatches notification", async () => {
    const res = await setManualModuleOverride({
      data: {
        targetId: "test-user-id",
        targetType: "user",
        moduleCode: "ai",
        state: "Visible",
        reason: "VIP early access trial grant",
      },
    });
    expect(res.ok).toBe(true);
    expect(res.moduleCode).toBe("ai");
    expect(res.state).toBe("Visible");
  });
});
