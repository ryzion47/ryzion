/**
 * Photographer feedback (Dec 2026): "photos aren't in order", "very slow", "upload errors when the
 * screen sleeps". Covers natural file-name order for galleries and the upload retry rules.
 */
import { describe, expect, test, vi } from "vitest";
import {
  assetIdsInFileOrder,
  compareFileOrder,
  inIdOrder,
  type FileOrderRow,
} from "@/lib/storage/file-order";
import {
  PermanentUploadError,
  reservationError,
  withRetries,
  isPermanent,
} from "@/lib/upload-retry";

const row = (id: string, name: string, created_at = "2026-12-01T00:00:00Z"): FileOrderRow => ({
  id,
  original_name: name,
  created_at,
});

describe("gallery order = camera file order", () => {
  test("numbers sort as numbers, case is ignored", () => {
    const names = [
      "DSC_0010.JPG",
      "dsc_0002.jpg",
      "DSC_0001.JPG",
      "IMG_10.jpg",
      "IMG_2.jpg",
      "A.jpg",
    ];
    const sorted = names.map((n, i) => row(String(i), n)).sort(compareFileOrder);
    expect(sorted.map((r) => r.original_name)).toEqual([
      "A.jpg",
      "DSC_0001.JPG",
      "dsc_0002.jpg",
      "DSC_0010.JPG",
      "IMG_2.jpg",
      "IMG_10.jpg",
    ]);
  });

  test("same name: earlier upload first, then id — stable across pages", () => {
    const sorted = [
      row("b", "x.jpg", "2026-12-02T00:00:00Z"),
      row("c", "x.jpg", "2026-12-01T00:00:00Z"),
      row("a", "x.jpg", "2026-12-02T00:00:00Z"),
    ].sort(compareFileOrder);
    expect(sorted.map((r) => r.id)).toEqual(["c", "a", "b"]);
  });

  test("reads every page of a big folder before sorting (PostgREST returns 1000 at a time)", async () => {
    const all = Array.from({ length: 2345 }, (_, i) => row(`id-${i}`, `DSC_${2345 - i}.jpg`));
    const filters: string[] = [];
    const admin = {
      from: () => ({
        select: () => {
          const q = {
            eq: (col: string, val: string) => (filters.push(`${col}=${val}`), q),
            order: () => q,
            range: async (from: number, to: number) => ({
              data: all.slice(from, to + 1),
              error: null,
            }),
          };
          return q;
        },
      }),
    };
    const ids = await assetIdsInFileOrder(admin, (q) => q.eq("album_id", "A1"));
    expect(ids).toHaveLength(2345);
    expect(ids[0]).toBe("id-2344"); // DSC_1
    expect(ids.at(-1)).toBe("id-0"); // DSC_2345
    expect(filters.every((f) => f === "album_id=A1")).toBe(true);
  });

  test("a fetched page is put back in file order", () => {
    expect(inIdOrder(["b", "a", "z"], [{ id: "a" }, { id: "b" }])).toEqual([
      { id: "b" },
      { id: "a" },
    ]);
  });
});

