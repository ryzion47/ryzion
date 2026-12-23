/**
 * Rows the database API returns for one select (Supabase "max rows"). A bigger result is cut off
 * silently at this many rows, with no error. That is how a wedding's later folders showed
 * "0 Photos" in the client portal once the earlier folders held 1000 photos between them.
 */
export const SELECT_PAGE = 1000;

export type SelectPage = {
  data: unknown[] | null;
  error: { message: string } | null;
  count?: number | null;
};

/**
 * Every row of a select, read a page at a time. `page(from, to, withCount)` must build the same
 * query each time, with a stable order (e.g. created_at, then id) and `.range(from, to)`. The first
 * call asks for an exact count so the remaining pages can be read a few at a time; without a count
 * it reads on until a short page. Throws on any error rather than returning a silently partial list.
 */
export async function selectAllPages<T>(
  page: (from: number, to: number, withCount: boolean) => PromiseLike<SelectPage>,
  { pageSize = SELECT_PAGE, parallel = 4 }: { pageSize?: number; parallel?: number } = {},
): Promise<T[]> {
  const read = async (from: number, withCount: boolean) => {
    const res = await page(from, from + pageSize - 1, withCount);
    if (res.error) throw new Error(res.error.message);
    return res;
  };

  const first = await read(0, true);
  const rows: unknown[] = [...(first.data ?? [])];

  if (typeof first.count === "number") {
    const starts: number[] = [];
    for (let from = pageSize; from < first.count; from += pageSize) starts.push(from);
    for (let i = 0; i < starts.length; i += parallel) {
      const pages = await Promise.all(starts.slice(i, i + parallel).map((f) => read(f, false)));
      for (const p of pages) rows.push(...(p.data ?? []));
    }
    return rows as T[];
  }

  for (let from = pageSize; rows.length === from; from += pageSize) {
    rows.push(...((await read(from, false)).data ?? []));
  }
  return rows as T[];
}
