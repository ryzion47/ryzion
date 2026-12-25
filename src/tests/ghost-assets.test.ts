/* eslint-disable @typescript-eslint/no-explicit-any -- a hand-rolled supabase-js query builder */
// Ghost uploads: requestUploadUrl reserves a storage_assets row before the browser uploads; when the
// upload never lands the row stays with etag null and no object, showing as a blank tile. The
// cleanup must delete only rows whose object is really missing — registerUploadedAsset rows are
// real photos that also had etag null — and must never touch a fresh upload still in flight.
import { describe, test, expect, vi, beforeEach } from "vitest";
import {
  cleanupGhostAssets,
  clampGhostLimit,
  GHOST_DEFAULT_LIMIT,
  GHOST_MAX_LIMIT,
} from "../lib/storage/ghost-assets";

type Row = {
  id: string;
  path: string | null;
  derivatives: unknown;
  bytes: number | null;
  etag: string | null;
  created_at: string;
};

const NOW = new Date("2026-12-25T12:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** In-memory storage_assets that applies the filters the cleanup actually sends. */
function fakeDb(rows: Row[], opts: { failDelete?: boolean } = {}) {
  const log = { updates: [] as { id: string; payload: any }[], deleteCalls: 0 };
  const db: any = {
    from: (table: string) => {
      expect(table).toBe("storage_assets");
      let op: "select" | "update" | "delete" = "select";
      let payload: any;
      let limit = Infinity;
      const filters: ((r: Row) => boolean)[] = [];
      const qb: any = {
        select: () => qb,
        update: (p: any) => ((op = "update"), (payload = p), qb),
        delete: () => ((op = "delete"), qb),
        is: (c: keyof Row, v: unknown) => (filters.push((r) => r[c] === v), qb),
        eq: (c: keyof Row, v: unknown) => (filters.push((r) => r[c] === v), qb),
        lt: (c: keyof Row, v: any) => (filters.push((r) => (r[c] as any) < v), qb),
        gt: (c: keyof Row, v: any) => (filters.push((r) => (r[c] as any) > v), qb),
        in: (c: keyof Row, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), qb),
        order: () => qb,
        limit: (n: number) => ((limit = n), qb),
        then: (resolve: any, reject: any) => Promise.resolve().then(run).then(resolve, reject),
      };
      const run = () => {
        const match = rows.filter((r) => filters.every((f) => f(r)));
        if (op === "select") {
          const data = [...match].sort((a, b) => a.id.localeCompare(b.id)).slice(0, limit);
          return {
            data: data.map(({ id, path, derivatives, bytes }) => ({
              id,
              path,
              derivatives,
              bytes,
            })),
            error: null,
          };
        }
        if (op === "update") {
          for (const r of match) {
            Object.assign(r, payload);
            log.updates.push({ id: r.id, payload });
          }
          return { data: null, error: null };
        }
        log.deleteCalls += 1;
        if (opts.failDelete) return { data: null, error: { message: "boom" } };
        for (const r of match) rows.splice(rows.indexOf(r), 1);
        return { data: match.map((r) => ({ id: r.id })), error: null };
      };
      return qb;
    },
  };
  return { db, log };
}

/** Bucket holding `objects` (key → etag). head() → null for anything else. */
function fakeProvider(objects: Record<string, string | undefined>, failing: string[] = []) {
  return {
    head: vi.fn(async (key: string) => {
      if (failing.includes(key)) throw new Error("B2 head failed [503]");
      return key in objects ? { size: 100, contentType: "image/jpeg", etag: objects[key] } : null;
    }),
    delete: vi.fn(async (_key: string) => {}),
  };
}

const ghostRow = (n: number, extra: Partial<Row> = {}): Row => ({
  id: id(n),
  path: `tenant/org/gallery/album/a/ghost-${n}.jpg`,
  derivatives: {},
  bytes: 5_000_000,
  etag: null,
  created_at: hoursAgo(48),
  ...extra,
});

