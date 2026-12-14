import { describe, it, expect } from "vitest";
import {
  FACE_INDEX_BATCH,
  FACE_INDEX_PARALLEL,
  FACE_INDEX_PAGE,
  indexFaces,
  parseWorkerReply,
  type FaceIndexAsset,
  type FaceIndexDeps,
  type WorkerFace,
} from "@/lib/storage/face-index-core";

const asset = (i: number, webp = true): FaceIndexAsset => ({
  id: `a${i}`,
  path: `orig/${i}.jpg`,
  derivatives: webp ? { webp: { path: `webp/${i}.webp` } } : null,
});

const previewKey = (a: FaceIndexAsset) =>
  ((a.derivatives as { webp?: { path: string } } | null)?.webp?.path ?? a.path) as string;

const face = (assetId: string): WorkerFace => ({
  asset_id: assetId,
  bounding_box: { x: 1, y: 1, width: 10, height: 10 },
  embedding: [0.1],
  confidence: 0.9,
});

/** A fake worker: records every call; `facesFor` decides what it finds for a URL. */
function fakeWorker(facesFor: (url: string, assetId: string) => number) {
  const calls: { asset_id: string; url: string }[][] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const deps: FaceIndexDeps = {
    previewKey,
    sign: async (key) => `signed:${key}`,
    callWorker: async (photos) => {
      calls.push(photos);
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return photos.flatMap((p) =>
        Array.from({ length: facesFor(p.url, p.asset_id) }, () => face(p.asset_id)),
      );
    },
  };
  return { deps, calls, maxInFlight: () => maxInFlight };
}

describe("indexFaces", () => {
  it("sends the webp derivative, not the camera original", async () => {
    const w = fakeWorker(() => 1);
    const faces = await indexFaces([asset(1), asset(2, false)], w.deps);
    expect(w.calls).toHaveLength(1);
    expect(w.calls[0]!.map((p) => p.url)).toEqual(["signed:webp/1.webp", "signed:orig/2.jpg"]);
    expect(faces).toHaveLength(2);
  });

  it("retries a no-faces derivative batch once with the originals", async () => {
    // The worker "can't read" webp: nothing from derivatives, faces from originals.
    const w = fakeWorker((url) => (url.endsWith(".webp") ? 0 : 2));
    const faces = await indexFaces([asset(1), asset(2)], w.deps);
    expect(w.calls).toHaveLength(2);
    expect(w.calls[1]!.map((p) => p.url)).toEqual(["signed:orig/1.jpg", "signed:orig/2.jpg"]);
    expect(faces).toHaveLength(4);
  });

  it("does not retry when the batch was already originals", async () => {
    const w = fakeWorker(() => 0);
    const faces = await indexFaces([asset(1, false), asset(2, false)], w.deps);
    expect(w.calls).toHaveLength(1);
    expect(faces).toEqual([]);
  });

  it("splits a page into batches and keeps at most FACE_INDEX_PARALLEL in flight", async () => {
    const assets = Array.from({ length: FACE_INDEX_PAGE + 5 }, (_, i) => asset(i));
    const w = fakeWorker(() => 1);
    const faces = await indexFaces(assets, w.deps);
    expect(w.calls.every((c) => c.length <= FACE_INDEX_BATCH)).toBe(true);
    expect(
      w.calls
        .flat()
        .map((p) => p.asset_id)
        .sort(),
    ).toEqual(assets.map((a) => a.id).sort());
    expect(w.maxInFlight()).toBeLessThanOrEqual(FACE_INDEX_PARALLEL);
    expect(faces).toHaveLength(assets.length);
  });

  it("drops faces the worker reports for photos it wasn't sent", async () => {
    const deps: FaceIndexDeps = {
      previewKey,
      sign: async (k) => k,
      callWorker: async () => [face("a1"), face("someone-else")],
    };
    expect((await indexFaces([asset(1)], deps)).map((f) => f.asset_id)).toEqual(["a1"]);
  });

  it("propagates a worker failure instead of reporting zero faces", async () => {
    const deps: FaceIndexDeps = {
      previewKey,
      sign: async (k) => k,
      callWorker: async () => {
        throw new Error("Face worker returned HTTP 502");
      },
    };
    await expect(indexFaces([asset(1)], deps)).rejects.toThrow("HTTP 502");
  });
});

describe("parseWorkerReply", () => {
  it("returns the faces of a successful reply", () => {
    expect(parseWorkerReply(200, { success: true, faces: [face("a1")] })).toHaveLength(1);
  });

  it("throws on an HTTP error, a failed reply, or a reply without a faces list", () => {
    expect(() => parseWorkerReply(502, null)).toThrow("HTTP 502");
    expect(() => parseWorkerReply(200, { success: false, error: "GPU down" })).toThrow("GPU down");
    expect(() => parseWorkerReply(200, { success: true })).toThrow();
    expect(() => parseWorkerReply(200, null)).toThrow();
  });
});
