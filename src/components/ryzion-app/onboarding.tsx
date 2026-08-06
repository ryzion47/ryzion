import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Camera,
  Heart,
  Building2,
  Palette,
  Mail,
  FileText,
  Sparkles,
  Check,
  ChevronRight,
  ChevronLeft,
  Loader2,
  ShieldCheck,
  Users,
  Briefcase,
  Image as ImageIcon,
  Globe,
  Store,
  BarChart3,
  HardDrive,
  UserCog,
  Wallet,
  Zap,
  Rocket,
  Crown,
} from "lucide-react";
import { OperatorThemeScope } from "@/components/ryzion-app/theme-scope";
import { getOnboardingStatus, completeOnboarding } from "@/lib/onboarding.functions";

import { BUSINESS_TYPES, type BusinessTypeCode } from "@/lib/business-engine";

type CompanyType = string;
type RoleId = "admin" | "staff" | "photographer" | "vendor";
type PlanId = "creator" | "studio" | "growth" | "enterprise";

const COMPANY_TYPES: { id: string; label: string; blurb: string; Icon: any }[] = [
  {
    id: "photography",
    label: "Photography Studio",
    blurb: "Weddings, pre-wedding, portraits",
    Icon: Camera,
  },
  {
    id: "planner",
    label: "Wedding Planner",
    blurb: "Full-service planning & coordination",
    Icon: Heart,
  },
  {
    id: "event_company",
    label: "Event Management Company",
    blurb: "Full-service event producers & concerts",
    Icon: Briefcase,
  },
  {
    id: "videography",
    label: "Videography Studio",
    blurb: "Cinematography, drone, video films",
    Icon: ImageIcon,
  },
  {
    id: "decor",
    label: "Decorator & Designer",
    blurb: "Florals, stage, mandap, lighting",
    Icon: Palette,
  },
  {
    id: "makeup",
    label: "Makeup & Styling Studio",
    blurb: "Bridal, party, HD makeup",
    Icon: Sparkles,
  },
  { id: "rental", label: "Equipment Rental", blurb: "AV, sound, furniture hire", Icon: Store },
  {
    id: "venue",
    label: "Venue & Resort",
    blurb: "Hotels, resorts, banquet halls",
    Icon: Building2,
  },
  {
    id: "corporate",
    label: "Corporate Events",
    blurb: "Summits, trade shows, corporate",
    Icon: Globe,
  },
  {
    id: "custom",
    label: "Custom Business",
    blurb: "Tailored event service business",
    Icon: Rocket,
  },
];

function getRolesForType(
  type: string | null,
): { id: RoleId; label: string; blurb: string; Icon: any }[] {
  let thirdRole = {
    id: "photographer" as RoleId,
    label: "Team Specialist / Professional",
    blurb: "Event operations & deliverables",
    Icon: UserCog,
  };

  if (type === "photography") {
    thirdRole = {
      id: "photographer",
      label: "Photographer / Lead Creator",
      blurb: "Shoots, proofing galleries, delivery",
      Icon: Camera,
    };
  } else if (type === "planner") {
    thirdRole = {
      id: "photographer",
      label: "Lead Planner / Coordinator",
      blurb: "Event timelines, vendor coordination",
      Icon: Heart,
    };
  } else if (type === "event_company") {
    thirdRole = {
      id: "photographer",
      label: "Event Producer / Logistics Lead",
      blurb: "Event execution & run sheets",
      Icon: Briefcase,
    };
  } else if (type === "videography") {
    thirdRole = {
      id: "photographer",
      label: "Cinematographer / Video Editor",
      blurb: "Filming & video master delivery",
      Icon: ImageIcon,
    };
  } else if (type === "decor") {
    thirdRole = {
      id: "photographer",
      label: "Lead Designer / Supervisor",
      blurb: "Stage decor & site installation",
      Icon: Palette,
    };
  } else if (type === "makeup") {
    thirdRole = {
      id: "photographer",
      label: "Makeup Stylist / Artist",
      blurb: "Styling sessions & lookbooks",
      Icon: Sparkles,
    };
  } else if (type === "venue") {
    thirdRole = {
      id: "photographer",
      label: "Venue / Banquet Manager",
      blurb: "Site tours & date hold bookings",
      Icon: Building2,
    };
  } else if (type === "corporate") {
    thirdRole = {
      id: "photographer",
      label: "Project Manager / Specialist",
      blurb: "Corporate summits & RFP delivery",
      Icon: Globe,
    };
  }

  return [
    {
      id: "admin",
      label: "Owner / Admin",
      blurb: "Full workspace access, billing, team",
      Icon: ShieldCheck,
    },
    {
      id: "staff",
      label: "Manager / Staff",
      blurb: "Sales, operations, client comms",
      Icon: Users,
    },
    thirdRole,
    {
      id: "vendor",
      label: "Vendor Partner",
      blurb: "Marketplace supplier & contractor",
      Icon: Store,
    },
  ];
}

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

