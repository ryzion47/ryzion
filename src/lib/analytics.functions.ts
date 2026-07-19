import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type AnalyticsRange = "7d" | "30d" | "90d" | "ytd";

export type AnalyticsOverview = {
  range: AnalyticsRange;
  kpis: {
    revenue: number;
    bookings: number;
    avgDeal: number;
    winRate: number; // 0..1
    revenueDelta: number;
    bookingsDelta: number;
    avgDealDelta: number;
    winRateDelta: number;
  };
  revenueTrend: { label: string; current: number; previous: number }[];
  funnel: { stage: string; value: number; color: string }[];
  sources: { source: string; value: number; pct: number }[];
  heatmap: number[]; // 7 rows * 12 cols = 84
  storage: { day: string; bytes: number; cost: number }[];
  updatedAt: string;
};

function rangeToDays(range: AnalyticsRange): number {
  if (range === "7d") return 7;
  if (range === "30d") return 30;
  if (range === "90d") return 90;
  const start = new Date(new Date().getFullYear(), 0, 1);
  return Math.max(1, Math.ceil((Date.now() - start.getTime()) / 86400000));
}

export const getAnalyticsOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { range?: AnalyticsRange }) => ({
    range: data?.range ?? ("90d" as AnalyticsRange),
  }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const days = rangeToDays(data.range);
    const now = new Date();
    const from = new Date(now.getTime() - days * 86400000);
    const prevFrom = new Date(from.getTime() - days * 86400000);

    const [{ data: leads = [] }, { data: stages = [] }, { data: usage = [] }] = await Promise.all([
      supabase
        .from("crm_leads")
        .select("id, stage_id, budget_amount, source, created_at, updated_at")
        .eq("owner_id", userId)
        .gte("created_at", prevFrom.toISOString()),
      supabase
        .from("crm_stages")
        .select("id, name, is_won, is_lost, position")
        .eq("owner_id", userId),
      supabase
        .from("storage_usage_daily")
        .select("day, bytes_stored, cost_estimate")
        .gte("day", prevFrom.toISOString().slice(0, 10))
        .order("day", { ascending: true }),
    ]);

    const stageMap = new Map((stages ?? []).map((s: any) => [s.id, s]));
    const inCurrent = (d: string) => new Date(d) >= from;
    const inPrev = (d: string) => new Date(d) >= prevFrom && new Date(d) < from;

    const wonNow = (leads ?? []).filter(
      (l: any) => inCurrent(l.updated_at) && stageMap.get(l.stage_id)?.is_won,
    );
    const wonPrev = (leads ?? []).filter(
      (l: any) => inPrev(l.updated_at) && stageMap.get(l.stage_id)?.is_won,
    );
    const createdNow = (leads ?? []).filter((l: any) => inCurrent(l.created_at));
    const createdPrev = (leads ?? []).filter((l: any) => inPrev(l.created_at));

    const sum = (xs: any[]) => xs.reduce((a, l) => a + Number(l.budget_amount || 0), 0);
    const revenue = sum(wonNow);
    const revenuePrev = sum(wonPrev);
    const bookings = wonNow.length;
    const bookingsPrev = wonPrev.length;
    const avgDeal = bookings ? revenue / bookings : 0;
    const avgDealPrev = bookingsPrev ? revenuePrev / bookingsPrev : 0;
    const winRate = createdNow.length ? bookings / createdNow.length : 0;
    const winRatePrev = createdPrev.length ? bookingsPrev / createdPrev.length : 0;

    const pct = (a: number, b: number) => (b === 0 ? (a > 0 ? 1 : 0) : (a - b) / b);

    // Trend buckets — split range into 12 slices
    const buckets = 12;
    const slice = (days * 86400000) / buckets;
    const trendCurrent = new Array(buckets).fill(0);
    const trendPrevious = new Array(buckets).fill(0);
    for (const l of wonNow) {
      const idx = Math.min(
        buckets - 1,
        Math.floor((new Date(l.updated_at).getTime() - from.getTime()) / slice),
      );
      if (idx >= 0) trendCurrent[idx] += Number(l.budget_amount || 0);
    }
    for (const l of wonPrev) {
      const idx = Math.min(
        buckets - 1,
        Math.floor((new Date(l.updated_at).getTime() - prevFrom.getTime()) / slice),
      );
      if (idx >= 0) trendPrevious[idx] += Number(l.budget_amount || 0);
    }
    const revenueTrend = trendCurrent.map((v, i) => ({
      label: `${i + 1}`,
      current: v,
      previous: trendPrevious[i],
    }));

    // Funnel — group by stage position
    const orderedStages = [...(stages ?? [])].sort((a: any, b: any) => a.position - b.position);
    const funnel = orderedStages
      .filter((s: any) => !s.is_lost)
      .map((s: any) => ({
        stage: s.name,
        value: createdNow.filter((l: any) => l.stage_id === s.id).length,
        color: s.color || "#5B7FFF",
      }));

    // Sources
    const bySource = new Map<string, number>();
    for (const l of createdNow) {
      const key = (l.source || "Direct").toString();
      bySource.set(key, (bySource.get(key) || 0) + Number(l.budget_amount || 0));
    }
    const totalSrc = Array.from(bySource.values()).reduce((a, b) => a + b, 0) || 1;
    const sources = Array.from(bySource.entries())
      .map(([source, value]) => ({ source, value, pct: Math.round((value / totalSrc) * 100) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);

    // Heatmap — 7 days × 12 two-hour buckets (8am start)
    const heatmap = new Array(7 * 12).fill(0);
    for (const l of createdNow) {
      const d = new Date(l.created_at);
      const day = (d.getDay() + 6) % 7; // Mon=0
      const hour = d.getHours();
      const col = Math.max(0, Math.min(11, Math.floor((hour - 8) / 1)));
      heatmap[day * 12 + col] += 1;
    }
    const max = Math.max(1, ...heatmap);
    const heatmapNorm = heatmap.map((v) => v / max);

    // Storage
    const storage = (usage ?? [])
      .filter((u: any) => new Date(u.day) >= from)
      .map((u: any) => ({
        day: u.day,
        bytes: Number(u.bytes_stored || 0),
        cost: Number(u.cost_estimate || 0),
      }));

    return {
      range: data.range,
      kpis: {
        revenue,
        bookings,
        avgDeal,
        winRate,
        revenueDelta: pct(revenue, revenuePrev),
        bookingsDelta: pct(bookings, bookingsPrev),
        avgDealDelta: pct(avgDeal, avgDealPrev),
        winRateDelta: pct(winRate, winRatePrev),
      },
      revenueTrend,
      funnel,
      sources,
      heatmap: heatmapNorm,
      storage,
      updatedAt: new Date().toISOString(),
    } satisfies AnalyticsOverview;
  });
