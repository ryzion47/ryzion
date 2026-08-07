import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Building2,
  Heart,
  Sparkles,
  Loader2,
  ArrowRight,
  Calendar,
  Globe,
  User,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  onboardStudio,
  onboardInvitation,
  createGoogleStudioOnboardingOrder,
  completeGoogleStudioOnboarding,
  createGoogleInvitationOnboardingOrder,
} from "@/lib/auth.functions";
import { resolvePromotion } from "@/lib/promotion";
import { STORAGE_TIERS } from "@/lib/pricing.config";
import { checkSlugAvailability } from "@/lib/invitation.functions";
import { toast } from "sonner";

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

/**
 * Business types this form can create a workspace for.
 *
 * Must stay in step with COMPANY_TYPES in @/components/ryzion-app/onboarding —
 * this list used to offer seven verticals, four of which the onboarding wizard
 * then refused, and only photography is finished. `soon` entries render
 * disabled so the roadmap is visible without being selectable.
 */
const BUSINESS_TYPES: { id: string; label: string; status: "ready" | "beta" | "soon" }[] = [
  { id: "photography", label: "Photography Studio", status: "ready" },
  { id: "planner", label: "Wedding Planner", status: "beta" },
  { id: "videography", label: "Videography Studio", status: "beta" },
  { id: "venue", label: "Venue / Banquet Hall", status: "soon" },
  { id: "decor", label: "Decor & Production", status: "soon" },
  { id: "invitation", label: "Invitations & Stationery", status: "soon" },
  { id: "catering", label: "Catering Service", status: "soon" },
  { id: "makeup", label: "Makeup Artist", status: "soon" },
];