describe("cleanupGhostAssets", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    return () => warn.mockRestore();
  });

  test("deletes a stale row whose object is missing, with its derivative objects", async () => {
    const rows = [
      ghostRow(1, {
        derivatives: {
          thumb: { path: "tenant/org/thumb-1.webp" },
          webp: { path: "tenant/org/w-1.webp" },
        },
      }),
    ];
    const { db } = fakeDb(rows);
    const provider = fakeProvider({});

    const res = await cleanupGhostAssets({ db, provider, now: NOW });

    expect(res).toMatchObject({ scanned: 1, ghosts: 1, deleted: 1, present: 0, skipped: 0 });
    expect(res.releasedBytes).toBe(5_000_000);
    expect(res.nextCursor).toBeNull();
    expect(rows).toHaveLength(0);
    expect(provider.delete.mock.calls.map((c) => c[0]).sort()).toEqual(
      [
        "tenant/org/gallery/album/a/ghost-1.jpg",
        "tenant/org/thumb-1.webp",
        "tenant/org/w-1.webp",
      ].sort(),
    );
  });

  test("never looks at rows younger than 24 hours or rows that already have an etag", async () => {
    const rows = [
      ghostRow(1, { created_at: hoursAgo(23) }), // still uploading, or just failed
      ghostRow(2, { etag: "abc" }), // finished upload
    ];
    const { db } = fakeDb(rows);
    const provider = fakeProvider({});

    const res = await cleanupGhostAssets({ db, provider, now: NOW });

    expect(res.scanned).toBe(0);
    expect(provider.head).not.toHaveBeenCalled();
    expect(provider.delete).not.toHaveBeenCalled();
    expect(rows).toHaveLength(2);
  });

  test("keeps a real photo that only lacked an etag, and fills the etag in", async () => {
    const real = ghostRow(1, { path: "tenant/org/real.jpg" });
    const rows = [real];
    const { db, log } = fakeDb(rows);
    const provider = fakeProvider({ "tenant/org/real.jpg": "etag-real" });

    const res = await cleanupGhostAssets({ db, provider, now: NOW });

    expect(res).toMatchObject({ ghosts: 0, deleted: 0, present: 1, backfilled: 1 });
    expect(rows).toEqual([expect.objectContaining({ id: id(1), etag: "etag-real" })]);
    expect(log.updates).toEqual([{ id: id(1), payload: { etag: "etag-real" } }]);
    expect(provider.delete).not.toHaveBeenCalled();
  });

  test("an object found with no etag to record is left untouched, not deleted", async () => {
    // The Supabase provider's head() never returns null and may carry no etag.
    const rows = [ghostRow(1, { path: "tenant/org/x.jpg" })];
    const { db, log } = fakeDb(rows);
    const provider = fakeProvider({ "tenant/org/x.jpg": undefined });

    const res = await cleanupGhostAssets({ db, provider, now: NOW });

    expect(res).toMatchObject({ present: 1, backfilled: 0, skipped: 1, deleted: 0 });
    expect(log.updates).toHaveLength(0);
    expect(rows).toHaveLength(1);
  });

  test("a failing HEAD is treated as unknown: the row is kept for the next run", async () => {
    const rows = [ghostRow(1)];
    const { db, log } = fakeDb(rows);
    const provider = fakeProvider({}, [rows[0].path!]);

    const res = await cleanupGhostAssets({ db, provider, now: NOW });

    expect(res).toMatchObject({ scanned: 1, ghosts: 0, deleted: 0, skipped: 1 });
    expect(provider.delete).not.toHaveBeenCalled();
    expect(log.deleteCalls).toBe(0);
    expect(rows).toHaveLength(1);
  });

  test("dry run reports the ghosts without deleting or updating anything", async () => {
    const rows = [ghostRow(1), ghostRow(2, { path: "tenant/org/real.jpg" })];
    const { db, log } = fakeDb(rows);
    const provider = fakeProvider({ "tenant/org/real.jpg": "e2" });

    const res = await cleanupGhostAssets({ db, provider, now: NOW, dryRun: true });

    expect(res).toMatchObject({ dryRun: true, ghosts: 1, deleted: 0, present: 1, backfilled: 0 });
    expect(res.ghostIds).toEqual([id(1)]);
    expect(res.releasedBytes).toBe(5_000_000);
    expect(provider.delete).not.toHaveBeenCalled();
    expect(log.updates).toHaveLength(0);
    expect(log.deleteCalls).toBe(0);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.etag === null)).toBe(true);
  });

  test("is idempotent: a second run finds nothing left to do", async () => {
    const rows = [ghostRow(1), ghostRow(2, { path: "tenant/org/real.jpg" })];
    const { db } = fakeDb(rows);
    const provider = fakeProvider({ "tenant/org/real.jpg": "e2" });

    await cleanupGhostAssets({ db, provider, now: NOW });
    provider.head.mockClear();
    const again = await cleanupGhostAssets({ db, provider, now: NOW });

    expect(again).toMatchObject({ scanned: 0, deleted: 0, backfilled: 0 });
    expect(provider.head).not.toHaveBeenCalled();
    expect(rows).toEqual([expect.objectContaining({ id: id(2), etag: "e2" })]);
  });

  test("pages past kept rows with the cursor, so they never block the rows behind them", async () => {
    const rows = [ghostRow(1), ghostRow(2), ghostRow(3)];
    const { db } = fakeDb(rows);
    // The first two can't be checked right now; the third is a ghost.
    const provider = fakeProvider({}, [rows[0].path!, rows[1].path!]);

    const first = await cleanupGhostAssets({ db, provider, now: NOW, limit: 2 });
    expect(first).toMatchObject({ scanned: 2, deleted: 0, skipped: 2, nextCursor: id(2) });

    const second = await cleanupGhostAssets({
      db,
      provider,
      now: NOW,
      limit: 2,
      after: first.nextCursor,
    });
    expect(second).toMatchObject({ scanned: 1, deleted: 1, nextCursor: null });
    expect(rows.map((r) => r.id)).toEqual([id(1), id(2)]);
  });

  test("a row that finishes uploading during the run is not deleted", async () => {
    const rows = [ghostRow(1)];
    const { db } = fakeDb(rows);
    const provider = fakeProvider({});
    // HEAD says missing, then finalizeUpload lands before the delete.
    provider.head.mockImplementationOnce(async () => {
      rows[0].etag = "late";
      return null;
    });

    const res = await cleanupGhostAssets({ db, provider, now: NOW });

    expect(res.ghosts).toBe(1);
    expect(res.deleted).toBe(0);
    expect(res.releasedBytes).toBe(0);
    expect(rows).toHaveLength(1);
  });

  test("a failed row delete surfaces as an error (the ghost stays for the next run)", async () => {
    const rows = [ghostRow(1)];
    const { db } = fakeDb(rows, { failDelete: true });
    const provider = fakeProvider({});

    await expect(cleanupGhostAssets({ db, provider, now: NOW })).rejects.toThrow(/boom/);
    expect(rows).toHaveLength(1);
  });
});

