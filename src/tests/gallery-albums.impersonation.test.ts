/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * New Folder under superadmin impersonation (2 Jan 2027). The request's RLS client is authed as
 * the superadmin while context.userId is the impersonated studio, so createAlbum's RLS insert
 * (owner_id = auth.uid()) was refused with "new row violates row-level security policy for table
 * gallery_albums", and deleteAlbum's RLS delete matched nothing. Both now write with the service
 * role, scoped to the active identity; these tests hold them to the owner-only rules RLS enforced.
 */
import { describe, test, expect, vi, beforeEach } from "vitest";

const SUPERADMIN = "5a5a5a5a-5a5a-4a5a-8a5a-5a5a5a5a5a5a";
const STUDIO = "11111111-1111-4111-8111-111111111111";
const STAFF = "22222222-2222-4222-8222-222222222222";
const OTHER_STUDIO = "33333333-3333-4333-8333-333333333333";
const STUDIO_ORG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ORG = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PROJECT = "28cda54d-cb45-4b0b-8fbd-d95735fe3da6";
const OTHER_PROJECT = "44444444-4444-4444-8444-444444444444";
const ALBUM = "c0000001-0000-4000-8000-000000000001";
const OTHER_ALBUM = "c0000002-0000-4000-8000-000000000002";

let db: Record<string, any[]>;
let storageDeletes: string[];
/** Who the request is acting as, and whose JWT its RLS client carries. */
let ctx: { userId: string; realUserId: string };

beforeEach(() => {
  db = {
    profiles: [
      { id: STUDIO, current_organization_id: STUDIO_ORG },
      { id: STAFF, current_organization_id: STUDIO_ORG },
      { id: OTHER_STUDIO, current_organization_id: OTHER_ORG },
      { id: SUPERADMIN, current_organization_id: null },
    ],
    user_roles: [
      { user_id: SUPERADMIN, role: "superadmin" },
      { user_id: STAFF, role: "staff" },
    ],
    organization_members: [
      { organization_id: STUDIO_ORG, user_id: STUDIO },
      { organization_id: STUDIO_ORG, user_id: STAFF },
      { organization_id: OTHER_ORG, user_id: OTHER_STUDIO },
    ],
    projects: [
      { id: PROJECT, owner_id: STUDIO, organization_id: STUDIO_ORG },
      { id: OTHER_PROJECT, owner_id: OTHER_STUDIO, organization_id: OTHER_ORG },
    ],
    gallery_albums: [
      { id: ALBUM, owner_id: STUDIO, organization_id: STUDIO_ORG, project_id: PROJECT },
      {
        id: OTHER_ALBUM,
        owner_id: OTHER_STUDIO,
        organization_id: OTHER_ORG,
        project_id: OTHER_PROJECT,
      },
    ],
    storage_assets: [
      asset("d0000001-0000-4000-8000-000000000001", STUDIO, { album_id: ALBUM }),
      asset("d0000002-0000-4000-8000-000000000002", STUDIO, {
        album_id: null,
        entity_id: ALBUM,
        derivatives: { thumb: { path: "thumbs/d2.webp" } },
      }),
      asset("d0000003-0000-4000-8000-000000000003", STUDIO, { album_id: null }),
      asset("d0000004-0000-4000-8000-000000000004", OTHER_STUDIO, { album_id: OTHER_ALBUM }),
    ],
  };
  storageDeletes = [];
  ctx = { userId: STUDIO, realUserId: SUPERADMIN };
});

function asset(id: string, owner_id: string, extra: any) {
  return { id, owner_id, path: `p/${id}.jpg`, derivatives: null, entity_id: null, ...extra };
}

/**
 * A small in-memory PostgREST stand-in. `authUid` set = an RLS client: gallery_albums and
 * storage_assets rows are visible and writable only when owner_id = auth.uid(), as their policies
 * say. Unset = the service role, which sees everything.
 */
function query(table: string, authUid?: string) {
  const filters: ((r: any) => boolean)[] = [];
  let mode: "select" | "insert" | "delete" = "select";
  let newRow: any = null;
  const rls = authUid !== undefined && ["gallery_albums", "storage_assets"].includes(table);
  const visible = (r: any) => !rls || r.owner_id === authUid;
  const matches = (r: any) => visible(r) && filters.every((f) => f(r));

  const run = () => {
    const rows = db[table] ?? (db[table] = []);
    if (mode === "insert") {
      if (rls && newRow.owner_id !== authUid) {
        return {
          data: null,
          error: { message: `new row violates row-level security policy for table "${table}"` },
        };
      }
      const row = { id: crypto.randomUUID(), ...newRow };
      rows.push(row);
      return { data: [row], error: null };
    }
    if (mode === "delete") {
      db[table] = rows.filter((r) => !matches(r));
      return { data: null, error: null };
    }
    return { data: rows.filter(matches), error: null };
  };

  const b: any = {
    select: () => b,
    insert: (row: any) => ((mode = "insert"), (newRow = row), b),
    delete: () => ((mode = "delete"), b),
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
    or: (expr: string) => {
      const parts = expr.split(",").map((p) => {
        const [col, op, val] = p.split(".");
        if (op !== "eq") throw new Error(`unsupported or() op ${op}`);
        return { col, val };
      });
      filters.push((r) => parts.some((p) => r[p.col] === p.val));
      return b;
    },
    single: async () => {
      const res = run();
      if (res.error) return res;
      return res.data?.length === 1
        ? { data: res.data[0], error: null }
        : {
            data: null,
            error: { message: "JSON object requested, multiple (or no) rows returned" },
          };
    },
    maybeSingle: async () => {
      const res = run();
      return res.error ? res : { data: res.data?.[0] ?? null, error: null };
    },
    then: (ok: any, bad: any) => Promise.resolve(run()).then(ok, bad),
  };
  return b;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => query(t) },
}));

