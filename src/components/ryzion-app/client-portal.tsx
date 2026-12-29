import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import {
  Heart,
  CheckCircle2,
  Clock,
  FileText,
  Image as ImageIcon,
  CreditCard,
  Users,
  MapPin,
  Calendar,
  Download,
  ChevronDown,
  LogOut,
  Loader2,
  Sparkles,
  Trash2,
  Plus,
  Copy,
  Search,
  Check,
  Key,
  ShieldAlert,
  Lock,
  Columns,
  Grid,
  IndianRupee,
  Send,
  X,
  ListChecks,
} from "lucide-react";
import {
  getUpcomingWeddings,
  getCrmBoard,
  getClientLead,
  unlockClientFeatures,
} from "@/lib/crm.functions";
import {
  getFinanceOverview,
  getClientFinanceDetails,
  createInvoice,
  recordPayment,
  type Invoice,
  type Payment,
} from "@/lib/finance.functions";
import { listInvites } from "@/lib/invites.functions";
import { Layout, useIsStaff } from "@/components/ryzion-app/shell";
import { useConfirm } from "@/components/ui/confirm";
import { toast } from "sonner";
import {
  listClients,
  createClientUser,
  deleteClient,
  setClientPaymentStatus,
} from "@/lib/auth.functions";
import {
  getAlbumPhotos,
  getSelectionPhotoUrls,
  togglePhotoSelection,
  submitAlbumSelection,
} from "@/lib/storage.functions";
import type { SignedClientPhoto } from "@/lib/storage/sign-client-photos";
import { PaymentModal } from "@/components/ryzion-app/payment-modal";
import { getClientTasks, CLIENT_TASK_COLUMNS, type ClientTask } from "@/lib/tasks.functions";
import { getStudioBranding } from "@/lib/branding.functions";
import { LazyImage } from "@/components/ui/lazy-image";
import { daysUntil } from "@/lib/format-date";

/** Photos revealed and signed per scroll step on the selection page (the server allows up to 60). */
const SELECTION_PAGE_SIZE = 24;

/**
 * Re-sign a photo before opening it in the lightbox / compare view once its URLs are this old.
 * They're signed for 15 minutes, and a client can spend much longer than that choosing.
 */
const RESIGN_AFTER_MS = 10 * 60 * 1000;

function useCountdown(date: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!date) return null;
  const target = new Date(date + "T00:00:00").getTime();
  const diff = Math.max(0, target - now);
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return { days, hours, mins, secs };
}

function inr(n: number | null | undefined) {
  const v = Number(n ?? 0);
  if (v >= 100000) return `₹${(v / 100000).toFixed(v >= 1000000 ? 1 : 2)}L`;
  return `₹${v.toLocaleString("en-IN")}`;
}

export function ClientPortalPage() {
  const navigate = useNavigate();
  const [authChecked, setAuthChecked] = useState(false);
  const [sessionUser, setSessionUser] = useState<any>(null);

  // Authenticated state check
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) {
        navigate({ to: "/login" });
        return;
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", session.user.id)
        .single();
      const { data: roles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id);

      setSessionUser({
        ...session.user,
        fullName: profile?.full_name || session.user.email,
        role: roles?.[0]?.role || "client",
        current_organization_id: profile?.current_organization_id ?? null,
      });
      setAuthChecked(true);
    });
  }, [navigate]);

  if (!authChecked) {
    return (
      <div className="min-h-screen grid place-items-center bg-[#0a0a0b] text-white/40 text-sm">
        <Loader2 className="h-6 w-6 animate-spin opacity-50" />
      </div>
    );
  }

  if (sessionUser?.role !== "client") {
    return (
      <Layout activePath="/app/client-portal" breadcrumb={["Clients"]}>
        <ClientPortalAdminView />
      </Layout>
    );
  }

  return <ClientPortalView sessionUser={sessionUser} />;
}

