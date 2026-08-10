import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { BackblazeStorageProvider } from "../storage/backblaze.provider";

const KEY = "tenant/t1/gallery/album/a1/photo.jpg";
const ENDPOINT = "https://s3.us-east-005.backblazeb2.com";
const BUCKET = "ryzion-media-test";

const saved: Record<string, string | undefined> = {};
const ENV_KEYS = [
  "BACKBLAZE_ENDPOINT",
  "BACKBLAZE_BUCKET",
  "BACKBLAZE_REGION",
  "BACKBLAZE_KEY_ID",
  "BACKBLAZE_APPLICATION_KEY",
  "STORAGE_BUCKET",
  "CLOUDFLARE_CDN_URL",
  "BACKBLAZE_CDN_HOST",
];

beforeEach(() => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  process.env.BACKBLAZE_ENDPOINT = ENDPOINT;
  process.env.BACKBLAZE_BUCKET = BUCKET;
  process.env.STORAGE_BUCKET = BUCKET;
  process.env.BACKBLAZE_REGION = "us-east-005";
  process.env.BACKBLAZE_KEY_ID = "0051a6626a9afad0000000001";
  process.env.BACKBLAZE_APPLICATION_KEY = "test-application-key";
  delete process.env.CLOUDFLARE_CDN_URL;
  delete process.env.BACKBLAZE_CDN_HOST;
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("B2 delivery through a CDN", () => {
  it("signs and serves from B2 when no CDN is configured", async () => {
    const p = new BackblazeStorageProvider();
    const { url } = await p.signGet(KEY, 900);
    expect(new URL(url).host).toBe("s3.us-east-005.backblazeb2.com");
  });

  it("serves reads from the CDN host once configured", async () => {
    process.env.CLOUDFLARE_CDN_URL = "https://cdn.ryzionos.com";
    const p = new BackblazeStorageProvider();
    const { url } = await p.signGet(KEY, 900);
    expect(new URL(url).host).toBe("cdn.ryzionos.com");
  });

  it("keeps the signature identical to the one computed against B2", async () => {
    // The whole point. SigV4 signs the Host header, so a signature computed over the CDN
    // hostname is rejected by B2 once Cloudflare rewrites Host back to the bucket endpoint
    // — measured as a 403 against the live bucket. Only the scheme+host may differ.
    const direct = new URL((await new BackblazeStorageProvider().signGet(KEY, 900)).url);
    process.env.CLOUDFLARE_CDN_URL = "https://cdn.ryzionos.com";
    const viaCdn = new URL((await new BackblazeStorageProvider().signGet(KEY, 900)).url);

    expect(viaCdn.searchParams.get("X-Amz-Signature")).toBe(
      direct.searchParams.get("X-Amz-Signature"),
    );
    expect(viaCdn.searchParams.get("X-Amz-Credential")).toBe(
      direct.searchParams.get("X-Amz-Credential"),
    );
    expect(viaCdn.searchParams.get("X-Amz-SignedHeaders")).toBe("host");
  });

  it("preserves the path byte-for-byte, bucket included", async () => {
    // The path is part of the canonical request. Cloudflare must forward it unchanged, and
    // dropping the bucket segment here would break the signature exactly as the host did.
    process.env.CLOUDFLARE_CDN_URL = "https://cdn.ryzionos.com";
    const p = new BackblazeStorageProvider();
    const { url } = await p.signGet(KEY, 900);
    expect(new URL(url).pathname).toBe(`/${BUCKET}/${KEY}`);
  });

  it("sends uploads straight to B2, never through the CDN", async () => {
    // Cloudflare caps request bodies (100 MB on the free plan), which is below a raw wedding
    // photo or any video — routing PUTs through it would fail on the largest files.
    process.env.CLOUDFLARE_CDN_URL = "https://cdn.ryzionos.com";
    const p = new BackblazeStorageProvider();
    const { url } = await p.signPut(KEY, "image/jpeg", 900);
    expect(new URL(url).host).toBe("s3.us-east-005.backblazeb2.com");
  });

  it("accepts a bare hostname as well as a full URL", async () => {
    process.env.BACKBLAZE_CDN_HOST = "cdn.ryzionos.com";
    const p = new BackblazeStorageProvider();
    expect(new URL((await p.signGet(KEY, 900)).url).host).toBe("cdn.ryzionos.com");
  });

  it("falls back to B2 rather than breaking when the CDN value is malformed", async () => {
    // A typo in an env var should degrade to direct delivery, not 500 every signed URL.
    process.env.CLOUDFLARE_CDN_URL = "https://";
    const p = new BackblazeStorageProvider();
    expect(new URL((await p.signGet(KEY, 900)).url).host).toBe("s3.us-east-005.backblazeb2.com");
  });

  it("ignores an empty CDN value, which is how Vercel clears a variable", async () => {
    process.env.CLOUDFLARE_CDN_URL = "";
    const p = new BackblazeStorageProvider();
    expect(new URL((await p.signGet(KEY, 900)).url).host).toBe("s3.us-east-005.backblazeb2.com");
  });
});