vi.mock("../storage/storage.service", () => ({
  getStorageProvider: async () => ({
    delete: async (p: string) => {
      storageDeletes.push(p);
    },
  }),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    createServerFn: () => {
      let parse: (d: any) => any = (d) => d;
      const builder: any = {
        middleware: () => builder,
        validator: (v: any) => ((parse = v), builder),
        handler: (fn: any) => (args: any) =>
          fn({
            data: parse(args?.data),
            // What requireSupabaseAuth hands over: userId is the ACTIVE identity (the studio,
            // under impersonation), while the RLS client carries the real caller's JWT.
            context: {
              userId: ctx.userId,
              realUserId: ctx.realUserId,
              supabase: { from: (t: string) => query(t, ctx.realUserId) },
            },
          }),
      };
      return builder;
    },
  };
});

const { createAlbum, deleteAlbum } = await import("@/lib/gallery.functions");

describe("createAlbum", () => {
  test("a superadmin impersonating a studio creates the folder on the studio's project", async () => {
    const row: any = await createAlbum({
      data: { name: "Haldi", cover_tint: "from-amber-300", project_id: PROJECT },
    } as any);
    expect(row).toMatchObject({
      name: "Haldi",
      cover_tint: "from-amber-300",
      owner_id: STUDIO,
      organization_id: STUDIO_ORG,
      project_id: PROJECT,
    });
    expect(db.gallery_albums.filter((a) => a.name === "Haldi")).toHaveLength(1);
    // Nothing is created for the superadmin's own account.
    expect(db.gallery_albums.some((a) => a.owner_id === SUPERADMIN)).toBe(false);
  });

  test("a studio signed in as itself creates a loose folder in its own organization", async () => {
    ctx = { userId: STUDIO, realUserId: STUDIO };
    const row: any = await createAlbum({ data: { name: "Portfolio picks" } } as any);
    expect(row).toMatchObject({
      owner_id: STUDIO,
      organization_id: STUDIO_ORG,
      project_id: null,
      cover_tint: "from-rose-300 via-fuchsia-300 to-violet-400",
    });
  });

  test("staff can still add a folder to their studio's project; it is theirs", async () => {
    ctx = { userId: STAFF, realUserId: STAFF };
    const row: any = await createAlbum({ data: { name: "Sangeet", project_id: PROJECT } } as any);
    expect(row).toMatchObject({
      owner_id: STAFF,
      organization_id: STUDIO_ORG,
      project_id: PROJECT,
    });
  });

  test("refuses another studio's project, and inserts nothing", async () => {
    const before = db.gallery_albums.length;
    await expect(
      createAlbum({ data: { name: "Sneaky", project_id: OTHER_PROJECT } } as any),
    ).rejects.toThrow("Project not found, or you don't have access to it.");
    expect(db.gallery_albums).toHaveLength(before);
  });

  test("refuses a project in the same organization when the identity is not a member", async () => {
    db.organization_members = db.organization_members.filter((m) => m.user_id !== STAFF);
    ctx = { userId: STAFF, realUserId: STAFF };
    await expect(
      createAlbum({ data: { name: "Sangeet", project_id: PROJECT } } as any),
    ).rejects.toThrow("Project not found");
  });

  test("refuses a project that does not exist", async () => {
    await expect(
      createAlbum({
        data: { name: "Ghost", project_id: "55555555-5555-4555-8555-555555555555" },
      } as any),
    ).rejects.toThrow("Project not found");
  });
});

describe("deleteAlbum", () => {
  test("a superadmin impersonating a studio deletes the studio's folder and its photos", async () => {
    const res = await deleteAlbum({ data: { id: ALBUM } } as any);
    expect(res).toEqual({ ok: true, deletedAssets: 2 });
    expect(db.gallery_albums.map((a) => a.id)).toEqual([OTHER_ALBUM]);
    // The folder's photos go, derivatives included; a loose photo and another studio's stay.
    expect(db.storage_assets.map((a) => a.id).sort()).toEqual([
      "d0000003-0000-4000-8000-000000000003",
      "d0000004-0000-4000-8000-000000000004",
    ]);
    expect(storageDeletes.sort()).toEqual([
      "p/d0000001-0000-4000-8000-000000000001.jpg",
      "p/d0000002-0000-4000-8000-000000000002.jpg",
      "thumbs/d2.webp",
    ]);
  });

  test("refuses a folder the active identity does not own, and deletes nothing", async () => {
    await expect(deleteAlbum({ data: { id: OTHER_ALBUM } } as any)).rejects.toThrow(
      "Folder not found, or you don't have permission to delete it.",
    );
    expect(db.gallery_albums).toHaveLength(2);
    expect(db.storage_assets).toHaveLength(4);
    expect(storageDeletes).toEqual([]);
  });

  test("still blocks staff before touching anything", async () => {
    db.gallery_albums.push({ id: "c0000003-0000-4000-8000-000000000003", owner_id: STAFF });
    ctx = { userId: STAFF, realUserId: STAFF };
    await expect(
      deleteAlbum({ data: { id: "c0000003-0000-4000-8000-000000000003" } } as any),
    ).rejects.toThrow("You don't have permission to delete this album.");
    expect(db.gallery_albums).toHaveLength(3);
  });
});
