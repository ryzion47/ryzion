import { aspectRatioOf } from "./aspect";
import { compareFileOrder } from "./file-order";

/** A photo row as the cover picker reads it. */
export type CoverCandidate = {
  id: string;
  path: string;
  mime: string | null;
  derivatives?: unknown;
  width?: number | null;
  height?: number | null;
  original_name?: string | null;
  created_at?: string | null;
};

export type ClientCover = { path: string; derivatives: unknown; ratio: number };

/** Width of the link-preview JPEG: big enough for a large card, small enough for WhatsApp. */
export const COVER_WIDTH = 800;

/** Photos the cover may come from: plain camera/phone formats that decode everywhere. */
const PREVIEWABLE = /^image\/(jpeg|jpg|png)$/i;

const albumOrder = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function toCover(row: CoverCandidate): ClientCover {
  return {
    path: row.path,
    derivatives: row.derivatives ?? null,
    ratio: aspectRatioOf(row) ?? 1.5,
  };
}

/**
 * Of one folder's first photos, the cover: the first landscape one (it fills a link card) in
 * camera file order, else the first photo. Null when none can be previewed.
 */
export function chooseCover(rows: CoverCandidate[]): ClientCover | null {
  const usable = rows.filter((r) => PREVIEWABLE.test(r.mime ?? "")).sort(compareFileOrder);
  if (usable.length === 0) return null;
  const landscape = usable.find((r) => (aspectRatioOf(r) ?? 0) >= 1.2);
  return toCover(landscape ?? usable[0]);
}

const COLUMNS = "id,path,mime,derivatives,width,height,original_name,created_at";

/**
 * The photo a shared client-portal link previews with: one the studio or client starred, else the
 * first landscape photo of the first folder by name ("3- Bride" before "4- Haldi"). Null when the
 * project has no JPEG/PNG photos yet.
 */
export async function pickClientCover(
  // The service-role client; untyped here like the other storage helpers.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  projectId: string,
): Promise<ClientCover | null> {
  const { data: albums } = await admin
    .from("gallery_albums")
    .select("id,name")
    .eq("project_id", projectId);
  const folders = ((albums ?? []) as { id: string; name: string | null }[]).sort((a, b) =>
    albumOrder.compare(a.name ?? "", b.name ?? ""),
  );
  if (folders.length === 0) return null;

  const { data: starred } = await admin
    .from("storage_assets")
    .select(COLUMNS)
    .in(
      "album_id",
      folders.map((f) => f.id),
    )
    .eq("starred", true)
    .in("mime", ["image/jpeg", "image/jpg", "image/png"])
    .order("created_at", { ascending: true })
    .limit(1);
  if (starred?.[0]) return chooseCover(starred as CoverCandidate[]);

  for (const folder of folders.slice(0, 8)) {
    const { data: rows } = await admin
      .from("storage_assets")
      .select(COLUMNS)
      .eq("album_id", folder.id)
      .in("mime", ["image/jpeg", "image/jpg", "image/png"])
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(60);
    const cover = chooseCover((rows ?? []) as CoverCandidate[]);
    if (cover) return cover;
  }
  return null;
}
