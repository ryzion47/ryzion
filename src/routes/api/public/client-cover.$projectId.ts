import { createFileRoute } from "@tanstack/react-router";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/public/client-cover/:projectId: the cover photo of a shared client-portal link, for
 * the WhatsApp/iMessage card (og:image). A fixed address: signed media links expire in 15 minutes,
 * and a card fetched later would break. Serves one photo as an 800px JPEG, never the original,
 * and only for the unguessable project id that the link itself carries.
 */
const handler = async ({ params }: { params: { projectId: string } }) => {
  const notFound = () =>
    new Response("Not found", {
      status: 404,
      headers: { "cache-control": "public, max-age=300", "x-robots-tag": "noindex" },
    });
  if (!UUID.test(params.projectId)) return notFound();

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { pickClientCover, COVER_WIDTH } = await import("@/lib/storage/client-cover");
  const cover = await pickClientCover(supabaseAdmin, params.projectId).catch(() => null);
  if (!cover) return notFound();

  // The 1800px web copy when it exists (a few hundred KB) rather than the camera original (often
  // 5-20 MB), turned into an 800px JPEG here. This does not depend on CDN resizing (off on dev) and
  // never serves the original: a multi-MB image gets no WhatsApp card, and Vercel refuses responses
  // over 4.5 MB.
  const { getStorageProvider } = await import("@/storage/storage.service");
  const { resolveVariantPath } = await import("@/storage/provider");
  const provider = await getStorageProvider();
  const source = resolveVariantPath(cover.path, cover.derivatives, "webp");
  const signed = await provider.signGet(source, 120);
  const res = await fetch(signed.url);
  if (!res.ok) {
    console.error("[client-cover] media fetch failed", { status: res.status });
    return new Response("Unavailable", { status: 502, headers: { "cache-control": "no-store" } });
  }

  let jpeg: Buffer;
  try {
    const sharp = (await import("sharp")).default;
    jpeg = await sharp(Buffer.from(await res.arrayBuffer()), { failOn: "none" })
      .rotate()
      .resize({ width: COVER_WIDTH, withoutEnlargement: true })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();
  } catch (err) {
    console.error("[client-cover] resize failed", err);
    return new Response("Unavailable", { status: 502, headers: { "cache-control": "no-store" } });
  }

  return new Response(new Uint8Array(jpeg), {
    status: 200,
    headers: {
      "content-type": "image/jpeg",
      "content-length": String(jpeg.length),
      "cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      "x-robots-tag": "noindex",
    },
  });
};

export const Route = createFileRoute("/api/public/client-cover/$projectId")({
  server: { handlers: { GET: handler } },
});
