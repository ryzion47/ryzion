/**
 * The studio Gallery front page: one card per client (project) with a cover and totals, loose
 * folders on their own.
 */
import { describe, expect, it } from "vitest";
import {
  buildGalleryOverview,
  folderCover,
  type OverviewAlbum,
  type OverviewPhoto,
} from "@/lib/storage/gallery-overview";

let seq = 0;
const photo = (album: string, o: Partial<OverviewPhoto> = {}): OverviewPhoto => {
  seq += 1;
  return {
    id: `p${String(seq).padStart(3, "0")}`,
    album_id: album,
    entity_id: null,
    bytes: 1000,
    starred: false,
    mime: "image/jpeg",
    original_name: `DSC_${String(seq).padStart(4, "0")}.jpg`,
    created_at: `2026-12-01T10:00:${String(seq % 60).padStart(2, "0")}Z`,
    thumb_status: "ready",
    thumb_width: 480,
    thumb_height: 320,
    ...o,
  };
};
const album = (id: string, name: string, project: string | null, at: string): OverviewAlbum => ({
  id,
  name,
  project_id: project,
  created_at: at,
});

describe("Gallery front page cards", () => {
  const albums = [
    album("w", "Wedding", "riya", "2026-12-10"),
    album("r", "Reception", "riya", "2026-12-12"),
    album("h", "Haldi", "kiran", "2026-11-01"),
    album("misc", "Studio portfolio", null, "2026-12-20"),
    album("gone", "Old folder", "deleted-project", "2026-10-01"),
  ];
  const projects = [
    { id: "riya", name: "Riya & Arjun", event_date: "2026-12-12", type: "wedding" },
    { id: "kiran", name: "Kiran & Meera", event_date: null, type: "wedding" },
  ];
  const photos = [
    photo("r", { bytes: 60_000_000 }),
    photo("r", { bytes: 50_000_000, starred: true }),
    photo("w", { bytes: 2_000 }),
    // Uploaded before album_id existed: belongs to its folder through entity_id.
    photo("", { album_id: null, entity_id: "h", bytes: 5 }),
  ];

  const o = buildGalleryOverview(albums, projects, photos);

  it("gives each client one card with its folders' photos and size", () => {
    const riya = o.projects.find((p) => p.id === "riya")!;
    expect(riya).toMatchObject({ name: "Riya & Arjun", count: 3, starred: 1 });
    expect(riya.bytes).toBe(110_002_000);
    // Folders by name: Reception before Wedding.
    expect(riya.albumIds).toEqual(["r", "w"]);
    expect(o.projects.find((p) => p.id === "kiran")).toMatchObject({ count: 1, bytes: 5 });
  });

  it("lists the client with the newest folder first", () => {
    expect(o.projects.map((p) => p.id)).toEqual(["riya", "kiran"]);
  });

  it("keeps folders with no readable project as loose folders, newest first", () => {
    expect(o.looseAlbumIds).toEqual(["misc", "gone"]);
  });

  it("counts every folder's photos on its own card too", () => {
    expect(o.albums.find((a) => a.id === "r")).toMatchObject({ count: 2, starred: 1 });
    expect(o.albums.find((a) => a.id === "misc")).toMatchObject({
      count: 0,
      bytes: 0,
      cover: null,
    });
  });
});

describe("client card cover", () => {
  const albums = [
    album("b", "2- Wedding", "p", "2026-12-01"),
    album("a", "1- Haldi", "p", "2026-12-01"),
  ];
  const projects = [{ id: "p", name: "Couple", event_date: null, type: null }];

  it("uses the cover the studio chose", () => {
    const photos = [photo("a")];
    const chosen = new Map([["p", { id: "chosen", thumbReady: true }]]);
    const o = buildGalleryOverview(albums, projects, photos, chosen);
    expect(o.projects[0].cover).toEqual({ id: "chosen", thumbReady: true });
  });

  it("else a starred photo, from any folder", () => {
    const starred = photo("b", { starred: true });
    const o = buildGalleryOverview(albums, projects, [photo("a"), starred]);
    expect(o.projects[0].cover?.id).toBe(starred.id);
  });

  it("else the first landscape photo of the first folder by name, never a RAW", () => {
    const raw = photo("a", { mime: "image/x-canon-cr3", original_name: "AAA_0001.CR3" });
    const portrait = photo("a", { thumb_width: 320, thumb_height: 480 });
    const landscape = photo("a");
    const otherFolder = photo("b");
    const o = buildGalleryOverview(albums, projects, [otherFolder, raw, portrait, landscape]);
    expect(o.projects[0].cover?.id).toBe(landscape.id);
  });
});

describe("folder cover", () => {
  it("prefers a photo whose thumbnail is ready over a 60 MB original still waiting", () => {
    const waiting = photo("f", { thumb_status: "pending", original_name: "A_0001.jpg" });
    const ready = photo("f", { original_name: "B_0002.jpg" });
    expect(folderCover([waiting, ready])).toEqual({ id: ready.id, thumbReady: true });
  });

  it("falls back to an unready photo rather than no cover", () => {
    const waiting = photo("f", { thumb_status: "pending", thumb_width: null, thumb_height: null });
    expect(folderCover([waiting])).toEqual({ id: waiting.id, thumbReady: false });
  });

  it("is null for a folder of camera RAW files only", () => {
    expect(folderCover([photo("f", { mime: "image/x-nikon-nef" })])).toBeNull();
  });
});
