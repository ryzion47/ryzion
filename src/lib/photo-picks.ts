/**
 * Bride and groom photo picks (client gallery, 31 Dec).
 *
 * The couple open the portal with one shared PIN, so a single star couldn't say who chose a photo.
 * Each photo now carries two picks: `bride_pick` and `groom_pick`. A photo both of them picked is
 * "both", which is what usually goes into the couple's main album; each side's picks can feed
 * that family's own album.
 *
 * `starred` is kept as "the client picked it" (a trigger sets it to bride_pick OR groom_pick), so
 * folder counts and the studio's "all selected" ZIP keep working unchanged.
 */

export type PickWho = "bride" | "groom";
export type PickFilter = "all" | "bride" | "groom" | "both";

/** The columns a photo's picks live in. */
export const PICK_COLUMN: Record<PickWho, "bride_pick" | "groom_pick"> = {
  bride: "bride_pick",
  groom: "groom_pick",
};

export type Pickable = {
  bride_pick?: boolean | null;
  groom_pick?: boolean | null;
  starred?: boolean | null;
};

/**
 * Who picked a photo. A row read before the pick columns exist has neither field: its old star
 * counts as both, the same as the migration's backfill, so the couple's earlier selections show.
 */
export function picksOf(a: Pickable): { bride: boolean; groom: boolean; both: boolean } {
  const legacy = a.bride_pick === undefined && a.groom_pick === undefined;
  const bride = legacy ? !!a.starred : !!a.bride_pick;
  const groom = legacy ? !!a.starred : !!a.groom_pick;
  return { bride, groom, both: bride && groom };
}

/** Whether a photo belongs in a filter: "bride" is every photo the bride picked, both included. */
export function matchesPick(a: Pickable, filter: PickFilter): boolean {
  if (filter === "all") return true;
  const p = picksOf(a);
  return filter === "both" ? p.both : p[filter];
}

export function pickCounts(list: Pickable[]): { bride: number; groom: number; both: number } {
  let bride = 0;
  let groom = 0;
  let both = 0;
  for (const a of list) {
    const p = picksOf(a);
    if (p.bride) bride += 1;
    if (p.groom) groom += 1;
    if (p.both) both += 1;
  }
  return { bride, groom, both };
}

/** The same photo with one person's pick switched; used for optimistic updates. */
export function withPick<T extends Pickable>(a: T, who: PickWho, picked: boolean): T {
  const p = picksOf(a);
  const bride = who === "bride" ? picked : p.bride;
  const groom = who === "groom" ? picked : p.groom;
  return { ...a, bride_pick: bride, groom_pick: groom, starred: bride || groom };
}

/** Filter names as the couple and the studio read them. */
export const PICK_FILTER_LABEL: Record<PickFilter, string> = {
  all: "All",
  bride: "Bride's picks",
  groom: "Groom's picks",
  both: "Both chose",
};

/**
 * True when a database error is only "the pick columns don't exist yet": the migration hasn't
 * been run on this environment. Reads then retry without them so the gallery never breaks.
 */
export function isMissingPickColumn(message: string | null | undefined): boolean {
  const m = message ?? "";
  return /bride_pick|groom_pick/.test(m) && /does not exist|could not find|schema cache/i.test(m);
}

type SelectResult = { data: unknown[] | null; error: { message: string } | null };

/**
 * A select with the pick columns added to `columns`, retried without them when they don't exist
 * yet on this environment, so a gallery read never fails just because the migration is pending.
 */
export async function selectWithPicks(
  columns: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- supabase-js builder types
  build: (cols: string) => PromiseLike<any>,
): Promise<SelectResult> {
  const first = (await build(`${columns},bride_pick,groom_pick`)) as SelectResult;
  if (first.error && isMissingPickColumn(first.error.message)) {
    return (await build(columns)) as SelectResult;
  }
  return first;
}
