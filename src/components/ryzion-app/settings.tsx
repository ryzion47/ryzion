import { toast } from "sonner";
import { gstinProblem, normalizeGstin } from "@/lib/gst";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { startPlanCheckout, startStorageCheckout, type PlanCode } from "@/lib/checkout";
import { planMeetsMinimum, STORAGE_TIERS, storageChargePrice } from "@/lib/pricing.config";
import { mergeBusinessPlans } from "@/lib/pricing-display";
import { resolvePromotion } from "@/lib/promotion";
import { getPublicPricingData } from "@/lib/platform-admin.functions";
import {
  getStudioBranding,
  updateOrganizationLogo,
  requestLogoUploadUrl,
  ALLOWED_LOGO_MIME,
  MAX_LOGO_BYTES,
  type StudioBranding,
} from "@/lib/branding.functions";
import { Layout } from "./shell";
import {
  getStudioSettings,
  updateStudioSettings,
  updatePreferences,
  getSubscriptionDetails,
  updateSubscriptionPlan,
  createSubscriptionUpgradeOrder,
  createStorageAddonOrder,
  confirmStorageAddonPurchase,
} from "@/lib/settings.functions";

import { authErrorMessage } from "@/lib/auth-error";
import { ORG_CHANGED_EVENT } from "@/lib/org";
import { getOrCreateReferralCode } from "@/lib/referral.functions";
import {
  REFERRER_REWARD_MONTHS,
  REFEREE_REWARD_MONTHS,
  REWARD_CAP,
  REWARD_HOLD_DAYS,
} from "@/lib/referral";

import {
  User,
  Building2,
  Bell,
  Shield,
  CreditCard,
  Palette,
  Plug,
  Users2,
  Key,
  Globe,
  Loader2,
  LogOut,
  Image as ImageIcon,
  Gift,
  Copy,
  Check,
  LifeBuoy,
} from "lucide-react";

import { SupportCard } from "./support-card";
import { phoneProblem, websiteProblem } from "@/lib/contact-validation";

type Preferences = {
  two_factor: boolean;
  portal_branding: boolean;
  auto_invoicing: boolean;
  marketplace_listing: boolean;
  copilot_enabled: boolean;
  /** Missing on profiles saved before it existed; missing means on. */
  client_downloads?: boolean;
};

// The save schema (updatePreferences) requires all five keys, but a profile's stored
// `preferences` JSON can be null or partial (older rows, seeded data). Merge these defaults
// UNDER whatever is stored so every key is present — stored values always win, nothing the
// studio already set is overwritten. Defaults match how the readers interpret a missing value:
// branding and auto-invoicing are treated as on unless explicitly false.
const DEFAULT_PREFERENCES: Preferences = {
  two_factor: false,
  portal_branding: true,
  auto_invoicing: true,
  marketplace_listing: false,
  copilot_enabled: false,
};

/** What getSubscriptionDetails returns. Every field but `plan` is null on a workspace
 *  with no subscriptions row — a trial, a superadmin grant, or seeded data. */
type SubscriptionDetails = {
  plan: string;
  status: string | null;
  billingPeriod: "monthly" | "yearly" | null;
  purchasedAt: string | null;
  renewsAt: string | null;
  daysRemaining: number | null;
  amount: number | null;
  founderStatus: boolean;
  storageGb: number | null;
  includedStorageGb: number | null;
  storageExpiresAt: string | null;
};

const fmtDate = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "—";

type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  studio: string | null;
  company_type: string | null;
  legal_name: string | null;
  gstin: string | null;
  phone: string | null;
  address: string | null;
  website: string | null;
  preferences: Preferences;
  avatar_url: string | null;
  recommended_plan: string | null;
};

// `minPlan` marks a section whose contents are gated, and is the dbKey of the lowest business
// plan that unlocks it (see BUSINESS_PLANS in pricing.config). A section with no minPlan is
// on every plan, including FREE. Only boundaries the product already draws are marked here —
// Integrations stays unmarked because Razorpay is core to every plan while WhatsApp and SMS
// are Growth, so a single badge on that section would be wrong either way it was written.
const groups: {
  icon: typeof Building2;
  label: string;
  desc: string;
  minPlan?: string;
}[] = [
  { icon: Building2, label: "Studio", desc: "Business info, legal, brand" },
  { icon: User, label: "Account", desc: "Your name, email, phone" },
  { icon: Bell, label: "Preferences", desc: "Portal branding, auto-invoicing" },
  { icon: CreditCard, label: "Billing & plan", desc: "Ryzion OS subscription" },
  { icon: Plug, label: "Integrations", desc: "Razorpay, WhatsApp, Zoom" },
  // The section renders only the change-password card (breach-checked) — there is no 2FA or
  // session-log view, so the description names what is actually there. "Sign out of all devices"
  // lives in the Studio tab's Danger zone.
  { icon: Shield, label: "Security", desc: "Password & breach checks" },
  // Both sections say only what exists: a dark/light toggle, and ₹ + IST (ISSUE-047).
  { icon: Palette, label: "Appearance", desc: "Dark or light theme" },
  { icon: Globe, label: "Localization", desc: "Currency, time zone" },
  // Creator is a single admin seat, so there is nobody to manage until Studio.
  { icon: Users2, label: "Team & roles", desc: "Members, roles, permissions", minPlan: "STUDIO" },
  // The section body has said "available on the Growth plan" all along; this makes the nav agree.
  { icon: Key, label: "API & webhooks", desc: "Programmatic access", minPlan: "GROWTH" },
  // Referrals is appended last on purpose: the section bodies switch on the array INDEX
  // (active === N), so inserting mid-list would silently shift every section after it by one.
  // Available on every plan — anyone can share a code; the reward rules decide who earns.
  { icon: Gift, label: "Refer & earn", desc: "Your code, link and rewards" },
  // Appended last for the same INDEX-switch reason as above. Reachable on every plan (and even on
  // an expired trial, via requireSupabaseAuthAllowExpired on createSupportTicket).
  { icon: LifeBuoy, label: "Help & support", desc: "Contact support, open a ticket" },
];

// Preferences mixes plans inside one section, so the rows carry their own marks rather than
// the section carrying a single misleading one. Only toggles that actually drive behaviour are
// surfaced: `two_factor` and `marketplace_listing` had no reader anywhere in the app (a green
// switch that changed nothing), so they are no longer shown — their keys stay in the stored
// preferences object so existing rows keep validating, they are just not offered in the UI.
// Each row's `minPlan` is the real gate the feature enforces server-side: portal_branding is
// read on every plan but only meaningful once a logo exists (Studio); auto_invoicing only fires
// on Growth+ (orgHasAutomation). `copilot_enabled` is hidden too: Copilot is gated by plan
// (permissions.ts), and nothing read the switch (QA 24 Dec run 2, ISSUE-045/046).
const PREF_ROWS: {
  key: keyof Preferences;
  label: string;
  desc: string;
  minPlan?: string;
  /** The value when the profile has never saved this switch. */
  defaultOn?: boolean;
}[] = [
  {
    key: "portal_branding",
    label: "Client portal branding",
    desc: "Show your studio logo on client pages",
    minPlan: "STUDIO",
  },
  {
    key: "auto_invoicing",
    label: "Auto-invoicing",
    desc: "When a client signs, save the signed quotation and booking invoice as PDFs",
    minPlan: "GROWTH",
  },
  {
    key: "client_downloads",
    label: "Client photo downloads",
    desc: "Let clients download full-resolution photos from their portal",
    defaultOn: true,
  },
];

