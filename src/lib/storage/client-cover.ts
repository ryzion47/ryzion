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

/** `id` versions the og:image address, so a new cover is a new URL to WhatsApp and the CDN. */
export type ClientCover = { id: string; path: string; derivatives: unknown; ratio: number };

/** Width of the link-preview JPEG: big enough for a large card, small enough for WhatsApp. */
export const COVER_WIDTH = 800;

/** Photos the cover may come from: plain camera/phone formats that decode everywhere. */
const PREVIEWABLE = /^image\/(jpeg|jpg|png)$/i;

/** A cover the studio picked can also be WebP: the endpoint re-encodes it to JPEG anyway. */
const CHOSEN_PREVIEWABLE = /^image\/(jpeg|jpg|png|webp)$/i;

/** Uploads made only to be a link cover. Kept out of the gallery's "Recent uploads". */
export const PORTAL_COVER_MODULE = "portal-cover";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The cover the studio chose for a project, stored in projects.notes as portal_cover. */
export function chosenCoverId(notes: string | null | undefined): string | null {
  if (!notes) return null;
  try {
    const id = (JSON.parse(notes) as { portal_cover?: { asset_id?: unknown } } | null)?.portal_cover
      ?.asset_id;
    return typeof id === "string" && UUID.test(id) ? id : null;
  } catch {
    return null;
  }
}

const albumOrder = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function toCover(row: CoverCandidate): ClientCover {
  return {
    id: row.id,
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
  const row = chooseCoverRow(rows);
  return row ? toCover(row) : null;
}

/** chooseCover's rule on any photo rows: the row itself, so callers keep their own columns. */
export function chooseCoverRow<
  T extends {
    id: string;
    mime: string | null;
    derivatives?: unknown;
    width?: number | null;
    height?: number | null;
    original_name?: string | null;
    created_at?: string | null;
  },
>(rows: T[]): T | null {
  const usable = rows.filter((r) => PREVIEWABLE.test(r.mime ?? "")).sort(compareFileOrder);
  if (usable.length === 0) return null;
  return usable.find((r) => (aspectRatioOf(r) ?? 0) >= 1.2) ?? usable[0];
}

/** Whether a photo can be a cover: plain camera/phone formats that decode everywhere. */
export const isCoverFormat = (mime: string | null | undefined) => PREVIEWABLE.test(mime ?? "");

/** Whether a cover the studio picked is in a format the cover can show. */
export const isChosenCoverFormat = (mime: string | null | undefined) =>
  CHOSEN_PREVIEWABLE.test(mime ?? "");

const COLUMNS = "id,path,mime,derivatives,width,height,original_name,created_at";

/**
 * The photo a shared client-portal link previews with: the one the studio chose (a project photo
 * or an uploaded cover), else one the client starred, else the first landscape photo of the first
 * folder by name ("3- Bride" before "4- Haldi"). Null when the project has no JPEG/PNG photos yet.
 */
export async function pickClientCover(
  // The service-role client; untyped here like the other storage helpers.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  projectId: string,
): Promise<ClientCover | null> {
  const [{ data: albums }, { data: project }] = await Promise.all([
    admin.from("gallery_albums").select("id,name").eq("project_id", projectId),
    admin.from("projects").select("notes,organization_id").eq("id", projectId).maybeSingle(),
  ]);
  const folders = ((albums ?? []) as { id: string; name: string | null }[]).sort((a, b) =>
    albumOrder.compare(a.name ?? "", b.name ?? ""),
  );

  const chosenId = chosenCoverId(project?.notes);
  if (chosenId && project?.organization_id) {
    const { data: row } = await admin
      .from("storage_assets")
      .select(`${COLUMNS},album_id,entity,entity_id,etag`)
      .eq("id", chosenId)
      .eq("organization_id", project.organization_id)
      .maybeSingle();
    // Only this project's own photo or cover upload, finished uploading, in a format we can read.
    // Anything else (deleted, another project's, still uploading) falls back to the automatic pick.
    const belongs =
      row &&
      (folders.some((f) => f.id === row.album_id) ||
        (row.entity === "project" && row.entity_id === projectId));
    if (belongs && row.etag && CHOSEN_PREVIEWABLE.test(row.mime ?? "")) {
      return toCover(row as CoverCandidate);
    }
  }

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
