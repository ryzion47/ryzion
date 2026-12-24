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
