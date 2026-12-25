import { createFileRoute } from "@tanstack/react-router";

/**
 * Removes "ghost" photos: storage_assets rows whose upload never landed in the bucket.
 *
 * POST or GET /api/public/cleanup-ghost-assets?limit=50&dryRun=1&after=<nextCursor>
 *   Authorization: Bearer <DERIVATIVES_WORKER_SECRET | CRON_SECRET>
 *
 * requestUploadUrl reserves the row before the browser uploads; if the upload fails or the tab
 * closes, the row stays with etag null and no object behind it, showing as a blank tile. This looks
 * at rows with etag null created more than 24h ago, HEADs each object, and deletes only the rows
 * (and any derivative objects) whose object is missing. Rows whose object exists are real photos
 * that were registered without an etag; their etag is filled in instead. See
 * src/lib/storage/ghost-assets.ts for the rules.
 *
 * Like cleanup-orphaned-assets, the bearer secret is the whole gate (it runs service-role across
 * tenants). Run with ?dryRun=1 first. Each call handles one batch of up to `limit` rows (max 200);
 * keep calling with ?after=<nextCursor> until nextCursor is null.
 */
const cleanup = async ({ request }: { request: Request }) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });

  // EITHER secret is accepted (see process-derivatives for why both exist).
  const secrets = [process.env.DERIVATIVES_WORKER_SECRET, process.env.CRON_SECRET].filter(
    (s): s is string => !!s && s.length > 0,
  );
  if (secrets.length === 0) {
    return json({ error: "Worker secret is not configured" }, 503);
  }

  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  const { timingSafeEqual } = await import("node:crypto");
  const authorized = secrets.some((s) => {
    const expected = Buffer.from(`Bearer ${s}`);
    return provided.length === expected.length && timingSafeEqual(provided, expected);
  });
  if (!authorized) {
    return json({ error: "Unauthorized" }, 401);
  }

  const url = new URL(request.url);
  const dryRun = ["1", "true", "yes"].includes(
    (url.searchParams.get("dryRun") ?? "").toLowerCase(),
  );
  const after = url.searchParams.get("after");
  // Ids are uuids; anything else is a mistyped cursor, not something to filter on.
  if (after && !/^[0-9a-f-]{36}$/i.test(after)) {
    return json({ error: "after must be the nextCursor from a previous call" }, 400);
  }

  try {
    const started = Date.now();
    const [{ supabaseAdmin }, { getStorageProvider }, { cleanupGhostAssets }] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("@/storage/storage.service"),
      import("@/lib/storage/ghost-assets"),
    ]);
    const result = await cleanupGhostAssets({
      db: supabaseAdmin,
      provider: await getStorageProvider(),
      limit: url.searchParams.get("limit"),
      after,
      dryRun,
    });
    return json({ ...result, ms: Date.now() - started });
  } catch (e: unknown) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
};

export const Route = createFileRoute("/api/public/cleanup-ghost-assets")({
  server: {
    handlers: {
      GET: cleanup,
      POST: cleanup,
    },
  },
});
