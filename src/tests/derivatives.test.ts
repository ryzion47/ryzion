import { describe, it, expect } from "vitest";
import { resolveVariantPath } from "../storage/provider";
import {
  DERIVATIVE_SPECS,
  derivativeKey,
  extractLargestEmbeddedJpeg,
} from "../lib/storage/derivatives.server";

/** A minimal, valid-enough JPEG byte run (SOI … EOI) of a given payload length. */
function fakeJpeg(payload: number): Buffer {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    Buffer.alloc(payload, 0x7f),
    Buffer.from([0xff, 0xd9]),
  ]);
}

const ORIGINAL = "tenant/t1/gallery/album/a1/photo.jpg";
const ASSET = "11111111-2222-3333-4444-555555555555";

describe("derivative keys", () => {
  it("keeps derivatives under the original's tenant prefix", () => {
    const key = derivativeKey(ORIGINAL, ASSET, "thumb");
    // Tenant scoping is load-bearing: the storage audit, usage rollups and any future
    // lifecycle rule all read the tenant out of the key.
    expect(key.startsWith("tenant/t1/")).toBe(true);
    expect(key).toBe(`tenant/t1/gallery/album/a1/derivatives/${ASSET}/thumb.webp`);
  });

  it("gives each kind its own key with the right extension", () => {
    const keys = (["thumb", "webp", "avif"] as const).map((k) => derivativeKey(ORIGINAL, ASSET, k));
    expect(new Set(keys).size).toBe(3);
    expect(keys[2].endsWith(".avif")).toBe(true);
  });

  it("does not collide across assets in the same album", () => {
    const a = derivativeKey(ORIGINAL, "aaaaaaaa-0000-0000-0000-000000000000", "thumb");
    const b = derivativeKey(ORIGINAL, "bbbbbbbb-0000-0000-0000-000000000000", "thumb");
    expect(a).not.toBe(b);
  });

  it("handles a key with no directory component", () => {
    expect(derivativeKey("photo.jpg", ASSET, "thumb")).toBe(`derivatives/${ASSET}/thumb.webp`);
  });
});

describe("variant resolution", () => {
  const derivatives = {
    thumb: { path: "tenant/t1/gallery/album/a1/derivatives/x/thumb.webp", bytes: 11990 },
  };

  it("serves the derivative when it exists", () => {
    expect(resolveVariantPath(ORIGINAL, derivatives, "thumb")).toBe(derivatives.thumb.path);
  });

  it("falls back to the original when the derivative is not rendered yet", () => {
    // The grid requests `thumb` before the worker has caught up. It must show the full-size
    // image, not a 404.
    expect(resolveVariantPath(ORIGINAL, derivatives, "avif")).toBe(ORIGINAL);
    expect(resolveVariantPath(ORIGINAL, {}, "thumb")).toBe(ORIGINAL);
    expect(resolveVariantPath(ORIGINAL, null, "thumb")).toBe(ORIGINAL);
    expect(resolveVariantPath(ORIGINAL, undefined, "thumb")).toBe(ORIGINAL);
  });

  it("always serves the original for the original variant", () => {
    expect(resolveVariantPath(ORIGINAL, derivatives, "original")).toBe(ORIGINAL);
  });

  it("accepts a bare path string, which is what the old readers assumed", () => {
    expect(resolveVariantPath(ORIGINAL, { thumb: "some/other/thumb.webp" }, "thumb")).toBe(
      "some/other/thumb.webp",
    );
  });

  it("never returns an empty path", () => {
    // An object rather than a path would previously have been handed straight to signGet.
    expect(resolveVariantPath(ORIGINAL, { thumb: "" }, "thumb")).toBe(ORIGINAL);
    expect(resolveVariantPath(ORIGINAL, { thumb: { bytes: 1 } }, "thumb")).toBe(ORIGINAL);
  });
});

describe("RAW embedded-JPEG extraction", () => {
  it("pulls the LARGEST embedded JPEG (the full-res preview), not the tiny thumbnail", () => {
    // A RAW layout: header, a small embedded thumbnail, fake sensor payload, then the big preview.
    const header = Buffer.from("II*\u0000padding-padding");
    const tinyThumb = fakeJpeg(4_000);
    const sensor = Buffer.alloc(100_000, 0x2a);
    const bigPreview = fakeJpeg(80_000);
    const raw = Buffer.concat([header, tinyThumb, sensor, bigPreview, Buffer.alloc(500, 0)]);

    const got = extractLargestEmbeddedJpeg(raw);
    expect(got).not.toBeNull();
    expect(got!.length).toBe(bigPreview.length);
    expect(got![0]).toBe(0xff);
    expect(got![1]).toBe(0xd8);
    expect(got![got!.length - 1]).toBe(0xd9);
  });

  it("returns null when there is no embedded JPEG (so the job fails cleanly, not silently)", () => {
    expect(extractLargestEmbeddedJpeg(Buffer.alloc(10_000, 0x11))).toBeNull();
  });

  it("ignores a sub-2KB match that could only be junk, not a real preview", () => {
    expect(extractLargestEmbeddedJpeg(fakeJpeg(100))).toBeNull();
  });
});

describe("derivative specs", () => {
  it("keeps the thumb far smaller than the full-view variants", () => {
    // The thumb is fetched once per photo per page load; it is the cost driver.
    expect(DERIVATIVE_SPECS.thumb.maxEdge).toBeLessThan(DERIVATIVE_SPECS.webp.maxEdge);
    expect(DERIVATIVE_SPECS.thumb.maxEdge).toBeLessThan(DERIVATIVE_SPECS.avif.maxEdge);
  });

  it("only emits formats a browser can decode from an <img> tag", () => {
    for (const spec of Object.values(DERIVATIVE_SPECS)) {
      expect(["image/webp", "image/avif"]).toContain(spec.contentType);
      expect(spec.quality).toBeGreaterThan(0);
      expect(spec.quality).toBeLessThanOrEqual(100);
    }
  });
});
