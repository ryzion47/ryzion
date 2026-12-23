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
 * Photos from several folders in one list, the way the client's selection page shows them: folder
 * by folder ("1- Haldi", "2- Mehendi" … "10- Reception", by name, numbers compared as numbers), and
 * camera file order inside each folder. Sorting file names alone would interleave the folders,
 * since every camera restarts at DSC_0001.
 */
export function inFolderFileOrder<T extends FileOrderRow & { album_id: string | null }>(
  rows: T[],
  albums: { id: string; name: string | null }[],
): T[] {
  const rank = new Map(
    [...albums]
      .sort((a, b) => collator.compare(a.name ?? "", b.name ?? "") || a.id.localeCompare(b.id))
      .map((a, i) => [a.id, i]),
  );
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
