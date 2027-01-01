/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Photo upload, star, sign and delete under superadmin impersonation (2 Jan 2027). The request's
 * RLS client carries the superadmin's JWT while context.userId is the impersonated studio, and
 * storage_assets RLS is owner_id = auth.uid(): the upload reserve insert was refused, finalize
 * couldn't see the reservation, and star / delete matched nothing while reporting success. They
 * now use the service role scoped to the active identity; these tests hold them to owner-only.
 */
import { describe, test, expect, vi, beforeEach } from "vitest";

const SUPERADMIN = "5a5a5a5a-5a5a-4a5a-8a5a-5a5a5a5a5a5a";
const STUDIO = "11111111-1111-4111-8111-111111111111";
const STAFF = "22222222-2222-4222-8222-222222222222";
const OTHER_STUDIO = "33333333-3333-4333-8333-333333333333";
const STUDIO_ORG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ORG = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ALBUM = "c0000001-0000-4000-8000-000000000001";
const MINE = "d0000001-0000-4000-8000-000000000001";
const THEIRS = "d0000002-0000-4000-8000-000000000002";
const MINE_PENDING = "d0000003-0000-4000-8000-000000000003";
const THEIRS_PENDING = "d0000004-0000-4000-8000-000000000004";

let db: Record<string, any[]>;
let rpcCalls: { fn: string; args: any }[];
let storageDeletes: string[];
let ctx: { userId: string; realUserId: string };

beforeEach(() => {
  db = {
    profiles: [
      { id: STUDIO, current_organization_id: STUDIO_ORG },
      { id: OTHER_STUDIO, current_organization_id: OTHER_ORG },
      { id: SUPERADMIN, current_organization_id: null },
    ],
    user_roles: [
      { user_id: SUPERADMIN, role: "superadmin" },
      { user_id: STAFF, role: "staff" },
    ],
    storage_usage_by_org: [{ organization_id: STUDIO_ORG, bytes_total: 0 }],
    storage_audit_events: [],
    storage_assets: [
      photo(MINE, STUDIO, { starred: false, derivatives: { thumb: { path: "t/mine.webp" } } }),
      photo(THEIRS, OTHER_STUDIO, { starred: false }),
      photo(MINE_PENDING, STUDIO, { etag: null, path: `tenant/${STUDIO_ORG}/gallery/new.jpg` }),
      photo(THEIRS_PENDING, OTHER_STUDIO, { etag: null, path: `tenant/${OTHER_ORG}/g/x.jpg` }),
    ],
  };
  rpcCalls = [];
  storageDeletes = [];
  ctx = { userId: STUDIO, realUserId: SUPERADMIN };
});

function photo(id: string, owner_id: string, extra: any = {}) {
  return {
    id,
    owner_id,
    organization_id: owner_id === STUDIO ? STUDIO_ORG : OTHER_ORG,
    path: `p/${id}.jpg`,
    derivatives: null,
    module: "gallery",
    etag: "e1",
    bytes: 100,
    mime: "image/jpeg",
    ...extra,
  };
}

/**
 * In-memory PostgREST stand-in. `authUid` set = an RLS client: storage_assets rows are visible
 * and writable only when owner_id = auth.uid(). Unset = the service role.
 */
