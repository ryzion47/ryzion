// TODO-17 — exhaustive GoTrue paging.
//
// The defect only appears past the first page, which no environment here can
// reproduce: dev holds 8 profiles. So the page boundary is simulated. The
// assertions that matter are the two that describe the original bug — a user
// beyond the boundary must not come back missing, because the admin console
// reads a missing user as "not suspended, not verified".
import { describe, test, expect, vi } from "vitest";
import { listAllAuthUsers, authUsersById, findAuthUserByEmail } from "@/lib/auth-users.server";

type FakeUser = Record<string, unknown>;

function makeUsers(n: number, offset = 0): FakeUser[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `user-${offset + i}`,
    email: `user${offset + i}@example.test`,
    banned_until: null,
    last_sign_in_at: null,
    email_confirmed_at: "2026-01-01T00:00:00Z",
    phone_confirmed_at: null,
    created_at: "2026-01-01T00:00:00Z",
  }));
}

/** A GoTrue stand-in that serves `total` users, clamping perPage to `serverPageSize`
 *  the way GoTrue itself does. */
function fakeAdmin(total: number, serverPageSize = 200) {
  const all = makeUsers(total);
  const listUsers = vi.fn(async ({ page, perPage }: { page: number; perPage: number }) => {
    const size = Math.min(perPage, serverPageSize);
    const start = (page - 1) * size;
    return { data: { users: all.slice(start, start + size) }, error: null };
  });
  return { admin: { auth: { admin: { listUsers } } }, listUsers, all };
}

describe("listAllAuthUsers", () => {
  test("returns every user when the server clamps perPage below the request", () => {
    // This is the exact shape of the original bug: ask for 1000, get 200 back,
    // and stopping there loses 251 users.
    const { admin } = fakeAdmin(451, 200);
    return expect(listAllAuthUsers(admin)).resolves.toHaveLength(451);
  });

  test("a user past the old 200 boundary is present, with their real fields", async () => {
    const { admin } = fakeAdmin(451, 200);
    const users = await listAllAuthUsers(admin);
    const late = users.find((u) => u.id === "user-300");

    // Under the old code this was `undefined`, and every consumer read that as
    // "not banned / not verified" rather than "not loaded".
    expect(late).toBeDefined();
    expect(late?.email).toBe("user300@example.test");
    expect(late?.email_confirmed_at).toBe("2026-01-01T00:00:00Z");
  });

  test("stops on the first empty page, not on a short one", async () => {
    const { admin, listUsers } = fakeAdmin(451, 200);
    await listAllAuthUsers(admin);
    // 200 + 200 + 51 + 0 — the short third page must not end the loop.
    expect(listUsers).toHaveBeenCalledTimes(4);
  });

  test("an exact multiple of the page size still terminates", async () => {
    const { admin, listUsers } = fakeAdmin(400, 200);
    await expect(listAllAuthUsers(admin)).resolves.toHaveLength(400);
    expect(listUsers).toHaveBeenCalledTimes(3);
  });

  test("an empty project yields an empty list in one call", async () => {
    const { admin, listUsers } = fakeAdmin(0, 200);
    await expect(listAllAuthUsers(admin)).resolves.toEqual([]);
    expect(listUsers).toHaveBeenCalledTimes(1);
  });

  test("throws rather than returning a partial list", async () => {
    // A truncated list is what misreported suspension state, so a mid-page
    // failure must not degrade into "fewer users".
    const listUsers = vi.fn(async ({ page }: { page: number; perPage: number }) =>
      page === 1
        ? { data: { users: makeUsers(200) }, error: null }
        : { data: null, error: { message: "upstream timeout" } },
    );
    const admin = { auth: { admin: { listUsers } } };

    await expect(listAllAuthUsers(admin)).rejects.toThrow(/page 2.*upstream timeout/);
  });
});

describe("authUsersById", () => {
  test("keys every user across every page", async () => {
    const { admin } = fakeAdmin(451, 200);
    const map = await authUsersById(admin);
    expect(map.size).toBe(451);
    expect(map.get("user-300")?.email).toBe("user300@example.test");
    expect(map.get("user-450")).toBeDefined();
  });
});

describe("findAuthUserByEmail", () => {
  test("finds a user that sits past the first page", async () => {
    const { admin } = fakeAdmin(451, 200);
    await expect(findAuthUserByEmail(admin, "user300@example.test")).resolves.toMatchObject({
      id: "user-300",
    });
  });

  test("matches case-insensitively", async () => {
    const { admin } = fakeAdmin(451, 200);
    await expect(findAuthUserByEmail(admin, "USER300@EXAMPLE.TEST")).resolves.toMatchObject({
      id: "user-300",
    });
  });

  test("returns undefined when the address is genuinely absent", async () => {
    const { admin } = fakeAdmin(451, 200);
    await expect(findAuthUserByEmail(admin, "nobody@example.test")).resolves.toBeUndefined();
  });
});
