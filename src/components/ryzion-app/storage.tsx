import { useState } from "react";
import { motion } from "motion/react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Layout } from "./shell";
import {
  Cloud,
  Image as ImageIcon,
  FileVideo,
  FileArchive,
  Link2,
  Loader2,
} from "lucide-react";
import {
  listStorageOverview,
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
      setFlash(`Asset URL copied to clipboard`);
      setTimeout(() => setFlash(null), 3500);
    },
  });

  const assets = data?.assets ?? [];
  const totalBytes = assets.reduce((s: number, a: any) => s + Number(a.bytes), 0);

  return (
    <Layout activePath="/app/storage" breadcrumb={["Studio", "Storage"]}>
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">Storage</h1>
          <p className="mt-2 text-sm text-white/50">
            {isLoading
              ? "Loading…"
              : `${fmtBytes(totalBytes)} in Ryzion Storage · ${assets.length} tracked assets`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {flash && (
            <span className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-[11px] text-emerald-200">
              {flash}
            </span>
          )}
        </div>
      </div>

      <div className="mb-8 grid gap-4 md:grid-cols-1">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl"
        >
          <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-gradient-to-br from-amber-300 to-orange-400 opacity-20 blur-3xl" />
          <div className="relative flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 text-sm font-medium">
                <Cloud className="h-4 w-4 text-amber-400" />
                Ryzion Cloud Storage
              </div>
              <div className="mt-0.5 text-[11px] text-white/40">
                Primary Object Store (Galleries, Client Portals & Media)
              </div>
            </div>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-[10px] text-emerald-300 font-medium">
              Active Storage Provider
            </span>
          </div>
          <div className="mt-6 flex items-baseline gap-2">
            <span className="text-4xl font-semibold">
              {(totalBytes / 1_073_741_824).toFixed(3)}
            </span>
            <span className="text-sm text-white/40">GB</span>
          </div>
          <div className="mt-2 text-xs text-white/50">
            {fmtBytes(totalBytes)} used across {assets.length} tracked media assets
          </div>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/5">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, (totalBytes / (10 * 1024 * 1024 * 1024)) * 100)}%` }}
              transition={{ duration: 0.8 }}
              className="h-full bg-gradient-to-r from-amber-300 to-orange-400"
            />
          </div>
        </motion.div>
      </div>

      <div className="overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl">
        <div className="flex items-center justify-between border-b border-white/5 px-6 py-4">
          <h2 className="text-base font-medium text-white">Tracked Assets Catalog</h2>
          <span className="text-xs text-white/40">{assets.length} items</span>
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
                  <tr key={a.id} className="border-t border-white/5 hover:bg-white/[0.03] transition-colors">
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
                    <td className="px-6 py-4 text-white/70 font-mono text-xs">{fmtBytes(Number(a.bytes))}</td>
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
      </div>
    </Layout>
  );
}
