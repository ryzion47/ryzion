/**
 * Justified gallery rows (photographer feedback, Dec 2026: "thumbnails all cropped square").
 * Every photo keeps its shape; rows fill the width exactly; nothing is left alone and stretched.
 */
import { describe, expect, test } from "vitest";
import { buildRows } from "@/lib/justified-rows";
import { aspectRatioOf } from "@/lib/storage/aspect";

const W = 930;
const GAP = 8;
const T = 270;
const items = (ratios: number[]) => ratios.map((ratio, i) => ({ item: `p${i}`, ratio }));
const rowWidth = (row: { items: { ratio: number }[]; height: number }) =>
  row.items.reduce((s, it) => s + it.ratio * row.height, 0) + GAP * (row.items.length - 1);

describe("buildRows", () => {
  test("full rows fill the width exactly and stay near the target height", () => {
    const rows = buildRows(
      items([1.5, 0.67, 0.67, 1.5, 1.78, 0.75, 1.5, 1.5, 0.67, 1.33]),
      W,
      T,
      GAP,
    );
    for (const row of rows.slice(0, -1)) {
      expect(rowWidth(row)).toBeCloseTo(W, 6);
      expect(row.height).toBeGreaterThan(T * 0.6);
      expect(row.height).toBeLessThan(T * 1.6);
    }
  });

  test("a photo isn't left alone and blown up when the next one doesn't quite fit", () => {
    // 16:9 followed by a wide panorama: a greedy wrap left the 16:9 alone at ~520px tall.
    const rows = buildRows(items([1.5, 1.5, 1.78, 2.6, 1.5, 1.5]), W, T, GAP);
    const tallest = Math.max(...rows.map((r) => r.height));
    expect(tallest).toBeLessThan(T * 1.5);
    expect(rows.every((r) => r.items.length > 1 || r === rows.at(-1))).toBe(true);
  });

  test("the last, partial row keeps the target height (not stretched)", () => {
    const rows = buildRows(items([1.5, 1.5, 1.5, 0.67]), W, T, GAP);
    const last = rows.at(-1)!;
    expect(last.height).toBeLessThanOrEqual(T);
    expect(rowWidth(last)).toBeLessThanOrEqual(W + 1e-6);
  });

  test("every photo appears once, in order", () => {
    const list = items(Array.from({ length: 57 }, (_, i) => [1.5, 0.67, 1.33, 1.78][i % 4]!));
    const out = buildRows(list, 375, 150, 6).flatMap((r) => r.items.map((it) => it.item));
    expect(out).toEqual(list.map((e) => e.item));
  });
});

describe("aspectRatioOf", () => {
  test("uses the rotated thumbnail's size; portrait camera files read as portrait", () => {
    expect(aspectRatioOf({ derivatives: { thumb: { path: "t", width: 320, height: 480 } } })).toBe(
      0.667,
    );
    expect(aspectRatioOf({ derivatives: { webp: { width: 1800, height: 1200 } } })).toBe(1.5);
    expect(aspectRatioOf({ derivatives: {}, width: 6000, height: 4000 })).toBe(1.5);
    expect(aspectRatioOf({ derivatives: { thumb: "legacy/path.webp" } })).toBeNull();
    expect(aspectRatioOf({})).toBeNull();
  });
});