/** A switch's effective state: what's saved, else its default. */
function prefOn(prefs: Preferences, key: keyof Preferences): boolean {
  const saved = prefs[key];
  if (typeof saved === "boolean") return saved;
  return PREF_ROWS.find((r) => r.key === key)?.defaultOn ?? false;
}

/**
 * Marks a setting with the plan it needs. Renders nothing for ungated settings, a muted tag
 * when the workspace already has the plan, and a brand-coloured one when it does not — so the
 * badge reads as information on a plan that has it and as a prompt on a plan that does not.
 */
function PlanTag({ required, current }: { required?: string; current: string }) {
  if (!required) return null;
  const has = planMeetsMinimum(current, required);
  const label = required.charAt(0) + required.slice(1).toLowerCase();
  return (
    <span
      className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide ${
        has
          ? "border-white/10 bg-white/5 text-white/40"
          : "border-[var(--op-brand)]/30 bg-[var(--op-brand)]/10 text-[#a8bcff]"
      }`}
      title={has ? `Included in your ${label} plan` : `Requires the ${label} plan`}
    >
      {label}
    </span>
  );
}

export function SettingsPage() {
  const load = useServerFn(getStudioSettings);
  const saveStudio = useServerFn(updateStudioSettings);
  const savePrefs = useServerFn(updatePreferences);

  const getSub = useServerFn(getSubscriptionDetails);
  const updateSub = useServerFn(updateSubscriptionPlan);
  const createUpgradeOrder = useServerFn(createSubscriptionUpgradeOrder);
  const createStorageOrder = useServerFn(createStorageAddonOrder);
  const confirmStorage = useServerFn(confirmStorageAddonPurchase);

  const search = useSearch({ strict: false }) as any;
  // Deep-link targets, so a button elsewhere can jump straight to a tab. Indices track the
  // `groups` order above — Refer & earn is the last entry.
  const initialTab = search?.tab === "billing" ? 3 : search?.tab === "refer" ? 10 : 0;
  const [active, setActive] = useState(initialTab);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  // Subscription plan states
  const [currentPlan, setCurrentPlan] = useState("FREE");
  const [updatingPlan, setUpdatingPlan] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionDetails | null>(null);
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "yearly">(
    search?.billing === "monthly" ? "monthly" : "yearly",
  );
  const [purchasingPack, setPurchasingPack] = useState<string | null>(null);

  // The same payload the public /pricing page reads, so the compare-plans cards below
  // quote what that page quotes and what checkout charges — including anything the
  // Control Center has edited. Until the payload lands, mergeBusinessPlans falls back
  // to pricing.config, which is also what the billing paths price from.
  const fetchPricing = useServerFn(getPublicPricingData);
  const { data: dbPricing } = useQuery({
    queryKey: ["public-pricing"],
    queryFn: () => fetchPricing(),
    staleTime: 5 * 60 * 1000,
  });

  // The server's verdict on whether the founder offer is live, not a local guess: it
  // decides both the price shown here and the price charged at checkout.
  const offerLive = dbPricing?.offerLive !== false;
  const promos = dbPricing?.promotions?.length ? dbPricing.promotions : undefined;
  const businessPlans = mergeBusinessPlans(dbPricing?.plans, offerLive);

  // The yearly saving the campaign actually applies, read rather than hardcoded — the
  // public page advertised a flat 20% while charging 25% off, and this section should
  // not reintroduce the same mismatch.
  const annualDiscountPct =
    resolvePromotion("studio", "yearly", {}, offerLive, promos).annualDiscountApplied || 0;

  // Storage packs the Control Center is selling, falling back to the config. The
  // quote-only tier (-1) is dropped: there is nothing to charge, so nothing to click.
  const storagePacks = (
    dbPricing?.storagePacks?.length
      ? dbPricing.storagePacks.map((p: any) => ({
          id: String(p.code).toLowerCase(),
          size: p.size_gb >= 1000 ? `${p.size_gb / 1000} TB` : `${p.size_gb} GB`,
          sizeGb: p.size_gb,
          priceMonthly: p.price_monthly,
          priceYearly: p.price_yearly,
        }))
      : STORAGE_TIERS
  ).filter((p: { priceMonthly: number }) => p.priceMonthly > 0);

  // A studio on the yearly cycle is charged the pack's yearly price, so that is the
  // number its tiles must show. Quoting the monthly rate to a yearly customer would put
  // ₹199 on screen and ₹1,791 through their card. The fallback mirrors what the server
  // charges when the packs table has no yearly column seeded: twelve months less 25%.
  const storagePrice = (pack: { priceMonthly: number; priceYearly?: number }) =>
    (subscription?.billingPeriod ?? "monthly") === "yearly"
      ? (pack.priceYearly ?? storageChargePrice(pack.priceMonthly, "yearly"))
      : pack.priceMonthly;

  const planUpper = currentPlan.toUpperCase();
  const isFreePlan = planUpper === "FREE";
  const planLabel = isFreePlan
    ? "Free Tier"
    : `${planUpper.charAt(0)}${planUpper.slice(1).toLowerCase()} Plan`;
  const planInitial = planUpper.charAt(0);
  // 7 days is the window the renewal notice in the shell already uses.
  const isExpiring =
    subscription?.daysRemaining !== null && (subscription?.daysRemaining ?? 99) <= 7;

  // What the studio can actually store today: the add-on total once one has been bought,
  // otherwise the plan's included GB. Mirrors resolveStorageAllowanceMb, which is what
  // the upload path enforces — a different number here would be a promise the app breaks.
  const currentStorageGb =
    subscription?.storageGb && subscription.storageGb > 0
      ? subscription.storageGb
      : (subscription?.includedStorageGb ?? 0);

  // The active add-on (if any), so the UI can show its renewal date and offer a Renew that
  // extends the same pack rather than stacking another one. getSubscriptionDetails only returns
  // storageGb while the add-on is still in force, so storageExpiresAt here is a live add-on.
  const activeAddonGb =
    subscription?.storageGb && subscription.includedStorageGb
      ? subscription.storageGb - subscription.includedStorageGb
      : 0;
  const activeAddonPack =
    activeAddonGb > 0
      ? STORAGE_TIERS.find((t) => t.sizeGb === activeAddonGb && t.priceMonthly > 0)
      : undefined;
  const storageExpiresAt = subscription?.storageExpiresAt ?? null;

  // Shared with the trial-expired paywall in shell.tsx. This was two near-identical
  // 70-line handlers inline in the plan cards before the paywall needed a third copy.
  const beginUpgrade = (plan: PlanCode) => {
    setUpdatingPlan(plan);
    void startPlanCheckout({
      plan,
      // What the toggle above the cards is set to, so a customer is charged the cycle
      // they were quoted. This was pinned to "yearly" while the card showed a monthly
      // price, which meant clicking a ₹998/month card opened a ₹8,982 checkout.
      billing: billingPeriod,
      createOrder: createUpgradeOrder,
      verifyPayment: updateSub,
      prefill: {
        name: profile?.full_name || "",
        email: profile?.email || "",
        contact: profile?.phone || "",
      },
      onSuccess: (upgraded) => {
        setCurrentPlan(upgraded);
        void refreshSubscription();
        toast.success(
          `Successfully upgraded to ${upgraded === "CREATOR" ? "Creator" : "Studio"} Plan!`,
        );
      },
      onError: (message) => toast.error(message),
      onFinally: () => setUpdatingPlan(null),
    });
  };

  const buyStorage = (packId: string, sizeLabel: string) => {
    setPurchasingPack(packId);
    void startStorageCheckout({
      pack: packId,
      createOrder: createStorageOrder,
      confirmPurchase: confirmStorage,
      prefill: {
        name: profile?.full_name || "",
        email: profile?.email || "",
        contact: profile?.phone || "",
      },
      onSuccess: ({ totalGb }) => {
        void refreshSubscription();
        toast.success(`${sizeLabel} added. Your studio now has ${totalGb} GB.`);
      },
      onError: (message) => toast.error(message),
      onFinally: () => setPurchasingPack(null),
    });
  };

  // Renew the active add-on: extends its cycle without adding more GB (server-enforced via the
  // `renew` flag), so the studio keeps the same allocation for another month/year.
  const renewStorage = (packId: string, sizeLabel: string) => {
    setPurchasingPack(packId);
    void startStorageCheckout({
      pack: packId,
      renew: true,
      createOrder: createStorageOrder,
      confirmPurchase: confirmStorage,
      prefill: {
        name: profile?.full_name || "",
        email: profile?.email || "",
        contact: profile?.phone || "",
      },
      onSuccess: () => {
        void refreshSubscription();
        toast.success(`${sizeLabel} renewed.`);
      },
      onError: (message) => toast.error(message),
      onFinally: () => setPurchasingPack(null),
    });
  };

  const refreshSubscription = async () => {
    const sub = (await getSub()) as SubscriptionDetails;
    setSubscription(sub);
    setCurrentPlan(sub.plan || "FREE");
    return sub;
  };

  const loadProfile = async () => {
    setLoadError(false);
    try {
      const p = (await load()) as unknown as Profile | null;
      // Fill any missing preference keys so the toggles never read `undefined` and every save
      // carries the full set the schema requires. Stored values win over the defaults.
      setProfile(
        p ? { ...p, preferences: { ...DEFAULT_PREFERENCES, ...(p.preferences ?? {}) } } : p,
      );
      const sub = await refreshSubscription();
      // Open on the cycle the studio is actually paying for, so the prices on screen are
      // the ones they recognise from their own invoice. Yearly for anyone with no
      // subscription yet, which is what the cards quoted before this toggle existed.
      //
      // A cycle named in the URL wins: /pricing has always linked here with
      // `?tab=billing&plan=…&billing=…` (PricingPage.tsx), and until now this page ignored
      // it — a customer who picked Monthly there landed on Yearly prices.
      if (search?.billing !== "monthly" && search?.billing !== "yearly" && sub.billingPeriod) {
        setBillingPeriod(sub.billingPeriod);
      }
    } catch (err) {
      // Without this, a failed/timed-out load left `profile` null forever and the panel spun
      // endlessly (the blank Settings panel). Surface an error with a retry instead.
      console.error("Failed to load settings:", err);
      setLoadError(true);
    }
  };

  useEffect(() => {
    void loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function commitStudio(patch: Partial<Profile>): Promise<boolean> {
    if (!profile) return false;
    setProfile({ ...profile, ...patch });
    setSaving(true);
    try {
      const res = await saveStudio({ data: patch as any });
      setSavedAt(Date.now());
      // The server tidies some values (a bare "studio.com" becomes https://studio.com).
      if (res && "website" in patch) setProfile((p) => (p ? { ...p, website: res.website } : p));
      // A new studio name renames the workspace: refresh the sidebar's workspace name.
      if (res?.workspaceRenamed) window.dispatchEvent(new Event(ORG_CHANGED_EVENT));
      else if (res?.workspaceRenamed === false)
        toast.warning(
          "Saved to your profile. Only the workspace owner or an admin can change the studio name clients see.",
        );
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save. Please try again.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function togglePref(key: keyof Preferences) {
    if (!profile) return;
    const row = PREF_ROWS.find((r) => r.key === key);
    // Not until the plan is known: it starts as FREE while loading.
    if (row?.minPlan && !subscription) return;
    // A switch for a feature the plan doesn't include did nothing when flipped: the server only
    // runs auto-invoicing on Growth, yet Studio could switch it on (QA 26 Dec, ISSUE-083).
    if (row?.minPlan && !planMeetsMinimum(currentPlan, row.minPlan)) {
      const planName = row.minPlan.charAt(0) + row.minPlan.slice(1).toLowerCase();
      toast.info(`${row.label} is part of the ${planName} plan`, {
        description: "Your current plan doesn't include it, so this switch has no effect.",
      });
      return;
    }
    const before = profile;
    const nextOn = !prefOn(profile.preferences, key);
    const prefs = { ...profile.preferences, [key]: nextOn };
    setProfile({ ...profile, preferences: prefs });
    setSaving(true);
    try {
      await savePrefs({ data: { preferences: prefs } });
      setSavedAt(Date.now());
      // It saved silently before; say so where the switch was flipped.
      toast.success(`${row?.label ?? "Setting"} turned ${nextOn ? "on" : "off"}`);
    } catch {
      setProfile(before);
      toast.error("Couldn't save that change. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function signOut() {
    const host = typeof window !== "undefined" ? window.location.hostname : "ryzionos.com";
    const { getDomainUrl, shouldUseSubdomains } = await import("../../lib/domain");
    if (shouldUseSubdomains(host)) {
      window.location.href = `${getDomainUrl("login", host)}/logout`;
    } else {
      await supabase.auth.signOut();
      window.location.href = "/login";
    }
  }

  const initials = (profile?.studio || profile?.full_name || profile?.email || "R")
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <Layout activePath="/app/settings" breadcrumb={["Studio", "Settings"]}>
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">Settings</h1>
          <p className="mt-2 text-sm text-white/50">
            Manage your studio, team and workspace preferences
            {saving && (
              <span className="ml-2 inline-flex items-center gap-1 text-white/40">
                <Loader2 className="h-3 w-3 animate-spin" />
                Saving…
              </span>
            )}
            {!saving && savedAt && <span className="ml-2 text-emerald-300/70">Saved</span>}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <nav className="space-y-1">
          {groups.map((g, i) => (
            <button
              key={g.label}
              onClick={() => setActive(i)}
              className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition ${active === i ? "border-[var(--op-brand)]/40 bg-[var(--op-brand)]/8" : "border-white/5 bg-white/[0.02] hover:border-[var(--op-line-strong)] hover:bg-white/[0.04]"}`}
            >
              <g.icon
                className={`mt-0.5 h-4 w-4 ${active === i ? "text-[#a8bcff]" : "text-white/50"}`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{g.label}</span>
                  <PlanTag required={g.minPlan} current={currentPlan} />
                </div>
                <div className="mt-0.5 text-[11px] text-white/40">{g.desc}</div>
              </div>
            </button>
          ))}
        </nav>

        <div className="space-y-6">
          {profile === null && loadError ? (
            <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] text-center">
              <p className="text-sm text-white/60">Couldn&apos;t load your settings.</p>
              <button
                onClick={() => void loadProfile()}
                className="rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-4 py-2 text-xs font-medium text-white/80 hover:bg-white/10"
              >
                Retry
              </button>
            </div>
          ) : profile === null ? (
            <div className="flex h-64 items-center justify-center rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03]">
              <Loader2 className="h-5 w-5 animate-spin text-white/40" />
            </div>
          ) : (
            <>
              {/* Studio card — always visible on Studio + Account */}
              {(active === 0 || active === 1) && (
                <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
                  <div className="mb-6 flex items-center gap-4">
                    <div className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-[var(--op-brand)] to-purple-500 text-lg font-semibold text-white">
                      {initials}
                    </div>
                    <div>
                      <div className="text-lg font-medium">
                        {profile.studio || "Untitled Studio"}
                      </div>
                      <div className="text-xs text-white/50">
                        {profile.email}
                        {/* The organization's real plan, not profiles.recommended_plan —
                            that column only ever held onboarding's suggestion, and
                            onboarding no longer recommends a plan at all. */}
                        {currentPlan && <> · {currentPlan} plan</>}
                      </div>
                    </div>
                    <button
                      onClick={signOut}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>

                  {active === 0 && <StudioLogoRow />}

                  {/* Account is about you; the studio's business details live under Studio.
                      It used to repeat every Studio field (ISSUE-046). */}
                  {active === 1 ? (
                    <div className="grid gap-4 md:grid-cols-2">
                      <StudioField
                        label="Your name"
                        value={profile.full_name ?? ""}
                        onCommit={(v) => commitStudio({ full_name: v })}
                      />
                      <StudioField
                        label="Phone"
                        value={profile.phone ?? ""}
                        onCommit={(v) => commitStudio({ phone: v.trim() || null })}
                        validate={phoneProblem}
                        inputMode="tel"
                        placeholder="+91 98765 43210"
                      />
                      <div className="md:col-span-2 rounded-2xl border border-white/5 bg-white/[0.02] p-4 text-xs">
                        <div className="text-white/40">Sign-in email</div>
                        <div className="mt-1 text-sm text-white/90">{profile.email}</div>
                        <p className="mt-2 text-white/45">
                          To change it, write to us from{" "}
                          <button
                            type="button"
                            onClick={() => setActive(11)}
                            className="underline underline-offset-2 hover:text-white"
                          >
                            Help &amp; support
                          </button>
                          .
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-4 md:grid-cols-2">
                      <StudioField
                        label="Studio name"
                        value={profile.studio ?? ""}
                        onCommit={(v) => commitStudio({ studio: v })}
                      />
                      <StudioField
                        label="Your name"
                        value={profile.full_name ?? ""}
                        onCommit={(v) => commitStudio({ full_name: v })}
                      />
                      <StudioField
                        label="Legal name"
                        value={profile.legal_name ?? ""}
                        onCommit={(v) => commitStudio({ legal_name: v || null })}
                      />
                      <StudioField
                        label="GSTIN"
                        value={profile.gstin ?? ""}
                        onCommit={(v) => commitStudio({ gstin: v ? normalizeGstin(v) : null })}
                        validate={(v) => (v.trim() ? gstinProblem(v) : null)}
                        placeholder="27AAPFU0939F1ZV"
                      />
                      <StudioField
                        label="Phone"
                        value={profile.phone ?? ""}
                        onCommit={(v) => commitStudio({ phone: v.trim() || null })}
                        validate={phoneProblem}
                        inputMode="tel"
                        placeholder="+91 98765 43210"
                      />
                      <StudioField
                        label="Website"
                        value={profile.website ?? ""}
                        onCommit={(v) => commitStudio({ website: v.trim() || null })}
                        validate={websiteProblem}
                        inputMode="url"
                        placeholder="studio.com"
                      />
                      <div className="md:col-span-2">
                        <StudioField
                          label="Address"
                          value={profile.address ?? ""}
                          onCommit={(v) => commitStudio({ address: v || null })}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Preferences */}
              {(active === 0 || active === 2) && (
                <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
                  <h2 className="mb-4 text-sm font-medium">Preferences</h2>
                  <div className="space-y-2 text-sm">
                    {PREF_ROWS.map((r) => {
                      // Locked only once the plan has loaded; before that it reads as FREE and
                      // every gated switch flashed off.
                      const locked =
                        !!r.minPlan && !!subscription && !planMeetsMinimum(currentPlan, r.minPlan);
                      // Off when locked: the feature doesn't run on this plan, whatever was saved.
                      const on = !locked && prefOn(profile.preferences, r.key);
                      return (
                        <button
                          key={r.key}
                          type="button"
                          // A switch, announced with its state (ISSUE-047).
                          role="switch"
                          aria-checked={!!on}
                          aria-disabled={locked || undefined}
                          onClick={() => togglePref(r.key)}
                          className={`flex w-full items-center justify-between rounded-2xl border border-white/5 bg-white/[0.02] p-4 text-left transition ${
                            locked ? "cursor-not-allowed opacity-60" : "hover:border-white/20"
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span>{r.label}</span>
                              <PlanTag required={r.minPlan} current={currentPlan} />
                            </div>
                            <div className="text-[11px] text-white/40">{r.desc}</div>
                          </div>
                          <span
                            aria-hidden
                            className={`relative h-5 w-9 shrink-0 rounded-full ${on ? "bg-emerald-400" : "bg-white/10"}`}
                          >
                            <span
                              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${on ? "left-4" : "left-0.5"}`}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Section-specific placeholders that clearly state they route elsewhere */}
              {active === 3 && (
                <div className="space-y-6">
                  {/* Studio Plan Banner
                      The status block used to say "Active billing cycle" on every paid plan
                      and nothing else — no cycle, no dates. These four facts all come from
                      the subscriptions row, and each renders "—" rather than a guess when
                      the workspace has no such row (trial, superadmin grant, seeded data). */}
                  <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6 backdrop-blur-xl">
                    <h2 className="text-base font-semibold text-white/90">Subscription</h2>
                    <p className="text-xs text-white/40 mt-1">
                      Current subscription status and plan boundaries.
                    </p>

                    <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/5 bg-white/[0.01] p-4">
                      <div className="flex items-center gap-3">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-500 to-indigo-600 text-white font-semibold">
                          {planInitial}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-white/90">{planLabel}</span>
                            {subscription?.billingPeriod && (
                              <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-white/50">
                                {subscription.billingPeriod === "yearly" ? "Yearly" : "Monthly"}
                              </span>
                            )}
                            {subscription?.founderStatus && (
                              <span className="rounded-md border border-purple-500/30 bg-purple-500/10 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-purple-300">
                                Founder
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-white/40 mt-0.5">
                            {isFreePlan
                              ? "Your studio is currently on the free version"
                              : subscription?.amount
                                ? `₹${subscription.amount.toLocaleString("en-IN")} per ${
                                    subscription.billingPeriod === "yearly" ? "year" : "month"
                                  }`
                                : "Active billing cycle"}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          isExpiring
                            ? "bg-amber-400/10 text-amber-300"
                            : "bg-emerald-400/10 text-emerald-400"
                        }`}
                      >
                        {subscription?.status || (isFreePlan ? "Free" : "Active")}
                      </span>
                    </div>

                    {!isFreePlan && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        <div className="rounded-2xl border border-white/5 bg-white/[0.01] p-4">
                          <div className="text-[10px] uppercase tracking-wider text-white/35">
                            Purchased on
                          </div>
                          <div className="mt-1 text-sm font-semibold text-white/85">
                            {fmtDate(subscription?.purchasedAt)}
                          </div>
                        </div>
                        <div className="rounded-2xl border border-white/5 bg-white/[0.01] p-4">
                          <div className="text-[10px] uppercase tracking-wider text-white/35">
                            {/* Nothing in this codebase auto-charges: renews_at is the date the
                                plan stops, not the date a card gets billed. Calling it "Renews
                                on" would promise a charge that never happens. */}
                            Valid until
                          </div>
                          <div className="mt-1 text-sm font-semibold text-white/85">
                            {fmtDate(subscription?.renewsAt)}
                          </div>
                        </div>
                        <div className="rounded-2xl border border-white/5 bg-white/[0.01] p-4">
                          <div className="text-[10px] uppercase tracking-wider text-white/35">
                            Days remaining
                          </div>
                          <div
                            className={`mt-1 text-sm font-semibold ${
                              isExpiring ? "text-amber-300" : "text-white/85"
                            }`}
                          >
                            {subscription?.daysRemaining === null ||
                            subscription?.daysRemaining === undefined
                              ? "—"
                              : `${subscription.daysRemaining} days`}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Compare Plans Header + billing cycle toggle */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-medium text-white/70">Compare Plans</h3>
                    <div className="flex items-center gap-3">
                      <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.02] p-1">
                        {(["monthly", "yearly"] as const).map((period) => (
                          <button
                            key={period}
                            onClick={() => setBillingPeriod(period)}
                            className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold capitalize transition ${
                              billingPeriod === period
                                ? "bg-white/[0.12] text-white"
                                : "text-white/45 hover:text-white/70"
                            }`}
                          >
                            {period}
                          </button>
                        ))}
                      </div>
                      {annualDiscountPct > 0 && (
                        <span className="text-[11px] font-semibold text-emerald-400">
                          Save {annualDiscountPct}% yearly
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Plan Cards Grid
                      Rendered from mergeBusinessPlans + resolvePromotion — the same two
                      sources /pricing uses — rather than a fourth hand-written copy of the
                      numbers. As hardcoded JSX these cards had drifted to ₹374 struck from
                      ₹599, "3 Team Seats" and "Bring Your Own Storage" while the config,
                      the public page and every billing path used ₹998 struck from ₹1,098,
                      one seat and 500 GB included. */}
                  <div className="grid gap-6 grid-cols-1 md:grid-cols-2 xl:grid-cols-4">
                    {businessPlans.map((plan) => {
                      const isStudio = plan.id === "studio";
                      // Growth and Enterprise are not sellable yet — checkout only accepts
                      // CREATOR and STUDIO (see PlanCode in lib/checkout).
                      const isComingSoon = plan.id === "growth" || plan.id === "enterprise";
                      const isCurrent = currentPlan.toUpperCase() === plan.dbKey;
                      // Priced for whichever cycle the toggle is on — and beginUpgrade checks
                      // out on that same cycle, so the card and the Razorpay modal always
                      // agree. Yearly is quoted per month with the annual total spelled out
                      // beneath, exactly as /pricing does it.
                      const pricing = resolvePromotion(
                        plan.id,
                        billingPeriod,
                        {},
                        offerLive,
                        promos,
                      );
                      const isCustom = pricing.finalPrice === -1;
                      const perMonth =
                        billingPeriod === "yearly"
                          ? Math.round(pricing.finalPrice / 12)
                          : pricing.finalPrice;
                      const strikePerMonth =
                        billingPeriod === "yearly"
                          ? Math.round(pricing.originalPrice / 12)
                          : pricing.originalPrice;
                      const eyebrow =
                        plan.id === "creator"
                          ? "Best for Freelancers"
                          : plan.id === "studio"
                            ? "Most Popular"
                            : plan.id === "growth"
                              ? "Advanced Scale"
                              : "Enterprise Grade";

                      return (
                        <div
                          key={plan.id}
                          className={`relative flex flex-col rounded-3xl border p-6 backdrop-blur-xl transition-all duration-300 ${
                            isStudio
                              ? isCurrent
                                ? "border-purple-500 bg-purple-500/[0.03] shadow-[0_0_35px_-5px_rgba(127,69,218,0.15)]"
                                : "border-purple-500/25 bg-white/[0.01] hover:border-purple-500/50 hover:bg-white/[0.02]"
                              : isCurrent
                                ? "border-white/20 bg-white/[0.03] shadow-[0_0_25px_-5px_rgba(255,255,255,0.05)]"
                                : "border-white/5 bg-white/[0.01] hover:border-white/10 hover:bg-white/[0.02]"
                          }`}
                        >
                          {isStudio && (
                            <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-purple-600 px-3.5 py-0.5 text-[9px] font-bold text-white tracking-widest uppercase">
                              STUDIO SELECTION
                            </span>
                          )}

                          <div className="flex items-center justify-between">
                            <span
                              className={`text-xs font-semibold uppercase tracking-wider ${
                                isStudio ? "text-purple-400" : "text-white/40"
                              }`}
                            >
                              {eyebrow}
                            </span>
                            {pricing.founderStatus && (
                              <span className="rounded-full border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 text-[9px] font-semibold text-purple-400 tracking-wider">
                                FOUNDER
                              </span>
                            )}
                          </div>
                          <h4 className="text-2xl font-bold text-white mt-3">{plan.name}</h4>
                          <p className="text-xs text-white/40 mt-1 min-h-[32px]">
                            {plan.description}
                          </p>

                          <div className="mt-4 min-h-[56px]">
                            {isCustom ? (
                              <>
                                <span className="text-3xl font-bold text-white">Custom</span>
                                <div className="text-[10px] text-white/40 mt-1 font-medium">
                                  Billed annually • Custom quotes
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="flex items-baseline gap-1.5">
                                  <span className="text-3xl font-bold text-white">
                                    ₹{perMonth.toLocaleString("en-IN")}
                                  </span>
                                  {strikePerMonth > perMonth && (
                                    <span className="text-xs text-white/40 line-through">
                                      ₹{strikePerMonth.toLocaleString("en-IN")}
                                    </span>
                                  )}
                                  <span className="text-xs text-white/40">/ month</span>
                                </div>
                                {billingPeriod === "yearly" ? (
                                  <div className="text-[10px] text-emerald-400 mt-1 font-medium">
                                    Billed annually (₹{pricing.finalPrice.toLocaleString("en-IN")}
                                    /yr)
                                    {pricing.annualDiscountApplied > 0 &&
                                      ` • Save ${pricing.annualDiscountApplied}%`}
                                  </div>
                                ) : (
                                  <div className="text-[10px] text-white/40 mt-1 font-medium">
                                    Billed monthly
                                  </div>
                                )}
                              </>
                            )}
                          </div>

                          {/* Main Metrics */}
                          {/* Label and value wrap onto two lines when the card is narrow; at 1024
                              "1 Organization" spilled out of the box (QA 25 Dec, ISSUE-064). */}
                          <div className="mt-4 rounded-xl border border-white/5 bg-white/[0.02] p-3 text-[11px] text-white/70 space-y-1">
                            {[
                              ["Organizations", plan.limits.orgs],
                              ["Team seats", plan.limits.team],
                              ["Active clients", plan.limits.clients],
                              ["Active events", plan.limits.events],
                            ].map(([label, value]) => (
                              <div key={label} className="flex flex-wrap justify-between gap-x-2">
                                <span>{label}:</span>
                                <span className="min-w-0 break-words text-right font-semibold text-white">
                                  {value}
                                </span>
                              </div>
                            ))}
                          </div>

                          {/* Feature List */}
                          <ul className="mt-5 space-y-2 text-[11px] text-white/60 flex-1 border-t border-white/5 pt-4">
                            {plan.features.map((feature) => (
                              <li
                                key={feature}
                                className={`flex items-center gap-2 ${
                                  feature.startsWith("Everything in")
                                    ? "font-medium text-purple-300"
                                    : ""
                                }`}
                              >
                                <span className="text-purple-400">✓</span> {feature}
                              </li>
                            ))}
                            <li className="text-white/30 text-[10px] italic pt-1">
                              Storage: {plan.storageDesc}
                            </li>
                          </ul>

                          <button
                            onClick={() =>
                              !isComingSoon && !isCurrent && beginUpgrade(plan.dbKey as PlanCode)
                            }
                            disabled={isComingSoon || isCurrent || updatingPlan !== null}
                            className={`mt-6 w-full rounded-xl py-2.5 text-xs font-semibold transition ${
                              isComingSoon || isCurrent
                                ? "bg-white/5 text-white/40 cursor-default"
                                : isStudio
                                  ? "bg-purple-600 hover:bg-purple-500 text-white shadow-lg shadow-purple-600/20"
                                  : "bg-white/[0.08] hover:bg-white/15 text-white"
                            }`}
                          >
                            {isComingSoon
                              ? "Coming Soon"
                              : updatingPlan === plan.dbKey
                                ? "Updating..."
                                : isCurrent
                                  ? "Current Plan"
                                  : // A cheaper plan than the current one isn't an upgrade
                                    // ("Upgrade to Creator" on Studio, QA 26 Dec, ISSUE-083).
                                    planMeetsMinimum(currentPlan, plan.dbKey)
                                    ? `Switch to ${plan.name}`
                                    : `Upgrade to ${plan.name}`}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Storage add-ons
                      Extra storage could only ever be bought during signup, bundled into the
                      plan order. A studio that filled up afterwards had nowhere to buy more —
                      the two buttons on the Storage page were wired to nothing. This is that
                      path. The charge is for the studio's own billing cycle, resolved on the
                      server from its subscription rather than from anything sent here. */}
                  {!isFreePlan && (
                    <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6 backdrop-blur-xl">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-base font-semibold text-white/90">Add storage</h3>
                          <p className="text-xs text-white/40 mt-1">
                            Top up your studio's allocation at any time. Added instantly once
                            payment clears.
                          </p>
                        </div>
                        <div className="rounded-2xl border border-white/5 bg-white/[0.02] px-4 py-2 text-right">
                          <div className="text-[10px] uppercase tracking-wider text-white/35">
                            Current allocation
                          </div>
                          <div className="text-sm font-semibold text-white/85">
                            {currentStorageGb >= 1000
                              ? `${(currentStorageGb / 1000).toFixed(currentStorageGb % 1000 ? 1 : 0)} TB`
                              : `${currentStorageGb} GB`}
                          </div>
                        </div>
                      </div>

                      {activeAddonPack && storageExpiresAt && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/5 bg-white/[0.02] px-4 py-3">
                          <div className="text-xs text-white/60">
                            {activeAddonPack.size} add-on renews on{" "}
                            <span className="font-semibold text-white/85">
                              {fmtDate(storageExpiresAt)}
                            </span>
                            . It reverts to your plan's included storage if not renewed.
                          </div>
                          <button
                            onClick={() => renewStorage(activeAddonPack.id, activeAddonPack.size)}
                            disabled={purchasingPack !== null}
                            className={`rounded-xl border px-4 py-2 text-[11px] font-semibold uppercase tracking-wider transition ${
                              purchasingPack === activeAddonPack.id
                                ? "border-purple-500/50 bg-purple-500/10 text-purple-200"
                                : "border-white/15 text-white/80 hover:border-white/30 hover:bg-white/[0.04]"
                            } ${purchasingPack !== null && purchasingPack !== activeAddonPack.id ? "opacity-40" : ""}`}
                          >
                            {purchasingPack === activeAddonPack.id ? "Opening…" : "Renew now"}
                          </button>
                        </div>
                      )}

                      <div className="mt-5 grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
                        {storagePacks.map((pack: any) => {
                          const cycleLabel =
                            (subscription?.billingPeriod ?? "monthly") === "yearly" ? "yr" : "mo";
                          return (
                            <button
                              key={pack.id}
                              onClick={() => buyStorage(pack.id, pack.size)}
                              disabled={purchasingPack !== null}
                              className={`rounded-2xl border p-4 text-left transition ${
                                purchasingPack === pack.id
                                  ? "border-purple-500/50 bg-purple-500/10"
                                  : "border-white/5 bg-white/[0.01] hover:border-white/20 hover:bg-white/[0.03]"
                              } ${purchasingPack !== null && purchasingPack !== pack.id ? "opacity-40" : ""}`}
                            >
                              <div className="text-sm font-bold text-white">{pack.size}</div>
                              <div className="text-[11px] text-white/45 mt-0.5">
                                ₹{storagePrice(pack).toLocaleString("en-IN")}/{cycleLabel}
                              </div>
                              <div className="mt-3 text-[10px] font-semibold uppercase tracking-wider text-purple-300">
                                {purchasingPack === pack.id ? "Opening…" : "Add storage"}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <p className="mt-4 text-[10.5px] leading-relaxed text-white/30">
                        Storage is added to your allocation and stays with the workspace. Nothing in
                        your billing renews automatically — you will be asked before anything is
                        charged again.
                      </p>
                    </div>
                  )}
                </div>
              )}
              {active === 4 && (
                <SectionCard
                  title="Integrations"
                  body="Payments (Razorpay) and transactional email are managed by Ryzion OS for your workspace — there's nothing to configure here. Per-studio integrations — WhatsApp, Google Calendar and Zoom — are on the roadmap."
                  action={{ label: "Tell us which one you need", onClick: () => setActive(11) }}
                />
              )}
              {active === 5 && <ChangePasswordCard email={profile.email} />}
              {active === 6 && (
                <SectionCard
                  title="Appearance"
                  body="Switch between dark and light with the theme toggle in the top bar."
                />
              )}
              {active === 7 && (
                <SectionCard
                  title="Localization"
                  body="Amounts are in Indian rupees (₹) and times follow India Standard Time. Other currencies and time zones aren't available yet."
                />
              )}
              {active === 8 && (
                <SectionCard
                  title="Team & roles"
                  body="Add team members, assign them to projects and track attendance from Team in the sidebar. Staff can work on your projects but can't delete records."
                  action={{ label: "Open Team", href: "/app/team" }}
                />
              )}
              {active === 9 && (
                <SectionCard
                  title="API & webhooks"
                  body="Programmatic API access is available on the Growth plan. Contact support to enable."
                />
              )}
              {active === 10 && <ReferralCard />}
              {active === 11 && <SupportCard />}

              {active === 0 && (
                <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
                  <h2 className="mb-4 text-sm font-medium">Danger zone</h2>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between rounded-2xl border border-rose-400/20 bg-rose-400/5 p-4">
                      <div>
                        <div className="text-sm">Sign out of all devices</div>
                        <div className="text-[11px] text-white/40">Revoke all active sessions</div>
                      </div>
                      <button
                        onClick={signOut}
                        className="rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-1.5 text-xs text-rose-200"
                      >
                        Sign out
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Layout>
  );
}

/**
 * Studio logo, on the organization rather than the profile — the client portal resolves
 * branding from a client's organization and has no way to know which member to ask.
 *
 * Owner-only. Non-owners see the logo and a line explaining who can change it, rather than a
 * control that fails on submit. The `ryzion-media` bucket lets any authenticated user upload,
 * so the gate that matters is the server function that points the organization at the file.
 */
function StudioLogoRow() {
  const brandingFn = useServerFn(getStudioBranding);
  const saveLogoFn = useServerFn(updateOrganizationLogo);
  const requestLogoUploadFn = useServerFn(requestLogoUploadUrl);
  const [busy, setBusy] = useState(false);

  // useQuery rather than useEffect + setState: it is what the rest of the app uses, it keeps
  // `brandingFn` out of a dependency array whose identity we do not control, and a rejection
  // lands in `error` instead of becoming an unhandled promise. Until
  // 20260808110000_organization_logo is applied, organizations.logo_url does not exist and
  // this errors — the row then hides itself rather than breaking the settings page.
  const { data: branding, refetch } = useQuery({
    queryKey: ["studio-branding"],
    queryFn: () => brandingFn() as Promise<StudioBranding | null>,
    retry: false,
  });

  if (!branding) return null;

  const upload = async (file: File) => {
    // Checked against the bucket's real allow-list, not `image/*` — the bucket rejects SVG,
    // and finding that out only after the upload round-trip is a worse experience than the
    // picker never offering it.
    if (!(ALLOWED_LOGO_MIME as readonly string[]).includes(file.type)) {
      toast.error("Logo must be a PNG, JPG, WebP, AVIF or GIF");
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error("Logo must be under 2 MB");
      return;
    }
    setBusy(true);
    try {
      // Straight to Backblaze, same as gallery photos. The server builds the key from the
      // caller's own organization, so the browser cannot aim the upload at another studio.
      const intent = await requestLogoUploadFn({
        data: { contentType: file.type as (typeof ALLOWED_LOGO_MIME)[number], size: file.size },
      });
      if (!intent?.uploadUrl || !intent?.key) {
        throw new Error("Could not start the upload");
      }

      const put = await fetch(intent.uploadUrl, {
        method: "PUT",
        headers: { "content-type": file.type },
        body: file,
      });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);

      // Only the key is stored. The read path signs it per request, so a private bucket needs
      // no public URL and the logo is delivered through the same CDN as the photos.
      await saveLogoFn({ data: { logoKey: intent.key } });
      await refetch();
      toast.success("Studio logo updated");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not update the logo");
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    setBusy(true);
    try {
      await saveLogoFn({ data: { logoKey: null } });
      await refetch();
      toast.success("Studio logo removed");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not remove the logo");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-6 flex items-center gap-4 rounded-2xl border border-white/5 bg-white/[0.02] p-4">
      {branding.logoUrl ? (
        <img
          src={branding.logoUrl}
          alt={branding.name}
          className="h-14 w-14 rounded-xl border border-white/10 object-cover"
        />
      ) : (
        <div className="grid h-14 w-14 place-items-center rounded-xl border border-dashed border-white/15 text-white/25">
          <ImageIcon className="h-5 w-5" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">Studio logo</div>
        <div className="mt-0.5 text-[11px] text-white/40">
          {branding.canEdit
            ? "Shown to your clients in their portal. PNG, JPG or WebP, under 2 MB."
            : "Only the workspace owner can change the studio logo."}
        </div>
      </div>

      {branding.canEdit && (
        <div className="flex shrink-0 items-center gap-2">
          <label
            className={`cursor-pointer rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs ${busy ? "pointer-events-none opacity-50" : "hover:bg-white/10"}`}
          >
            {busy ? "Working…" : branding.logoUrl ? "Replace" : "Upload"}
            <input
              type="file"
              accept={ALLOWED_LOGO_MIME.join(",")}
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                // Reset so re-picking the same file still fires a change event.
                e.target.value = "";
                if (f) void upload(f);
              }}
            />
          </label>
          {branding.logoUrl && (
            <button
              onClick={() => void clear()}
              disabled={busy}
              className="rounded-xl border border-rose-400/20 bg-rose-400/5 px-3 py-2 text-xs text-rose-200 hover:bg-rose-400/10 disabled:opacity-50"
            >
              Remove
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SectionCard({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: { label: string; href?: string; onClick?: () => void };
}) {
  const cls =
    "mt-4 inline-flex items-center rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs text-white/80 hover:bg-white/10";
  return (
    <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
      <h2 className="mb-2 text-sm font-medium">{title}</h2>
      <p className="text-xs text-white/60">{body}</p>
      {action &&
        (action.href ? (
          <a href={action.href} className={cls}>
            {action.label}
          </a>
        ) : (
          <button type="button" onClick={action.onClick} className={cls}>
            {action.label}
          </button>
        ))}
    </div>
  );
}

/**
 * Refer & earn — the studio owner's own referral surface.
 *
 * Everything a user needs to actually refer: their code, the shareable /r/ link, the funnel
 * counters, and a plain statement of the deal — all read from the server, none of it
 * hardcoded. The code is minted on first open by getOrCreateReferralCode, which needs a
 * workspace; a user who has not finished studio setup gets the server's own message instead
 * of a broken card. The reward numbers come from the same constants the payout worker uses,
 * so this can never quote a deal the backend won't honour.
 */
function ReferralCard() {
  const getCode = useServerFn(getOrCreateReferralCode);
  const [data, setData] = useState<{
    code: string;
    clicks_count: number;
    signups_count: number;
    conversions_count: number;
    total_months_earned: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await getCode();
        if (alive) setData(res as typeof data);
      } catch (err) {
        if (alive)
          setError(err instanceof Error ? err.message : "Could not load your referral code.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const shareLink = data ? `${origin}/r/${data.code}` : "";

  const copy = async (text: string, which: "code" | "link") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied((c) => (c === which ? null : c)), 1500);
      toast.success(which === "link" ? "Referral link copied" : "Code copied");
    } catch {
      toast.error("Could not copy — select and copy manually.");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 text-xs text-white/50 backdrop-blur-xl">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading your referral code…
      </div>
    );
  }

  if (error || !data) {
    return (
      <SectionCard
        title="Refer & earn"
        body={
          error || "Your referral code isn't available yet. Finish setting up your studio first."
        }
      />
    );
  }

  const stats = [
    { label: "Link clicks", value: data.clicks_count },
    { label: "Sign-ups", value: data.signups_count },
    { label: "Paid conversions", value: data.conversions_count },
    { label: "Months earned", value: data.total_months_earned, accent: true },
  ];

  return (
    <div className="space-y-4">
      {/* The deal, in the customer's words. Every number is a constant from referral.ts. */}
      <div className="rounded-3xl border border-[var(--op-brand)]/25 bg-[var(--op-brand)]/[0.06] p-6 backdrop-blur-xl">
        <div className="mb-2 flex items-center gap-2">
          <Gift className="h-4 w-4 text-[#a8bcff]" />
          <h2 className="text-sm font-medium">Refer a studio, both of you win</h2>
        </div>
        <p className="text-xs leading-relaxed text-white/70">
          Share your link. When someone signs up through it and buys an{" "}
          <span className="text-white">annual plan</span>, you{" "}
          <span className="font-semibold text-white">both get free months</span>: they get{" "}
          <span className="font-semibold text-white">{REFEREE_REWARD_MONTHS} months</span> added to
          their new subscription, and you earn{" "}
          <span className="font-semibold text-white">{REFERRER_REWARD_MONTHS} months</span> on yours
          — up to {REWARD_CAP} referrals, credited {REWARD_HOLD_DAYS} days after their payment
          clears. No discount, and extra storage is always full price.
        </p>
      </div>

      {/* Code + shareable link. */}
      <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-[11px] text-white/40">Your referral code</label>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-2xl border border-white/10 bg-black/40 px-4 py-3 font-mono text-sm tracking-wide text-white">
                {data.code}
              </code>
              <button
                type="button"
                onClick={() => copy(data.code, "code")}
                className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-xs font-medium text-white/70 transition hover:border-white/20 hover:text-white"
              >
                {copied === "code" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-white/40">Shareable link</label>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-2xl border border-white/10 bg-black/40 px-4 py-3 font-mono text-xs text-white/80">
                {shareLink}
              </code>
              <button
                type="button"
                onClick={() => copy(shareLink, "link")}
                className="flex shrink-0 items-center gap-1.5 rounded-2xl border border-[var(--op-brand)]/30 bg-[var(--op-brand)]/10 px-3 py-3 text-xs font-medium text-[#a8bcff] transition hover:bg-[var(--op-brand)]/20"
              >
                {copied === "link" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied === "link" ? "Copied" : "Copy link"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Funnel. Clicks only move for links opened through /r/:code. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-4 backdrop-blur-xl"
          >
            <div className={`text-2xl font-semibold ${s.accent ? "text-[#a8bcff]" : "text-white"}`}>
              {s.value}
            </div>
            <div className="mt-0.5 text-[11px] text-white/40">{s.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ChangePasswordCard({ email }: { email: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (next.length < 8)
      return setMsg({ kind: "err", text: "New password must be at least 8 characters." });
    if (next !== confirm) return setMsg({ kind: "err", text: "New passwords do not match." });
    setBusy(true);
    // Re-verify current password by signing in silently before updating.
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email,
      password: current,
    });
    if (signInErr) {
      setBusy(false);
      return setMsg({ kind: "err", text: "Current password is incorrect." });
    }
    const { error } = await supabase.auth.updateUser({ password: next });
    setBusy(false);
    if (error) return setMsg({ kind: "err", text: authErrorMessage(error) });
    setCurrent("");
    setNext("");
    setConfirm("");
    setMsg({ kind: "ok", text: "Password updated. Use it the next time you sign in." });
  }

  async function sendReset() {
    setMsg(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) return setMsg({ kind: "err", text: error.message });
    setMsg({ kind: "ok", text: `Reset link sent to ${email}.` });
  }

  return (
    <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
      <h2 className="mb-1 text-sm font-medium">Change password</h2>
      <p className="mb-4 text-[11px] text-white/40">
        Signed in as {email}. Passwords are checked against known breach databases.
      </p>
      <form onSubmit={submit} className="grid gap-3 md:grid-cols-3">
        <PwField
          label="Current password"
          value={current}
          onChange={setCurrent}
          autoComplete="current-password"
        />
        <PwField label="New password" value={next} onChange={setNext} autoComplete="new-password" />
        <PwField
          label="Confirm new"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
        />
        <div className="md:col-span-3 flex items-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-white px-4 py-2 text-xs font-medium text-black disabled:opacity-60"
          >
            {busy ? "Updating…" : "Update password"}
          </button>
          <button
            type="button"
            onClick={sendReset}
            className="rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-4 py-2 text-xs text-white/80"
          >
            Email me a reset link
          </button>
          {msg && (
            <span
              className={`text-[12px] ${msg.kind === "ok" ? "text-emerald-300" : "text-rose-300"}`}
            >
              {msg.text}
            </span>
          )}
        </div>
      </form>
    </div>
  );
}

function PwField({
  label,
  value,
  onChange,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
}) {
  return (
    <label className="block">
      <span className="text-[11px] text-white/50">{label}</span>
      <input
        type="password"
        value={value}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/[0.02] px-3 py-2 text-sm outline-none focus:border-[var(--op-brand)]/50"
      />
    </label>
  );
}

function StudioField({
  label,
  value,
  onCommit,
  placeholder,
  validate,
  inputMode,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => Promise<boolean> | void;
  placeholder?: string;
  /** Returns why the value can't be saved, or null. An invalid value is shown, not saved. */
  validate?: (v: string) => string | null;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
}) {
  const [local, setLocal] = useState(value);
  const [problem, setProblem] = useState<string | null>(null);
  // "Saved" beside the field itself: the only sign used to be at the top of the page, out of
  // view while editing these fields (QA 25 Dec, ISSUE-073).
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => setLocal(value), [value]);
  useEffect(() => {
    if (!justSaved) return;
    const t = setTimeout(() => setJustSaved(false), 2500);
    return () => clearTimeout(t);
  }, [justSaved]);
  return (
    <label className="block">
      <span className="flex items-center justify-between text-[11px] text-white/50">
        {label}
        {justSaved && (
          <span className="inline-flex items-center gap-1 text-emerald-300/80" role="status">
            <Check className="h-3 w-3" /> Saved
          </span>
        )}
      </span>
      <input
        value={local}
        placeholder={placeholder}
        inputMode={inputMode}
        aria-invalid={problem ? true : undefined}
        onChange={(e) => {
          setLocal(e.target.value);
          if (problem) setProblem(null);
          setJustSaved(false);
        }}
        onBlur={async () => {
          if (local === value) return;
          const why = validate?.(local) ?? null;
          setProblem(why);
          if (why) return;
          const ok = await onCommit(local);
          if (ok !== false) setJustSaved(true);
        }}
        className={`mt-1 w-full rounded-xl border bg-white/[0.02] px-3 py-2 text-sm outline-none focus:border-[var(--op-brand)]/50 ${problem ? "border-rose-500/60" : "border-[var(--op-line-strong)]"}`}
      />
      {problem && (
        <span role="alert" className="mt-1 block text-[11px] text-rose-400">
          {problem}
        </span>
      )}
    </label>
  );
}
