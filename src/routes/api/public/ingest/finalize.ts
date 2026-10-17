import { createFileRoute } from "@tanstack/react-router";

/**
 * Camera ingest, step 3 of 3: confirm a photo's bytes landed and queue thumbnails + face indexing.
 *
 * POST /api/public/ingest/finalize
 *   Authorization: Bearer ryz_ing_…
 *   { "assetId": "…" }
 * → { assetId, bytes, mime }
 *
 * Call after the PUT to the uploadUrl from /api/public/ingest/sign succeeds.
 * See src/lib/storage/ingest.server.ts for the whole flow.
 */
const handler = async ({ request }: { request: Request }) => {
  const { handleIngest, finalizeInputSchema, finalizeIngestUpload } =
    await import("@/lib/storage/ingest.server");
  return handleIngest(request, finalizeInputSchema, finalizeIngestUpload);
};

export const Route = createFileRoute("/api/public/ingest/finalize")({
  server: { handlers: { POST: handler } },
});
