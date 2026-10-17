import { describe, it, expect } from "vitest";
import {
  INGEST_TOKEN_PREFIX,
  generateIngestToken,
  hashIngestToken,
  isAcceptedImage,
  handleIngest,
  signInputSchema,
} from "../lib/storage/ingest.server";
import { assertNotExecutable } from "../lib/storage/upload-core.server";

describe("Camera ingest tokens", () => {
  it("generates prefixed, high-entropy tokens with a display prefix and a stable hash", () => {
    const { token, prefix, hash } = generateIngestToken();
    expect(token.startsWith(INGEST_TOKEN_PREFIX)).toBe(true);
    // 32 random bytes as base64url is 43 characters after the prefix.
    expect(token.length).toBe(INGEST_TOKEN_PREFIX.length + 43);
    expect(token.startsWith(prefix)).toBe(true);
    expect(prefix.length).toBeLessThan(token.length);
    expect(hash).toBe(hashIngestToken(token));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("never repeats a token", () => {
    const seen = new Set(Array.from({ length: 200 }, () => generateIngestToken().token));
    expect(seen.size).toBe(200);
  });

  it("does not store the plaintext: the hash does not contain the token", () => {
    const { token, hash } = generateIngestToken();
    expect(hash.includes(token)).toBe(false);
  });
});

describe("Camera ingest file types", () => {
  it("accepts camera photos, including RAW sent as octet-stream", () => {
    expect(isAcceptedImage("IMG_0001.JPG", "image/jpeg")).toBe(true);
    expect(isAcceptedImage("IMG_0001.HEIC", "image/heic")).toBe(true);
    expect(isAcceptedImage("_MG_4521.CR3", "application/octet-stream")).toBe(true);
    expect(isAcceptedImage("DSC_0042.NEF", "application/octet-stream")).toBe(true);
  });

  it("rejects non-photos", () => {
    expect(isAcceptedImage("notes.pdf", "application/pdf")).toBe(false);
    expect(isAcceptedImage("clip.mp4", "video/mp4")).toBe(false);
    expect(isAcceptedImage("payload.sh", "application/octet-stream")).toBe(false);
  });

  it("rejects executables after upload, by MIME or extension", () => {
    expect(() => assertNotExecutable("application/x-msdownload", "a/b/file.jpg")).toThrow();
    expect(() => assertNotExecutable("image/jpeg", "a/b/evil.php")).toThrow();
    expect(() => assertNotExecutable("image/jpeg", "a/b/IMG_0001.JPG")).not.toThrow();
  });

  it("validates the sign request body", () => {
    expect(
      signInputSchema.safeParse({ filename: "a.jpg", contentType: "image/jpeg", size: 10 }).success,
    ).toBe(true);
    expect(
      signInputSchema.safeParse({ filename: "a.jpg", contentType: "image/jpeg", size: 0 }).success,
    ).toBe(false);
  });
});

describe("Camera ingest auth", () => {
  const call = (headers: Record<string, string>) =>
    handleIngest(
      new Request("https://example.test/api/public/ingest/sign", {
        method: "POST",
        headers,
        body: "{}",
      }),
      null,
      async () => ({ reached: true }),
    );

  it("rejects a request with no token before doing any work", async () => {
    const res = await call({});
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Missing or malformed ingest token." });
  });

  it("rejects a token that is not an ingest token (e.g. a leaked API key)", async () => {
    const res = await call({ authorization: "Bearer sbp_not_an_ingest_token" });
    expect(res.status).toBe(401);
  });
});
