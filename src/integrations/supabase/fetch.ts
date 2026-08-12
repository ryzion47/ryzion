// The `fetch` every Supabase client in this app is built on.
//
// Extracted from three byte-identical copies in client.ts, client.server.ts and
// auth-middleware.ts (TODO-13). They stayed in sync by luck: the copies existed
// because the original scaffold generated each file independently, and a change
// to the key handling below had to be made in three places or the anon client,
// the service-role client and the request-scoped client would disagree about how
// to authenticate — a class of bug that only shows up on one of the three.

/**
 * New-style Supabase API keys (`sb_publishable_…`, `sb_secret_…`) are opaque
 * strings, not JWTs, so they must not be sent as a bearer token.
 */
export function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

/**
 * Wraps `fetch` so every request carries the `apikey` header, and strips the
 * `Authorization: Bearer <key>` header that supabase-js adds by default when the
 * key is a new-style opaque key rather than a JWT. Leaving it on makes PostgREST
 * try to parse the key as a token and reject the request.
 *
 * A caller-supplied `Authorization` header (the request-scoped client passing a
 * user's access token) is preserved — only the one matching the key itself is
 * removed.
 */
export function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    if (
      isNewSupabaseApiKey(supabaseKey) &&
      headers.get("Authorization") === `Bearer ${supabaseKey}`
    ) {
      headers.delete("Authorization");
    }

    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}
