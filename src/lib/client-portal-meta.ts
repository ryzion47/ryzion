import { COVER_WIDTH } from "./storage/client-cover";

/** What a shared client-portal link may show before the PIN: names, date, studio, one photo. */
export type ClientPortalPreview = {
  name: string | null;
  type: string | null;
  eventDate: string | null;
  studioName: string | null;
  /** `version` changes with the photo, so WhatsApp and the CDN fetch a new cover afresh. */
  cover: { ratio: number; version?: string } | null;
};

function formatEventDate(value: string): string | null {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

type Meta =
  { title: string } | { name: string; content: string } | { property: string; content: string };

/**
 * Head tags for a client-portal link. WhatsApp, iMessage and the rest read these to draw the
 * card: the couple's names, the date and studio, and a cover photo, instead of the generic
 * "Ryzion OS — AI-powered CRM" card every portal link used to show. Never indexed by search.
 */
export function clientPortalMeta(
  preview: ClientPortalPreview | null,
  origin: string | null,
  projectId: string,
): Meta[] {
  const name = preview?.name?.trim() || "Your photos";
  const studio = preview?.studioName?.trim() || null;
  const when = preview?.eventDate ? formatEventDate(preview.eventDate) : null;
  const description = [preview?.type?.trim() || null, when, studio ? `Photos by ${studio}` : null]
    .filter(Boolean)
    .join(" · ");
  const desc = description || "Your photos, schedule and payments in one place.";

  const meta: Meta[] = [
    { title: studio ? `${name} · ${studio}` : `${name} · Client Portal` },
    { name: "description", content: desc },
    { name: "robots", content: "noindex, nofollow" },
    { property: "og:title", content: name },
    { property: "og:description", content: desc },
    { property: "og:site_name", content: studio ?? "Ryzion OS" },
    { name: "twitter:title", content: name },
    { name: "twitter:description", content: desc },
  ];

  // The root route's og:url names the home page, and Facebook-family crawlers follow og:url and
  // draw that page's card instead. Point it at this link.
  if (origin) meta.push({ property: "og:url", content: `${origin}/client/${projectId}` });

  if (preview?.cover && origin) {
    const version = preview.cover.version ? `?v=${encodeURIComponent(preview.cover.version)}` : "";
    const image = `${origin}/api/public/client-cover/${projectId}${version}`;
    meta.push(
      { property: "og:image", content: image },
      { property: "og:image:width", content: String(COVER_WIDTH) },
      {
        property: "og:image:height",
        content: String(Math.round(COVER_WIDTH / (preview.cover.ratio || 1.5))),
      },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:alt", content: `Photos from ${name}` },
      { name: "twitter:image", content: image },
      { name: "twitter:card", content: "summary_large_image" },
    );
  }
  return meta;
}
