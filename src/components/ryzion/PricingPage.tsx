import { useState, useMemo, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Check,
  Sparkles,
  HardDrive,
  Users,
  Globe,
  Building,
  HelpCircle,
  ChevronDown,
  Zap,
  Moon,
  Sun,
  ArrowRight,
  Shield,
  MessageSquare,
} from "lucide-react";
import { Nav } from "./nav";
import { Footer } from "./rest";
import { isStudioAvailable } from "@/lib/launch";

import { useServerFn } from "@tanstack/react-start";
import { getPublicPricingData } from "@/lib/platform-admin.functions";
import { supabase } from "@/integrations/supabase/client";

import {
  PERSONAL_PLANS,
  STORAGE_TIERS,
  ADDONS as CONFIG_ADDONS,
  storageMonthlyShown,
  type PersonalPlanConfig as PersonalPlan,
  type StorageTierConfig as StorageTier,
} from "@/lib/pricing.config";
import { mergeBusinessPlans } from "@/lib/pricing-display";
import { resolvePromotion } from "@/lib/promotion";

const ADDONS = CONFIG_ADDONS.map((a) => {
  const iconMap: Record<string, any> = {
    team_member: Users,
    domain: Globe,
    whitelabel: Building,
    whatsapp: MessageSquare,
    sms: Zap,
    ai: Sparkles,
  };
  return {
    ...a,
    icon: iconMap[a.id] || Sparkles,
  };
});

// FAQs Definition
const FAQS = [
  {
    q: "Can I upgrade anytime?",
    a: "Absolutely. You can upgrade, downgrade, or switch between plans at any time. When upgrading, changes are applied instantly and prorated. When downgrading, changes take effect at the end of your billing cycle.",
  },
  {
    q: "Can I buy extra storage?",
    a: "Yes. You can add extra storage (100 GB up to 2 TB) directly inside the billing dashboard. Storage is completely decoupled and billed monthly to match your workspace requirements.",
  },
  {
    q: "Can I use my own domain?",
    a: "Yes! Custom domains are supported on the Personal Premium plan, and all Business plans (Creator, Studio, Growth, Enterprise). You can purchase a domain through us or easily configure your existing domain via DNS records.",
  },
  {
    q: "Can I invite my team?",
    a: "Yes. The Creator plan allows up to 3 team members, the Studio plan includes 10 team seats, and the Growth plan includes 30 team seats. If you need more seats, you can purchase extra team member seats for ₹99/month per member or choose 5/10 seat packs.",
  },
  {
    q: "Can I cancel anytime?",
    a: "Yes. Ryzion OS is a contract-free service for Creator, Studio, and Growth plans. You can cancel your subscription with a single click in your dashboard. You will continue to have access to your workspace until the end of your billing period.",
  },
];

