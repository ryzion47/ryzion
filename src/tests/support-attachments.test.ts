import { describe, it, expect } from "vitest";
import { validateAttachment, formatBytes, MAX_ATTACHMENT_BYTES } from "../lib/support-attachments";

describe("validateAttachment", () => {
  it("accepts a normal PNG screenshot", () => {
    expect(validateAttachment({ type: "image/png", size: 500_000, name: "shot.png" })).toBeNull();
  });

  it("accepts a PDF", () => {
    expect(
      validateAttachment({ type: "application/pdf", size: 1000, name: "invoice.pdf" }),
    ).toBeNull();
  });

  it("accepts by extension when the browser gives no MIME type", () => {
    expect(validateAttachment({ type: "", size: 1000, name: "photo.HEIC" })).toBeNull();
  });

  it("rejects an unsupported type", () => {
    expect(validateAttachment({ type: "application/zip", size: 1000, name: "logs.zip" })).toMatch(
      /unsupported/i,
    );
  });

  it("rejects a file over the size limit", () => {
    expect(
      validateAttachment({ type: "image/png", size: MAX_ATTACHMENT_BYTES + 1, name: "big.png" }),
    ).toMatch(/too large/i);
  });

  it("rejects an empty file", () => {
    expect(validateAttachment({ type: "image/png", size: 0, name: "empty.png" })).toMatch(/empty/i);
  });
});

describe("formatBytes", () => {
  it("formats across units", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});
