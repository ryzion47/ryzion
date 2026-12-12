/**
 * Row layout for the justified photo gallery (components/ui/justified-grid.tsx), kept out of the
 * component file so it can be tested on its own.
 *
 * Photos are added to a row until it is full. At the break the row is closed either before or
 * after the photo that overflowed, whichever leaves the row height closer to the target, then
 * scaled to fit the width exactly. (A plain CSS flex-wrap version left a photo alone in a row when
 * the next one didn't quite fit, so it stretched to full width and towered over the page.) The
 * last, partial row keeps the target height instead of being stretched.
 */
export type JustifiedRow<T> = {
  items: { item: T; ratio: number; index: number }[];
  height: number;
};

/** Split items into justified rows for a container `width` and a target row height. */
export function buildRows<T>(
  entries: { item: T; ratio: number }[],
  width: number,
  target: number,
  gap: number,
): JustifiedRow<T>[] {
  const rows: JustifiedRow<T>[] = [];
  let row: JustifiedRow<T>["items"] = [];
  let sum = 0;
  const heightFor = (ratioSum: number, n: number) => (width - gap * (n - 1)) / ratioSum;

  entries.forEach((e, index) => {
    row.push({ ...e, index });
    sum += e.ratio;
    const h = heightFor(sum, row.length);
    if (h > target) return; // still room in this row
    // The row is full. Close it with or without this last photo, whichever lands nearer the target.
    if (row.length > 1) {
      const without = heightFor(sum - e.ratio, row.length - 1);
      if (Math.abs(without - target) < Math.abs(h - target)) {
        const last = row.pop()!;
        rows.push({ items: row, height: without });
        row = [last];
        sum = last.ratio;
        return;
      }
    }
    rows.push({ items: row, height: h });
    row = [];
    sum = 0;
  });
  if (row.length) {
    // Partial last row: natural size at the target height, never stretched.
    rows.push({ items: row, height: Math.min(target, heightFor(sum, row.length)) });
  }
  return rows;
}
