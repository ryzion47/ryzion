import { useEffect, useState } from "react";
import { toast } from "sonner";
import { motion } from "motion/react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Layout } from "./shell";
import {
  Cloud,
  Image as ImageIcon,
  FileVideo,
  FileArchive,
  Link2,
  Loader2,
  Building2,
  HardDrive,
  Shield,
  TrendingUp,
  CreditCard,
  DollarSign,
} from "lucide-react";
import {
  listStorageOverview,
  listStorageAssetsPage,
  issueSignedUrl,
} from "@/lib/storage.functions";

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
  const nextPage = useServerFn(listStorageAssetsPage);
  // Catalog rows loaded past the first page with "Load more".
  const [moreAssets, setMoreAssets] = useState<any[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["storage-overview"],
    queryFn: () => list({ data: undefined as never }),
    staleTime: 30_000,
  });

  // A fresh overview (after an upload, say) starts the catalog again from its first page.
  useEffect(() => {
    setMoreAssets([]);
  }, [data]);

  const signMut = useMutation({
    mutationFn: (v: { assetId: string; variant: "original" | "thumb" | "webp" | "avif" }) =>
      sign({ data: { assetId: v.assetId, ttl: 900, variant: v.variant } }),
    onSuccess: async (r) => {
      // Shown as a toast: the old note sat in the page header, out of sight of the row that was
      // clicked. The link is signed for 15 minutes (ttl 900), so say so before it gets pasted to
      // a client and quietly stops working.
      try {
        await navigator.clipboard.writeText(r.url);
        toast.success("Link copied", { description: "It works for 15 minutes." });
      } catch {
        toast.error("Couldn't copy the link", {
          description: "Your browser blocked the clipboard.",
        });
      }
    },
    onError: () => toast.error("Couldn't create a link for this file. Try again."),
  });

  const isSuperAdmin = !!data?.isSuperAdmin;
  const studioStorageList = data?.studioStorageList ?? [];

  // Platform total bytes and allocated quota for superadmin
  const platformTotalBytes = studioStorageList.reduce(
    (acc: number, s: any) => acc + (s.used_bytes || 0),
    0,
  );
  const platformTotalAllocatedGb = studioStorageList.reduce(
    (acc: number, s: any) => acc + (s.allocated_gb || 0),
    0,
  );

  const firstPage = data?.assets ?? [];
  const assets = moreAssets.length ? [...firstPage, ...moreAssets] : firstPage;
  const assetTotal: number = data?.assetTotal ?? firstPage.length;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const r = await nextPage({ data: { offset: assets.length, limit: 100 } });
      setMoreAssets((prev) => [...prev, ...r.assets]);
    } catch {
      toast.error("Couldn't load more files. Try again.");
    } finally {
      setLoadingMore(false);
    }
  };
  // Placeholder shown only until the real quota loads. Use the free-trial cap (5 GB)
  // so it matches resolveUserPermissions' trial default instead of flashing a
  // higher number the plan may not actually grant.
  const quota = data?.quota ?? {
    maxStorageMb: 5120,
    maxStorageBytes: 5120 * 1024 * 1024,
    usedBytes: 0,
    fileCount: 0,
    remainingBytes: 5120 * 1024 * 1024,
    usedPercent: 0,
    isFull: false,
    isZeroPlan: false,
  };

  const totalBytes = quota.usedBytes;
  const maxGb = (quota.maxStorageMb / 1024).toFixed(1);
  const usedGb = (quota.usedBytes / 1_073_741_824).toFixed(3);
  const remainingGb = (quota.remainingBytes / 1_073_741_824).toFixed(3);

  // Until the real quota resolves, `quota` above is the 5 GB free-trial
  // placeholder. Show a neutral dash for the headline numbers while loading so
  // the tiles don't flash "5.0 GB" and then snap to the actual allocation.
  const maxGbDisplay = isLoading ? "—" : maxGb;
  const usedGbDisplay = isLoading ? "—" : usedGb;
  const remainingGbDisplay = isLoading ? "—" : remainingGb;
  const remainingAvailableDisplay = isLoading ? "—" : `${fmtBytes(quota.remainingBytes)} available`;

  // Infrastructure Billing Calculations ($0.006 / GB / Month, 1 USD = 83 INR)
  const usedStorageGb = platformTotalBytes / (1024 * 1024 * 1024);
  const usedCostUsd = usedStorageGb * 0.006;
  const usedCostInr = usedCostUsd * 83;

  const allocatedCostUsd = platformTotalAllocatedGb * 0.006;
  const allocatedCostInr = allocatedCostUsd * 83;

  const monthlySavingsInr = Math.max(0, allocatedCostInr - usedCostInr);

  return (
    <Layout
      activePath="/app/storage"
      breadcrumb={["Storage", isSuperAdmin ? "Platform Overview" : "Studio Storage"]}
    >
      <div className="mb-8 flex items-end justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-4xl font-semibold tracking-tight">Storage</h1>
            {isSuperAdmin && (
              <span className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5" />
                SuperAdmin Console
              </span>
            )}
          </div>
          <p className="mt-2 text-sm text-white/50">
            {isLoading
              ? "Loading…"
              : isSuperAdmin
                ? `${fmtBytes(platformTotalBytes)} used of ${platformTotalAllocatedGb >= 1024 ? `${(platformTotalAllocatedGb / 1024).toFixed(2)} TB` : `${platformTotalAllocatedGb.toFixed(1)} GB`} Total Allocated Quota across ${studioStorageList.length} studios`
                : `${fmtBytes(totalBytes)} used of ${maxGb} GB Allocated · ${fmtBytes(quota.remainingBytes)} Remaining`}
          </p>
        </div>
      </div>

      {/* ── SUPERADMIN VIEW: STUDIO STORAGE LEADERBOARD & BREAKDOWN ── */}
      {isSuperAdmin ? (
        <div className="space-y-8">
          {/* Top SuperAdmin Storage KPIs */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
              <div className="flex items-center justify-between text-white/50 text-xs font-semibold">
                <span>Total Storage Used</span>
                <HardDrive className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="text-3xl font-black text-white mt-2">
                {fmtBytes(platformTotalBytes)}
              </div>
              <div className="text-[11px] text-emerald-400 mt-1 flex items-center gap-1">
                <TrendingUp className="h-3 w-3" /> Real-time database sum
              </div>
            </div>

            <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
              <div className="flex items-center justify-between text-white/50 text-xs font-semibold">
                <span>Total Allocated Quota</span>
                <Cloud className="h-4 w-4 text-amber-400" />
              </div>
              <div className="text-3xl font-black text-amber-300 mt-2">
                {platformTotalAllocatedGb >= 1024
                  ? `${(platformTotalAllocatedGb / 1024).toFixed(2)} TB`
                  : `${platformTotalAllocatedGb.toFixed(1)} GB`}
              </div>
              <div className="text-[11px] text-white/40 mt-1">Combined studio quotas</div>
            </div>

            <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
              <div className="flex items-center justify-between text-white/50 text-xs font-semibold">
                <span>Total Active Studios</span>
                <Building2 className="h-4 w-4 text-sky-400" />
              </div>
              <div className="text-3xl font-black text-white mt-2">{studioStorageList.length}</div>
              <div className="text-[11px] text-white/40 mt-1">Multi-tenant instances</div>
            </div>

            <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
              <div className="flex items-center justify-between text-white/50 text-xs font-semibold">
                <span>Top Storage Consumer</span>
                <Cloud className="h-4 w-4 text-purple-400" />
              </div>
              <div className="text-xl font-bold text-white mt-2 truncate">
                {studioStorageList[0]?.name ?? "None"}
              </div>
              <div className="text-[11px] text-purple-300 font-mono mt-1">
                {studioStorageList[0] ? `${fmtBytes(studioStorageList[0].used_bytes)} used` : "0 B"}
              </div>
            </div>
          </div>

          {/* ── SUPERADMIN STORAGE BILLING & COST ANALYTICS ── */}
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <CreditCard className="h-4.5 w-4.5 text-emerald-400" />
                  Infrastructure Storage Billing & Cost Estimation
                </h3>
                <p className="text-xs text-white/40 mt-0.5">
                  Real-time storage infrastructure cost breakdown based on object storage rates
                  ($0.006 / GB / month)
                </p>
              </div>
              <span className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-mono font-bold text-emerald-300">
                Pay-For-Used-Data Mode Active
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5">
                <span className="text-xs text-emerald-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <DollarSign className="h-3.5 w-3.5" />
                  Actual Used Storage Cost (Pay for used data)
                </span>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-black text-white">
                    ₹{usedCostInr < 1 ? usedCostInr.toFixed(4) : usedCostInr.toFixed(2)}
                  </span>
                  <span className="text-xs text-emerald-400 font-mono">/ mo</span>
                </div>
                <div className="mt-1 text-[11px] text-white/50 font-mono">
                  ${usedCostUsd < 0.01 ? usedCostUsd.toFixed(6) : usedCostUsd.toFixed(4)} USD /
                  month
                </div>
                <p className="mt-2 text-[11px] text-white/40 leading-relaxed">
                  SuperAdmin actual monthly infrastructure payout based strictly on stored data (
                  {fmtBytes(platformTotalBytes)}).
                </p>
              </div>

              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5">
                <span className="text-xs text-amber-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <HardDrive className="h-3.5 w-3.5" />
                  Allocated Quota Storage Price (Max Capacity)
                </span>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-black text-amber-300">
                    ₹{allocatedCostInr.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-xs text-amber-300/70 font-mono">/ mo</span>
                </div>
                <div className="mt-1 text-[11px] text-white/50 font-mono">
                  ${allocatedCostUsd.toFixed(2)} USD / month
                </div>
                <p className="mt-2 text-[11px] text-white/40 leading-relaxed">
                  Projected monthly storage cost if all {studioStorageList.length} studios utilize
                  100% of their allocated storage quotas ({platformTotalAllocatedGb.toFixed(1)} GB).
                </p>
              </div>

              <div className="rounded-2xl border border-sky-500/30 bg-sky-500/5 p-5">
                <span className="text-xs text-sky-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
                  Infrastructure Monthly Savings
                </span>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-black text-sky-300">
                    ₹{monthlySavingsInr.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-xs text-sky-300/70 font-mono">/ mo</span>
                </div>
                <div className="mt-1 text-[11px] text-emerald-400 font-mono font-bold">
                  {((monthlySavingsInr / Math.max(1, allocatedCostInr)) * 100).toFixed(1)}% Cost
                  Efficiency
                </div>
                <p className="mt-2 text-[11px] text-white/40 leading-relaxed">
                  Savings achieved by paying only for active stored bytes instead of reserving
                  unallocated quota space.
                </p>
              </div>
            </div>
          </div>

          {/* Studio Storage Leaderboard Table */}
          <div className="overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-white/5 px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-sky-400" />
                  Studio Storage Breakdown & Leaderboard
                </h2>
                <p className="text-xs text-white/40 mt-0.5">
                  Studios ordered by highest storage utilization
                </p>
              </div>
              <span className="text-xs text-sky-400 font-mono bg-sky-400/10 border border-sky-400/30 px-3 py-1 rounded-xl">
                {studioStorageList.length} Studios Tracked
              </span>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center py-16 text-white/40">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading studio storage breakdown…
              </div>
            ) : studioStorageList.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-white/50">
                No active studios found.
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-white/[0.02] text-[11px] uppercase tracking-widest text-white/40">
                  <tr>
                    <th className="px-6 py-3.5 text-left font-medium">Studio / Organization</th>
                    <th className="px-6 py-3.5 text-left font-medium">Plan</th>
                    <th className="px-6 py-3.5 text-left font-medium">Allocated Quota</th>
                    <th className="px-6 py-3.5 text-left font-medium">Storage Used</th>
                    <th className="px-6 py-3.5 text-left font-medium">% Capacity</th>
                    <th className="px-6 py-3.5 text-left font-medium">Files</th>
                  </tr>
                </thead>
                <tbody>
                  {studioStorageList.map((st: any, i: number) => (
                    <tr
                      key={st.organization_id}
                      className="border-t border-white/5 hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="h-8 w-8 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center font-bold text-xs text-sky-400">
                            #{i + 1}
                          </div>
                          <div>
                            <span className="font-bold text-sm text-white">{st.name}</span>
                            <div className="text-[10px] text-white/40 font-mono truncate max-w-[200px]">
                              ID: {st.organization_id}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-bold text-amber-300">
                          {st.plan}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-white/70 font-mono text-xs">
                        {st.allocated_gb} GB
                      </td>
                      <td className="px-6 py-4 font-mono text-xs font-bold text-emerald-400">
                        {fmtBytes(st.used_bytes)}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3 w-48">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                            <div
                              className={`h-full transition-all duration-500 ${
                                st.used_percent > 90
                                  ? "bg-rose-500"
                                  : st.used_percent > 75
                                    ? "bg-amber-400"
                                    : "bg-emerald-400"
                              }`}
                              style={{ width: `${Math.max(2, st.used_percent)}%` }}
                            />
                          </div>
                          <span className="text-xs font-mono text-white/60">
                            {st.used_percent}%
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-white/60 text-xs font-mono">
                        {st.asset_count} files
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        /* ── STUDIO OWNER / STAFF VIEW: MY STUDIO STORAGE QUOTA ── */
        <div className="space-y-8">
          {/* Warning Banners for 0 GB Plan or Full Storage */}
          {quota.isZeroPlan && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-rose-200 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-sm text-rose-300">
                  No Active Storage Plan (0 GB Allocated)
                </h4>
                <p className="text-xs text-rose-200/70 mt-0.5">
                  Your studio currently has 0 GB storage. Uploading images or media is disabled
                  until you add a storage plan.
                </p>
              </div>
              {/* Both this and the quota-full button below rendered as buttons with no
                  handler — clicking them did nothing at all. They now go to the one place
                  storage can actually be bought. */}
              <Link
                to="/app/settings"
                search={{ tab: "billing" }}
                className="shrink-0 rounded-xl bg-rose-500 text-white font-bold text-xs px-4 py-2 hover:bg-rose-600 transition-colors shadow-lg"
              >
                Add Storage Plan
              </Link>
            </div>
          )}

          {quota.isFull && !quota.isZeroPlan && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-200 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-sm text-amber-300">Storage Quota Full (100% Used)</h4>
                <p className="text-xs text-amber-200/70 mt-0.5">
                  Your studio has reached its maximum storage limit of {maxGb} GB. Upgrade your
                  storage plan to continue uploading.
                </p>
              </div>
              <Link
                to="/app/settings"
                search={{ tab: "billing" }}
                className="shrink-0 rounded-xl bg-amber-500 text-black font-bold text-xs px-4 py-2 hover:bg-amber-400 transition-colors shadow-lg"
              >
                Upgrade Storage Plan
              </Link>
            </div>
          )}

          {/* Primary Storage Quota Card */}
          <div className="grid gap-4 md:grid-cols-1">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="relative overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl"
            >
              <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-gradient-to-br from-amber-300 to-orange-400 opacity-20 blur-3xl" />

              <div className="relative flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-white">
                    <Cloud className="h-4 w-4 text-amber-400" />
                    Ryzion OS Cloud Storage
                  </div>
                  <div className="mt-0.5 text-[11px] text-white/40">
                    Primary Studio Storage Quota (Galleries, Client Portals & Media)
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${
                      quota.isZeroPlan
                        ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                        : quota.isFull
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                          : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                    }`}
                  >
                    {quota.isZeroPlan ? "No Storage Plan" : `${quota.usedPercent}% Used`}
                  </span>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6 border-y border-white/5 py-4 my-4">
                <div>
                  <span className="text-[11px] text-white/40 uppercase tracking-wider font-semibold">
                    Allocated Storage
                  </span>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="text-3xl font-black text-white">{maxGbDisplay}</span>
                    <span className="text-sm text-white/40">GB</span>
                  </div>
                  <span className="text-[11px] text-white/40">From Studio Creation & Plan</span>
                </div>

                <div>
                  <span className="text-[11px] text-white/40 uppercase tracking-wider font-semibold">
                    Used Storage
                  </span>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="text-3xl font-black text-amber-300">{usedGbDisplay}</span>
                    <span className="text-sm text-white/40">GB</span>
                  </div>
                  <span className="text-[11px] text-white/40">
                    {fmtBytes(totalBytes)} across {quota.fileCount.toLocaleString("en-IN")}{" "}
                    {quota.fileCount === 1 ? "file" : "files"}
                  </span>
                </div>

                <div>
                  <span className="text-[11px] text-white/40 uppercase tracking-wider font-semibold">
                    Remaining Storage
                  </span>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span
                      className={`text-3xl font-black ${quota.remainingBytes > 0 ? "text-emerald-400" : "text-rose-400"}`}
                    >
                      {remainingGbDisplay}
                    </span>
                    <span className="text-sm text-white/40">GB</span>
                  </div>
                  <span className="text-[11px] text-white/40">{remainingAvailableDisplay}</span>
                </div>
              </div>

              <div className="mt-2">
                <div className="flex justify-between text-xs text-white/50 mb-2 font-mono">
                  <span>{usedGbDisplay} GB Used</span>
                  <span>{remainingGbDisplay} GB Free</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/5">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${quota.usedPercent}%` }}
                    transition={{ duration: 0.8 }}
                    className={`h-full bg-gradient-to-r ${
                      quota.isZeroPlan || quota.isFull
                        ? "from-rose-500 to-red-600"
                        : quota.usedPercent > 80
                          ? "from-amber-400 to-orange-500"
                          : "from-emerald-400 to-teal-400"
                    }`}
                  />
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      )}

      {/* ── TRACKED ASSETS CATALOG TABLE (Only for Studio Owners & Staff) ── */}
      {!isSuperAdmin && (
        <div className="mt-8 overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/5 px-6 py-4">
            <h2 className="text-base font-medium text-white">Tracked Assets Catalog</h2>
            <span className="text-xs text-white/40">
              {assets.length < assetTotal
                ? `Largest ${assets.length.toLocaleString("en-IN")} of ${assetTotal.toLocaleString("en-IN")} files`
                : `${assetTotal.toLocaleString("en-IN")} ${assetTotal === 1 ? "file" : "files"}`}
            </span>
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
                  <th className="px-6 py-3.5 text-left font-medium">File Name</th>
                  <th className="px-6 py-3.5 text-left font-medium">Size</th>
                  <th className="px-6 py-3.5 text-left font-medium">Module</th>
                  <th className="px-6 py-3.5 text-left font-medium">Uploaded Date</th>
                  <th className="px-6 py-3.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {assets.map((a: any) => {
                  const Icon = mimeIcon(a.mime);
                  const dateStr = a.created_at
                    ? new Date(a.created_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : "—";
                  return (
                    <tr
                      key={a.id}
                      className="border-t border-white/5 hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="h-8 w-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
                            <Icon className="h-4 w-4 text-amber-400" />
                          </div>
                          <span className="font-mono text-xs text-white font-medium">
                            {a.original_name ?? a.id.slice(0, 8)}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-white/70 font-mono text-xs">
                        {fmtBytes(Number(a.bytes))}
                      </td>
                      <td className="px-6 py-4">
                        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/70 capitalize">
                          {a.module || "gallery"}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-white/50 text-xs">{dateStr}</td>
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={() => signMut.mutate({ assetId: a.id, variant: "original" })}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10 transition-colors"
                        >
                          <Link2 className="h-3.5 w-3.5 text-amber-400" />
                          Copy Link
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {!isLoading && assets.length < assetTotal && (
            <div className="flex justify-center border-t border-white/5 py-4">
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs text-white hover:bg-white/10 transition-colors disabled:opacity-60"
              >
                {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Load more · {assets.length.toLocaleString("en-IN")} of{" "}
                {assetTotal.toLocaleString("en-IN")} shown
              </button>
            </div>
          )}
        </div>
      )}
    </Layout>
  );
}
