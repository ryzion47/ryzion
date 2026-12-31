/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Bride and groom photo picks in the client gallery (31 Dec 2026). The couple share one PIN, so
 * each photo has a pick for each of them; "both" is a photo they both picked.
 */
import { describe, test, expect, vi, beforeEach } from "vitest";
import {
  isMissingPickColumn,
  matchesPick,
  notesWithPickMode,
  pickCounts,
  pickModeOf,
  picksOf,
  selectWithPicks,
  withPick,
} from "@/lib/photo-picks";

const PIN = "830194";
let db: Record<string, any[]>;
let updates: { table: string; values: any }[];
let failUpdate: string | null;

beforeEach(() => {
  db = {
    projects: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        notes: JSON.stringify({ client_pin: PIN, bride_groom_picks: true }),
      },
    ],
    gallery_albums: [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        project_id: "11111111-1111-4111-8111-111111111111",
      },
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        project_id: "22222222-2222-4222-8222-222222222222",
      },
    ],
    storage_assets: [
      photo(
        "c0000001-0000-4000-8000-000000000001",
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "DSC_0001.jpg",
      ),
      photo(
        "c0000002-0000-4000-8000-000000000002",
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "DSC_0002.jpg",
        { groom_pick: true, starred: true },
      ),
      photo(
        "c0000003-0000-4000-8000-000000000003",
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "DSC_0003.jpg",
      ),
      photo(
        "d0000001-0000-4000-8000-000000000001",
        "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        "DSC_0001.jpg",
      ),
    ],
  };
  updates = [];
  failUpdate = null;
});

function photo(id: string, album_id: string, original_name: string, extra: any = {}) {
  return {
    id,
    album_id,
    original_name,
    mime: "image/jpeg",
    created_at: "2026-12-30T10:00:00Z",
    path: `p/${id}.jpg`,
    bytes: 1000,
    derivatives: null,
    bride_pick: false,
    groom_pick: false,
    starred: false,
    ...extra,
  };
}

// A tiny in-memory PostgREST stand-in: select/eq/in/like/order/range/maybeSingle and update.
function query(table: string) {
  let rows = [...(db[table] ?? [])];
  let lo = 0;
  let hi = Infinity;
  let patch: any = null;
  let cols = "";
  const run = () => {
    // Before the migration, reading a pick column fails just as writing one does.
    if (!patch && failUpdate && /bride_pick|groom_pick/.test(cols)) {
      return { data: null, error: { message: failUpdate } };
    }
    if (patch) {
      const touchesPicks = "bride_pick" in patch || "groom_pick" in patch;
      if (failUpdate && touchesPicks) return { data: null, error: { message: failUpdate } };
      updates.push({ table, values: patch });
      for (const r of rows) {
        Object.assign(r, patch);
        // The trigger: only an update that names a pick column recomputes starred.
        if (touchesPicks) r.starred = !!(r.bride_pick || r.groom_pick);
      }
    }
    return { data: rows.slice(lo, hi + 1), error: null };
  };

  const b: any = {
    select: (c?: string) => ((cols = c ?? ""), b),
    order: () => b,
    limit: (n: number) => ((hi = n - 1), b),
    update: (v: any) => ((patch = v), b),
    eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), b),
    in: (c: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[c]))), b),
    like: (c: string, p: string) => (
      (rows = rows.filter((r) => String(r[c] ?? "").startsWith(p.replace("%", "")))),
      b
    ),
    range: (f: number, t: number) => ((lo = f), (hi = t), b),
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: (ok: any, bad: any) => Promise.resolve(run()).then(ok, bad),
  };
  return b;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => query(t) },
}));

vi.mock("@/lib/storage/sign-client-photos", () => ({
  CLIENT_PHOTO_URL_TTL: 3600,
  signClientPhotos: async (rows: { id: string }[]) =>
    rows.map((r) => ({ id: r.id, thumbUrl: `thumb/${r.id}`, previewUrl: `preview/${r.id}` })),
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
            // The studio's own RLS client, for setProjectPickMode.
            context: { supabase: { from: (t: string) => query(t) } },
          }),
      };
      return builder;
    },
  };
});

