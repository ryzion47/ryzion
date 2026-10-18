import { createFileRoute } from "@tanstack/react-router";

/**
 * Camera ingest, step 1 of 3: reserve a photo in the token's album and get a presigned PUT URL.
 *
 * POST /api/public/ingest/sign
 *   Authorization: Bearer ryz_ing_…
 *   { "filename": "IMG_0001.JPG", "contentType": "image/jpeg", "size": 2483021 }
 * → { assetId, uploadUrl, method, expiresAt, headers }
 *
 * Under /api/public because there is no user session — the ingest token is the credential.
 * See src/lib/storage/ingest.server.ts for the whole flow.
 */
const handler = async ({ request }: { request: Request }) => {
  const { handleIngest, signInputSchema, signIngestUpload } =
    await import("@/lib/storage/ingest.server");
  return handleIngest(request, signInputSchema, signIngestUpload);
};

export const Route = createFileRoute("/api/public/ingest/sign")({
  server: { handlers: { POST: handler } },
});
