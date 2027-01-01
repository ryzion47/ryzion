/**
 * Photos in a folder are shown in camera file order — DSC_0001, DSC_0002 … DSC_0010 — the way a
 * photographer culls and delivers them. They used to be ordered by upload time, which scrambles a
 * shoot as soon as files are uploaded in parallel, retried, or added in more than one go ("photos
 * aren't in order").
 *
 * Natural order: digit runs compare as numbers (IMG_2 before IMG_10), letters ignore case, and
 * ties fall back to upload time then id so the order is stable across pages.
 */

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export type FileOrderRow = {
  id: string;
  original_name?: string | null;
  created_at?: string | null;
};

export function compareFileOrder(a: FileOrderRow, b: FileOrderRow): number {
  return (
    collator.compare(a.original_name ?? "", b.original_name ?? "") ||
    String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * How a project's photo folders are listed. Photographers number folders in event order
 * ("1- Haldi", "2- Mehendi" … "10- Reception"), so the default is by name with numbers compared as
 * numbers. Without an explicit order the database hands folders back in whatever order it likes,
 * which put "4-Haldi" before "3- Bride" and "8- Reception" in the middle.
 */
export type FolderSort = "name-asc" | "name-desc" | "newest" | "oldest";

export const FOLDER_SORTS: { value: FolderSort; label: string }[] = [
  { value: "name-asc", label: "Name · 1 → 9, A → Z" },
  { value: "name-desc", label: "Name · Z → A, 9 → 1" },
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
];

export function isFolderSort(v: unknown): v is FolderSort {
  return FOLDER_SORTS.some((s) => s.value === v);
}

type FolderRow = { id: string; name?: string | null; created_at?: string | null };

const byName = (a: FolderRow, b: FolderRow) => collator.compare(a.name ?? "", b.name ?? "");
const byCreated = (a: FolderRow, b: FolderRow) =>
  String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));

export function sortFolders<T extends FolderRow>(folders: T[], mode: FolderSort = "name-asc"): T[] {
  const cmp = (a: T, b: T): number => {
    switch (mode) {
      case "name-desc":
        return byName(b, a) || byCreated(b, a);
      case "newest":
        return byCreated(b, a) || byName(a, b);
      case "oldest":
        return byCreated(a, b) || byName(a, b);
      default:
        return byName(a, b) || byCreated(a, b);
    }
  };
  return [...folders].sort((a, b) => cmp(a, b) || a.id.localeCompare(b.id));
}

/**
 * Photos from several folders in one list, the way the client's selection page shows them: folder
 * by folder ("1- Haldi", "2- Mehendi" … "10- Reception", by name, numbers compared as numbers), and
 * camera file order inside each folder. Sorting file names alone would interleave the folders,
 * since every camera restarts at DSC_0001.
 */
export function inFolderFileOrder<T extends FileOrderRow & { album_id: string | null }>(
  rows: T[],
  albums: { id: string; name: string | null }[],
): T[] {
  const rank = new Map(sortFolders(albums).map((a, i) => [a.id, i]));
  const rankOf = (id: string | null) =>
    id === null ? albums.length : (rank.get(id) ?? albums.length);
  return [...rows].sort(
    (a, b) => rankOf(a.album_id) - rankOf(b.album_id) || compareFileOrder(a, b),
  );
}

/** Rows a PostgREST query can return in one request. */
const PAGE = 1000;

/**
 * Every matching asset id in file order. Postgres can't sort file names naturally without a
 * collation migration, so the (small) id/name list is read whole and sorted here; callers then
 * fetch only the page they need.
 *
 * `applyFilters` narrows the base `storage_assets` select (album, owner, starred…).
 */
export async function assetIdsInFileOrder(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- supabase-js builder types
  admin: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- supabase-js builder types
  applyFilters: (q: any) => any,
): Promise<string[]> {
  const rows: FileOrderRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await applyFilters(
      admin.from("storage_assets").select("id,original_name,created_at"),
    )
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as FileOrderRow[]));
    if (!data || data.length < PAGE) break;
  }
  return rows.sort(compareFileOrder).map((r) => r.id);
}

/** Rows fetched by id, put back in the order of `ids`. */
export function inIdOrder<T extends { id: string }>(ids: string[], rows: T[]): T[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is T => Boolean(r));
}