function query(table: string, authUid?: string) {
  const filters: ((r: any) => boolean)[] = [];
  let mode: "select" | "insert" | "update" | "delete" = "select";
  let payload: any = null;
  let lo = 0;
  let hi = Infinity;
  let wantCount = false;
  const rls = authUid !== undefined && ["storage_assets", "gallery_albums"].includes(table);
  const matches = (r: any) => (!rls || r.owner_id === authUid) && filters.every((f) => f(r));

  const run = () => {
    const rows = db[table] ?? (db[table] = []);
    if (mode === "insert") {
      if (rls && payload.owner_id !== authUid) {
        return {
          data: null,
          error: { message: `new row violates row-level security policy for table "${table}"` },
        };
      }
      const row = { id: crypto.randomUUID(), ...payload };
      rows.push(row);
      return { data: [row], error: null };
    }
    const hit = rows.filter(matches);
    if (mode === "update") hit.forEach((r) => Object.assign(r, payload));
    if (mode === "delete") db[table] = rows.filter((r) => !matches(r));
    if (mode === "delete") return { data: null, error: null };
    return {
      data: hit.slice(lo, hi + 1),
      error: null,
      ...(wantCount ? { count: hit.length } : {}),
    };
  };

  const b: any = {
    select: (_cols?: string, opts?: { count?: string }) => ((wantCount = !!opts?.count), b),
    order: () => b,
    range: (from: number, to: number) => ((lo = from), (hi = to), b),
    // Only the shapes these functions send: "col.eq.val", "col.is.null", "col.not.is.null".
    or: (expr: string) => {
      const tests = expr.split(",").map((part) => {
        const [col, ...rest] = part.split(".");
        const op = rest.join(".");
        if (op === "not.is.null") return (r: any) => r[col] != null;
        if (op === "is.null") return (r: any) => r[col] == null;
        if (op.startsWith("eq.")) return (r: any) => String(r[col]) === op.slice(3);
        throw new Error(`unsupported or() part ${part}`);
      });
      filters.push((r) => tests.some((t) => t(r)));
      return b;
    },
    insert: (row: any) => ((mode = "insert"), (payload = row), b),
    update: (v: any) => ((mode = "update"), (payload = v), b),
    delete: () => ((mode = "delete"), b),
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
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
  supabaseAdmin: {
    from: (t: string) => query(t),
    rpc: async (fn: string, args: any) => {
      rpcCalls.push({ fn, args });
      return { data: [], error: null };
    },
  },
}));

vi.mock("../storage/storage.service", () => ({
  getStorageProvider: async () => ({
    id: "b2",
    signPut: async (key: string) => ({
      url: `https://put/${key}`,
      method: "PUT",
      expiresAt: "soon",
    }),
    signGet: async (key: string) => ({ url: `https://get/${key}`, expiresAt: "soon" }),
    head: async () => ({ size: 4321, contentType: "image/jpeg", etag: "etag-new" }),
    delete: async (p: string) => {
      storageDeletes.push(p);
    },
  }),
}));

vi.mock("@/lib/rate-limit.server", () => ({
  enforce: async () => ({ allowed: true }),
  logSecurityEvent: async () => {},
}));

vi.mock("@/lib/permissions", () => ({
  resolveUserPermissions: async () => ({ maxStorageMb: 10 }),
}));

vi.mock("@/lib/storage/sign-variants", () => ({
  signVariantUrls: async (rows: { id: string }[]) =>
    Object.fromEntries(rows.map((r) => [r.id, `https://signed/${r.id}`])),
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
            // userId is the ACTIVE identity; the RLS client carries the real caller's JWT.
            context: {
              userId: ctx.userId,
              realUserId: ctx.realUserId,
              supabase: {
                from: (t: string) => query(t, ctx.realUserId),
                rpc: async () => ({ data: null, error: { message: "forbidden" } }),
              },
            },
          }),
      };
      return builder;
    },
  };
});

const {
  requestUploadUrl,
  finalizeUpload,
  issueSignedUrl,
  deleteAsset: storageDeleteAsset,
} = await import("@/lib/storage.functions");
const { toggleStar, signAssetUrl, signAssetUrls, deleteAsset, listAlbums, registerUploadedAsset } =
  await import("@/lib/gallery.functions");

const asset = (id: string) => db.storage_assets.find((a) => a.id === id);

