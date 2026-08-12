import { describe, it, expect } from "vitest";
import {
  MEDIA_TOKEN_TTL,
  signMediaToken,
  verifyMediaToken,
  buildMediaUrl,
} from "../lib/media-token";

const SECRET = "test-media-secret-do-not-use";
const KEY = "tenant/t1/gallery/album/a1/photo.jpg";
const NOW = 1_800_000_000;

describe("media access tokens", () => {
  it("accepts a token it just minted", async () => {
    const exp = NOW + 600;
    const token = await signMediaToken(SECRET, KEY, exp);
    expect(await verifyMediaToken(SECRET, KEY, exp, token, NOW)).toEqual({ ok: true });
  });

  it("rejects a token past its expiry", async () => {
    const exp = NOW - 1;
    const token = await signMediaToken(SECRET, KEY, exp);
    expect(await verifyMediaToken(SECRET, KEY, exp, token, NOW)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("rejects a token minted for a different object", async () => {
    // The whole point: a guest holding a valid token for their own photo must not be able to
    // point it at another wedding's file.
    const exp = NOW + 600;
    const token = await signMediaToken(SECRET, KEY, exp);
    const other = "tenant/t2/gallery/album/a9/private.jpg";
    expect(await verifyMediaToken(SECRET, other, exp, token, NOW)).toEqual({
      ok: false,
      reason: "bad-signature",
    });
  });

  it("rejects an expiry edited in the query string", async () => {
    // Extending `exp` by hand must invalidate the signature, not extend the grant.
    const exp = NOW + 60;
    const token = await signMediaToken(SECRET, KEY, exp);
    expect(await verifyMediaToken(SECRET, KEY, exp + 86400, token, NOW)).toEqual({
      ok: false,
      reason: "bad-signature",
    });
  });

  it("rejects a token signed with a different secret", async () => {
    const exp = NOW + 600;
    const token = await signMediaToken("some-other-secret", KEY, exp);
    expect(await verifyMediaToken(SECRET, KEY, exp, token, NOW)).toEqual({
      ok: false,
      reason: "bad-signature",
    });
  });

  it("rejects garbage without throwing", async () => {
    const exp = NOW + 600;
    for (const bad of ["", "zzzz", "0".repeat(64)]) {
      expect(await verifyMediaToken(SECRET, KEY, exp, bad, NOW)).toEqual({
        ok: false,
        reason: "bad-signature",
      });
    }
    expect(await verifyMediaToken(SECRET, KEY, Number.NaN, "x", NOW)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("is deterministic, so the same object caches under one key", async () => {
    const exp = NOW + 600;
    expect(await signMediaToken(SECRET, KEY, exp)).toBe(await signMediaToken(SECRET, KEY, exp));
  });

  it("builds a URL the Worker can parse back", async () => {
    const url = await buildMediaUrl("https://cdn.ryzionos.com", SECRET, KEY, 600);
    const u = new URL(url);
    expect(u.host).toBe("cdn.ryzionos.com");
    // Path separators survive; segments are encoded.
    expect(decodeURIComponent(u.pathname.slice(1))).toBe(KEY);
    const exp = Number(u.searchParams.get("exp"));
    const token = u.searchParams.get("token") ?? "";
    expect(await verifyMediaToken(SECRET, KEY, exp, token)).toEqual({ ok: true });
  });

  it("defaults to a one-hour grant", () => {
    expect(MEDIA_TOKEN_TTL).toBe(3600);
  });
});
