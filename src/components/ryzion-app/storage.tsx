import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Layout } from "./shell";
import {
  HardDrive,
  Cloud,
  Snowflake,
  Zap,
  TrendingDown,
  Sparkles,
  Image as ImageIcon,
  FileVideo,
  FileArchive,
  ArrowRightLeft,
  Shield,
  Wand2,
  Link2,
  Loader2,
  Wand,
} from "lucide-react";
import {
  listStorageOverview,
  issueSignedUrl,
  retierAsset,
  enqueuePipeline,
} from "@/lib/storage.functions";

const tierMeta: Record<string, { label: string; tint: string; icon: any; desc: string }> = {
  hot: {
    label: "Hot · R2",
    tint: "from-rose-400 to-orange-300",
    icon: Zap,
    desc: "Active projects",
  },
  warm: {
    label: "Warm · B2",
    tint: "from-amber-300 to-yellow-300",
    icon: Cloud,
    desc: "Delivered <90d",
  },
  cold: {
    label: "Cold · Bunny",
    tint: "from-sky-400 to-cyan-300",
    icon: Snowflake,
    desc: "Archived >90d",
  },
};

const fmtBytes = (b: number) => {
  if (!b) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(b) / Math.log(1024)), u.length - 1);
  return `${(b / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${u[i]}`;
};

const mimeIcon = (mime: string | null) => {
  if (!mime) return FileArchive;
  if (mime.startsWith("image/")) return ImageIcon;
  if (mime.startsWith("video/")) return FileVideo;
  return FileArchive;
};