const PROJECT = "11111111-1111-4111-8111-111111111111";
const ALBUM = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("picks helpers", () => {
  test("picksOf reads each person's pick, and both", () => {
    expect(picksOf({ bride_pick: true, groom_pick: false })).toEqual({
      bride: true,
      groom: false,
      both: false,
    });
    expect(picksOf({ bride_pick: true, groom_pick: true }).both).toBe(true);
    // A studio star with no pick is not the couple's pick.
    expect(picksOf({ bride_pick: false, groom_pick: false, starred: true })).toEqual({
      bride: false,
      groom: false,
      both: false,
    });
  });

  test("before the migration an old star counts as both, as the backfill does", () => {
    expect(picksOf({ starred: true })).toEqual({ bride: true, groom: true, both: true });
    expect(picksOf({ starred: false })).toEqual({ bride: false, groom: false, both: false });
  });

  test("filters: bride's picks include photos both chose", () => {
    const both = { bride_pick: true, groom_pick: true };
    const bride = { bride_pick: true, groom_pick: false };
    const groom = { bride_pick: false, groom_pick: true };
    const none = { bride_pick: false, groom_pick: false };
    expect([both, bride, groom, none].map((a) => matchesPick(a, "bride"))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect([both, bride, groom, none].map((a) => matchesPick(a, "both"))).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect([both, bride, groom, none].every((a) => matchesPick(a, "all"))).toBe(true);
    expect(pickCounts([both, bride, groom, none])).toEqual({ bride: 2, groom: 2, both: 1 });
  });

  test("withPick switches one person's pick and keeps starred as either", () => {
    const a = { id: "x", bride_pick: false, groom_pick: true, starred: true };
    expect(withPick(a, "bride", true)).toMatchObject({
      bride_pick: true,
      groom_pick: true,
      starred: true,
    });
    expect(withPick(a, "groom", false)).toMatchObject({
      bride_pick: false,
      groom_pick: false,
      starred: false,
    });
  });

  test("recognises only the missing-column error", () => {
    expect(isMissingPickColumn("column storage_assets.bride_pick does not exist")).toBe(true);
    expect(
      isMissingPickColumn(
        "Could not find the 'groom_pick' column of 'storage_assets' in the schema cache",
      ),
    ).toBe(true);
    expect(isMissingPickColumn("permission denied for table storage_assets")).toBe(false);
    expect(isMissingPickColumn(undefined)).toBe(false);
  });

  test("selectWithPicks retries without the pick columns before the migration", async () => {
    const asked: string[] = [];
    const res = await selectWithPicks("id,starred", async (cols) => {
      asked.push(cols);
      return cols.includes("bride_pick")
        ? { data: null, error: { message: "column storage_assets.bride_pick does not exist" } }
        : { data: [{ id: "1", starred: true }], error: null };
    });
    expect(asked).toEqual(["id,starred,bride_pick,groom_pick", "id,starred"]);
    expect(res.data).toEqual([{ id: "1", starred: true }]);
  });

  test("selectWithPicks passes any other error through", async () => {
    const res = await selectWithPicks("id", async () => ({
      data: null,
      error: { message: "permission denied" },
    }));
    expect(res.error?.message).toBe("permission denied");
  });
});

describe("setClientPhotoPick", () => {
  test("sets only the bride's pick, and returns both picks", async () => {
    const { setClientPhotoPick } = await import("@/lib/projects.functions");
    const res = await (setClientPhotoPick as any)({
      data: {
        assetId: "c0000002-0000-4000-8000-000000000002",
        who: "bride",
        picked: true,
        projectId: PROJECT,
        pin: PIN,
      },
    });
    // Only her column is written, so the groom picking at the same moment can't be undone.
    expect(updates).toEqual([{ table: "storage_assets", values: { bride_pick: true } }]);
    expect(res).toEqual({ bride_pick: true, groom_pick: true });
  });

  test("refuses a photo from another project's folder", async () => {
    const { setClientPhotoPick } = await import("@/lib/projects.functions");
    await expect(
      (setClientPhotoPick as any)({
        data: {
          assetId: "d0000001-0000-4000-8000-000000000001",
          who: "groom",
          picked: true,
          projectId: PROJECT,
          pin: PIN,
        },
      }),
    ).rejects.toThrow("Asset does not belong to this project");
    expect(db.storage_assets.find((r) => r.id.startsWith("d0000001")).groom_pick).toBe(false);
  });

  test("says picks aren't on yet when the migration hasn't run", async () => {
    failUpdate = "column storage_assets.bride_pick does not exist";
    const { setClientPhotoPick } = await import("@/lib/projects.functions");
    await expect(
      (setClientPhotoPick as any)({
        data: {
          assetId: "c0000001-0000-4000-8000-000000000001",
          who: "bride",
          picked: true,
          projectId: PROJECT,
          pin: PIN,
        },
      }),
    ).rejects.toThrow("aren't switched on yet");
  });
});

describe("getClientAlbumPhotos by id", () => {
  test("signs just the requested photos of this folder, in folder order", async () => {
    const { getClientAlbumPhotos } = await import("@/lib/projects.functions");
    const res = await (getClientAlbumPhotos as any)({
      data: {
        projectId: PROJECT,
        pin: PIN,
        albumId: ALBUM,
        ids: [
          "c0000003-0000-4000-8000-000000000003",
          // Another project's photo is dropped, not signed.
          "d0000001-0000-4000-8000-000000000001",
          "c0000001-0000-4000-8000-000000000001",
        ],
      },
    });
    expect(res.photos.map((p: any) => p.id)).toEqual([
      "c0000001-0000-4000-8000-000000000001",
      "c0000003-0000-4000-8000-000000000003",
    ]);
  });
});

describe("per-project switch", () => {
  test("pickModeOf reads the switch from the project's notes", () => {
    expect(pickModeOf(JSON.stringify({ client_pin: "1", bride_groom_picks: true }))).toBe(true);
    expect(pickModeOf(JSON.stringify({ client_pin: "1" }))).toBe(false);
    expect(pickModeOf("plain old notes")).toBe(false);
    expect(pickModeOf(null)).toBe(false);
  });

  test("notesWithPickMode keeps every other field, and legacy text", () => {
    const on = JSON.parse(
      notesWithPickMode(JSON.stringify({ client_pin: "4728", schedule: [1] }), true),
    );
    expect(on).toEqual({ client_pin: "4728", schedule: [1], bride_groom_picks: true });
    const off = JSON.parse(notesWithPickMode(JSON.stringify(on), false));
    expect(off).toEqual({ client_pin: "4728", schedule: [1] });
    expect(JSON.parse(notesWithPickMode("call before 5pm", true))).toEqual({
      legacyText: "call before 5pm",
      bride_groom_picks: true,
    });
  });

  test("setClientPhotoPick is refused when the project has picks off", async () => {
    db.projects[0].notes = JSON.stringify({ client_pin: PIN });
    const { setClientPhotoPick } = await import("@/lib/projects.functions");
    await expect(
      (setClientPhotoPick as any)({
        data: {
          assetId: "c0000001-0000-4000-8000-000000000001",
          who: "bride",
          picked: true,
          projectId: PROJECT,
          pin: PIN,
        },
      }),
    ).rejects.toThrow("off for this project");
    expect(updates).toEqual([]);
  });

  test("the star sets only starred; taking it off clears old picks too", async () => {
    db.projects[0].notes = JSON.stringify({ client_pin: PIN });
    const { toggleClientPhotoStar } = await import("@/lib/projects.functions");
    const star = (assetId: string, starred: boolean) =>
      (toggleClientPhotoStar as any)({ data: { assetId, starred, projectId: PROJECT, pin: PIN } });

    await star("c0000001-0000-4000-8000-000000000001", true);
    const first = db.storage_assets.find((r) => r.id.startsWith("c0000001"));
    expect(first).toMatchObject({ starred: true, bride_pick: false, groom_pick: false });

    // A photo the groom picked while picks were on: unstarring removes his pick as well.
    await star("c0000002-0000-4000-8000-000000000002", false);
    const second = db.storage_assets.find((r) => r.id.startsWith("c0000002"));
    expect(second).toMatchObject({ starred: false, bride_pick: false, groom_pick: false });
  });

  test("the star still works before the pick migration", async () => {
    failUpdate = "column storage_assets.bride_pick does not exist";
    const { toggleClientPhotoStar } = await import("@/lib/projects.functions");
    await (toggleClientPhotoStar as any)({
      data: {
        assetId: "c0000002-0000-4000-8000-000000000002",
        starred: false,
        projectId: PROJECT,
        pin: PIN,
      },
    });
    expect(updates).toEqual([{ table: "storage_assets", values: { starred: false } }]);
  });

  test("switching picks on carries the couple's stars over as both", async () => {
    db.projects[0].notes = JSON.stringify({ client_pin: PIN, schedule: [] });
    // Starred while picks were off: no picks yet.
    Object.assign(
      db.storage_assets.find((r) => r.id.startsWith("c0000003")),
      { starred: true },
    );
    const { setProjectPickMode } = await import("@/lib/projects.functions");
    const res = await (setProjectPickMode as any)({ data: { projectId: PROJECT, enabled: true } });

    expect(JSON.parse(db.projects[0].notes)).toEqual({
      client_pin: PIN,
      schedule: [],
      bride_groom_picks: true,
    });
    expect(res.carried).toBe(1);
    const third = db.storage_assets.find((r) => r.id.startsWith("c0000003"));
    expect(third).toMatchObject({ starred: true, bride_pick: true, groom_pick: true });
    // The groom-only pick is left as it was, and the other project's photo is untouched.
    expect(db.storage_assets.find((r) => r.id.startsWith("c0000002"))).toMatchObject({
      bride_pick: false,
      groom_pick: true,
    });
    expect(db.storage_assets.find((r) => r.id.startsWith("d0000001")).bride_pick).toBe(false);
  });

  test("switching picks off only changes the setting", async () => {
    const { setProjectPickMode } = await import("@/lib/projects.functions");
    const res = await (setProjectPickMode as any)({ data: { projectId: PROJECT, enabled: false } });
    expect(JSON.parse(db.projects[0].notes)).toEqual({ client_pin: PIN });
    expect(res.carried).toBe(0);
    expect(updates.filter((u) => u.table === "storage_assets")).toEqual([]);
  });

  test("picks can't be switched on before the migration", async () => {
    failUpdate = "column storage_assets.bride_pick does not exist";
    const before = db.projects[0].notes;
    const { setProjectPickMode } = await import("@/lib/projects.functions");
    await expect(
      (setProjectPickMode as any)({ data: { projectId: PROJECT, enabled: true } }),
    ).rejects.toThrow("database update first");
    expect(db.projects[0].notes).toBe(before);
  });
});
