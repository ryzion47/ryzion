/**
 * "Download Selected (ZIP)" — the archive builder behind the project Photos tab.
 * Regression for: downloads that looked stuck (sequential, no progress), missing originals added
 * as broken files, and links expiring mid-download.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { downloadZip, type ZipProgress } from "@/lib/zip-download";

const enc = (s: string) => new TextEncoder().encode(s);

/** A fake "Save as" target that records what was written. */
function fakeSaveTarget() {
  const chunks: Uint8Array[] = [];
  const state = { closed: false, aborted: false };
  const picker = vi.fn(async () => ({
    createWritable: async () => ({
      write: async (c: Uint8Array) => void chunks.push(c),
      close: async () => void (state.closed = true),
      abort: async () => void (state.aborted = true),
    }),
  }));
  const bytes = () => {
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
    let o = 0;
    for (const c of chunks) {
      out.set(c, o);
      o += c.byteLength;
    }
    return out;
  };
  return { picker, state, bytes };
}

/** Fake network: url → response body, or a status number. */
function fakeFetch(routes: Record<string, string | number | (() => string | number)>) {
  return vi.fn(async (url: string) => {
    const r = routes[url];
    const v = typeof r === "function" ? r() : r;
    if (v === undefined) throw new TypeError("Failed to fetch");
    if (typeof v === "number") return new Response("nope", { status: v });
    return new Response(enc(v));
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("downloadZip", () => {
  test("writes every file to the archive, in order, and reports progress", async () => {
    const target = fakeSaveTarget();
    vi.stubGlobal("window", { showSaveFilePicker: target.picker });
    vi.stubGlobal("fetch", fakeFetch({ "u/a": "AAA", "u/b": "BBBB", "u/c": "C" }));
    const progress: ZipProgress[] = [];

    const result = await downloadZip(
      "photos.zip",
      ["a", "b", "c"].map((k) => ({ name: `${k}.jpg`, getUrl: async () => `u/${k}` })),
      (p) => progress.push(p),
    );

    expect(result).toEqual({ status: "saved", saved: 3, skipped: [] });
    expect(target.state.closed).toBe(true);
    const files = unzipSync(target.bytes());
    expect(Object.keys(files)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(strFromU8(files["b.jpg"]!)).toBe("BBBB");
    expect(progress.at(-1)).toEqual({ done: 3, total: 3, bytes: 8 });
  });

  test("skips files that can't be fetched and names them", async () => {
    const target = fakeSaveTarget();
    vi.stubGlobal("window", { showSaveFilePicker: target.picker });
    vi.stubGlobal("fetch", fakeFetch({ "u/ok": "fine", "u/gone": 404 }));

    const result = await downloadZip(
      "photos.zip",
      [
        { name: "ok.jpg", getUrl: async () => "u/ok" },
        { name: "gone.jpg", getUrl: async () => "u/gone" },
        { name: "unsigned.jpg", getUrl: async () => null },
      ],
      () => {},
    );

    expect(result).toEqual({ status: "saved", saved: 1, skipped: ["gone.jpg", "unsigned.jpg"] });
    expect(Object.keys(unzipSync(target.bytes()))).toEqual(["ok.jpg"]);
  });

  test("keeps both files when two share a name", async () => {
    const target = fakeSaveTarget();
    vi.stubGlobal("window", { showSaveFilePicker: target.picker });
    vi.stubGlobal("fetch", fakeFetch({ "u/1": "one", "u/2": "two", "u/3": "three" }));

    await downloadZip(
      "photos.zip",
      [
        { name: "IMG_1.JPG", getUrl: async () => "u/1" },
        { name: "IMG_1.JPG", getUrl: async () => "u/2" },
        { name: "a/b.jpg", getUrl: async () => "u/3" },
      ],
      () => {},
    );

    expect(Object.keys(unzipSync(target.bytes()))).toEqual([
      "IMG_1.JPG",
      "IMG_1 (2).JPG",
      "a_b.jpg",
    ]);
  });

  test("re-signs once when a link has expired", async () => {
    const target = fakeSaveTarget();
    vi.stubGlobal("window", { showSaveFilePicker: target.picker });
    vi.stubGlobal("fetch", fakeFetch({ "u/old": 403, "u/new": "fresh" }));
    const getUrl = vi.fn().mockResolvedValueOnce("u/old").mockResolvedValueOnce("u/new");

    const result = await downloadZip("photos.zip", [{ name: "x.jpg", getUrl }], () => {});

    expect(result).toEqual({ status: "saved", saved: 1, skipped: [] });
    expect(getUrl).toHaveBeenCalledTimes(2);
  });

  test("nothing fetchable: no archive is kept", async () => {
    const target = fakeSaveTarget();
    vi.stubGlobal("window", { showSaveFilePicker: target.picker });
    vi.stubGlobal("fetch", fakeFetch({ "u/gone": 404 }));

    const result = await downloadZip(
      "photos.zip",
      [{ name: "gone.jpg", getUrl: async () => "u/gone" }],
      () => {},
    );

    expect(result).toEqual({ status: "empty", skipped: ["gone.jpg"] });
    expect(target.state.aborted).toBe(true);
  });

  test("closing the Save dialog cancels quietly", async () => {
    const picker = vi.fn(async () => {
      throw Object.assign(new Error("The user aborted a request."), { name: "AbortError" });
    });
    vi.stubGlobal("window", { showSaveFilePicker: picker });
    const fetchSpy = fakeFetch({});
    vi.stubGlobal("fetch", fetchSpy);

    const result = await downloadZip(
      "photos.zip",
      [{ name: "x.jpg", getUrl: async () => "u/x" }],
      () => {},
    );

    expect(result).toEqual({ status: "cancelled" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
