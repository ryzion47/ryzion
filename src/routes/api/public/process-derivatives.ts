import { createFileRoute } from "@tanstack/react-router";

/**
 * Drains the derivative queue.
 *
 * POST /api/public/process-derivatives
 *   Authorization: Bearer <DERIVATIVES_WORKER_SECRET>
 *
 * Lives under /api/public because that is where this repo keeps routes with no user session;
 * it is NOT unauthenticated. It runs as service_role over a cross-tenant queue, so the bearer
 * secret is the whole gate — an open version of this endpoint would let anyone burn a
 * studio's storage budget and B2 transaction spend on demand.
 *
 * Intended caller is a scheduled job (Vercel Cron sends `Authorization: Bearer $CRON_SECRET`).
 * It is also safe to call by hand while backfilling: claim_derivative_jobs takes
 * FOR UPDATE SKIP LOCKED, so overlapping runs divide the queue instead of duplicating it.
 */
/**
 * GET and POST run the same drain.
 *
 * GET mutates, which is normally wrong — but Vercel Cron only ever issues a GET, so a
 * POST-only endpoint would simply never fire on a schedule. The bearer secret keeps it from
 * being reachable by anything that stumbles across the URL, and it is not cacheable
 * (`cache-control: no-store`) or linkable from the app.
 */
const drain = async ({ request }: { request: Request }) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });

  // EITHER secret is accepted, not the first one that happens to be set.
  //
  // Vercel Cron attaches `Authorization: Bearer $CRON_SECRET` on its own and cannot be told
  // to send anything else. Preferring DERIVATIVES_WORKER_SECRET when both were configured
  // meant that setting both to different values -- the obvious thing to do, since they read
  // as unrelated variables -- left the schedule 401ing forever, silently, because nobody
  // reads cron logs until they wonder why thumbnails never appeared.
  const secrets = [process.env.DERIVATIVES_WORKER_SECRET, process.env.CRON_SECRET].filter(
    (s): s is string => !!s && s.length > 0,
  );
  if (secrets.length === 0) {
    // Refuse rather than run unauthenticated. A misconfigured deploy should stop producing
    // derivatives, not expose the queue.
    return json({ error: "Worker secret is not configured" }, 503);
  }

  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  // Length check guards each comparison: timingSafeEqual throws outright on a length
  // mismatch, which would turn a wrong-length token into a 500 instead of a 401.
  const { timingSafeEqual } = await import("node:crypto");
  const authorized = secrets.some((s) => {
    const expected = Buffer.from(`Bearer ${s}`);
    return provided.length === expected.length && timingSafeEqual(provided, expected);
  });
  if (!authorized) {
    return json({ error: "Unauthorized" }, 401);
  }

  const requested = Number(new URL(request.url).searchParams.get("limit") ?? 5);
  // Bounded so one call cannot run past the function's execution limit and strand a batch
  // of jobs in 'running' until requeue_stalled_derivative_jobs picks them back up.
  const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 25) : 5;

  try {
    const { drainDerivativeQueue } = await import("@/lib/storage/derivatives.server");
    const started = Date.now();
    const result = await drainDerivativeQueue(limit);
    return json({ ...result, ms: Date.now() - started });
  } catch (e: unknown) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
};

export const Route = createFileRoute("/api/public/process-derivatives")({
  server: {
    handlers: {
      GET: drain,
      POST: drain,
    },
  },
});
