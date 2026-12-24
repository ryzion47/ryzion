import { describe, expect, it } from "vitest";
import { gstinProblem, normalizeGstin } from "@/lib/gst";

describe("gstinProblem", () => {
  it("accepts a real-format GSTIN with a valid checksum", () => {
    expect(gstinProblem("27AAPFU0939F1ZV")).toBeNull();
    expect(gstinProblem(" 27aapfu0939f1zv ")).toBeNull();
  });
  it("rejects short, malformed and bad-checksum values", () => {
    expect(gstinProblem("BADGST123")).toMatch(/15 characters/);
    expect(gstinProblem("27AAPFU0939F1XV")).toMatch(/doesn't look like/);
    expect(gstinProblem("27AAPFU0939F1ZA")).toMatch(/last character/);
    expect(gstinProblem("45AAPFU0939F1ZV")).toMatch(/state code/);
  });
  it("normalizes spacing and case", () => {
    expect(normalizeGstin("27 aapfu 0939f1zv")).toBe("27AAPFU0939F1ZV");
  });
});
