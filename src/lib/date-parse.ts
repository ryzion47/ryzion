/**
 * Read a wedding date the way a couple types it and return it as `YYYY-MM-DD`, or null when it
 * isn't one clear calendar day.
 *
 * Used to mirror the builder's date onto `invitation_accounts.event_date` (a Postgres DATE). The
 * raw text used to go straight into that column, which went wrong three ways:
 *   - "20th December 2026" was rejected outright and the whole save failed;
 *   - "Dec 20-21, 2026" was read as 20 Dec 2021;
 *   - "06/12/2026" was read month-first (12 June), while an Indian couple means 6 December.
 *
 * Accepted: ISO (`2026-12-20`, with or without a time), day/month names in either order with
 * optional weekday, ordinal and "of" (`Sunday, 20th of December 2026`, `December 20, 2026`),
 * a day range (first day is used: `20-21 Dec 2026`), and numeric dates only when the order is
 * unambiguous (`20/12/2026`). `06/12/2026` returns null rather than a guess.
 *
 * No `Date` parsing or `toISOString()`: both depend on the runtime's time zone and can shift the
 * day by one.
 */

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

const WEEKDAY_RE = /\b(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|nesday|sday|urday)?\b\.?/g;

function monthFromWord(word: string): number | null {
  if (word.length < 3) return null;
  const i = MONTHS.findIndex((m) => m.startsWith(word));
  return i === -1 ? null : i + 1;
}

function build(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (!Number.isInteger(day) || day < 1 || day > daysInMonth) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function toIsoDate(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw || raw.length > 80) return null;

  // ISO, optionally followed by a time.
  let m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (m) return build(+m[1], +m[2], +m[3]);

  // Numeric day and month. Only an order that can't be misread is accepted.
  m = raw.match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})$/);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    const year = +m[3];
    if (a > 12 && b <= 12) return build(year, b, a); // 20/12/2026
    if (b > 12 && a <= 12) return build(year, a, b); // 12/20/2026
    if (a === b) return build(year, a, b);
    return null; // 06/12/2026: could be either
  }

  const cleaned = raw
    .toLowerCase()
    .replace(/(\d+)(st|nd|rd|th)\b/g, "$1")
    .replace(WEEKDAY_RE, " ")
    .replace(/\bof\b/g, " ")
    // A range keeps its first day: "20-21", "20 & 21", "20 to 21".
    .replace(/(\d{1,2})\s*(?:-|–|—|&|\band\b|\bto\b)\s*\d{1,2}(?!\d)/g, "$1")
    .replace(/[,.'’]/g, " ");

  let year: number | null = null;
  let month: number | null = null;
  let day: number | null = null;
  for (const token of cleaned.split(/\s+/).filter(Boolean)) {
    if (/^\d{4}$/.test(token)) {
      if (year !== null) return null;
      year = +token;
    } else if (/^\d{1,2}$/.test(token)) {
      if (day !== null) return null; // two loose numbers: can't tell which is the day
      day = +token;
    } else if (/^[a-z]+$/.test(token)) {
      const mo = monthFromWord(token);
      if (mo !== null) {
        if (month !== null && month !== mo) return null;
        month = mo;
      }
      // Any other word ("save", "the", "date") is ignored.
    }
  }
  if (year === null || month === null || day === null) return null;
  return build(year, month, day);
}
