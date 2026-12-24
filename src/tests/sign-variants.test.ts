/**
 * Studio tile and cover links (signAssetUrls, and the covers the Gallery front page gets back
 * already signed): a derivative served as is, a safe original downscaled by the CDN, never a big
 * RAW original.
 */
import { afterEach, describe, expect, it } from "vitest";
import { signVariantUrls } from "@/lib/storage/sign-variants";
import { __setStorageProvider } from "@/storage/storage.service";
import type { StorageProvider } from "@/storage/provider";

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

const rows = [
  {
    id: "thumbed",
    path: "o/1.jpg",
    mime: "image/jpeg",
    bytes: 30_000_000,
    derivatives: { thumb: { path: "o/1_thumb.webp" } },
  },
  { id: "small", path: "o/2.jpg", mime: "image/jpeg", bytes: 3_000_000, derivatives: null },
  { id: "big", path: "o/3.jpg", mime: "image/jpeg", bytes: 30_000_000, derivatives: null },
  { id: "raw", path: "o/4.cr3", mime: "image/x-canon-cr3", bytes: 4_000_000, derivatives: null },
];

describe("signVariantUrls", () => {
  it("serves a thumbnail as is, downscales a small original, leaves big and RAW originals out", async () => {
    __setStorageProvider(fakeProvider);
    const urls = await signVariantUrls(
      rows,
      [
        { id: "thumbed", variant: "thumb" },
        { id: "small", variant: "original" },
        { id: "big", variant: "original" },
        { id: "raw", variant: "original" },
        { id: "not-mine", variant: "thumb" },
      ],
      { ttl: 900, width: 400 },
    );
    expect(urls).toEqual({
      thumbed: "https://cdn.test/o/1_thumb.webp",
      small: "https://cdn.test/o/2.jpg?w=400",
    });
    // The derivative isn't sent through the CDN resize (that would bill a transformation).
    expect(signed.find((s) => s.path === "o/1_thumb.webp")?.width).toBeUndefined();
  });

  it("gives no original at all without a width to downscale to", async () => {
    __setStorageProvider(fakeProvider);
    const urls = await signVariantUrls(rows, [{ id: "small", variant: "original" }], { ttl: 900 });
    expect(urls).toEqual({});
  });
});
