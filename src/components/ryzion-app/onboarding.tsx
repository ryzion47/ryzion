import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useNavigate } from "@tanstack/react-router";
import { RyzionLogo } from "@/components/brand/logo";
import { useServerFn } from "@tanstack/react-start";
import {
  Camera,
  Heart,
  Building2,
  Palette,
  Sparkles,
  Check,
  ChevronRight,
  ChevronLeft,
  Loader2,
  Briefcase,
  Image as ImageIcon,
  Globe,
  Store,
  Zap,
  Rocket,
  Crown,
} from "lucide-react";
import { OperatorThemeScope } from "@/components/ryzion-app/theme-scope";
import { getOnboardingStatus, completeOnboarding } from "@/lib/onboarding.functions";

import { BUSINESS_TYPES, type BusinessTypeCode } from "@/lib/business-engine";

type CompanyType = string;

/**
 * Availability of each business type.
 *
 *   ready — fully built and supported
 *   beta  — selectable, but the vertical is still being finished
 *   soon  — not selectable; the workspace for it does not exist yet
 *
 * Only photography is complete today. Offering the other seven as if they were
 * finished is what produced the bugs found when signing up as one of them, so
 * they are shown (to signal the roadmap) but cannot be chosen.
 */
type TypeStatus = "ready" | "beta" | "soon";

const COMPANY_TYPES: {
  id: string;
  label: string;
  blurb: string;
  Icon: any;
  status: TypeStatus;
}[] = [
  {
    id: "photography",
    label: "Photography Studio",
    blurb: "Weddings, pre-wedding, portraits",
    Icon: Camera,
    status: "ready",
  },
  {
    id: "planner",
    label: "Wedding Planner",
    blurb: "Full-service planning & coordination",
    Icon: Heart,
    status: "beta",
  },
  {
    id: "videography",
    label: "Videography Studio",
    blurb: "Cinematography, drone, video films",
    Icon: ImageIcon,
    status: "beta",
  },
  {
    id: "event_company",
    label: "Event Management Company",
    blurb: "Full-service event producers & concerts",
    Icon: Briefcase,
    status: "soon",
  },
  {
    id: "decor",
    label: "Decorator & Designer",
    blurb: "Florals, stage, mandap, lighting",
    Icon: Palette,
    status: "soon",
  },
  {
    id: "makeup",
    label: "Makeup & Styling Studio",
    blurb: "Bridal, party, HD makeup",
    Icon: Sparkles,
    status: "soon",
  },
  {
    id: "rental",
    label: "Equipment Rental",
    blurb: "AV, sound, furniture hire",
    Icon: Store,
    status: "soon",
  },
  {
    id: "venue",
    label: "Venue & Resort",
    blurb: "Hotels, resorts, banquet halls",
    Icon: Building2,
    status: "soon",
  },
  {
    id: "corporate",
    label: "Corporate Events",
    blurb: "Summits, trade shows, corporate",
    Icon: Globe,
    status: "soon",
  },
  {
    id: "custom",
    label: "Custom Business",
    blurb: "Tailored event service business",
    Icon: Rocket,
    status: "soon",
  },
];

/** Guards against a "soon" type arriving via stale profile data or a crafted request. */
const SELECTABLE_TYPES = new Set(COMPANY_TYPES.filter((t) => t.status !== "soon").map((t) => t.id));

