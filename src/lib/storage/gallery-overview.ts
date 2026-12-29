import { chooseCoverRow, isCoverFormat } from "./client-cover";
import { isPhotoFile } from "./photo-kind";

/**
 * The studio Gallery's front page: one card per client (project), with a cover photo, the
 * project's name and how many photos / how much storage it holds. A studio's folders are named
 * after the day ("Wedding", "Reception", "Haldi"), so listing folders alone didn't say whose they
 * were. Folders that belong to no project are listed on their own.
 */

/** One album photo, as the overview reads it (a few small columns for every photo). */
export type OverviewPhoto = {
  id: string;
  album_id: string | null;
  entity_id: string | null;
  bytes: number | null;
  starred: boolean | null;
  mime: string | null;
  original_name: string | null;
  created_at: string | null;
  thumb_status: string | null;
  /** The thumbnail's size (EXIF-rotated); browser uploads leave the asset's own width/height empty. */
  thumb_width?: number | null;
  thumb_height?: number | null;
  width?: number | null;
  height?: number | null;
};

/** A cover to sign: the photo, and whether its small thumbnail exists yet. */
export type CoverRef = { id: string; thumbReady: boolean };

export type OverviewAlbum = {
  id: string;
  name: string;
  project_id: string | null;
  created_at: string;
};

export type OverviewProject = {
  id: string;
  name: string;
  event_date: string | null;
  type: string | null;
};

/** `count` is photos only; any other file (a notes.txt, a PDF) is counted in `files` (ISSUE-086). */
export type Stats = { count: number; files: number; bytes: number; starred: number };

const albumOrder = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const byUpload = (a: OverviewPhoto, b: OverviewPhoto) =>
  String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")) || a.id.localeCompare(b.id);

const toRef = (p: OverviewPhoto): CoverRef => ({
  id: p.id,
  thumbReady: p.thumb_status === "ready",
});

/** chooseCoverRow reads width/height; the thumbnail's own size is the reliable one. */
const sized = (p: OverviewPhoto) => ({
  ...p,
  width: p.thumb_width ?? p.width ?? null,
  height: p.thumb_height ?? p.height ?? null,
});

/** The album a photo belongs to: album_id, or entity_id on rows uploaded before album_id existed. */
export const albumOf = (p: OverviewPhoto) => p.album_id || p.entity_id;

/** The earliest-uploaded starred photo that can be a cover. */
function firstStarred(photos: OverviewPhoto[]): OverviewPhoto | null {
  return photos.filter((p) => p.starred && isCoverFormat(p.mime)).sort(byUpload)[0] ?? null;
}

/**
 * A folder's own pick, the same rule the client-portal link cover uses: of its first 60 photos
 * (by upload), the first landscape one in camera file order, else the first. Photos whose
 * thumbnail is ready are preferred, so the card shows a small image instead of nothing while a
 * 60 MB original waits for its thumbnail.
 */
function folderPick(photos: OverviewPhoto[]): OverviewPhoto | null {
  const first = photos
    .filter((p) => isCoverFormat(p.mime))
    .sort(byUpload)
    .slice(0, 60)
    .map(sized);
  const ready = first.filter((p) => p.thumb_status === "ready");
  return chooseCoverRow(ready) ?? chooseCoverRow(first);
}

/** A folder card's cover: a starred photo, else the folder's own pick. */
export function folderCover(photos: OverviewPhoto[]): CoverRef | null {
  const pick = firstStarred(photos) ?? folderPick(photos);
  return pick ? toRef(pick) : null;
}

/**
 * A client card's cover, the same order as the shared portal link: the cover the studio chose,
 * else a photo the client or studio starred, else the pick of the first folder by name that has
 * one ("1- Haldi" before "2- Wedding"; the link looks at the first 8).
 */
export function projectCover(
  folders: { id: string; name: string }[],
  photosByFolder: Map<string, OverviewPhoto[]>,
  chosen: CoverRef | null,
): CoverRef | null {
  if (chosen) return chosen;
  const ordered = [...folders].sort((a, b) => albumOrder.compare(a.name ?? "", b.name ?? ""));
  const starred = firstStarred(ordered.flatMap((f) => photosByFolder.get(f.id) ?? []));
  if (starred) return toRef(starred);
  for (const f of ordered.slice(0, 8)) {
    const pick = folderPick(photosByFolder.get(f.id) ?? []);
    if (pick) return toRef(pick);
  }
  return null;
}

/**
 * Cards for the Gallery front page. `chosenCovers` maps a project to the cover the studio picked
 * for its portal link (already checked to belong to that project). Albums whose project can't be
 * read (deleted, or another studio's) are listed as loose folders rather than dropped.
 */
export function buildGalleryOverview<A extends OverviewAlbum>(
  albums: A[],
  projects: OverviewProject[],
  photos: OverviewPhoto[],
  chosenCovers: Map<string, CoverRef> = new Map(),
) {
  const photosByFolder = new Map<string, OverviewPhoto[]>();
  for (const p of photos) {
    const key = albumOf(p);
    if (!key) continue;
    const list = photosByFolder.get(key);
    if (list) list.push(p);
    else photosByFolder.set(key, [p]);
  }
  const statsOf = (ids: string[]): Stats => {
    const s: Stats = { count: 0, files: 0, bytes: 0, starred: 0 };
    for (const id of ids) {
      for (const p of photosByFolder.get(id) ?? []) {
        if (isPhotoFile(p.mime, p.original_name)) s.count += 1;
        else s.files += 1;
        s.bytes += Number(p.bytes || 0);
        if (p.starred) s.starred += 1;
      }
    }
    return s;
  };

  const albumCards = albums.map((a) => ({
    ...a,
    ...statsOf([a.id]),
    cover: folderCover(photosByFolder.get(a.id) ?? []),
  }));

  const projectById = new Map(projects.map((p) => [p.id, p]));
  const foldersOf = new Map<string, A[]>();
  for (const a of albums) {
    if (!a.project_id || !projectById.has(a.project_id)) continue;
    const list = foldersOf.get(a.project_id);
    if (list) list.push(a);
    else foldersOf.set(a.project_id, [a]);
  }

  const projectCards = [...foldersOf].map(([projectId, folders]) => {
    const p = projectById.get(projectId)!;
    const ids = folders.map((f) => f.id);
    return {
      id: p.id,
      name: p.name,
      event_date: p.event_date,
      type: p.type,
      albumIds: [...folders]
        .sort((a, b) => albumOrder.compare(a.name ?? "", b.name ?? ""))
        .map((f) => f.id),
      ...statsOf(ids),
      cover: projectCover(folders, photosByFolder, chosenCovers.get(p.id) ?? null),
      /** Newest folder first, the way the album list was ordered: recent work on top. */
      latest: folders.reduce((m, f) => (f.created_at > m ? f.created_at : m), ""),
    };
  });
  projectCards.sort((a, b) => b.latest.localeCompare(a.latest) || a.name.localeCompare(b.name));

  return {
    projects: projectCards,
    albums: albumCards,
    /** Folders with no (readable) project, newest first. */
    looseAlbumIds: albumCards
      .filter((a) => !a.project_id || !projectById.has(a.project_id))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((a) => a.id),
  };
}
