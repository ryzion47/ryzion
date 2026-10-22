import { createFileRoute } from "@tanstack/react-router";
import { INVITATION_MEDIA_ROUTE, isInvitationMediaKey } from "@/lib/invitation-media";

/**
 * GET /api/public/invitation-media/<key>
 *
 * The permanent link the invitation builder stores for an uploaded photo, video or song. Storage
 * is private and signed URLs expire, while a published invitation must keep working for years, so
 * this route signs a fresh URL on each request and redirects to it (through the media CDN when it
 * is configured, so the bytes are cached at the edge and never pass through this function).
 *
 * Public by design: everything under `invitations/` is content a couple puts on a public page,
 * and keys carry 16 random hex characters, so they can't be guessed. Any other key is a 404 —
 * this route is never a way to read gallery photos or anything else in the bucket.
 */

// The longest a signed URL may live (MAX_SIGNED_URL_TTL).
const SIGNED_TTL_SECONDS = 900;
// The redirect is cached (browser and edge) for well under the signature's life, so a cached
// redirect always points at a URL that is still valid when it is followed.
const CACHE_SECONDS = 300;

const redirectToSignedUrl = async ({ request }: { request: Request }) => {
  const { pathname } = new URL(request.url);
  let key = "";
  if (pathname.startsWith(INVITATION_MEDIA_ROUTE)) {
    try {
      key = decodeURIComponent(pathname.slice(INVITATION_MEDIA_ROUTE.length));
    } catch {
      key = "";
    }
  }
  if (!isInvitationMediaKey(key)) {
    return new Response("Not found", {
      status: 404,
      headers: { "cache-control": "public, max-age=60" },
    });
  }

  try {
    const { getStorageProvider } = await import("@/storage/storage.service");
    const provider = await getStorageProvider();
    const signed = await provider.signGet(key, SIGNED_TTL_SECONDS);
    return new Response(null, {
      status: 302,
      headers: {
        location: signed.url,
        "cache-control": `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}`,
      },
    });
  } catch (err) {
    console.error("[invitation-media] sign failed:", err);
    return new Response("Media temporarily unavailable", {
      status: 503,
      headers: { "cache-control": "no-store" },
    });
  }
};

export const Route = createFileRoute("/api/public/invitation-media/$")({
  server: {
    handlers: {
      GET: redirectToSignedUrl,
      HEAD: redirectToSignedUrl,
    },
  },
});
