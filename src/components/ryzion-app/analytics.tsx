import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { useServerFn } from "@tanstack/react-start";
import { Layout } from "./shell";
import { Sparkles, Download, ArrowUpRight, ArrowDownRight, Loader2 } from "lucide-react";
import {
  getAnalyticsOverview,
  type AnalyticsOverview,
  type AnalyticsRange,
} from "@/lib/analytics.functions";

const RANGES: { key: AnalyticsRange; label: string }[] = [
  { key: "7d", label: "7d" },
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "ytd", label: "YTD" },
];

const fmtINR = (n: number) => {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)}Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(2)}L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(1)}K`;
  return `₹${n.toFixed(0)}`;
};
// The trend plot sits right of a value axis and above a date axis; it had neither (ISSUE-058).
const CHART = { left: 56, right: 600, top: 10, bottom: 180 };
const fmtPct = (n: number) => `${n > 0 ? "+" : ""}${(n * 100).toFixed(1)}%`;
const fmtBytes = (n: number) => {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(1)} ${u[i]}`;
};

export function AnalyticsPage() {
  const load = useServerFn(getAnalyticsOverview);
  const [range, setRange] = useState<AnalyticsRange>("90d");
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    load({ data: { range } })
      .then((res) => {
        if (!cancelled) setData(res as AnalyticsOverview);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range, load]);

  const kpis = useMemo(() => {
    const k = data?.kpis;
    // Booked value is what was agreed (incl. GST); received is the money that came in, net of
    // GST, the same figure the dashboard shows. Both used to be called "Revenue" (ISSUE-023).
    return [
      {
        label: "Booked value",
        value: k ? fmtINR(k.revenue) : "—",
        delta: k?.revenueDelta ?? null,
        sub: k ? `${fmtINR(k.received)} received (excl. GST)` : null,
        tint: "from-emerald-400 to-teal-300",
      },
      {
        label: "Bookings",
        value: k ? String(k.bookings) : "—",
        delta: k?.bookingsDelta ?? null,
        sub: null,
        tint: "from-[var(--op-brand)] to-purple-400",
      },
      {
        label: "Avg. deal size",
        value: k ? fmtINR(k.avgDeal) : "—",
        delta: k?.avgDealDelta ?? null,
        sub: null,
        tint: "from-amber-300 to-rose-300",
      },
      {
        label: "Win rate",
        value: k && k.winRate !== null ? `${(k.winRate * 100).toFixed(1)}%` : "—",
        delta: k?.winRateDelta ?? null,
        sub: k && k.winRate === null ? "No CRM leads in this period" : null,
        tint: "from-rose-400 to-orange-300",
      },
    ];
  }, [data]);

  const trendPath = useMemo(() => {
    const empty = {
      cur: "",
      prev: "",
      fill: "",
      max: 0,
      xTicks: [] as { x: number; label: string }[],
    };
    if (!data?.revenueTrend?.length) return empty;
    const pts = data.revenueTrend;
    const max = Math.max(1, ...pts.map((p) => Math.max(p.current, p.previous)));
    const plotW = CHART.right - CHART.left;
    const plotH = CHART.bottom - CHART.top;
    const step = plotW / Math.max(1, pts.length - 1);
    const xAt = (i: number) => CHART.left + i * step;
    const toXY = (v: number, i: number) => `${xAt(i)},${CHART.bottom - (v / max) * plotH}`;
    const cur = pts.map((p, i) => toXY(p.current, i)).join(" ");
    const prev = pts.map((p, i) => toXY(p.previous, i)).join(" ");
    const fill = `M${xAt(0)},${CHART.bottom} L${cur.replace(/ /g, " L")} L${xAt(pts.length - 1)},${CHART.bottom} Z`;
    // At most ~6 date labels so they never overlap.
    const every = Math.max(1, Math.ceil(pts.length / 6));
    const xTicks = pts
      .map((p, i) => ({ x: xAt(i), label: p.label, i }))
      .filter((t) => t.i % every === 0 || t.i === pts.length - 1);
    return { cur, prev, fill, max, xTicks };
  }, [data]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ["Metric", "Value"],
      ["Booked value (incl. GST)", data.kpis.revenue],
      ["Received (excl. GST)", data.kpis.received],
      ["Bookings", data.kpis.bookings],
      ["Avg deal", data.kpis.avgDeal],
      ["Win rate", data.kpis.winRate ?? ""],
      [],
      ["Source", "Value", "%"],
      ...data.sources.map((s) => [s.source, s.value, s.pct]),
      [],
      ["Stage", "Leads"],
      ...data.funnel.map((f) => [f.stage, f.value]),
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ryzion-analytics-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const funnelMax = Math.max(1, ...(data?.funnel.map((f) => f.value) ?? [1]));

  return (
    <Layout activePath="/app/analytics" breadcrumb={["Studio", "Analytics"]}>
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">Analytics</h1>
          <p className="mt-2 text-sm text-white/50">
            {loading
              ? "Loading…"
              : data
                ? `Live · updated ${new Date(data.updatedAt).toLocaleTimeString()}`
                : "No data"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={`rounded-xl px-3 py-2 text-xs transition ${range === r.key ? "bg-white text-black" : "border border-[var(--op-line-strong)] bg-white/5 text-white/60 hover:text-white"}`}
            >
              {r.label}
            </button>
          ))}
          <button
            onClick={exportCsv}
            disabled={!data}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
        </div>
      </div>

      <div className="mb-8 grid gap-4 md:grid-cols-4">
        {kpis.map((k, i) => {
          const up = (k.delta ?? 0) >= 0;
          return (
            <motion.div
              key={k.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              className="relative overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl"
            >
              <div
                className={`absolute -right-12 -top-12 h-32 w-32 rounded-full bg-gradient-to-br ${k.tint} opacity-15 blur-2xl`}
              />
              <div className="text-[11px] uppercase tracking-widest text-white/40">{k.label}</div>
              <div className="mt-2 text-3xl font-semibold">
                {loading ? <Loader2 className="h-6 w-6 animate-spin text-white/30" /> : k.value}
              </div>
              {k.delta === null ? (
                // Nothing in the previous period to compare with.
                <div className="mt-2 text-xs text-white/40">No earlier data</div>
              ) : (
                <div
                  className={`mt-2 inline-flex items-center gap-1 text-xs ${up ? "text-emerald-300" : "text-rose-300"}`}
                >
                  {up ? (
                    <ArrowUpRight className="h-3 w-3" />
                  ) : (
                    <ArrowDownRight className="h-3 w-3" />
                  )}
                  {fmtPct(k.delta)}
                </div>
              )}
              {k.sub && <div className="mt-1 text-[11px] text-white/45">{k.sub}</div>}
            </motion.div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-medium">Booked value trend</h2>
            <div className="flex gap-3 text-[11px] text-white/50">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--op-brand)]" />
                Current
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-white/30" />
                Previous
              </span>
            </div>
          </div>
          <svg
            viewBox="0 0 600 205"
            className="h-56 w-full"
            role="img"
            aria-label="Booked value over the period, current against previous"
          >
            <defs>
              <linearGradient id="rg" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--op-brand)" stopOpacity="0.4" />
                <stop offset="1" stopColor="var(--op-brand)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const y = CHART.bottom - f * (CHART.bottom - CHART.top);
              return (
                <g key={f}>
                  <line
                    x1={CHART.left}
                    x2={CHART.right}
                    y1={y}
                    y2={y}
                    stroke={f === 0 ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.05)"}
                  />
                  {(f === 0 || f === 0.5 || f === 1) && (
                    <text
                      x={CHART.left - 8}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="10"
                      fill="rgba(255,255,255,0.45)"
                    >
                      {fmtINR(trendPath.max * f)}
                    </text>
                  )}
                </g>
              );
            })}
            {trendPath.xTicks.map((t) => (
              <text
                key={t.x}
                x={t.x}
                y={CHART.bottom + 18}
                textAnchor={t.x <= CHART.left ? "start" : t.x >= CHART.right - 1 ? "end" : "middle"}
                fontSize="10"
                fill="rgba(255,255,255,0.45)"
              >
                {t.label}
              </text>
            ))}
            {trendPath.fill && <path d={trendPath.fill} fill="url(#rg)" />}
            {trendPath.cur && (
              <polyline
                points={trendPath.cur}
                fill="none"
                stroke="var(--op-brand)"
                strokeWidth="2"
              />
            )}
            {trendPath.prev && (
              <polyline
                points={trendPath.prev}
                fill="none"
                stroke="rgba(255,255,255,0.25)"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
            )}
          </svg>
        </div>

        <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
          <h2 className="mb-4 text-sm font-medium">Sales funnel</h2>
          <div className="space-y-3">
            {(data?.funnel ?? []).map((f, i) => (
              <div key={f.stage}>
                <div className="flex justify-between text-xs">
                  <span className="text-white/70">{f.stage}</span>
                  <span className="text-white/50">{f.value}</span>
                </div>
                <div className="mt-1.5 h-8 rounded-lg bg-white/5">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${(f.value / funnelMax) * 100}%` }}
                    transition={{ delay: i * 0.08, duration: 0.7 }}
                    className="h-full rounded-lg shadow-[0_0_20px_rgba(74,91,224,0.3)]"
                    style={{ background: `linear-gradient(90deg, ${f.color}, #7F45DA)` }}
                  />
                </div>
              </div>
            ))}
            {!loading && !data?.funnel.length && (
              <div className="text-xs text-white/40">
                No CRM leads in this period. Add inquiries in the CRM to see how they move through
                your stages.
              </div>
            )}
          </div>
          <div className="mt-5 rounded-xl border border-[var(--op-brand)]/30 bg-[var(--op-brand)]/8 p-3 text-[11px] leading-relaxed">
            <div className="inline-flex items-center gap-1.5 font-medium">
              <Sparkles className="h-3 w-3 text-[var(--op-brand)]" />
              Insight
            </div>
            <p className="mt-1 text-white/70">
              {!data
                ? "Insights appear once the numbers load."
                : data.kpis.winRate === null
                  ? "Log every inquiry in the CRM to track win rate and see where leads drop off."
                  : data.kpis.winRate < 0.15
                    ? "Win rate is below 15%. Review proposal turnaround time and qualification criteria."
                    : data.kpis.revenueDelta !== null && data.kpis.revenueDelta > 0.1
                      ? `Booked value up ${fmtPct(data.kpis.revenueDelta)} vs the previous period. Double down on your top sources.`
                      : "Trends are stable. Try widening top-of-funnel sources to grow bookings."}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
          <h2 className="mb-4 text-sm font-medium">Inquiry heatmap</h2>
          <div className="text-[10px] text-white/40 mb-2">Mon → Sun · 8am – 8pm</div>
          <div className="grid grid-cols-12 gap-1">
            {(data?.heatmap ?? new Array(84).fill(0)).map((v, i) => (
              <div
                key={i}
                className="aspect-square rounded-sm"
                style={{ backgroundColor: `rgba(74,91,224,${0.08 + v * 0.85})` }}
              />
            ))}
          </div>
        </div>
        <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
          <h2 className="mb-4 text-sm font-medium">Booked value by source</h2>
          <div className="space-y-3">
            {(data?.sources ?? []).map((s, i) => (
              <div key={s.source}>
                <div className="flex justify-between text-xs">
                  <span>{s.source}</span>
                  <span className="text-white/60">
                    {fmtINR(s.value)} · {s.pct}%
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/5">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${s.pct}%` }}
                    transition={{ delay: i * 0.05, duration: 0.6 }}
                    className="h-full bg-gradient-to-r from-[var(--op-brand)] to-purple-500"
                  />
                </div>
              </div>
            ))}
            {!loading && !data?.sources.length && (
              <div className="text-xs text-white/40">No source data yet.</div>
            )}
          </div>
        </div>
      </div>

      {data?.storage.length ? (
        <div className="mt-6 rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-medium">Storage usage & cost</h2>
            <div className="text-[11px] text-white/50">
              {fmtBytes(data.storage[data.storage.length - 1]?.bytes ?? 0)} · $
              {data.storage.reduce((a, s) => a + s.cost, 0).toFixed(2)} est.
            </div>
          </div>
          <div className="flex h-24 items-end gap-1">
            {data.storage.map((s, i) => {
              const max = Math.max(1, ...data.storage.map((x) => x.bytes));
              return (
                <div
                  key={i}
                  className="flex-1 rounded-t bg-gradient-to-t from-[var(--op-brand)] to-purple-400"
                  style={{ height: `${(s.bytes / max) * 100}%` }}
                  title={`${s.day} · ${fmtBytes(s.bytes)}`}
                />
              );
            })}
          </div>
        </div>
      ) : null}
    </Layout>
  );
}
