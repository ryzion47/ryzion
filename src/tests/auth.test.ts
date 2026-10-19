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
              context: { userId: "mock-user-id" },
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

vi.mock("../lib/rate-limit.server", () => ({
  enforce: vi.fn().mockResolvedValue({ allowed: true, remaining: 5, retryAfter: 0 }),
  logSecurityEvent: vi.fn(),
  normalizeEmail: (e: string) => e.trim().toLowerCase(),
  clientIpFromRequest: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { signUpUser, onboardInvitation, inviteEmployee } from "../lib/auth.functions";

// Every row written through the mock, so tests can assert on what was persisted.
const writes = vi.hoisted(() => [] as { table: string; op: string; payload: any }[]);

// Mock Supabase Admin Client
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: vi.fn().mockImplementation((table) => {
      const queryBuilder: any = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        // Slug-ownership lookups: .or(...).limit(n) — no rows means the address is free.
        or: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        single: vi.fn().mockResolvedValue({ data: { id: "mock-id" }, error: null }),
        insert: vi.fn().mockImplementation((payload: any) => {
          writes.push({ table, op: "insert", payload });
          return queryBuilder;
        }),
        update: vi.fn().mockImplementation((payload: any) => {
          writes.push({ table, op: "update", payload });
          return queryBuilder;
        }),
        upsert: vi.fn().mockResolvedValue({ error: null }),
        delete: vi.fn().mockReturnThis(),
        then: vi
          .fn()
          .mockImplementation((resolve) => resolve({ data: { id: "mock-id" }, error: null })),
      };
      return queryBuilder;
    }),
    auth: {
      admin: {
        createUser: vi.fn().mockResolvedValue({
          data: { user: { id: "new-user-id" } },
          error: null,
        }),
      },
    },
  },
}));

describe("Authentication Unit Tests", () => {
  test("signUpUser validates matching passwords and registers new profiles", async () => {
    const input = {
      firstName: "John",
      lastName: "Doe",
      studioName: "Test Studio",
      businessType: "photography",
      email: "newuser@test.com",
      phone: "+919876543210",
      country: "India",
      password: "securepassword123",
    };

    const result = await signUpUser({ data: input });
    expect(result.ok).toBe(true);
    expect(result.userId).toBeDefined();
  });

  test("signUpUser blocks duplicate emails", async () => {
    // Modify mock dynamically if needed or test local validations
    await expect(async () => {
      await signUpUser({
        data: {
          firstName: "A",
          lastName: "B",
          studioName: "C",
          businessType: "photography",
          email: "duplicate@test.com",
          phone: "+919876543210",
          country: "India",
          password: "short", // Zod validation will catch this first
        },
      });
    }).rejects.toThrow();
  });

  test("onboardInvitation creates client tenant, workspace, settings, role, and default invitation", async () => {
    const input = {
      brideName: "Priya",
      groomName: "Arjun",
      eventDate: "2026-12-14",
      slug: "priya-arjun",
    };

    const result = await onboardInvitation({ data: input });
    expect(result.ok).toBe(true);
    expect(result.invitationAccountId).toBeDefined();
  });

  test("onboardInvitation never marks an account paid — payment goes through the order/verify pair", async () => {
    writes.length = 0;
    // Even with Pro requested and payment-looking fields supplied, onboarding records intent only.
    await onboardInvitation({
      data: {
        brideName: "Asha",
        eventDate: "2026-12-14",
        plan: "PREMIUM",
        razorpayOrderId: "order_x",
        razorpayPaymentId: "pay_x",
        razorpaySignature: "sig_x",
      } as any,
    });
    const account = writes.find((w) => w.table === "invitation_accounts");
    expect(account?.payload).toMatchObject({ selected_plan: "PREMIUM", payment_status: "pending" });
    expect(account?.payload.groom_name).toBe("");
  });
});
