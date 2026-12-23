import { describe, expect, it, vi } from "vitest";
import { readWorkspace, renameWorkspace } from "@/lib/workspace-name.server";

/** A tiny in-memory stand-in for the service-role client: select/update with .eq filters. */
function fakeDb(tables: Record<string, Record<string, unknown>[]>) {
  const updates: {
    table: string;
    values: Record<string, unknown>;
    where: Record<string, unknown>;
  }[] = [];
  const admin = {
    from(table: string) {
      const where: Record<string, unknown> = {};
      const rows = () =>
        (tables[table] ?? []).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v));
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => {
          where[k] = v;
          return q;
        },
        maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
        update: (values: Record<string, unknown>) => ({
          eq: (k: string, v: unknown) => {
            where[k] = v;
            updates.push({ table, values, where: { ...where } });
            for (const r of rows()) Object.assign(r, values);
            return Promise.resolve({ error: null });
          },
        }),
      };
      return q;
    },
  };
  return { admin, updates, tables };
}

const base = (role: string) => ({
  profiles: [{ id: "u1", current_organization_id: "o1" }],
  organizations: [{ id: "o1", name: "Riyaz" }],
  organization_members: [{ organization_id: "o1", user_id: "u1", role }],
  studios: [{ id: "o1", name: "Riyaz" }],
});

describe("renameWorkspace", () => {
  it("renames the workspace clients see, and its platform-admin copy, for the owner", async () => {
    const db = fakeDb(base("owner"));
    await expect(renameWorkspace(db.admin, "u1", "  Munna Vaddi  ")).resolves.toBe(true);
    expect(db.tables.organizations[0].name).toBe("Munna Vaddi");
    expect(db.tables.studios[0].name).toBe("Munna Vaddi");
  });

  it("lets an admin rename too", async () => {
    const db = fakeDb(base("admin"));
    await expect(renameWorkspace(db.admin, "u1", "New Studio")).resolves.toBe(true);
  });

  it("refuses other roles without touching the workspace", async () => {
    const db = fakeDb(base("staff"));
    await expect(renameWorkspace(db.admin, "u1", "Hijack")).resolves.toBe(false);
    expect(db.updates).toHaveLength(0);
    expect(db.tables.organizations[0].name).toBe("Riyaz");
  });

  it("does nothing for a blank name", async () => {
    const db = fakeDb(base("owner"));
    await expect(renameWorkspace(db.admin, "u1", "   ")).resolves.toBeNull();
    expect(db.updates).toHaveLength(0);
  });

  it("returns false when the user has no workspace", async () => {
    const db = fakeDb({
      ...base("owner"),
      profiles: [{ id: "u1", current_organization_id: null }],
    });
    await expect(renameWorkspace(db.admin, "u1", "X")).resolves.toBe(false);
  });

  it("still counts as renamed if only the platform-admin copy fails", async () => {
    const db = fakeDb(base("owner"));
    const from = db.admin.from.bind(db.admin);
    db.admin.from = (table: string) =>
      table === "studios"
        ? ({
            update: () => ({ eq: () => Promise.resolve({ error: { message: "nope" } }) }),
          } as never)
        : from(table);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(renameWorkspace(db.admin, "u1", "Munna Vaddi")).resolves.toBe(true);
    expect(db.tables.organizations[0].name).toBe("Munna Vaddi");
    spy.mockRestore();
  });
});

describe("readWorkspace", () => {
  it("returns the workspace name and the user's role", async () => {
    const db = fakeDb(base("owner"));
    await expect(readWorkspace(db.admin, "u1")).resolves.toEqual({
      id: "o1",
      name: "Riyaz",
      role: "owner",
    });
  });

  it("returns null for someone who isn't a member", async () => {
    const db = fakeDb({ ...base("owner"), organization_members: [] });
    await expect(readWorkspace(db.admin, "u1")).resolves.toBeNull();
  });
});