export function StoragePage() {
  const list = useServerFn(listStorageOverview);
  const sign = useServerFn(issueSignedUrl);
  const retier = useServerFn(retierAsset);
  const encode = useServerFn(enqueuePipeline);
  const qc = useQueryClient();
  const [flash, setFlash] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["storage-overview"],
    queryFn: () => list({ data: undefined as never }),
    staleTime: 30_000,
  });

  const signMut = useMutation({
    mutationFn: (v: { assetId: string; variant: "original" | "thumb" | "webp" | "avif" }) =>
      sign({ data: { assetId: v.assetId, ttl: 900, variant: v.variant } }),
    onSuccess: (r) => {
      navigator.clipboard?.writeText(r.url).catch(() => {});
      setFlash(
        `${r.variant} URL copied · ${r.provider} · expires ${new Date(r.expiresAt).toLocaleTimeString()}`,
      );
      setTimeout(() => setFlash(null), 3500);
    },
  });
  const retierMut = useMutation({
    mutationFn: (v: { assetId: string; toTier: "hot" | "warm" | "cold" }) => retier({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["storage-overview"] }),
  });
  const encodeMut = useMutation({
    mutationFn: (assetId: string) => encode({ data: { assetId } }),
    onSuccess: (r) => {
      setFlash(`Pipeline queued · thumb + webp + avif ready`);
      setTimeout(() => setFlash(null), 3000);
      qc.invalidateQueries({ queryKey: ["storage-overview"] });
    },
  });

  const buckets = data?.buckets ?? [];
  const assets = data?.assets ?? [];
  const rules = data?.rules ?? [];

  const bucketAgg = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of assets)
      if (a.bucket_id) map.set(a.bucket_id, (map.get(a.bucket_id) ?? 0) + Number(a.bytes));
    return map;
  }, [assets]);

  const totalBytes = assets.reduce((s, a) => s + Number(a.bytes), 0);
  const monthlySavings = useMemo(() => {
    // baseline: all-hot at R2 rate ≈ ₹1.25/GB; current: weighted by tier
    const baseline = (totalBytes / 1_073_741_824) * 1.25;
    const current = assets.reduce((s, a) => {
      const rate = a.tier === "hot" ? 1.25 : a.tier === "warm" ? 0.5 : 0.08;
      return s + (Number(a.bytes) / 1_073_741_824) * rate;
    }, 0);
    return Math.max(0, Math.round((baseline - current) * 83)); // rough ₹
  }, [assets, totalBytes]);

  return (
    <Layout activePath="/app/storage" breadcrumb={["Studio", "Storage"]}>
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">Storage</h1>
          <p className="mt-2 text-sm text-white/50">
            {isLoading
              ? "Loading…"
              : `${fmtBytes(totalBytes)} across ${buckets.length} tiers · ${assets.length} tracked assets`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {flash && (
            <span className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-[11px] text-emerald-200">
              {flash}
            </span>
          )}
          <button className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--op-brand)]/40 bg-[var(--op-brand)]/10 px-3 py-2 text-xs text-[#a8bcff]">
            <Sparkles className="h-3.5 w-3.5" />
            Optimize now
          </button>
        </div>
      </div>

      <div className="mb-8 grid gap-4 md:grid-cols-3">
        {(buckets.length
          ? buckets
          : Object.keys(tierMeta).map((t) => ({
              id: t,
              tier: t,
              name: tierMeta[t].label,
              price_per_gb_month: 0,
            }))
        ).map((b: any, i) => {
          const meta = tierMeta[b.tier] ?? tierMeta.hot;
          const bytes = bucketAgg.get(b.id) ?? 0;
          const gb = bytes / 1_073_741_824;
          const cost = gb * (b.price_per_gb_month ?? 0) * 83; // USD→INR
          const Icon = meta.icon;
          return (
            <motion.div
              key={b.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              className="relative overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl"
            >
              <div
                className={`absolute -right-12 -top-12 h-40 w-40 rounded-full bg-gradient-to-br ${meta.tint} opacity-20 blur-3xl`}
              />
              <div className="relative flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Icon className="h-4 w-4" />
                    {b.name}
                  </div>
                  <div className="mt-0.5 text-[11px] text-white/40">{meta.desc}</div>
                </div>
                <span className="rounded-full border border-[var(--op-line-strong)] bg-white/5 px-2 py-0.5 text-[10px]">
                  {b.active === false ? "Off" : "Active"}
                </span>
              </div>
              <div className="mt-6 flex items-baseline gap-2">
                <span className="text-4xl font-semibold">{gb.toFixed(1)}</span>
                <span className="text-sm text-white/40">GB</span>
              </div>
              <div className="mt-2 text-xs text-white/50">
                ₹{cost.toFixed(0)}/month · ${b.price_per_gb_month ?? 0}/GB
              </div>
              <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/5">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, gb / 2.5)}%` }}
                  transition={{ duration: 0.8 }}
                  className={`h-full bg-gradient-to-r ${meta.tint}`}
                />
              </div>
            </motion.div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
            <h2 className="text-sm font-medium">Largest assets</h2>
            <span className="text-[11px] text-white/40">{assets.length} tracked</span>
          </div>
          {isLoading ? (
            <div className="flex items-center justify-center py-16 text-white/40">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading assets…
            </div>
          ) : assets.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-white/50">
              No assets tracked yet. Upload media through Gallery or the Invitation Builder to
              populate the catalog.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-white/[0.02] text-[11px] uppercase tracking-widest text-white/40">
                <tr>
                  <th className="px-5 py-3 text-left font-medium">File</th>
                  <th className="px-5 py-3 text-left font-medium">Size</th>
                  <th className="px-5 py-3 text-left font-medium">Tier</th>
                  <th className="px-5 py-3 text-left font-medium">Pipeline</th>
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {assets.slice(0, 12).map((a) => {
                  const Icon = mimeIcon(a.mime);
                  const nextTier = a.tier === "hot" ? "warm" : a.tier === "warm" ? "cold" : "hot";
                  return (
                    <tr key={a.id} className="border-t border-white/5 hover:bg-white/[0.03]">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <Icon className="h-4 w-4 text-white/50" />
                          <span className="font-mono text-xs">
                            {a.original_name ?? a.id.slice(0, 8)}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-white/60">{fmtBytes(Number(a.bytes))}</td>
                      <td className="px-5 py-3">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] ${a.tier === "hot" ? "border-rose-400/30 bg-rose-400/10 text-rose-200" : a.tier === "warm" ? "border-amber-300/30 bg-amber-300/10 text-amber-200" : "border-sky-400/30 bg-sky-400/10 text-sky-200"}`}
                        >
                          {a.tier}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-1">
                          <span
                            title="Thumbnail"
                            className={`h-1.5 w-1.5 rounded-full ${a.thumb_status === "ready" ? "bg-emerald-400" : a.thumb_status === "failed" ? "bg-rose-400" : a.thumb_status === "queued" ? "bg-amber-300" : "bg-white/30"}`}
                          />
                          <span
                            title="WebP"
                            className={`h-1.5 w-1.5 rounded-full ${a.webp_status === "ready" ? "bg-emerald-400" : a.webp_status === "queued" ? "bg-amber-300" : "bg-white/30"}`}
                          />
                          <span
                            title="AVIF"
                            className={`h-1.5 w-1.5 rounded-full ${a.avif_status === "ready" ? "bg-emerald-400" : a.avif_status === "queued" ? "bg-amber-300" : "bg-white/30"}`}
                          />
                          <span className="ml-1 text-[10px] text-white/40">
                            {a.thumb_status === "ready" &&
                            a.webp_status === "ready" &&
                            a.avif_status === "ready"
                              ? "ready"
                              : a.thumb_status}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => signMut.mutate({ assetId: a.id, variant: "original" })}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-2 py-1 text-[10px] hover:bg-white/10"
                          >
                            <Link2 className="h-3 w-3" />
                            Sign
                          </button>
                          <button
                            disabled={encodeMut.isPending}
                            onClick={() => encodeMut.mutate(a.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-2 py-1 text-[10px] hover:bg-white/10 disabled:opacity-50"
                          >
                            <Wand className="h-3 w-3" />
                            Encode
                          </button>
                          <button
                            onClick={() => retierMut.mutate({ assetId: a.id, toTier: nextTier })}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-2 py-1 text-[10px] hover:bg-white/10"
                          >
                            <ArrowRightLeft className="h-3 w-3" />→ {nextTier}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <h2 className="mb-3 inline-flex items-center gap-2 text-sm font-medium">
              <TrendingDown className="h-4 w-4 text-emerald-300" />
              Estimated savings
            </h2>
            <div className="text-3xl font-semibold">
              ₹{monthlySavings.toLocaleString("en-IN")}
              <span className="text-sm font-normal text-white/50">/mo</span>
            </div>
            <div className="mt-1 text-[11px] text-white/40">vs single-tier hot baseline</div>
            <svg viewBox="0 0 300 60" className="mt-4 h-16 w-full">
              <defs>
                <linearGradient id="g" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor="#10b981" stopOpacity="0.4" />
                  <stop offset="1" stopColor="#10b981" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M0,50 L30,42 L60,44 L90,36 L120,28 L150,32 L180,24 L210,18 L240,20 L270,12 L300,8 L300,60 L0,60 Z"
                fill="url(#g)"
              />
              <path
                d="M0,50 L30,42 L60,44 L90,36 L120,28 L150,32 L180,24 L210,18 L240,20 L270,12 L300,8"
                fill="none"
                stroke="#10b981"
                strokeWidth="1.5"
              />
            </svg>
          </div>

          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <h2 className="mb-3 inline-flex items-center gap-2 text-sm font-medium">
              <Wand2 className="h-4 w-4 text-[var(--op-brand)]" />
              Auto-tier rules
            </h2>
            <ul className="space-y-2">
              {rules.length === 0 && <li className="text-xs text-white/40">No active rules.</li>}
              {rules.map((r: any) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2 text-[11px]"
                >
                  <span className="text-white/70">{r.name}</span>
                  <span className="font-mono text-white/40">
                    {r.from_tier}→{r.to_tier} · {r.older_than_days}d
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl border border-[var(--op-brand)]/30 bg-[var(--op-brand)]/8 p-5">
            <h2 className="inline-flex items-center gap-2 text-sm font-medium">
              <Shield className="h-4 w-4 text-[var(--op-brand)]" />
              Signed delivery
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/70">
              All asset URLs are short-lived (default 1h). Public share links are minted via{" "}
              <span className="font-mono text-white/90">issueSignedUrl</span> and rotate on every
              access.
            </p>
          </div>
        </div>
      </div>
    </Layout>
  );
}
