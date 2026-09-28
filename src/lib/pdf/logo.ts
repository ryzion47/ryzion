/**
 * Fetch a studio's logo as a jsPDF-ready data URI.
 *
 * Server-only. The logo is a private Backblaze object (`organizations.logo_url` holds the
 * object key, per branding.functions.ts), so it must be signed and fetched before it can be
 * embedded in a generated PDF. A missing or unreadable logo is cosmetic — every failure path
 * returns null so the document still renders with the studio name as a text fallback.
 *
 * jsPDF's addImage cannot decode AVIF, so an AVIF logo is treated as absent rather than
 * crashing the render.
 */

export type LogoImage = { dataUri: string; format: "PNG" | "JPEG" | "WEBP" | "GIF" };

const FORMAT_BY_MIME: Record<string, LogoImage["format"]> = {
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/jpg": "JPEG",
  "image/webp": "WEBP",
  "image/gif": "GIF",
};

export async function getLogoImage(
  admin: any,
  orgId: string | null | undefined,
): Promise<LogoImage | null> {
  if (!orgId) return null;
  try {
    const { data: org } = await admin
      .from("organizations")
      .select("logo_url")
      .eq("id", orgId)
      .maybeSingle();
    const stored: string | null = org?.logo_url ?? null;
    if (!stored) return null;

    const { toLogoUrl } = await import("../branding.functions");
    const url = await toLogoUrl(stored);
    if (!url) return null;

    const res = await fetch(url);
    if (!res.ok) return null;

    const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const format = FORMAT_BY_MIME[mime];
    if (!format) return null; // AVIF or anything jsPDF can't decode

    const bytes = Buffer.from(await res.arrayBuffer());
    return { dataUri: `data:${mime};base64,${bytes.toString("base64")}`, format };
  } catch {
    return null;
  }
}
