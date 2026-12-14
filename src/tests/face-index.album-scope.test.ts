/* eslint-disable @typescript-eslint/no-explicit-any */
// triggerAlbumFaceIndex queues face indexing with the admin (service-role) client. It used to
// check only the caller's org and plan, so a Growth-plan studio could pass another studio's
// album id and queue paid GPU indexing of that album, writing face data for photos that are
// not theirs. The album must now be visible to the caller's own RLS-scoped client first.
import { describe, test, expect, vi, beforeEach } from "vitest";

const OWN_ORG = "7d8fca00-0ba8-4966-a5aa-825f6f7c6ba7";
const OWN_ALBUM = "0b6f1c8e-3f43-4f7e-9d1e-2a7c5e1d9a01";
const OTHER_ALBUM = "9a2d4b7c-1e5f-4c3a-8b6d-7f0e2c4a6b02";

const mocks = vi.hoisted(() => ({
  // Every admin-client call as "table:op", in order.
  adminCalls: [] as string[],
  insertedJobs: [] as any[],
  drain: vi.fn(),
}));

// TanStack Start server-fn builder: run the handler directly with the context the
// requireSupabaseAuth middleware would supply (the caller's RLS-scoped client).
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    createServerFn: vi.fn().mockImplementation(() => {
      let validator: any = null;
      const builder: any = {
        middleware: vi.fn().mockImplementation(() => builder),
        validator: vi.fn().mockImplementation((val: any) => {
          validator = val;
          return builder;
        }),
        handler: vi.fn().mockImplementation((handlerFn: any) => {
          return async (args: any) => {
            const payload = args && typeof args === "object" && "data" in args ? args.data : args;
            const parsed = validator ? validator(payload) : payload;
            return handlerFn({
              data: parsed,
              context: { userId: "mock-user-id", supabase: rlsClient },
            });
          };
        }),
      };
      return builder;
    }),
  };
});

// The caller's RLS client: gallery_albums RLS is `auth.uid() = owner_id`, so it sees only
// OWN_ALBUM. Any other id comes back as no row.
const rlsClient: any = {
  from: vi.fn().mockImplementation((table: string) => {
    let id: string | null = null;
    const qb: any = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockImplementation((_col: string, v: string) => {
        id = v;
        return qb;
      }),
      maybeSingle: vi
        .fn()
        .mockImplementation(async () =>
          table === "gallery_albums" && id === OWN_ALBUM
            ? { data: { id: OWN_ALBUM }, error: null }
            : { data: null, error: null },
        ),
    };
    return qb;
  }),
};

// Admin client: a Growth-plan org, and an album with one photo left to index. Records every
// call so the tests can see whether anything ran for the album.
vi.mock("@/integrations/supabase/client.server", () => {
  const result = (table: string, op: string) => {
    if (table === "profiles") return { data: { current_organization_id: OWN_ORG }, error: null };
    if (table === "organizations") return { data: { plan: "growth" }, error: null };
    if (table === "storage_assets" && op === "select") {
      return {
        data: [
          { id: "asset-1", face_index_status: "pending" },
          { id: "asset-2", face_index_status: "done" },
        ],
        error: null,
      };
    }
    return { data: null, error: null };
  };
  return {
    supabaseAdmin: {
      from: (table: string) => {
        let op = "select";
        const qb: any = {};
        for (const m of ["select", "update", "delete", "insert"]) {
          qb[m] = (arg?: unknown) => {
            op = m;
            mocks.adminCalls.push(`${table}:${m}`);
            if (m === "insert") mocks.insertedJobs.push(...(arg as any[]));
            return qb;
          };
        }
        for (const m of ["eq", "in", "or", "like"]) qb[m] = () => qb;
        qb.maybeSingle = async () => result(table, op);
        qb.single = async () => result(table, op);
        qb.then = (resolve: any, reject: any) =>
          Promise.resolve(result(table, op)).then(resolve, reject);
        return qb;
      },
    },
  };
});

vi.mock("../lib/storage/face-index.server", () => ({
  drainFaceIndexQueue: mocks.drain,
  isFaceIndexConfigured: () => true,
}));

const { triggerAlbumFaceIndex } = await import("../lib/face-search.functions");

describe("triggerAlbumFaceIndex album ownership", () => {
  beforeEach(() => {
    mocks.adminCalls.length = 0;
    mocks.insertedJobs.length = 0;
    mocks.drain.mockReset().mockResolvedValue({ indexed: 1 });
  });

  test("rejects another studio's album before any admin-client work on it", async () => {
    await expect(triggerAlbumFaceIndex({ data: { albumId: OTHER_ALBUM } } as any)).rejects.toThrow(
      "Album not found.",
    );

    // Only the caller's own profile and org were read; nothing touched the album's photos,
    // the job queue or the album row, and the GPU worker was never started.
    expect(mocks.adminCalls).toEqual(["profiles:select", "organizations:select"]);
    expect(mocks.insertedJobs).toEqual([]);
    expect(mocks.drain).not.toHaveBeenCalled();
  });

  test("queues the caller's own album", async () => {
    const res: any = await triggerAlbumFaceIndex({ data: { albumId: OWN_ALBUM } } as any);

    expect(res.ok).toBe(true);
    expect(res.photosCount).toBe(1);
    expect(mocks.insertedJobs).toEqual([
      { asset_id: "asset-1", album_id: OWN_ALBUM, organization_id: OWN_ORG },
    ]);
    expect(mocks.drain).toHaveBeenCalledTimes(1);
  });
});