describe("upload under impersonation", () => {
  test("requestUploadUrl reserves the photo for the studio, in the studio's folder", async () => {
    const res: any = await requestUploadUrl({
      data: {
        module: "gallery",
        entity: "album",
        entityId: ALBUM,
        filename: "DSC_0001.jpg",
        contentType: "image/jpeg",
        size: 1000,
      },
    } as any);
    const row = asset(res.assetId);
    expect(row).toMatchObject({
      owner_id: STUDIO,
      organization_id: STUDIO_ORG,
      album_id: ALBUM,
      original_name: "DSC_0001.jpg",
    });
    expect(res.objectKey.startsWith(`tenant/${STUDIO_ORG}/`)).toBe(true);
    // The audit row names the studio and who was really acting.
    expect(db.storage_audit_events.at(-1)).toMatchObject({
      action: "signed_url",
      actor_id: STUDIO,
      organization_id: STUDIO_ORG,
      detail: expect.objectContaining({ impersonated_by: SUPERADMIN }),
    });
  });

  test("requestUploadUrl judges the quota on the whole studio's storage", async () => {
    db.storage_usage_by_org[0].bytes_total = 10 * 1024 * 1024 - 10;
    const err: any = await requestUploadUrl({
      data: { module: "gallery", filename: "big.jpg", contentType: "image/jpeg", size: 100 },
    } as any).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Response);
    expect(err.status).toBe(402);
  });

  test("finalizeUpload confirms the studio's reservation and queues its thumbnails", async () => {
    const res: any = await finalizeUpload({ data: { assetId: MINE_PENDING } } as any);
    expect(res).toMatchObject({ id: MINE_PENDING, bytes: 4321, etag: "etag-new" });
    expect(asset(MINE_PENDING)).toMatchObject({ etag: "etag-new", bytes: 4321 });
    expect(rpcCalls).toEqual([{ fn: "enqueue_derivative_jobs", args: { _asset: MINE_PENDING } }]);
    expect(db.storage_audit_events.at(-1)).toMatchObject({
      action: "upload",
      actor_id: STUDIO,
      detail: expect.objectContaining({ impersonated_by: SUPERADMIN }),
    });
  });

  test("finalizeUpload won't touch another studio's reservation", async () => {
    const err: any = await finalizeUpload({ data: { assetId: THEIRS_PENDING } } as any).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(Response);
    expect(err.status).toBe(404);
    expect(asset(THEIRS_PENDING).etag).toBeNull();
    expect(rpcCalls).toEqual([]);
  });

  test("a studio signed in as itself leaves no impersonation note in the audit", async () => {
    ctx = { userId: STUDIO, realUserId: STUDIO };
    await finalizeUpload({ data: { assetId: MINE_PENDING } } as any);
    expect(db.storage_audit_events.at(-1).detail).not.toHaveProperty("impersonated_by");
  });
});

describe("Storage page link under impersonation", () => {
  test("issueSignedUrl signs the studio's own file and records who really asked", async () => {
    const res: any = await issueSignedUrl({ data: { assetId: MINE } } as any);
    expect(res).toMatchObject({ url: `https://get/p/${MINE}.jpg`, variant: "original" });
    expect(asset(MINE).last_accessed_at).toBeTruthy();
    expect(db.storage_audit_events.at(-1)).toMatchObject({
      action: "signed_url",
      actor_id: STUDIO,
      asset_id: MINE,
      detail: expect.objectContaining({ method: "GET", impersonated_by: SUPERADMIN }),
    });
  });

  test("issueSignedUrl won't sign another studio's file", async () => {
    const err: any = await issueSignedUrl({ data: { assetId: THEIRS } } as any).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(Response);
    expect(err.status).toBe(404);
    expect(asset(THEIRS).last_accessed_at).toBeUndefined();
    expect(db.storage_audit_events).toEqual([]);
  });
});

