import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTemplateCatalog } from "@/hooks/use-template-catalog";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate, Link, useSearch } from "@tanstack/react-router";
import { Layout, useSessionUser } from "./shell";
import { PaymentModal } from "@/components/ryzion-app/payment-modal";
import {
  Heart,
  Palette,
  Sparkles,
  ImageIcon,
  Users,
  Mail,
  CreditCard,
  UserCog,
  LogOut,
  CheckCircle,
  Rocket,
  Wallet,
  Loader2,
  Calendar,
  MapPin,
  Clock,
  Trash2,
  Plus,
  Check,
  Link as LinkIcon,
  ShieldAlert,
  ArrowRight,
  Globe,
  AlertCircle,
  ExternalLink,
  Camera,
  Scan,
  Download,
  Lock,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { resolvePromotion } from "@/lib/promotion";
import { getPublicPricingData } from "@/lib/platform-admin.functions";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm";
import { unlockGuestPhotosBySelfie, getPublicAlbumFaceScanInfo } from "@/lib/face-search.functions";
import { downscaleSelfie, type MatchedGuestPhoto } from "@/lib/selfie-image";
import {
  getInvitationAccount,
  updateInvitationAccount,
  createInvitationOrder,
  verifyInvitationPayment,
  publishInvitation,
  getInvitationOrders,
  checkSlugAvailability,
  updateInvitationSlug,
  selectInvitationTemplate,
  updateBuilderDocument,
  getInvitationGuests,
  addInvitationGuest,
  deleteInvitationGuest,
  createSecondaryWebsite,
} from "@/lib/invitation.functions";
import { invitationSiteUrl } from "@/lib/domain";
import { getEventTypeConfig } from "@/lib/event-types";
import {
  WEBSITE_TEMPLATES,
  THEME_PRESETS,
  templateTheme,
  instantiateTemplate,
  applyTemplateToDocument,
  createDocumentForAccount,
  canUseTemplate,
  canUsePremiumDesigns,
  usesPremiumDesign,
  isInvitationLive,
  activeTemplateIdOf,
} from "@/lib/builder-types";

/**
 * Live one-time pricing for the Invitation / Invitation Pro plans, resolved from the SAME source
 * the server charges from (getPublicPricingData → the live offer toggle + DB promotions), passed
 * into resolvePromotion exactly as createInvitationOrder does on the server. This is what stops the
 * page quoting the hardcoded founder price (₹399/₹699) while checkout charges the live price — the
 * displayed number now always matches what Razorpay is asked for. We pass the DB promotions array
 * (even empty) rather than letting resolvePromotion fall back to its hardcoded ACTIVE_PROMOTIONS,
 * which is where the stale founder price came from.
 */
function useLivePersonalPricing() {
  const fetchPricing = useServerFn(getPublicPricingData);
  const { data } = useQuery({
    queryKey: ["public-pricing"],
    queryFn: () => fetchPricing(),
    staleTime: 5 * 60 * 1000,
  });
  const offerLive = (data as any)?.offerLive !== false;
  const promos = ((data as any)?.promotions ?? []) as Parameters<typeof resolvePromotion>[4];
  return {
    starter: resolvePromotion("starter", "one-time", {}, offerLive, promos),
    premium: resolvePromotion("premium", "one-time", {}, offerLive, promos),
  };
}

function loadRazorpay() {
  return new Promise((resolve) => {
    if ((window as any).Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function useCountdown(date: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!date) return null;
  const cleanDate = date.split("T")[0];
  const target = new Date(cleanDate + "T00:00:00").getTime();
  if (isNaN(target)) return null;
  const diff = Math.max(0, target - now);
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return { days, hours, mins, secs };
}

/* ============================================================
   UNIFIED TEMPLATE RENDERING ENGINE
   ============================================================ */
export function WeddingRenderer({
  brideName,
  groomName,
  eventDate,
  story,
  venueAddress,
  templateId,
  isPaid,
}: {
  brideName: string;
  groomName: string;
  eventDate: string;
  story: string;
  venueAddress: string;
  templateId: string;
  isPaid: boolean;
}) {
  const cd = useCountdown(eventDate);
  // Live price for the "Purchase to Publish" draft watermark, from the same source checkout
  // charges — so the nudge never quotes a price the checkout won't honour. Only read when the
  // watermark is actually shown (unpaid drafts); the query is cached so public paid pages that
  // render this component pay no real cost.
  const { starter: starterPricing } = useLivePersonalPricing();
  const eventDateFormatted = eventDate
    ? new Date(eventDate + "T00:00:00").toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null;

  const isRoyal = templateId === "royal";
  const isFloral = templateId === "floral";

  // Base styling classes
  let containerClass =
    "min-h-screen relative flex flex-col justify-between p-8 text-center transition-all duration-500 overflow-y-auto ";
  let textClass = "";
  let accentTextClass = "";
  let dividerClass = "";
  let cardClass = "";

  if (isRoyal) {
    containerClass += "bg-gradient-to-b from-[#1C1711] via-[#0F0D0A] to-[#1C1711] text-[#F4EFE6]";
    textClass = "text-[#F4EFE6]/70";
    accentTextClass = "text-[#D4AF37]";
    dividerClass = "bg-[#D4AF37]/30";
    cardClass = "border border-[#D4AF37]/20 bg-[#D4AF37]/5";
  } else if (isFloral) {
    containerClass += "bg-gradient-to-b from-[#FFF5F6] via-[#FFFDFD] to-[#FFF5F6] text-[#5C2B36]";
    textClass = "text-[#5C2B36]/70";
    accentTextClass = "text-[#E68A9E]";
    dividerClass = "bg-[#E68A9E]/30";
    cardClass = "border border-[#E68A9E]/20 bg-[#E68A9E]/5";
  } else {
    // classic
    containerClass += "bg-[#FBF9F6] text-[#1A1A1A]";
    textClass = "text-[#1A1A1A]/70";
    accentTextClass = "text-[#8C8275]";
    dividerClass = "bg-[#8C8275]/20";
    cardClass = "border border-[#8C8275]/10 bg-white/[0.05]";
  }

  return (
    <div className={containerClass}>
      {/* Decorative patterns */}
      {isFloral && (
        <div className="absolute inset-0 pointer-events-none opacity-10 bg-[radial-gradient(#E68A9E_1px,transparent_1px)] [background-size:16px_16px]" />
      )}
      {isRoyal && (
        <div className="absolute inset-0 pointer-events-none border-[12px] border-double border-[#D4AF37]/10" />
      )}

      {/* Draft watermark — always shown for unpaid accounts */}
      {!isPaid && (
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col items-center justify-center gap-2 select-none overflow-hidden">
          <div className="rotate-[-20deg] border-4 border-dashed border-rose-500/20 bg-[#0a0a0b]/80 px-8 py-4 rounded-3xl backdrop-blur-sm shadow-xl">
            <span className="text-4xl font-extrabold text-rose-500/30 tracking-widest uppercase block text-center">
              DRAFT PREVIEW
            </span>
            <span className="text-[10px] font-bold text-rose-400/40 tracking-wider uppercase block text-center mt-1">
              Purchase ₹{starterPricing.finalPrice} to Publish
            </span>
          </div>
        </div>
      )}

      {/* Main invitation content */}
      <div className="my-auto py-12 flex flex-col items-center max-w-lg mx-auto relative z-10">
        <span
          className={`text-[10px] uppercase tracking-[0.25em] font-semibold block ${accentTextClass}`}
        >
          Save the Date
        </span>

        <h1
          className={`text-4xl sm:text-5xl md:text-6xl font-serif mt-6 tracking-tight ${isRoyal ? "font-light italic" : ""}`}
        >
          {brideName || "Bride"}
          {/* The partner is optional: no invented "Groom" when it was left blank. */}
          {groomName && (
            <>
              <span
                className={`mx-3 font-serif font-light text-2xl ${isRoyal ? "text-[#D4AF37]" : isFloral ? "text-[#E68A9E]" : "text-[#8C8275]"}`}
              >
                &
              </span>
              {groomName}
            </>
          )}
        </h1>

        <div className={`h-px w-24 mx-auto my-8 ${dividerClass}`} />

        <p className={`text-xs sm:text-sm px-6 max-w-md leading-relaxed font-sans ${textClass}`}>
          {story || "We met in college and realized we were meant for each other..."}
        </p>

        {eventDateFormatted && (
          <div className={`mt-10 p-6 rounded-2xl ${cardClass} max-w-sm w-full mx-auto`}>
            <span
              className={`text-[10px] uppercase tracking-[0.25em] block ${accentTextClass} mb-2`}
            >
              The Ceremony
            </span>
            <span className="text-xs sm:text-sm font-medium block">{eventDateFormatted}</span>
            <span className={`text-[11px] sm:text-xs block mt-2 ${textClass}`}>
              {venueAddress || "Grand Banquet Hall, MG Road, Bangalore"}
            </span>
          </div>
        )}

        {cd && (cd.days > 0 || cd.hours > 0 || cd.mins > 0) && (
          <div className="mt-8 flex gap-4 text-center justify-center">
            <div>
              <span className={`text-2xl sm:text-3xl font-serif font-bold ${accentTextClass}`}>
                {cd.days}
              </span>
              <span className={`text-[9px] uppercase tracking-wider block ${textClass}`}>Days</span>
            </div>
            <div>
              <span className={`text-2xl sm:text-3xl font-serif font-bold ${accentTextClass}`}>
                {cd.hours}
              </span>
              <span className={`text-[9px] uppercase tracking-wider block ${textClass}`}>
                Hours
              </span>
            </div>
            <div>
              <span className={`text-2xl sm:text-3xl font-serif font-bold ${accentTextClass}`}>
                {cd.mins}
              </span>
              <span className={`text-[9px] uppercase tracking-wider block ${textClass}`}>Min</span>
            </div>
          </div>
        )}
      </div>

      <div className="py-4 text-[9px] uppercase tracking-[0.2em] opacity-40">
        Created via Ryzion OS
      </div>
    </div>
  );
}

/* ============================================================
   SHARED UTILITIES
   ============================================================ */
function InvitationViewWrapper({
  children,
}: {
  children: React.ReactNode;
  activeTab: string;
  title: string;
}) {
  return <>{children}</>;
}

/* ============================================================
   1. DASHBOARD VIEW
   ============================================================ */
export function InvitationDashboard() {
  const { user } = useSessionUser();
  const getAccount = useServerFn(getInvitationAccount);
  const { data: account } = useQuery({
    queryKey: ["invitation-account", user?.id],
    queryFn: async () => {
      try {
        return await getAccount({ data: user?.id });
      } catch {
        return {
          id: "demo-invitation-id",
          user_id: user?.id || "demo-user",
          bride_name: "Bride",
          groom_name: "Groom",
          event_date: "2026-11-20",
          slug: "wedding-invitation",
          story: "Our beautiful journey together.",
          venue_address: "Enter Venue",
          created_at: new Date().toISOString(),
        };
      }
    },
    enabled: !!user,
  });

  const cd = useCountdown(account?.event_date);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);

  return (
    <InvitationViewWrapper activeTab="dashboard" title="Dashboard">
      <div className="mx-auto max-w-5xl space-y-6 pt-4">
        {/* Banner */}
        <div className="relative overflow-hidden rounded-3xl border border-rose-500/20 bg-gradient-to-br from-rose-500/10 via-purple-500/5 to-transparent p-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-[11px] text-rose-300">
                <Heart className="h-3 w-3 fill-rose-400 text-rose-400" /> Digital Invitation Website
              </div>
              <h1 className="text-4xl md:text-5xl font-semibold tracking-tight">
                {/* Real names only: a blank optional partner used to read "Asha & Groom". */}
                {[account?.bride_name, account?.groom_name].filter(Boolean).join(" & ") ||
                  "Your invitation"}
              </h1>
              <p className="mt-3 text-sm text-white/50 flex items-center gap-1.5">
                <Calendar className="h-4 w-4" />
                {account?.event_date
                  ? new Date(account.event_date).toLocaleDateString(undefined, {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "Date unset"}
              </p>
            </div>

            <div className="text-right">
              <span className="text-[10px] uppercase tracking-widest text-white/40 block">
                Countdown
              </span>
              {cd ? (
                <div className="mt-2 flex gap-3 text-rose-400 font-semibold tabular-nums">
                  <div>
                    <span className="text-3xl font-bold">{cd.days}</span>
                    <span className="text-[10px] uppercase tracking-wider block text-white/40">
                      days
                    </span>
                  </div>
                  <div>
                    <span className="text-3xl font-bold">{cd.hours}</span>
                    <span className="text-[10px] uppercase tracking-wider block text-white/40">
                      hrs
                    </span>
                  </div>
                  <div>
                    <span className="text-3xl font-bold">{cd.mins}</span>
                    <span className="text-[10px] uppercase tracking-wider block text-white/40">
                      min
                    </span>
                  </div>
                </div>
              ) : (
                <span className="text-sm text-white/40">Happened!</span>
              )}
            </div>
          </div>
        </div>

        {/* Quick info cards */}
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <span className="text-[11px] text-white/40 uppercase tracking-widest block">
              Status
            </span>
            <div className="mt-2 flex items-center gap-2">
              <span
                className={`inline-block h-2 w-2 rounded-full ${isInvitationLive(account as any) ? "bg-emerald-400" : "bg-yellow-400"}`}
              />
              <span className="text-lg font-semibold">
                {isInvitationLive(account as any) ? "Published" : "Draft"}
              </span>
            </div>
            {isInvitationLive(account as any) && (
              <a
                href={`/${(account as any)?.public_slug || (account as any)?.slug}`}
                target="_blank"
                className="mt-2 text-rose-400 flex items-center gap-1 hover:underline"
              >
                <LinkIcon className="h-3 w-3" /> ryzionos.com/
                {(account as any)?.public_slug || (account as any)?.slug}
              </a>
            )}
          </div>

          <button
            onClick={() => setIsPayModalOpen(true)}
            className="rounded-2xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.04] transition p-5 text-left w-full h-full block"
          >
            <span className="text-[11px] text-white/40 uppercase tracking-widest block">
              Active Plan & Milestones
            </span>
            <div className="mt-2 text-lg font-semibold text-white">
              {(account as any)?.selected_plan || "No Active Plan"}
            </div>
            <span className="text-xs text-rose-400 block mt-1 hover:underline">
              View Payment Breakdown &rarr;
            </span>
          </button>

          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <span className="text-[11px] text-white/40 uppercase tracking-widest block">
              Guests & RSVPs
            </span>
            <div className="mt-2 text-lg font-semibold">0 RSVPs</div>
            <span className="text-xs text-white/40 block mt-1">Track wedding RSVPs instantly</span>
          </div>
        </div>
      </div>
      <PaymentModal
        isOpen={isPayModalOpen}
        onClose={() => setIsPayModalOpen(false)}
        clientId={user?.id}
        readOnly={true}
      />
    </InvitationViewWrapper>
  );
}

/* ============================================================
   2. TEMPLATES VIEW
   ============================================================ */
export function InvitationTemplates() {
  const { user } = useSessionUser();
  const queryClient = useQueryClient();
  const getAccount = useServerFn(getInvitationAccount);
  const selectTemplate = useServerFn(selectInvitationTemplate);
  const updateBuilder = useServerFn(updateBuilderDocument);
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { site?: number };

  const { data: account, refetch } = useQuery({
    queryKey: ["invitation-account", user?.id],
    queryFn: () => getAccount({ data: user?.id }),
    enabled: !!user,
  });

  const acc = account as any;
  const hasSecondSite =
    acc?.selected_plan === "PREMIUM" &&
    acc?.payment_status === "paid" &&
    Boolean(acc?.secondary_slug);
  // Which website "Use this design" applies to. Website 2 only exists on Invitation Pro.
  const site: 1 | 2 = search?.site === 2 && hasSecondSite ? 2 : 1;
  const siteSearch = (site === 2 ? { site: 2 } : {}) as any;
  // Premium designs are an Invitation Pro feature (also enforced by selectInvitationTemplate).
  const isPro = canUsePremiumDesigns(acc);
  const isPaid = acc?.payment_status === "paid";

  const [savingId, setSavingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("ALL");
  const { templates } = useTemplateCatalog();
  const activeTemplateId = activeTemplateIdOf(
    site === 2 ? acc?.secondary_template_id : acc?.template_id,
    Boolean(site === 2 ? acc?.secondary_builder_document : acc?.builder_document),
    templates,
  );

  // Load every template's display font once, so each card previews in its own typeface.
  useEffect(() => {
    const families = Array.from(
      new Set(templates.map((t) => templateTheme(t).fonts.display).filter(Boolean)),
    ) as string[];
    const id = "marketplace-fonts-loader";
    const href = `https://fonts.googleapis.com/css2?${families
      .map((f) => `family=${encodeURIComponent(f)}:wght@400;700`)
      .join("&")}&display=swap`;
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      document.head.appendChild(link);
    }
    if (link.href !== href) link.href = href;
  }, [templates]);

  // Filter chips: one per event type that has at least one design, in catalogue order.
  const eventFilters = useMemo(() => {
    const seen = new Map<string, string>();
    for (const t of templates) {
      const cfg = getEventTypeConfig(t.eventType);
      if (!seen.has(cfg.code)) seen.set(cfg.code, cfg.label);
    }
    return Array.from(seen, ([code, label]) => ({ code, label }));
  }, [templates]);

  const shown =
    filter === "ALL"
      ? templates
      : templates.filter((t) => getEventTypeConfig(t.eventType).code === filter);

  async function handleUseTemplate(templateId: string) {
    setSavingId(templateId);
    try {
      const tpl = templates.find((t) => t.id === templateId);
      if (tpl) {
        const currentDoc =
          (site === 2 ? acc?.secondary_builder_document : acc?.builder_document) ||
          createDocumentForAccount(account);
        // applyTemplateToDocument keeps the content already written and swaps the design.
        const doc = applyTemplateToDocument(currentDoc, tpl, account);
        await updateBuilder({ data: { doc, invitationId: account?.id, site } });
      }
      await selectTemplate({ data: { templateId, site } });
      queryClient.invalidateQueries({ queryKey: ["invitation-account"] });
      await refetch();
      navigate({ to: "/invitations/builder", search: siteSearch });
    } catch (e: any) {
      toast.error(e.message || "Failed to apply template");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <InvitationViewWrapper activeTab="templates" title="Templates">
      <div className="mx-auto max-w-5xl space-y-6 pt-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-white">Templates</h2>
            <p className="mt-1 text-sm text-white/50">
              Pick a design for your invitation website. Preview it in the builder, or apply it
              straight away — your text and photos carry over.
            </p>
          </div>
          <Link
            to="/invitations/builder"
            search={siteSearch}
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10"
          >
            Open builder
          </Link>
        </div>

        {/* Invitation Pro: choose which of the two websites the design is for. */}
        {hasSecondSite && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
            <span className="text-xs text-white/50">Applying designs to</span>
            <div className="flex items-center gap-0.5 rounded-full bg-white/5 p-1" role="tablist">
              {([1, 2] as const).map((n) => (
                <Link
                  key={n}
                  to="/invitations/templates"
                  search={(n === 2 ? { site: 2 } : {}) as any}
                  role="tab"
                  aria-selected={site === n}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    site === n ? "bg-white text-black" : "text-white/60 hover:text-white"
                  }`}
                >
                  Website {n}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Event filter */}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by event">
          {[{ code: "ALL", label: "All" }, ...eventFilters].map((f) => (
            <button
              key={f.code}
              type="button"
              role="tab"
              aria-selected={filter === f.code}
              onClick={() => setFilter(f.code)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === f.code
                  ? "border-white bg-white text-black"
                  : "border-white/10 text-white/60 hover:border-white/25 hover:text-white"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="grid gap-6 sm:grid-cols-2 md:grid-cols-3">
          {shown.map((t) => {
            const active = activeTemplateId === t.id;
            const theme = templateTheme(t);
            const preview = t.preview;

            return (
              <div
                key={t.id}
                className={`group relative flex flex-col justify-between overflow-hidden rounded-3xl border bg-[#0f172a]/90 backdrop-blur-md transition-all duration-300 ${
                  active
                    ? "border-emerald-500 shadow-xl shadow-emerald-500/10 ring-2 ring-emerald-500/30"
                    : "border-white/10 hover:border-white/25 hover:shadow-2xl hover:shadow-indigo-500/10"
                }`}
              >
                {/* Card preview, drawn from the template's own theme and sample content */}
                <div
                  className="relative flex h-[210px] w-full flex-col justify-between overflow-hidden p-3.5 transition-transform duration-500 group-hover:scale-[1.02]"
                  style={{
                    background: `linear-gradient(135deg, ${theme.colors.background}, ${theme.colors.surface})`,
                    color: theme.colors.text,
                  }}
                >
                  <div
                    className="pointer-events-none absolute inset-0 opacity-25"
                    style={{
                      background: `radial-gradient(circle at 50% 30%, ${theme.colors.primary}, transparent 70%)`,
                    }}
                  />
                  <div
                    className="relative z-10 flex h-full w-full flex-col items-center justify-between rounded-2xl border p-3 text-center shadow-inner"
                    style={{
                      borderColor: `${theme.colors.primary}66`,
                      backgroundColor: `${theme.colors.surface}aa`,
                      backdropFilter: "blur(4px)",
                    }}
                  >
                    <div className="z-20 flex w-full items-center justify-between">
                      <span className="rounded-full border border-white/10 bg-black/40 px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-white/80">
                        {getEventTypeConfig(t.eventType).label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {active && (
                          <span className="flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white shadow-sm">
                            <CheckCircle className="h-3 w-3" /> Active
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider shadow-sm ${
                            t.isPremium
                              ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white"
                              : "bg-black/30 text-white backdrop-blur-md"
                          }`}
                        >
                          {t.isPremium ? "Premium" : "Standard"}
                        </span>
                      </div>
                    </div>

                    <div className="z-10 my-auto space-y-1 text-center">
                      <div className="select-none text-xs tracking-[0.3em] opacity-70" aria-hidden>
                        {preview.motif}
                      </div>
                      <div className="text-[9px] font-medium uppercase tracking-widest opacity-60">
                        {preview.tagline}
                      </div>
                      <h3
                        className="text-xl font-bold tracking-wide transition-transform group-hover:scale-105"
                        style={{
                          fontFamily: `'${theme.fonts.display}', serif`,
                          color: theme.colors.primary,
                        }}
                      >
                        {preview.names}
                      </h3>
                      <div
                        className="text-[9px] font-semibold uppercase tracking-widest opacity-75"
                        style={{ color: theme.colors.accent }}
                      >
                        {preview.date}
                      </div>
                    </div>

                    <div className="z-10 flex w-full items-center justify-between border-t border-current/10 pt-1 text-[9px] opacity-75">
                      <span className="max-w-[65%] truncate font-medium">{preview.venue}</span>
                      <span
                        className="px-2 py-0.5 text-[8px] font-bold uppercase tracking-wider shadow-sm"
                        style={{
                          backgroundColor: theme.colors.primary,
                          color: theme.colors.background,
                          borderRadius:
                            theme.buttonStyle === "pill"
                              ? "9999px"
                              : theme.buttonStyle === "sharp"
                                ? "0px"
                                : "6px",
                        }}
                      >
                        RSVP
                      </span>
                    </div>
                  </div>
                </div>

                <div className="relative z-10 flex flex-1 flex-col justify-between space-y-4 p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-base font-bold text-white transition-colors group-hover:text-amber-300">
                        {t.name}
                      </h4>
                      {/* "Up to": guests only see the sections the couple fills in. */}
                      <span
                        className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] font-medium text-white/60"
                        title="Guests only see the sections you fill in"
                      >
                        Up to {t.sectionTypes.length} sections
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-white/50">
                      Set in{" "}
                      <span className="font-medium text-white/80">{theme.fonts.display}</span> with{" "}
                      {theme.fonts.body} body text.
                    </p>
                  </div>

                  <div className="space-y-2 pt-2">
                    <Link
                      to="/invitations/builder"
                      search={{ previewTemplate: t.id, ...siteSearch } as any}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2.5 text-center text-xs font-semibold text-white transition hover:bg-white/10"
                    >
                      <Globe className="h-3.5 w-3.5 text-indigo-400" /> Preview in builder
                    </Link>

                    {!active && !canUseTemplate(t, isPro) ? (
                      isPaid ? (
                        <div
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-purple-500/30 bg-purple-500/10 py-2.5 text-xs font-bold text-purple-200"
                          title="Premium designs are included with Invitation Pro"
                        >
                          <Lock className="h-3.5 w-3.5" /> Invitation Pro design
                        </div>
                      ) : (
                        <Link
                          to="/invitations/publish"
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-purple-500/30 bg-purple-500/10 py-2.5 text-xs font-bold text-purple-200 transition hover:bg-purple-500/20"
                        >
                          <Lock className="h-3.5 w-3.5" /> Get Invitation Pro to use
                        </Link>
                      )
                    ) : (
                      <button
                        type="button"
                        disabled={active || savingId !== null}
                        onClick={() => handleUseTemplate(t.id)}
                        className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                          active
                            ? "cursor-default border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                            : "bg-rose-500 text-white shadow-lg shadow-rose-500/20 hover:bg-rose-600 disabled:opacity-50"
                        }`}
                      >
                        {savingId === t.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : active ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Current design
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5" /> Use this design
                            {hasSecondSite ? ` for website ${site}` : ""}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </InvitationViewWrapper>
  );
}

/* ============================================================
   3. WEBSITE BUILDER VIEW
   ============================================================ */
import { BuilderApp } from "./builder/builder-app";

export function InvitationBuilder() {
  const { user } = useSessionUser();
  const getAccount = useServerFn(getInvitationAccount);
  const search = useSearch({ strict: false }) as { site?: number };

  const { data: account } = useQuery({
    queryKey: ["invitation-account", user?.id],
    queryFn: () => getAccount({ data: user?.id }),
    enabled: !!user,
  });

  if (!account) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b] text-white/50">
        <Loader2 className="h-5 w-5 animate-spin mr-2 text-rose-400" /> Loading account…
      </div>
    );
  }

  const acc = account as any;
  const hasSecondSite =
    acc.selected_plan === "PREMIUM" && acc.payment_status === "paid" && Boolean(acc.secondary_slug);
  const site: 1 | 2 = search?.site === 2 ? 2 : 1;

  // Asked for website 2 before it exists — send them to set it up rather than editing a blank one.
  if (site === 2 && !hasSecondSite) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b] px-4">
        <div className="max-w-sm text-center">
          <h2 className="text-lg font-semibold text-white">Your second website isn't set up yet</h2>
          <p className="mt-2 text-sm text-white/50">
            Invitation Pro includes a second, separately designed website. Choose its address and
            design first.
          </p>
          <Link
            to="/invitations/publish"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-black transition hover:bg-white/90"
          >
            Set it up <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  // Keyed by site so switching websites mounts a fresh editor with that site's document.
  return (
    <BuilderApp key={site} invitationId={account.id} site={site} hasSecondSite={hasSecondSite} />
  );
}

/* ============================================================
   4. PHOTO GALLERY VIEW (Privacy-First Zero-Browse AI Gallery)
   ============================================================ */
export function InvitationGallery() {
  const _unlockPhotos = useServerFn(unlockGuestPhotosBySelfie);
  const _getAlbumInfo = useServerFn(getPublicAlbumFaceScanInfo);

  const [albumInfo, setAlbumInfo] = useState<{
    id: string;
    name: string;
    coverTint: string;
    organizationName: string;
    coverPhotoUrl: string | null;
    photosCount: number;
    facesCount: number;
  } | null>(null);

  const [step, setStep] = useState<"locked" | "camera" | "scanning" | "unlocked">("locked");
  const [consent, setConsent] = useState(true);
  const [matchedPhotos, setMatchedPhotos] = useState<MatchedGuestPhoto[]>([]);
  const [selectedPhoto, setSelectedPhoto] = useState<MatchedGuestPhoto | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mobileCamRef = useRef<HTMLInputElement>(null);

  // Load album / event metadata from query param
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const albumId = params.get("albumId");
    if (albumId) {
      _getAlbumInfo({ data: { albumId } })
        .then((info) => {
          if (info) setAlbumInfo(info);
        })
        .catch((err) => console.warn("Could not load album info:", err));
    }
  }, []);

  // Stop camera stream when unmounting
  useEffect(() => {
    return () => {
      if (videoStream) {
        videoStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [videoStream]);

  const startCamera = async () => {
    try {
      setStep("camera");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } },
      });
      setVideoStream(stream);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.warn("Direct webcam access not supported or denied, triggering mobile camera:", err);
      if (mobileCamRef.current) {
        mobileCamRef.current.click();
      } else if (fileInputRef.current) {
        fileInputRef.current.click();
      }
      setStep("locked");
    }
  };

  const capturePhotoFromCamera = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 640;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    const base64 = canvas.toDataURL("image/jpeg", 0.85);

    // Stop camera stream
    if (videoStream) {
      videoStream.getTracks().forEach((t) => t.stop());
      setVideoStream(null);
    }

    setSelfiePreview(base64);
    performFaceSearch(base64);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset so picking the same photo again still fires onChange.
    e.target.value = "";
    if (!file) return;

    try {
      // Shrunk before sending: a full-size phone photo exceeds Vercel's 4.5 MB request limit.
      const base64 = await downscaleSelfie(file);
      setSelfiePreview(base64);
      performFaceSearch(base64);
    } catch (err) {
      console.warn("Could not read the selected photo:", err);
      toast.error("We couldn't read that photo. Please try a different one or take a selfie.");
    }
  };

  const performFaceSearch = async (base64Data: string) => {
    if (!consent) {
      toast.error("Please accept the privacy consent to search for your photos.");
      return;
    }

    setStep("scanning");
    try {
      const params = new URLSearchParams(window.location.search);
      let albumId = params.get("albumId");

      if (!albumId && albumInfo?.id) {
        albumId = albumInfo.id;
      }

      if (!albumId) {
        const { data: firstAlbum } = await supabase
          .from("gallery_albums")
          .select("id")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        albumId = firstAlbum?.id || "00000000-0000-0000-0000-000000000000";
      }

      const res = await _unlockPhotos({
        data: {
          albumId,
          selfieBase64: base64Data,
          threshold: 0.52,
        },
      });

      if (!res.ok) {
        toast.error(
          res.message || "No face was detected. Please try another selfie with better lighting.",
        );
        setStep("locked");
        return;
      }

      setMatchedPhotos(res.photos);
      setStep("unlocked");
      if (res.matchedCount > 0) {
        toast.success(`Found ${res.matchedCount} photo(s) of you!`);
      } else {
        toast.info("No matching photos found in this event folder.");
      }
    } catch (err: any) {
      console.error("Search error:", err);
      toast.error(err?.message || "Failed to scan event photos. Please try again.");
      setStep("locked");
    }
  };

  const downloadAll = () => {
    matchedPhotos.forEach((p, idx) => {
      setTimeout(() => {
        const link = document.createElement("a");
        link.href = p.viewUrl;
        link.download = `event_photo_${idx + 1}.jpg`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }, idx * 300);
    });
    toast.success(`Downloading ${matchedPhotos.length} photos...`);
  };

  return (
    <InvitationViewWrapper activeTab="gallery" title={albumInfo?.name || "Event Gallery"}>
      <div className="mx-auto max-w-5xl space-y-6 pt-2">
        {/* Event Header Banner with Album Cover / Gradient */}
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-white/[0.02] p-6 shadow-xl backdrop-blur-lg">
          <div className="flex flex-col sm:flex-row items-center gap-5">
            {albumInfo?.coverPhotoUrl ? (
              <img
                src={albumInfo.coverPhotoUrl}
                alt={albumInfo.name}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-white/15 shadow-md flex-shrink-0"
              />
            ) : (
              <div
                className={`w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-br ${albumInfo?.coverTint || "from-rose-300 via-fuchsia-300 to-violet-400"} flex-shrink-0 flex items-center justify-center text-3xl shadow-inner`}
              >
                📸
              </div>
            )}

            <div className="text-center sm:text-left min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-semibold mb-1.5">
                <Lock className="h-3 w-3" />
                Private Face Scan Event
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight truncate">
                {albumInfo?.name || "Event Photo Gallery"}
              </h1>
              <p className="text-xs text-white/50 mt-1">
                Hosted by{" "}
                <span className="text-white/80 font-medium">
                  {albumInfo?.organizationName || "Event Studio"}
                </span>{" "}
                · Take a selfie to instantly find and unlock all your photos.
              </p>
            </div>
          </div>
        </div>

        {/* State 1: Locked Landing Portal */}
        {step === "locked" && (
          <div className="max-w-xl mx-auto py-10 px-6 rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-white/[0.01] text-center shadow-2xl backdrop-blur-xl">
            <div className="inline-flex items-center justify-center p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 mb-4">
              <Camera className="h-7 w-7" />
            </div>

            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Scan Face to Unlock Photos
            </h2>
            <p className="text-xs sm:text-sm text-white/60 mt-2 leading-relaxed max-w-md mx-auto">
              To protect guest privacy, full event photos are locked. Take or upload a quick selfie
              to view <span className="text-white font-medium">your photos only</span>.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              {/* Desktop / WebRTC Camera Button */}
              <button
                onClick={startCamera}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black hover:bg-white/90 transition-all shadow-md active:scale-95"
              >
                <Camera className="h-4 w-4" />
                Take a Selfie
              </button>

              {/* Native Mobile Camera Input */}
              <input
                ref={mobileCamRef}
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
                onChange={handleFileUpload}
              />

              {/* File Upload Input */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileUpload}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-medium text-white hover:bg-white/10 transition-all active:scale-95"
              >
                <Scan className="h-4 w-4 text-white/70" />
                Upload from Gallery
              </button>
            </div>

            {/* Privacy & Legal Consent */}
            <div className="mt-6 pt-6 border-t border-white/10 flex items-start gap-2.5 text-left max-w-md mx-auto">
              <input
                type="checkbox"
                id="consentCheck"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 rounded border-white/20 bg-white/5 text-indigo-500 focus:ring-0"
              />
              <label
                htmlFor="consentCheck"
                className="text-xs text-white/40 leading-snug cursor-pointer select-none"
              >
                I consent to temporary in-memory facial analysis solely to locate and deliver my
                event photos. My selfie is not permanently stored.
              </label>
            </div>
          </div>
        )}

        {/* State 2: Camera Capture Viewfinder */}
        {step === "camera" && (
          <div className="max-w-md mx-auto py-8 px-6 rounded-3xl border border-white/10 bg-black/80 text-center shadow-2xl">
            <div className="relative mx-auto w-64 h-64 rounded-full overflow-hidden border-2 border-indigo-500/50 shadow-inner bg-black mb-6">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover mirror scale-x-[-1]"
              />
              <div className="absolute inset-0 border border-dashed border-white/30 rounded-full pointer-events-none" />
            </div>
            <p className="text-xs text-white/60 mb-6">
              Align your face inside the circle and click capture
            </p>

            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => {
                  if (videoStream) videoStream.getTracks().forEach((t) => t.stop());
                  setStep("locked");
                }}
                className="rounded-xl border border-white/15 px-4 py-2.5 text-xs text-white/70 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                onClick={capturePhotoFromCamera}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 px-6 py-2.5 text-xs font-semibold text-white shadow-lg active:scale-95"
              >
                <Camera className="h-4 w-4" />
                Capture & Search
              </button>
            </div>
          </div>
        )}

        {/* State 3: Searching & GPU Matching */}
        {step === "scanning" && (
          <div className="max-w-md mx-auto py-16 px-6 rounded-3xl border border-white/10 bg-white/[0.02] text-center shadow-2xl">
            <div className="relative mx-auto w-24 h-24 mb-6">
              {selfiePreview && (
                <img
                  src={selfiePreview}
                  alt="Selfie"
                  className="w-full h-full object-cover rounded-full border-2 border-indigo-500/50 shadow-md"
                />
              )}
              <div className="absolute inset-0 rounded-full border-2 border-indigo-400 animate-ping opacity-30" />
            </div>

            <div className="flex items-center justify-center gap-2 text-indigo-400 font-medium text-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              Scanning event gallery...
            </div>
            <p className="text-xs text-white/40 mt-2">
              Extracting 512 facial landmarks and searching across {albumInfo?.name || "event"}{" "}
              photos on serverless GPU
            </p>
          </div>
        )}

        {/* State 4: Unlocked Private Photos (Zero-Browse Enforced) */}
        {step === "unlocked" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl border border-white/10 bg-white/[0.02]">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-base font-semibold text-white">
                    Your Photos in {albumInfo?.name || "This Event"}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                    {matchedPhotos.length} Photos Found
                  </span>
                </div>
                <p className="text-xs text-white/40 mt-1">
                  🔒 Private stream: Showing photos matching your face only. Full event browsing is
                  blocked for guest privacy.
                </p>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  onClick={() => {
                    setMatchedPhotos([]);
                    setStep("locked");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-white/80 hover:bg-white/10"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Scan Another Face
                </button>

                {matchedPhotos.length > 0 && (
                  <button
                    onClick={downloadAll}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-white/90 shadow-sm"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download All ({matchedPhotos.length})
                  </button>
                )}
              </div>
            </div>

            {/* Photo Grid */}
            {matchedPhotos.length === 0 ? (
              <div className="py-20 text-center rounded-3xl border border-dashed border-white/10 bg-white/[0.01]">
                <ImageIcon className="h-10 w-10 text-white/20 mx-auto mb-3" />
                <h4 className="text-sm font-semibold text-white/70">No matching photos found</h4>
                <p className="text-xs text-white/40 mt-1 max-w-sm mx-auto">
                  We could not find your face in the photos for {albumInfo?.name || "this event"}.
                  The photographer may still be uploading photos.
                </p>
                <button
                  onClick={() => setStep("locked")}
                  className="mt-5 rounded-xl bg-white/10 hover:bg-white/15 px-4 py-2 text-xs text-white font-medium"
                >
                  Try Another Selfie
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {matchedPhotos.map((p, idx) => (
                  <div
                    key={p.assetId || idx}
                    onClick={() => setSelectedPhoto(p)}
                    className="group relative aspect-square rounded-2xl overflow-hidden bg-white/5 border border-white/10 cursor-pointer hover:border-white/30 transition-all shadow-sm"
                  >
                    <img
                      src={p.thumbUrl ?? p.previewUrl ?? p.viewUrl}
                      alt={`Matched Photo ${idx + 1}`}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      loading="lazy"
                      decoding="async"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-3">
                      <span className="text-[10px] text-white/80 font-mono">
                        {p.similarity}% Match
                      </span>
                      <a
                        href={p.viewUrl}
                        download={`event_photo_${idx + 1}.jpg`}
                        onClick={(e) => e.stopPropagation()}
                        className="p-1.5 rounded-lg bg-white/20 hover:bg-white text-white hover:text-black transition-colors"
                      >
                        <Download className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Lightbox Preview Modal */}
        {selectedPhoto && (
          <div
            onClick={() => setSelectedPhoto(null)}
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-4xl max-h-[90vh] flex flex-col items-center"
            >
              <img
                src={selectedPhoto.previewUrl ?? selectedPhoto.viewUrl}
                alt="Selected photo"
                className="max-h-[80vh] w-auto rounded-2xl object-contain shadow-2xl border border-white/10"
              />
              <div className="mt-4 flex items-center gap-3">
                <a
                  href={selectedPhoto.viewUrl}
                  download="my_event_photo_highres.jpg"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-black hover:bg-white/90 shadow-md"
                >
                  <Download className="h-4 w-4" />
                  Download Full-Resolution
                </a>
                <button
                  onClick={() => setSelectedPhoto(null)}
                  className="rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs text-white hover:bg-white/20"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </InvitationViewWrapper>
  );
}

/* ============================================================
   5. GUESTS VIEW
   ============================================================ */
export function InvitationGuests() {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const getGuests = useServerFn(getInvitationGuests);
  const addGuest = useServerFn(addInvitationGuest);
  const deleteGuest = useServerFn(deleteInvitationGuest);
  const getAccount = useServerFn(getInvitationAccount);
  const { user } = useSessionUser();

  const { data: guests, isLoading } = useQuery({
    queryKey: ["invitation-guests"],
    queryFn: () => getGuests(),
  });

  // Same key as the /invitations layout, so this reads the account it already
  // loaded instead of fetching it again.
  const { data: account } = useQuery({
    queryKey: ["invitation-account", user?.id],
    queryFn: () => getAccount({ data: user?.id }),
    enabled: !!user,
  });

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [side, setSide] = useState<"Bride" | "Groom" | "Both">("Bride");
  const [rsvpStatus, setRsvpStatus] = useState<"Pending" | "Going" | "Not Going" | "Maybe">(
    "Pending",
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleAddGuest(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await addGuest({
        data: {
          name: name.trim(),
          email: email.trim() || undefined,
          side,
          rsvpStatus,
        },
      });
      toast.success("Guest added successfully!");
      setIsAddModalOpen(false);
      setName("");
      setEmail("");
      setSide("Bride");
      setRsvpStatus("Pending");
      queryClient.invalidateQueries({ queryKey: ["invitation-guests"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to add guest");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    if (
      !(await confirm({
        title: "Remove this guest?",
        confirmLabel: "Remove",
        destructive: true,
      }))
    )
      return;
    try {
      await deleteGuest({ data: { id } });
      toast.success("Guest removed.");
      // Drop the row now; the refetch below is a server round-trip, and
      // until it lands the deleted guest would still be listed.
      queryClient.setQueryData(["invitation-guests"], (prev: unknown) =>
        Array.isArray(prev) ? prev.filter((g: { id?: string }) => g.id !== id) : prev,
      );
      queryClient.invalidateQueries({ queryKey: ["invitation-guests"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to delete guest");
    }
  }

  function handleCopyLink(guestId: string) {
    const base = window.location.origin;
    const slugVal = account?.slug || "wedding-invitation";
    const rsvpLink = `${base}/${slugVal}?g=${guestId}`;
    navigator.clipboard.writeText(rsvpLink);
    toast.success("RSVP link copied to clipboard!");
  }

  return (
    <InvitationViewWrapper activeTab="guests" title="Wedding Guests">
      <div className="mx-auto max-w-5xl space-y-6 pt-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-white">Guest List</h2>
            <p className="text-sm text-white/50 mt-1">
              Manage attendees, family members, and invitation links.
            </p>
          </div>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="rounded-xl bg-white text-black px-4 py-2 text-xs font-semibold flex items-center gap-1 hover:bg-white/90 transition shadow-lg"
          >
            <Plus className="h-4 w-4" /> Add Guest
          </button>
        </div>

        {isLoading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="h-6 w-6 animate-spin opacity-50 text-rose-400" />
          </div>
        ) : !guests || guests.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.01] p-12 text-center text-xs text-white/40">
            No guests added yet. Click "Add Guest" to build your wedding list.
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-white/[0.01] overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.03] text-white/60 font-semibold">
                  <th className="p-4">Name</th>
                  <th className="p-4">Email</th>
                  <th className="p-4">Side</th>
                  <th className="p-4">RSVP</th>
                  <th className="p-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-white/80">
                {guests.map((g: any) => (
                  <tr key={g.id} className="hover:bg-white/[0.01] transition">
                    <td className="p-4 font-medium text-white">{g.name}</td>
                    <td className="p-4 text-white/50">{g.email || "N/A"}</td>
                    <td className="p-4">
                      {g.side ?? <span className="text-white/40">Not set</span>}
                    </td>
                    <td className="p-4 capitalize">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          g.rsvp_status === "Going"
                            ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                            : g.rsvp_status === "Not Going"
                              ? "bg-rose-500/10 text-rose-300 border-rose-500/20"
                              : g.rsvp_status === "Maybe"
                                ? "bg-amber-500/10 text-amber-300 border-amber-500/20"
                                : "bg-white/5 text-white/40 border-white/10"
                        }`}
                      >
                        {g.rsvp_status}
                      </span>
                    </td>
                    <td className="p-4 text-right flex items-center justify-end gap-2">
                      <button
                        onClick={() => handleCopyLink(g.id)}
                        title="Copy Guest RSVP Link"
                        className="text-white/40 hover:text-white transition p-1"
                      >
                        <LinkIcon className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(g.id)}
                        className="text-red-400 hover:text-red-300 transition p-1"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Guest Modal */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0d0d0f]/90 p-6 shadow-2xl text-xs space-y-4"
            >
              <div className="flex justify-between items-center">
                <h3 className="text-lg font-bold text-white">Add Wedding Guest</h3>
                <button
                  onClick={() => setIsAddModalOpen(false)}
                  className="text-white/40 hover:text-white text-lg font-bold p-1"
                >
                  &times;
                </button>
              </div>

              <form onSubmit={handleAddGuest} className="space-y-4">
                <label className="block">
                  <span className="text-[11px] text-white/50">Guest Full Name *</span>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter full name"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.02] p-3 text-sm text-white/80 outline-none focus:border-rose-500/50"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] text-white/50">Email Address (Optional)</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter email address"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.02] p-3 text-sm text-white/80 outline-none focus:border-rose-500/50"
                  />
                </label>

                <div className="grid grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-[11px] text-white/50">Side Designation</span>
                    <select
                      value={side}
                      onChange={(e: any) => setSide(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.02] p-3 text-sm text-white/80 outline-none focus:border-rose-500/50"
                    >
                      <option value="Bride">Bride Side</option>
                      <option value="Groom">Groom Side</option>
                      <option value="Both">Both Sides</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[11px] text-white/50">RSVP Status</span>
                    <select
                      value={rsvpStatus}
                      onChange={(e: any) => setRsvpStatus(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.02] p-3 text-sm text-white/80 outline-none focus:border-rose-500/50"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Going">Going (Attending)</option>
                      <option value="Not Going">Not Going</option>
                      <option value="Maybe">Maybe</option>
                    </select>
                  </label>
                </div>

                <div className="pt-2 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="rounded-xl border border-white/10 px-4 py-2 hover:bg-white/5 text-white/80 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-xl bg-white text-black px-4 py-2 font-semibold hover:bg-white/90 flex items-center gap-1.5"
                  >
                    {submitting && <Loader2 className="h-3 w-3 animate-spin" />}
                    Add Guest
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </InvitationViewWrapper>
  );
}

/* ============================================================
   6. RSVP RESPONSES VIEW
   ============================================================ */
export function InvitationRsvp() {
  const getGuests = useServerFn(getInvitationGuests);
  const { data: guests, isLoading } = useQuery({
    queryKey: ["invitation-guests"],
    queryFn: () => getGuests(),
  });

  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [sideFilter, setSideFilter] = useState<string>("ALL");

  if (isLoading) {
    return (
      <InvitationViewWrapper activeTab="rsvp" title="RSVP Responses">
        <div className="flex justify-center p-12">
          <Loader2 className="h-6 w-6 animate-spin opacity-50 text-rose-400" />
        </div>
      </InvitationViewWrapper>
    );
  }

  const list = guests || [];

  // Calculate summary metrics
  const total = list.length;
  const going = list.filter((g: any) => g.rsvp_status === "Going").length;
  const declined = list.filter((g: any) => g.rsvp_status === "Not Going").length;
  const maybe = list.filter((g: any) => g.rsvp_status === "Maybe").length;
  const pending = list.filter((g: any) => g.rsvp_status === "Pending").length;

  const filtered = list.filter((g: any) => {
    const matchStatus = statusFilter === "ALL" || g.rsvp_status === statusFilter;
    const matchSide = sideFilter === "ALL" || g.side === sideFilter;
    return matchStatus && matchSide;
  });

  return (
    <InvitationViewWrapper activeTab="rsvp" title="RSVP Responses">
      <div className="mx-auto max-w-5xl space-y-6 pt-4 text-xs">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">RSVP Tracker</h2>
          <p className="text-sm text-white/50 mt-1">
            Track RSVP replies and custom details sent from guests on your digital invite website.
          </p>
        </div>

        {/* Analytics Card Grid */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.02] text-center">
            <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
              Total Invited
            </span>
            <span className="text-2xl font-bold text-white mt-1 block">{total}</span>
          </div>
          <div className="p-4 rounded-2xl border border-emerald-500/10 bg-emerald-500/[0.02] text-center">
            <span className="text-emerald-400/40 block text-[10px] uppercase font-bold tracking-wider">
              Attending
            </span>
            <span className="text-2xl font-bold text-emerald-400 mt-1 block">{going}</span>
          </div>
          <div className="p-4 rounded-2xl border border-rose-500/10 bg-rose-500/[0.02] text-center">
            <span className="text-rose-400/40 block text-[10px] uppercase font-bold tracking-wider">
              Declined
            </span>
            <span className="text-2xl font-bold text-rose-400 mt-1 block">{declined}</span>
          </div>
          <div className="p-4 rounded-2xl border border-amber-500/10 bg-amber-500/[0.02] text-center">
            <span className="text-amber-400/40 block text-[10px] uppercase font-bold tracking-wider">
              Maybe
            </span>
            <span className="text-2xl font-bold text-amber-400 mt-1 block">{maybe}</span>
          </div>
          <div className="p-4 rounded-2xl border border-white/5 bg-white/[0.01] text-center col-span-2 md:col-span-1">
            <span className="text-white/30 block text-[10px] uppercase font-bold tracking-wider">
              Awaiting Reply
            </span>
            <span className="text-2xl font-bold text-white/60 mt-1 block">{pending}</span>
          </div>
        </div>

        {/* Filter controls */}
        <div className="flex gap-4 items-center bg-white/[0.02] border border-white/10 p-3 rounded-2xl">
          <label className="flex items-center gap-2">
            <span className="text-[10px] text-white/50 uppercase font-bold">RSVP Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-[#0a0a0b] border border-white/10 rounded-lg p-1.5 text-xs text-white/80 outline-none"
            >
              <option value="ALL">All Responses</option>
              <option value="Going">Attending (Going)</option>
              <option value="Not Going">Declined (Not Going)</option>
              <option value="Maybe">Maybe</option>
              <option value="Pending">Awaiting Reply</option>
            </select>
          </label>

          <label className="flex items-center gap-2">
            <span className="text-[10px] text-white/50 uppercase font-bold">Side:</span>
            <select
              value={sideFilter}
              onChange={(e) => setSideFilter(e.target.value)}
              className="bg-[#0a0a0b] border border-white/10 rounded-lg p-1.5 text-xs text-white/80 outline-none"
            >
              <option value="ALL">All Sides</option>
              <option value="Bride">Bride Side</option>
              <option value="Groom">Groom Side</option>
              <option value="Both">Both Sides</option>
            </select>
          </label>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-white/10 p-12 text-center text-white/40 bg-white/[0.01]">
            No responses match the active filters.
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-white/[0.01] overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.03] text-white/60 font-semibold">
                  <th className="p-4">Guest</th>
                  <th className="p-4">Designation</th>
                  <th className="p-4">RSVP Response</th>
                  <th className="p-4">Meal Preference</th>
                  <th className="p-4">Guest Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-white/80">
                {filtered.map((g: any) => (
                  <tr key={g.id} className="hover:bg-white/[0.01] transition">
                    <td className="p-4">
                      <div className="font-semibold text-white">{g.name}</div>
                      {g.email && <div className="text-[10px] text-white/40 mt-0.5">{g.email}</div>}
                    </td>
                    <td className="p-4">
                      {g.side ? `${g.side} Side` : <span className="text-white/40">Not set</span>}
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          g.rsvp_status === "Going"
                            ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                            : g.rsvp_status === "Not Going"
                              ? "bg-rose-500/10 text-rose-300 border-rose-500/20"
                              : g.rsvp_status === "Maybe"
                                ? "bg-amber-500/10 text-amber-300 border-amber-500/20"
                                : "bg-white/5 text-white/40 border-white/10"
                        }`}
                      >
                        {g.rsvp_status === "Going"
                          ? "Joyfully yes"
                          : g.rsvp_status === "Not Going"
                            ? "Can't come"
                            : g.rsvp_status === "Maybe"
                              ? "Maybe"
                              : "Awaiting response"}
                      </span>
                    </td>
                    <td className="p-4">
                      {g.food_preference ? (
                        <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/70 text-[10px] uppercase font-medium">
                          {g.food_preference.replace("_", "-").toLowerCase()}
                        </span>
                      ) : (
                        <span className="text-white/20">-</span>
                      )}
                    </td>
                    <td className="p-4 text-white/60 italic max-w-xs truncate" title={g.notes}>
                      {g.notes || <span className="text-white/20">No note left</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </InvitationViewWrapper>
  );
}

/* ============================================================
   7. PUBLISH VIEW (Payment + Live publishing)
   ============================================================ */
type SlugCheck = { available: boolean; error: string | null; suggestions: string[] } | null;

const normaliseSlugInput = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-");

/** URL field with the real host in front of it, e.g. "invitation.ryzionos.com/" + input. */
function SlugField({
  value,
  onChange,
  onEnter,
}: {
  value: string;
  onChange: (v: string) => void;
  onEnter: () => void;
}) {
  const hostLabel = invitationSiteUrl("").label;
  return (
    <div className="flex min-w-0 flex-1 items-center rounded-xl border border-white/10 bg-black/40 focus-within:border-indigo-500">
      <span className="max-w-[55%] shrink-0 truncate pl-3 font-mono text-xs text-white/40 select-none">
        {hostLabel}
      </span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
        onKeyDown={(e) => e.key === "Enter" && onEnter()}
        placeholder="your-names"
        aria-label="Website address"
        className="min-w-0 flex-1 bg-transparent py-2.5 pr-3 font-mono text-xs text-white placeholder:text-white/30 focus:outline-none"
      />
    </div>
  );
}

function SlugCheckResult({
  result,
  slug,
  onPick,
  action,
}: {
  result: SlugCheck;
  slug: string;
  onPick: (s: string) => void;
  action?: React.ReactNode;
}) {
  if (!result) return null;
  if (result.available) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-300">
        <span className="flex items-center gap-1.5 font-medium">
          <CheckCircle className="h-4 w-4 text-emerald-400" /> Available:{" "}
          <strong className="font-mono text-white">{invitationSiteUrl(slug).label}</strong>
        </span>
        {action}
      </div>
    );
  }
  return (
    <div className="space-y-2 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-300">
      <div className="flex items-center gap-1.5 font-medium">
        <AlertCircle className="h-4 w-4 text-rose-400" />
        {result.error || "This URL is already taken."}
      </div>
      {result.suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {result.suggestions.map((sug) => (
            <button
              key={sug}
              type="button"
              onClick={() => onPick(sug)}
              className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-indigo-300 transition hover:bg-white/10"
            >
              {sug}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Check-and-save for one website's URL. Website 1 and (on Invitation Pro) website 2 each own one. */
function SiteUrlEditor({
  site,
  currentSlug,
  websiteName,
  onSaved,
}: {
  site: 1 | 2;
  currentSlug: string;
  websiteName: string;
  onSaved: () => void;
}) {
  const checkSlugFn = useServerFn(checkSlugAvailability);
  const updateSlugFn = useServerFn(updateInvitationSlug);
  const [slugInput, setSlugInput] = useState(currentSlug);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<SlugCheck>(null);
  const [error, setError] = useState<string | null>(null);

  async function check(target?: string) {
    const s = normaliseSlugInput(target ?? slugInput);
    if (!s) return;
    setSlugInput(s);
    setChecking(true);
    setResult(null);
    setError(null);
    try {
      const res = await checkSlugFn({ data: { slug: s, site } });
      setResult({
        available: res.available,
        error: res.error || null,
        suggestions: res.suggestions || [],
      });
    } catch (e: any) {
      setResult({
        available: false,
        error: e.message || "Couldn't check this URL.",
        suggestions: [],
      });
    } finally {
      setChecking(false);
    }
  }

  async function save() {
    const s = normaliseSlugInput(slugInput);
    if (!s) return;
    setSaving(true);
    setError(null);
    try {
      await updateSlugFn({ data: { websiteName, publicSlug: s, site } });
      setResult(null);
      toast.success(`Saved — ${invitationSiteUrl(s).label}`);
      onSaved();
    } catch (e: any) {
      setError(e.message || "Couldn't save this URL.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 pt-3">
      <div className="flex items-center gap-2">
        <SlugField value={slugInput} onChange={setSlugInput} onEnter={() => check()} />
        <button
          type="button"
          onClick={() => check()}
          disabled={checking || !slugInput.trim()}
          className="flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-500 disabled:opacity-50"
        >
          {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Check"}
        </button>
      </div>
      <SlugCheckResult
        result={result}
        slug={slugInput}
        onPick={(s) => check(s)}
        action={
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-bold text-black transition hover:bg-emerald-400"
          >
            {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : "Use this URL"}
          </button>
        }
      />
      {error && <p className="text-xs text-rose-300">{error}</p>}
    </div>
  );
}

/** Small swatch of a template's colours, for picking a design without opening the builder. */
function TemplateSwatch({ templateId }: { templateId: string }) {
  const tpl = useTemplateCatalog().find(templateId);
  const theme = tpl ? templateTheme(tpl) : undefined;
  if (!theme) return null;
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 text-[13px] font-bold"
      style={{
        background: `linear-gradient(135deg, ${theme.colors.background}, ${theme.colors.surface})`,
        color: theme.colors.primary,
        fontFamily: `'${theme.fonts.display}', serif`,
      }}
      aria-hidden
    >
      Aa
    </span>
  );
}

/**
 * Invitation Pro's second website: its own URL and its own template, edited independently of the
 * first. Seeded with the account's names, date and venue so it doesn't start blank.
 */
function CreateSecondWebsite({ account, onCreated }: { account: any; onCreated: () => void }) {
  const checkSlugFn = useServerFn(checkSlugAvailability);
  const createFn = useServerFn(createSecondaryWebsite);

  const baseSlug = (account?.public_slug || account?.slug || "") as string;
  const [slugInput, setSlugInput] = useState(baseSlug ? `${baseSlug}-2` : "");
  // Default to a different look from website 1 — that's the point of a second site.
  const { templates } = useTemplateCatalog();
  const [templateId, setTemplateId] = useState(
    () =>
      (WEBSITE_TEMPLATES.find((t) => t.id !== account?.template_id) ?? WEBSITE_TEMPLATES[0]!).id,
  );
  const [result, setResult] = useState<SlugCheck>(null);
  const [checking, setChecking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function check(target?: string) {
    const s = normaliseSlugInput(target ?? slugInput);
    if (!s) return;
    setSlugInput(s);
    setChecking(true);
    setResult(null);
    try {
      const res = await checkSlugFn({ data: { slug: s, site: 2 } });
      setResult({
        available: res.available,
        error: res.error || null,
        suggestions: res.suggestions || [],
      });
    } catch (e: any) {
      setResult({
        available: false,
        error: e.message || "Couldn't check this URL.",
        suggestions: [],
      });
    } finally {
      setChecking(false);
    }
  }

  async function create() {
    const s = normaliseSlugInput(slugInput);
    if (!s) return setError("Choose an address for your second website.");
    setCreating(true);
    setError(null);
    try {
      await createFn({ data: { slug: s, templateId } });
      toast.success("Your second website is ready to edit.");
      onCreated();
    } catch (e: any) {
      setError(e.message || "Couldn't create the second website.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-dashed border-purple-400/30 bg-purple-500/[0.04] p-5">
      <div>
        <h4 className="flex items-center gap-2 text-sm font-bold text-white">
          <Plus className="h-4 w-4 text-purple-300" /> Set up your second website
        </h4>
        <p className="mt-1 text-xs leading-relaxed text-white/50">
          Invitation Pro includes a second, separate website with its own link and its own design —
          for the other side of the family, a second function, or a different language.
        </p>
      </div>

      <div className="space-y-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
          Address
        </span>
        <div className="flex items-center gap-2">
          <SlugField value={slugInput} onChange={setSlugInput} onEnter={() => check()} />
          <button
            type="button"
            onClick={() => check()}
            disabled={checking || !slugInput.trim()}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/10 disabled:opacity-50"
          >
            {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Check"}
          </button>
        </div>
        <SlugCheckResult result={result} slug={slugInput} onPick={(s) => check(s)} />
      </div>

      <div className="space-y-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
          Design
        </span>
        <div className="grid gap-2 sm:grid-cols-2">
          {templates.map((t) => {
            const selected = t.id === templateId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTemplateId(t.id)}
                aria-pressed={selected}
                className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                  selected
                    ? "border-purple-400 bg-purple-500/10"
                    : "border-white/10 bg-white/[0.02] hover:border-white/25"
                }`}
              >
                <TemplateSwatch templateId={t.id} />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-white">{t.name}</span>
                  <span className="block text-[10px] text-white/40">
                    {t.isPremium ? "Premium" : "Standard"}
                    {t.id === account?.template_id ? " · used by website 1" : ""}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {error && <p className="text-xs text-rose-300">{error}</p>}

      <button
        type="button"
        onClick={create}
        disabled={creating || !slugInput.trim()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-purple-500 py-2.5 text-sm font-semibold text-white transition hover:bg-purple-400 disabled:opacity-50"
      >
        {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create second website"}
      </button>
    </div>
  );
}

/** One website in the "Your websites" list. */
function WebsiteCard({
  site,
  name,
  slug,
  live,
  templateId,
  urlEditor,
}: {
  site: 1 | 2;
  name: string | null;
  slug: string;
  live: boolean;
  templateId: string | null;
  urlEditor: React.ReactNode;
}) {
  const [editingUrl, setEditingUrl] = useState(false);
  const url = invitationSiteUrl(slug);
  const templateName = useTemplateCatalog().find(templateId)?.name;
  const siteQuery = site === 2 ? { site: 2 } : {};

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
              Website {site}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                live ? "bg-emerald-500/15 text-emerald-300" : "bg-yellow-500/15 text-yellow-300"
              }`}
            >
              {live ? "Live" : "Not published"}
            </span>
          </div>
          {name && <p className="mt-1 truncate text-sm font-semibold text-white">{name}</p>}
          <a
            href={url.href}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex max-w-full items-center gap-1.5 font-mono text-sm text-indigo-300 hover:underline"
          >
            <LinkIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{url.label}</span>
            <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
          </a>
          {templateName && <p className="mt-1 text-[11px] text-white/40">Design: {templateName}</p>}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          to="/invitations/builder"
          search={siteQuery as any}
          className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:bg-white/90"
        >
          Edit website <ArrowRight className="h-3.5 w-3.5" />
        </Link>
        <Link
          to="/invitations/templates"
          search={siteQuery as any}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/5"
        >
          <Palette className="h-3.5 w-3.5" /> Change design
        </Link>
        <button
          type="button"
          onClick={() => setEditingUrl((v) => !v)}
          aria-expanded={editingUrl}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/5"
        >
          <Globe className="h-3.5 w-3.5" /> {editingUrl ? "Close" : "Change address"}
        </button>
      </div>

      {editingUrl && urlEditor}
    </div>
  );
}

/**
 * A payment message a customer can act on. Raw gateway output (JSON, HTTP codes) never reaches
 * the screen — it used to show Razorpay's {"error":{"description":"Authentication failed"…}}.
 */
function paymentErrorMessage(e: unknown, fallback: string): string {
  const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  if (!msg || /[{}]|razorpay|status code|fetch failed|network/i.test(msg)) return fallback;
  return msg;
}

export function InvitationPublish() {
  const { user } = useSessionUser();
  const queryClient = useQueryClient();
  const getAccount = useServerFn(getInvitationAccount);
  const createOrder = useServerFn(createInvitationOrder);
  const verifyPayment = useServerFn(verifyInvitationPayment);
  const executePublish = useServerFn(publishInvitation);

  const { data: account, refetch } = useQuery({
    queryKey: ["invitation-account", user?.id],
    queryFn: () => getAccount({ data: user?.id }),
    enabled: !!user,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const { starter: starterPricing, premium: premiumPricing } = useLivePersonalPricing();

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["invitation-account"] });
    refetch();
  };

  async function handleCheckout(planSelected: "STANDARD" | "PREMIUM") {
    setError(null);
    setLoading(true);
    try {
      const res = await loadRazorpay();
      if (!res) {
        setLoading(false);
        return setError("Failed to load Razorpay Checkout script.");
      }

      const order = await createOrder({ data: { plan: planSelected } });
      const names = [account?.bride_name, account?.groom_name].filter(Boolean).join(" & ");

      const options = {
        key: (order as any).razorpayKeyId || "rzp_test_placeholder",
        amount: Math.round(order.amount * 100),
        currency: "INR",
        name: "Ryzion OS",
        description: planSelected === "STANDARD" ? "Invitation" : "Invitation Pro",
        order_id: order.razorpay_order_id,
        handler: async function (response: any) {
          try {
            if (!response.razorpay_payment_id || !response.razorpay_signature) {
              throw new Error("Razorpay did not return a valid payment id / signature.");
            }
            await verifyPayment({
              data: {
                orderId: order.id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              },
            });
            // Payment happens at publish, so finish the job: paying publishes the site.
            try {
              const res = await executePublish();
              setSuccess(
                res?.secondPublished
                  ? "Paid and published! Both your websites are live."
                  : "Paid and published! Your website is live.",
              );
            } catch {
              // Paying already published website 1 (verifyInvitationPayment); only a second
              // website can still be waiting, and the page shows its own Publish button.
              setSuccess("Payment received. Your website is live.");
            }
            refresh();
          } catch (e: any) {
            setError(
              paymentErrorMessage(
                e,
                "We couldn't confirm your payment yet. If you were charged, refresh this page in a few minutes. If your site still isn't live, contact support with your Razorpay payment ID.",
              ),
            );
          }
        },
        // The signed-in customer's own details — never a made-up address.
        prefill: { name: names || undefined, email: user?.email || undefined },
        theme: { color: "#EC4899" },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.open();
      setLoading(false);
    } catch (e: any) {
      setLoading(false);
      setError(paymentErrorMessage(e, "We couldn't start the payment. Please try again."));
    }
  }

  async function handlePublish() {
    setLoading(true);
    setError(null);
    try {
      const res = await executePublish();
      setSuccess(
        res?.secondPublished
          ? "Published! Both your websites are live."
          : "Published! Your website is live.",
      );
      refresh();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  const acc = account as any;
  const isPaid = acc?.payment_status === "paid";
  // Same rule guests get: a paid site is live (see isInvitationLive).
  const isPublished = isInvitationLive(acc);
  const isPro = isPaid && acc?.selected_plan === "PREMIUM";

  // The plan chosen at signup (kept as intent until they pay here), and whether the site is on a
  // Premium design — in which case only Invitation Pro can be bought (createInvitationOrder
  // enforces the same rule).
  const chosenPlan: "STANDARD" | "PREMIUM" | null =
    acc?.selected_plan === "PREMIUM" ? "PREMIUM" : acc?.selected_plan ? "STANDARD" : null;
  const { templates } = useTemplateCatalog();
  const premiumDesignInUse = usesPremiumDesign(acc, templates);
  const site1Slug = (acc?.public_slug || acc?.slug || "") as string;
  const site2Slug = (acc?.secondary_slug || "") as string;
  const site2Live = Boolean(acc?.secondary_published_at);
  // Website 2 exists but hasn't gone live yet (created after website 1 was published).
  const site2NeedsPublish = isPro && Boolean(site2Slug) && !site2Live;

  return (
    <InvitationViewWrapper activeTab="publish" title="Publish Invitation">
      <div className="mx-auto max-w-2xl space-y-6 pt-4">
        <div className="space-y-6 rounded-3xl border border-white/10 bg-white/[0.02] p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl ${isPublished ? "bg-emerald-500/10 text-emerald-400" : "bg-yellow-500/10 text-yellow-400"}`}
            >
              {isPublished ? <CheckCircle className="h-6 w-6" /> : <Rocket className="h-6 w-6" />}
            </div>
            <div>
              <h3 className="text-xl font-bold text-white">Publish</h3>
              <p className="mt-1 text-xs text-white/50">
                {isPro
                  ? "Invitation Pro — two separate websites, each with its own address and design."
                  : "Make your invitation website live for your guests."}
              </p>
            </div>
          </div>

          <div className="flex justify-between border-t border-white/5 pt-4 text-sm">
            <span className="text-white/40">Payment</span>
            <span
              className={`font-semibold uppercase tracking-wider ${isPaid ? "text-emerald-400" : "text-yellow-400"}`}
            >
              {isPaid ? (isPro ? "Paid · Invitation Pro" : "Paid · Invitation") : "Not paid"}
            </span>
          </div>

          {/* Your websites */}
          {site1Slug && (
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-white/80">
                {isPro ? "Your websites" : "Your website"}
              </h4>
              <WebsiteCard
                site={1}
                name={acc?.website_name ?? null}
                slug={site1Slug}
                live={isPublished}
                templateId={activeTemplateIdOf(
                  acc?.template_id,
                  Boolean(acc?.builder_document),
                  templates,
                )}
                urlEditor={
                  <SiteUrlEditor
                    site={1}
                    currentSlug={site1Slug}
                    websiteName={acc?.website_name || "Invitation"}
                    onSaved={refresh}
                  />
                }
              />
              {isPro &&
                (site2Slug ? (
                  <WebsiteCard
                    site={2}
                    name={acc?.secondary_website_name ?? null}
                    slug={site2Slug}
                    live={isPublished && site2Live}
                    templateId={activeTemplateIdOf(
                      acc?.secondary_template_id,
                      Boolean(acc?.secondary_builder_document),
                      templates,
                    )}
                    urlEditor={
                      <SiteUrlEditor
                        site={2}
                        currentSlug={site2Slug}
                        websiteName={acc?.secondary_website_name || "Invitation"}
                        onSaved={refresh}
                      />
                    }
                  />
                ) : (
                  <CreateSecondWebsite account={acc} onCreated={refresh} />
                ))}
            </div>
          )}

          {!isPaid ? (
            <div className="space-y-4 border-t border-white/5 pt-6">
              <h4 className="text-sm font-semibold text-white/80">Pay once to publish</h4>
              <p className="-mt-2 text-xs text-white/45">
                One-time payment. Your website goes live as soon as it's paid.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => handleCheckout("STANDARD")}
                  disabled={loading || premiumDesignInUse}
                  title={
                    premiumDesignInUse
                      ? "Your website uses a Premium design, which comes with Invitation Pro."
                      : undefined
                  }
                  className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-white/[0.01] p-5 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    chosenPlan === "STANDARD"
                      ? "border-rose-400/60 ring-1 ring-rose-400/30"
                      : "border-white/10 hover:border-rose-400/50 hover:bg-white/[0.03]"
                  }`}
                >
                  {chosenPlan === "STANDARD" && (
                    <div className="absolute right-3 top-3">
                      <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white shadow-sm">
                        Your plan
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="block text-xs font-extrabold uppercase tracking-wider text-white/60">
                      Invitation
                    </span>
                    <span className="mt-1.5 block text-2xl font-bold text-white">
                      {starterPricing.discountAmount > 0 && (
                        <span className="mr-2 text-sm font-normal text-white/30 line-through">
                          ₹{starterPricing.originalPrice}
                        </span>
                      )}
                      ₹{starterPricing.finalPrice}{" "}
                      <span className="text-xs font-normal text-white/40">one-time</span>
                    </span>
                    <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-white/60">
                      {[
                        "1 invitation website",
                        "Your own web address",
                        "Standard designs",
                        "RSVP collection",
                      ].map((f) => (
                        <li key={f} className="flex items-center gap-1.5">
                          <Check className="h-3.5 w-3.5 shrink-0 text-rose-400" /> {f}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <span className="mt-5 block text-xs font-bold text-rose-400 transition-transform group-hover:translate-x-1">
                    {premiumDesignInUse
                      ? "Needs a Standard design"
                      : `Pay ₹${starterPricing.finalPrice} & publish →`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCheckout("PREMIUM")}
                  disabled={loading}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-purple-500/40 bg-purple-950/10 p-5 text-left ring-1 ring-purple-500/20 transition hover:border-purple-400 hover:bg-purple-950/20"
                >
                  <div className="absolute right-3 top-3">
                    <span className="rounded-full bg-purple-500 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white shadow-sm">
                      {chosenPlan === "PREMIUM" ? "Your plan" : "Recommended"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-xs font-extrabold uppercase tracking-wider text-purple-300">
                      Invitation Pro
                    </span>
                    <span className="mt-1.5 block text-2xl font-bold text-white">
                      {premiumPricing.discountAmount > 0 && (
                        <span className="mr-2 text-sm font-normal text-white/30 line-through">
                          ₹{premiumPricing.originalPrice}
                        </span>
                      )}
                      ₹{premiumPricing.finalPrice}{" "}
                      <span className="text-xs font-normal text-white/40">one-time</span>
                    </span>
                    <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-white/70">
                      {[
                        "Everything in Invitation",
                        "2 separate websites",
                        "Own address & design for each",
                        "Premium designs",
                      ].map((f) => (
                        <li key={f} className="flex items-center gap-1.5">
                          <Check className="h-3.5 w-3.5 shrink-0 text-purple-400" /> {f}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <span className="mt-5 block text-xs font-bold text-purple-300 transition-transform group-hover:translate-x-1">
                    Pay ₹{premiumPricing.finalPrice} & publish →
                  </span>
                </button>
              </div>
              {premiumDesignInUse && (
                <p className="text-[11px] leading-relaxed text-white/45">
                  Your website uses a Premium design, so it publishes with Invitation Pro. To
                  publish with Invitation instead,{" "}
                  <Link to="/invitations/templates" className="text-indigo-300 hover:underline">
                    switch to a Standard design
                  </Link>{" "}
                  first.
                </p>
              )}
            </div>
          ) : !isPublished || site2NeedsPublish ? (
            <button
              onClick={handlePublish}
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90 disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : !isPublished ? (
                isPro && site2Slug ? (
                  "Publish both websites"
                ) : (
                  "Publish website"
                )
              ) : (
                "Publish your second website"
              )}
            </button>
          ) : (
            <Link
              to="/invitations"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 py-2.5 text-sm font-medium text-white transition hover:bg-white/5"
            >
              Go to Dashboard
            </Link>
          )}

          {/* Right under the Pay / Publish buttons, where the customer is looking. These used to
              sit at the top of the card, out of sight after clicking Pay. */}
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300"
            >
              {error}
            </div>
          )}
          {success && (
            <div
              role="status"
              className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-[12px] text-emerald-200"
            >
              {success}
            </div>
          )}
        </div>
      </div>
    </InvitationViewWrapper>
  );
}

/* ============================================================
   8. BILLING VIEW
   ============================================================ */
export function InvitationBilling() {
  const { user } = useSessionUser();
  const getOrders = useServerFn(getInvitationOrders);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);

  const { data: orders, isLoading } = useQuery({
    queryKey: ["invitation-orders"],
    queryFn: () => getOrders(),
  });

  return (
    <InvitationViewWrapper activeTab="billing" title="Billing & Invoices">
      <div className="mx-auto max-w-5xl space-y-6 pt-4">
        <div className="flex justify-between items-start flex-wrap gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Billing Settings</h2>
            <p className="text-sm text-white/50 mt-1">
              Review wedding website plans, invoices, and payments.
            </p>
          </div>
          <button
            onClick={() => setIsPayModalOpen(true)}
            className="h-9 rounded-lg border border-white/10 hover:bg-white/5 text-white/80 text-xs px-4 flex items-center gap-1.5 transition"
          >
            <Wallet className="h-4 w-4" /> View Payment Schedule
          </button>
        </div>

        <PaymentModal
          isOpen={isPayModalOpen}
          onClose={() => setIsPayModalOpen(false)}
          clientId={user?.id}
          readOnly={true}
        />

        {isLoading ? (
          <div className="flex justify-center p-8">
            <Loader2 className="h-6 w-6 animate-spin opacity-50 text-rose-400" />
          </div>
        ) : !orders || orders.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.01] overflow-hidden p-6 text-center text-xs text-white/40">
            No billing history found. Purchase a plan to publish your page.
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-white/[0.01] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-white/80">
                <thead className="bg-white/5 text-xs text-white/40 uppercase font-semibold">
                  <tr>
                    <th className="px-6 py-4">Plan Name</th>
                    <th className="px-6 py-4">Amount</th>
                    <th className="px-6 py-4">Transaction ID</th>
                    <th className="px-6 py-4">Date</th>
                    <th className="px-6 py-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {orders.map((o: any) => (
                    <tr key={o.id} className="hover:bg-white/[0.02] transition">
                      <td className="px-6 py-4 font-medium text-white capitalize">{o.plan} Plan</td>
                      <td className="px-6 py-4">₹{o.amount}</td>
                      <td className="px-6 py-4 font-mono text-xs text-white/50">
                        {o.razorpay_payment_id || o.razorpay_order_id || o.id}
                      </td>
                      <td className="px-6 py-4 text-white/50">
                        {o.paid_at
                          ? new Date(o.paid_at).toLocaleDateString()
                          : new Date(o.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            o.payment_status === "paid"
                              ? "bg-emerald-500/10 text-emerald-400"
                              : o.payment_status === "failed"
                                ? "bg-red-500/10 text-red-400"
                                : "bg-yellow-500/10 text-yellow-400"
                          }`}
                        >
                          {o.payment_status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </InvitationViewWrapper>
  );
}

/* ============================================================
   9. PROFILE VIEW
   ============================================================ */
export function InvitationProfile() {
  const queryClient = useQueryClient();
  const getAccount = useServerFn(getInvitationAccount);
  const updateAccount = useServerFn(updateInvitationAccount);

  const { data: account, refetch } = useQuery({
    queryKey: ["invitation-account"],
    queryFn: () => getAccount(),
  });

  const [brideName, setBrideName] = useState("");
  const [groomName, setGroomName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [slug, setSlug] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (account) {
      setBrideName(account.bride_name);
      setGroomName(account.groom_name);
      setEventDate(account.event_date);
      setSlug(account.slug);
    }
  }, [account]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!brideName || !groomName || !eventDate || !slug) {
      return setError("All fields are required");
    }

    setLoading(true);
    try {
      await updateAccount({
        data: {
          brideName,
          groomName,
          eventDate,
          slug,
        },
      });
      setSuccess("Profile settings updated successfully!");
      queryClient.invalidateQueries({ queryKey: ["invitation-account"] });
      refetch();
    } catch (err: any) {
      setError(err?.message || "Failed to update profile settings");
    } finally {
      setLoading(false);
    }
  }

  return (
    <InvitationViewWrapper activeTab="profile" title="Wedding Profile">
      <div className="mx-auto max-w-xl space-y-6 pt-4">
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl border border-white/10 bg-white/[0.03] p-8 space-y-4"
        >
          <h3 className="text-xl font-bold text-white">Edit Wedding Details</h3>

          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="text-[11px] text-white/50">Bride's Name</span>
              <input
                value={brideName}
                onChange={(e) => setBrideName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.02] p-3 text-sm text-white/80 outline-none focus:border-rose-500/50"
              />
            </label>
            <label className="block">
              <span className="text-[11px] text-white/50">Groom's Name</span>
              <input
                value={groomName}
                onChange={(e) => setGroomName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.02] p-3 text-sm text-white/80 outline-none focus:border-rose-500/50"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-[11px] text-white/50">Wedding Event Date</span>
            <input
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.02] p-3 text-sm text-white/80 outline-none focus:border-rose-500/50 [color-scheme:dark]"
            />
          </label>

          <label className="block">
            <span className="text-[11px] text-white/50">Wedding Website URL</span>
            <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-rose-500/50">
              <span className="text-xs text-white/30 font-medium">ryzionos.com/i/</span>
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, ""))}
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
              />
            </div>
          </label>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-[12px] text-emerald-200">
              {success}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save Profile Settings"}
          </button>
        </form>
      </div>
    </InvitationViewWrapper>
  );
}
