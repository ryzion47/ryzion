import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { useServerFn } from "@tanstack/react-start";
import { Layout } from "./shell";
import {
  Search,
  Star,
  MapPin,
  Sparkles,
  Camera,
  Music,
  Utensils,
  Flower2,
  Palette,
  Filter,
  TrendingUp,
  Verified,
  Loader2,
  X,
} from "lucide-react";
import {
  listVendors,
  listCategories,
  requestQuote,
  type Vendor,
} from "@/lib/marketplace.functions";

const CATEGORY_META: Record<string, { icon: any; label: string }> = {
  photographer: { icon: Camera, label: "Photographers" },
  caterer: { icon: Utensils, label: "Caterers" },
  dj: { icon: Music, label: "DJs & Bands" },
  florist: { icon: Flower2, label: "Florists" },
  decor: { icon: Palette, label: "Decor" },
  mua: { icon: Sparkles, label: "Makeup" },
  venue: { icon: MapPin, label: "Venues" },
  other: { icon: Sparkles, label: "Other" },
};

const fmtINR = (n: number) => {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)}Cr+`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)}L+`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(0)}K+`;
  return `₹${n}+`;
};

export function MarketplacePage() {
  const loadVendors = useServerFn(listVendors);
  const loadCats = useServerFn(listCategories);
  const quoteFn = useServerFn(requestQuote);

  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [cats, setCats] = useState<{ category: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | undefined>();
  const [pill, setPill] = useState<"all" | "pro">("all");
  const [quoteTarget, setQuoteTarget] = useState<Vendor | null>(null);
  const [quoteForm, setQuoteForm] = useState({ event_date: "", budget: "", message: "" });
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const reload = () => {
    setLoading(true);
    Promise.all([
      loadVendors({ data: { category, search: search || undefined, onlyPro: pill === "pro" } }),
      loadCats({}),
    ])
      .then(([v, c]) => {
        setVendors(v as Vendor[]);
        setCats(c as any);
      })
      .finally(() => setLoading(false));
  };

  useEffect(reload, [loadVendors, loadCats, category, pill]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    reload();
  };

  const totalCount = useMemo(() => cats.reduce((a, c) => a + c.count, 0), [cats]);

  const sendQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quoteTarget) return;
    setSending(true);
    try {
      await quoteFn({
        data: {
          vendor_id: quoteTarget.id,
          event_date: quoteForm.event_date || undefined,
          budget: quoteForm.budget ? Number(quoteForm.budget) : undefined,
          message: quoteForm.message || undefined,
        },
      });
      setToast(`Quote requested from ${quoteTarget.name}`);
      setQuoteTarget(null);
      setQuoteForm({ event_date: "", budget: "", message: "" });
      setTimeout(() => setToast(null), 3000);
    } catch (err: any) {
      setToast(err?.message ?? "Failed to send");
    } finally {
      setSending(false);
    }
  };

  return (
    <Layout activePath="/app/marketplace" breadcrumb={["Ryzion OS", "Marketplace"]}>
      <div className="relative mb-10 overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-gradient-to-br from-[var(--op-brand)]/20 via-purple-500/10 to-rose-400/10 p-10 backdrop-blur-xl">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] backdrop-blur">
            <Sparkles className="h-3 w-3 text-[#a8bcff]" />
            {totalCount} verified vendors ·{" "}
            {new Set(vendors.map((v) => v.city).filter(Boolean)).size || "many"} cities
          </div>
          <h1 className="mt-4 text-5xl font-semibold leading-tight tracking-tight">
            Every vendor{" "}
            <span
              className="italic text-white/60"
              style={{ fontFamily: "'Instrument Serif', serif" }}
            >
              your wedding
            </span>{" "}
            needs.
          </h1>
          <p className="mt-4 max-w-lg text-sm text-white/60">
            Curated by studios, rated by real couples. Book, pay and coordinate — all inside Ryzion
            OS.
          </p>
          <form
            onSubmit={submitSearch}
            className="mt-6 flex items-center gap-2 rounded-2xl border border-[var(--op-line-strong)] bg-black/30 p-2 backdrop-blur"
          >
            <Search className="ml-2 h-4 w-4 text-white/40" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search vendor name…"
              className="flex-1 bg-transparent px-2 py-2 text-sm outline-none placeholder:text-white/30"
            />
            <button
              type="button"
              onClick={() => {
                setCategory(undefined);
                setSearch("");
                setPill("all");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs"
            >
              <Filter className="h-3.5 w-3.5" />
              Reset
            </button>
            <button className="rounded-xl bg-white px-4 py-2 text-xs font-medium text-black">
              Search
            </button>
          </form>
        </div>
      </div>

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-5">
        {cats.length === 0 && !loading ? (
          <div className="col-span-full rounded-2xl border border-dashed border-[var(--op-line-strong)] p-6 text-center text-xs text-white/40">
            No vendors listed yet. When vendors register, categories will appear here.
          </div>
        ) : (
          cats.slice(0, 5).map((c) => {
            const meta = CATEGORY_META[c.category] ?? CATEGORY_META.other;
            const Icon = meta.icon;
            const active = category === c.category;
            return (
              <button
                key={c.category}
                onClick={() => setCategory(active ? undefined : c.category)}
                className={`group flex items-center gap-3 rounded-2xl border p-4 text-left backdrop-blur-xl transition ${active ? "border-[var(--op-brand)]/60 bg-[var(--op-brand)]/10" : "border-[var(--op-line-strong)] bg-white/[0.03] hover:border-[var(--op-brand)]/40 hover:bg-[var(--op-brand)]/5"}`}
              >
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-white/70 group-hover:text-[var(--op-brand)]">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-medium">{meta.label}</div>
                  <div className="text-[10px] text-white/40">{c.count} verified</div>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-medium text-white/80">
          {category ? `${CATEGORY_META[category]?.label ?? category}` : "Featured vendors"}
        </h2>
        <div className="flex gap-2 text-[11px] text-white/50">
          <button
            onClick={() => setPill("all")}
            className={`rounded-full px-3 py-1 ${pill === "all" ? "bg-white text-black" : "border border-[var(--op-line-strong)]"}`}
          >
            All
          </button>
          <button
            onClick={() => setPill("pro")}
            className={`rounded-full px-3 py-1 ${pill === "pro" ? "bg-white text-black" : "border border-[var(--op-line-strong)]"}`}
          >
            Ryzion OS Pro
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-white/40" />
        </div>
      ) : vendors.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--op-line-strong)] p-16 text-center text-sm text-white/40">
          No vendors match. Try a different category or clear filters.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {vendors.map((v, i) => (
            <motion.div
              key={v.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
              className="group overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl transition hover:border-white/20"
            >
              <div
                className={`relative h-40 bg-gradient-to-br ${v.cover_tint ?? "from-[var(--op-brand)] to-purple-400"}`}
              >
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.35),transparent_60%)]" />
                <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3">
                  {v.is_pro ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/40 px-2 py-0.5 text-[10px] text-white backdrop-blur">
                      <Verified className="h-3 w-3 text-[var(--op-brand)]" />
                      Ryzion OS Pro
                    </span>
                  ) : (
                    <span />
                  )}
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/40 px-2 py-0.5 text-[10px] text-white backdrop-blur">
                    <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                    {Number(v.rating ?? 5).toFixed(1)}
                  </span>
                </div>
              </div>
              <div className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-medium">{v.name}</div>
                    <div className="mt-0.5 text-[11px] text-white/40 capitalize">
                      {v.category}
                      {v.city ? (
                        <>
                          {" "}
                          · <MapPin className="mb-0.5 inline h-3 w-3" />
                          {v.city}
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold">
                      {v.starting_price ? fmtINR(Number(v.starting_price)) : "—"}
                    </div>
                    <div className="text-[10px] text-white/40">{v.price_unit ?? "starting"}</div>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-4 text-[11px] text-white/50">
                  <span>
                    <TrendingUp className="mb-0.5 inline h-3 w-3" /> {v.jobs_completed} weddings
                  </span>
                  <button
                    onClick={() => setQuoteTarget(v)}
                    className="rounded-lg bg-white px-3 py-1 text-[11px] font-medium text-black"
                  >
                    Request quote
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {quoteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setQuoteTarget(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={sendQuote}
            className="w-full max-w-md rounded-3xl border border-[var(--op-line-strong)] bg-[#0b0b10] p-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold">Request quote</h3>
                <p className="mt-0.5 text-xs text-white/50">
                  {quoteTarget.name} · <span className="capitalize">{quoteTarget.category}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuoteTarget(null)}
                className="text-white/40 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block text-xs">
                <span className="text-white/50">Event date</span>
                <input
                  type="date"
                  value={quoteForm.event_date}
                  onChange={(e) => setQuoteForm({ ...quoteForm, event_date: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="text-white/50">Budget (₹)</span>
                <input
                  type="number"
                  min="0"
                  value={quoteForm.budget}
                  onChange={(e) => setQuoteForm({ ...quoteForm, budget: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
                  placeholder="250000"
                />
              </label>
              <label className="block text-xs">
                <span className="text-white/50">Message</span>
                <textarea
                  rows={3}
                  value={quoteForm.message}
                  onChange={(e) => setQuoteForm({ ...quoteForm, message: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
                  placeholder="Tell them about your event…"
                />
              </label>
            </div>
            <button
              disabled={sending}
              className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-sm font-medium text-black disabled:opacity-50"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send request"}
            </button>
          </form>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[var(--op-line-strong)] bg-black/80 px-4 py-2 text-xs backdrop-blur">
          {toast}
        </div>
      )}
    </Layout>
  );
}