describe("upload retries", () => {
  const noWait = { sleep: vi.fn(async () => {}), waitOnline: async () => {} };

  test("a dropped connection is retried until it goes through", async () => {
    const step = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new Error("Upload failed (503)"))
      .mockResolvedValue("ok");
    await expect(withRetries(step, noWait)).resolves.toBe("ok");
    expect(step).toHaveBeenCalledTimes(3);
  });

  test("gives up after the last pause", async () => {
    const step = vi.fn().mockRejectedValue(new Error("Upload failed (500)"));
    await expect(withRetries(step, { ...noWait, delays: [1, 1, 1] })).rejects.toThrow("500");
    expect(step).toHaveBeenCalledTimes(4);
  });

  test("a full storage plan is not retried", async () => {
    const step = vi.fn().mockRejectedValue(new PermanentUploadError("Storage limit reached"));
    await expect(withRetries(step, noWait)).rejects.toThrow("Storage limit");
    expect(step).toHaveBeenCalledTimes(1);
  });

  test("waits for the internet before each attempt (laptop asleep / Wi-Fi down)", async () => {
    let online = false;
    const waits: number[] = [];
    const waitOnline = vi.fn(async () => {
      waits.push(Date.now());
      online = true;
    });
    const step = vi.fn(async () => {
      if (!online) throw new Error("offline");
      return "sent";
    });
    await expect(withRetries(step, { sleep: async () => {}, waitOnline })).resolves.toBe("sent");
    expect(waitOnline).toHaveBeenCalled();
  });

  test("a rate-limited reservation waits as long as the server asks", async () => {
    const sleep = vi.fn(async () => {});
    const step = vi
      .fn()
      .mockRejectedValueOnce(reservationError("Too many uploads. Try again in 40s."))
      .mockResolvedValue("ok");
    await withRetries(step, { sleep, waitOnline: async () => {} });
    expect(sleep).toHaveBeenCalledWith(40_000);
  });

  test("only 'too many uploads' is worth retrying when a reservation is refused", () => {
    expect(isPermanent(reservationError("Too many uploads. Try again in 12s."))).toBe(false);
    expect(isPermanent(reservationError("Storage limit reached for this studio"))).toBe(true);
  });
});

import { UploadQueue, uploadFile, type UploadDeps, type UploadJob } from "@/lib/upload-queue";

/** Fake server + storage. `script` decides each PUT's status per asset, in order. */
function fakeDeps(opts: {
  putStatuses?: Record<string, number[]>;
  reserveMessage?: string;
  delayMs?: number;
}) {
  let seq = 0;
  let inFlight = 0;
  let peak = 0;
  const calls = {
    reserve: 0,
    renew: [] as string[],
    finalize: [] as string[],
    cancel: [] as string[],
    puts: [] as string[],
  };
  const deps: UploadDeps = {
    convert: async (f) => f,
    reserve: async (_job, file) => {
      calls.reserve++;
      if (opts.reserveMessage) return { message: opts.reserveMessage };
      const assetId = `asset-${file.name}`;
      return { assetId, uploadUrl: `put://${assetId}/${seq++}` };
    },
    put: async (url) => {
      calls.puts.push(url);
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, opts.delayMs ?? 1));
      inFlight--;
      const asset = url.split("/")[2]!;
      const list = opts.putStatuses?.[asset];
      const status = list && list.length ? list.shift()! : 200;
      return { ok: status >= 200 && status < 300, status };
    },
    renew: async (assetId) => {
      calls.renew.push(assetId);
      return `put://${assetId}/renewed`;
    },
    finalize: async (assetId) => void calls.finalize.push(assetId),
    cancel: async (assetId) => void calls.cancel.push(assetId),
    retry: { sleep: async () => {}, waitOnline: async () => {}, delays: [1, 1, 1] },
  };
  return { deps, calls, peak: () => peak };
}

const file = (name: string) => new File([new Uint8Array(8)], name, { type: "image/jpeg" });
const job = (name: string): UploadJob => ({ file: file(name), albumId: "album-1" });

