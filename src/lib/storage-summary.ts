/**
 * Pure helpers for the dashboard's storage figures (shared by the server summary and the shell).
 *
 * The dashboard used to sum raw storage_assets rows in the browser, which PostgREST caps at 1,000
 * rows, and drew the AI Copilot storage bar at a fixed 40% (QA 26 Dec, ISSUE-076/080).
 */

const KB = 1024;
const MB = KB * 1024;
const GB = MB * 1024;
const TB = GB * 1024;

/** "5.4 MB", "16.0 GB", "1.2 TB". Small studios no longer read "0.0 GB". */
export function fmtStorageSize(bytes: number): string {
  const b = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (b === 0) return "0 GB";
  if (b < MB) return `${Math.max(1, Math.round(b / KB))} KB`;
  if (b < GB) return `${(b / MB).toFixed(1)} MB`;
  if (b < TB) return `${(b / GB).toFixed(1)} GB`;
  return `${(b / TB).toFixed(1)} TB`;
}

/**
 * Share of the allocation used, 0–100. Anything stored shows at least 1% so the bar is never
 * empty while the label says something is used.
 */
export function storageUsedPercent(usedBytes: number, allocatedBytes: number): number {
  if (!(allocatedBytes > 0) || !(usedBytes > 0)) return 0;
  const pct = (usedBytes / allocatedBytes) * 100;
  return Math.min(100, Math.max(1, Number(pct.toFixed(1))));
}

/**
 * Bytes stored as of the end of each month, oldest first.
 *
 * `recent` only needs the files created on or after the earliest month end: the total as of
 * `to` is today's total minus everything created since `to`. That keeps the read small (a studio's
 * whole history can run to many thousands of files) while staying exact for files still stored.
 */
export function storageSeriesAt(
  totalBytes: number,
  recent: Array<{ bytes: number | null; created_at: string | null }>,
  monthEnds: number[],
): number[] {
  return monthEnds.map((to) => {
    let since = 0;
    for (const r of recent) {
      const t = new Date(r.created_at ?? 0).getTime();
      if (!Number.isNaN(t) && t >= to) since += Number(r.bytes) || 0;
    }
    return Math.max(0, totalBytes - since);
  });
}
