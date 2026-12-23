/**
 * The logged-in client's photo selection page: every photo listed (in folder, then camera file
 * order) as metadata, with URLs signed a screenful at a time.
 */
import { afterEach, describe, expect, it } from "vitest";
import { inFolderFileOrder } from "@/lib/storage/file-order";
import { selectAllPages, type SelectPage } from "@/lib/storage/select-all";
import { signClientPhotos } from "@/lib/storage/sign-client-photos";
import { __setStorageProvider } from "@/storage/storage.service";
import type { StorageProvider } from "@/storage/provider";

type Row = { id: string; album_id: string | null; original_name: string; created_at: string };
const row = (id: string, album: string | null, name: string, at = "2026-12-01"): Row => ({
  id,
  album_id: album,
  original_name: name,
  created_at: at,
});

describe("selection order: folder by folder, camera file order inside each", () => {
  const albums = [
    { id: "a10", name: "10- Reception" },
    { id: "a2", name: "2- Mehendi" },
    { id: "a1", name: "1- Haldi" },
  ];

  it("orders folders by name with numbers compared as numbers, files naturally within", () => {
    const rows = [
      row("r1", "a10", "DSC_0001.jpg"),
      row("m10", "a2", "DSC_0010.jpg"),
      row("h2", "a1", "DSC_0002.jpg"),
      row("m2", "a2", "DSC_0002.jpg"),
      row("h1", "a1", "DSC_0001.jpg"),
    ];
    expect(inFolderFileOrder(rows, albums).map((r) => r.id)).toEqual([
      "h1",
      "h2",
      "m2",
      "m10",
      "r1",
    ]);
  });

  it("does not interleave folders that restart at DSC_0001", () => {
    const rows = [row("m1", "a2", "DSC_0001.jpg"), row("h9", "a1", "DSC_0009.jpg")];
    expect(inFolderFileOrder(rows, albums).map((r) => r.id)).toEqual(["h9", "m1"]);
  });

  it("puts photos of unknown folders last and leaves the input untouched", () => {
    const rows = [row("x", null, "A.jpg"), row("h1", "a1", "Z.jpg")];
    const copy = [...rows];
    expect(inFolderFileOrder(rows, albums).map((r) => r.id)).toEqual(["h1", "x"]);
    expect(rows).toEqual(copy);
  });
});

describe("selection list reads past the 1000-row API cap", () => {
  it("returns all 2,350 photos of a big wedding, not the first 1000", async () => {
    const all = Array.from({ length: 2350 }, (_, i) => ({ id: `p${i}` }));
    const page = async (from: number, to: number, withCount: boolean): Promise<SelectPage> => ({
      // The API never returns more than 1000 rows for one select.
      data: all.slice(from, Math.min(to + 1, from + 1000)),
      error: null,
      count: withCount ? all.length : null,
    });
    const rows = await selectAllPages<{ id: string }>(page);
    expect(rows).toHaveLength(2350);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2350);
  });
});

describe("signClientPhotos (selection page + PIN portal)", () => {
  const signed: { path: string; width?: number }[] = [];
  const fakeProvider = {
    signGet: async (path: string, _ttl: number, opts?: { width?: number }) => {
      signed.push({ path, width: opts?.width });
      return { url: `https://cdn.test/${path}${opts?.width ? `?w=${opts.width}` : ""}` };
    },
  } as unknown as StorageProvider;

  afterEach(() => {
    signed.length = 0;
    __setStorageProvider(null);
  });

  it("serves derivatives when they exist, CDN-downscales big JPEGs, never inlines a RAW", async () => {
    __setStorageProvider(fakeProvider);
    const [withThumb, bigJpeg, raw] = await signClientPhotos([
      {
        id: "1",
        path: "o/1.jpg",
        mime: "image/jpeg",
        bytes: 5_000_000,
        derivatives: { thumb: { path: "o/1_thumb.webp" }, webp: { path: "o/1.webp" } },
      },
      // 30 MB JPEG with no derivative yet: still a small resized thumb (no 12 MB cap).
      { id: "2", path: "o/2.jpg", mime: "image/jpeg", bytes: 30_000_000, derivatives: null },
      { id: "3", path: "o/3.cr3", mime: "image/x-canon-cr3", bytes: 40_000_000, derivatives: null },
    ]);

    expect(withThumb).toMatchObject({
      id: "1",
      hasThumb: true,
      thumbUrl: "https://cdn.test/o/1_thumb.webp",
      previewUrl: "https://cdn.test/o/1.webp",
      url: "https://cdn.test/o/1.jpg",
    });
    expect(bigJpeg).toMatchObject({
      hasThumb: false,
      thumbUrl: "https://cdn.test/o/2.jpg?w=400",
      previewUrl: "https://cdn.test/o/2.jpg?w=1600",
    });
    expect(raw).toMatchObject({ hasThumb: false, thumbUrl: null, previewUrl: null });
    // The RAW's original is signed only as the download link, never resized into an <img>.
    expect(signed.filter((s) => s.path === "o/3.cr3")).toEqual([
      { path: "o/3.cr3", width: undefined },
    ]);
  });
});