describe("upload engine", () => {
  test("an expired link is renewed for the SAME photo (no duplicate reservation)", async () => {
    const { deps, calls } = fakeDeps({ putStatuses: { "asset-a.jpg": [403, 200] } });
    await uploadFile(job("a.jpg"), deps);
    expect(calls.reserve).toBe(1);
    expect(calls.renew).toEqual(["asset-a.jpg"]);
    expect(calls.finalize).toEqual(["asset-a.jpg"]);
    expect(calls.cancel).toEqual([]);
  });

  test("a photo that keeps failing is cancelled, so no blank tile is left behind", async () => {
    const { deps, calls } = fakeDeps({ putStatuses: { "asset-b.jpg": [500, 500, 500, 500, 500] } });
    await expect(uploadFile(job("b.jpg"), deps)).rejects.toThrow("Upload failed (500)");
    await new Promise((r) => setTimeout(r, 5));
    expect(calls.cancel).toEqual(["asset-b.jpg"]);
    expect(calls.finalize).toEqual([]);
  });

  test("a refused reservation (storage full) fails at once and reserves nothing", async () => {
    const { deps, calls } = fakeDeps({ reserveMessage: "Storage limit reached" });
    await expect(uploadFile(job("c.jpg"), deps)).rejects.toThrow("Storage limit reached");
    expect(calls.reserve).toBe(1);
    expect(calls.cancel).toEqual([]);
  });

  test("never more than 4 at once; one summary when the batch ends", async () => {
    const { deps, peak } = fakeDeps({
      putStatuses: { "asset-p7.jpg": [500, 500, 500, 500] },
      delayMs: 3,
    });
    const done: string[] = [];
    const failed: string[] = [];
    const idle = new Promise<{ done: number; failed: number }>((resolve) => {
      const q = new UploadQueue(
        () => deps,
        () => ({
          onDone: (id) => done.push(id),
          onFailed: (id) => failed.push(id),
          onIdle: (b) => resolve(b),
        }),
        4,
      );
      q.add(Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, job: job(`p${i}.jpg`) })));
    });
    const totals = await idle;
    expect(peak()).toBeLessThanOrEqual(4);
    expect(peak()).toBeGreaterThan(1);
    expect(totals).toEqual({ done: 11, failed: 1, albums: new Set(["album-1"]) });
    expect(failed).toEqual(["p7"]);
  });

  test("Retry failed sends only the failed photos again", async () => {
    const { deps } = fakeDeps({ putStatuses: { "asset-r1.jpg": [500, 500, 500, 500] } });
    const batches: { done: number; failed: number }[] = [];
    let q!: UploadQueue;
    await new Promise<void>((resolve) => {
      q = new UploadQueue(
        () => deps,
        () => ({ onIdle: (b) => (batches.push(b), resolve()) }),
        4,
      );
      q.add([
        { id: "r0", job: job("r0.jpg") },
        { id: "r1", job: job("r1.jpg") },
      ]);
    });
    expect(q.canRetry("r1")).toBe(true);
    expect(q.canRetry("r0")).toBe(false); // finished files are released
    await new Promise<void>((resolve) => {
      const before = batches.length;
      const poll = setInterval(
        () => batches.length > before && (clearInterval(poll), resolve()),
        2,
      );
      q.retry(["r1", "r0"]);
    });
    expect(batches.at(-1)).toMatchObject({ done: 1, failed: 0 });
  });
});

describe("client gallery: tiles and signed pages use the same order", () => {
  test("the tile list sorted for display matches the order pages are signed in", async () => {
    // Uploaded out of order (4 lanes, two batches): created_at no longer follows the file names.
    const rows: FileOrderRow[] = [
      row("a", "DSC_0003.jpg", "2026-12-08T10:00:01Z"),
      row("b", "DSC_0001.jpg", "2026-12-08T10:00:03Z"),
      row("c", "DSC_0010.jpg", "2026-12-08T09:00:00Z"),
      row("d", "DSC_0002.jpg", "2026-12-08T10:00:02Z"),
    ];
    const tiles = [...rows].sort(compareFileOrder).map((r) => r.id); // getClientPortalData
    const admin = {
      from: () => ({
        select: () => {
          const q = {
            eq: () => q,
            order: () => q,
            range: async () => ({ data: rows, error: null }),
          };
          return q;
        },
      }),
    };
    const pages = await assetIdsInFileOrder(admin, (q) => q.eq("album_id", "x")); // getClientAlbumPhotos
    expect(tiles).toEqual(pages);
    expect(tiles).toEqual(["b", "d", "a", "c"]);
  });
});
