import { describe, expect, it } from "vitest";
import { isPhotoFile, isPhotoUpload } from "@/lib/photo-files";

describe("isPhotoFile", () => {
  it("accepts images by MIME type", () => {
    expect(isPhotoFile({ name: "DSC_1.jpg", type: "image/jpeg" })).toBe(true);
    expect(isPhotoFile({ name: "x", type: "image/png" })).toBe(true);
  });
  it("accepts HEIC with no MIME type by extension", () => {
    expect(isPhotoFile({ name: "IMG_0001.HEIC", type: "" })).toBe(true);
    expect(isPhotoFile({ name: "IMG_0001.heic", type: "application/octet-stream" })).toBe(true);
  });
  it("rejects text, video and documents", () => {
    expect(isPhotoFile({ name: "notes.txt", type: "text/plain" })).toBe(false);
    expect(isPhotoFile({ name: "clip.mp4", type: "video/mp4" })).toBe(false);
    expect(isPhotoFile({ name: "contract.pdf", type: "" })).toBe(false);
    expect(isPhotoUpload("fake.jpg", "text/plain")).toBe(false);
  });
});
