/**
 * Short rupee amounts, one format everywhere: ₹950, ₹8.5K, ₹70K, ₹1.2L, ₹2.5Cr. Projects, the
 * CRM and the dashboard each had their own ("₹70k", "70K", "₹70K"), QA 25 Dec, ISSUE-063.
 */
export function formatInrShort(value: number | string | null | undefined): string {
  const n = Number(value) || 0;
  const sign = n < 0 ? "-" : "";
  const a = Math.abs(n);
  const trim = (x: number) =>
    x >= 10 ? Math.round(x).toString() : (Math.round(x * 10) / 10).toString();
  if (a < 1000) return `${sign}₹${Math.round(a)}`;
  if (a < 100000) return `${sign}₹${trim(a / 1000)}K`;
  if (a < 10000000) return `${sign}₹${trim(a / 100000)}L`;
  return `${sign}₹${trim(a / 10000000)}Cr`;
}

/** Full rupee amount with Indian grouping: ₹82,600. */
export function formatInr(value: number | string | null | undefined): string {
  return `₹${(Number(value) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}
