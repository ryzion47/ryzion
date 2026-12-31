/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * QA run 5 deferred issues (31 Dec 2026).
 * ISSUE-107: couple names saved as "Lakshmi & × Arvind".
 * ISSUE-108: studio portal clients listed as "STARTER (₹499) PAID" in the superadmin console.
 */
import { describe, test, expect, vi } from "vitest";
import { cleanPartnerName, coupleLabel, splitCoupleName } from "@/lib/couple-name";

// A tiny in-memory PostgREST stand-in: enough of select/eq/in/order/range for the list fn.
const db: Record<string, any[]> = {
  invitation_accounts: [
    { id: "a1", user_id: "u-studio-client", bride_name: "Lakshmi", groom_name: "Arvind" },
    { id: "a2", user_id: "u-direct", bride_name: "Sneha", groom_name: "Aarav" },
  ],
  profiles: [
    { id: "u-studio-client", email: "lakshmi@example.com", full_name: "Lakshmi × Arvind" },
    { id: "u-direct", email: "sneha@example.com", full_name: "Sneha & Aarav" },
  ],
  crm_leads: [{ client_user_id: "u-studio-client", organization_id: "org-studio" }],
  organizations: [
    { id: "org-studio", name: "QA Lens Studio Pro" },
    { id: "org-wedding", name: "Sneha & Aarav's Wedding" },
  ],
};

function query(table: string) {
  let rows = [...(db[table] ?? [])];
  let lo = 0;
  let hi = Infinity;
  const b: any = {
    select: () => b,
    order: () => b,
    eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), b),
    in: (c: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[c]))), b),
    range: (f: number, t: number) => ((lo = f), (hi = t), b),
    then: (ok: any, bad: any) =>
      Promise.resolve({ data: rows.slice(lo, hi + 1), error: null }).then(ok, bad),
  };
  return b;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => query(t) },
}));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    createServerFn: () => {
      const builder: any = {
        middleware: () => builder,
        validator: () => builder,
        handler: (fn: any) => (args: any) =>
          fn({
            data: args?.data,
            context: {
              userId: "superadmin",
              supabase: { rpc: async () => ({ data: true, error: null }) },
            },
          }),
      };
      return builder;
    },
  };
});

describe("ISSUE-107 — couple names split on ×, x, and, weds", () => {
  test("the separators the old parsers missed", () => {
    expect(splitCoupleName("Lakshmi × Arvind")).toEqual({ bride: "Lakshmi", groom: "Arvind" });
    expect(splitCoupleName("Lakshmi×Arvind")).toEqual({ bride: "Lakshmi", groom: "Arvind" });
    expect(splitCoupleName("Lakshmi x Arvind")).toEqual({ bride: "Lakshmi", groom: "Arvind" });
    expect(splitCoupleName("Meera weds Kabir")).toEqual({ bride: "Meera", groom: "Kabir" });
  });

  test("the separators that already worked still do", () => {
    expect(splitCoupleName("Priya Rao & Rahul Shah")).toEqual({
      bride: "Priya Rao",
      groom: "Rahul Shah",
    });
    expect(splitCoupleName("Asha and Dev")).toEqual({ bride: "Asha", groom: "Dev" });
    expect(splitCoupleName("Asha / Dev")).toEqual({ bride: "Asha", groom: "Dev" });
    expect(splitCoupleName("Asha + Dev")).toEqual({ bride: "Asha", groom: "Dev" });
  });

  test("words are only separators on their own: names containing x / and stay whole", () => {
    expect(splitCoupleName("Alexandra & Anand")).toEqual({ bride: "Alexandra", groom: "Anand" });
    expect(splitCoupleName("Xavier Fernandes", { splitOnSpace: false })).toEqual({
      bride: "Xavier Fernandes",
      groom: "Groom",
    });
  });

  test("no separator: first word / rest by default, whole name when splitOnSpace is off", () => {
    expect(splitCoupleName("Ravi Kumar")).toEqual({ bride: "Ravi", groom: "Kumar" });
    expect(splitCoupleName("Ravi Kumar", { splitOnSpace: false })).toEqual({
      bride: "Ravi Kumar",
      groom: "Groom",
    });
    expect(splitCoupleName("   ")).toEqual({ bride: "Bride", groom: "Groom" });
    expect(splitCoupleName(null)).toEqual({ bride: "Bride", groom: "Groom" });
  });

  test("rows saved before the fix display cleanly", () => {
    expect(cleanPartnerName("× Arvind")).toBe("Arvind");
    expect(cleanPartnerName("& Rahul")).toBe("Rahul");
    expect(coupleLabel("Lakshmi", "× Arvind")).toBe("Lakshmi & Arvind");
    expect(coupleLabel("Asha", "")).toBe("Asha");
    expect(coupleLabel(null, null)).toBe("Bride & Groom");
  });
});

describe("ISSUE-108 — studio clients are tagged in the invitation list", () => {
  test("a client linked from a studio's lead carries the studio; a direct customer doesn't", async () => {
    const { adminListInvitationAccounts } = await import("@/lib/platform-admin.functions");
    const rows: any[] = await (adminListInvitationAccounts as any)({});
    const byUser = Object.fromEntries(rows.map((r) => [r.user_id, r]));
    expect(byUser["u-studio-client"].studio_client_of).toBe("QA Lens Studio Pro");
    expect(byUser["u-direct"].studio_client_of).toBeNull();
    expect(byUser["u-direct"].profiles?.email).toBe("sneha@example.com");
  });
});