const CATEGORY_PRESETS: Record<string, string[]> = {
  photography: [
    "Wedding",
    "Pre-wedding",
    "Engagement",
    "Reception",
    "Maternity",
    "Corporate",
    "Fashion",
    "Product",
  ],
  planner: [
    "Full Planning",
    "Day-of Coordination",
    "Destination",
    "Corporate",
    "Anniversary",
    "Birthday",
  ],
  event_company: ["Corporate Summit", "Product Launch", "Concert", "Exhibition", "Private Party"],
  videography: ["Wedding Film", "Trailer", "Documentary", "Commercial", "Drone Highlights"],
  venue: [
    "Banquet Hall",
    "Outdoor Lawn",
    "Poolside",
    "Beach",
    "Rooftop",
    "Farmhouse",
    "Convention",
  ],
  decor: ["Mandap", "Stage", "Entrance", "Floral", "Lighting", "Table Setting", "Cocktail Setup"],
  makeup: ["Bridal", "Engagement", "Party", "HD Airbrush", "Pre-wedding", "Groom Grooming"],
  rental: ["AV & Sound", "Furniture", "Stage & Truss", "Lighting Props"],
  corporate: ["Annual Summit", "Town Hall", "Partner Conference", "Exhibition"],
  custom: ["Custom Event", "General Service"],
};

const STAGE_PREVIEW: Record<string, string[]> = {
  photography: [
    "New Enquiry",
    "Shoot Discussed",
    "Quote Sent",
    "Advance Pending",
    "Booked",
    "Lost",
  ],
  planner: ["Discovery Call", "Site Visit", "Proposal Sent", "Contract Review", "Booked", "Lost"],
  event_company: ["Inquiry", "Briefing", "Proposal Sent", "Contract Signed", "Execution", "Lost"],
  videography: [
    "Inquiry",
    "Concept Call",
    "Quote Sent",
    "Advance Pending",
    "Master Delivered",
    "Lost",
  ],
  venue: ["Inquiry", "Site Tour Booked", "Hold Applied", "Contract Sent", "Booked", "Lost"],
  decor: ["Brief Received", "Mood Board Sent", "Quote Sent", "Sampling", "Confirmed", "Lost"],
  makeup: ["New Enquiry", "Trial Booked", "Quote Sent", "Advance Pending", "Confirmed", "Lost"],
  rental: ["Inquiry", "Inventory Checked", "Estimate Sent", "Deposit Paid", "Dispatched", "Lost"],
  corporate: ["RFP Received", "Pitch Submitted", "PO Approved", "Pre-Event", "Execution", "Lost"],
  custom: ["Inquiry", "Qualified", "Proposal Sent", "Confirmed", "Completed", "Lost"],
};

/**
 * Display only. The plan a workspace is on is decided at checkout and stored on
 * the organization — onboarding reports it, it never picks it. FREE is included
 * because a trial signup lands here before paying anything.
 */
const PLAN_DETAILS: Record<string, { label: string; blurb: string; Icon: any }> = {
  FREE: {
    label: "Free Trial",
    blurb: "1 organization · 1 team member · 1 client · 1 event · 5 GB",
    Icon: Sparkles,
  },
  CREATOR: {
    label: "Creator",
    blurb: "Freelancers & solo operators, up to 3 team seats",
    Icon: Zap,
  },
  STUDIO: {
    label: "Studio",
    blurb: "Growing studios & teams, up to 10 team seats",
    Icon: Rocket,
  },
  GROWTH: {
    label: "Growth",
    blurb: "Scaling agencies & groups, up to 30 team seats",
    Icon: Briefcase,
  },
  ENTERPRISE: {
    label: "Enterprise",
    blurb: "Large agencies, white-labeling & custom systems",
    Icon: Crown,
  },
};

// Role, team size, module picks and plan choice were all collected here before.
// They are gone on purpose: the first user of a workspace is always its owner,
// seats come with the plan, and modules are a Settings concern once the
// workspace exists. Onboarding now only asks what it cannot derive.
const STEPS = ["Company", "Services", "Review"] as const;

