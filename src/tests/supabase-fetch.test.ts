// TODO-13 — the shared Supabase `fetch` wrapper.
//
// This lived as three byte-identical copies (client.ts, client.server.ts,
// auth-middleware.ts) with no test on any of them. The copies backed the anon
// client, the service-role client and the request-scoped client respectively, so
// a change applied to two of the three would have produced an auth failure on
// exactly one surface — the hardest shape of bug to attribute.
//
// Now one implementation, and these are its behaviours.
import { describe, test, expect, vi, afterEach } from "vitest";
import { createSupabaseFetch, isNewSupabaseApiKey } from "@/integrations/supabase/fetch";

const NEW_KEY = "sb_publishable_abc123";
const SECRET_KEY = "sb_secret_xyz789";
const LEGACY_JWT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy.signature";

/** Runs the wrapper and hands back the headers it actually sent. */
async function headersSentBy(
  key: string,
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
): Promise<Headers> {
  const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
  await createSupabaseFetch(key)(input, init);
  const [, sentInit] = spy.mock.calls[0];
  return new Headers(sentInit?.headers);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isNewSupabaseApiKey", () => {
  test("recognises the opaque key prefixes", () => {
    expect(isNewSupabaseApiKey(NEW_KEY)).toBe(true);
    expect(isNewSupabaseApiKey(SECRET_KEY)).toBe(true);
  });

  test("a legacy JWT key is not an opaque key", () => {
    expect(isNewSupabaseApiKey(LEGACY_JWT)).toBe(false);
  });
});

describe("createSupabaseFetch", () => {
  test("always sends the apikey header", async () => {
    const headers = await headersSentBy(NEW_KEY, "https://example.test/rest/v1/profiles");
    expect(headers.get("apikey")).toBe(NEW_KEY);
  });

  test("strips Authorization when it merely repeats an opaque key", async () => {
    // supabase-js sets `Authorization: Bearer <key>` by default. PostgREST tries
    // to parse that as a JWT and rejects the request when the key is opaque.
    const headers = await headersSentBy(NEW_KEY, "https://example.test/rest/v1/profiles", {
      headers: { Authorization: `Bearer ${NEW_KEY}` },
    });
    expect(headers.get("Authorization")).toBeNull();
    expect(headers.get("apikey")).toBe(NEW_KEY);
  });

  test("keeps a user's access token — this is the request-scoped client's whole job", async () => {
    // auth-middleware.ts passes the caller's token here. Stripping it would drop
    // every server function to anon and silently break RLS-scoped reads.
    const userToken = "eyJhbGciOiJIUzI1NiJ9.user-session.sig";
    const headers = await headersSentBy(NEW_KEY, "https://example.test/rest/v1/projects", {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(headers.get("Authorization")).toBe(`Bearer ${userToken}`);
  });

  test("leaves Authorization alone for a legacy JWT key", async () => {
    const headers = await headersSentBy(LEGACY_JWT, "https://example.test/rest/v1/profiles", {
      headers: { Authorization: `Bearer ${LEGACY_JWT}` },
    });
    expect(headers.get("Authorization")).toBe(`Bearer ${LEGACY_JWT}`);
  });

  test("carries headers off a Request input, with init taking precedence", async () => {
    const request = new Request("https://example.test/rest/v1/profiles", {
      headers: { "x-from-request": "yes", "x-overridden": "old" },
    });
    const headers = await headersSentBy(NEW_KEY, request, {
      headers: { "x-overridden": "new" },
    });
    expect(headers.get("x-from-request")).toBe("yes");
    expect(headers.get("x-overridden")).toBe("new");
  });
});
