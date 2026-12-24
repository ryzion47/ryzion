import { describe, expect, it } from "vitest";
import { selectAllPages, type SelectPage } from "@/lib/storage/select-all";
import { chooseCover, type CoverCandidate } from "@/lib/storage/client-cover";
import { clientPortalMeta } from "@/lib/client-portal-meta";

/** A fake table that, like the database API, never returns more than `cap` rows per select. */
function fakeTable(total: number, { cap = 1000, withCount = true, failAt = -1 } = {}) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: i }));
  const calls: number[] = [];
  const page = (from: number, to: number, wantCount: boolean): Promise<SelectPage> => {
    calls.push(from);
    if (from === failAt) return Promise.resolve({ data: null, error: { message: "boom" } });
    const end = Math.min(to + 1, from + cap);
    return Promise.resolve({
      data: rows.slice(from, end),
      error: null,
      count: withCount && wantCount ? total : null,
    });
  };
  return { page, calls };
}

describe("selectAllPages", () => {
  it("reads past the 1000-row cap (the 6- Pradhanam case: 1000 earlier photos, then more)", async () => {
    const t = fakeTable(1550);
    const rows = await selectAllPages<{ id: number }>(t.page);
    expect(rows).toHaveLength(1550);
    expect(rows.at(-1)).toEqual({ id: 1549 });
    expect(t.calls).toEqual([0, 1000]);
  });

  it("reads every page when the database gives no count", async () => {
    const t = fakeTable(2000, { withCount: false });
    const rows = await selectAllPages(t.page);
    expect(rows).toHaveLength(2000);
    expect(t.calls).toEqual([0, 1000, 2000]);
  });

  it("does one request for a small project", async () => {
    const t = fakeTable(37);
    expect(await selectAllPages(t.page)).toHaveLength(37);
    expect(t.calls).toEqual([0]);
  });

  it("throws instead of returning a partial list", async () => {
    const t = fakeTable(3500, { failAt: 2000 });
    await expect(selectAllPages(t.page)).rejects.toThrow("boom");
  });
});

const photo = (name: string, w: number, h: number, mime = "image/jpeg"): CoverCandidate => ({
  id: name,
  path: `o/${name}`,
  mime,
  width: w,
  height: h,
  original_name: name,
  created_at: "2026-12-01T00:00:00Z",
});

describe("chooseCover", () => {
  it("takes the first landscape photo in camera file order", () => {
    const cover = chooseCover([
      photo("DSC_0010.JPG", 4000, 6000),
      photo("DSC_0003.JPG", 6000, 4000),
      photo("DSC_0001.JPG", 4000, 6000),
      photo("DSC_0002.JPG", 6000, 4000),
    ]);
    expect(cover).toEqual({
      id: "DSC_0002.JPG",
      path: "o/DSC_0002.JPG",
      derivatives: null,
      ratio: 1.5,
    });
  });

  it("falls back to the first photo when every one is portrait", () => {
    const cover = chooseCover([photo("B.JPG", 4000, 6000), photo("A.JPG", 4000, 6000)]);
    expect(cover?.path).toBe("o/A.JPG");
  });

  it("skips formats a link card can't show", () => {
    expect(chooseCover([photo("A.HEIC", 6000, 4000, "image/heic")])).toBeNull();
    expect(chooseCover([])).toBeNull();
  });
});

const content = (meta: ReturnType<typeof clientPortalMeta>, key: string) =>
  meta.find((m) => ("property" in m && m.property === key) || ("name" in m && m.name === key)) as
    { content: string } | undefined;

describe("clientPortalMeta", () => {
  const preview = {
    name: "Indu | Gowtham",
    type: "Wedding",
    eventDate: "2026-08-26",
    studioName: "Riyaz",
    cover: { ratio: 1.5 },
  };

  it("shows the couple, date, studio and the cover photo", () => {
    const meta = clientPortalMeta(preview, "https://studio.ryzionos.com", "p-1");
    expect(meta[0]).toEqual({ title: "Indu | Gowtham · Riyaz" });
    expect(content(meta, "og:title")?.content).toBe("Indu | Gowtham");
    expect(content(meta, "og:description")?.content).toBe(
      "Wedding · 26 Aug 2026 · Photos by Riyaz",
    );
    expect(content(meta, "og:image")?.content).toBe(
      "https://studio.ryzionos.com/api/public/client-cover/p-1",
    );
    expect(content(meta, "og:image:height")?.content).toBe("533");
    expect(content(meta, "og:url")?.content).toBe("https://studio.ryzionos.com/client/p-1");
    expect(content(meta, "robots")?.content).toBe("noindex, nofollow");
  });

  it("leaves the image out when there is no cover or no origin", () => {
    expect(
      content(clientPortalMeta({ ...preview, cover: null }, "https://x", "p"), "og:image"),
    ).toBeUndefined();
    expect(content(clientPortalMeta(preview, null, "p"), "og:image")).toBeUndefined();
  });

  it("still names the page when the project can't be read", () => {
    const meta = clientPortalMeta(null, "https://x", "p");
    expect(meta[0]).toEqual({ title: "Your photos · Client Portal" });
    expect(content(meta, "robots")?.content).toBe("noindex, nofollow");
  });
});
