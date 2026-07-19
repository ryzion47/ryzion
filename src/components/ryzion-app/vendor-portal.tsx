import { useState } from "react";
import { motion } from "motion/react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Layout } from "./shell";
import {
  Store,
  Star,
  Calendar,
  Package,
  TrendingUp,
  MessageCircle,
  Award,
  Check,
  X,
  Loader2,
} from "lucide-react";
import {
  getMyVendor,
  listMyQuotes,
  updateQuoteStatus,
  upsertMyVendor,
} from "@/lib/marketplace.functions";

function inr(n: number | null | undefined) {
  const v = Number(n ?? 0);
  if (!v) return "—";
  if (v >= 100000) return `₹${(v / 100000).toFixed(v >= 1000000 ? 1 : 2)}L`;
  return `₹${v.toLocaleString("en-IN")}`;
}

const CATEGORIES = [
  "Photography",
  "Videography",
  "Catering",
  "Decor",
  "Makeup",
  "Music & DJ",
  "Venue",
  "Planning",
];

export function VendorPortalPage() {
  const qc = useQueryClient();
  const vendorFn = useServerFn(getMyVendor);
  const quotesFn = useServerFn(listMyQuotes);
  const upsertFn = useServerFn(upsertMyVendor);
  const statusFn = useServerFn(updateQuoteStatus);

  const { data: vendor, isLoading: vendorLoading } = useQuery({
    queryKey: ["my-vendor"],
    queryFn: () => vendorFn(),
  });
  const { data: quotes = [] } = useQuery({
    queryKey: ["my-quotes"],
    queryFn: () => quotesFn(),
    enabled: !!vendor,
  });

  const upsertMut = useMutation({
    mutationFn: (input: {
      name: string;
      category: string;
      city?: string;
      starting_price?: number;
      description?: string;
    }) => upsertFn({ data: input } as any),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-vendor"] }),
  });
  const statusMut = useMutation({
    mutationFn: (input: { quote_id: string; status: "accepted" | "declined" }) =>
      statusFn({ data: input } as any),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-quotes"] }),
  });

  // Onboarding state
  const [form, setForm] = useState({
    name: "",
    category: CATEGORIES[0],
    city: "",
    starting_price: "",
    description: "",
  });

  if (vendorLoading) {
    return (
      <Layout activePath="/app/vendor" breadcrumb={["Vendor"]}>
        <div className="flex h-64 items-center justify-center text-white/40">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      </Layout>
    );
  }

  if (!vendor) {
    return (
      <Layout activePath="/app/vendor" breadcrumb={["Vendor", "Get listed"]}>
        <div className="mx-auto max-w-2xl">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[var(--op-brand)]/30 bg-[var(--op-brand)]/10 px-3 py-1 text-[11px] text-[var(--op-brand)]">
            <Store className="h-3 w-3" />
            Vendor onboarding
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">Create your marketplace listing</h1>
          <p className="mt-2 text-sm text-white/50">
            Get discovered by studios and couples. You can update these details anytime.
          </p>

          <div className="mt-6 space-y-3 rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <label className="block">
              <span className="text-[11px] uppercase tracking-widest text-white/40">
                Business name
              </span>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Frame & Feather Studios"
                className="mt-1 w-full rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
              />
            </label>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block">
                <span className="text-[11px] uppercase tracking-widest text-white/40">
                  Category
                </span>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c} className="bg-[var(--op-bg)]">
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[11px] uppercase tracking-widest text-white/40">City</span>
                <input
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  placeholder="Chennai"
                  className="mt-1 w-full rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-[11px] uppercase tracking-widest text-white/40">
                Starting price (₹)
              </span>
              <input
                type="number"
                value={form.starting_price}
                onChange={(e) => setForm({ ...form, starting_price: e.target.value })}
                placeholder="150000"
                className="mt-1 w-full rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[11px] uppercase tracking-widest text-white/40">About</span>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={3}
                placeholder="Award-winning wedding photography across South India."
                className="mt-1 w-full rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
              />
            </label>
            <button
              disabled={!form.name.trim() || upsertMut.isPending}
              onClick={() =>
                upsertMut.mutate({
                  name: form.name.trim(),
                  category: form.category,
                  city: form.city.trim() || undefined,
                  starting_price: form.starting_price ? Number(form.starting_price) : undefined,
                  description: form.description.trim() || undefined,
                })
              }
              className="w-full rounded-xl bg-white py-2.5 text-sm font-medium text-black disabled:opacity-40"
            >
              {upsertMut.isPending ? "Creating…" : "Create listing"}
            </button>
          </div>
        </div>
      </Layout>
    );
  }

  const pending = quotes.filter((q) => q.status === "pending");
  const accepted = quotes.filter((q) => q.status === "accepted");
  const declined = quotes.filter((q) => q.status === "declined");
  const totalBudget = accepted.reduce((a, q) => a + Number(q.budget ?? 0), 0);
  const thisMonth = quotes.filter((q) => {
    const d = new Date(q.created_at);
    const n = new Date();
    return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear();
  }).length;

  return (
    <Layout activePath="/app/vendor" breadcrumb={["Vendor", vendor.name]}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          {vendor.is_pro && (
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[11px] text-amber-200">
              <Award className="h-3 w-3" />
              Verified Pro
            </div>
          )}
          <h1 className="text-4xl font-semibold tracking-tight">{vendor.name}</h1>
          <p className="mt-2 text-sm text-white/50">
            {vendor.category}
            {vendor.city && ` · ${vendor.city}`}
            {vendor.jobs_completed > 0 && ` · ${vendor.jobs_completed} jobs`}
            {vendor.rating != null && ` · ${vendor.rating} ★`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button className="rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs">
            Edit listing
          </button>
          <button className="rounded-xl bg-white px-3 py-2 text-xs font-medium text-black">
            Share profile
          </button>
        </div>
      </div>

      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          {
            icon: MessageCircle,
            label: "Quote requests",
            value: String(quotes.length),
            trend: `${pending.length} pending`,
          },
          {
            icon: Calendar,
            label: "Booked",
            value: String(accepted.length),
            trend: `${inr(totalBudget)} budget`,
          },
          {
            icon: TrendingUp,
            label: "This month",
            value: String(thisMonth),
            trend: "new enquiries",
          },
          {
            icon: Star,
            label: "Rating",
            value: vendor.rating != null ? String(vendor.rating) : "—",
            trend: `${vendor.jobs_completed} jobs`,
          },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl"
          >
            <s.icon className="h-4 w-4 text-[var(--op-brand)]" />
            <div className="mt-3 text-[11px] uppercase tracking-widest text-white/40">
              {s.label}
            </div>
            <div className="mt-1 text-2xl font-semibold">{s.value}</div>
            <div className="text-[11px] text-white/50">{s.trend}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
            <h2 className="text-sm font-medium">Quote requests</h2>
            <span className="text-xs text-white/40">{quotes.length} total</span>
          </div>
          {quotes.length ? (
            <table className="w-full text-sm">
              <thead className="bg-white/[0.02] text-[11px] uppercase tracking-widest text-white/40">
                <tr>
                  <th className="px-5 py-3 text-left font-medium">Event date</th>
                  <th className="px-5 py-3 text-left font-medium">Budget</th>
                  <th className="px-5 py-3 text-left font-medium">Message</th>
                  <th className="px-5 py-3 text-left font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {quotes.map((q, i) => (
                  <motion.tr
                    key={q.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: i * 0.03 }}
                    className="border-t border-white/5 hover:bg-white/[0.03]"
                  >
                    <td className="px-5 py-3 text-white/80">
                      {q.event_date ? new Date(q.event_date).toLocaleDateString() : "—"}
                    </td>
                    <td className="px-5 py-3 tabular-nums">{inr(q.budget)}</td>
                    <td className="px-5 py-3 max-w-[260px] truncate text-white/60">
                      {q.message || "—"}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] ${
                          q.status === "accepted"
                            ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                            : q.status === "pending"
                              ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
                              : "border-rose-400/30 bg-rose-400/10 text-rose-200"
                        }`}
                      >
                        {q.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {q.status === "pending" ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => statusMut.mutate({ quote_id: q.id, status: "accepted" })}
                            disabled={statusMut.isPending}
                            className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-1.5 text-emerald-200 hover:bg-emerald-400/20"
                            title="Accept"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => statusMut.mutate({ quote_id: q.id, status: "declined" })}
                            disabled={statusMut.isPending}
                            className="rounded-lg border border-rose-400/30 bg-rose-400/10 p-1.5 text-rose-200 hover:bg-rose-400/20"
                            title="Decline"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-white/40">
                          {new Date(q.created_at).toLocaleDateString()}
                        </span>
                      )}
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="p-8 text-center text-sm text-white/40">
              No quote requests yet. Your listing is live on the marketplace.
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <h2 className="mb-3 inline-flex items-center gap-2 text-sm font-medium">
              <Package className="h-4 w-4" />
              Listing
            </h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-white/40">Category</dt>
                <dd>{vendor.category}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-white/40">City</dt>
                <dd>{vendor.city || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-white/40">Starting price</dt>
                <dd>{inr(vendor.starting_price)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-white/40">Status</dt>
                <dd className="capitalize">{vendor.status}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-white/40">Verified</dt>
                <dd>{vendor.is_verified ? "Yes" : "Pending"}</dd>
              </div>
            </dl>
            {vendor.description && (
              <p className="mt-3 text-[11px] text-white/60">{vendor.description}</p>
            )}
          </div>

          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <h2 className="mb-3 inline-flex items-center gap-2 text-sm font-medium">
              <TrendingUp className="h-4 w-4" />
              Pipeline value
            </h2>
            <div className="text-3xl font-semibold tabular-nums">{inr(totalBudget)}</div>
            <div className="mt-1 text-xs text-white/50">
              {accepted.length} accepted · {pending.length} pending · {declined.length} declined
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
