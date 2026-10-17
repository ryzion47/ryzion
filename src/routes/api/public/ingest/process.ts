import { createFileRoute } from "@tanstack/react-router";

/**
 * Camera ingest: drain a slice of the thumbnail and face-index queues.
 *
 * POST /api/public/ingest/process
 *   Authorization: Bearer ryz_ing_…
 * → { rateLimited, derivatives, faces }
 *
 * A bridge calls this every few photos (or every ~15 seconds while shooting) so new photos are
 * guest-searchable within seconds instead of waiting for the daily cron. Rate limited per token.
 */
const handler = async ({ request }: { request: Request }) => {
  const { handleIngest, drainForIngest } = await import("@/lib/storage/ingest.server");
  return handleIngest(request, null, (ctx) => drainForIngest(ctx));
};

export const Route = createFileRoute("/api/public/ingest/process")({
  server: { handlers: { POST: handler } },
});
