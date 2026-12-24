import { describe, expect, it } from "vitest";
import { chosenCoverId, pickClientCover } from "@/lib/storage/client-cover";
import { clientPortalMeta } from "@/lib/client-portal-meta";

const PROJECT = "11111111-1111-4111-8111-111111111111";
const ORG = "22222222-2222-4222-8222-222222222222";
const ALBUM = "33333333-3333-4333-8333-333333333333";
const CHOSEN = "44444444-4444-4444-8444-444444444444";
const AUTO = "55555555-5555-4555-8555-555555555555";

type Row = Record<string, unknown>;

/**
 * A tiny stand-in for the Supabase query builder: every filter narrows the table's rows, and the
 * query resolves to whatever is left (or the first row for maybeSingle).
 */
function fakeAdmin(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const q: any = {
        select: () => q,
        eq: (col: string, v: unknown) => ((rows = rows.filter((r) => r[col] === v)), q),
        in: (col: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[col]))), q),
        order: () => q,
        limit: (n: number) => ((rows = rows.slice(0, n)), q),
        maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) =>
          Promise.resolve({ data: rows, error: null }).then(ok, bad),
      };
      return q;
    },
  };
}

const photo = (over: Row): Row => ({
  path: `org/${over.id}.jpg`,
  mime: "image/jpeg",
  derivatives: null,
  width: 1600,
  height: 1067,
  original_name: `${over.id}.jpg`,
  created_at: "2026-12-01T00:00:00Z",
  organization_id: ORG,
  album_id: ALBUM,
  entity: "album",
  entity_id: ALBUM,
  starred: false,
  etag: "e",
  ...over,
});

function setup(notes: unknown, assets: Row[]) {
  return fakeAdmin({
    gallery_albums: [{ id: ALBUM, name: "1- Haldi", project_id: PROJECT }],
    projects: [{ id: PROJECT, organization_id: ORG, notes: JSON.stringify(notes) }],
    storage_assets: assets,
  });
}

describe("chosenCoverId", () => {
  it("reads portal_cover.asset_id from project notes", () => {
    expect(chosenCoverId(JSON.stringify({ portal_cover: { asset_id: CHOSEN } }))).toBe(CHOSEN);
  });
  it("ignores missing, malformed or non-uuid values", () => {
    expect(chosenCoverId(null)).toBeNull();
    expect(chosenCoverId("plain text notes")).toBeNull();
    expect(chosenCoverId(JSON.stringify({ portal_cover: { asset_id: "x" } }))).toBeNull();
  });
});

describe("pickClientCover with a studio-chosen cover", () => {
  const auto = photo({ id: AUTO, original_name: "DSC_0001.jpg" });

  it("uses the photo the studio picked", async () => {
    const admin = setup({ portal_cover: { asset_id: CHOSEN } }, [
      auto,
      photo({ id: CHOSEN, original_name: "DSC_0900.jpg" }),
    ]);
    expect((await pickClientCover(admin, PROJECT))?.id).toBe(CHOSEN);
  });

  it("uses an uploaded cover that belongs to the project, even with no folders", async () => {
    const admin = fakeAdmin({
      gallery_albums: [],
      projects: [
        {
          id: PROJECT,
          organization_id: ORG,
          notes: JSON.stringify({ portal_cover: { asset_id: CHOSEN } }),
        },
      ],
      storage_assets: [
        photo({
          id: CHOSEN,
          album_id: null,
          entity: "project",
          entity_id: PROJECT,
          module: "portal-cover",
        }),
      ],
    });
    expect((await pickClientCover(admin, PROJECT))?.id).toBe(CHOSEN);
  });

  it("falls back to the automatic pick for another studio's or another project's photo", async () => {
    const otherOrg = setup({ portal_cover: { asset_id: CHOSEN } }, [
      auto,
      photo({
        id: CHOSEN,
        original_name: "DSC_0900.jpg",
        organization_id: "99999999-9999-4999-8999-999999999999",
      }),
    ]);
    expect((await pickClientCover(otherOrg, PROJECT))?.id).toBe(AUTO);

    const otherProject = setup({ portal_cover: { asset_id: CHOSEN } }, [
      auto,
      photo({ id: CHOSEN, album_id: null, entity: "project", entity_id: "other" }),
    ]);
    expect((await pickClientCover(otherProject, PROJECT))?.id).toBe(AUTO);
  });

  it("falls back when the chosen upload never finished or was deleted", async () => {
    const unfinished = setup({ portal_cover: { asset_id: CHOSEN } }, [
      auto,
      photo({ id: CHOSEN, original_name: "DSC_0900.jpg", etag: null }),
    ]);
    expect((await pickClientCover(unfinished, PROJECT))?.id).toBe(AUTO);

    const deleted = setup({ portal_cover: { asset_id: CHOSEN } }, [auto]);
    expect((await pickClientCover(deleted, PROJECT))?.id).toBe(AUTO);
  });
});

describe("og:image address", () => {
  it("carries the cover version, so a new cover is fetched afresh", () => {
    const meta = clientPortalMeta(
      {
        name: "A",
        type: null,
        eventDate: null,
        studioName: null,
        cover: { ratio: 1.5, version: "44444444" },
      },
      "https://studio.ryzionos.com",
      "p-1",
    );
    const image = meta.find((m) => "property" in m && m.property === "og:image") as
      { content: string } | undefined;
    expect(image?.content).toBe(
      "https://studio.ryzionos.com/api/public/client-cover/p-1?v=44444444",
    );
  });
});