describe("clampGhostLimit", () => {
  test("defaults, clamps and floors", () => {
    expect(clampGhostLimit(undefined)).toBe(GHOST_DEFAULT_LIMIT);
    expect(clampGhostLimit(null)).toBe(GHOST_DEFAULT_LIMIT);
    expect(clampGhostLimit("")).toBe(GHOST_DEFAULT_LIMIT);
    expect(clampGhostLimit("abc")).toBe(GHOST_DEFAULT_LIMIT);
    expect(clampGhostLimit("0")).toBe(1);
    expect(clampGhostLimit(-5)).toBe(1);
    expect(clampGhostLimit("10.7")).toBe(10);
    expect(clampGhostLimit(10_000)).toBe(GHOST_MAX_LIMIT);
  });
});

// ── The endpoint: the bearer secret is the whole gate ─────────────────────────────────────────

const routeState = vi.hoisted(() => ({ rows: [] as any[], objects: {} as Record<string, string> }));

vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return fakeDb(routeState.rows).db;
  },
}));
vi.mock("@/storage/storage.service", () => ({
  getStorageProvider: async () => fakeProvider(routeState.objects),
}));

describe("GET /api/public/cleanup-ghost-assets", () => {
  const call = async (query: string, auth?: string) => {
    const { Route } = await import("../routes/api/public/cleanup-ghost-assets");
    const handler = (Route.options as any).server.handlers.GET;
    const request = new Request(`https://app.test/api/public/cleanup-ghost-assets${query}`, {
      headers: auth ? { authorization: auth } : {},
    });
    const res: Response = await handler({ request });
    return { status: res.status, body: await res.json() };
  };

  beforeEach(() => {
    vi.stubEnv("DERIVATIVES_WORKER_SECRET", "worker-secret");
    vi.stubEnv("CRON_SECRET", "");
    routeState.rows = [];
    routeState.objects = {};
    return () => vi.unstubAllEnvs();
  });

  test("refuses to run when no secret is configured", async () => {
    vi.stubEnv("DERIVATIVES_WORKER_SECRET", "");
    expect((await call("", "Bearer worker-secret")).status).toBe(503);
  });

  test("rejects a missing or wrong bearer", async () => {
    expect((await call("")).status).toBe(401);
    expect((await call("", "Bearer nope")).status).toBe(401);
  });

  test("rejects a cursor that is not an id", async () => {
    const res = await call("?after=1%20or%201=1", "Bearer worker-secret");
    expect(res.status).toBe(400);
  });

  test("runs a batch with the right secret and returns the counts", async () => {
    routeState.rows = [
      {
        id: id(1),
        path: "tenant/org/ghost.jpg",
        derivatives: {},
        bytes: 10,
        etag: null,
        created_at: "2000-01-01T00:00:00.000Z",
      },
    ];
    const dry = await call("?dryRun=1", "Bearer worker-secret");
    expect(dry.status).toBe(200);
    expect(dry.body).toMatchObject({
      dryRun: true,
      scanned: 1,
      ghosts: 1,
      deleted: 0,
      ghostIds: [id(1)],
    });
    expect(routeState.rows).toHaveLength(1);

    const real = await call("?limit=5", "Bearer worker-secret");
    expect(real.body).toMatchObject({
      dryRun: false,
      deleted: 1,
      releasedBytes: 10,
      nextCursor: null,
    });
    expect(routeState.rows).toHaveLength(0);
  });
});
