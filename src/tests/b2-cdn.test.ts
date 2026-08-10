import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { BackblazeStorageProvider } from "../storage/backblaze.provider";
import { verifyMediaToken } from "../lib/media-token";

const KEY = "tenant/t1/gallery/album/a1/photo.jpg";
const ENDPOINT = "https://s3.us-east-005.backblazeb2.com";
const B2_HOST = "s3.us-east-005.backblazeb2.com";
const BUCKET = "ryzion-media-test";
const SECRET = "test-media-secret-do-not-use";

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
  "MEDIA_TOKEN_SECRET",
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
  delete process.env.MEDIA_TOKEN_SECRET;
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("B2 delivery routing", () => {
  it("signs and serves from B2 when nothing is configured", async () => {
    const { url } = await new BackblazeStorageProvider().signGet(KEY, 900);
    expect(new URL(url).host).toBe(B2_HOST);
  });

  it("routes reads through the Worker when CDN and secret are both set", async () => {
    process.env.CLOUDFLARE_CDN_URL = "https://cdn.ryzionos.com";
    process.env.MEDIA_TOKEN_SECRET = SECRET;
    const { url } = await new BackblazeStorageProvider().signGet(KEY, 900);
    const u = new URL(url);
    expect(u.host).toBe("cdn.ryzionos.com");
    // The Worker prepends the bucket itself, so the path is the object key alone.
    expect(decodeURIComponent(u.pathname.slice(1))).toBe(KEY);
    expect([...u.searchParams.keys()].sort()).toEqual(["exp", "token"]);
  });

  it("mints a token the Worker will actually accept", async () => {
    process.env.CLOUDFLARE_CDN_URL = "https://cdn.ryzionos.com";
    process.env.MEDIA_TOKEN_SECRET = SECRET;
    const { url } = await new BackblazeStorageProvider().signGet(KEY, 900);
    const u = new URL(url);
    const verdict = await verifyMediaToken(
      SECRET,
      decodeURIComponent(u.pathname.slice(1)),
      Number(u.searchParams.get("exp")),
      u.searchParams.get("token") ?? "",
    );
    expect(verdict).toEqual({ ok: true });
  });

  it("falls back to B2 when the CDN is set but the secret is not", async () => {
    // This exact combination took every gallery down: the app handed out AWS-signed URLs on
    // the CDN hostname, and the Worker — which looks for exp/token — 403'd all of them.
    // There must be no code path that emits a SigV4 URL pointing at the CDN.
    process.env.CLOUDFLARE_CDN_URL = "https://cdn.ryzionos.com";
    const { url } = await new BackblazeStorageProvider().signGet(KEY, 900);
    const u = new URL(url);
    expect(u.host).toBe(B2_HOST);
    expect(u.searchParams.get("X-Amz-Signature")).toBeTruthy();
  });

  it("falls back to B2 when the secret is set but the CDN is not", async () => {
    process.env.MEDIA_TOKEN_SECRET = SECRET;
    const { url } = await new BackblazeStorageProvider().signGet(KEY, 900);
    expect(new URL(url).host).toBe(B2_HOST);
  });

  it("never emits an AWS signature on the CDN host", async () => {
    for (const env of [
      { CLOUDFLARE_CDN_URL: "https://cdn.ryzionos.com" },
      { CLOUDFLARE_CDN_URL: "https://cdn.ryzionos.com", MEDIA_TOKEN_SECRET: SECRET },
      { BACKBLAZE_CDN_HOST: "cdn.ryzionos.com", MEDIA_TOKEN_SECRET: SECRET },
    ]) {
      delete process.env.CLOUDFLARE_CDN_URL;
      delete process.env.BACKBLAZE_CDN_HOST;
      delete process.env.MEDIA_TOKEN_SECRET;
      Object.assign(process.env, env);
      const u = new URL((await new BackblazeStorageProvider().signGet(KEY, 900)).url);
      const isCdn = u.host === "cdn.ryzionos.com";
      const hasAwsSig = u.searchParams.has("X-Amz-Signature");
      expect(isCdn && hasAwsSig).toBe(false);
    }
  });

  it("sends uploads straight to B2 even with the CDN on", async () => {
    // Cloudflare caps request bodies (100 MB on the free plan), below a raw photo or video,
    // and there is nothing to cache on a PUT.
    process.env.CLOUDFLARE_CDN_URL = "https://cdn.ryzionos.com";
    process.env.MEDIA_TOKEN_SECRET = SECRET;
    const { url } = await new BackblazeStorageProvider().signPut(KEY, "image/jpeg", 900);
    expect(new URL(url).host).toBe(B2_HOST);
  });

  it("accepts a bare hostname as well as a full URL", async () => {
    process.env.BACKBLAZE_CDN_HOST = "cdn.ryzionos.com";
    process.env.MEDIA_TOKEN_SECRET = SECRET;
    const { url } = await new BackblazeStorageProvider().signGet(KEY, 900);
    expect(new URL(url).host).toBe("cdn.ryzionos.com");
  });

  it("falls back to B2 rather than breaking on a malformed or empty CDN value", async () => {
    process.env.MEDIA_TOKEN_SECRET = SECRET;
    for (const bad of ["https://", ""]) {
      process.env.CLOUDFLARE_CDN_URL = bad;
      const { url } = await new BackblazeStorageProvider().signGet(KEY, 900);
      expect(new URL(url).host).toBe(B2_HOST);
    }
  });

  it("expires the token on the requested TTL, capped at the signed-URL maximum", async () => {
    process.env.CLOUDFLARE_CDN_URL = "https://cdn.ryzionos.com";
    process.env.MEDIA_TOKEN_SECRET = SECRET;
    const { url, ttlSeconds } = await new BackblazeStorageProvider().signGet(KEY, 900);
    const exp = Number(new URL(url).searchParams.get("exp"));
    const now = Math.floor(Date.now() / 1000);
    expect(ttlSeconds).toBe(900);
    expect(exp).toBeGreaterThan(now);
    expect(exp).toBeLessThanOrEqual(now + 900 + 2);
  });
});
