import { describe, it, expect } from "vitest";
import { resolveVariantPath } from "../storage/provider";
import { DERIVATIVE_SPECS, derivativeKey } from "../lib/storage/derivatives.server";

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