// Paths no screen calls today, fixed so they're safe to reuse.
describe("unused paths under impersonation", () => {
  test("registerUploadedAsset registers the studio's own upload in the studio's organization", async () => {
    const row: any = await registerUploadedAsset({
      data: {
        path: `tenant/${STUDIO_ORG}/gallery/album/x/DSC_0009.jpg`,
        original_name: "DSC_0009.jpg",
        bytes: 1,
        album_id: ALBUM,
      },
    } as any);
    expect(row).toMatchObject({
      owner_id: STUDIO,
      organization_id: STUDIO_ORG,
      album_id: ALBUM,
      bytes: 4321,
    });
  });

  test("registerUploadedAsset still refuses a key in another organization", async () => {
    const before = db.storage_assets.length;
    await expect(
      registerUploadedAsset({
        data: { path: `tenant/${OTHER_ORG}/g/x.jpg`, original_name: "x.jpg", bytes: 1 },
      } as any),
    ).rejects.toThrow(/does not belong to your organization/);
    expect(db.storage_assets).toHaveLength(before);
  });

  test("storage deleteAsset deletes the studio's file and records who really did it", async () => {
    await expect(storageDeleteAsset({ data: { assetId: MINE } } as any)).resolves.toEqual({
      deleted: true,
    });
    expect(asset(MINE)).toBeUndefined();
    expect(storageDeletes).toEqual([`p/${MINE}.jpg`]);
    expect(db.storage_audit_events.at(-1)).toMatchObject({
      action: "delete",
      actor_id: STUDIO,
      asset_id: MINE,
      detail: expect.objectContaining({ impersonated_by: SUPERADMIN }),
    });
  });

  test("storage deleteAsset refuses another studio's file, and staff", async () => {
    const err: any = await storageDeleteAsset({ data: { assetId: THEIRS } } as any).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(Response);
    expect(err.status).toBe(404);
    expect(asset(THEIRS)).toBeDefined();

    ctx = { userId: STAFF, realUserId: STAFF };
    await expect(storageDeleteAsset({ data: { assetId: MINE } } as any)).rejects.toThrow(
      "You don't have permission to delete this file.",
    );
    expect(storageDeletes).toEqual([]);
  });

  test("listAlbums lists only the studio's folders, with their photo counts", async () => {
    db.gallery_albums = [
      { id: ALBUM, owner_id: STUDIO, name: "Haldi", created_at: "2027-01-01" },
      { id: "c0000009-0000-4000-8000-000000000009", owner_id: OTHER_STUDIO, name: "Theirs" },
    ];
    Object.assign(asset(MINE), { album_id: ALBUM, original_name: "DSC_1.jpg", starred: true });
    Object.assign(asset(THEIRS), { album_id: ALBUM, original_name: "DSC_2.jpg" });
    const albums: any[] = await listAlbums({} as any);
    expect(albums.map((a) => a.id)).toEqual([ALBUM]);
    // Another studio's photo that claims this folder isn't counted.
    expect(albums[0]).toMatchObject({ name: "Haldi", count: 1, starred: 1, bytes: 100 });
  });
});

describe("star, sign and delete under impersonation", () => {
  test("a star on the studio's photo sticks", async () => {
    await expect(toggleStar({ data: { id: MINE, starred: true } } as any)).resolves.toEqual({
      ok: true,
    });
    expect(asset(MINE).starred).toBe(true);
  });

  test("a star on another studio's photo is refused, not silently ignored", async () => {
    await expect(toggleStar({ data: { id: THEIRS, starred: true } } as any)).rejects.toThrow(
      "Photo not found, or you don't have permission to change it.",
    );
    expect(asset(THEIRS).starred).toBe(false);
  });

  test("only the studio's own photos are signed", async () => {
    const many: any = await signAssetUrls({
      data: { items: [{ id: MINE }, { id: THEIRS }], ttl: 900 },
    } as any);
    expect(many.urls).toEqual({ [MINE]: `https://signed/${MINE}` });

    const one: any = await signAssetUrl({ data: { id: THEIRS, ttl: 900 } } as any);
    expect(one.url).toBeNull();
  });

  test("deleteAsset removes the studio's photo and every stored copy", async () => {
    await expect(deleteAsset({ data: { id: MINE } } as any)).resolves.toEqual({ ok: true });
    expect(asset(MINE)).toBeUndefined();
    expect(storageDeletes.sort()).toEqual([`p/${MINE}.jpg`, "t/mine.webp"]);
  });

  test("deleteAsset refuses another studio's photo and deletes nothing", async () => {
    await expect(deleteAsset({ data: { id: THEIRS } } as any)).rejects.toThrow(
      "Photo not found, or you don't have permission to delete it.",
    );
    expect(asset(THEIRS)).toBeDefined();
    expect(storageDeletes).toEqual([]);
  });

  test("deleteAsset still blocks staff", async () => {
    db.storage_assets.push(photo("d0000005-0000-4000-8000-000000000005", STAFF));
    ctx = { userId: STAFF, realUserId: STAFF };
    await expect(
      deleteAsset({ data: { id: "d0000005-0000-4000-8000-000000000005" } } as any),
    ).rejects.toThrow("You don't have permission to delete this photo.");
    expect(storageDeletes).toEqual([]);
  });
});