function ClientPortalView({ sessionUser }: { sessionUser: any }) {
  const navigate = useNavigate();
  const authChecked = true;
  const upcomingFn = useServerFn(getUpcomingWeddings);
  const boardFn = useServerFn(getCrmBoard);
  const financeFn = useServerFn(getFinanceOverview);
  const invitesFn = useServerFn(listInvites);
  const clientLeadFn = useServerFn(getClientLead);
  const unlockFn = useServerFn(unlockClientFeatures);

  const photosFn = useServerFn(getAlbumPhotos);
  const photoUrlsFn = useServerFn(getSelectionPhotoUrls);
  const clientTasksFn = useServerFn(getClientTasks);
  const brandingFn = useServerFn(getStudioBranding);
  const togglePhotoSelectionFn = useServerFn(togglePhotoSelection);
  const submitAlbumSelectionFn = useServerFn(submitAlbumSelection);

  // Queries
  const { data: upcoming } = useQuery({
    queryKey: ["client-upcoming"],
    queryFn: () => upcomingFn(),
    enabled: authChecked,
  });
  const { data: board } = useQuery({
    queryKey: ["client-board"],
    queryFn: () => boardFn(),
    enabled: authChecked,
  });
  const { data: finance } = useQuery({
    queryKey: ["client-finance"],
    queryFn: () => financeFn({ data: {} } as any),
    enabled: authChecked,
  });
  const { data: invites } = useQuery({
    queryKey: ["client-invites"],
    queryFn: () => invitesFn(),
    enabled: authChecked,
  });

  const { data: leadInfo, refetch: refetchLeadInfo } = useQuery({
    queryKey: ["client-lead-info"],
    queryFn: () => clientLeadFn(),
  });

  // Every photo of the client's event, as metadata only (id, file name, selected). Thumbnails and
  // previews are signed a screenful at a time, as the client scrolls (ensureSigned below): signing
  // two URLs for each of a wedding's thousands of photos up front made the page slow.
  const queryClient = useQueryClient();
  const { data: albumData, refetch: refetchPhotos } = useQuery({
    queryKey: ["album-photos"],
    queryFn: () => photosFn(),
    enabled: !!sessionUser.current_organization_id,
  });

  // Signed URLs, keyed by asset id, merged in as each screenful comes back. Requests go by id
  // rather than page number, so a refetch that reorders the list can never sign the wrong photos.
  const [signed, setSigned] = useState<Record<string, SignedClientPhoto>>({});
  const requestedAt = useRef<Map<string, number>>(new Map());
  const ensureSigned = useCallback(
    (ids: string[], maxAgeMs = Infinity) => {
      const now = Date.now();
      const due = ids.filter((id) => {
        const at = requestedAt.current.get(id);
        return at === undefined || now - at > maxAgeMs;
      });
      for (let i = 0; i < due.length; i += SELECTION_PAGE_SIZE) {
        const chunk = due.slice(i, i + SELECTION_PAGE_SIZE);
        for (const id of chunk) requestedAt.current.set(id, now);
        photoUrlsFn({ data: { assetIds: chunk } })
          .then((res) => {
            setSigned((prev) => {
              const next = { ...prev };
              for (const p of res.photos) next[p.id] = p;
              return next;
            });
          })
          .catch(() => {
            // Let the next scroll (or opening the photo) retry rather than leave a permanent gap.
            for (const id of chunk) requestedAt.current.delete(id);
          });
      }
    },
    [photoUrlsFn],
  );

  // Thumbnails are generated server-side (per-upload trigger + scheduled cron), not from the
  // client's browser: draining the derivative queue renders images and takes ~110s, which blew past
  // Cloudflare's 100s limit (524) and starved other requests. The grid shows CDN-downscaled
  // originals immediately and LazyImage falls back to the original if a thumb 404s, so the gallery
  // is never blank.

  const { data: clientTasks = [] } = useQuery({
    queryKey: ["client-tasks"],
    queryFn: () => clientTasksFn(),
    enabled: !!sessionUser.current_organization_id,
  });

  const { data: branding } = useQuery({
    queryKey: ["client-branding"],
    queryFn: () => brandingFn(),
    enabled: !!sessionUser.current_organization_id,
    // Until 20260808110000_organization_logo is applied, organizations.logo_url does not
    // exist and this fails. The header falls back to the plain wordmark either way, so
    // retrying just makes three failed requests instead of one.
    retry: false,
  });

  // State
  const [activeTab, setActiveTab] = useState<"dashboard" | "photos" | "tasks">("dashboard");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCompareMode, setIsCompareMode] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(SELECTION_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  // Mutations
  const unlockMutation = useMutation({
    mutationFn: () => unlockFn({ data: {} }),
    onSuccess: () => {
      refetchLeadInfo();
      toast.success("Payment successful! Premium features unlocked.");
    },
    onError: (err: any) => {
      toast.error("Unlock failed", { description: err?.message ?? String(err) });
    },
  });

  // Flip the tick straight away in the cached list, and put it back if the save fails. It used to
  // refetch the whole gallery after every tap, which re-signed every photo.
  type AlbumData = NonNullable<typeof albumData>;
  const setPhotoSelected = (assetId: string, isSelected: boolean) =>
    queryClient.setQueryData<AlbumData>(["album-photos"], (prev) =>
      prev
        ? {
            ...prev,
            photos: prev.photos.map((p) => (p.id === assetId ? { ...p, isSelected } : p)),
          }
        : prev,
    );
  const toggleSelectionMutation = useMutation({
    mutationFn: (v: { assetId: string; isSelected: boolean }) =>
      togglePhotoSelectionFn({ data: v }),
    onMutate: async (v) => {
      // A refetch already in flight (e.g. on window focus) would land with the old tick.
      await queryClient.cancelQueries({ queryKey: ["album-photos"] });
      setPhotoSelected(v.assetId, v.isSelected);
    },
    onError: (err: any, v) => {
      setPhotoSelected(v.assetId, !v.isSelected);
      toast.error("Failed to update selection", { description: err?.message ?? String(err) });
    },
  });

  const submitSelectionMutation = useMutation({
    mutationFn: () => submitAlbumSelectionFn(),
    onSuccess: () => {
      refetchPhotos();
      refetchLeadInfo();
      toast.success("Album selections submitted to the studio!");
    },
    onError: (err: any) => {
      toast.error("Failed to submit selections", { description: err?.message ?? String(err) });
    },
  });

  const featured = useMemo(() => {
    const list = upcoming ?? [];
    if (!list.length) return null;
    return list.find((l) => l.id === selectedId) ?? list[0];
  }, [upcoming, selectedId]);

  const lead = useMemo(() => {
    if (!featured || !board) return null;
    return (board.leads as any[]).find((l: any) => l.id === featured.id) ?? null;
  }, [featured, board]);

  const cd = useCountdown(featured?.wedding_date ?? null);

  const milestones = useMemo(() => {
    if (!board || !lead) return [];
    const stages = [...board.stages].sort((a, b) => a.position - b.position);
    const currentIdx = stages.findIndex((s) => s.id === (lead as any).stage_id);
    return stages.map((s, i) => ({
      title: s.name,
      done: currentIdx > -1 && i < currentIdx,
      active: i === currentIdx,
      color: s.color,
    }));
  }, [board, lead]);

  const clientInvoices = useMemo(() => {
    if (!finance || !featured) return [];
    const name = featured.couple_name.toLowerCase();
    return finance.invoices.filter((i) =>
      i.client_name.toLowerCase().includes(name.split(/[×&]/)[0].trim()),
    );
  }, [finance, featured]);

  const paid = clientInvoices
    .filter((i) => i.status === "paid")
    .reduce((a, i) => a + Number(i.amount) + Number(i.tax_amount), 0);
  const due = clientInvoices
    .filter((i) => i.status !== "paid" && i.status !== "void")
    .reduce((a, i) => a + Number(i.amount) + Number(i.tax_amount), 0);
  const nextDue = clientInvoices
    .filter((i) => i.status === "sent" || i.status === "overdue")
    .sort((a, b) => new Date(a.due_date ?? 0).getTime() - new Date(b.due_date ?? 0).getTime())[0];

  const clientInvites = useMemo(() => {
    if (!invites || !featured) return [];
    const key = featured.couple_name.toLowerCase().split(/[×&]/)[0].trim();
    return invites.filter((i: any) => (i.couple_name ?? "").toLowerCase().includes(key));
  }, [invites, featured]);

  const coupleName = featured?.couple_name ?? "Client Portal";
  const [first, second] = coupleName.split(/\s*[×&]\s*/);
  const cityLabel = featured?.city ?? "—";
  const done = milestones.filter((m) => m.done).length;
  const total = milestones.length || 1;

  async function handleSignOut() {
    const host = typeof window !== "undefined" ? window.location.hostname : "ryzionos.com";
    const { getDomainUrl, shouldUseSubdomains } = await import("../../lib/domain");
    if (shouldUseSubdomains(host)) {
      window.location.href = `${getDomainUrl("login", host)}/logout`;
    } else {
      await supabase.auth.signOut();
      navigate({ to: "/login" });
    }
  }

  // Photo Selection statistics
  // Each photo's metadata with whatever URLs have been signed for it so far (null until then).
  const photosList = useMemo(
    () =>
      (albumData?.photos ?? []).map((p) => {
        const s = signed[p.id];
        return {
          ...p,
          signed: Boolean(s),
          url: s?.url ?? null,
          thumbUrl: s?.thumbUrl ?? null,
          previewUrl: s?.previewUrl ?? null,
        };
      }),
    [albumData, signed],
  );
  type SelectionTile = (typeof photosList)[number];
  const selectedPhotosCount = photosList.filter((p) => p.isSelected).length;
  const totalPhotosCount = photosList.length;
  const isSubmitted = albumData?.isSubmitted ?? false;
  const visiblePhotos = photosList.slice(0, visibleCount);

  const comparePhotos = useMemo(
    () =>
      compareIds
        .map((id) => photosList.find((p) => p.id === id))
        .filter((p): p is SelectionTile => Boolean(p)),
    [compareIds, photosList],
  );
  const previewPhoto = previewId ? (photosList.find((p) => p.id === previewId) ?? null) : null;

  // Sign the tiles on screen. Only the ids change this effect's input, so ticking a photo (which
  // rebuilds photosList) doesn't re-run it; already-signed ids are skipped either way.
  const visibleIdsKey = visiblePhotos.map((p) => p.id).join(",");
  useEffect(() => {
    if (activeTab !== "photos" || !visibleIdsKey) return;
    ensureSigned(visibleIdsKey.split(","));
  }, [activeTab, visibleIdsKey, ensureSigned]);

  // Photos opened in the lightbox or compare view get fresh URLs if theirs are close to expiring.
  const openIdsKey = [previewId, ...compareIds].filter(Boolean).join(",");
  useEffect(() => {
    if (openIdsKey) ensureSigned(openIdsKey.split(","), RESIGN_AFTER_MS);
  }, [openIdsKey, ensureSigned]);

  // Infinite scroll: as the sentinel under the grid nears the viewport, reveal (and so sign) the
  // next screenful of photos.
  useEffect(() => {
    if (activeTab !== "photos") return;
    const el = loadMoreRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((c) => Math.min(c + SELECTION_PAGE_SIZE, totalPhotosCount));
        }
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [activeTab, totalPhotosCount, visibleCount]);

  const toggleSelected = (photo: SelectionTile) =>
    toggleSelectionMutation.mutate({ assetId: photo.id, isSelected: !photo.isSelected });

  const handlePhotoClick = (photo: SelectionTile) => {
    if (isCompareMode) {
      setCompareIds((prev) => {
        if (prev.includes(photo.id)) {
          return prev.filter((id) => id !== photo.id);
        }
        if (prev.length >= 2) {
          return [prev[1], photo.id];
        }
        return [...prev, photo.id];
      });
    } else {
      setPreviewId(photo.id);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/90 antialiased selection:bg-[#4A5BE0]/30 pb-20">
      {/* Background decoration */}
      <div className="pointer-events-none fixed inset-0 opacity-40">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(74,91,224,0.22),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(127,69,218,0.18),transparent)]" />
      </div>

      {/* Header Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0a0a0b]/70 backdrop-blur-xl px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {/* The studio's identity, not ours — a client signed in here is the studio's
              customer. Falls back to the workspace initial when no logo is set, and to the
              old wordmark only when there is no organization at all. */}
          {branding?.logoUrl ? (
            <img
              src={branding.logoUrl}
              alt={branding.name}
              className="h-8 w-8 rounded-lg object-cover"
            />
          ) : (
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[13px] font-semibold text-black">
              {(branding?.name?.trim()?.[0] ?? "R").toUpperCase()}
            </span>
          )}
          <span className="font-semibold tracking-tight">
            {branding?.name ? `${branding.name} · Client Workspace` : "Ryzion OS Client Workspace"}
          </span>
        </div>

        {/* Tab switch for linked clients */}
        {sessionUser.current_organization_id && (
          <div className="flex items-center gap-1.5 border border-white/10 bg-white/[0.03] p-1 rounded-xl">
            <button
              onClick={() => setActiveTab("dashboard")}
              className={`px-4 py-1.5 text-xs rounded-lg font-medium transition ${activeTab === "dashboard" ? "bg-white text-black" : "text-white/60 hover:text-white"}`}
            >
              Dashboard
            </button>
            <button
              onClick={() => setActiveTab("photos")}
              className={`px-4 py-1.5 text-xs rounded-lg font-medium transition ${activeTab === "photos" ? "bg-white text-black" : "text-white/60 hover:text-white"}`}
            >
              Photo Selection
            </button>
            <button
              onClick={() => setActiveTab("tasks")}
              className={`px-4 py-1.5 text-xs rounded-lg font-medium transition ${activeTab === "tasks" ? "bg-white text-black" : "text-white/60 hover:text-white"}`}
            >
              Progress
            </button>
          </div>
        )}

        <div className="flex items-center gap-4 text-sm">
          <span className="text-white/40 hidden sm:inline">
            Logged in as <strong className="text-white/80">{sessionUser.fullName}</strong>
          </span>
          <button
            onClick={handleSignOut}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/5 transition text-xs"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </header>

      {/* One-Time Payment Unlock Banner */}
      {leadInfo && !leadInfo.is_features_unlocked && (
        <div className="max-w-7xl mx-auto px-6 pt-6">
          <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-500/10 to-transparent p-5 backdrop-blur flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Lock className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-white/95">
                  Unlock Premium Client Features
                </h4>
                <p className="text-xs text-white/50 mt-0.5">
                  Unlock Self-Service Invitation Builder & Website publishing for a one-time fee of
                  ₹999.
                </p>
              </div>
            </div>
            <button
              disabled={unlockMutation.isPending}
              onClick={() => unlockMutation.mutate()}
              className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-semibold text-xs transition flex items-center gap-1.5"
            >
              {unlockMutation.isPending ? "Processing..." : "Pay & Unlock (₹999)"}
            </button>
          </div>
        </div>
      )}

      {activeTab === "dashboard" ? (
        <main className="max-w-7xl mx-auto px-6 py-8">
          {/* Wedding selector */}
          {(upcoming?.length ?? 0) > 0 && (
            <div className="mb-6 flex items-center gap-2">
              <label className="text-xs uppercase tracking-widest text-white/40">
                Viewing Event
              </label>
              <div className="relative">
                <select
                  value={featured?.id ?? ""}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="appearance-none rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 pr-8 text-xs text-white outline-none focus:border-[#4A5BE0]/50"
                >
                  {upcoming?.map((u) => (
                    <option key={u.id} value={u.id} className="bg-[#141416]">
                      {u.couple_name} ·{" "}
                      {new Date(u.wedding_date!).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
              </div>
            </div>
          )}

          <div className="mb-8 overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#4A5BE0]/15 via-purple-500/10 to-rose-400/10 p-8 backdrop-blur-xl">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] backdrop-blur">
                  <Heart className="h-3 w-3 fill-rose-400 text-rose-400" /> Secure Client Portal
                </div>
                <h1 className="text-5xl font-semibold tracking-tight md:text-6xl">
                  {first || "—"}{" "}
                  {second && (
                    <>
                      <span className="text-white/50">&</span> {second}
                    </>
                  )}
                </h1>
                <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-white/60">
                  {featured?.wedding_date && (
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-4 w-4" />
                      {new Date(featured.wedding_date).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-4 w-4" />
                    {cityLabel}
                  </span>
                  {featured?.budget_amount != null && (
                    <span className="inline-flex items-center gap-1.5">
                      <CreditCard className="h-4 w-4" />
                      {inr(featured.budget_amount)} budget
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] uppercase tracking-widest text-white/40">Countdown</div>
                {cd ? (
                  <div className="mt-2 flex items-start gap-3 tabular-nums">
                    {[
                      { v: cd.days, l: "days" },
                      { v: cd.hours, l: "hrs" },
                      { v: cd.mins, l: "min" },
                      { v: cd.secs, l: "sec" },
                    ].map((u) => (
                      <div key={u.l}>
                        <div className="text-4xl md:text-5xl font-semibold leading-none">
                          {String(u.v).padStart(2, "0")}
                        </div>
                        <div className="mt-1 text-[10px] uppercase tracking-widest text-white/40">
                          {u.l}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-1 text-sm text-white/50">No wedding date set</div>
                )}
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
            <div className="space-y-6">
              {/* Journey — from pipeline stages */}
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl">
                <div className="mb-5 flex items-center justify-between">
                  <h2 className="text-sm font-medium text-white/80">Journey Milestone Checklist</h2>
                  <span className="text-xs text-white/40">
                    {done} of {total} · {Math.round((done / total) * 100)}%
                  </span>
                </div>
                {milestones.length ? (
                  <div className="space-y-3">
                    {milestones.map((m, i) => (
                      <motion.div
                        key={m.title}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.04 }}
                        className={`flex items-center gap-3 rounded-2xl border p-3 ${m.active ? "border-[#4A5BE0]/40 bg-[#4A5BE0]/10" : "border-white/5 bg-white/[0.02]"}`}
                      >
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full ${m.done ? "bg-emerald-400 text-black" : m.active ? "text-white" : "border border-white/15 bg-black text-white/40"}`}
                          style={m.active ? { background: m.color } : undefined}
                        >
                          {m.done ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                        </span>
                        <div className={`flex-1 text-sm ${m.done ? "text-white/50" : ""}`}>
                          {m.title}
                        </div>
                        {m.active && (
                          <span className="text-[10px] uppercase tracking-widest text-white/50">
                            Current
                          </span>
                        )}
                      </motion.div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-white/40">
                    {featured
                      ? "Assign this lead to a pipeline stage to see the journey."
                      : "Add an upcoming wedding in CRM to activate the portal."}
                  </div>
                )}
              </div>

              {/* Quick tiles */}
              <div className="grid gap-4 md:grid-cols-3">
                <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
                  <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br from-rose-400 to-orange-300 opacity-20 blur-2xl" />
                  <ImageIcon className="h-4 w-4 text-white/70" />
                  <div className="mt-3 text-sm font-medium">Invitations</div>
                  <div className="mt-1 text-xs text-white/50">
                    {clientInvites.length} linked ·{" "}
                    {clientInvites.filter((i: any) => i.status === "published").length} published
                  </div>
                </div>
                <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
                  <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br from-violet-400 to-indigo-300 opacity-20 blur-2xl" />
                  <FileText className="h-4 w-4 text-white/70" />
                  <div className="mt-3 text-sm font-medium">Documents</div>
                  <div className="mt-1 text-xs text-white/50">
                    {clientInvoices.length} invoice{clientInvoices.length === 1 ? "" : "s"}
                  </div>
                </div>
                <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
                  <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br from-emerald-400 to-teal-300 opacity-20 blur-2xl" />
                  <CreditCard className="h-4 w-4 text-white/70" />
                  <div className="mt-3 text-sm font-medium">Payments</div>
                  <div className="mt-1 text-xs text-white/50">
                    {inr(paid)} paid · {inr(due)} due
                  </div>
                </div>
              </div>

              {/* Invoices list */}
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-sm font-medium text-white/80">Invoices & Bills</h2>
                  <span className="text-xs text-white/40">{clientInvoices.length} total</span>
                </div>
                {clientInvoices.length ? (
                  <div className="divide-y divide-white/5">
                    {clientInvoices.map((i) => (
                      <div key={i.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <div className="font-medium text-white/90">{i.number}</div>
                          <div className="text-white/40">
                            {new Date(i.issued_at).toLocaleDateString()} · {i.status}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="tabular-nums">
                            {inr(Number(i.amount) + Number(i.tax_amount))}
                          </div>
                          {i.due_date && (
                            <div className="text-white/40">
                              Due {new Date(i.due_date).toLocaleDateString()}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-white/40">
                    No invoices matched to this client yet.
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-6">
              {/* Next payment */}
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
                <h2 className="text-sm font-medium">Next payment</h2>
                {nextDue ? (
                  <>
                    <div className="mt-3 text-3xl font-semibold">
                      {inr(Number(nextDue.amount) + Number(nextDue.tax_amount))}
                    </div>
                    <div className="mt-1 text-xs text-white/50">
                      {nextDue.due_date
                        ? `Due ${new Date(nextDue.due_date).toLocaleDateString()}`
                        : "No due date"}{" "}
                      · {nextDue.number}
                    </div>
                    <button className="mt-4 w-full rounded-xl bg-white py-2 text-xs font-medium text-black">
                      Pay Now
                    </button>
                    <button className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 py-2 text-xs text-white/70">
                      <Download className="h-3.5 w-3.5" />
                      Invoice PDF
                    </button>
                  </>
                ) : (
                  <div className="mt-4 rounded-2xl border border-dashed border-white/10 p-5 text-center text-xs text-white/40">
                    All caught up — nothing due.
                  </div>
                )}
              </div>

              {/* Linked invites */}
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="inline-flex items-center gap-2 text-sm font-medium">
                    <Users className="h-4 w-4" />
                    Wedding Invitations
                  </h2>
                  <span className="text-[10px] text-white/40">{clientInvites.length}</span>
                </div>
                {clientInvites.length ? (
                  <div className="space-y-2">
                    {clientInvites.slice(0, 6).map((i: any) => (
                      <div
                        key={i.id}
                        className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.02] p-2.5 text-xs"
                      >
                        <div className="truncate">
                          <div className="truncate font-medium text-white/90">
                            {i.couple_name || "Untitled invite"}
                          </div>
                          <div className="text-white/40">/{i.slug}</div>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] ${i.status === "published" ? "bg-emerald-400/20 text-emerald-300" : "bg-white/10 text-white/60"}`}
                        >
                          {i.status}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-white/40">No invites linked yet.</div>
                )}
              </div>
            </div>
          </div>
        </main>
      ) : activeTab === "tasks" ? (
        /* Progress — the studio's task board, reduced to the three states a client cares
           about. Read-only by design: this is a status window, not a work queue. */
        <main className="max-w-7xl mx-auto px-6 py-8">
          <div className="mb-6">
            <h2 className="text-lg font-semibold tracking-tight">Your event progress</h2>
            <p className="mt-1 text-xs text-white/40">
              Updated by your studio as work moves along.
            </p>
          </div>

          {clientTasks.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-10 text-center">
              <ListChecks className="mx-auto h-6 w-6 text-white/20" />
              <p className="mt-3 text-sm text-white/60">Nothing scheduled yet</p>
              <p className="mt-1 text-xs text-white/35">
                Your studio has not added any tasks to your event.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {CLIENT_TASK_COLUMNS.map((col) => {
                const rows = clientTasks.filter((t: ClientTask) => t.status === col.id);
                return (
                  <section
                    key={col.id}
                    className="rounded-2xl border border-white/10 bg-white/[0.02] p-4"
                  >
                    <header className="mb-3 flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-white/50">
                        {col.name}
                      </h3>
                      <span className="rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] tabular-nums text-white/40">
                        {rows.length}
                      </span>
                    </header>

                    <div className="space-y-2">
                      {rows.length === 0 ? (
                        <p className="py-6 text-center text-[11px] text-white/25">Nothing here</p>
                      ) : (
                        rows.map((t: ClientTask) => (
                          <article
                            key={t.id}
                            className={`rounded-xl border p-3 ${
                              col.id === "delivered"
                                ? "border-emerald-400/20 bg-emerald-400/[0.06]"
                                : "border-white/10 bg-white/[0.03]"
                            }`}
                          >
                            <p className="text-[13px] leading-snug text-white/90">{t.title}</p>
                            {t.due_date && col.id !== "delivered" && (
                              <p className="mt-1.5 text-[11px] text-white/40">
                                Due{" "}
                                {new Date(t.due_date).toLocaleDateString("en-IN", {
                                  day: "numeric",
                                  month: "short",
                                })}
                              </p>
                            )}
                            {col.id === "delivered" && t.completed_at && (
                              <p className="mt-1.5 text-[11px] text-emerald-300/60">
                                Delivered{" "}
                                {new Date(t.completed_at).toLocaleDateString("en-IN", {
                                  day: "numeric",
                                  month: "short",
                                })}
                              </p>
                            )}
                          </article>
                        ))
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </main>
      ) : (
        /* Photo Selection Workspace */
        <main className="max-w-7xl mx-auto px-6 py-8">
          {/* Sticky Stats Header */}
          <div className="sticky top-[73px] z-20 mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0a0a0b]/80 backdrop-blur-xl p-4 shadow-lg">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-7 px-2.5 items-center rounded-full bg-[#4A5BE0]/10 border border-[#4A5BE0]/25 text-[11.5px] font-semibold text-[#737FEA] tabular-nums">
                {selectedPhotosCount} / {totalPhotosCount} Selected
              </span>
              <span className="text-xs text-white/40 hidden sm:inline">
                Click photos to preview. Check overlay boxes to save selections.
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setIsCompareMode(!isCompareMode);
                  setCompareIds([]);
                }}
                className={`h-9 px-4 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition ${isCompareMode ? "bg-white text-black border-white" : "border-white/10 bg-white/[0.03] text-white hover:bg-white/5"}`}
              >
                {isCompareMode ? (
                  <Grid className="h-3.5 w-3.5" />
                ) : (
                  <Columns className="h-3.5 w-3.5" />
                )}
                {isCompareMode ? "Exit Compare" : "Compare Mode"}
              </button>

              {isSubmitted ? (
                <div className="h-9 px-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400 text-xs font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Selections Submitted
                </div>
              ) : (
                <button
                  disabled={submitSelectionMutation.isPending || selectedPhotosCount === 0}
                  onClick={() => submitSelectionMutation.mutate()}
                  className="h-9 px-4 rounded-xl bg-white text-black font-semibold text-xs hover:bg-white/90 disabled:opacity-40 transition flex items-center gap-1"
                >
                  {submitSelectionMutation.isPending && (
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                  )}
                  Submit Selections
                </button>
              )}
            </div>
          </div>

          {/* Compare View Layout */}
          {isCompareMode && (
            <div className="mb-8 rounded-3xl border border-white/10 bg-white/[0.01] p-6 backdrop-blur-md">
              <h3 className="text-sm font-semibold mb-4 text-white/80">
                Compare Mode side-by-side
              </h3>
              {comparePhotos.length === 0 ? (
                <div className="py-20 text-center text-xs text-white/40 border border-dashed border-white/10 rounded-2xl">
                  Select two photos from the grid below to compare.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {comparePhotos.map((p) => (
                    <div
                      key={p.id}
                      className="relative rounded-2xl overflow-hidden border border-white/10 bg-black/40 group aspect-[4/3]"
                    >
                      {p.previewUrl ? (
                        <img
                          src={p.previewUrl}
                          alt={p.fileName ?? ""}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-white/30">
                          <Loader2 className="h-5 w-5 animate-spin" />
                          {/* Not signed yet: just the spinner. Signed but no preview: still processing. */}
                          {p.signed && (
                            <span className="text-[10px] uppercase tracking-wide">Processing</span>
                          )}
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent flex flex-end p-4 items-end justify-between">
                        <span className="text-[11px] font-mono text-white/60 truncate max-w-[70%]">
                          {p.fileName}
                        </span>
                        <button
                          disabled={isSubmitted}
                          onClick={() => toggleSelected(p)}
                          className={`h-7 px-3 rounded-lg text-[10px] font-bold flex items-center gap-1.5 transition ${p.isSelected ? "bg-emerald-500 text-black" : "bg-black/60 text-white hover:bg-black/80"}`}
                        >
                          <Check className="h-3 w-3" />
                          {p.isSelected ? "Selected" : "Select Photo"}
                        </button>
                      </div>
                    </div>
                  ))}
                  {comparePhotos.length === 1 && (
                    <div className="flex items-center justify-center text-xs text-white/30 border border-dashed border-white/10 rounded-2xl aspect-[4/3]">
                      Select a second photo to compare side-by-side.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Masonry Grid of event photos */}
          {photosList.length === 0 ? (
            <div className="py-20 border border-dashed border-white/10 rounded-3xl text-center text-white/40 text-sm">
              <ImageIcon className="h-10 w-10 mx-auto opacity-20 mb-3" />
              No photos have been uploaded by the studio for your event yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {visiblePhotos.map((p) => {
                const isCompared = compareIds.includes(p.id);
                return (
                  <div
                    key={p.id}
                    onClick={() => handlePhotoClick(p)}
                    className={`relative aspect-[4/3] overflow-hidden rounded-2xl border transition-all cursor-pointer group bg-white/[0.02] ${isCompared ? "border-amber-400 ring-2 ring-amber-400/20" : p.isSelected ? "border-emerald-500/40" : "border-white/10 hover:border-white/20"}`}
                  >
                    {/* Uniform grid tiles that load like Google Drive. The small thumb lazy-loads
                        near the viewport and fades in. When there's no thumbnail yet (a big file or
                        camera RAW still processing) thumbUrl is null — show a "Processing" tile, and
                        never the full original: a 100 MB RAW in an <img> freezes the laptop. */}
                    {p.thumbUrl ? (
                      <LazyImage
                        src={p.thumbUrl}
                        alt={p.fileName ?? ""}
                        className="group-hover:scale-[1.02]"
                      />
                    ) : !p.signed ? (
                      // This screenful's URLs are still being signed: shimmer, not "Processing".
                      <div className="absolute inset-0 animate-pulse bg-white/[0.04]" />
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/[0.03] text-white/30">
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span className="text-[10px] font-medium tracking-wide uppercase">
                          Processing
                        </span>
                      </div>
                    )}

                    {/* Checkbox overlay */}
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-3.5 pointer-events-none">
                      <div className="flex items-center justify-between pointer-events-auto">
                        <button
                          disabled={isSubmitted}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelected(p);
                          }}
                          className={`h-7 w-7 rounded-full flex items-center justify-center backdrop-blur shadow-md transition ${p.isSelected ? "bg-emerald-500 text-black" : "bg-black/60 text-white hover:bg-black/80"}`}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </button>

                        {isCompareMode && (
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded backdrop-blur ${isCompared ? "bg-amber-400 text-black font-semibold" : "bg-black/60 text-white/80"}`}
                          >
                            {isCompared ? `Compare #${compareIds.indexOf(p.id) + 1}` : "Compare"}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-white/70 truncate">
                        {p.fileName}
                      </div>
                    </div>

                    {/* Persistent check/number indicators */}
                    {p.isSelected && !isCompared && (
                      <div className="absolute top-3 right-3 h-6 w-6 rounded-full bg-emerald-500 text-black flex items-center justify-center shadow-md">
                        <Check className="h-3.5 w-3.5" />
                      </div>
                    )}
                    {isCompared && (
                      <div className="absolute top-3 right-3 h-6 px-2 rounded bg-amber-400 text-black text-[10px] font-bold flex items-center justify-center shadow-md">
                        Compare #{compareIds.indexOf(p.id) + 1}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {/* Sentinel: as it nears the viewport the next screenful is revealed and signed. */}
          {visibleCount < totalPhotosCount && <div ref={loadMoreRef} className="h-px" />}
        </main>
      )}

      {/* Lightbox / Preview Modal */}
      {previewPhoto && (
        <div
          onClick={() => setPreviewId(null)}
          className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex items-center justify-center p-6"
        >
          <button
            onClick={() => setPreviewId(null)}
            className="absolute top-6 right-6 h-10 w-10 bg-white/10 hover:bg-white/20 rounded-full flex items-center justify-center text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-5xl max-h-[80vh] flex flex-col items-center"
          >
            {previewPhoto.previewUrl ? (
              <img
                src={previewPhoto.previewUrl}
                alt={previewPhoto.fileName ?? ""}
                className="max-w-full max-h-[75vh] object-contain rounded-lg"
              />
            ) : (
              <div className="flex h-64 w-80 max-w-[90vw] flex-col items-center justify-center gap-3 rounded-lg bg-white/5 px-6 text-center text-white/50">
                <Loader2 className="h-7 w-7 animate-spin text-white/40" />
                {/* Until this photo's URLs are signed, only the spinner. */}
                {previewPhoto.signed && (
                  <p className="text-sm">A web preview for this photo is still being generated.</p>
                )}
                {previewPhoto.url && (
                  <a
                    href={previewPhoto.url}
                    download={previewPhoto.fileName ?? undefined}
                    className="rounded-lg bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-white/20"
                  >
                    Download original
                  </a>
                )}
              </div>
            )}
            <div className="mt-4 flex items-center justify-between w-full text-xs text-white/60">
              <span className="font-mono">{previewPhoto.fileName}</span>
              <button
                disabled={isSubmitted}
                onClick={() => toggleSelected(previewPhoto)}
                className={`h-8 px-4 rounded-xl font-semibold flex items-center gap-1.5 transition ${previewPhoto.isSelected ? "bg-emerald-500 text-black" : "bg-white/10 text-white hover:bg-white/20"}`}
              >
                <Check className="h-4 w-4" />
                {previewPhoto.isSelected ? "Selected" : "Select Photo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ClientPortalAdminView() {
  const confirm = useConfirm();
  const isStaff = useIsStaff();
  const listFn = useServerFn(listClients);
  const createFn = useServerFn(createClientUser);
  const deleteFn = useServerFn(deleteClient);
  const togglePaymentFn = useServerFn(setClientPaymentStatus);

  const {
    data: clients,
    refetch,
    isLoading,
  } = useQuery({
    queryKey: ["admin-clients"],
    queryFn: () => listFn(),
  });

  const togglePaymentMutation = useMutation({
    mutationFn: (v: { clientId: string; isPaid: boolean }) => togglePaymentFn({ data: v }),
    onSuccess: () => {
      refetch();
      toast.success("Payment status updated successfully!");
    },
    onError: (err: any) => {
      toast.error("Could not update payment status", { description: err?.message ?? String(err) });
    },
  });

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [createdUser, setCreatedUser] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [selectedClient, setSelectedClient] = useState<any | null>(null);
  const [selectedPayClient, setSelectedPayClient] = useState<{
    clientId: string;
    leadId: string | null;
  } | null>(null);

  const createMutation = useMutation({
    mutationFn: (v: { email: string; fullName: string; password?: string }) =>
      createFn({ data: v }),
    onSuccess: (res) => {
      refetch();
      setEmail("");
      setFullName("");
      setPassword("");
      setCreatedUser(res);
      toast.success("Client portal login created!");
    },
    onError: (err: any) => {
      toast.error("Could not create login", { description: err?.message ?? String(err) });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      refetch();
      toast.success("Client account removed successfully.");
    },
    onError: (err: any) => {
      toast.error("Could not delete account", { description: err?.message ?? String(err) });
    },
  });

  const filtered = useMemo(() => {
    if (!clients) return [];
    const q = search.toLowerCase();
    return clients.filter(
      (c) => c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
    );
  }, [clients, search]);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  function handleCopy(text: string, id: string) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success("Credentials copied!");
    setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <div className="space-y-6">
      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl">
          <div className="text-[11px] uppercase tracking-widest text-white/40">Total Portals</div>
          <div className="mt-2 text-4xl font-semibold text-white/90">{clients?.length ?? 0}</div>
          <p className="mt-1 text-xs text-white/40">Active bride & groom logins</p>
        </div>
        <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl md:col-span-2 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-widest text-white/40">
              Client Portal Status
            </div>
            <div className="mt-2 text-lg font-medium text-emerald-400">
              Interactive Web App Ready
            </div>
            <p className="mt-1 text-xs text-white/40">
              Clients log in using their email at /login and see their custom checklist, countdown,
              & bills.
            </p>
          </div>
          <Heart className="h-10 w-10 text-rose-500/30" />
        </div>
      </div>

      {/* The table takes the full width until a wide screen; the create form sits below it.
          Beside it at 1024px the columns ran together (QA 24 Dec run 2, ISSUE-042). */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Main list */}
        <div className="xl:col-span-2 min-w-0 rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-4 flex-wrap mb-6">
            <h2 className="text-lg font-semibold text-white/90">Active Clients</h2>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/40" />
              <input
                type="text"
                placeholder="Search clients..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 rounded-xl bg-white/[0.03] border border-white/10 pl-9 pr-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="py-12 flex justify-center text-white/40 text-sm">
              <Loader2 className="h-6 w-6 animate-spin opacity-50" />
            </div>
          ) : filtered.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-white/80">
                <thead>
                  <tr className="border-b border-white/10 text-white/40 font-medium uppercase tracking-wider text-[10px] whitespace-nowrap">
                    <th className="pb-3 pr-4 font-medium">Client</th>
                    <th className="pb-3 pr-4 font-medium">Wedding in</th>
                    <th className="pb-3 pr-4 font-medium">Payment</th>
                    <th className="pb-3 pr-4 font-medium">Album</th>
                    <th className="pb-3 pr-4 font-medium">Created</th>
                    <th className="pb-3 text-right font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filtered.map((c) => {
                    const days = c.weddingDate ? daysUntil(c.weddingDate) : null;
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedPayClient({ clientId: c.id, leadId: c.leadId })}
                        className="group cursor-pointer hover:bg-white/[0.02] transition"
                      >
                        <td className="py-4 pr-3">
                          <div className="font-medium text-white/95">{c.fullName}</div>
                          <div className="text-[10.5px] text-white/45">{c.email}</div>
                        </td>
                        <td className="py-4 pr-3 text-white/60 whitespace-nowrap">
                          {days !== null ? (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5 text-white/40" />
                              {days} days left
                            </span>
                          ) : (
                            <span className="text-white/30">—</span>
                          )}
                        </td>
                        <td className="py-4 pr-3 whitespace-nowrap">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPayClient({ clientId: c.id, leadId: c.leadId });
                            }}
                            className="transition hover:scale-105 active:scale-95"
                            title="Record and manage client payments"
                          >
                            {/* Whose payments: the pill alone read only "Unpaid · Record" to a
                                screen reader (QA 26 Dec, ISSUE-088). */}
                            <span className="sr-only">Payments for {c.fullName}: </span>
                            {(() => {
                              // From what the signed proposal says was paid, not the unlock flag.
                              const pay = c.payment;
                              const state =
                                pay && pay.state !== "none"
                                  ? pay.state
                                  : c.isFeaturesUnlocked
                                    ? "paid"
                                    : "unpaid";
                              if (state === "paid") {
                                return (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10.5px] font-semibold hover:bg-emerald-500/20">
                                    Paid · Record
                                  </span>
                                );
                              }
                              if (state === "partial" && pay) {
                                return (
                                  <span
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-300 text-[10.5px] font-semibold hover:bg-sky-500/20"
                                    title={`₹${pay.received.toLocaleString("en-IN")} of ₹${pay.total.toLocaleString("en-IN")} received`}
                                  >
                                    Part paid · ₹
                                    {(pay.total - pay.received).toLocaleString("en-IN")} due
                                  </span>
                                );
                              }
                              return (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[10.5px] font-semibold hover:bg-amber-500/20">
                                  Unpaid · Record
                                </span>
                              );
                            })()}
                          </button>
                        </td>
                        <td className="py-4 pr-3">
                          {c.isAlbumSubmitted ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[10.5px] font-semibold">
                              Submitted
                            </span>
                          ) : (
                            <span className="text-white/60 tabular-nums">
                              {c.albumSelectedCount} / {c.albumTotalCount} selected
                            </span>
                          )}
                        </td>
                        <td className="py-4 pr-3 text-white/40 whitespace-nowrap">
                          {c.createdAt
                            ? new Date(c.createdAt).toLocaleDateString("en-IN", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })
                            : "—"}
                        </td>
                        <td className="py-4 text-right">
                          {!isStaff && (
                            <button
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (
                                  await confirm({
                                    title: `Delete ${c.fullName}'s login?`,
                                    description: "They will lose access to the client portal.",
                                    confirmLabel: "Delete",
                                    destructive: true,
                                  })
                                ) {
                                  deleteMutation.mutate(c.id);
                                }
                              }}
                              aria-label={`Delete ${c.fullName}'s login`}
                              title="Delete login"
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-white/10 text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/20 transition"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 text-center text-white/40">
              <Users className="h-8 w-8 mx-auto mb-2 opacity-30" />
              No client accounts found.
            </div>
          )}
        </div>

        {/* Create Form */}
        <div className="space-y-6">
          <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl">
            <h2 className="text-base font-semibold text-white/95 mb-1 flex items-center gap-1.5">
              <Key className="h-4 w-4 text-[var(--op-brand)]" />
              Create Client Login
            </h2>
            <p className="text-xs text-white/40 mb-6">
              Generate credentials so brides or grooms can log in to view their checklist and
              invoice tracker.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-medium text-white/40 uppercase mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Priyan & Sneha"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-10 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-white/40 uppercase mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  placeholder="client@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-white/40 uppercase mb-1">
                  Password <span className="text-[10px] text-white/30">(optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="Leave empty to auto-generate"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-10 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20"
                />
              </div>

              <button
                disabled={!email || !fullName || createMutation.isPending}
                onClick={() =>
                  createMutation.mutate({
                    email,
                    fullName,
                    password: password || undefined,
                  })
                }
                className="w-full mt-2 h-10 rounded-xl bg-white text-black font-semibold text-xs hover:bg-white/90 transition disabled:opacity-40"
              >
                {createMutation.isPending ? "Creating Login..." : "Create Client Account"}
              </button>
            </div>
          </div>

          <AnimatePresence>
            {createdUser && (
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 15 }}
                className="rounded-3xl border border-emerald-500/20 bg-emerald-500/5 p-6 backdrop-blur-xl relative"
              >
                <button
                  onClick={() => setCreatedUser(null)}
                  className="absolute top-4 right-4 text-white/40 hover:text-white/70 text-xs"
                >
                  Clear
                </button>
                <h3 className="text-sm font-semibold text-emerald-400 mb-3 flex items-center gap-1.5">
                  <Check className="h-4 w-4" />
                  Account Credentials Created!
                </h3>
                <p className="text-[11px] text-white/50 mb-4 leading-relaxed">
                  Provide these credentials to your client so they can log in to their portal:
                </p>
                <div className="space-y-2 rounded-xl bg-black/40 border border-white/5 p-3 text-[11.5px] font-mono select-all">
                  <div>
                    <span className="text-white/40">Email:</span> {createdUser.email}
                  </div>
                  {createdUser.tempPassword && (
                    <div>
                      <span className="text-white/40">Password:</span> {createdUser.tempPassword}
                    </div>
                  )}
                </div>

                <button
                  onClick={() => {
                    const text = `Hey ${createdUser.fullName},\n\nHere is the login to your Wedding Client Portal:\nURL: ${window.location.origin}/login\nEmail: ${createdUser.email}${createdUser.tempPassword ? `\nPassword: ${createdUser.tempPassword}` : ""}\n\nYou can track milestones, count down to the big day, and manage invoices securely.`;
                    handleCopy(text, createdUser.id);
                  }}
                  className="mt-4 w-full h-8 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-[11px] flex items-center justify-center gap-1.5 transition"
                >
                  <Copy className="h-3 w-3" />
                  Copy Invitation Text
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      <PaymentModal
        isOpen={!!selectedPayClient}
        onClose={() => setSelectedPayClient(null)}
        clientId={selectedPayClient?.clientId}
        leadId={selectedPayClient?.leadId}
        onSuccess={() => refetch()}
      />
    </div>
  );
}

interface ClientDetailsDrawerProps {
  client: any | null;
  onClose: () => void;
  refetchClients: () => void;
}

function ClientDetailsDrawer({ client, onClose, refetchClients }: ClientDetailsDrawerProps) {
  const getDetails = useServerFn(getClientFinanceDetails);
  const createInv = useServerFn(createInvoice);
  const recordPay = useServerFn(recordPayment);

  const [tab, setTab] = useState<"invoices" | "payment" | "invoice">("invoices");

  // Payment Form State
  const [payInvoiceId, setPayInvoiceId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payReference, setPayReference] = useState("");

  // Invoice Form State
  const [invAmount, setInvAmount] = useState("");
  const [invDueDate, setInvDueDate] = useState("");
  const [invNotes, setInvNotes] = useState("");

  const { data, refetch, isLoading } = useQuery({
    queryKey: ["client-finance", client?.leadId],
    queryFn: () => getDetails({ data: { leadId: client!.leadId } }),
    enabled: !!client && !!client.leadId,
  });

  const createMutation = useMutation({
    mutationFn: (v: {
      client_name: string;
      amount: number;
      due_date?: string;
      notes?: string;
      lead_id?: string;
    }) => createInv({ data: v }),
    onSuccess: () => {
      refetch();
      refetchClients();
      toast.success("Invoice created successfully!");
      setTab("invoices");
      setInvAmount("");
      setInvDueDate("");
      setInvNotes("");
    },
    onError: (e: any) => {
      toast.error("Failed to create invoice", { description: e.message });
    },
  });

  const recordMutation = useMutation({
    mutationFn: (v: {
      invoice_id?: string;
      amount: number;
      method: string;
      reference?: string;
      client_name?: string;
    }) => recordPay({ data: v }),
    onSuccess: () => {
      refetch();
      refetchClients();
      toast.success("Payment recorded successfully!");
      setTab("invoices");
      setPayAmount("");
      setPayReference("");
    },
    onError: (e: any) => {
      toast.error("Failed to record payment", { description: e.message });
    },
  });

  useEffect(() => {
    if (data?.invoices?.length && !payInvoiceId) {
      const open = data.invoices.find((i: Invoice) => i.status !== "paid");
      setPayInvoiceId(open?.id || data.invoices[0].id);
    }
  }, [data, payInvoiceId]);

  if (!client) return null;

  const invoices = data?.invoices ?? [];
  const payments = data?.payments ?? [];

  const totalInvoiced = invoices.reduce(
    (sum: number, i: Invoice) => sum + Number(i.amount) + Number(i.tax_amount),
    0,
  );
  const totalPaid = payments.reduce((sum: number, p: Payment) => sum + Number(p.amount), 0);
  const balanceDue = totalInvoiced - totalPaid;

  const handleRecordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoiceId || !payAmount) return;
    recordMutation.mutate({
      invoice_id: payInvoiceId,
      amount: Number(payAmount),
      method: payMethod,
      reference: payReference || undefined,
      client_name: client.fullName,
    });
  };

  const handleInvoiceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!invAmount) return;
    createMutation.mutate({
      client_name: client.fullName,
      amount: Number(invAmount),
      due_date: invDueDate || undefined,
      notes: invNotes || undefined,
      lead_id: client.leadId,
    });
  };

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
      />
      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="fixed top-0 right-0 z-50 h-screen w-full sm:w-[540px] bg-[#0d0d0f] border-l border-white/10 overflow-y-auto p-6 text-white"
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-white/10 pb-4 mb-6">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-[#a8bcff] font-semibold">
              Client Details
            </div>
            <h2 className="text-xl font-bold mt-1 text-white/95">{client.fullName}</h2>
            <p className="text-xs text-white/40 mt-0.5">{client.email}</p>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/60 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Finance Stats Grid */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="rounded-xl border border-white/5 bg-white/[0.01] p-3 text-center">
            <div className="text-[9px] uppercase tracking-wider text-white/40">Total Invoiced</div>
            <div className="text-[15px] font-semibold mt-1">
              ₹{totalInvoiced.toLocaleString("en-IN")}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-500/10 bg-emerald-500/[0.01] p-3 text-center">
            <div className="text-[9px] uppercase tracking-wider text-emerald-400/50">
              Total Paid
            </div>
            <div className="text-[15px] font-semibold text-emerald-400 mt-1">
              ₹{totalPaid.toLocaleString("en-IN")}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/10 bg-amber-500/[0.01] p-3 text-center">
            <div className="text-[9px] uppercase tracking-wider text-amber-400/50">Balance Due</div>
            <div className="text-[15px] font-semibold text-amber-400 mt-1">
              ₹{Math.max(0, balanceDue).toLocaleString("en-IN")}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/5 mb-5 text-xs">
          <button
            onClick={() => setTab("invoices")}
            className={`pb-2.5 px-4 font-medium transition ${tab === "invoices" ? "text-white border-b-2 border-white" : "text-white/40 hover:text-white/60"}`}
          >
            Invoices & Payments
          </button>
          <button
            onClick={() => setTab("payment")}
            className={`pb-2.5 px-4 font-medium transition ${tab === "payment" ? "text-white border-b-2 border-white" : "text-white/40 hover:text-white/60"}`}
          >
            Record Payment
          </button>
          <button
            onClick={() => setTab("invoice")}
            className={`pb-2.5 px-4 font-medium transition ${tab === "invoice" ? "text-white border-b-2 border-white" : "text-white/40 hover:text-white/60"}`}
          >
            Create Invoice
          </button>
        </div>

        {isLoading ? (
          <div className="py-12 flex justify-center text-white/40">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : tab === "invoices" ? (
          <div className="space-y-6">
            {/* Invoices List */}
            <div>
              <h3 className="text-xs font-semibold text-white/50 uppercase tracking-widest mb-3">
                Invoices
              </h3>
              {invoices.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-white/40">
                  No invoices created for this client.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {invoices.map((inv: Invoice) => (
                    <div
                      key={inv.id}
                      className="rounded-xl border border-white/5 bg-white/[0.02] p-3 flex items-center justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10.5px] font-medium">{inv.number}</span>
                          <span
                            className={`text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded-full border ${
                              inv.status === "paid"
                                ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-400"
                                : "border-amber-500/20 bg-amber-500/5 text-amber-400"
                            }`}
                          >
                            {inv.status}
                          </span>
                        </div>
                        <div className="text-[10px] text-white/40 mt-1">
                          Due:{" "}
                          {inv.due_date ? new Date(inv.due_date).toLocaleDateString("en-IN") : "—"}
                        </div>
                      </div>
                      <div className="text-right flex items-center gap-3">
                        <div>
                          <div className="font-semibold text-xs text-white/90">
                            ₹{(Number(inv.amount) + Number(inv.tax_amount)).toLocaleString("en-IN")}
                          </div>
                        </div>
                        <button
                          onClick={() => window.open(`/app/finance/invoices/${inv.id}`, "_blank")}
                          className="h-7 px-2 rounded-lg border border-white/10 hover:bg-white/5 text-[10.5px] font-medium flex items-center gap-1 transition"
                          title="Open Invoice Print/PDF"
                        >
                          <Download className="h-3 w-3" /> PDF
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Payments List */}
            <div>
              <h3 className="text-xs font-semibold text-white/50 uppercase tracking-widest mb-3">
                Recorded Payments
              </h3>
              {payments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-white/40">
                  No payments recorded yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {payments.map((pay: Payment) => (
                    <div
                      key={pay.id}
                      className="rounded-xl border border-white/5 bg-white/[0.01] p-3 flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-medium capitalize text-white/90">
                          {pay.method.replace("razorpay_", "").replace("_", " ")}
                        </div>
                        {pay.reference && (
                          <div className="text-[10px] text-white/40 mt-0.5 font-mono">
                            Ref: {pay.reference}
                          </div>
                        )}
                        <div className="text-[9px] text-white/35 mt-1">
                          Received: {new Date(pay.received_at).toLocaleDateString("en-IN")}
                        </div>
                      </div>
                      <div className="text-right font-semibold text-xs text-emerald-400">
                        + ₹{Number(pay.amount).toLocaleString("en-IN")}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : tab === "payment" ? (
          <form onSubmit={handleRecordSubmit} className="space-y-4">
            <div>
              <label className="block text-[10px] font-medium uppercase text-white/40 mb-1.5">
                Select Invoice
              </label>
              <select
                value={payInvoiceId}
                onChange={(e) => setPayInvoiceId(e.target.value)}
                className="w-full h-9 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white focus:outline-none"
              >
                {invoices.map((inv: Invoice) => (
                  <option key={inv.id} value={inv.id} className="bg-[#0d0d0f] text-white">
                    {inv.number} (₹
                    {(Number(inv.amount) + Number(inv.tax_amount)).toLocaleString("en-IN")} -{" "}
                    {inv.status})
                  </option>
                ))}
                {invoices.length === 0 && <option value="">No invoices found</option>}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-medium uppercase text-white/40 mb-1.5">
                Amount (₹)
              </label>
              <input
                required
                type="number"
                min="1"
                placeholder="Enter paid amount"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full h-9 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-medium uppercase text-white/40 mb-1.5">
                Payment Method
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="w-full h-9 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white focus:outline-none"
              >
                <option value="cash" className="bg-[#0d0d0f]">
                  Cash
                </option>
                <option value="upi" className="bg-[#0d0d0f]">
                  UPI (GPay / PhonePe / Paytm)
                </option>
                <option value="card" className="bg-[#0d0d0f]">
                  Card (Credit / Debit)
                </option>
                <option value="bank_transfer" className="bg-[#0d0d0f]">
                  Bank Transfer (NEFT/IMPS)
                </option>
                <option value="other" className="bg-[#0d0d0f]">
                  Other
                </option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-medium uppercase text-white/40 mb-1.5">
                Reference (Optional)
              </label>
              <input
                type="text"
                placeholder="TXN ID, Cash details, Check no."
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                className="w-full h-9 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={recordMutation.isPending || invoices.length === 0}
              className="w-full h-9 mt-2 rounded-xl bg-white text-black font-semibold text-xs hover:bg-white/90 transition disabled:opacity-40"
            >
              {recordMutation.isPending ? "Recording..." : "Record Payment"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleInvoiceSubmit} className="space-y-4">
            <div>
              <label className="block text-[10px] font-medium uppercase text-white/40 mb-1.5">
                Amount (₹, ex-GST)
              </label>
              <input
                required
                type="number"
                min="1"
                placeholder="e.g. 150000"
                value={invAmount}
                onChange={(e) => setInvAmount(e.target.value)}
                className="w-full h-9 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-medium uppercase text-white/40 mb-1.5">
                Due Date
              </label>
              <input
                type="date"
                value={invDueDate}
                onChange={(e) => setInvDueDate(e.target.value)}
                className="w-full h-9 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-medium uppercase text-white/40 mb-1.5">
                Notes (Optional)
              </label>
              <textarea
                placeholder="Invoice notes, milestone definitions..."
                value={invNotes}
                onChange={(e) => setInvNotes(e.target.value)}
                rows={3}
                className="w-full rounded-xl bg-white/[0.03] border border-white/10 p-3 text-xs text-white placeholder-white/30 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={createMutation.isPending}
              className="w-full h-9 mt-2 rounded-xl bg-white text-black font-semibold text-xs hover:bg-white/90 transition disabled:opacity-40"
            >
              {createMutation.isPending ? "Creating Invoice..." : "Create Invoice"}
            </button>
          </form>
        )}
      </motion.aside>
    </>
  );
}
