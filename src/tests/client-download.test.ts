/**
 * Client-portal photo downloads (studio request, 26 Dec): part planning for big folders, batched
 * URL signing, the studio's switch default, and cancelling a ZIP.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  UNKNOWN_PHOTO_BYTES,
  createUrlBatcher,
  formatSize,
  planZipParts,
  totalBytes,
} from "@/lib/client-download";
import { downloadsSwitchOn } from "@/lib/client-downloads.server";
import { downloadZip } from "@/lib/zip-download";

const MB = 1024 * 1024;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("planZipParts", () => {
  test("keeps everything in one part when it fits", () => {
    const items = [{ bytes: 10 * MB }, { bytes: 20 * MB }];
    expect(planZipParts(items, 100 * MB)).toEqual([items]);
  });

  test("splits in order without going over the limit", () => {
    const items = [1, 2, 3, 4, 5].map((i) => ({ id: i, bytes: 200 * MB }));
    const parts = planZipParts(items, 500 * MB);
    expect(parts.map((p) => p.map((i) => i.id))).toEqual([[1, 2], [3, 4], [5]]);
  });

  test("a photo bigger than the limit gets a part of its own", () => {
    const items = [
      { id: "a", bytes: 10 * MB },
      { id: "raw", bytes: 900 * MB },
      { id: "b", bytes: 10 * MB },
    ];
    const parts = planZipParts(items, 500 * MB);
    expect(parts.map((p) => p.map((i) => i.id))).toEqual([["a"], ["raw"], ["b"]]);
  });

  test("streaming (no limit) is always one part", () => {
    const items = Array.from({ length: 800 }, () => ({ bytes: 25 * MB }));
    expect(planZipParts(items, Number.POSITIVE_INFINITY)).toHaveLength(1);
  });

  test("unknown sizes count as a typical photo", () => {
    expect(totalBytes([{ bytes: null }, { bytes: 0 }, { bytes: 5 * MB }])).toBe(
      2 * UNKNOWN_PHOTO_BYTES + 5 * MB,
    );
  });
});

test("formatSize", () => {
  expect(formatSize(840 * MB)).toBe("840 MB");
  expect(formatSize(2.4 * 1024 * MB)).toBe("2.4 GB");
  expect(formatSize(10)).toBe("1 MB");
});

describe("createUrlBatcher", () => {
  test("signs 60 at a time and reuses the batch", async () => {
    const ids = Array.from({ length: 130 }, (_, i) => `p${i}`);
    const signBatch = vi.fn(async (batch: string[]) =>
      Object.fromEntries(batch.map((id) => [id, `u/${id}`])),
    );
    const getUrl = createUrlBatcher(ids, signBatch);
    for (const id of ids) expect(await getUrl(id)).toBe(`u/${id}`);
    expect(signBatch).toHaveBeenCalledTimes(3);
    expect(signBatch.mock.calls[0]![0]).toHaveLength(60);
  });

  test("concurrent requests share one signing call", async () => {
    const signBatch = vi.fn(async (batch: string[]) =>
      Object.fromEntries(batch.map((id) => [id, `u/${id}`])),
    );
    const getUrl = createUrlBatcher(["a", "b", "c"], signBatch);
    expect(await Promise.all([getUrl("a"), getUrl("b"), getUrl("c")])).toEqual([
      "u/a",
      "u/b",
      "u/c",
    ]);
    expect(signBatch).toHaveBeenCalledTimes(1);
  });

  test("a second request for the same photo (a failed try) re-signs it", async () => {
    let round = 0;
    const signBatch = vi.fn(async (batch: string[]) => {
      round++;
      return Object.fromEntries(batch.map((id) => [id, `u/${id}/${round}`]));
    });
    const getUrl = createUrlBatcher(["a", "b"], signBatch);
    expect(await getUrl("a")).toBe("u/a/1");
    expect(await getUrl("a")).toBe("u/a/2");
  });

  test("old links are re-signed", async () => {
    let t = 0;
    let round = 0;
    const signBatch = vi.fn(async (batch: string[]) => {
      round++;
      return Object.fromEntries(batch.map((id) => [id, `u/${id}/${round}`]));
    });
    const getUrl = createUrlBatcher(["a", "b"], signBatch, { maxAgeMs: 1000, now: () => t });
    expect(await getUrl("a")).toBe("u/a/1");
    t = 5000;
    expect(await getUrl("b")).toBe("u/b/2");
  });

  test("a photo the server didn't sign comes back null", async () => {
    const getUrl = createUrlBatcher(["a", "gone"], async () => ({ a: "u/a" }));
    expect(await getUrl("gone")).toBeNull();
  });
});

describe("the studio's download switch", () => {
  test("is on unless the studio turned it off", () => {
    expect(downloadsSwitchOn(null)).toBe(true);
    expect(downloadsSwitchOn({ portal_branding: true })).toBe(true);
    expect(downloadsSwitchOn({ client_downloads: true })).toBe(true);
    expect(downloadsSwitchOn({ client_downloads: false })).toBe(false);
  });
});

describe("downloadZip cancel", () => {
  test("aborting stops the download and discards the archive", async () => {
    const state = { closed: false, aborted: false };
    vi.stubGlobal("window", {
      showSaveFilePicker: async () => ({
        createWritable: async () => ({
          write: async () => {},
          close: async () => void (state.closed = true),
          abort: async () => void (state.aborted = true),
        }),
      }),
    });
    const controller = new AbortController();
    let fetched = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: { signal?: AbortSignal }) => {
        fetched++;
        if (fetched === 1) controller.abort();
        if (init?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
        return new Response(new TextEncoder().encode("x"));
      }),
    );

    const result = await downloadZip(
      "photos.zip",
      ["a", "b", "c", "d", "e"].map((k) => ({ name: `${k}.jpg`, getUrl: async () => `u/${k}` })),
      () => {},
      { signal: controller.signal },
    );
    expect(result).toEqual({ status: "cancelled" });
    expect(state.aborted).toBe(true);
    expect(state.closed).toBe(false);
  });
});