/** Optional modules the operator can toggle. Core modules (Dashboard, CRM, Projects,
 *  Calendar, Tasks, Finance, Team, Settings) are never toggleable here. */
type OptModule = {
  id: string;
  label: string;
  blurb: string;
  Icon: any;
  suggestedFor?: CompanyType[]; // pre-check when company matches
};
const OPTIONAL_MODULES: OptModule[] = [
  {
    id: "clients",
    label: "Client Portal",
    blurb: "Give clients & hosts a branded workspace for updates, files, invoices.",
    Icon: Heart,
  },
  {
    id: "gallery",
    label: "Media & Photo Asset Hub",
    blurb: "Deliver event media assets, proofing galleries, & downloads.",
    Icon: ImageIcon,
    suggestedFor: ["photography", "videography", "planner"],
  },
  {
    id: "builder",
    label: "Website Builder",
    blurb: "Public organization site with SEO & lead capture.",
    Icon: Globe,
  },
  {
    id: "invitation",
    label: "Invitation Builder",
    blurb: "Digital event invites, RSVP tracking, & guest management.",
    Icon: Palette,
    suggestedFor: ["invitation", "planner", "event_company"],
  },
  {
    id: "guests",
    label: "Guest Portal",
    blurb: "Guest RSVPs, meal choices, & event access.",
    Icon: Mail,
    suggestedFor: ["planner", "invitation", "venue"],
  },
  {
    id: "marketplace",
    label: "Vendor Marketplace",
    blurb: "Discover & request quotes from cross-tenant event vendors.",
    Icon: Store,
  },
  {
    id: "ai",
    label: "AI Copilot",
    blurb: "Draft proposals, replies, & marketing copy.",
    Icon: Sparkles,
  },
  {
    id: "analytics",
    label: "Analytics & Reports",
    blurb: "Revenue, lead funnel, & workspace insights.",
    Icon: BarChart3,
  },
  {
    id: "storage",
    label: "Storage Console",
    blurb: "Tiered asset storage, WebP/AVIF, & cost tracking.",
    Icon: HardDrive,
    suggestedFor: ["photography", "videography"],
  },
  {
    id: "vendors",
    label: "Vendor Portal",
    blurb: "Operate & manage vendor marketplace profiles.",
    Icon: Building2,
  },
];

const PLAN_DETAILS: Record<
  PlanId,
  { label: string; price: string; originalPrice: string; blurb: string; Icon: any }
> = {
  creator: {
    label: "Creator",
    price: "₹499",
    originalPrice: "₹599",
    blurb: "Freelancers & solo operators, up to 3 team seats",
    Icon: Zap,
  },
  studio: {
    label: "Studio",
    price: "₹999",
    originalPrice: "₹1,299",
    blurb: "Growing studios & teams, up to 10 team seats",
    Icon: Rocket,
  },
  growth: {
    label: "Growth",
    price: "₹1,999",
    originalPrice: "₹2,499",
    blurb: "Scaling agencies & groups, up to 30 team seats",
    Icon: Briefcase,
  },
  enterprise: {
    label: "Enterprise",
    price: "Custom",
    originalPrice: "",
    blurb: "Large agencies, white-labeling & custom systems",
    Icon: Crown,
  },
};