export function WelcomeSelectionPage() {
  const navigate = useNavigate();
  const executeOnboardStudio = useServerFn(onboardStudio);
  const executeOnboardInvitation = useServerFn(onboardInvitation);
  const createOrder = useServerFn(createGoogleStudioOnboardingOrder);
  const createInviteOrder = useServerFn(createGoogleInvitationOnboardingOrder);
  const completeGoogleOnboarding = useServerFn(completeGoogleStudioOnboarding);

  const [loadingProfile, setLoadingProfile] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Flow State: 'select' | 'studio_form' | 'invitation_form'
  const [flow, setFlow] = useState<"select" | "studio_form" | "invitation_form">("select");

  // Studio Form States
  const [studioName, setStudioName] = useState("");
  const [businessType, setBusinessType] = useState("photography");

  // Pending plan/billing/storage from sign-up configuration.
  // FREE is the default: a visitor who signed up for the trial takes no
  // payment path, and defaulting to STUDIO here met them with a ₹13,482
  // checkout they never agreed to.
  const [pendingPlan, setPendingPlan] = useState<
    "FREE" | "CREATOR" | "STUDIO" | "STARTER" | "PREMIUM"
  >("FREE");
  const [pendingBilling, setPendingBilling] = useState<"monthly" | "yearly">("yearly");
  const [pendingStorage, setPendingStorage] = useState<string>("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const searchParams = new URLSearchParams(window.location.search);
      const planVal =
        searchParams.get("plan") || window.sessionStorage.getItem("ryzion.pending_signup_plan");
      const billingVal =
        searchParams.get("billing") ||
        window.sessionStorage.getItem("ryzion.pending_signup_billing");
      const storageVal =
        searchParams.get("storage") ||
        window.sessionStorage.getItem("ryzion.pending_signup_storage");
      const studioVal =
        searchParams.get("studio") || window.sessionStorage.getItem("ryzion.pending_signup_studio");

      if (planVal) {
        const planUpper = planVal.toUpperCase();
        if (planUpper === "FREE") {
          setPendingPlan("FREE");
          setFlow("studio_form");
        } else if (planUpper === "CREATOR" || planUpper === "STUDIO") {
          setPendingPlan(planUpper);
          setFlow("studio_form");
        } else if (planUpper === "STARTER" || planUpper === "STANDARD" || planUpper === "PREMIUM") {
          const normPlan = (planUpper === "PREMIUM" ? "PREMIUM" : "STARTER") as
            "STARTER" | "PREMIUM";
          setPendingPlan(normPlan);
          setFlow("invitation_form");
        }
      }

      if (billingVal === "monthly" || billingVal === "yearly") setPendingBilling(billingVal);
      if (storageVal) setPendingStorage(storageVal);
      if (studioVal) setStudioName(studioVal);
    }
  }, []);

  // Resolve Pricing details for summary card.
  // FREE has no pricing.config entry and resolvePromotion throws on an unknown
  // plan id, so it must not be called on the trial path.
  const isFreePlan = pendingPlan === "FREE";
  const pricing = isFreePlan
    ? { originalPrice: 0, discountAmount: 0, finalPrice: 0 }
    : resolvePromotion(
        pendingPlan.toLowerCase(),
        pendingPlan === "STARTER" || pendingPlan === "PREMIUM" ? "one-time" : pendingBilling,
      );
  const storageOpt = STORAGE_TIERS.find((s) => s.id === pendingStorage);
  let storagePrice = 0;
  if (storageOpt && storageOpt.priceMonthly > 0) {
    if (pendingBilling === "yearly") {
      storagePrice = Math.round(storageOpt.priceMonthly * 12 * 0.75); // 25% annual discount
    } else {
      storagePrice = storageOpt.priceMonthly;
    }
  }
  const amount = pricing.finalPrice + storagePrice;

  // Invitation Form States
  const [brideName, setBrideName] = useState("");
  const [groomName, setGroomName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [slug, setSlug] = useState("");
  const [brideSlug, setBrideSlug] = useState("");
  const [groomSlug, setGroomSlug] = useState("");

  const [brideSlugStatus, setBrideSlugStatus] = useState<
    "idle" | "checking" | "available" | "taken"
  >("idle");
  const [groomSlugStatus, setGroomSlugStatus] = useState<
    "idle" | "checking" | "available" | "taken"
  >("idle");
  const [brideSlugError, setBrideSlugError] = useState<string | null>(null);
  const [groomSlugError, setGroomSlugError] = useState<string | null>(null);

  const checkSlugFn = useServerFn(checkSlugAvailability);

  /**
   * Redirect logic for already-onboarded users:
   *
   * 1. STUDIO user with onboarded_at set → /app (Studio CRM)
   * 2. INVITATION user with onboarded_at set AND an invitation_accounts row → /invitations
   * 3. Otherwise, user hasn't completed onboarding, show the selection page.
   *
   * Common failure case: If an INVITATION user's profile was created but
   * onboarded_at or invitation_accounts was not populated (e.g. due to prior
   * schema issues), they will be stuck here. The fix_invitation_onboarding
   * script/migration resolves this by backfilling those values.
   */
  // Check if they are already onboarded, if so redirect out
  useEffect(() => {
    supabase.auth
      .getSession()
      .then(async ({ data: { session } }) => {
        if (!session) {
          navigate({ to: "/login" });
          return;
        }
        try {
          const [{ data: p }, { data: invite }, { data: roles }] = await Promise.all([
            supabase
              .from("profiles")
              .select("user_type, onboarded_at")
              .eq("id", session.user.id)
              .maybeSingle(),
            supabase
              .from("invitation_accounts")
              .select("id")
              .eq("user_id", session.user.id)
              .maybeSingle(),
            supabase.from("user_roles").select("role").eq("user_id", session.user.id),
          ]);

          const isSuperadmin = (roles ?? []).some((r: any) => r.role === "superadmin");

          if (isSuperadmin) {
            navigate({ to: "/app/admin" });
          } else if (p?.user_type === "STUDIO" && p.onboarded_at) {
            navigate({ to: "/app" });
          } else if (p?.user_type === "INVITATION" && p.onboarded_at && invite) {
            navigate({ to: "/invitations" });
          } else {
            setLoadingProfile(false);
          }
        } catch (err) {
          console.error("Error checking welcome status:", err);
          setLoadingProfile(false);
        }
      })
      .catch((err) => {
        console.error("Error getting auth session:", err);
        navigate({ to: "/login" });
      });
  }, [navigate]);

  async function handleStudioSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!studioName) return setError("Studio Name is required");
    setSubmitting(true);
    setError(null);

    // FREE trial: no order, no Razorpay. onboardStudio creates the organization
    // on plan FREE and stamps trial_ends_at server-side — the client never says
    // which plan it gets. Without this branch a trial signup was sent to a
    // ₹13,482 checkout and could not create a workspace at all.
    if (isFreePlan) {
      try {
        await executeOnboardStudio({
          data: { studioName: studioName.trim(), businessType },
        });
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem("ryzion.pending_signup_plan");
          window.sessionStorage.removeItem("ryzion.pending_signup_billing");
          window.sessionStorage.removeItem("ryzion.pending_signup_storage");
          window.sessionStorage.removeItem("ryzion.pending_signup_studio");
        }
        toast.success("Workspace created. Your 14-day free trial has started.");
        window.location.href = "/app/onboarding";
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to create your workspace.");
        setSubmitting(false);
      }
      return;
    }

    try {
      const rzpLoaded = await loadRazorpay();
      if (!rzpLoaded) {
        setSubmitting(false);
        return setError("Failed to load Razorpay checkout script.");
      }

      const order = await createOrder({
        data: {
          plan: pendingPlan,
          billing: pendingBilling,
          studioName: studioName.trim(),
          storage: pendingStorage || undefined,
        },
      });

      const options = {
        key: order.razorpayKeyId,
        amount: Math.round(order.amount * 100),
        currency: "INR",
        name: "Ryzion Event OS",
        description: `${pendingPlan} Workspace Google Registration - ${pendingBilling}`,
        order_id: order.razorpayOrderId,
        handler: async function (response: any) {
          try {
            setSubmitting(true);
            if (!response.razorpay_payment_id || !response.razorpay_signature) {
              throw new Error("Razorpay did not return a valid payment id / signature.");
            }
            await completeGoogleOnboarding({
              data: {
                orderId: order.razorpayOrderId,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                onboardingData: {
                  plan: pendingPlan,
                  billing: pendingBilling,
                  studioName: studioName.trim(),
                  storage: pendingStorage || undefined,
                },
              },
            });

            // Clear sessionStorage pending items
            if (typeof window !== "undefined") {
              window.sessionStorage.removeItem("ryzion.pending_signup_plan");
              window.sessionStorage.removeItem("ryzion.pending_signup_billing");
              window.sessionStorage.removeItem("ryzion.pending_signup_storage");
              window.sessionStorage.removeItem("ryzion.pending_signup_studio");
            }

            toast.success("Workspace created successfully! Welcome to Ryzion.");
            window.location.href = "/app/onboarding";
          } catch (err: any) {
            setError(err.message || "Failed to complete onboarding payment.");
            setSubmitting(false);
          }
        },
        prefill: {
          name: "",
          email: "",
          contact: "",
        },
        theme: {
          color: "#5B7FFF",
        },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.open();
      setSubmitting(false);
    } catch (err: any) {
      setSubmitting(false);
      setError(err?.message || "Failed to onboard studio");
    }
  }

  // Onboarding Form state changes
  useEffect(() => {
    const cleanB = brideName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
    const cleanG = groomName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
    if (brideName || groomName) {
      const joiner = cleanB && cleanG ? "-" : "";
      setSlug(`${cleanB}${joiner}${cleanG}`);
    } else {
      setSlug("");
    }
    if (cleanB) {
      setBrideSlug(`bride-${cleanB}`);
      setBrideSlugStatus("idle");
      setBrideSlugError(null);
    } else {
      setBrideSlug("");
    }
    if (cleanG) {
      setGroomSlug(`groom-${cleanG}`);
      setGroomSlugStatus("idle");
      setGroomSlugError(null);
    } else {
      setGroomSlug("");
    }
  }, [brideName, groomName]);

  const verifyBrideSlug = async () => {
    if (!brideSlug) return;
    setBrideSlugStatus("checking");
    try {
      const res = await checkSlugFn({ data: { slug: brideSlug } });
      if (res.available) {
        setBrideSlugStatus("available");
        setBrideSlugError(null);
      } else {
        setBrideSlugStatus("taken");
        setBrideSlugError(res.error || "This URL is already taken.");
      }
    } catch {
      setBrideSlugStatus("taken");
      setBrideSlugError("Failed to verify URL availability.");
    }
  };

  const verifyGroomSlug = async () => {
    if (!groomSlug) return;
    setGroomSlugStatus("checking");
    try {
      const res = await checkSlugFn({ data: { slug: groomSlug } });
      if (res.available) {
        setGroomSlugStatus("available");
        setGroomSlugError(null);
      } else {
        setGroomSlugStatus("taken");
        setGroomSlugError(res.error || "This URL is already taken.");
      }
    } catch {
      setGroomSlugStatus("taken");
      setGroomSlugError("Failed to verify URL availability.");
    }
  };

  async function handleInvitationSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!brideName || !groomName || !eventDate) {
      return setError("Bride, Groom and Event Date are required");
    }
    setSubmitting(true);
    setError(null);

    try {
      if (pendingPlan === "PREMIUM") {
        if (!brideSlug || !groomSlug) {
          setSubmitting(false);
          return setError("Bride and Groom website URLs are required for Pro plan");
        }

        // Double check availability
        const brideRes = await checkSlugFn({ data: { slug: brideSlug } });
        const groomRes = await checkSlugFn({ data: { slug: groomSlug } });
        if (!brideRes.available) {
          setSubmitting(false);
          setBrideSlugStatus("taken");
          return setError(`Bride URL is taken: ${brideRes.error || ""}`);
        }
        if (!groomRes.available) {
          setSubmitting(false);
          setGroomSlugStatus("taken");
          return setError(`Groom URL is taken: ${groomRes.error || ""}`);
        }

        const rzpLoaded = await loadRazorpay();
        if (!rzpLoaded) {
          setSubmitting(false);
          return setError("Failed to load Razorpay checkout script.");
        }

        const order = await createInviteOrder({
          data: {
            plan: "PREMIUM",
          },
        });

        const options = {
          key: order.razorpayKeyId,
          amount: Math.round(order.amount * 100),
          currency: "INR",
          name: "Ryzion Event OS",
          description: `Invitation Pro (Premium) Setup Onboarding`,
          order_id: order.razorpayOrderId,
          handler: async function (response: any) {
            try {
              setSubmitting(true);
              if (!response.razorpay_payment_id || !response.razorpay_signature) {
                throw new Error("Razorpay did not return a valid payment id / signature.");
              }
              await executeOnboardInvitation({
                data: {
                  brideName,
                  groomName,
                  eventDate,
                  slug: slug || null,
                  plan: "PREMIUM",
                  brideSlug,
                  groomSlug,
                  razorpayPaymentId: response.razorpay_payment_id,
                  razorpaySignature: response.razorpay_signature,
                  razorpayOrderId: order.razorpayOrderId,
                },
              });

              // Clear sessionStorage pending items
              if (typeof window !== "undefined") {
                window.sessionStorage.removeItem("ryzion.pending_signup_plan");
                window.sessionStorage.removeItem("ryzion.pending_signup_billing");
                window.sessionStorage.removeItem("ryzion.pending_signup_storage");
                window.sessionStorage.removeItem("ryzion.pending_signup_studio");
              }

              toast.success("Welcome! Your Invitation Pro workspace is ready.");
              navigate({ to: "/invitations" });
            } catch (err: any) {
              setError(err.message || "Failed to complete Pro payment onboarding.");
              setSubmitting(false);
            }
          },
          prefill: {
            name: `${brideName} & ${groomName}`,
            email: "",
            contact: "",
          },
          theme: {
            color: "#5B7FFF",
          },
        };

        const rzp = new (window as any).Razorpay(options);
        rzp.open();
        setSubmitting(false);
      } else {
        // STARTER (Standard) free creation
        await executeOnboardInvitation({
          data: {
            brideName,
            groomName,
            eventDate,
            slug: slug || null,
            plan: "STARTER",
          },
        });

        // Clear sessionStorage pending items
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem("ryzion.pending_signup_plan");
          window.sessionStorage.removeItem("ryzion.pending_signup_billing");
          window.sessionStorage.removeItem("ryzion.pending_signup_storage");
          window.sessionStorage.removeItem("ryzion.pending_signup_studio");
        }

        toast.success("Welcome! Your Invitation website workspace is ready.");
        navigate({ to: "/invitations" });
      }
    } catch (err: any) {
      setSubmitting(false);
      setError(err?.message || "Failed to create invitation");
    }
  }

  const host = typeof window !== "undefined" ? window.location.hostname : "ryzion.site";
  const displayHost = host.replace("app.", "").replace("login.", "");

  if (loadingProfile) {
    return (
      <div className="min-h-screen grid place-items-center bg-[#0a0a0b] text-white/40 text-sm">
        <Loader2 className="h-6 w-6 animate-spin opacity-50" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/90 antialiased selection:bg-[#5B7FFF]/30 py-12 flex items-center justify-center p-6">
      {/* Background decoration */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(91,127,255,0.18),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.15),transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:60px_60px]" />
      </div>

      <div className="relative w-full max-w-2xl">
        <div className="text-center mb-8">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white text-base font-semibold text-black mb-4">
            R
          </div>
          <h1 className="text-4xl font-semibold tracking-tight">Welcome to Ryzion</h1>
          <p className="mt-2 text-sm text-white/50">How would you like to use Ryzion?</p>
        </div>

        <AnimatePresence mode="wait">
          {flow === "select" && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="grid gap-6 md:grid-cols-2"
            >
              {/* Studio Card */}
              <div className="group relative rounded-3xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-2xl flex flex-col justify-between hover:border-white/20 transition-all">
                <div>
                  <div className="h-12 w-12 rounded-2xl bg-[#5B7FFF]/10 flex items-center justify-center text-[#5B7FFF] mb-6">
                    <Building2 className="h-6 w-6" />
                  </div>
                  <h3 className="text-xl font-bold tracking-tight text-white">Business / Studio</h3>
                  <p className="mt-3 text-sm text-white/50 leading-relaxed">
                    Manage clients, events, finances, calendars, galleries, and team workflows in
                    one central CRM.
                  </p>
                </div>
                <button
                  onClick={() => setFlow("studio_form")}
                  className="mt-8 inline-flex items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90"
                >
                  Continue <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              {/* Invitation Card */}
              <div className="group relative rounded-3xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-2xl flex flex-col justify-between hover:border-white/20 transition-all">
                <div>
                  <div className="h-12 w-12 rounded-2xl bg-rose-500/10 flex items-center justify-center text-rose-400 mb-6">
                    <Heart className="h-6 w-6 fill-rose-400/20" />
                  </div>
                  <h3 className="text-xl font-bold tracking-tight text-white">
                    Bride & Groom Invitation
                  </h3>
                  <p className="mt-3 text-sm text-white/50 leading-relaxed">
                    Create a beautiful, personalized wedding invitation website, track RSVPs, maps,
                    and schedules.
                  </p>
                  <div className="mt-4 text-xs font-semibold text-rose-400">Starts at ₹499</div>
                </div>
                <button
                  onClick={() => setFlow("invitation_form")}
                  className="mt-8 inline-flex items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90"
                >
                  Continue <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          )}

          {flow === "studio_form" && (
            <motion.form
              onSubmit={handleStudioSubmit}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="rounded-3xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-2xl space-y-4"
            >
              <h2 className="text-2xl font-bold tracking-tight mb-2">Create My Studio</h2>
              <p className="text-sm text-white/50 mb-4">
                Set up your business profile and workspace variables.
              </p>

              <label className="block">
                <span className="text-[11px] text-white/50">Studio / Business Name</span>
                <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#5B7FFF]/50">
                  <Building2 className="h-4 w-4 text-white/40" />
                  <input
                    value={studioName}
                    onChange={(e) => setStudioName(e.target.value)}
                    placeholder="e.g. Dream Wedding Films"
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                  />
                </div>
              </label>

              <label className="block">
                <span className="text-[11px] text-white/50">Business Type</span>
                <div className="mt-1 rounded-xl border border-white/10 bg-white/[0.02] px-2 py-1.5 focus-within:border-[#5B7FFF]/50">
                  <select
                    value={businessType}
                    onChange={(e) => setBusinessType(e.target.value)}
                    className="w-full bg-transparent text-sm text-white/80 outline-none p-1.5"
                  >
                    {BUSINESS_TYPES.map((t) => (
                      <option
                        key={t.id}
                        value={t.id}
                        disabled={t.status === "soon"}
                        className="bg-[#141416]"
                      >
                        {t.label}
                        {t.status === "beta" ? " (Beta)" : ""}
                        {t.status === "soon" ? " — Coming soon" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </label>

              {/* Plan summary. On the trial there is nothing due, so this
                  states what the trial includes instead of a payment total. */}
              <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4 text-xs space-y-3.5">
                <div className="flex items-center gap-1.5 text-purple-400 font-bold uppercase tracking-wider text-[10px]">
                  <Sparkles className="h-3.5 w-3.5" />
                  {isFreePlan ? "Your Free Trial" : "Plan Configuration & Onboarding"}
                </div>

                {isFreePlan ? (
                  <>
                    <div className="text-white/60 leading-relaxed">
                      14 days free — 1 organization, 1 team member, 1 client, 1 event and 5 GB of
                      storage. No card required.
                    </div>
                    <div className="flex justify-between items-baseline border-t border-white/5 pt-3 font-bold text-white text-sm">
                      <span>Due today:</span>
                      <span>₹0</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between items-baseline text-white/60">
                      <span className="capitalize">
                        {pendingPlan.toLowerCase()} Plan ({pendingBilling}):
                      </span>
                      <span className="font-semibold text-white">₹{pricing.finalPrice}</span>
                    </div>

                    {storageOpt && (
                      <div className="flex justify-between items-baseline text-white/60">
                        <span>Extra Storage ({storageOpt.size}):</span>
                        <span className="font-semibold text-white">+ ₹{storagePrice}</span>
                      </div>
                    )}

                    <div className="flex justify-between items-baseline border-t border-white/5 pt-3 font-bold text-white text-sm">
                      <span>Total Amount Due:</span>
                      <span>₹{amount}</span>
                    </div>
                  </>
                )}
              </div>

              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                  {error}
                </div>
              )}

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setFlow("select")}
                  className="flex-1 rounded-xl border border-white/10 py-2.5 text-sm font-medium hover:bg-white/5 transition"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#5B7FFF] py-2.5 text-sm font-bold text-white transition hover:bg-[#4669eb] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isFreePlan ? (
                    <>Create My Workspace</>
                  ) : (
                    <>Pay ₹{amount} & Onboard</>
                  )}
                </button>
              </div>
            </motion.form>
          )}

          {flow === "invitation_form" && (
            <motion.form
              onSubmit={handleInvitationSubmit}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="rounded-3xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-2xl space-y-4"
            >
              <h2 className="text-2xl font-bold tracking-tight mb-2">Create Wedding Invitation</h2>
              <p className="text-sm text-white/50 mb-4">
                Set up the initial invitation details. You can customize templates later.
              </p>

              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-[11px] text-white/50">Bride's First Name</span>
                  <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-rose-500/50">
                    <User className="h-4 w-4 text-white/40" />
                    <input
                      value={brideName}
                      onChange={(e) => setBrideName(e.target.value)}
                      placeholder="e.g. Priya"
                      className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                    />
                  </div>
                </label>
                <label className="block">
                  <span className="text-[11px] text-white/50">Groom's First Name</span>
                  <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-rose-500/50">
                    <User className="h-4 w-4 text-white/40" />
                    <input
                      value={groomName}
                      onChange={(e) => setGroomName(e.target.value)}
                      placeholder="e.g. Arjun"
                      className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                    />
                  </div>
                </label>
              </div>

              <label className="block">
                <span className="text-[11px] text-white/50">Event / Wedding Date</span>
                <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-rose-500/50">
                  <Calendar className="h-4 w-4 text-white/40" />
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="flex-1 bg-transparent text-sm outline-none text-white/80 [color-scheme:dark]"
                  />
                </div>
              </label>

              {pendingPlan === "PREMIUM" ? (
                <div className="space-y-4">
                  <label className="block">
                    <div className="flex justify-between items-center">
                      <span className="text-[11px] text-white/50">Bride's Website URL</span>
                      {brideSlugStatus === "available" && (
                        <span className="text-[10px] text-emerald-400 font-semibold">
                          Available
                        </span>
                      )}
                      {brideSlugStatus === "taken" && (
                        <span className="text-[10px] text-rose-400 font-semibold">Unavailable</span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 focus-within:border-rose-500/50">
                      <span className="text-xs text-white/30 font-medium">{displayHost}/i/</span>
                      <input
                        value={brideSlug}
                        onChange={(e) => {
                          setBrideSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, ""));
                          setBrideSlugStatus("idle");
                        }}
                        placeholder="bride-priya"
                        className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                      />
                      <button
                        type="button"
                        onClick={verifyBrideSlug}
                        disabled={brideSlugStatus === "checking"}
                        className="rounded-lg bg-white/10 hover:bg-white/20 text-white/80 text-[10px] font-bold px-2.5 py-1.5 transition shrink-0"
                      >
                        {brideSlugStatus === "checking" ? "Checking..." : "Check"}
                      </button>
                    </div>
                    {brideSlugError && (
                      <p className="text-[10px] text-rose-400 mt-1">{brideSlugError}</p>
                    )}
                  </label>

                  <label className="block">
                    <div className="flex justify-between items-center">
                      <span className="text-[11px] text-white/50">Groom's Website URL</span>
                      {groomSlugStatus === "available" && (
                        <span className="text-[10px] text-emerald-400 font-semibold">
                          Available
                        </span>
                      )}
                      {groomSlugStatus === "taken" && (
                        <span className="text-[10px] text-rose-400 font-semibold">Unavailable</span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 focus-within:border-rose-500/50">
                      <span className="text-xs text-white/30 font-medium">{displayHost}/i/</span>
                      <input
                        value={groomSlug}
                        onChange={(e) => {
                          setGroomSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, ""));
                          setGroomSlugStatus("idle");
                        }}
                        placeholder="groom-arjun"
                        className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                      />
                      <button
                        type="button"
                        onClick={verifyGroomSlug}
                        disabled={groomSlugStatus === "checking"}
                        className="rounded-lg bg-white/10 hover:bg-white/20 text-white/80 text-[10px] font-bold px-2.5 py-1.5 transition shrink-0"
                      >
                        {groomSlugStatus === "checking" ? "Checking..." : "Check"}
                      </button>
                    </div>
                    {groomSlugError && (
                      <p className="text-[10px] text-rose-400 mt-1">{groomSlugError}</p>
                    )}
                  </label>
                </div>
              ) : (
                <label className="block">
                  <span className="text-[11px] text-white/50">
                    Choose Wedding Website URL (Optional)
                  </span>
                  <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-rose-500/50">
                    <span className="text-xs text-white/30 font-medium">{displayHost}/i/</span>
                    <input
                      value={slug}
                      onChange={(e) =>
                        setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, ""))
                      }
                      placeholder="priya-arjun"
                      className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                    />
                  </div>
                </label>
              )}

              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                  {error}
                </div>
              )}

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setFlow("select")}
                  className="flex-1 rounded-xl border border-white/10 py-2.5 text-sm font-medium hover:bg-white/5 transition"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : pendingPlan === "PREMIUM" ? (
                    <>Pay ₹{pricing.finalPrice} & Onboard</>
                  ) : (
                    "Create & Continue"
                  )}
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
