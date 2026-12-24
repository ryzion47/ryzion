/**
 * Rules a proposal has to meet before it is saved or signed. Shared by the editor (so the studio
 * sees the problem as they type) and the server (so a bad payload can't get past the editor).
 */

type Milestone = { name?: string | null; pct?: number | string | null };

/** Today's date (YYYY-MM-DD) in India, where the studios and their clients are. */
export function indiaToday(now = Date.now()): string {
  return new Date(now + 5.5 * 3600000).toISOString().slice(0, 10);
}

/** The milestones' percentages must each be 0–100 and add up to 100 (QA 25 Dec, ISSUE-053). */
export function milestonePctError(milestones: Milestone[] | null | undefined): string | null {
  const list = milestones ?? [];
  if (list.length === 0) return null;
  for (const m of list) {
    const pct = Number(m?.pct);
    if (m?.pct === "" || m?.pct == null || !Number.isFinite(pct) || pct < 0 || pct > 100) {
      return `"${m?.name || "Milestone"}" needs a percentage between 0 and 100.`;
    }
  }
  const sum = Math.round(list.reduce((s, m) => s + Number(m.pct), 0) * 100) / 100;
  if (sum !== 100) {
    return `Payment milestones add up to ${sum}%. They need to add up to 100%.`;
  }
  return null;
}

/** A Valid Until date in the past can't be saved (ISSUE-055). Empty means no expiry. */
export function validUntilError(
  validUntil: string | null | undefined,
  now = Date.now(),
): string | null {
  const v = (validUntil ?? "").trim().slice(0, 10);
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Valid Until isn't a date.";
  if (v < indiaToday(now)) return "Valid Until is in the past. Pick today or a later date.";
  return null;
}

/** True once the proposal's Valid Until day has passed (it is valid through that whole day). */
export function isProposalExpired(
  validUntil: string | null | undefined,
  now = Date.now(),
): boolean {
  const v = (validUntil ?? "").trim().slice(0, 10);
  return !!v && v < indiaToday(now);
}