export function PricingPage() {
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "yearly">("yearly");
  const [isDark, setIsDark] = useState<boolean>(true); // Starting in stunning dark theme by default

  // The light/dark toggle must drive the GLOBAL theme class too. Many elements
  // (the nav, card prices, badges) use Tailwind `dark:` variants that resolve
  // against <html>.dark — so switching to Light while <html> kept `.dark` left
  // that text white on a now-light surface, i.e. invisible. Keep <html>.dark in
  // sync, and restore the dark default when leaving the page.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", isDark);
    return () => {
      root.classList.add("dark");
    };
  }, [isDark]);

  // Fetch public pricing data dynamically from SuperAdmin settings
  const fetchPricingFn = useServerFn(getPublicPricingData);
  const [dbPricing, setDbPricing] = useState<any>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    fetchPricingFn()
      .then((data) => setDbPricing(data))
      .catch((err) => console.error("Failed to load DB pricing:", err));

    supabase.auth.getSession().then(({ data: { session } }) => {
      setIsLoggedIn(!!session);
    });
  }, []);

  // Countdown timer — driven by real end date from SuperAdmin settings
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  const [offerExpired, setOfferExpired] = useState(false);

  useEffect(() => {
    const endAt = dbPricing?.offer?.countdown_end_at;
    if (!endAt) {
      // No countdown date set — don't show timer
      setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 });
      return;
    }
    const endDate = new Date(endAt).getTime();

    const computeTimeLeft = () => {
      const now = Date.now();
      const diff = endDate - now;
      if (diff <= 0) {
        setOfferExpired(true);
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 });
        return false; // expired
      }
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
      const minutes = Math.floor((diff / (1000 * 60)) % 60);
      const seconds = Math.floor((diff / 1000) % 60);
      setTimeLeft({ days, hours, minutes, seconds });
      setOfferExpired(false);
      return true; // still running
    };

    // Initial computation
    if (!computeTimeLeft()) return;

    const timer = setInterval(() => {
      if (!computeTimeLeft()) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [dbPricing?.offer?.countdown_end_at]);

  // Master flag: is the offer actually live on the website?
  //
  // Must match what the server charges. The billing paths derive the same value from
  // pricing_offers via fetchPricingContext(), so this reads the server's own verdict
  // (`offerLive`) rather than recomputing it. Until the payload lands we assume the offer
  // is OFF (standard pricing), so the cards and the "Save %" text render the ordinary price
  // first — correct whenever the offer is not running, and no visible correction afterwards.
  // When the offer IS live the price only drops once the payload confirms it.
  const isOfferLive = dbPricing
    ? dbPricing.offerLive !== undefined
      ? dbPricing.offerLive && !offerExpired
      : dbPricing.offer?.active !== false && !offerExpired
    : false;

  // Campaigns as the server sees them. Undefined until the payload lands, in which
  // case resolvePromotion falls back to its compiled-in list.
  const promos = dbPricing?.promotions?.length ? dbPricing.promotions : undefined;

  // Calculator State
  const [selectedPlanId, setSelectedPlanId] = useState<string>("creator");
  const [extraStorageId, setExtraStorageId] = useState<string | null>(null);
  const [selectedAddons, setSelectedAddons] = useState<Record<string, boolean>>({});
  const [teamCount, setTeamCount] = useState<number>(0);

  // FAQ Accordion State
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);

  // Helper values
  const isYearly = billingPeriod === "yearly";

  // The yearly saving the campaign actually applies. Every "Save X%" on this page reads
  // this rather than a literal: the founder campaign's annual_discount is 25, and the page
  // was advertising a flat 20% while charging 25% off — quoting one number and billing
  // another, in the customer's favour this time, which is still two sources of truth.
  const annualDiscountPct = useMemo(() => {
    const resolved = resolvePromotion("studio", "yearly", {}, isOfferLive, promos);
    return resolved.annualDiscountApplied || 20;
  }, [isOfferLive, promos]);

  const discountMultiplier = useMemo(
    () => (isYearly ? 1 - annualDiscountPct / 100 : 1.0),
    [isYearly, annualDiscountPct],
  );

  // Merge DB plans into business plans. Shared with Settings → Billing & plan, which
  // shows the same four cards and must quote the same numbers.
  const dynamicBusinessPlans = useMemo(
    () => mergeBusinessPlans(dbPricing?.plans, isOfferLive),
    [dbPricing, isOfferLive],
  );

  // Find active plan details
  const activeBusinessPlan = useMemo(() => {
    return dynamicBusinessPlans.find((p) => p.id === selectedPlanId) || null;
  }, [selectedPlanId, dynamicBusinessPlans]);

  const activePersonalPlan = useMemo(() => {
    return PERSONAL_PLANS.find((p) => p.id === selectedPlanId) || null;
  }, [selectedPlanId]);

  const heroCms = useMemo(() => {
    return (
      dbPricing?.cms?.hero || {
        badge: "PRICING PLANS",
        headline: "Simple pricing that grows with your business.",
        subtitle:
          "Run leads, proposals, projects, galleries and payments on one platform, or launch a single event's invitation and RSVP site. Built for photography studios, wedding planners and creative agencies.",
        primaryCta: "Start Free",
        secondaryCta: "Interactive Calculator",
      }
    );
  }, [dbPricing]);

  const personalPlansCms = useMemo(() => {
    return dbPricing?.cms?.personal_plans || PERSONAL_PLANS;
  }, [dbPricing]);

  const addonsCms = useMemo(() => {
    const raw = dbPricing?.cms?.addons || CONFIG_ADDONS;
    const iconMap: Record<string, any> = {
      team_member: Users,
      domain: Globe,
      whitelabel: Building,
      whatsapp: MessageSquare,
      sms: Zap,
      ai: Sparkles,
    };
    return raw.map((a: any) => ({
      ...a,
      icon: iconMap[a.id] || Sparkles,
      type: a.type || (a.id === "domain" ? "yearly" : a.id === "whatsapp" ? "usage" : "monthly"),
    }));
  }, [dbPricing]);

  const storageTiersCms = useMemo(() => {
    if (!dbPricing?.storagePacks || dbPricing.storagePacks.length === 0) return STORAGE_TIERS;
    return dbPricing.storagePacks.map((p: any) => ({
      id: p.code.toLowerCase(),
      // 1000, not 1024: the tiers are sold as decimal TB and pricing.config stores
      // them as 1000/2000/5000, which a 1024 threshold rendered as "1000 GB".
      size: `${p.size_gb >= 1000 ? p.size_gb / 1000 + " TB" : p.size_gb + " GB"}`,
      sizeGb: p.size_gb,
      priceMonthly: p.price_monthly,
    }));
  }, [dbPricing]);

  const faqsCms = useMemo(() => {
    return dbPricing?.cms?.faqs || FAQS;
  }, [dbPricing]);

  // Calculate live price
  const priceBreakdown = useMemo(() => {
    let subtotal = 0;
    // The true annual billed amount. The plan's annual is its real yearly final price, NOT
    // the rounded monthly × 12 — rounding the monthly first (e.g. ₹10541/12 → ₹878) and then
    // × 12 (₹10536) lost ₹5 versus what signup actually charges (₹10541).
    let annualTotal = 0;
    const details: { label: string; price: number; unit: string }[] = [];
    let isUsageBilled = false;
    let isOneTime = false;

    // Base Plan
    if (activePersonalPlan) {
      isOneTime = true;
      const pricing = resolvePromotion(activePersonalPlan.id, "one-time", {}, isOfferLive, promos);
      subtotal += pricing.finalPrice;
      details.push({
        label: `${activePersonalPlan.name} Plan`,
        price: pricing.finalPrice,
        unit: "one-time",
      });
    } else if (activeBusinessPlan) {
      if (activeBusinessPlan.priceMonthly > 0) {
        const pricing = resolvePromotion(
          activeBusinessPlan.id,
          isYearly ? "yearly" : "monthly",
          {},
          isOfferLive,
          promos,
        );
        const planPrice = isYearly ? Math.round(pricing.finalPrice / 12) : pricing.finalPrice;
        subtotal += planPrice;
        annualTotal += isYearly ? pricing.finalPrice : planPrice * 12;
        details.push({
          label: `${activeBusinessPlan.name} Plan`,
          price: planPrice,
          unit: "/mo",
        });
      } else {
        // Enterprise custom price
        return {
          total: "Custom",
          details: [],
          isUsageBilled: false,
          isOneTime: false,
          monthlyTotalVal: 0,
          annualTotalVal: 0,
        };
      }
    }

    // Extra Storage
    if (extraStorageId && !isOneTime) {
      const storageOpt = storageTiersCms.find((s: any) => s.id === extraStorageId);
      if (storageOpt) {
        if (storageOpt.priceMonthly > 0) {
          // Storage uses its own fixed annual discount, not the (possibly promo-boosted) plan
          // multiplier, so the /mo shown here matches what the server actually charges.
          const storagePrice = storageMonthlyShown(
            storageOpt.priceMonthly,
            isYearly ? "yearly" : "monthly",
          );
          subtotal += storagePrice;
          annualTotal += storagePrice * 12;
          details.push({
            label: `Extra Storage (${storageOpt.size})`,
            price: storagePrice,
            unit: "/mo",
          });
        } else {
          return {
            total: "Custom / Contact Sales",
            details: [
              ...details,
              {
                label: `Extra Storage (${storageOpt.size})`,
                price: 0,
                unit: "(Contact Sales)",
              },
            ],
            isUsageBilled: false,
            isOneTime: false,
            monthlyTotalVal: 0,
            annualTotalVal: 0,
          };
        }
      }
    }

    // Addons
    addonsCms.forEach((addon: any) => {
      if (selectedAddons[addon.id]) {
        if (addon.isUsageBased) {
          isUsageBilled = true;
        } else if (addon.id === "team_member") {
          // Extra Team Members (quantity based)
          const seatPrice = Math.round((addon.priceMonthly || 0) * discountMultiplier);
          const totalSeatCost = seatPrice * teamCount;
          if (totalSeatCost > 0) {
            details.push({
              label: `${teamCount} × Extra Team Seats`,
              price: totalSeatCost,
              unit: "/mo",
            });
            subtotal += totalSeatCost;
            annualTotal += totalSeatCost * 12;
          }
        } else if (addon.priceMonthly && addon.type === "monthly") {
          const addonPrice = Math.round(addon.priceMonthly * discountMultiplier);
          subtotal += addonPrice;
          annualTotal += addonPrice * 12;
          details.push({
            label: addon.name,
            price: addonPrice,
            unit: "/mo",
          });
        } else if (addon.priceYearly && addon.type === "yearly") {
          // Annual cost divided by 12 for monthly calculation, or shown as yearly
          if (isYearly) {
            const yearlyPrice = addon.priceYearly;
            subtotal += Math.round(yearlyPrice / 12);
            annualTotal += yearlyPrice;
            details.push({
              label: `${addon.name} (Billed annually)`,
              price: Math.round(yearlyPrice / 12),
              unit: "/mo equivalent",
            });
          } else {
            // If monthly billing, custom domain is billed flat yearly
            details.push({
              label: `${addon.name} (Billed yearly)`,
              price: addon.priceYearly,
              unit: "/yr",
            });
          }
        }
      }
    });

    return {
      total: subtotal,
      details,
      isUsageBilled,
      isOneTime,
      monthlyTotalVal: subtotal,
      annualTotalVal: annualTotal,
    };
  }, [
    activePersonalPlan,
    activeBusinessPlan,
    extraStorageId,
    selectedAddons,
    teamCount,
    discountMultiplier,
    isYearly,
    storageTiersCms,
    addonsCms,
    isOfferLive,
  ]);

  // Handle plan toggle in calculator
  const handleSelectPlan = (id: string) => {
    setSelectedPlanId(id);
    // Personal plans cannot have subscriptions/storage/team members, reset if personal
    if (personalPlansCms.some((p: any) => p.id === id)) {
      setExtraStorageId(null);
      setTeamCount(0);
      setSelectedAddons((prev) => ({
        ...prev,
        team_member: false,
        whitelabel: false,
      }));
    }
  };

  const toggleAddon = (id: string) => {
    // Prevent adding team members or whitelabel to personal plans
    if (
      personalPlansCms.some((p: any) => p.id === selectedPlanId) &&
      (id === "team_member" || id === "whitelabel")
    ) {
      return;
    }

    setSelectedAddons((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      if (id === "team_member" && next[id] && teamCount === 0) {
        setTeamCount(1);
      }
      if (id === "team_member" && !next[id]) {
        setTeamCount(0);
      }
      return next;
    });
  };

  const handleAdjustTeamCount = (amount: number) => {
    const nextCount = Math.max(0, teamCount + amount);
    setTeamCount(nextCount);
    if (nextCount > 0) {
      setSelectedAddons((prev) => ({ ...prev, team_member: true }));
    } else {
      setSelectedAddons((prev) => ({ ...prev, team_member: false }));
    }
  };

  const buildCheckoutUrl = () => {
    if (selectedPlanId === "enterprise") return "/book-demo";
    const params = new URLSearchParams();
    params.set("plan", selectedPlanId.toUpperCase());
    params.set("billing", isYearly ? "yearly" : "monthly");
    if (extraStorageId) params.set("storage", extraStorageId);
    const activeAddons = Object.keys(selectedAddons).filter((k) => selectedAddons[k]);
    if (activeAddons.length > 0) params.set("addons", activeAddons.join(","));
    return `/signup?${params.toString()}`;
  };

  // A "Contact Sales" storage tier (priceMonthly <= 0, e.g. 5 TB) has no
  // self-serve price, so the configurator total reads "Custom". It must NOT
  // flow into the ₹0 signup/upgrade link — route the CTA to sales instead.
  const selectedStorageTier = storageTiersCms.find((s: any) => s.id === extraStorageId);
  const storageIsContactSales =
    !!selectedStorageTier && !((selectedStorageTier.priceMonthly ?? 0) > 0);

  return (
    <div
      className={`min-h-screen antialiased selection:bg-[#4A5BE0]/20 transition-colors duration-500 ${
        isDark ? "dark bg-[#050505] text-white" : "bg-[#fafafa] text-black"
      }`}
    >
      {/* Founding Member Launch Banner — only once the offer state has loaded AND is live.
          isOfferLive defaults to true before the fetch resolves (to keep prices from flickering),
          so gating on dbPricing stops the banner flashing in and then vanishing when the offer is
          actually off. */}
      {dbPricing && isOfferLive && (
        <div className="relative z-30 w-full overflow-hidden bg-gradient-to-r from-indigo-950 via-purple-900 to-indigo-950 border-b border-purple-500/20 py-2.5 px-4 text-center text-white shadow-lg shadow-purple-500/5 flex items-center justify-center flex-wrap gap-2 text-xs">
          <span className="inline-flex items-center gap-1 bg-purple-500/25 text-purple-200 border border-purple-400/25 px-2 py-0.5 rounded-full font-bold uppercase text-[9px] tracking-wider animate-pulse">
            <Sparkles className="h-3 w-3" /> {dbPricing?.offer?.badge_label || "Founder Launch"}
          </span>
          <span className="font-semibold">
            {/* The fallback names the annual discount specifically. Written as a flat
                "25% off", it overstated the monthly founder saving, which is ~17% on
                Creator (₹599 → ₹499), 17% on Studio and 20% on Growth. */}
            {dbPricing?.offer?.banner_text ||
              "Claim locked founding pricing, 25% off annual billing, and the Founder Badge."}
          </span>
          {dbPricing?.offer?.countdown_end_at && (
            <div className="font-mono flex items-center gap-1 bg-black/30 border border-white/5 px-2.5 py-0.5 rounded-lg text-[#d4b8ff]">
              <span>Ends in:</span>
              <span className="font-bold">{timeLeft.days}d</span>
              <span>:</span>
              <span className="font-bold">{String(timeLeft.hours).padStart(2, "0")}h</span>
              <span>:</span>
              <span className="font-bold">{String(timeLeft.minutes).padStart(2, "0")}m</span>
              <span>:</span>
              <span className="font-bold">{String(timeLeft.seconds).padStart(2, "0")}s</span>
            </div>
          )}
        </div>
      )}

      {/* Header Nav */}
      <Nav />

      {/* Hero Section */}
      <section className="relative pt-20 pb-20 overflow-hidden">
        {/* Background glow and grids */}
        <div
          className={`absolute inset-0 transition-opacity duration-500 ${isDark ? "grid-lines-dark opacity-40" : "grid-lines opacity-20"}`}
        />

        {/* Animated Glow Globes */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <motion.div
            animate={{
              scale: [1, 1.15, 1],
              opacity: [0.15, 0.25, 0.15],
              x: ["-5%", "5%", "-5%"],
              y: ["-5%", "5%", "-5%"],
            }}
            transition={{ duration: 15, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -top-40 left-1/4 h-[550px] w-[800px] rounded-full bg-[radial-gradient(closest-side,rgba(74,91,224,0.3),transparent)] filter blur-3xl"
          />
          <motion.div
            animate={{
              scale: [1.1, 1, 1.1],
              opacity: [0.12, 0.2, 0.12],
              x: ["5%", "-5%", "5%"],
              y: ["5%", "-5%", "5%"],
            }}
            transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
            className="absolute top-10 right-1/4 h-[450px] w-[700px] rounded-full bg-[radial-gradient(closest-side,rgba(127,69,218,0.25),transparent)] filter blur-3xl"
          />
        </div>

        <div className="relative mx-auto max-w-7xl px-6 text-center">
          {/* Theme switcher. In the flow on phones: pinned top-right it sat on top of the
              "PRICING PLANS" badge at 375px (QA 25 Dec, ISSUE-075). */}
          <div className="z-20 mb-4 flex justify-end sm:absolute sm:top-0 sm:right-6 sm:mb-0">
            <button
              onClick={() => setIsDark(!isDark)}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className={`flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold sm:px-4 backdrop-blur transition-all duration-300 ${
                isDark
                  ? "border-white/10 bg-white/5 text-white/80 hover:bg-white/10 hover:border-white/20"
                  : "border-black/10 bg-black/5 text-black/80 hover:bg-black/10 hover:border-black/20"
              }`}
            >
              {isDark ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-yellow-400" />
                  <span>Light Mode</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Dark Mode</span>
                </>
              )}
            </button>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium tracking-wide uppercase ${
              isDark
                ? "border-white/10 bg-white/5 text-white/50"
                : "border-black/10 bg-black/5 text-black/55"
            }`}
          >
            {heroCms.badge}
          </span>

          <h1
            className={`mt-8 font-display text-5xl sm:text-6xl lg:text-[76px] font-semibold tracking-[-0.035em] leading-[0.96] max-w-4xl mx-auto`}
          >
            {heroCms.headline.split("grows").map((part: string, idx: number) => {
              if (idx === 0) {
                return (
                  <span key={idx}>
                    {part}grows
                    <br />
                  </span>
                );
              }
              return (
                <span
                  key={idx}
                  className="italic font-serif font-normal bg-gradient-to-r from-[#4A5BE0] via-[#7F45DA] to-[#d4b8ff] bg-clip-text text-transparent"
                >
                  {part}
                </span>
              );
            })}
          </h1>

          <p
            className={`mt-6 text-lg max-w-2xl mx-auto leading-relaxed ${isDark ? "text-white/60" : "text-black/60"}`}
          >
            {heroCms.subtitle}
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <a
              href={
                isStudioAvailable()
                  ? "/signup?plan=STUDIO&billing=monthly"
                  : "/signup?plan=CREATOR&billing=yearly"
              }
              className="group relative inline-flex items-center gap-2 overflow-hidden rounded-full bg-gradient-to-r from-[#4A5BE0] to-[#7F45DA] px-7 py-3.5 text-sm font-semibold text-white shadow-lg hover:shadow-[0_8px_30px_-6px_rgba(74,91,224,0.4)] transition-all"
            >
              {heroCms.primaryCta}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </a>
            <a
              href="#calculator"
              className={`rounded-full px-7 py-3.5 text-sm font-semibold border transition-all ${
                isDark
                  ? "border-white/10 bg-white/5 text-white hover:bg-white/10"
                  : "border-black/10 bg-black/5 text-black hover:bg-black/10"
              }`}
            >
              {heroCms.secondaryCta}
            </a>
          </div>
        </div>
      </section>

      {/* Pricing Toggle Section */}
      <section className="pb-16 flex flex-col items-center justify-center relative z-10">
        <div
          className={`p-1.5 rounded-full border flex items-center gap-1 backdrop-blur-md relative ${
            isDark ? "border-white/10 bg-white/5" : "border-black/10 bg-black/5"
          }`}
        >
          {/* Highlight pill */}
          <motion.div
            layoutId="billing-pill"
            className="absolute top-1.5 bottom-1.5 left-1.5 w-[calc(50%-6px)] rounded-full bg-gradient-to-r from-[#4A5BE0] to-[#7F45DA] shadow-sm pointer-events-none"
            animate={{
              x: billingPeriod === "monthly" ? "0%" : "100%",
            }}
            transition={{ type: "spring", stiffness: 350, damping: 30 }}
          />

          <button
            onClick={() => setBillingPeriod("monthly")}
            className={`relative px-6 py-2 rounded-full text-xs font-semibold transition-colors duration-300 z-10 ${
              billingPeriod === "monthly"
                ? "text-white"
                : isDark
                  ? "text-white/60 hover:text-white"
                  : "text-black/60 hover:text-black"
            }`}
          >
            Monthly Billing
          </button>

          <button
            onClick={() => setBillingPeriod("yearly")}
            className={`relative px-6 py-2 rounded-full text-xs font-semibold transition-colors duration-300 z-10 ${
              billingPeriod === "yearly"
                ? "text-white"
                : isDark
                  ? "text-white/60 hover:text-white"
                  : "text-black/60 hover:text-black"
            }`}
          >
            Yearly Billing
          </button>
        </div>

        <span className="mt-3 text-xs font-semibold text-purple-500 flex items-center gap-1">
          <Sparkles className="h-3 w-3" /> Save {annualDiscountPct}% yearly on subscriptions &
          storage
        </span>
      </section>

      {/* Personal Plans Section */}
      <section className="py-16 max-w-7xl mx-auto px-6 relative z-10">
        <div className="text-center md:text-left mb-12">
          <span
            className={`text-[11px] font-bold uppercase tracking-widest ${isDark ? "text-white/40" : "text-black/40"}`}
          >
            One-time Event Licenses
          </span>
          <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-tight font-display">
            Individuals & Couples (Invitation & Invitation Pro)
          </h2>
          <p className={`mt-2 text-sm max-w-xl ${isDark ? "text-white/50" : "text-black/50"}`}>
            Perfect for hosting single milestones, portfolios, or event websites. No recurring fees.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
          {personalPlansCms.map((plan: any) => {
            // isOfferLive matters here too: without it these cards kept showing founder
            // prices after the offer was switched off, while the calculator below and
            // the server both moved to list price.
            const pricing = resolvePromotion(plan.id, "one-time", {}, isOfferLive, promos);
            const price = pricing.finalPrice;
            const originalPriceVal = pricing.originalPrice;

            return (
              <div
                key={plan.id}
                onClick={() => handleSelectPlan(plan.id)}
                className={`relative cursor-pointer rounded-[24px] p-8 flex flex-col justify-between border-2 transition-all duration-300 ${
                  selectedPlanId === plan.id
                    ? plan.highlighted
                      ? "border-[#7F45DA] bg-[#7F45DA]/5 shadow-[0_12px_40px_-12px_rgba(127,69,218,0.3)]"
                      : isDark
                        ? "border-[#4A5BE0] bg-[#4A5BE0]/5 shadow-[0_12px_40px_-12px_rgba(74,91,224,0.2)]"
                        : "border-[#4A5BE0] bg-blue-50/30"
                    : isDark
                      ? "border-white/10 bg-white/[0.02] hover:border-white/20"
                      : "border-black/10 bg-white hover:border-black/20 hover:shadow-md"
                }`}
              >
                {plan.highlighted && (
                  <div className="absolute -top-3 right-8 rounded-full bg-gradient-to-r from-[#4A5BE0] to-[#7F45DA] px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow-md">
                    Recommended
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col gap-1">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-widest ${isDark ? "text-[#9BA5F4]" : "text-blue-600"}`}
                      >
                        {plan.name}
                      </span>
                      <span className="text-lg font-bold tracking-tight">{plan.licenseType}</span>
                    </div>
                    {selectedPlanId === plan.id && (
                      <span className="h-2 w-2 rounded-full bg-[#4A5BE0] animate-pulse" />
                    )}
                  </div>

                  <p
                    className={`mt-3 text-xs leading-relaxed ${isDark ? "text-white/60" : "text-black/60"}`}
                  >
                    {plan.description}
                  </p>

                  <div className="mt-5 flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-3xl font-bold tracking-tight">₹{price}</span>
                    {originalPriceVal > price && (
                      <span
                        className={`text-sm line-through ${isDark ? "text-white/30" : "text-black/30"}`}
                      >
                        ₹{originalPriceVal}
                      </span>
                    )}
                    <span className={`text-xs ${isDark ? "text-white/40" : "text-black/40"}`}>
                      / event website
                    </span>
                  </div>

                  <ul className="mt-6 space-y-3.5 border-t border-white/5 pt-5 text-xs text-left">
                    {plan.features.map((feat: string) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <div className="mt-0.5 rounded-full bg-[#4A5BE0]/10 p-0.5">
                          <Check className="h-3 w-3 text-[#4A5BE0]" />
                        </div>
                        <span className={isDark ? "text-white/80" : "text-black/80"}>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      window.location.href = `/signup?plan=${plan.dbKey}&type=invitation`;
                    }}
                    className={`w-full rounded-full py-3 text-xs font-bold transition-all duration-300 ${
                      selectedPlanId === plan.id
                        ? "bg-black text-white hover:bg-black/90 dark:bg-white dark:text-black dark:hover:bg-white/90"
                        : isDark
                          ? "border border-white/10 bg-white/5 text-white hover:bg-white/10"
                          : "border border-black/15 bg-black/5 text-black hover:bg-black/10"
                    }`}
                  >
                    {plan.cta}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Business Plans Section */}
      <section className="py-16 max-w-7xl mx-auto px-6 relative z-10">
        <div className="text-center md:text-left mb-12">
          <span
            className={`text-[11px] font-bold uppercase tracking-widest ${isDark ? "text-white/40" : "text-black/40"}`}
          >
            Operating Subscriptions
          </span>
          <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-tight font-display">
            For Agencies & Businesses
          </h2>
          <p className={`mt-2 text-sm max-w-xl ${isDark ? "text-white/50" : "text-black/50"}`}>
            Built for wedding planners, photography studios, decorators, and multi-tenant creative
            agencies.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8 items-stretch">
          {dynamicBusinessPlans.map((plan) => {
            const isStudio = plan.id === "studio";
            // Studio is a phased launch — treat it as "coming soon" (shown, not
            // buyable) until its launch moment, same as Growth/Enterprise.
            const studioComingSoon = isStudio && !isStudioAvailable();
            const isComingSoon =
              plan.id === "growth" || plan.id === "enterprise" || studioComingSoon;
            // Studio only renders as the dark purple card when it's actually
            // buyable. While coming soon it falls back to the themed card, so
            // its inner text must follow light/dark — not the always-white
            // treatment the dark card assumes.
            const studioStyled = isStudio && !isComingSoon;
            const billingPeriod = isYearly ? "yearly" : "monthly";
            const pricing = resolvePromotion(plan.id, billingPeriod, {}, isOfferLive, promos);
            const hasPromo = pricing.promotionApplied !== null;
            const price =
              !isComingSoon && plan.priceMonthly > 0
                ? isYearly
                  ? Math.round(pricing.finalPrice / 12)
                  : pricing.finalPrice
                : null;
            const originalPriceVal =
              !isComingSoon && plan.priceMonthly > 0
                ? isYearly
                  ? Math.round(pricing.originalPrice / 12)
                  : pricing.originalPrice
                : null;

            return (
              <div
                key={plan.id}
                onClick={() => !isComingSoon && handleSelectPlan(plan.id)}
                className={`relative rounded-[24px] p-8 flex flex-col justify-between border-2 transition-all duration-300 ${
                  isComingSoon
                    ? isDark
                      ? "opacity-50 cursor-not-allowed border-dashed border-white/15 bg-white/[0.01]"
                      : "opacity-60 cursor-not-allowed border-dashed border-black/20 bg-black/[0.02] text-black"
                    : selectedPlanId === plan.id
                      ? isStudio
                        ? "border-[#7F45DA] bg-black text-white scale-[1.02] shadow-[0_30px_70px_-15px_rgba(127,69,218,0.45)] ring-2 ring-[#7F45DA]/30 cursor-pointer"
                        : isDark
                          ? "border-[#4A5BE0] bg-[#4A5BE0]/5 shadow-[0_12px_40px_-12px_rgba(74,91,224,0.2)] cursor-pointer"
                          : "border-[#4A5BE0] bg-blue-50/30 text-black cursor-pointer"
                      : isStudio
                        ? "border-[#7F45DA]/30 bg-black text-white hover:border-[#7F45DA]/60 hover:shadow-lg shadow-sm cursor-pointer"
                        : isDark
                          ? "border-white/10 bg-white/[0.02] hover:border-white/20 cursor-pointer"
                          : "border-black/10 bg-white hover:border-black/20 hover:shadow-md text-black cursor-pointer"
                }`}
              >
                {/* Purple soft glow for Studio */}
                {isStudio && (
                  <div className="absolute top-0 right-0 h-40 w-40 rounded-full bg-[radial-gradient(closest-side,rgba(127,69,218,0.18),transparent)] pointer-events-none" />
                )}

                {isStudio && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#4A5BE0] to-[#7F45DA] px-4 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white shadow-lg">
                    Studio Selection
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] uppercase font-bold tracking-widest ${
                        isStudio ? "text-purple-300" : isDark ? "text-white/40" : "text-black/40"
                      }`}
                    >
                      {plan.id === "creator"
                        ? "Best for Freelancers"
                        : plan.id === "studio"
                          ? "Most Popular"
                          : plan.id === "growth"
                            ? "Advanced Scale"
                            : "Enterprise Grade"}
                    </span>
                    {!isComingSoon && pricing.founderStatus && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-purple-300 shrink-0">
                        <Sparkles className="h-2.5 w-2.5" /> Founder
                      </span>
                    )}
                    {selectedPlanId === plan.id && !isComingSoon && (
                      <span className="h-2 w-2 rounded-full bg-[#7F45DA] animate-pulse shrink-0" />
                    )}
                  </div>

                  <h3 className="mt-3 text-2xl font-bold font-display">{plan.name}</h3>
                  <p
                    className={`mt-2 text-xs leading-relaxed ${
                      studioStyled ? "text-white/70" : isDark ? "text-white/50" : "text-black/50"
                    }`}
                  >
                    {plan.description}
                  </p>

                  <div className="mt-6 flex flex-col gap-0.5">
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      {isComingSoon ? (
                        <span
                          className={`text-3xl font-bold tracking-tight ${isDark ? "text-white/40" : "text-black/40"}`}
                        >
                          Coming Soon
                        </span>
                      ) : price !== null ? (
                        <>
                          <span className="text-4xl font-bold tracking-tight">₹{price}</span>
                          {originalPriceVal !== null && originalPriceVal > price && (
                            <span
                              className={`text-sm line-through ${isStudio ? "text-white/40" : isDark ? "text-white/30" : "text-black/30"}`}
                            >
                              ₹{originalPriceVal}
                            </span>
                          )}
                          <span
                            className={`text-xs font-semibold ${
                              isStudio
                                ? "text-white/50"
                                : isDark
                                  ? "text-white/40"
                                  : "text-black/40"
                            }`}
                          >
                            / month
                          </span>
                        </>
                      ) : (
                        <span className="text-4xl font-bold tracking-tight">Custom</span>
                      )}
                    </div>
                    {!isComingSoon && price !== null && isYearly && (
                      <span className="text-[10px] font-medium text-emerald-400">
                        Billed annually (₹{pricing.finalPrice.toLocaleString("en-IN")}/yr) · Save{" "}
                        {annualDiscountPct}%
                      </span>
                    )}
                  </div>

                  {/* Limits block */}
                  <div
                    className={`mt-6 p-4 rounded-2xl text-xs space-y-2.5 border ${
                      studioStyled
                        ? "bg-white/5 border-white/10 text-white/90"
                        : isDark
                          ? "bg-white/[0.02] border-white/5 text-white/80"
                          : "bg-black/[0.02] border-black/5 text-black/80"
                    }`}
                  >
                    <div className="flex justify-between">
                      <span className="opacity-60">Organizations:</span>
                      <span className="font-semibold">{plan.limits.orgs}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="opacity-60">Team Seats:</span>
                      <span className="font-semibold">{plan.limits.team}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="opacity-60">Active Clients:</span>
                      <span className="font-semibold">{plan.limits.clients}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="opacity-60">Active Events:</span>
                      <span className="font-semibold">{plan.limits.events}</span>
                    </div>
                  </div>

                  <ul className="mt-6 space-y-3.5 text-xs">
                    {plan.features.map((feat: string) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <div
                          className={`mt-0.5 rounded-full p-0.5 ${
                            isStudio ? "bg-purple-400/20" : "bg-[#4A5BE0]/10"
                          }`}
                        >
                          <Check
                            className={`h-3 w-3 ${isStudio ? "text-purple-400" : "text-[#4A5BE0]"}`}
                          />
                        </div>
                        <span
                          className={
                            studioStyled
                              ? "text-white/80"
                              : isDark
                                ? "text-white/80"
                                : "text-black/80"
                          }
                        >
                          {feat}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8">
                  {/* Storage detail */}
                  <div
                    className={`mb-3 text-[11px] text-center font-medium opacity-60 ${
                      isStudio ? "text-purple-300" : ""
                    }`}
                  >
                    Storage: <span className="font-bold">{plan.storageDesc}</span>
                  </div>

                  <button
                    disabled={isComingSoon}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isComingSoon) return;
                      window.location.href = isLoggedIn
                        ? `/app/settings?tab=billing&plan=${plan.dbKey}&billing=${isYearly ? "yearly" : "monthly"}`
                        : `/signup?plan=${plan.dbKey}&billing=${isYearly ? "yearly" : "monthly"}`;
                    }}
                    className={`w-full rounded-full py-3.5 text-xs font-bold transition-all duration-300 ${
                      isComingSoon
                        ? isDark
                          ? "bg-white/5 text-white/30 border border-white/5 cursor-not-allowed"
                          : "bg-black/5 text-black/40 border border-black/10 cursor-not-allowed"
                        : selectedPlanId === plan.id
                          ? isStudio
                            ? "bg-white text-black hover:bg-white/90"
                            : "bg-black text-white dark:bg-white dark:text-black"
                          : isStudio
                            ? "bg-purple-600 text-white hover:bg-purple-700"
                            : isDark
                              ? "border border-white/10 bg-white/5 text-white hover:bg-white/10"
                              : "border border-black/15 bg-black/5 text-black hover:bg-black/10"
                    }`}
                  >
                    {isComingSoon ? "Coming Soon" : plan.cta}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Storage and Addons Interactive Section */}
      <section
        id="calculator"
        className="py-20 border-y border-white/5 relative z-10 bg-black/[0.02] dark:bg-white/[0.01]"
      >
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid lg:grid-cols-12 gap-12 items-start">
            {/* Configurator Controls - Left */}
            <div className="lg:col-span-8 space-y-12">
              {/* Storage Section */}
              <div className="space-y-6">
                <div>
                  <span className="text-[10px] font-bold tracking-widest text-[#7F45DA] uppercase">
                    Storage Add-on
                  </span>
                  <h3 className="text-2xl font-bold font-display mt-1">Choose Extra Storage</h3>
                  <p className={`text-xs mt-1 ${isDark ? "text-white/50" : "text-black/50"}`}>
                    Need high-speed delivery storage? Select extra allocation. Personal plans have
                    preset limits.
                  </p>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                  {storageTiersCms.map((tier: any) => {
                    const hasPrice = tier.priceMonthly > 0;
                    const price = hasPrice
                      ? storageMonthlyShown(tier.priceMonthly, isYearly ? "yearly" : "monthly")
                      : 0;
                    const disabled =
                      personalPlansCms.some((p: any) => p.id === selectedPlanId) ||
                      selectedPlanId === "enterprise";

                    return (
                      <div
                        key={tier.id}
                        onClick={() =>
                          !disabled &&
                          setExtraStorageId(extraStorageId === tier.id ? null : tier.id)
                        }
                        className={`relative rounded-2xl p-6 border-2 flex flex-col justify-between transition-all duration-300 ${
                          disabled
                            ? "opacity-40 cursor-not-allowed border-dashed bg-transparent"
                            : extraStorageId === tier.id
                              ? "border-[#7F45DA] bg-[#7F45DA]/5 shadow-[0_8px_30px_rgba(127,69,218,0.15)] cursor-pointer"
                              : isDark
                                ? "border-white/10 bg-white/[0.02] hover:border-white/20 cursor-pointer"
                                : "border-black/10 bg-white hover:border-black/20 cursor-pointer"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <HardDrive
                            className={`h-5 w-5 ${extraStorageId === tier.id ? "text-[#7F45DA]" : "opacity-60"}`}
                          />
                          {extraStorageId === tier.id && (
                            <div className="h-2 w-2 rounded-full bg-[#7F45DA]" />
                          )}
                        </div>
                        <div className="mt-6">
                          <div className="text-lg font-bold">{tier.size}</div>
                          <div className="mt-1 flex items-baseline gap-0.5">
                            {hasPrice ? (
                              <>
                                <span className="text-sm font-semibold">₹{price}</span>
                                <span className="text-[10px] opacity-60">/mo</span>
                              </>
                            ) : (
                              <span className="text-[10px] font-semibold opacity-60">
                                Contact Sales
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {personalPlansCms.some((p: any) => p.id === selectedPlanId) && (
                  <p className="text-[10px] text-amber-500 font-medium">
                    * Extra storage add-ons require a Business Plan (Creator or Studio).
                  </p>
                )}
                {selectedPlanId === "enterprise" && (
                  <p className="text-[10px] text-purple-400 font-medium">
                    * Enterprise plan includes customizable unlimited storage. Contact sales for
                    details.
                  </p>
                )}
              </div>

              {/* Add-ons Section — only shown for Growth (payroll/automation tier). */}
              {selectedPlanId === "growth" && (
                <div className="space-y-6">
                  <div>
                    <span className="text-[10px] font-bold tracking-widest text-[#7F45DA] uppercase">
                      Custom Integrations
                    </span>
                    <h3 className="text-2xl font-bold font-display mt-1">Select Custom Add-ons</h3>
                    <p className={`text-xs mt-1 ${isDark ? "text-white/50" : "text-black/50"}`}>
                      Customize your experience with targeted operational integrations.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    {addonsCms.map((addon: any) => {
                      const isSelected = !!selectedAddons[addon.id];
                      const AddonIcon = addon.icon;

                      // Disable specific monthly addons for personal plans
                      const isPersonal = personalPlansCms.some((p: any) => p.id === selectedPlanId);
                      const disabled =
                        isPersonal && (addon.id === "team_member" || addon.id === "whitelabel");

                      let displayPrice = addon.displayPrice;
                      if (addon.priceMonthly && addon.id !== "team_member") {
                        displayPrice = `₹${Math.round(addon.priceMonthly * discountMultiplier)}/mo`;
                      }

                      return (
                        <button
                          key={addon.id}
                          disabled={disabled}
                          onClick={() => toggleAddon(addon.id)}
                          className={`inline-flex items-center gap-2 rounded-full border px-4.5 py-2.5 text-xs font-semibold transition-all duration-300 relative ${
                            disabled
                              ? "opacity-30 cursor-not-allowed border-dashed"
                              : isSelected
                                ? "border-[#7F45DA] bg-[#7F45DA]/10 text-white dark:text-white"
                                : isDark
                                  ? "border-white/10 bg-white/5 text-white/80 hover:bg-white/10 hover:border-white/20"
                                  : "border-black/10 bg-black/5 text-black/80 hover:bg-black/10 hover:border-black/20"
                          }`}
                        >
                          <AddonIcon
                            className={`h-4 w-4 ${isSelected ? "text-[#7F45DA]" : "opacity-60"}`}
                          />
                          <span>{addon.name}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded-full ml-1 font-bold ${
                              isSelected
                                ? "bg-[#7F45DA]/20 text-[#7F45DA]"
                                : isDark
                                  ? "bg-white/10 text-white/60"
                                  : "bg-black/10 text-black/60"
                            }`}
                          >
                            {displayPrice}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Team member quantity editor */}
                  {selectedAddons.team_member && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`p-5 rounded-2xl border flex items-center justify-between max-w-md ${
                        isDark
                          ? "bg-white/[0.02] border-white/10"
                          : "bg-black/[0.01] border-black/5"
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs font-bold">Extra Team Members</div>
                        <div
                          className={`text-[10px] ${isDark ? "text-white/40" : "text-black/40"}`}
                        >
                          ₹{Math.round(99 * discountMultiplier)}/month per seat
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <button
                          onClick={() => handleAdjustTeamCount(-1)}
                          className={`h-7 w-7 rounded-full border grid place-items-center font-bold ${
                            isDark
                              ? "border-white/10 hover:bg-white/10"
                              : "border-black/10 hover:bg-black/10"
                          }`}
                        >
                          -
                        </button>
                        <span className="text-sm font-bold w-4 text-center">{teamCount}</span>
                        <button
                          onClick={() => handleAdjustTeamCount(1)}
                          className={`h-7 w-7 rounded-full border grid place-items-center font-bold ${
                            isDark
                              ? "border-white/10 hover:bg-white/10"
                              : "border-black/10 hover:bg-black/10"
                          }`}
                        >
                          +
                        </button>
                      </div>
                    </motion.div>
                  )}
                </div>
              )}
            </div>

            {/* Dynamic Sticky Cost Estimator - Right */}
            <div className="lg:col-span-4 lg:sticky lg:top-28">
              <div
                className={`rounded-3xl border p-8 space-y-6 ${
                  isDark
                    ? "bg-black border-[#7F45DA]/30 shadow-[0_20px_50px_rgba(127,69,218,0.15)]"
                    : "bg-white border-black/10 shadow-lg"
                }`}
              >
                <h4 className="text-xs font-bold uppercase tracking-wider text-purple-500">
                  Plan Configuration
                </h4>

                {/* Active Plan Detail */}
                <div className="pb-4 border-b border-white/5 dark:border-white/5">
                  <div className="text-lg font-bold font-display">
                    {activePersonalPlan?.name || activeBusinessPlan?.name || "Enterprise"}
                  </div>
                  <div className={`text-[11px] mt-1 ${isDark ? "text-white/40" : "text-black/40"}`}>
                    {activePersonalPlan ? "One-time Event License" : "Operating Business License"}
                  </div>
                </div>

                {/* Live cost list */}
                <div className="space-y-3.5 text-xs">
                  {priceBreakdown.details.map((item, idx) => (
                    <div key={idx} className="flex justify-between items-center">
                      <span className="opacity-70">{item.label}</span>
                      <span className="font-semibold">
                        ₹{item.price}
                        <span className="text-[10px] font-normal opacity-50 ml-0.5">
                          {item.unit}
                        </span>
                      </span>
                    </div>
                  ))}

                  {priceBreakdown.isUsageBilled && (
                    <div className="flex justify-between items-center text-purple-400">
                      <span>Usage-based add-ons</span>
                      <span className="font-semibold text-[10px] uppercase tracking-wider">
                        + Active usage billing
                      </span>
                    </div>
                  )}

                  {priceBreakdown.details.length === 0 && selectedPlanId === "enterprise" && (
                    <div className="text-center py-4 text-white/50 text-xs font-medium">
                      Enterprise customizations require contact. All parameters are negotiable.
                    </div>
                  )}
                </div>

                {/* Total Cost Display */}
                <div className="pt-5 border-t border-white/5 dark:border-white/5">
                  <div className="flex justify-between items-baseline">
                    <span className="text-xs font-bold opacity-60">Estimated Total:</span>
                    <div className="text-right">
                      {typeof priceBreakdown.total === "string" ? (
                        <div className="text-3xl font-extrabold tracking-tight">Custom</div>
                      ) : (
                        <>
                          <div className="text-4xl font-extrabold tracking-tight">
                            ₹{priceBreakdown.total}
                          </div>
                          <div
                            className={`text-[10px] font-semibold mt-1 ${isDark ? "text-white/40" : "text-black/40"}`}
                          >
                            {priceBreakdown.isOneTime
                              ? "One-time fee"
                              : isYearly
                                ? `Billed annually (₹${priceBreakdown.annualTotalVal.toLocaleString("en-IN")}/yr)`
                                : "Billed monthly"}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* CTA */}
                <div className="pt-2">
                  <a
                    href={
                      selectedPlanId === "enterprise" || storageIsContactSales
                        ? "/contact"
                        : isLoggedIn
                          ? `/app/settings?tab=billing&plan=${selectedPlanId.toUpperCase()}&billing=${isYearly ? "yearly" : "monthly"}${extraStorageId ? "&storage=" + extraStorageId : ""}`
                          : buildCheckoutUrl()
                    }
                    className="w-full inline-flex justify-center items-center gap-2 rounded-full bg-gradient-to-r from-[#4A5BE0] to-[#7F45DA] py-3.5 text-xs font-bold text-white shadow-md hover:shadow-[0_4px_20px_-4px_rgba(74,91,224,0.4)] transition-all"
                  >
                    <span>
                      {selectedPlanId === "enterprise"
                        ? "Book Demo Call"
                        : storageIsContactSales
                          ? "Contact Sales"
                          : "Get Started Now"}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </a>
                  <div
                    className={`text-center mt-3 text-[10px] ${isDark ? "text-white/30" : "text-black/30"}`}
                  >
                    SSL Encrypted. 30-day money-back guarantee.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Comparison Table Section */}
      <section className="py-20 max-w-7xl mx-auto px-6 relative z-10">
        <div className="text-center mb-16">
          <span
            className={`text-[10px] font-bold uppercase tracking-widest ${isDark ? "text-white/40" : "text-black/40"}`}
          >
            Feature Matrix
          </span>
          <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-tight font-display">
            Compare all plans and capabilities
          </h2>
          <p
            className={`mt-2 text-sm max-w-md mx-auto ${isDark ? "text-white/50" : "text-black/50"}`}
          >
            Review standard capabilities to select the perfect plan for your operations.
          </p>
        </div>

        {/* Responsive Table Wrapper */}
        <div className="overflow-x-auto rounded-3xl border border-white/5 dark:border-white/5 shadow-md">
          <table className="w-full border-collapse text-left text-xs min-w-[800px]">
            <thead>
              <tr
                className={`border-b ${isDark ? "border-white/5 bg-white/[0.01]" : "border-black/5 bg-black/[0.01]"}`}
              >
                <th className="p-5 font-bold w-1/4">Features</th>
                <th className="p-5 font-bold text-center">Starter</th>
                <th className="p-5 font-bold text-center">Premium</th>
                <th className="p-5 font-bold text-center">Creator</th>
                <th className="p-5 font-bold text-center text-purple-400">Studio</th>
                <th className="p-5 font-bold text-center">Growth</th>
                <th className="p-5 font-bold text-center">Enterprise</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-white/5" : "divide-black/5"}`}>
              {/* Category: Limits */}
              <tr className={isDark ? "bg-white/[0.02]" : "bg-black/[0.01]"}>
                <td
                  colSpan={7}
                  className="p-4 font-bold tracking-wide text-[10px] uppercase text-[#7F45DA]"
                >
                  Operational Limits
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Organizations</td>
                <td className="p-5 text-center text-opacity-70">-</td>
                <td className="p-5 text-center text-opacity-70">-</td>
                <td className="p-5 text-center font-semibold">1</td>
                <td className="p-5 text-center font-semibold text-purple-400">1</td>
                <td className="p-5 text-center font-semibold">1</td>
                <td className="p-5 text-center font-semibold">Unlimited</td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Team Members / Users</td>
                <td className="p-5 text-center text-opacity-70">1 User</td>
                <td className="p-5 text-center text-opacity-70">1 User</td>
                <td className="p-5 text-center font-semibold">3 Seats</td>
                <td className="p-5 text-center font-semibold text-purple-400">10 Seats</td>
                <td className="p-5 text-center font-semibold">30 Seats</td>
                <td className="p-5 text-center font-semibold">Unlimited</td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Active Clients</td>
                <td className="p-5 text-center text-opacity-70">-</td>
                <td className="p-5 text-center text-opacity-70">-</td>
                <td className="p-5 text-center font-semibold">100</td>
                <td className="p-5 text-center font-semibold text-purple-400">Unlimited</td>
                <td className="p-5 text-center font-semibold">Unlimited</td>
                <td className="p-5 text-center font-semibold">Unlimited</td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Events Managed</td>
                <td className="p-5 text-center">1 Event</td>
                <td className="p-5 text-center">1 Event</td>
                <td className="p-5 text-center font-semibold">25 Active</td>
                <td className="p-5 text-center font-semibold text-purple-400">Unlimited</td>
                <td className="p-5 text-center font-semibold">Unlimited</td>
                <td className="p-5 text-center font-semibold">Unlimited</td>
              </tr>

              {/* Category: Software Capability */}
              <tr className={isDark ? "bg-white/[0.02]" : "bg-black/[0.01]"}>
                <td
                  colSpan={7}
                  className="p-4 font-bold tracking-wide text-[10px] uppercase text-[#7F45DA]"
                >
                  Module access
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">CRM Integration</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-purple-400" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Website Builder</td>
                <td className="p-5 text-center">
                  <Check className="h-4 w-4 mx-auto text-opacity-50 text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-purple-400" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Digital Invitations</td>
                <td className="p-5 text-center">
                  <Check className="h-4 w-4 mx-auto text-opacity-50 text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-purple-400" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">RSVP & Guest Management</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-purple-400" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Client Delivery Gallery</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-purple-400" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Interactive Client Portal</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-purple-400" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Staff & Attendance Portal</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-purple-400" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Payroll Automation</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Invoices & Finance</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-purple-400" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Analytical Reports</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-purple-400" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">AI Assistant</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-purple-400" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>

              {/* Category: Infrastructure & Hosting */}
              <tr className={isDark ? "bg-white/[0.02]" : "bg-black/[0.01]"}>
                <td
                  colSpan={7}
                  className="p-4 font-bold tracking-wide text-[10px] uppercase text-[#7F45DA]"
                >
                  Hosting & Customization
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Storage Included</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">500 GB</td>
                <td className="p-5 text-center text-purple-400 font-semibold">500 GB</td>
                <td className="p-5 text-center">500 GB</td>
                <td className="p-5 text-center">Custom / Unlimited</td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Custom Domain Setup</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-purple-400" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Developer API Access</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">White Labeling</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">-</td>
                <td className="p-5 text-center">
                  <Check className="h-4.5 w-4.5 mx-auto text-[#4A5BE0]" />
                </td>
              </tr>
              <tr>
                <td className="p-5 font-medium">Support Tier</td>
                <td className="p-5 text-center opacity-70">Community</td>
                <td className="p-5 text-center opacity-70">Priority</td>
                <td className="p-5 text-center opacity-70">Email Support</td>
                <td className="p-5 text-center opacity-70 text-purple-400 font-semibold">
                  Priority Email
                </td>
                <td className="p-5 text-center opacity-70">Priority Support</td>
                <td className="p-5 text-center opacity-70">Dedicated 24/7 SLA</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* FAQ Section */}
      <section className="py-20 border-t border-white/5 relative z-10 max-w-4xl mx-auto px-6">
        <div className="text-center mb-16">
          <HelpCircle className="h-8 w-8 mx-auto text-[#7F45DA] mb-3" />
          <h2 className="text-3xl font-semibold tracking-tight font-display">
            Frequently Asked Questions
          </h2>
          <p className={`mt-2 text-sm ${isDark ? "text-white/50" : "text-black/50"}`}>
            Got questions? We've got answers. Reach out if you need additional help.
          </p>
        </div>

        <div className="space-y-4">
          {faqsCms.map((faq: any, idx: number) => {
            const isOpen = openFaqIndex === idx;

            return (
              <div
                key={idx}
                className={`rounded-2xl border transition-all duration-300 ${
                  isOpen
                    ? isDark
                      ? "border-[#7F45DA] bg-white/[0.02]"
                      : "border-[#7F45DA] bg-black/[0.01]"
                    : isDark
                      ? "border-white/5 bg-white/[0.01]"
                      : "border-black/5 bg-white hover:border-black/15"
                }`}
              >
                <button
                  onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between p-6 text-left"
                >
                  <span className="text-sm font-semibold tracking-tight">
                    {faq.question || faq.q}
                  </span>
                  <motion.div
                    animate={{ rotate: isOpen ? 180 : 0 }}
                    transition={{ duration: 0.25 }}
                  >
                    <ChevronDown
                      className={`h-4.5 w-4.5 ${isOpen ? "text-[#7F45DA]" : "opacity-50"}`}
                    />
                  </motion.div>
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.25, ease: "easeInOut" }}
                      className="overflow-hidden"
                    >
                      <div
                        className={`px-6 pb-6 pt-1 text-xs leading-relaxed ${isDark ? "text-white/60" : "text-black/60"}`}
                      >
                        {faq.answer || faq.a}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </section>

      {/* CTA section */}
      <section className="relative py-32 overflow-hidden border-t border-white/5">
        {/* Glow effect */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -bottom-40 left-1/2 -translate-x-1/2 h-[400px] w-[800px] rounded-full bg-[radial-gradient(closest-side,rgba(127,69,218,0.18),transparent)] filter blur-3xl" />
        </div>

        <div className="relative mx-auto max-w-4xl px-6 text-center">
          <h2 className="font-display text-4xl sm:text-6xl font-bold tracking-tight leading-[0.98]">
            Grow your business
            <br />
            <span className="italic font-serif font-normal bg-gradient-to-r from-[#9BA5F4] via-white to-[#d4b8ff] bg-clip-text text-transparent">
              without operational friction.
            </span>
          </h2>
          <p
            className={`mt-6 text-sm max-w-lg mx-auto ${isDark ? "text-white/50" : "text-black/50"}`}
          >
            Ready to configure your workflows, build responsive client sites, and coordinate your
            studio on one operating system? Start today.
          </p>

          <div className="mt-8 flex flex-wrap justify-center items-center gap-4">
            <a
              href="/signup"
              className="inline-flex items-center gap-2 rounded-full bg-white text-black px-7 py-3.5 text-xs font-bold shadow-md hover:bg-white/90 transition-all"
            >
              Get Started Free
            </a>
            <a
              href="/book-demo"
              className={`inline-flex items-center gap-2 rounded-full border px-7 py-3.5 text-xs font-bold transition-all ${
                isDark ? "border-white/10 hover:bg-white/10" : "border-black/10 hover:bg-black/10"
              }`}
            >
              Schedule Sales Call
            </a>
          </div>
        </div>
      </section>

      {/* Footer */}
      <Footer />
    </div>
  );
}
