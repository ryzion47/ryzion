import { createFileRoute } from "@tanstack/react-router";

/**
 * Drains the face-index queue (the AI face-scan counterpart of process-derivatives).
 *
 * POST /api/public/process-face-index
 *   Authorization: Bearer <FACE_INDEX_WORKER_SECRET | CRON_SECRET>
 *
 * Lives under /api/public because that is where this repo keeps routes with no user session;
 * it is NOT unauthenticated. It runs as service_role over a cross-tenant queue and calls a paid
 * GPU worker, so the bearer secret is the whole gate — an open version would let anyone burn a
 * studio's GPU spend on demand.
 *
 * Intended caller is a scheduled job (Vercel Cron sends `Authorization: Bearer $CRON_SECRET`).
 * Safe to call by hand while backfilling: claim_face_index_jobs takes FOR UPDATE SKIP LOCKED,
 * so overlapping runs divide the queue instead of duplicating it.
 *
 * GET and POST run the same drain: Vercel Cron only ever issues a GET, so a POST-only endpoint
 * would never fire on a schedule. The bearer secret keeps it from being reachable by anything
 * that stumbles across the URL, and it is not cacheable or linkable from the app.
 */
const drain = async ({ request }: { request: Request }) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });

  // EITHER secret is accepted. Vercel Cron attaches `Authorization: Bearer $CRON_SECRET` on its
  // own and cannot be told to send anything else, so preferring one over the other when both are
  // set to different values would leave the schedule 401ing forever. (Same rationale as
  // process-derivatives.)
  const secrets = [process.env.FACE_INDEX_WORKER_SECRET, process.env.CRON_SECRET].filter(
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

  const requested = Number(new URL(request.url).searchParams.get("limit") ?? 5);
  // Bounded so one call cannot run past the function's execution limit and strand a batch in
  // 'running' until requeue_stalled_face_index_jobs picks it back up.
  const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 25) : 5;

  try {
    const { drainFaceIndexQueue } = await import("@/lib/storage/face-index.server");
    const started = Date.now();
    const result = await drainFaceIndexQueue(limit);
    return json({ ...result, ms: Date.now() - started });
  } catch (e: unknown) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
};

export const Route = createFileRoute("/api/public/process-face-index")({
  server: {
    handlers: {
      GET: drain,
      POST: drain,
    },
  },
});
