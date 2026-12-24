/**
 * Dates as people read them in India: "14 Feb 2027". Used wherever the app used to print the
 * browser's raw `toDateString()` ("Sun Feb 14 2027") or a bare ISO date ("2027-01-10").
 *
 * A plain "YYYY-MM-DD" is a calendar day, not an instant: it is read in local time so a studio
 * west of UTC doesn't see the day before.
 */
export function formatDisplayDate(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  let d: Date;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, day] = value.split("-").map(Number);
    d = new Date(y, m - 1, day);
  } else {
    d = value instanceof Date ? value : new Date(value);
  }
  if (Number.isNaN(d.getTime())) return typeof value === "string" ? value : "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** Today's date as "YYYY-MM-DD" in local time, for date inputs. */
export function todayIso(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

const DAY_MS = 86400000;

/** A calendar day ("YYYY-MM-DD" or a timestamp) as local midnight, so day maths ignores the hour. */
function localDay(value: string | number | Date): Date | null {
  let d: Date;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [y, m, day] = value.slice(0, 10).split("-").map(Number);
    d = new Date(y, m - 1, day);
  } else {
    d = value instanceof Date ? new Date(value) : new Date(value);
    d.setHours(0, 0, 0, 0);
  }
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Whole calendar days from today to a date (0 = today, negative = past). Projects rounded the
 * hours left, so in the evening a shoot 3 days away read "2 days" while the CRM said 3 (QA 25
 * Dec, ISSUE-063). Counting calendar days, the two agree all day.
 */
export function daysUntil(
  value: string | number | Date | null | undefined,
  now: Date = new Date(),
): number | null {
  if (value === null || value === undefined || value === "") return null;
  const target = localDay(value);
  const today = localDay(now);
  if (!target || !today) return null;
  return Math.round((target.getTime() - today.getTime()) / DAY_MS);
}

/** "just now", "5m", "3h", "2d", else the date: how long ago something happened. */
export function timeAgo(
  value: string | number | Date | null | undefined,
  now = Date.now(),
): string {
  if (value === null || value === undefined || value === "") return "";
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (Number.isNaN(t)) return "";
  const diff = Math.max(0, now - t);
  if (diff < 60000) return "just now";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
  if (diff < DAY_MS) return `${Math.floor(diff / 3600000)}h`;
  if (diff < 7 * DAY_MS) return `${Math.floor(diff / DAY_MS)}d`;
  return formatDisplayDate(t);
}
