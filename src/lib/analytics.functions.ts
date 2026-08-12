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

function parseSafeDate(d: any, fallback: string): string {
  if (!d) return fallback;
  const parsed = new Date(d);
  if (!isNaN(parsed.getTime())) return parsed.toISOString();
  const withTime = new Date(`${d}T12:00:00Z`);
  if (!isNaN(withTime.getTime())) return withTime.toISOString();
  return fallback;
}

export const getAnalyticsOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { range?: AnalyticsRange }) => ({
    range: data?.range ?? ("90d" as AnalyticsRange),
  }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const days = rangeToDays(data.range);
    const now = new Date();
    const from = new Date(now.getTime() - days * 86400000);
    const prevFrom = new Date(from.getTime() - days * 86400000);

    const [
      { data: projects = [] },
      { data: leads = [] },
      { data: stages = [] },
      { data: invoices = [] },
      { data: payments = [] },
      { data: usage = [] },
    ] = await Promise.all([
      supabase
        .from("projects")
        .select("*")
        .eq("owner_id", userId),
      supabase
        .from("crm_leads")
        .select("id, stage_id, budget_amount, source, created_at, updated_at")
        .eq("owner_id", userId),
      supabase
        .from("crm_stages")
        .select("id, name, is_won, is_lost, position")
        .eq("owner_id", userId),
      supabase
        .from("invoices")
        .select("*")
        .eq("owner_id", userId),
      supabase
        .from("payments")
        .select("*")
        .eq("owner_id", userId),
      supabase
        .from("storage_usage_daily")
        .select("day, bytes_stored, cost_estimate")
        .gte("day", prevFrom.toISOString().slice(0, 10))
        .order("day", { ascending: true }),
    ]);

    const stageMap = new Map((stages ?? []).map((s: any) => [s.id, s]));

    // Helper functions for date range checks
    const inCurrent = (d: string | null | undefined) => {
      if (!d) return true; // If no date, treat as current
      const t = new Date(d).getTime();
      return isNaN(t) || t >= from.getTime();
    };

    const inPrev = (d: string | null | undefined) => {
      if (!d) return false;
      const t = new Date(d).getTime();
      return !isNaN(t) && t >= prevFrom.getTime() && t < from.getTime();
    };

    // Calculate Project Metrics
    interface ProjectItem {
      id: string;
      name: string;
      type: string;
      totalAmount: number;
      paidAmount: number;
      createdAt: string;
      hasReceivedDeposit: boolean;
      status: string;
    }

    const processedProjects: ProjectItem[] = (projects ?? []).map((proj: any) => {
      let notesData: any = null;
      if (proj.notes) {
        try {
          notesData = typeof proj.notes === "string" ? JSON.parse(proj.notes) : proj.notes;
        } catch {
          notesData = null;
        }
      }

      const budget = Number(proj.budget_inr || 0);
      const splits = notesData?.payments?.splits || [];
      const taxPct = Number(notesData?.payments?.tax_pct ?? notesData?.gst_rate ?? 0);
      const gstType =
        notesData?.payments?.gst_type ||
        notesData?.gst_type ||
        (taxPct > 0 ? "exclusive" : "none");

      const taxAmount =
        gstType === "none" || taxPct <= 0
          ? 0
          : gstType === "inclusive"
            ? Math.round((budget - budget / (1 + taxPct / 100)) * 100) / 100
            : Math.round(budget * (taxPct / 100) * 100) / 100;
      const baseAmount =
        gstType === "inclusive"
          ? Math.round((budget / (1 + taxPct / 100)) * 100) / 100
          : budget;
      const totalAmount = baseAmount + taxAmount;

      const receivedSplits = splits.filter((s: any) => s.status === "Received");
      const paidAmount = receivedSplits.reduce(
        (sum: number, s: any) => sum + Number(s.amount || 0),
        0,
      );

      return {
        id: proj.id,
        name: proj.name,
        type: proj.type || "Wedding",
        totalAmount,
        paidAmount,
        createdAt: parseSafeDate(proj.created_at, new Date().toISOString()),
        hasReceivedDeposit: receivedSplits.length > 0 || paidAmount > 0,
        status: proj.status || "Planning",
      };
    });

    // Current & Previous range aggregations
    const currentProjects = processedProjects.filter((p) => inCurrent(p.createdAt));
    const prevProjects = processedProjects.filter((p) => inPrev(p.createdAt));

    const wonLeadsNow = (leads ?? []).filter(
      (l: any) => inCurrent(l.updated_at) && stageMap.get(l.stage_id)?.is_won,
    );
    const wonLeadsPrev = (leads ?? []).filter(
      (l: any) => inPrev(l.updated_at) && stageMap.get(l.stage_id)?.is_won,
    );

    const totalLeadsNow = (leads ?? []).filter((l: any) => inCurrent(l.created_at));
    const totalLeadsPrev = (leads ?? []).filter((l: any) => inPrev(l.created_at));

    // Revenue = Current Projects + Won CRM Leads
    const projectRevNow = currentProjects.reduce((sum, p) => sum + p.totalAmount, 0);
    const projectRevPrev = prevProjects.reduce((sum, p) => sum + p.totalAmount, 0);
    const leadRevNow = wonLeadsNow.reduce((sum, l: any) => sum + Number(l.budget_amount || 0), 0);
    const leadRevPrev = wonLeadsPrev.reduce((sum, l: any) => sum + Number(l.budget_amount || 0), 0);

    const revenue = projectRevNow + leadRevNow;
    const revenuePrev = projectRevPrev + leadRevPrev;

    const bookings = currentProjects.length + wonLeadsNow.length;
    const bookingsPrev = prevProjects.length + wonLeadsPrev.length;

    const avgDeal = bookings > 0 ? revenue / bookings : 0;
    const avgDealPrev = bookingsPrev > 0 ? revenuePrev / bookingsPrev : 0;

    const totalInquiries = Math.max(bookings, totalLeadsNow.length + currentProjects.length);
    const totalInquiriesPrev = Math.max(bookingsPrev, totalLeadsPrev.length + prevProjects.length);

    const winRate = totalInquiries > 0 ? bookings / totalInquiries : (bookings > 0 ? 1 : 0);
    const winRatePrev = totalInquiriesPrev > 0 ? bookingsPrev / totalInquiriesPrev : (bookingsPrev > 0 ? 1 : 0);

    const pct = (a: number, b: number) => (b === 0 ? (a > 0 ? 1 : 0) : (a - b) / b);

    // Revenue Trend buckets — split range into 12 slices
    const buckets = 12;
    const slice = (days * 86400000) / buckets;
    const trendCurrent = new Array(buckets).fill(0);
    const trendPrevious = new Array(buckets).fill(0);

    for (const p of currentProjects) {
      const t = new Date(p.createdAt).getTime();
      const idx = Math.max(0, Math.min(buckets - 1, Math.floor((t - from.getTime()) / slice)));
      trendCurrent[idx] += p.totalAmount;
    }
    for (const l of wonLeadsNow) {
      const t = new Date(l.updated_at).getTime();
      const idx = Math.max(0, Math.min(buckets - 1, Math.floor((t - from.getTime()) / slice)));
      trendCurrent[idx] += Number(l.budget_amount || 0);
    }

    for (const p of prevProjects) {
      const t = new Date(p.createdAt).getTime();
      const idx = Math.max(0, Math.min(buckets - 1, Math.floor((t - prevFrom.getTime()) / slice)));
      trendPrevious[idx] += p.totalAmount;
    }
    for (const l of wonLeadsPrev) {
      const t = new Date(l.updated_at).getTime();
      const idx = Math.max(0, Math.min(buckets - 1, Math.floor((t - prevFrom.getTime()) / slice)));
      trendPrevious[idx] += Number(l.budget_amount || 0);
    }

    const revenueTrend = trendCurrent.map((v, i) => ({
      label: `${i + 1}`,
      current: v,
      previous: trendPrevious[i],
    }));

    // Sales Funnel — Group stages dynamically
    let funnel: { stage: string; value: number; color: string }[] = [];

    if (stages && stages.length > 0) {
      const orderedStages = [...stages].sort((a: any, b: any) => a.position - b.position);
      funnel = orderedStages
        .filter((s: any) => !s.is_lost)
        .map((s: any) => ({
          stage: s.name,
          value: totalLeadsNow.filter((l: any) => l.stage_id === s.id).length,
          color: s.color || "#4A5BE0",
        }));
    }

    // If CRM stages has 0 or few items, build standard funnel from projects & leads
    if (!funnel.length || funnel.every((f) => f.value === 0)) {
      const totalAll = Math.max(processedProjects.length, totalLeadsNow.length + processedProjects.length);
      const withDeposit = processedProjects.filter((p) => p.hasReceivedDeposit).length;
      const completed = processedProjects.filter((p) => p.status.toLowerCase().includes("complete")).length;
      const inProgress = Math.max(0, processedProjects.length - completed);

      funnel = [
        { stage: "Inquiry", value: totalAll, color: "#6366F1" },
        { stage: "Consultation", value: totalAll, color: "#818CF8" },
        { stage: "Quotation Sent", value: processedProjects.length, color: "#A78BFA" },
        { stage: "Deposit Paid", value: Math.max(withDeposit, 1), color: "#34D399" },
        { stage: "Shoot & Deliverables", value: inProgress, color: "#38BDF8" },
        { stage: "Completed", value: completed, color: "#10B981" },
      ];
    }

    // Revenue by Source
    const bySource = new Map<string, number>();

    // Add projects by type
    for (const p of currentProjects) {
      const key = p.type || "Wedding";
      bySource.set(key, (bySource.get(key) || 0) + p.totalAmount);
    }

    // Add leads by source
    for (const l of totalLeadsNow) {
      const key = (l.source || "Direct").toString();
      bySource.set(key, (bySource.get(key) || 0) + Number(l.budget_amount || 0));
    }

    const totalSrc = Array.from(bySource.values()).reduce((a, b) => a + b, 0) || 1;
    const sources = Array.from(bySource.entries())
      .map(([source, value]) => ({
        source,
        value,
        pct: Math.round((value / totalSrc) * 100),
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);

    // Inquiry Heatmap — 7 days × 12 two-hour buckets (8am start)
    const heatmap = new Array(7 * 12).fill(0);
    const allEvents = [
      ...currentProjects.map((p) => new Date(p.createdAt)),
      ...totalLeadsNow.map((l: any) => new Date(l.created_at)),
    ];

    for (const d of allEvents) {
      if (isNaN(d.getTime())) continue;
      const day = (d.getDay() + 6) % 7; // Mon=0
      const hour = d.getHours();
      const col = Math.max(0, Math.min(11, Math.floor((hour - 8) / 1)));
      heatmap[day * 12 + col] += 1;
    }
    const maxHeat = Math.max(1, ...heatmap);
    const heatmapNorm = heatmap.map((v) => v / maxHeat);

    // Storage Usage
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
        avgDeal: Number(avgDeal.toFixed(0)),
        winRate: Number(winRate.toFixed(2)),
        revenueDelta: Number(pct(revenue, revenuePrev).toFixed(2)),
        bookingsDelta: Number(pct(bookings, bookingsPrev).toFixed(2)),
        avgDealDelta: Number(pct(avgDeal, avgDealPrev).toFixed(2)),
        winRateDelta: Number(pct(winRate, winRatePrev).toFixed(2)),
      },
      revenueTrend,
      funnel,
      sources,
      heatmap: heatmapNorm,
      storage,
      updatedAt: new Date().toISOString(),
    } satisfies AnalyticsOverview;
  });