function recommendPlan(teamSize: number, weddings: number): PlanId {
  if (teamSize <= 3 && weddings <= 25) return "creator";
  if (teamSize <= 10) return "studio";
  if (teamSize <= 30) return "growth";
  return "enterprise";
}

const STEPS = ["Company", "Role", "Services", "Team", "Modules", "Plan"] as const;

export function OnboardingWizard() {
  const navigate = useNavigate();
  const getStatus = useServerFn(getOnboardingStatus);
  const complete = useServerFn(completeOnboarding);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);

  const [studio, setStudio] = useState("");
  const [fullName, setFullName] = useState("");
  const [companyType, setCompanyType] = useState<CompanyType | null>(null);
  const [role, setRole] = useState<RoleId | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [customCat, setCustomCat] = useState("");
  const [teamSize, setTeamSize] = useState<number>(1);
  const [weddingsPerMonth, setWeddingsPerMonth] = useState<number>(2);
  const [enabledMods, setEnabledMods] = useState<Set<string>>(new Set());
  const [modsInitialized, setModsInitialized] = useState(false);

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
        if (status.profile?.company_type)
          setCompanyType(status.profile.company_type as CompanyType);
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

  // Auto-suggest modules when company type first resolves.
  useEffect(() => {
    if (!companyType || modsInitialized) return;
    const suggested = new Set<string>();
    OPTIONAL_MODULES.forEach((m) => {
      // suggest by default unless it's explicitly niche (vendors)
      if (m.id === "vendors") return;
      if (!m.suggestedFor || m.suggestedFor.includes(companyType)) suggested.add(m.id);
      else if (["clients", "builder", "ai", "analytics", "marketplace"].includes(m.id))
        suggested.add(m.id);
    });
    setEnabledMods(suggested);
    setModsInitialized(true);
  }, [companyType, modsInitialized]);

  const canNext = useMemo(() => {
    if (step === 0) return studio.trim().length >= 2 && !!companyType;
    if (step === 1) return !!role;
    if (step === 2) return true;
    if (step === 3) return teamSize >= 1 && weddingsPerMonth >= 0;
    if (step === 4) return true;
    return true;
  }, [step, studio, companyType, role, teamSize, weddingsPerMonth]);

  const presetCats = companyType ? CATEGORY_PRESETS[companyType] : [];
  const stagePreview = companyType ? STAGE_PREVIEW[companyType] : [];
  const plan = recommendPlan(teamSize, weddingsPerMonth);

  function toggleCat(c: string) {
    setCategories((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  }
  function addCustomCat() {
    const v = customCat.trim();
    if (!v || categories.includes(v)) return;
    setCategories((prev) => [...prev, v]);
    setCustomCat("");
  }
  function toggleMod(id: string) {
    setEnabledMods((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit() {
    if (!companyType || !role) return;
    setSubmitting(true);
    setError(null);
    try {
      const disabled = OPTIONAL_MODULES.filter((m) => !enabledMods.has(m.id)).map((m) => m.id);
      await complete({
        data: {
          studio: studio.trim(),
          full_name: fullName.trim() || null,
          company_type: companyType,
          role,
          categories,
          team_size: teamSize,
          weddings_per_month: weddingsPerMonth,
          disabled_modules: disabled,
          recommended_plan: plan,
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
            <div className="flex items-center gap-2 text-sm opacity-70">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-fuchsia-500 to-indigo-500 grid place-items-center text-white font-semibold">
                R
              </div>
              RYZION
            </div>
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
                    Welcome to Ryzion.
                  </h1>
                  <p className="mt-2 opacity-70">
                    Tell us about your business so we can tailor the workspace.
                  </p>

                  <div className="mt-8 grid gap-4">
                    <label className="grid gap-2 text-sm">
                      <span className="opacity-70">Studio / Business name</span>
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
                      {COMPANY_TYPES.map(({ id, label, blurb, Icon }) => {
                        const active = companyType === id;
                        return (
                          <button
                            key={id}
                            onClick={() => {
                              setCompanyType(id);
                              setModsInitialized(false);
                            }}
                            className={`text-left rounded-xl border p-4 transition-all ${
                              active
                                ? "border-[var(--op-accent)] bg-[var(--op-accent)]/10"
                                : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`h-9 w-9 rounded-lg grid place-items-center ${active ? "bg-[var(--op-accent)] text-black" : "bg-white/5"}`}
                              >
                                <Icon className="w-4 h-4" />
                              </div>
                              <div>
                                <div className="font-medium">{label}</div>
                                <div className="text-xs opacity-60 mt-0.5">{blurb}</div>
                              </div>
                              {active && (
                                <Check className="ml-auto w-4 h-4 text-[var(--op-accent)]" />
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
                  <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">
                    What's your role?
                  </h1>
                  <p className="mt-2 opacity-70">
                    We'll set permissions and default views to match.
                  </p>

                  <div className="mt-8 grid sm:grid-cols-2 gap-3">
                    {getRolesForType(companyType).map(({ id, label, blurb, Icon }) => {
                      const active = role === id;
                      return (
                        <button
                          key={id}
                          onClick={() => setRole(id)}
                          className={`text-left rounded-xl border p-4 transition-all ${
                            active
                              ? "border-[var(--op-accent)] bg-[var(--op-accent)]/10"
                              : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <div
                              className={`h-9 w-9 rounded-lg grid place-items-center ${active ? "bg-[var(--op-accent)] text-black" : "bg-white/5"}`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="font-medium">{label}</div>
                              <div className="text-xs opacity-60 mt-0.5">{blurb}</div>
                            </div>
                            {active && (
                              <Check className="ml-auto w-4 h-4 text-[var(--op-accent)]" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {step === 2 && (
                <section>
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

              {step === 3 && (
                <section>
                  <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">
                    Team & volume
                  </h1>
                  <p className="mt-2 opacity-70">
                    This helps us recommend the right plan and dashboard layout.
                  </p>

                  <div className="mt-8 grid gap-6">
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                      <div className="flex items-center justify-between mb-2">
                        <div className="text-sm opacity-70 flex items-center gap-2">
                          <UserCog className="w-4 h-4" /> Team members
                        </div>
                        <div className="text-2xl font-semibold tabular-nums">{teamSize}</div>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={50}
                        value={teamSize}
                        onChange={(e) => setTeamSize(Number(e.target.value))}
                        className="w-full accent-[var(--op-accent)]"
                      />
                      <div className="mt-1 flex justify-between text-[11px] opacity-50">
                        <span>Solo</span>
                        <span>10</span>
                        <span>25</span>
                        <span>50+</span>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                      <div className="flex items-center justify-between mb-2">
                        <div className="text-sm opacity-70 flex items-center gap-2">
                          <Heart className="w-4 h-4" /> Weddings per month
                        </div>
                        <div className="text-2xl font-semibold tabular-nums">
                          {weddingsPerMonth}
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={50}
                        value={weddingsPerMonth}
                        onChange={(e) => setWeddingsPerMonth(Number(e.target.value))}
                        className="w-full accent-[var(--op-accent)]"
                      />
                      <div className="mt-1 flex justify-between text-[11px] opacity-50">
                        <span>0</span>
                        <span>10</span>
                        <span>25</span>
                        <span>50+</span>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {step === 4 && (
                <section>
                  <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">
                    Turn on the modules you need
                  </h1>
                  <p className="mt-2 opacity-70">
                    Only enabled modules appear in the sidebar. You can change this anytime in
                    Settings.
                  </p>

                  <div className="mt-8 grid sm:grid-cols-2 gap-3">
                    {OPTIONAL_MODULES.map(({ id, label, blurb, Icon, suggestedFor }) => {
                      const active = enabledMods.has(id);
                      const suggested =
                        suggestedFor && companyType && suggestedFor.includes(companyType);
                      return (
                        <button
                          key={id}
                          onClick={() => toggleMod(id)}
                          className={`text-left rounded-xl border p-4 transition-all ${
                            active
                              ? "border-[var(--op-accent)] bg-[var(--op-accent)]/10"
                              : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <div
                              className={`h-9 w-9 rounded-lg grid place-items-center ${active ? "bg-[var(--op-accent)] text-black" : "bg-white/5"}`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <div className="font-medium">{label}</div>
                                {suggested && !active && (
                                  <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-white/10 opacity-70">
                                    Suggested
                                  </span>
                                )}
                              </div>
                              <div className="text-xs opacity-60 mt-0.5">{blurb}</div>
                            </div>
                            <div
                              className={`ml-auto h-5 w-9 rounded-full transition-colors ${active ? "bg-[var(--op-accent)]" : "bg-white/10"} relative`}
                            >
                              <div
                                className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${active ? "left-[calc(100%-1.125rem)]" : "left-0.5"}`}
                              />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {step === 5 && (
                <section>
                  <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">
                    You're all set
                  </h1>
                  <p className="mt-2 opacity-70">
                    Based on your inputs, here's what we've tuned for you.
                  </p>

                  {/* Recommended plan */}
                  <div className="mt-8 grid sm:grid-cols-3 gap-3">
                    {(Object.keys(PLAN_DETAILS) as PlanId[]).map((p) => {
                      const info = PLAN_DETAILS[p];
                      const active = plan === p;
                      const Icon = info.Icon;
                      return (
                        <div
                          key={p}
                          className={`rounded-2xl border p-4 ${
                            active
                              ? "border-[var(--op-accent)] bg-[var(--op-accent)]/10"
                              : "border-white/10 bg-white/[0.03] opacity-70"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <Icon className="w-4 h-4" />
                            <div className="font-medium">{info.label}</div>
                            {p !== "enterprise" && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-purple-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-purple-300 uppercase tracking-wide">
                                <Sparkles className="h-2 w-2" /> Founder
                              </span>
                            )}
                            {active && (
                              <span className="ml-auto text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-[var(--op-accent)] text-black font-medium">
                                Recommended
                              </span>
                            )}
                          </div>
                          <div className="mt-2 text-xl font-semibold flex items-baseline gap-1.5 flex-wrap">
                            <span>{info.price}</span>
                            {info.originalPrice && (
                              <span className="text-xs line-through opacity-45">
                                {info.originalPrice}
                              </span>
                            )}
                            <span className="text-xs opacity-60 font-normal">/mo</span>
                          </div>
                          <div className="text-xs opacity-60 mt-1">{info.blurb}</div>
                        </div>
                      );
                    })}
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
                          <span className="opacity-60">Business:</span>{" "}
                          {COMPANY_TYPES.find((c) => c.id === companyType)?.label}
                        </li>
                        <li>
                          <span className="opacity-60">Role:</span>{" "}
                          {getRolesForType(companyType).find((r: any) => r.id === role)?.label}
                        </li>
                        <li>
                          <span className="opacity-60">Team:</span> {teamSize} ·{" "}
                          <span className="opacity-60">Weddings/mo:</span> {weddingsPerMonth}
                        </li>
                      </ul>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      <div className="opacity-60 text-xs uppercase tracking-wide mb-2">
                        Enabled modules
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {OPTIONAL_MODULES.filter((m) => enabledMods.has(m.id)).map((m) => (
                          <span
                            key={m.id}
                            className="text-[11px] px-2 py-0.5 rounded-full bg-white/10"
                          >
                            {m.label}
                          </span>
                        ))}
                        {enabledMods.size === 0 && (
                          <span className="text-xs opacity-60">Core modules only</span>
                        )}
                      </div>
                    </div>
                  </div>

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
