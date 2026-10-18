import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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
} from "@/lib/invitation.functions";
import {
  WEBSITE_TEMPLATES,
  THEME_PRESETS,
  instantiateTemplate,
  applyTemplateToDocument,
  createDocumentForAccount,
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
          <span
            className={`mx-3 font-serif font-light text-2xl ${isRoyal ? "text-[#D4AF37]" : isFloral ? "text-[#E68A9E]" : "text-[#8C8275]"}`}
          >
            &
          </span>
          {groomName || "Groom"}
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
                {account?.bride_name || "Bride"} & {account?.groom_name || "Groom"}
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
                className={`inline-block h-2 w-2 rounded-full ${(account as any)?.status === "published" ? "bg-emerald-400" : "bg-yellow-400"}`}
              />
              <span className="text-lg font-semibold capitalize">
                {(account as any)?.status || "Draft"}
              </span>
            </div>
            {(account as any)?.status === "published" && (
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

  const { data: account, refetch } = useQuery({
    queryKey: ["invitation-account", user?.id],
    queryFn: () => getAccount({ data: user?.id }),
    enabled: !!user,
  });

  const [savingId, setSavingId] = useState<string | null>(null);
  const activeTemplateId = (account as any)?.template_id || "classic";

  useEffect(() => {
    const fontFamilies = [
      "Playfair+Display:wght@400;600;700",
      "Cormorant+Garamond:wght@400;600;700",
      "Marcellus:wght@400",
      "Amita:wght@400;700",
      "DM+Serif+Display:ital@0;1",
      "Cinzel:wght@400;700",
    ];
    const id = "marketplace-fonts-loader";
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href = `https://fonts.googleapis.com/css2?family=${fontFamilies.join("&family=")}&display=swap`;
      document.head.appendChild(link);
    }
  }, []);

  async function handleUseTemplate(templateId: string) {
    setSavingId(templateId);
    try {
      const tpl = WEBSITE_TEMPLATES.find((t) => t.id === templateId);
      if (tpl) {
        const currentDoc = (account as any)?.builder_document || createDocumentForAccount(account);
        const doc = applyTemplateToDocument(currentDoc, tpl, account);
        await updateBuilder({ data: { doc, invitationId: account?.id } });
      }
      await selectTemplate({ data: { templateId } });
      queryClient.invalidateQueries({ queryKey: ["invitation-account"] });
      await refetch();
      navigate({ to: "/invitations/builder" });
    } catch (e: any) {
      toast.error(e.message || "Failed to apply template");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <InvitationViewWrapper activeTab="templates" title="Template Designs">
      <div className="mx-auto max-w-5xl space-y-6 pt-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              Template Marketplace
            </h2>
            <p className="text-sm text-white/50 mt-1">
              Choose a premium wedding design layout. Click to preview inside the builder or apply
              instantly.
            </p>
          </div>
          <Link
            to="/invitations/builder"
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold hover:bg-white/10 text-white"
          >
            Open Website Builder
          </Link>
        </div>

        {/* Font loader for marketplace template display fonts */}
        <div className="grid gap-6 md:grid-cols-3">
          {WEBSITE_TEMPLATES.map((t) => {
            const active = activeTemplateId === t.id;
            const theme = THEME_PRESETS[t.themePreset];

            const mockup = {
              "tpl-royal-wedding": {
                couple: "Asha & Rohan",
                motif: "✨ 👑 ✨",
                tagline: "Together with their families",
                date: "DECEMBER 18, 2026",
                venue: "The Leela Palace · Bengaluru",
                decorBorder: "border-amber-500/40",
              },
              "tpl-minimal-wedding": {
                couple: "Asha & Rohan",
                motif: "🌿 🤍 🌿",
                tagline: "Join us to celebrate our wedding",
                date: "OCTOBER 24, 2026",
                venue: "Taj West End · Bengaluru",
                decorBorder: "border-stone-400/40",
              },
              "tpl-south-indian": {
                couple: "Vidya & Praveen",
                motif: "🌺 🪔 🌺",
                tagline: "Kalyana Mahotsavam",
                date: "NOVEMBER 12, 2026",
                venue: "Grand Chola Palace · Chennai",
                decorBorder: "border-[#b5451b]/40",
              },
              "tpl-nikah": {
                couple: "Amina & Tariq",
                motif: "🌙 ✨ 🌙",
                tagline: "Bismillah hir Rahman nir Rahim",
                date: "JANUARY 15, 2027",
                venue: "Royal Convention Center · Hyderabad",
                decorBorder: "border-[#c8a951]/40",
              },
              "tpl-church": {
                couple: "Clara & Ethan",
                motif: "🕊️ ✝️ 🕊️",
                tagline: "Love is patient, love is kind",
                date: "FEBRUARY 14, 2027",
                venue: "St. Patrick Cathedral · Goa",
                decorBorder: "border-[#7688b5]/40",
              },
              "tpl-engagement": {
                couple: "Meera & Vikram",
                motif: "💍 ✨ 💍",
                tagline: "We decided on Forever",
                date: "NOVEMBER 28, 2026",
                venue: "JW Marriott Resort · Mumbai",
                decorBorder: "border-[#e0635f]/40",
              },
            }[t.id] || {
              couple: "Couple & Partner",
              motif: "✨",
              tagline: "Save the date",
              date: "DECEMBER 2026",
              venue: "Venue City",
              decorBorder: "border-white/20",
            };

            return (
              <div
                key={t.id}
                className={`group relative rounded-3xl border overflow-hidden transition-all duration-300 bg-[#0f172a]/90 backdrop-blur-md flex flex-col justify-between ${
                  active
                    ? "border-emerald-500 ring-2 ring-emerald-500/30 shadow-xl shadow-emerald-500/10"
                    : "border-white/10 hover:border-white/25 hover:shadow-2xl hover:shadow-indigo-500/10"
                }`}
              >
                {/* Visual Card Header Preview Canvas */}
                <div
                  className="relative h-[210px] w-full p-3.5 flex flex-col justify-between overflow-hidden transition-transform duration-500 group-hover:scale-[1.02]"
                  style={{
                    background: theme
                      ? `linear-gradient(135deg, ${theme.colors.background}, ${theme.colors.surface})`
                      : "#1e293b",
                    color: theme?.colors.text || "#ffffff",
                  }}
                >
                  {/* Subtle Background Glow Accent */}
                  <div
                    className="absolute inset-0 opacity-25 pointer-events-none"
                    style={{
                      background: theme
                        ? `radial-gradient(circle at 50% 30%, ${theme.colors.primary}, transparent 70%)`
                        : undefined,
                    }}
                  />

                  {/* Inner Decorative Invitation Frame */}
                  <div
                    className={`relative z-10 h-full w-full rounded-2xl border p-3 flex flex-col justify-between items-center text-center shadow-inner ${mockup.decorBorder}`}
                    style={{
                      backgroundColor: theme?.colors.surface
                        ? `${theme.colors.surface}aa`
                        : "rgba(255,255,255,0.05)",
                      backdropFilter: "blur(4px)",
                    }}
                  >
                    {/* Top Badges: Event Type + Premium Tag */}
                    <div className="w-full flex items-center justify-between z-20">
                      <span className="text-[9px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-black/40 text-white/80 border border-white/10">
                        {t.eventType.replace(/_/g, " ")}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {active && (
                          <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500 text-white flex items-center gap-1 shadow-sm">
                            <CheckCircle className="h-3 w-3" /> ACTIVE
                          </span>
                        )}
                        <span
                          className={`text-[9px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full shadow-sm ${
                            t.isPremium
                              ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white"
                              : "bg-white/20 text-white backdrop-blur-md"
                          }`}
                        >
                          {t.isPremium ? "PREMIUM" : "STANDARD"}
                        </span>
                      </div>
                    </div>

                    {/* Middle Invitation Content Preview */}
                    <div className="my-auto space-y-1 z-10 text-center">
                      <div className="text-xs tracking-wider opacity-80 select-none">
                        {mockup.motif}
                      </div>
                      <div className="text-[9px] uppercase tracking-widest opacity-60 font-medium">
                        {mockup.tagline}
                      </div>
                      <h3
                        className="text-xl font-bold tracking-wide transition-transform group-hover:scale-105"
                        style={{
                          fontFamily: theme?.fonts.display || "serif",
                          color: theme?.colors.primary || "#ffffff",
                        }}
                      >
                        {mockup.couple}
                      </h3>
                      <div
                        className="text-[9px] font-semibold tracking-widest opacity-75 uppercase"
                        style={{ color: theme?.colors.accent || theme?.colors.text }}
                      >
                        {mockup.date}
                      </div>
                    </div>

                    {/* Bottom Venue Snippet & RSVP Button Mockup */}
                    <div className="w-full flex items-center justify-between pt-1 border-t border-current/10 text-[9px] opacity-75 z-10">
                      <span className="truncate max-w-[65%] font-medium">{mockup.venue}</span>
                      <span
                        className="px-2 py-0.5 text-[8px] font-bold uppercase tracking-wider shadow-sm"
                        style={{
                          backgroundColor: theme?.colors.primary || "#6366f1",
                          color: "#ffffff",
                          borderRadius:
                            theme?.buttonStyle === "pill"
                              ? "9999px"
                              : theme?.buttonStyle === "sharp"
                                ? "0px"
                                : "6px",
                        }}
                      >
                        RSVP
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bottom Details & Action Controls */}
                <div className="p-5 space-y-4 relative z-10 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <h4 className="text-base font-bold text-white group-hover:text-amber-300 transition-colors">
                        {t.name}
                      </h4>
                      <span className="text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/60">
                        {t.sectionTypes.length} Sections
                      </span>
                    </div>
                    <p className="text-xs text-white/50 mt-1.5 leading-relaxed">
                      Featuring{" "}
                      <span className="text-white/80 font-medium">
                        {theme?.fonts.display || "Serif"}
                      </span>{" "}
                      display typography with custom theme styling.
                    </p>
                  </div>

                  <div className="space-y-2 pt-2">
                    <Link
                      to="/invitations/builder"
                      search={{ previewTemplate: t.id }}
                      className="w-full text-center rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 py-2.5 text-xs font-semibold text-white transition flex items-center justify-center gap-1.5"
                    >
                      <Globe className="h-3.5 w-3.5 text-indigo-400" /> Preview in Builder
                    </Link>

                    <button
                      type="button"
                      disabled={active || savingId !== null}
                      onClick={() => handleUseTemplate(t.id)}
                      className={`w-full rounded-xl py-2.5 text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                        active
                          ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 cursor-default"
                          : "bg-rose-500 hover:bg-rose-600 text-white shadow-lg shadow-rose-500/20 disabled:opacity-50"
                      }`}
                    >
                      {savingId === t.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : active ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Current Template
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5" /> Use This Template
                        </>
                      )}
                    </button>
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

  return <BuilderApp invitationId={account.id} />;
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

  const { data: guests, isLoading } = useQuery({
    queryKey: ["invitation-guests"],
    queryFn: () => getGuests(),
  });

  const { data: account } = useQuery({
    queryKey: ["invitation-account"],
    queryFn: () => getAccount(),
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
                    <td className="p-4">{g.side}</td>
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
                    <td className="p-4">{g.side} Side</td>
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
export function InvitationPublish() {
  const { user } = useSessionUser();
  const queryClient = useQueryClient();
  const getAccount = useServerFn(getInvitationAccount);
  const createOrder = useServerFn(createInvitationOrder);
  const verifyPayment = useServerFn(verifyInvitationPayment);
  const executePublish = useServerFn(publishInvitation);
  const checkSlugFn = useServerFn(checkSlugAvailability);
  const updateSlugFn = useServerFn(updateInvitationSlug);

  const { data: account, refetch } = useQuery({
    queryKey: ["invitation-account", user?.id],
    queryFn: () => getAccount({ data: user?.id }),
    enabled: !!user,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // URL Availability Checker State
  const initialSlug = (account as any)?.public_slug || account?.slug || "";
  const [slugInput, setSlugInput] = useState(initialSlug);
  const [checkingSlug, setCheckingSlug] = useState(false);
  const [savingSlug, setSavingSlug] = useState(false);
  const [slugResult, setSlugResult] = useState<{
    available: boolean;
    error: string | null;
    suggestions: string[];
  } | null>(null);

  useEffect(() => {
    if (account && !slugInput) {
      setSlugInput((account as any)?.public_slug || account?.slug || "");
    }
  }, [account]);

  const { starter: starterPricing, premium: premiumPricing } = useLivePersonalPricing();

  async function handleCheckSlug(targetSlug?: string) {
    const slugToCheck = (targetSlug || slugInput)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-");
    if (!slugToCheck) return;
    setSlugInput(slugToCheck);
    setCheckingSlug(true);
    setSlugResult(null);
    try {
      const res = await checkSlugFn({ data: { slug: slugToCheck } });
      setSlugResult({
        available: res.available,
        error: res.error || null,
        suggestions: res.suggestions || [],
      });
    } catch (e: any) {
      setSlugResult({
        available: false,
        error: e.message || "Failed to check availability",
        suggestions: [],
      });
    } finally {
      setCheckingSlug(false);
    }
  }

  async function handleSaveSlug() {
    const clean = slugInput
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-");
    if (!clean) return;
    setSavingSlug(true);
    setError(null);
    try {
      await updateSlugFn({
        data: {
          websiteName: (account as any)?.website_name || "Wedding Invitation",
          publicSlug: clean,
        },
      });
      setSuccess(`Website URL successfully updated to: ryzionos.com/${clean}`);
      setSlugResult(null);
      refetch();
    } catch (e: any) {
      setError(e.message || "Failed to update URL");
    } finally {
      setSavingSlug(false);
    }
  }

  async function handleCheckout(planSelected: "STANDARD" | "PREMIUM") {
    setError(null);
    setLoading(true);
    try {
      const res = await loadRazorpay();
      if (!res) {
        setLoading(false);
        return setError("Failed to load Razorpay Checkout script.");
      }

      // Create Order on Server
      const order = await createOrder({ data: { plan: planSelected } });

      const options = {
        key: (order as any).razorpayKeyId || "rzp_test_placeholder",
        amount: Math.round(order.amount * 100),
        currency: "INR",
        name: "Ryzion OS",
        description: `Wedding Website - ${planSelected === "STANDARD" ? "Invitation" : "Invitation Pro"} Plan`,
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
            setSuccess("Payment successful! You can now publish your wedding website.");
            queryClient.invalidateQueries({ queryKey: ["invitation-account"] });
            refetch();
          } catch (e: any) {
            setError(e.message || "Payment verification failed.");
          }
        },
        prefill: {
          name: `${account?.bride_name || "Bride"} & ${account?.groom_name || "Groom"}`,
          email: "couple@example.com",
        },
        theme: {
          color: "#EC4899",
        },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.open();
      setLoading(false);
    } catch (e: any) {
      setLoading(false);
      setError(e.message || "Checkout failed");
    }
  }

  async function handlePublish() {
    setLoading(true);
    setError(null);
    try {
      await executePublish();
      setSuccess("Wedding website published successfully!");
      refetch();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  const isPaid = (account as any)?.payment_status === "paid";
  const isPublished = (account as any)?.status === "published";

  // Invitation Pro delivers two separate sites (bride + groom). Their slugs are written into
  // builder_document on publish (publishInvitation); read them here so the live URLs are shown as
  // real, clickable links rather than a cosmetic preview. `premiumNeedsActivation` covers accounts
  // published before dual sites existed — the slugs are missing, so we offer a one-click backfill
  // (re-running publish regenerates them without another payment).
  const isPremium = (account as any)?.selected_plan === "PREMIUM";
  const mainSlug = ((account as any)?.public_slug || account?.slug || "") as string;
  const brideSlug = (account as any)?.builder_document?.bride_slug as string | undefined;
  const groomSlug = (account as any)?.builder_document?.groom_slug as string | undefined;
  const premiumNeedsActivation = isPremium && isPublished && (!brideSlug || !groomSlug);

  return (
    <InvitationViewWrapper activeTab="publish" title="Publish Invitation">
      <div className="mx-auto max-w-2xl space-y-6 pt-4">
        <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div
              className={`h-12 w-12 rounded-2xl flex items-center justify-center ${isPublished ? "bg-emerald-500/10 text-emerald-400" : "bg-yellow-500/10 text-yellow-400"}`}
            >
              {isPublished ? <CheckCircle className="h-6 w-6" /> : <Rocket className="h-6 w-6" />}
            </div>
            <div>
              <h3 className="text-xl font-bold text-white">Publish Website</h3>
              <p className="text-xs text-white/50 mt-1">
                Make your wedding invitation website live to the public.
              </p>
            </div>
          </div>

          <div className="border-t border-white/5 pt-4 space-y-4">
            <div className="flex justify-between text-sm">
              <span className="text-white/40">Current Status:</span>
              <span className="font-semibold uppercase tracking-wider text-white capitalize">
                {(account as any)?.status}
              </span>
            </div>

            <div className="flex justify-between text-sm">
              <span className="text-white/40">Payment Status:</span>
              <span
                className={`font-semibold uppercase tracking-wider capitalize ${isPaid ? "text-emerald-400" : "text-yellow-400"}`}
              >
                {(account as any)?.payment_status}
              </span>
            </div>

            {isPublished && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4 text-xs text-emerald-300 space-y-2">
                <span>
                  {isPremium
                    ? "Your wedding websites are live! Share these links:"
                    : "Your wedding website is live! Share your unique URL link:"}
                </span>
                <a
                  href={`/${mainSlug}`}
                  target="_blank"
                  className="block font-bold hover:underline flex items-center gap-1 mt-1 text-white"
                >
                  <LinkIcon className="h-4 w-4" /> ryzionos.com/{mainSlug}
                  {isPremium && <span className="font-normal text-emerald-300/70">· Combined</span>}
                </a>

                {isPremium && brideSlug && (
                  <a
                    href={`/${brideSlug}`}
                    target="_blank"
                    className="block font-bold hover:underline flex items-center gap-1 text-white"
                  >
                    <LinkIcon className="h-4 w-4" /> ryzionos.com/{brideSlug}
                    <span className="font-normal text-emerald-300/70">· Bride</span>
                  </a>
                )}
                {isPremium && groomSlug && (
                  <a
                    href={`/${groomSlug}`}
                    target="_blank"
                    className="block font-bold hover:underline flex items-center gap-1 text-white"
                  >
                    <LinkIcon className="h-4 w-4" /> ryzionos.com/{groomSlug}
                    <span className="font-normal text-emerald-300/70">· Groom</span>
                  </a>
                )}

                {premiumNeedsActivation && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-emerald-500/20 pt-2 text-emerald-200/80">
                    <span>Your separate bride &amp; groom sites aren&apos;t set up yet.</span>
                    <button
                      type="button"
                      onClick={handlePublish}
                      disabled={loading}
                      className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-black transition hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {loading ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        "Activate separate sites"
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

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

          {/* URL Availability Checker Component */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <Globe className="h-4 w-4 text-indigo-400" /> Check Website URL Availability
                </h4>
                <p className="text-xs text-white/50 mt-0.5">
                  Verify and reserve your custom web address for Invitation & Invitation Pro.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-white/40 select-none">
                  ryzionos.com/
                </span>
                <input
                  type="text"
                  value={slugInput}
                  onChange={(e) =>
                    setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))
                  }
                  placeholder="your-wedding-name"
                  className="w-full rounded-xl border border-white/10 bg-black/40 pl-28 pr-3 py-2.5 text-xs text-white placeholder:text-white/30 focus:border-indigo-500 focus:outline-none font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => handleCheckSlug()}
                disabled={checkingSlug || !slugInput.trim()}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2.5 text-xs font-bold text-white transition flex items-center gap-1.5 shrink-0"
              >
                {checkingSlug ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Check"}
              </button>
            </div>

            {/* Check Results Feedback */}
            {slugResult && (
              <div className="space-y-2 pt-1">
                {slugResult.available ? (
                  <div className="flex items-center justify-between rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3 text-xs text-emerald-300">
                    <span className="flex items-center gap-1.5 font-medium">
                      <CheckCircle className="h-4 w-4 text-emerald-400" />
                      URL is available:{" "}
                      <strong className="font-mono text-white">ryzionos.com/{slugInput}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={handleSaveSlug}
                      disabled={savingSlug}
                      className="rounded-lg bg-emerald-500 text-black font-bold px-3 py-1 text-[11px] hover:bg-emerald-400 transition"
                    >
                      {savingSlug ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        "Save & Lock URL"
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-300">
                    <div className="flex items-center gap-1.5 font-medium">
                      <AlertCircle className="h-4 w-4 text-rose-400" />
                      {slugResult.error || "This URL is already taken."}
                    </div>
                    {slugResult.suggestions && slugResult.suggestions.length > 0 && (
                      <div className="pt-1">
                        <span className="text-[11px] text-white/50 block mb-1">
                          Available Suggestions:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {slugResult.suggestions.map((sug) => (
                            <button
                              key={sug}
                              type="button"
                              onClick={() => handleCheckSlug(sug)}
                              className="rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-2.5 py-1 text-[11px] font-mono text-indigo-300 transition"
                            >
                              {sug}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Invitation Pro: the two separate sites. Shown only for Pro, and only the REAL saved
                slugs (set on publish) — never a cosmetic bride-<input> preview that doesn't resolve. */}
            {isPremium && (brideSlug || groomSlug) && (
              <div className="pt-2 border-t border-white/5 text-[11px] text-white/50 flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  <strong className="text-white/70 font-semibold">Your Invitation Pro sites:</strong>
                </span>
                {brideSlug && (
                  <a href={`/${brideSlug}`} target="_blank" className="font-mono text-indigo-300 hover:underline">
                    ryzionos.com/{brideSlug}
                  </a>
                )}
                {groomSlug && (
                  <a href={`/${groomSlug}`} target="_blank" className="font-mono text-indigo-300 hover:underline">
                    ryzionos.com/{groomSlug}
                  </a>
                )}
              </div>
            )}
            {isPremium && !isPublished && (
              <div className="pt-2 border-t border-white/5 text-[11px] text-white/50">
                Your separate <span className="text-white/70">bride</span> and{" "}
                <span className="text-white/70">groom</span> websites are created automatically when
                you publish.
              </div>
            )}
          </div>

          {!isPaid ? (
            <div className="space-y-4 border-t border-white/5 pt-6">
              <h4 className="text-sm font-semibold text-white/80">Choose Plan & Unlock Website:</h4>
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Invitation (Standard) Plan */}
                <button
                  type="button"
                  onClick={() => handleCheckout("STANDARD")}
                  disabled={loading}
                  className="rounded-2xl border border-white/10 hover:border-rose-400/50 bg-white/[0.01] p-5 text-left hover:bg-white/[0.03] transition flex flex-col justify-between group relative overflow-hidden"
                >
                  <div>
                    <span className="text-xs font-extrabold text-white/60 uppercase tracking-wider block">
                      Invitation
                    </span>
                    <span className="text-2xl font-bold text-white mt-1.5 block">
                      {starterPricing.discountAmount > 0 && (
                        <span className="text-sm font-normal text-white/30 line-through mr-2">
                          ₹{starterPricing.originalPrice}
                        </span>
                      )}
                      ₹{starterPricing.finalPrice}{" "}
                      <span className="text-xs font-normal text-white/40">/ event website</span>
                    </span>
                    <ul className="text-xs text-white/60 mt-3 space-y-1.5 leading-relaxed">
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-rose-400 shrink-0" /> 1 Event Invitation
                        Website
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-rose-400 shrink-0" /> Single Site (Bride
                        OR Groom)
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-rose-400 shrink-0" /> Basic Theme Preset
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-rose-400 shrink-0" /> Digital RSVP
                        Collection
                      </li>
                    </ul>
                  </div>
                  <span className="text-xs text-rose-400 font-bold mt-5 block group-hover:translate-x-1 transition-transform">
                    Create Invitation →
                  </span>
                </button>

                {/* Invitation Pro (Premium) Plan */}
                <button
                  type="button"
                  onClick={() => handleCheckout("PREMIUM")}
                  disabled={loading}
                  className="rounded-2xl border border-purple-500/40 hover:border-purple-400 bg-purple-950/10 p-5 text-left hover:bg-purple-950/20 transition flex flex-col justify-between group relative overflow-hidden ring-1 ring-purple-500/20"
                >
                  <div className="absolute top-3 right-3">
                    <span className="text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-500 text-white shadow-sm">
                      RECOMMENDED
                    </span>
                  </div>

                  <div>
                    <span className="text-xs font-extrabold text-purple-300 uppercase tracking-wider block">
                      Invitation Pro
                    </span>
                    <span className="text-2xl font-bold text-white mt-1.5 block">
                      {premiumPricing.discountAmount > 0 && (
                        <span className="text-sm font-normal text-white/30 line-through mr-2">
                          ₹{premiumPricing.originalPrice}
                        </span>
                      )}
                      ₹{premiumPricing.finalPrice}{" "}
                      <span className="text-xs font-normal text-white/40">/ event website</span>
                    </span>
                    <ul className="text-xs text-white/70 mt-3 space-y-1.5 leading-relaxed">
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-purple-400 shrink-0" /> Everything in
                        Invitation
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-purple-400 shrink-0" /> Access to Premium
                        Templates
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-purple-400 shrink-0" /> Separate Bride &
                        Groom Sites
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-purple-400 shrink-0" /> Separate URLs
                        (bride & groom)
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-purple-400 shrink-0" /> Unlimited Website
                        Editing
                      </li>
                    </ul>
                  </div>
                  <span className="text-xs text-purple-300 font-bold mt-5 block group-hover:translate-x-1 transition-transform">
                    Go Premium →
                  </span>
                </button>
              </div>
            </div>
          ) : !isPublished ? (
            <button
              onClick={handlePublish}
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Publish Website Now"}
            </button>
          ) : (
            <Link
              to="/invitations"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 py-2.5 text-sm font-medium text-white hover:bg-white/5 transition"
            >
              Go to Dashboard
            </Link>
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
