// Exhaustive listing of GoTrue auth users (TODO-17).
//
// Three callers used `admin.auth.admin.listUsers({ page: 1, perPage: 200 })` and
// treated the result as the whole user base. It is one page. The profiles list
// beside it comes from PostgREST and *is* complete, so past 200 auth users the
// two silently diverge — and because the join is a lookup with `?.`, the missing
// side reads as "no data" rather than an error:
//
//   status:         authUser?.banned_until ? "suspended" : "active"
//                   → a suspended account renders as active
//   email_verified: !!authUser?.email_confirmed_at
//                   → a verified account renders as unverified
//
// A superadmin looking at the console would see a banned user as in good
// standing. That is the bug worth fixing here; a paginated admin UI is a
// separate, UI-coupled change that belongs with TODO-11.
//
// The page loop stops on an empty page rather than on `length < pageSize`,
// because GoTrue silently clamps `perPage` to its own maximum — a short page is
// normal and must not be read as the end of the list.

/** The fields this app actually reads off a GoTrue user. */
export type AuthUserLite = {
  id: string;
  email: string | null;
  banned_until: string | null;
  last_sign_in_at: string | null;
  email_confirmed_at: string | null;
  phone_confirmed_at: string | null;
  created_at: string | null;
};

/** Minimal shape of the admin client, so callers can keep passing `supabaseAdmin as any`. */
type AdminAuthClient = {
  auth: {
    admin: {
      listUsers: (params: { page: number; perPage: number }) => Promise<{
        data: { users?: unknown[] } | null;
        error: { message: string } | null;
      }>;
    };
  };
};

const PAGE_SIZE = 1000;

/** Runaway guard: 200 pages is 200k users, far past anything this product will see
 *  before it needs a real paging UI. Hitting it means something is wrong. */
const MAX_PAGES = 200;

function toLite(u: Record<string, unknown>): AuthUserLite {
  return {
    id: String(u.id),
    email: (u.email as string) ?? null,
    banned_until: (u.banned_until as string) ?? null,
    last_sign_in_at: (u.last_sign_in_at as string) ?? null,
    email_confirmed_at: (u.email_confirmed_at as string) ?? null,
    phone_confirmed_at: (u.phone_confirmed_at as string) ?? null,
    created_at: (u.created_at as string) ?? null,
  };
}

/**
 * Every auth user, across as many pages as GoTrue needs.
 *
 * Throws on a page error instead of returning a partial list — a truncated list
 * here is what produced the misreported suspension state in the first place, so
 * failing loudly is the point.
 */
export async function listAllAuthUsers(admin: AdminAuthClient): Promise<AuthUserLite[]> {
  const out: AuthUserLite[] = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
    if (error) {
      throw new Error(`Failed to list auth users (page ${page}): ${error.message}`);
    }

    const users = (data?.users ?? []) as Record<string, unknown>[];
    if (users.length === 0) return out;

    for (const u of users) out.push(toLite(u));
  }

  console.warn(
    `[auth-users] stopped at the ${MAX_PAGES}-page cap with ${out.length} users; the list is truncated`,
  );
  return out;
}

/** Every auth user, keyed by id — the shape the admin consoles join against. */
export async function authUsersById(admin: AdminAuthClient): Promise<Map<string, AuthUserLite>> {
  const users = await listAllAuthUsers(admin);
  return new Map(users.map((u) => [u.id, u]));
}

/** Case-insensitive lookup by email, across every page. */
export async function findAuthUserByEmail(
  admin: AdminAuthClient,
  email: string,
): Promise<AuthUserLite | undefined> {
  const target = email.toLowerCase();
  const users = await listAllAuthUsers(admin);
  return users.find((u) => (u.email ?? "").toLowerCase() === target);
}