export function OnboardingWizard() {
  const navigate = useNavigate();
  const getStatus = useServerFn(getOnboardingStatus);
  const complete = useServerFn(completeOnboarding);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  // True when the welcome screen already took the business name and type: the wizard then opens
  // on Services instead of asking for both again (QA 24 Dec, ISSUE-002). Back still reaches them.
  const [cameFromWelcome, setCameFromWelcome] = useState(false);

  const [studio, setStudio] = useState("");
  const [fullName, setFullName] = useState("");
  const [companyType, setCompanyType] = useState<CompanyType | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [customCat, setCustomCat] = useState("");
  // The plan already on the organization. Read, never chosen here.
  const [currentPlan, setCurrentPlan] = useState<string>("FREE");
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { supabase } = await import("@/integrations/supabase/client");
        const { data: s } = await supabase.auth.getSession();
        if (!active) return;
        if (!s.session) {
          navigate({ to: "/login" });
          return;
        }
        const status = await getStatus();
        if (!active) return;
        if (status.completed) {
          navigate({ to: "/app" });
          return;
        }
        setStudio(status.profile?.studio ?? "");
        setFullName(status.profile?.full_name ?? "");
        setCurrentPlan((status.plan ?? "FREE").toUpperCase());
        setTrialEndsAt(status.trialEndsAt ?? null);
        // Ignore a stored type that is no longer selectable, otherwise a profile
        // created before these verticals were withdrawn would submit it again.
        const stored = status.profile?.company_type;
        if (stored && SELECTABLE_TYPES.has(stored)) {
          setCompanyType(stored as CompanyType);
          if ((status.profile?.studio ?? "").trim().length >= 2) {
            setCameFromWelcome(true);
            setStep(1);
          }
        }
      } catch {
        /* new user, ignore */
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [getStatus, navigate]);

  const canNext = useMemo(() => {
    if (step === 0) return studio.trim().length >= 2 && !!companyType;
    return true;
  }, [step, studio, companyType]);

  const presetCats = companyType ? CATEGORY_PRESETS[companyType] : [];
  const stagePreview = companyType ? STAGE_PREVIEW[companyType] : [];
  const planInfo = PLAN_DETAILS[currentPlan] ?? PLAN_DETAILS.FREE;
  const trialDaysLeft = trialEndsAt
    ? Math.max(0, Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / 86_400_000))
    : null;

  function toggleCat(c: string) {
    setCategories((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  }
  function addCustomCat() {
    const v = customCat.trim();
    if (!v || categories.includes(v)) return;
    setCategories((prev) => [...prev, v]);
    setCustomCat("");
  }

  async function submit() {
    if (!companyType || !SELECTABLE_TYPES.has(companyType)) return;
    setSubmitting(true);
    setError(null);
    try {
      await complete({
        data: {
          studio: studio.trim(),
          full_name: fullName.trim() || null,
          company_type: companyType,
          categories,
        },
      });
      navigate({ to: "/app" });
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong");
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <OperatorThemeScope>
        <div className="dark min-h-dvh grid place-items-center bg-[var(--op-bg)] text-[var(--op-fg)]">
          <Loader2 className="w-6 h-6 animate-spin opacity-60" />
        </div>
      </OperatorThemeScope>
    );
  }

  return (
    <OperatorThemeScope>
      <div className="dark min-h-dvh bg-[var(--op-bg)] text-[var(--op-fg)]">
        <div className="mx-auto max-w-3xl px-6 py-10 md:py-16">
          {/* Header */}
          <div className="mb-8 flex items-center justify-between">
            <RyzionLogo size={34} tone="dark" className="text-white" />
            <div className="text-xs opacity-60">
              Step {step + 1} of {STEPS.length}
            </div>
          </div>

          {/* Progress */}
          <div className="mb-10 flex gap-2">
            {STEPS.map((label, i) => (
              <div key={label} className="flex-1">
                <div
                  className={`h-1 rounded-full transition-all ${i <= step ? "bg-[var(--op-accent)]" : "bg-white/10"}`}
                />
                <div
                  className={`mt-2 text-[11px] uppercase tracking-wide ${i === step ? "opacity-100" : "opacity-50"}`}
                >
                  {label}
                </div>
              </div>
            ))}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
            >
              {step === 0 && (
                <section>
                  <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">
                    Welcome to Ryzion OS.
                  </h1>
                  <p className="mt-2 opacity-70">
                    Tell us about your business so we can tailor the workspace.
                  </p>

                  <div className="mt-8 grid gap-4">
                    <label className="grid gap-2 text-sm">
                      <span className="opacity-70">Business name</span>
                      <input
                        value={studio}
                        onChange={(e) => setStudio(e.target.value)}
                        placeholder="e.g. Kriya Studios"
                        className="rounded-xl bg-white/5 border border-white/10 px-4 py-3 outline-none focus:border-[var(--op-accent)]"
                      />
                    </label>
                    <label className="grid gap-2 text-sm">
                      <span className="opacity-70">
                        Your name <span className="opacity-40">(optional)</span>
                      </span>
                      <input
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Full name"
                        className="rounded-xl bg-white/5 border border-white/10 px-4 py-3 outline-none focus:border-[var(--op-accent)]"
                      />
                    </label>
                  </div>

                  <div className="mt-8">
                    <div className="mb-3 text-sm opacity-70">What kind of business is this?</div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      {COMPANY_TYPES.map(({ id, label, blurb, Icon, status }) => {
                        const active = companyType === id;
                        const soon = status === "soon";
                        return (
                          <button
                            key={id}
                            type="button"
                            disabled={soon}
                            aria-disabled={soon}
                            title={soon ? "Coming soon" : undefined}
                            onClick={() => {
                              if (soon) return;
                              setCompanyType(id);
                            }}
                            className={`text-left rounded-xl border p-4 transition-all ${
                              soon
                                ? "border-white/5 bg-white/[0.015] opacity-45 cursor-not-allowed"
                                : active
                                  ? "border-[var(--op-accent)] bg-[var(--op-accent)]/10"
                                  : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`h-9 w-9 rounded-lg grid place-items-center ${active && !soon ? "bg-[var(--op-accent)] text-black" : "bg-white/5"}`}
                              >
                                <Icon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="font-medium flex items-center gap-1.5 flex-wrap">
                                  {label}
                                  {status === "beta" && (
                                    <span className="text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                                      Beta
                                    </span>
                                  )}
                                  {soon && (
                                    <span className="text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-white/10 text-white/60">
                                      Coming soon
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs opacity-60 mt-0.5">{blurb}</div>
                              </div>
                              {active && !soon && (
                                <Check className="ml-auto w-4 h-4 shrink-0 text-[var(--op-accent)]" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>
              )}

              {step === 1 && (
                <section>
                  {cameFromWelcome && studio.trim() && (
                    <p className="mb-2 text-sm opacity-60">Welcome, {studio.trim()}.</p>
                  )}
                  <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">
                    Services you offer
                  </h1>
                  <p className="mt-2 opacity-70">
                    Pick a few — we'll seed these as categories and tags.
                  </p>

                  <div className="mt-8 flex flex-wrap gap-2">
                    {presetCats.map((c) => {
                      const active = categories.includes(c);
                      return (
                        <button
                          key={c}
                          onClick={() => toggleCat(c)}
                          className={`px-3 py-1.5 rounded-full text-sm border transition-colors ${
                            active
                              ? "bg-[var(--op-accent)] text-black border-transparent"
                              : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                    {categories
                      .filter((c) => !presetCats.includes(c))
                      .map((c) => (
                        <button
                          key={c}
                          onClick={() => toggleCat(c)}
                          className="px-3 py-1.5 rounded-full text-sm bg-[var(--op-accent)] text-black"
                        >
                          {c} ×
                        </button>
                      ))}
                  </div>

                  <div className="mt-6 flex gap-2">
                    <input
                      value={customCat}
                      onChange={(e) => setCustomCat(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCustomCat())}
                      placeholder="Add a custom service…"
                      className="flex-1 rounded-xl bg-white/5 border border-white/10 px-4 py-2.5 text-sm outline-none focus:border-[var(--op-accent)]"
                    />
                    <button
                      onClick={addCustomCat}
                      className="rounded-xl px-4 py-2.5 text-sm bg-white/10 hover:bg-white/15"
                    >
                      Add
                    </button>
                  </div>
                </section>
              )}

              {step === 2 && (
                <section>
                  <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">
                    You're all set
                  </h1>
                  <p className="mt-2 opacity-70">
                    Based on your inputs, here's what we've tuned for you.
                  </p>

                  {/* Current plan — reported, not chosen. Picking a plan happens
                      at checkout; showing a chooser here invited a second,
                      conflicting decision after the workspace already had one. */}
                  <div className="mt-8 rounded-2xl border border-[var(--op-accent)] bg-[var(--op-accent)]/10 p-5">
                    <div className="flex items-center gap-2">
                      <planInfo.Icon className="w-4 h-4" />
                      <div className="font-medium">{planInfo.label}</div>
                      <span className="ml-auto text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-[var(--op-accent)] text-black font-medium">
                        Your plan
                      </span>
                    </div>
                    <div className="text-xs opacity-70 mt-2">{planInfo.blurb}</div>
                    {trialDaysLeft !== null && (
                      <div className="text-xs opacity-60 mt-2">
                        {trialDaysLeft > 0
                          ? `${trialDaysLeft} day${trialDaysLeft === 1 ? "" : "s"} left in your trial.`
                          : "Your trial has ended — choose a plan to keep your workspace."}
                      </div>
                    )}
                  </div>

                  {/* Pipeline preview */}
                  <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="text-xs uppercase tracking-wide opacity-60 mb-3">
                      {studio || "Studio"} — Sales pipeline
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                      {stagePreview.map((s, i) => (
                        <div
                          key={s}
                          className="rounded-xl border border-white/10 bg-white/[0.03] p-3"
                        >
                          <div className="text-[11px] opacity-50">Stage {i + 1}</div>
                          <div className="mt-1 font-medium text-sm">{s}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Summary */}
                  <div className="mt-6 grid sm:grid-cols-2 gap-3 text-sm">
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      <div className="opacity-60 text-xs uppercase tracking-wide mb-2">
                        Workspace
                      </div>
                      <ul className="space-y-1.5">
                        <li>
                          <span className="opacity-60">Name:</span> {studio || "—"}
                        </li>
                        <li>
                          <span className="opacity-60">Business:</span>{" "}
                          {COMPANY_TYPES.find((c) => c.id === companyType)?.label ?? "—"}
                        </li>
                        <li>
                          <span className="opacity-60">You:</span> Owner — full access to billing,
                          team and settings
                        </li>
                      </ul>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      <div className="opacity-60 text-xs uppercase tracking-wide mb-2">
                        Services
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {categories.map((c) => (
                          <span
                            key={c}
                            className="text-[11px] px-2 py-0.5 rounded-full bg-white/10"
                          >
                            {c}
                          </span>
                        ))}
                        {categories.length === 0 && (
                          <span className="text-xs opacity-60">
                            None picked — you can add these later.
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <p className="mt-4 text-xs opacity-50">
                    Team members and modules are managed in Settings once your workspace is open.
                  </p>

                  {error && <div className="mt-4 text-sm text-red-400">{error}</div>}
                </section>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Nav */}
          <div className="mt-10 flex items-center justify-between">
            <button
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0 || submitting}
              className="inline-flex items-center gap-2 text-sm px-4 py-2.5 rounded-xl border border-white/10 hover:bg-white/5 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" /> Back
            </button>

            {step < STEPS.length - 1 ? (
              <button
                onClick={() => setStep((s) => s + 1)}
                disabled={!canNext}
                className="inline-flex items-center gap-2 text-sm px-5 py-2.5 rounded-xl bg-[var(--op-accent)] text-black font-medium disabled:opacity-40"
              >
                Continue <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={submit}
                disabled={submitting}
                className="inline-flex items-center gap-2 text-sm px-5 py-2.5 rounded-xl bg-[var(--op-accent)] text-black font-medium disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                Finish setup
              </button>
            )}
          </div>
        </div>
      </div>
    </OperatorThemeScope>
  );
}
