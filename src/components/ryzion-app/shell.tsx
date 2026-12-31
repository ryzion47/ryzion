import {
  useEffect,
  useMemo,
  useState,
  useRef,
  Component,
  type ReactNode,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  projectContract,
  projectInvoiceNumber,
  receivedBaseBetween,
  summarizeLedger,
} from "@/lib/finance-ledger";
import { motion, AnimatePresence } from "motion/react";
import { Link, useNavigate, useLocation } from "@tanstack/react-router";
import { getPermissionsForPlan, type UserPermissions } from "@/lib/permissions";
import { OperatorThemeScope, useOperatorTheme } from "@/components/ryzion-app/theme-scope";
import {
  ModuleRegistryProvider,
  useModuleRegistry,
  BUSINESS_TYPES,
  type BusinessType,
} from "@/components/ryzion-app/modules";
import { StaffPunchCard } from "@/components/ryzion-app/staff-punch-card";

import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { listProjects } from "@/lib/projects.functions";
import { getFinanceOverview } from "@/lib/finance.functions";
import { getStorageSummary } from "@/lib/storage.functions";
import { fmtStorageSize, storageUsedPercent } from "@/lib/storage-summary";
import { isBookedStage } from "@/lib/crm-stage-roles";
import { timeAgo } from "@/lib/format-date";
import { formatInrShort } from "@/lib/format-money";
import { supabase } from "@/integrations/supabase/client";
import { createSubscriptionUpgradeOrder, updateSubscriptionPlan } from "@/lib/settings.functions";
import { resolvePromotion, type Promotion } from "@/lib/promotion";
import { getPublicPricingData } from "@/lib/platform-admin.functions";
import { startPlanCheckout, type PlanCode } from "@/lib/checkout";
import { getContactEmail } from "@/lib/env";
import { useOrganizations } from "@/lib/org";
import { getBusinessLabels } from "@/lib/business-engine";
import { toast } from "sonner";
import {
  detectDomainContext,
  getHostname,
  getDomainUrl,
  isSubdomainEnvironment,
  shouldUseSubdomains,
} from "../../lib/domain";
import {
  Users,
  Briefcase,
  Calendar,
  Image as ImageIcon,
  CheckSquare,
  Wallet,
  BarChart3,
  Sparkles,
  Globe,
  Settings,
  Search,
  Command,
  Bell,
  Plus,
  ChevronDown,
  ArrowUpRight,
  MoreHorizontal,
  Circle,
  Zap,
  Clock,
  CheckCircle2,
  LogOut,
  Heart,
  Palette,
  Mail,
  Rocket,
  UserCog,
  Loader2,
  Lock,
  Menu,
  FileText,
  Folder,
  UserCheck,
} from "lucide-react";

// Global cache for session user data to avoid redundant API queries and loading states on page transitions
let cachedUser: any = null;
let cachedLoading = true;
let isFetchingSession = false;
const cacheCallbacks = new Set<(data: { user: any; loading: boolean }) => void>();

export function clearSessionUserCache() {
  cachedUser = null;
  cachedLoading = true;
  isFetchingSession = false;
  cacheCallbacks.forEach((cb) => cb({ user: null, loading: true }));
}

export async function performSignOutRedirect(navigate: any) {
  clearSessionUserCache();
  const host = typeof window !== "undefined" ? window.location.hostname : "ryzionos.com";
  if (shouldUseSubdomains(host)) {
    window.location.href = `${getDomainUrl("login", host)}/logout`;
  } else {
    await supabase.auth.signOut();
    navigate({ to: "/login" });
  }
}

export function useSessionUser() {
  const [state, setState] = useState(() => ({
    user: cachedUser,
    loading: cachedLoading,
  }));

  useEffect(() => {
    const update = (data: { user: any; loading: boolean }) => {
      setState(data);
    };
    cacheCallbacks.add(update);

    async function load() {
      // Only trigger loading state update if we don't have a cached user yet
      if (!cachedUser) {
        cachedLoading = true;
        cacheCallbacks.forEach((cb) => cb({ user: null, loading: true }));
      }
      try {
        const { data: s } = await supabase.auth.getSession();
        const authUser = s.session?.user;

        if (!authUser) {
          if (typeof window !== "undefined") {
            window.localStorage.removeItem("ryzion.impersonating_user");
          }
          cachedUser = null;
          cachedLoading = false;
          cacheCallbacks.forEach((cb) => cb({ user: null, loading: false }));
          return;
        }

        // Fetch logged-in user profile & roles first
        const [{ data: profile }, { data: roles }] = await Promise.all([
          supabase
            .from("profiles")
            .select(
              "id,full_name,email,user_type,company_type,disabled_modules,studio,current_organization_id",
            )
            .eq("id", authUser.id)
            .maybeSingle(),
          supabase.from("user_roles").select("role").eq("user_id", authUser.id),
        ]);

        const loggedInRole = roles?.[0]?.role || "member";
        const isSuperAdmin = loggedInRole === "superadmin";

        const impersonatedEmail =
          isSuperAdmin && typeof window !== "undefined"
            ? window.localStorage.getItem("ryzion.impersonating_user")
            : null;

        if (!isSuperAdmin && typeof window !== "undefined") {
          window.localStorage.removeItem("ryzion.impersonating_user");
        }

        if (impersonatedEmail) {
          const { data: impProfile } = await supabase
            .from("profiles")
            .select(
              "id,full_name,email,user_type,company_type,disabled_modules,studio,current_organization_id",
            )
            .eq("email", impersonatedEmail)
            .maybeSingle();

          if (impProfile) {
            const { data: impRoles } = await supabase
              .from("user_roles")
              .select("role")
              .eq("user_id", impProfile.id);

            const impRole =
              impRoles?.[0]?.role || (impProfile.user_type === "INVITATION" ? "client" : "member");
            const name = impProfile.full_name || impProfile.email;
            const initials =
              name
                .split(" ")
                .map((p: string) => p[0])
                .slice(0, 2)
                .join("")
                .toUpperCase() || "I";

            let impPlan = "FREE";
            let impOrgName = null;
            let impOrgCreatedAt = null;
            let impOrgSettings = null;
            let impOrgTrialEndsAt = null;
            if (impProfile.current_organization_id) {
              const { data: org } = await supabase
                .from("organizations")
                .select("name, plan, created_at, settings, trial_ends_at")
                .eq("id", impProfile.current_organization_id)
                .maybeSingle();
              if (org?.plan) impPlan = org.plan;
              if (org?.name) impOrgName = org.name;
              if (org?.created_at) impOrgCreatedAt = org.created_at;
              if (org?.settings) impOrgSettings = org.settings;
              impOrgTrialEndsAt = org?.trial_ends_at ?? null;
            }

            cachedUser = {
              id: impProfile.id,
              email: impProfile.email,
              full_name: name,
              role: impRole,
              initials,
              user_type: impProfile.user_type || (impRole === "client" ? "INVITATION" : "STUDIO"),
              company_type: impProfile.company_type || null,
              disabled_modules: Array.isArray(impProfile.disabled_modules)
                ? (impProfile.disabled_modules as string[])
                : null,
              studio: impProfile.studio || null,
              plan: impPlan,
              organization_name: impOrgName,
              org_created_at: impOrgCreatedAt,
              org_settings: impOrgSettings,
              org_trial_ends_at: impOrgTrialEndsAt,
            };
            cachedLoading = false;
            cacheCallbacks.forEach((cb) => cb({ user: cachedUser, loading: false }));
            return;
          }
        }

        const name = profile?.full_name || authUser.email || "";
        const initials =
          name
            .split(" ")
            .map((p) => p[0])
            .slice(0, 2)
            .join("")
            .toUpperCase() || "R";

        let userPlan = "FREE";
        let userOrgName = null;
        let userOrgCreatedAt = null;
        let userOrgSettings = null;
        let userOrgTrialEndsAt = null;
        if (profile?.current_organization_id) {
          const { data: org } = await supabase
            .from("organizations")
            .select("name, plan, created_at, settings, trial_ends_at")
            .eq("id", profile.current_organization_id)
            .maybeSingle();
          if (org?.plan) userPlan = org.plan;
          if (org?.name) userOrgName = org.name;
          if (org?.created_at) userOrgCreatedAt = org.created_at;
          if (org?.settings) userOrgSettings = org.settings;
          userOrgTrialEndsAt = org?.trial_ends_at ?? null;
        }

        cachedUser = {
          id: authUser.id,
          email: profile?.email || authUser.email || "",
          full_name: name,
          role: loggedInRole,
          initials,
          user_type: profile?.user_type || null,
          company_type: profile?.company_type || null,
          disabled_modules: Array.isArray(profile?.disabled_modules)
            ? (profile.disabled_modules as string[])
            : null,
          studio: profile?.studio || null,
          plan: userPlan,
          organization_name: userOrgName,
          org_created_at: userOrgCreatedAt,
          org_settings: userOrgSettings,
          org_trial_ends_at: userOrgTrialEndsAt,
        };
        cachedLoading = false;
        cacheCallbacks.forEach((cb) => cb({ user: cachedUser, loading: false }));
      } catch (err) {
        console.error("Error loading session user:", err);
        cachedLoading = false;
        cacheCallbacks.forEach((cb) => cb({ user: null, loading: false }));
      }
    }

    // Trigger fetch if not already done or in progress
    if (!cachedUser && cachedLoading && !isFetchingSession) {
      isFetchingSession = true;
      load().finally(() => {
        isFetchingSession = false;
      });
    }

    const { data: sub } = supabase.auth.onAuthStateChange(() => load());
    window.addEventListener("ryzion:impersonation_changed", load);
    window.addEventListener("ryzion:subscription_updated", load);
    window.addEventListener("ryzion:modules_updated", load);
    window.addEventListener("storage", load);

    return () => {
      cacheCallbacks.delete(update);
      sub.subscription.unsubscribe();
      window.removeEventListener("ryzion:impersonation_changed", load);
      window.removeEventListener("ryzion:subscription_updated", load);
      window.removeEventListener("ryzion:modules_updated", load);
      window.removeEventListener("storage", load);
    };
  }, []);

  return state;
}

/**
 * True when the signed-in user is a restricted staff account. Used to hide destructive
 * controls (delete/remove) that the server also blocks via assertStaffCanMutate — the server
 * is the security boundary; this just keeps staff from seeing actions they can't take.
 */
export function useIsStaff(): boolean {
  const { user } = useSessionUser();
  return user?.role === "staff";
}

function TopBanner() {
  const [impersonatedUser, setImpersonatedUser] = useState<string | null>(null);

  useEffect(() => {
    const check = () => {
      const u =
        typeof window !== "undefined"
          ? window.localStorage.getItem("ryzion.impersonating_user")
          : null;
      setImpersonatedUser(u);
    };
    check();
    window.addEventListener("storage", check);
    window.addEventListener("ryzion:impersonation_changed", check);
    return () => {
      window.removeEventListener("storage", check);
      window.removeEventListener("ryzion:impersonation_changed", check);
    };
  }, []);

  const handleExitImpersonation = async () => {
    try {
      const { adminExitImpersonation } = await import("@/lib/platform-admin.functions");
      await adminExitImpersonation();
    } catch {
      /* ignore */
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("ryzion.impersonating_user");
      window.dispatchEvent(new Event("ryzion:impersonation_changed"));
      const host = window.location.hostname;
      window.location.href = `${getDomainUrl("app", host)}/app/admin`;
    }
  };

  if (impersonatedUser) {
    return (
      <div className="w-full bg-amber-400 text-amber-950 px-4 py-2 flex items-center justify-between text-xs font-semibold shadow-md z-50 sticky top-0 border-b border-amber-500">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-700 animate-pulse" />
          <span>
            Currently Impersonating:{" "}
            <strong className="underline font-bold">{impersonatedUser}</strong>
          </span>
        </div>
        <button
          onClick={handleExitImpersonation}
          className="px-3 py-1 rounded-lg bg-amber-950 text-amber-100 hover:bg-black font-medium transition-colors text-xs shadow cursor-pointer"
        >
          Exit Impersonation
        </button>
      </div>
    );
  }

  return null;
}

class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: any) {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 bg-red-950/40 border border-red-500/30 rounded-2xl m-6 text-red-200 backdrop-blur-xl">
          <h2 className="text-lg font-bold">Something went wrong during render:</h2>
          <pre className="mt-2 text-xs font-mono bg-black/40 p-4 rounded overflow-auto max-w-full">
            {this.state.error?.stack || this.state.error?.message}
          </pre>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs transition"
          >
            Reload Page
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export function Layout({
  children,
  activePath = "/app",
  breadcrumb = ["Studio", "Dashboard"],
}: {
  children: ReactNode;
  activePath?: string;
  breadcrumb?: string[];
}) {
  const [cmdOpen, setCmdOpen] = useState(false);
  const [dark, setDarkState] = useState(true);
  // Checkout for the trial-expired paywall below. A suspended workspace replaces the whole
  // shell, so the user cannot reach Settings to pay -- the paywall has to offer it directly,
  // or the only way out is emailing sales.
  const [checkoutPlan, setCheckoutPlan] = useState<PlanCode | null>(null);
  // #16: the paywall used to hardcode yearly, so a user who wanted to pay monthly had no
  // way to say so and was charged the annual amount.
  const [checkoutBilling, setCheckoutBilling] = useState<"monthly" | "yearly">("yearly");
  const createUpgradeOrder = useServerFn(createSubscriptionUpgradeOrder);
  const verifyUpgrade = useServerFn(updateSubscriptionPlan);
  // The real yearly saving for the paywall toggle badge: 25% while the founder offer is live,
  // 20% once it lapses. Fetched from the server (the same state the checkout prices from) so the
  // badge can never claim a discount the charge won't apply. Before the fetch lands it assumes
  // the offer is off (shows 20%), so the badge doesn't drop from an optimistic 25% a moment later.
  const fetchShellPricing = useServerFn(getPublicPricingData);
  const [paywallOffer, setPaywallOffer] = useState<{
    live: boolean;
    promotions: Promotion[];
  } | null>(null);
  useEffect(() => {
    let alive = true;
    fetchShellPricing()
      .then((res: any) => {
        if (alive)
          setPaywallOffer({ live: res?.offerLive !== false, promotions: res?.promotions ?? [] });
      })
      .catch(() => {
        /* keep the fail-open default */
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const paywallYearlyDiscount = resolvePromotion(
    "creator",
    "yearly",
    {},
    paywallOffer?.live ?? false,
    paywallOffer?.promotions && paywallOffer.promotions.length > 0
      ? paywallOffer.promotions
      : undefined,
  ).annualDiscountApplied;
  useEffect(() => {
    const s = typeof window !== "undefined" ? window.localStorage.getItem("ryzion.op.theme") : null;
    if (s === "light") setDarkState(false);
    else if (s === "dark") setDarkState(true);
  }, []);
  const setDark = (v: boolean | ((p: boolean) => boolean)) => {
    setDarkState((prev) => {
      const next = typeof v === "function" ? (v as (p: boolean) => boolean)(prev) : v;
      try {
        window.localStorage.setItem("ryzion.op.theme", next ? "dark" : "light");
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const [authChecked, setAuthChecked] = useState(false);
  const [authed, setAuthed] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const redirectToLogin = () => {
      const host = typeof window !== "undefined" ? window.location.hostname : "ryzionos.com";
      if (shouldUseSubdomains(host)) {
        const loginUrl = getDomainUrl("login", host);
        window.location.href = `${loginUrl}/login?redirectTo=${encodeURIComponent(window.location.href)}`;
      } else {
        navigate({ to: "/login" });
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      setAuthed(!!data.session);
      setAuthChecked(true);
      if (!data.session) redirectToLogin();
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setAuthed(!!session);
      if (event === "SIGNED_OUT") redirectToLogin();
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate]);

  const { user, loading } = useSessionUser();
  const location = useLocation();
  const path = location.pathname;

  const isRedirecting = useMemo(() => {
    if (!user) return false;
    if (user.user_type === "INVITATION") {
      return path.startsWith("/app/admin");
    } else if (user.user_type === "STUDIO") {
      return path.startsWith("/invitations");
    }
    return false;
  }, [user, path]);

  useEffect(() => {
    if (!user) return;

    // Subdomain Role-Based Enforcement Redirects
    const host = typeof window !== "undefined" ? window.location.hostname : "ryzionos.com";
    const context = detectDomainContext(host);
    if (shouldUseSubdomains(host)) {
      if (user.role === "superadmin") {
        if (context !== "app") {
          window.location.href = `${getDomainUrl("app", host)}/app/admin`;
          return;
        }
      } else if (user.user_type === "STUDIO") {
        if (context !== "studio") {
          window.location.href = `${getDomainUrl("studio", host)}/app`;
          return;
        }
      } else if (user.user_type === "INVITATION") {
        (async () => {
          const { data: orgs } = await supabase
            .from("organization_members")
            .select("role")
            .eq("user_id", user.id);
          const isClientRole = (orgs ?? []).some((o: any) => o.role === "client");
          if (isClientRole) {
            if (context !== "client") {
              window.location.href = `${getDomainUrl("client", host)}/invitations`;
            }
          } else {
            if (context !== "invitation") {
              window.location.href = `${getDomainUrl("invitation", host)}/invitations`;
            }
          }
        })();
        return;
      }
    }

    if (user.user_type === "INVITATION") {
      if (path.startsWith("/app/admin")) {
        navigate({ to: "/invitations" });
      }
    } else if (user.user_type === "STUDIO") {
      if (path.startsWith("/invitations")) {
        navigate({ to: "/app" });
      }
    }

    // Module Security Guard (Enforce backend & route security)
    const ROUTE_MODULE_MAP: Record<string, string> = {
      "/app/crm": "crm",
      "/app/client-portal": "clients",
      "/app/marketplace": "marketplace",
      "/app/vendor": "vendors",
      "/app/projects": "projects",
      "/app/calendar": "calendar",
      "/app/tasks": "tasks",
      "/app/builder": "builder",
      "/app/ai": "ai",
      "/app/finance": "finance",
      "/app/team": "team",
      "/app/analytics": "analytics",
      "/app/storage": "storage",
    };

    const targetModule = ROUTE_MODULE_MAP[path];
    if (
      targetModule &&
      Array.isArray(user.disabled_modules) &&
      user.disabled_modules.includes(targetModule)
    ) {
      toast.error(
        `Access Denied: The '${targetModule}' module is restricted by permission hierarchy.`,
      );
      navigate({ to: "/app" });
    }
  }, [user, path, navigate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if (e.key === "Escape") setCmdOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const isInvitationPaid =
    (user as any)?.invitation_account?.payment_status === "paid" ||
    (user as any)?.payment_status === "paid" ||
    (user as any)?.invitation_payment_status === "paid";
  const isPaid = user?.org_settings?.is_paid === true || isInvitationPaid;
  const isSuperadmin = user?.role === "superadmin";
  // Presentation only. The server decides — assertSubscriptionActive() in the
  // auth middleware refuses every workspace function once the trial elapses,
  // whatever this computes. This previously invented its own 15-day window from
  // org_created_at, which disagreed with the real trial and defaulted to "15
  // days remaining" for organizations that had none.
  const trialEndsAtTime = user?.org_trial_ends_at
    ? new Date(user.org_trial_ends_at).getTime()
    : null;
  const msRemaining = trialEndsAtTime === null ? null : trialEndsAtTime - Date.now();
  // No trial_ends_at means no trial — grandfathered orgs are never in trial mode
  // and never expired, matching the server.
  const isTrialActive = msRemaining !== null && msRemaining > 0;
  const daysRemaining = msRemaining === null ? 0 : Math.max(0, Math.ceil(msRemaining / 86_400_000));
  const isTrialExpired = msRemaining !== null && msRemaining <= 0;
  const isExpired = !isPaid && !isSuperadmin && isTrialExpired && !path.startsWith("/invitations");

  if (!authChecked || !authed || loading || !user || isRedirecting) {
    return (
      <div className="min-h-screen grid place-items-center bg-[var(--op-bg)] text-white/40 text-sm">
        Loading workspace…
      </div>
    );
  }

  const beginCheckout = (plan: PlanCode) => {
    setCheckoutPlan(plan);
    void startPlanCheckout({
      plan,
      billing: checkoutBilling,
      createOrder: createUpgradeOrder,
      verifyPayment: verifyUpgrade,
      prefill: { name: user?.full_name, email: user?.email },
      onSuccess: () => {
        toast.success("Payment confirmed. Restoring your workspace…");
        // getSubscriptionState caches for 30s, and the paywall is decided during render, so
        // a reload is the honest way to drop it rather than faking local state.
        setTimeout(() => window.location.reload(), 1200);
      },
      onError: (message) => toast.error(message),
      onFinally: () => setCheckoutPlan(null),
    });
  };

  // The company mailbox, which lives on the apex — deriving it from
  // VITE_BASE_DOMAIN would give an address on dev.ryzionos.com. This used to be
  // sales@, a role address with no mailbox behind it, on the one screen where a
  // customer is actively trying to pay us.
  const salesAddress = getContactEmail();

  const isBuilderPath = path === "/invitations/builder";

  if (isBuilderPath) {
    return (
      <ErrorBoundary>
        <OperatorThemeScope>
          <ModuleRegistryProvider user={user}>
            <div className={dark ? "dark" : ""}>
              <div className="min-h-screen bg-[#0a0a0b] text-[var(--op-fg)] antialiased">
                <main className="h-screen w-screen overflow-hidden">{children}</main>
              </div>
            </div>
          </ModuleRegistryProvider>
        </OperatorThemeScope>
      </ErrorBoundary>
    );
  }

  if (isExpired) {
    return (
      <ErrorBoundary>
        <OperatorThemeScope>
          <ModuleRegistryProvider user={user}>
            <div className={dark ? "dark" : ""}>
              <div className="min-h-screen bg-[var(--op-bg)] text-[var(--op-fg)] antialiased flex">
                <Sidebar activePath={activePath} />
                <div className="flex-1 min-h-screen grid place-items-center bg-[#0a0a0b]/90 p-8 backdrop-blur-3xl">
                  <div className="max-w-md w-full text-center space-y-6">
                    <div className="mx-auto h-16 w-16 rounded-full bg-rose-500/10 flex items-center justify-center border border-rose-500/20 text-rose-400">
                      <Clock className="h-8 w-8 animate-pulse" />
                    </div>
                    <div className="space-y-2">
                      <span className="text-[10px] font-bold tracking-widest text-rose-400 uppercase">
                        Trial Limit Reached
                      </span>
                      <h2 className="text-3xl font-semibold tracking-tight text-white font-display">
                        Workspace Suspended
                      </h2>
                      <p className="text-sm text-white/50 leading-relaxed">
                        Your free trial has expired. Choose a plan below to restore access — your
                        data is untouched and comes back the moment payment clears.
                      </p>
                    </div>

                    <div className="flex flex-col gap-3">
                      <div className="mx-auto mb-1 inline-flex rounded-xl border border-white/10 bg-white/[0.03] p-1">
                        {(["monthly", "yearly"] as const).map((period) => (
                          <button
                            key={period}
                            onClick={() => setCheckoutBilling(period)}
                            disabled={checkoutPlan !== null}
                            className={`rounded-lg px-4 py-1.5 text-[11px] font-bold capitalize transition disabled:opacity-50 ${
                              checkoutBilling === period
                                ? "bg-white text-black"
                                : "text-white/50 hover:text-white/80"
                            }`}
                          >
                            {period}
                            {period === "yearly" && paywallYearlyDiscount > 0
                              ? ` · save ${paywallYearlyDiscount}%`
                              : ""}
                          </button>
                        ))}
                      </div>
                      <button
                        onClick={() => beginCheckout("CREATOR")}
                        disabled={checkoutPlan !== null}
                        className="w-full rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-50 disabled:cursor-wait text-black py-3.5 text-xs font-bold shadow-lg transition-all"
                      >
                        {checkoutPlan === "CREATOR" ? "Opening checkout…" : "Upgrade to Creator"}
                      </button>
                      <button
                        onClick={() => beginCheckout("STUDIO")}
                        disabled={checkoutPlan !== null}
                        className="w-full rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-50 disabled:cursor-wait py-3.5 text-xs font-bold text-rose-200 transition-all"
                      >
                        {checkoutPlan === "STUDIO" ? "Opening checkout…" : "Upgrade to Studio"}
                      </button>
                      <button
                        onClick={async () => {
                          await performSignOutRedirect(navigate);
                        }}
                        className="w-full rounded-xl border border-white/10 hover:bg-white/5 py-3.5 text-xs font-bold text-white transition-all"
                      >
                        Sign Out
                      </button>
                      <a
                        href={`mailto:${salesAddress}?subject=Ryzion OS workspace activation - ${user?.email}&body=Hello Ryzion OS team,%0A%0AI could not complete checkout for my expired trial.%0A%0AWorkspace Owner: ${user?.full_name} (${user?.email})`}
                        className="text-[11px] text-white/35 hover:text-white/60 underline underline-offset-4 transition"
                      >
                        Trouble paying? Contact {salesAddress}
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </ModuleRegistryProvider>
        </OperatorThemeScope>
      </ErrorBoundary>
    );
  }

  const ROUTE_PERMISSION_MAP: Record<string, keyof UserPermissions> = {
    "/app/crm": "canUseCRM",
    "/app/proposals": "canUseCRM",
    "/app/builder": "canUseWebsiteBuilder",
    "/app/gallery": "canUseGallery",
    "/app/clients": "canUseClientPortal",
    "/app/client-portal": "canUseClientPortal",
    "/app/team": "canUseStaffPortal",
    "/app/staff-portal": "canUseStaffPortal",
    "/app/finance": "canUseFinance",
    "/app/payroll": "canUsePayroll",
    "/app/attendance": "canUseAttendance",
    "/app/automation": "canUseAutomation",
    "/app/ai": "canUseAI",
  };

  // The minimum plan each capability requires, so the lock message names the real
  // tier to upgrade to instead of always saying "Studio" (AI/automation need Growth).
  const CAPABILITY_MIN_PLAN: Record<keyof UserPermissions, string> = {
    canUseFinance: "Creator",
    canUseCRM: "Studio",
    canUseWebsiteBuilder: "Studio",
    canUseGallery: "Studio",
    canUseClientPortal: "Studio",
    canUseStaffPortal: "Studio",
    canUseInvitations: "Creator",
    canUseAI: "Growth",
    canUseAIFaceScan: "Growth",
    canUsePayroll: "Growth",
    canUseAttendance: "Growth",
    canUseAutomation: "Growth",
    canUseAPI: "Growth",
    canUseStorage: "Creator",
  } as Record<keyof UserPermissions, string>;

  const planPerms = getPermissionsForPlan(user?.plan || "FREE");
  const targetPrefix = Object.keys(ROUTE_PERMISSION_MAP).find((prefix) => path.startsWith(prefix));

  const isFeatureLocked = targetPrefix ? !planPerms[ROUTE_PERMISSION_MAP[targetPrefix]] : false;
  const requiredPlan =
    (targetPrefix && CAPABILITY_MIN_PLAN[ROUTE_PERMISSION_MAP[targetPrefix]]) || "a higher";

  return (
    <ErrorBoundary>
      <OperatorThemeScope>
        <ModuleRegistryProvider user={user}>
          <div className={dark ? "dark" : ""}>
            <div className="min-h-screen bg-[var(--op-bg)] text-[var(--op-fg)] antialiased selection:bg-[color-mix(in_oklab,var(--op-brand)_35%,transparent)]">
              <TopBanner />
              <div className="pointer-events-none fixed inset-0 opacity-70">
                <div className="absolute -top-40 -left-40 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--op-brand)_22%,transparent),transparent)]" />
                <div className="absolute top-1/3 -right-40 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--op-brand-2)_18%,transparent),transparent)]" />
              </div>

              <div className="relative flex h-screen overflow-hidden">
                <Sidebar activePath={activePath} />
                <div className="flex-1 min-w-0 flex flex-col h-screen overflow-hidden">
                  <Topbar
                    onCmd={() => setCmdOpen(true)}
                    dark={dark}
                    setDark={setDark}
                    breadcrumb={breadcrumb}
                  />
                  <main className="flex-1 px-6 sm:px-8 pb-24 overflow-y-auto">
                    {!isPaid &&
                      !isSuperadmin &&
                      isTrialActive &&
                      !path.startsWith("/invitations") && (
                        <div className="mb-6 rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4 text-xs flex items-center justify-between text-amber-200 gap-4">
                          <div className="flex items-center gap-2.5">
                            <Clock className="h-4 w-4 text-amber-400 shrink-0" />
                            <span>
                              <strong>Trial Mode:</strong> You have{" "}
                              <strong className="text-amber-300">{daysRemaining} days</strong>{" "}
                              remaining on your free trial (5GB storage cap).
                            </span>
                          </div>
                          {/* Was a mailto. This user is not locked out — the plan cards in
                              Settings work fine for them, so send them there. */}
                          <Link
                            to="/app/settings"
                            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-amber-950 font-bold transition shrink-0"
                          >
                            Upgrade Plan
                          </Link>
                        </div>
                      )}
                    {isFeatureLocked ? (
                      // The locked module is not rendered at all — not even as a blurred
                      // backdrop. Mounting it leaked its empty-state UI through the overlay and
                      // fired its serverFns, which the entitlement gate only answers with
                      // "Forbidden". A clean centered card is tidier and makes no doomed calls.
                      <div className="min-h-[500px] flex items-center justify-center">
                        <div className="max-w-md w-full rounded-3xl border border-white/10 bg-[#0d0d0f]/80 p-8 text-center backdrop-blur-xl shadow-2xl space-y-6">
                          <div className="mx-auto h-14 w-14 rounded-full bg-purple-500/10 flex items-center justify-center border border-purple-500/20 text-purple-400 animate-pulse">
                            <Lock className="h-6 w-6" />
                          </div>
                          <div className="space-y-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/10 px-3 py-1 border border-purple-500/20 text-[10px] font-bold text-purple-300 uppercase tracking-wider">
                              <Sparkles className="h-3 w-3" /> Upgrade Required
                            </span>
                            <h3 className="text-2xl font-bold tracking-tight text-white">
                              Feature Locked
                            </h3>
                            <p className="text-xs text-white/50 leading-relaxed">
                              This module is not available on your current plan. Upgrade to the{" "}
                              <strong>{requiredPlan}</strong> plan to unlock it.
                            </p>
                          </div>
                          <Link
                            to="/app/settings"
                            search={{ tab: "billing" }}
                            className="block w-full rounded-xl bg-purple-600 hover:bg-purple-500 text-white py-3 text-xs font-bold shadow-lg transition-all text-center"
                          >
                            Upgrade Subscription
                          </Link>
                        </div>
                      </div>
                    ) : (
                      children
                    )}
                  </main>
                </div>
              </div>

              <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
            </div>
          </div>
        </ModuleRegistryProvider>
      </OperatorThemeScope>
    </ErrorBoundary>
  );
}

export function AppShell() {
  return (
    <Layout activePath="/app" breadcrumb={["Studio", "Dashboard"]}>
      <DashboardContent />
    </Layout>
  );
}

function SidebarSkeleton() {
  return (
    <aside className="hidden lg:flex sticky top-0 h-screen w-[256px] shrink-0 flex-col border-r border-[var(--op-line)] bg-[#0a0a0b] p-4 text-white">
      {/* Header Skeleton */}
      <div className="flex items-center gap-2 rounded-xl px-2 py-4 mb-4 border-b border-white/10">
        <Skeleton className="h-8 w-8 rounded-lg bg-white/10" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-24 bg-white/10" />
          <Skeleton className="h-2.5 w-16 bg-white/10" />
        </div>
      </div>

      {/* Nav Link Skeletons */}
      <div className="flex-1 space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-2">
            <Skeleton className="h-4 w-4 rounded-md bg-white/10" />
            <Skeleton className="h-3 w-28 bg-white/10" />
          </div>
        ))}
      </div>

      {/* Footer Skeleton */}
      <div className="border-t border-white/10 pt-4">
        <div className="flex items-center gap-3 px-3 py-2">
          <Skeleton className="h-4 w-4 rounded-md bg-white/10" />
          <Skeleton className="h-3 w-16 bg-white/10" />
        </div>
      </div>
    </aside>
  );
}

/* ---------- Sidebar (Wedding OS module registry) ---------- */
/** Fired by the topbar's menu button to open the sidebar drawer on small screens. */
const MOBILE_NAV_EVENT = "ryzion:mobile-nav";

function Sidebar({ activePath }: { activePath: string }) {
  const { user, loading } = useSessionUser();
  const navigate = useNavigate();
  const {
    grouped,
    businessType,
    setBusinessType,
    disabled,
    toggleModule,
    role,
    availableModules,
    visibleModules,
  } = useModuleRegistry();
  const { orgs, active: activeOrg, switchOrg, loading: orgLoading } = useOrganizations();
  // While impersonating, the org list is the superadmin's own (none), so fall back to the studio
  // the session user resolved; a superadmin outside impersonation is on the platform itself
  // (QA 31 Dec, ISSUE-104).
  const sidebarStudioName =
    user?.organization_name ?? (user?.role === "superadmin" ? "Ryzion OS platform" : null);
  const [btOpen, setBtOpen] = useState(false);
  const [orgOpen, setOrgOpen] = useState(false);
  const [modOpen, setModOpen] = useState(false);
  const [q, setQ] = useState("");
  const [leadsCount, setLeadsCount] = useState<number | null>(null);
  // Below the lg breakpoint the sidebar is hidden; the topbar's menu button opens it as a drawer.
  // Phones had no way to move between modules at all (QA 24 Dec, ISSUE-027).
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => {
    const open = () => setMobileOpen(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener(MOBILE_NAV_EVENT, open);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(MOBILE_NAV_EVENT, open);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  const asideMode = mobileOpen
    ? "fixed inset-y-0 left-0 z-50 flex shadow-2xl lg:sticky lg:z-auto lg:shadow-none"
    : "hidden lg:flex sticky";
  const closeOnLink = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("a[href]")) setMobileOpen(false);
  };
  const backdrop = mobileOpen ? (
    <div
      aria-hidden
      className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
      onClick={() => setMobileOpen(false)}
    />
  ) : null;

  useEffect(() => {
    if (activeOrg?.id) {
      supabase
        .from("crm_leads")
        .select("*", { count: "exact", head: true })
        .eq("organization_id", activeOrg.id)
        .then(({ count }) => {
          setLeadsCount(count);
        });
    }
  }, [activeOrg?.id]);

  const filteredGrouped = useMemo(() => {
    if (!q.trim()) return grouped;
    const needle = q.toLowerCase();
    return grouped
      .map((g) => ({ ...g, items: g.items.filter((m) => m.label.toLowerCase().includes(needle)) }))
      .filter((g) => g.items.length > 0);
  }, [grouped, q]);

  // Modules this workspace can actually switch on, for the toggle drawer.
  //
  // This used to filter the whole MODULES catalogue by role alone, so a Creator workspace
  // was offered CRM, Proposals, Vendor Marketplace and Guest Portal — every one of which
  // is a Studio capability that lands on the "Feature Locked" wall when opened. The
  // registry's own entitlement list is the honest set: role, business type and plan, the
  // same three the sidebar navigation is built from.
  const toggleable = useMemo(() => availableModules.filter((m) => !m.core), [availableModules]);

  if (loading || !user || !role) {
    return <SidebarSkeleton />;
  }

  const isInvitation = user.user_type === "INVITATION";

  const activeBt = BUSINESS_TYPES.find((b) => b.id === businessType) ?? BUSINESS_TYPES[0];

  if (isInvitation) {
    const invitationLinks = [
      { id: "dashboard", label: "Dashboard", href: "/invitations", icon: Sparkles },
      { id: "templates", label: "Templates", href: "/invitations/templates", icon: Palette },
      { id: "builder", label: "Builder", href: "/invitations/builder", icon: Briefcase },
      { id: "guests", label: "Guests", href: "/invitations/guests", icon: Users },
      { id: "rsvp", label: "RSVP", href: "/invitations/rsvp", icon: Mail },
      { id: "publish", label: "Publish", href: "/invitations/publish", icon: Rocket },
      { id: "billing", label: "Billing", href: "/invitations/billing", icon: Wallet },
      { id: "profile", label: "Profile", href: "/invitations/profile", icon: UserCog },
    ];

    const disabledSet = new Set(user.disabled_modules || []);
    const visibleLinks = invitationLinks.filter((link) => !disabledSet.has(link.id));

    return (
      <>
        {backdrop}
        <aside
          onClickCapture={closeOnLink}
          className={`${asideMode} top-0 h-screen w-[256px] shrink-0 flex-col overflow-y-auto border-r border-[var(--op-line)] bg-[#0a0a0b] p-4 text-white`}
        >
          {/* Bride & Groom Header */}
          <div className="flex items-center gap-2 rounded-xl px-2 py-4 mb-4 border-b border-white/10">
            <div className="h-8 w-8 rounded-lg bg-rose-500/10 flex items-center justify-center text-rose-400">
              <Heart className="h-5 w-5 fill-rose-400/20" />
            </div>
            <div>
              <div className="text-[13px] font-bold text-white leading-none">
                {user.organization_name || "Your invitation"}
              </div>
              {/* Event-neutral: invitations are bought for birthdays and more, not only weddings. */}
              <div className="text-[10px] text-white/40 uppercase tracking-widest mt-1">
                Invitation portal
              </div>
            </div>
          </div>

          <nav className="flex-1 space-y-1">
            {visibleLinks.map((link) => {
              const isActive = activePath === link.href;
              return (
                <Link
                  key={link.id}
                  to={link.href}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] transition ${
                    isActive
                      ? "bg-rose-500/10 text-rose-400 font-medium"
                      : "text-white/60 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <link.icon className="h-4 w-4" />
                  <span>{link.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Footer actions */}
          <div className="border-t border-white/10 pt-4">
            <button
              onClick={async () => {
                await performSignOutRedirect(navigate);
              }}
              className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] text-white/60 hover:bg-white/[0.04] hover:text-white transition"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </button>
          </div>
        </aside>
      </>
    );
  }

  return (
    <>
      {backdrop}
      <aside
        onClickCapture={closeOnLink}
        style={mobileOpen ? { background: "var(--op-bg, #0a0a0b)" } : undefined}
        className={`${asideMode} top-0 h-screen w-[256px] shrink-0 flex-col border-r border-[var(--op-line)] bg-white/[0.02] backdrop-blur-xl`}
      >
        {/* Brand + org switcher */}
        <div className="px-4 pt-5 pb-3">
          <button
            onClick={() => setOrgOpen((v) => !v)}
            className="w-full flex items-center gap-2 rounded-xl px-1.5 py-1.5 hover:bg-white/[0.04] transition"
          >
            <div className="relative h-8 w-8 rounded-xl bg-black flex items-center justify-center overflow-hidden ring-1 ring-white/10">
              <div className="absolute inset-0 bg-[conic-gradient(from_180deg_at_50%_50%,var(--op-brand)_0deg,#7F45DA_180deg,var(--op-brand)_360deg)] opacity-60 blur-sm" />
              <span className="relative text-white text-[14px] font-black tracking-tighter">
                {(activeOrg?.name ?? sidebarStudioName ?? "").slice(0, 1).toUpperCase()}
              </span>
            </div>
            {/* Placeholders while the studio loads: it flashed "Ryzion OS Studio · admin"
                before the real name and role (QA 25 Dec, ISSUE-066). */}
            <div className="min-w-0 flex-1 text-left">
              <div className="text-[13.5px] font-semibold tracking-tight truncate">
                {activeOrg?.name ??
                  (orgLoading ? (
                    <Skeleton className="my-0.5 h-3.5 w-28" />
                  ) : (
                    (sidebarStudioName ?? "Your studio")
                  ))}
              </div>
              <div className="text-[10.5px] text-white/40 uppercase tracking-widest truncate">
                {activeOrg?.role ??
                  (orgLoading ? <Skeleton className="mt-1 h-2.5 w-14" /> : (role ?? ""))}
              </div>
            </div>
            <ChevronDown
              className={`h-3.5 w-3.5 text-white/40 transition ${orgOpen ? "rotate-180" : ""}`}
            />
          </button>

          <AnimatePresence>
            {orgOpen && orgs.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="mt-2 rounded-xl border border-[var(--op-line-strong)] bg-[var(--op-panel)]/95 p-1 backdrop-blur-xl"
              >
                {orgs.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => {
                      switchOrg(o.id);
                      setOrgOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] hover:bg-white/[0.06] transition ${o.id === activeOrg?.id ? "bg-white/[0.05]" : ""}`}
                  >
                    <span className="h-5 w-5 rounded-md bg-white/10 flex items-center justify-center text-[10px] font-bold">
                      {o.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="truncate text-white/85">{o.name}</span>
                    <span className="ml-auto text-[10px] text-white/40 uppercase tracking-widest">
                      {o.role}
                    </span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Business type pill */}
          {role === "superadmin" ? (
            <button
              onClick={() => setBtOpen((v) => !v)}
              className="mt-3 w-full flex items-center gap-2 rounded-xl border border-[var(--op-line-strong)] bg-white/[0.03] px-2.5 py-2 text-[12px] hover:bg-white/[0.06] transition"
            >
              <activeBt.icon className="h-3.5 w-3.5 text-[#a3b8ff]" />
              <span className="text-white/85 tracking-tight">{activeBt.label}</span>
              <span className="ml-auto text-[10px] text-white/40">Wedding OS</span>
              <ChevronDown
                className={`h-3 w-3 text-white/40 transition ${btOpen ? "rotate-180" : ""}`}
              />
            </button>
          ) : (
            <div className="mt-3 w-full flex items-center gap-2 rounded-xl border border-[var(--op-line-strong)] bg-white/[0.01] px-2.5 py-2 text-[12px]">
              <activeBt.icon className="h-3.5 w-3.5 text-[#a3b8ff]" />
              <span className="text-white/85 tracking-tight">{activeBt.label}</span>
              <span className="ml-auto text-[10px] text-white/40">Wedding OS</span>
            </div>
          )}

          <AnimatePresence>
            {btOpen && role === "superadmin" && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="mt-2 rounded-xl border border-[var(--op-line-strong)] bg-[var(--op-panel)]/95 p-1 backdrop-blur-xl"
              >
                {BUSINESS_TYPES.map((b) => {
                  const active = b.id === businessType;
                  return (
                    <button
                      key={b.id}
                      onClick={() => {
                        setBusinessType(b.id as BusinessType);
                        setBtOpen(false);
                      }}
                      className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] text-left transition ${
                        active
                          ? "bg-white/[0.08] text-white"
                          : "text-white/65 hover:bg-white/[0.05] hover:text-white"
                      }`}
                    >
                      <b.icon className="h-3.5 w-3.5" />
                      <span className="tracking-tight">{b.label}</span>
                      {active && (
                        <Circle className="ml-auto h-2 w-2 fill-[var(--op-brand)] text-[var(--op-brand)]" />
                      )}
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Module search */}
        <div className="px-3">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--op-line-strong)] bg-white/[0.03] px-3 py-1.5">
            <Search className="h-3.5 w-3.5 text-white/40" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filter modules…"
              // Theme tokens, not text-white: the global light-mode remap rewrites `text-white`
              // but not `::placeholder`, so placeholder:text-white/35 stayed near-white and
              // vanished on the light sidebar. --op-fg / --op-fg-subtle flip with the theme.
              className="flex-1 bg-transparent text-[12.5px] text-[var(--op-fg)] placeholder:text-[var(--op-fg-subtle)] outline-none"
            />
          </div>
        </div>

        {/* Grouped nav */}
        <nav className="mt-3 px-2 flex-1 overflow-y-auto space-y-3 pb-3">
          {filteredGrouped.map((group) => (
            <div key={group.section}>
              <div className="px-2 pt-1 pb-1 text-[10px] uppercase tracking-[0.18em] text-white/35">
                {group.section}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = activePath === item.href;
                  return (
                    <Link
                      key={item.id}
                      to={item.href}
                      data-active={isActive ? "true" : undefined}
                      className={`group flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13px] transition ${
                        isActive
                          ? "op-nav-active bg-[color:var(--op-brand)]/15 text-[var(--op-brand)] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--op-brand)_25%,transparent)]"
                          : "text-white/60 hover:bg-white/[0.04] hover:text-white/90"
                      }`}
                    >
                      <item.icon className="h-4 w-4" />
                      <span className="tracking-tight">{item.label}</span>
                      {item.id === "crm" ? (
                        leadsCount !== null && leadsCount > 0 ? (
                          <span className="ml-auto rounded-full bg-[var(--op-brand)]/15 text-[#a3b8ff] text-[10px] px-1.5 py-0.5">
                            {leadsCount}
                          </span>
                        ) : null
                      ) : item.badge ? (
                        <span className="ml-auto rounded-full bg-[var(--op-brand)]/15 text-[#a3b8ff] text-[10px] px-1.5 py-0.5">
                          {item.badge}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
          {filteredGrouped.length === 0 && (
            <div className="px-3 py-6 text-center text-[11.5px] text-white/40">
              No modules match "{q}".
            </div>
          )}
        </nav>

        {/* Modules manager */}
        <div className="border-t border-[var(--op-line)] p-3 space-y-2">
          <button
            onClick={() => setModOpen((v) => !v)}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] text-white/70 hover:bg-white/5 hover:text-white transition"
          >
            <Zap className="h-3.5 w-3.5" />
            <span className="tracking-tight">Manage modules</span>
            {/* On of available, not of the whole catalogue. This read "20/20" on a Creator
              workspace that can open seven modules — it counted tiers the plan does not
              include, and subtracted a `disabled` set that may name modules the workspace
              never had, so the numerator could drift below the truth as well. */}
            <span className="ml-auto text-[10px] text-white/40">
              {visibleModules.length}/{availableModules.length}
            </span>
          </button>

          <AnimatePresence>
            {modOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden rounded-xl border border-[var(--op-line-strong)] bg-[var(--op-panel)]/80"
              >
                <div className="max-h-64 overflow-y-auto p-1">
                  {toggleable.length === 0 && (
                    <div className="px-3 py-4 text-[11px] text-white/40">
                      No optional modules for this role.
                    </div>
                  )}
                  {toggleable.map((m) => {
                    const on = !disabled.has(m.id);
                    return (
                      <button
                        key={m.id}
                        onClick={() => toggleModule(m.id)}
                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] text-left hover:bg-white/5 transition"
                      >
                        <m.icon
                          className={`h-3.5 w-3.5 ${on ? "text-[#a3b8ff]" : "text-white/30"}`}
                        />
                        <span
                          className={`tracking-tight ${on ? "text-white/90" : "text-white/45"}`}
                        >
                          {m.label}
                        </span>
                        <span
                          aria-hidden
                          className={`ml-auto h-4 w-7 rounded-full relative transition ${
                            on ? "bg-[var(--op-brand)]" : "bg-white/10"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${
                              on ? "left-3.5" : "left-0.5"
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Ryzion AI Pro upsell — PARKED, not deleted. Kept for the Growth plan's AI tier.

            Its Upgrade button carried no onClick, so the card advertised a product and then
            did nothing when clicked. There is also nothing behind it yet: no AI Pro SKU
            exists in pricing.config or the plans table, so there is no price to charge and
            no entitlement to grant. Hiding it is the honest state until Growth ships.

            To bring it back: give the button a handler (the Link to /app/settings with
            search={{ tab: "billing" }} is the pattern the other upsells in this file use),
            and only render it when the workspace is below the plan that includes the AI
            tier — an unconditional upsell shows "Upgrade" to customers who already paid.

        <div className="rounded-2xl border border-[var(--op-line-strong)] bg-gradient-to-br from-[var(--op-brand)]/15 via-transparent to-[#7F45DA]/10 p-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[#a3b8ff]" />
            <span className="text-[11.5px] font-medium">Ryzion AI Pro</span>
          </div>
          <p className="mt-1 text-[10.5px] text-white/50 leading-relaxed">
            Unlock unlimited AI culling, chat, and forecasting.
          </p>
          <button className="mt-2 w-full rounded-lg bg-white text-black text-[11.5px] font-medium py-1.5 hover:bg-white/90 transition">
            Upgrade
          </button>
        </div>
        */}
        </div>
      </aside>
    </>
  );
}

/* ---------- Topbar ---------- */
function Topbar({
  onCmd,
  dark,
  setDark,
  breadcrumb,
}: {
  onCmd: () => void;
  dark: boolean;
  setDark: (v: boolean) => void;
  breadcrumb: string[];
}) {
  const { user, loading } = useSessionUser();

  if (loading || !user) {
    return null;
  }

  const isInvitation = user.user_type === "INVITATION";

  const displayBreadcrumb = isInvitation ? breadcrumb.filter((b) => b !== "Studio") : breadcrumb;

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--op-line)] bg-[var(--op-bg)]/70 backdrop-blur-xl">
      <div className="flex h-14 items-center gap-3 px-4 sm:px-8">
        <button
          type="button"
          aria-label="Open menu"
          onClick={() => window.dispatchEvent(new Event(MOBILE_NAV_EVENT))}
          className="lg:hidden -ml-1 rounded-lg p-2 text-white/70 hover:bg-white/5 hover:text-white"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 items-center gap-2 text-[13px] text-white/40">
          {displayBreadcrumb.map((b, i) => (
            <span
              key={i}
              // On phones only the current page fits; the trail starts at sm.
              className={`items-center gap-2 ${i === displayBreadcrumb.length - 1 ? "flex min-w-0" : "hidden sm:flex"}`}
            >
              {i > 0 && <span className="hidden text-white/20 sm:inline">/</span>}
              <span
                className={
                  i === displayBreadcrumb.length - 1
                    ? "truncate whitespace-nowrap text-white"
                    : "whitespace-nowrap"
                }
              >
                {b}
              </span>
            </span>
          ))}
        </div>

        <button
          onClick={onCmd}
          className="ml-4 hidden md:flex shrink-0 items-center gap-2 rounded-full border border-[var(--op-line-strong)] bg-white/[0.03] px-3 py-1.5 text-[12.5px] text-white/50 hover:text-white/80 hover:bg-white/[0.06] transition"
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          {/* Invitation customers have no clients, projects or invoices to search. The long hint
              only where it fits: at 1024 it wrapped to two lines (ISSUE-064). */}
          <span className="whitespace-nowrap">
            {isInvitation ? (
              "Jump to…"
            ) : (
              <>
                <span className="xl:hidden">Search…</span>
                <span className="hidden xl:inline">Search clients, projects, invoices…</span>
              </>
            )}
          </span>
          <span className="ml-2 flex items-center gap-1 text-[10.5px] text-white/40">
            <kbd className="rounded bg-white/10 px-1.5 py-0.5">⌘K</kbd>
          </span>
        </button>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={() => setDark(!dark)}
            className="h-8 px-2.5 text-[11.5px] rounded-lg hover:bg-[var(--op-panel-hover)] text-[var(--op-fg-muted)]"
          >
            {dark ? "Dark" : "Light"}
          </button>
          <NotificationsMenu user={user} />
          <UserChip />
        </div>
      </div>
    </header>
  );
}

function NotificationsMenu({ user }: { user: any }) {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user?.id) return;

    const fetchNotifications = async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("notifications")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false });
        if (!error && data) {
          setNotifications(data);
          setUnreadCount((data as any[]).filter((n: any) => !n.read).length);
        }
      } catch (err) {
        // Silently ignore notification fetch permission restrictions
      }
    };
    fetchNotifications();

    const channel = supabase
      .channel(`user-notifications-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          fetchNotifications();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const markAllAsRead = async () => {
    if (!user?.id || unreadCount === 0) return;
    const { error } = await (supabase as any)
      .from("notifications")
      .update({ read: true })
      .eq("user_id", user.id)
      .eq("read", false);
    if (!error) {
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    }
  };

  const markAsRead = async (id: string) => {
    const { error } = await (supabase as any)
      .from("notifications")
      .update({ read: true })
      .eq("id", id);
    if (!error) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="h-8 w-8 grid place-items-center rounded-lg hover:bg-[var(--op-panel-hover)] text-[var(--op-fg-muted)] relative transition-colors"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--op-brand)] ring-2 ring-[#0a0a0b]" />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 mt-2 w-80 rounded-2xl border border-[var(--op-line-strong)] bg-[#0d0d0f]/95 p-3 backdrop-blur-2xl shadow-2xl z-50 flex flex-col gap-2 max-h-[400px] overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <span className="text-[13px] font-semibold text-white/90">Notifications</span>
              {unreadCount > 0 && (
                <button
                  onClick={markAllAsRead}
                  className="text-[10px] text-[#9BA5F4] hover:text-[#A66EE8] transition-colors"
                >
                  Mark all as read
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 max-h-[300px] pr-1">
              {notifications.length === 0 ? (
                <div className="py-8 text-center text-white/40 text-[12px] italic">
                  No notifications yet.
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (!n.read) markAsRead(n.id);
                    }}
                    className={`p-2.5 rounded-xl border transition-colors cursor-pointer text-left ${
                      n.read
                        ? "bg-transparent border-transparent hover:bg-white/[0.02]"
                        : "bg-white/[0.03] border-white/[0.05] hover:bg-white/[0.05]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`text-[12px] font-medium leading-snug ${n.read ? "text-white/70" : "text-white"}`}
                      >
                        {n.title}
                      </span>
                      {!n.read && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--op-brand)] mt-1.5" />
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-white/40 leading-relaxed">{n.message}</p>
                    <div className="mt-1.5 text-[9.5px] text-white/30">
                      {new Date(n.created_at).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- Dashboard Content ---------- */
function UserChip() {
  const { user, loading } = useSessionUser();
  // The role in this workspace (owner/admin/member), the same label the sidebar shows. The
  // platform role said "ADMIN" for a studio owner (QA 24 Dec, ISSUE-004).
  const { active: activeOrg, loading: orgLoading } = useOrganizations();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  async function signOut() {
    await performSignOutRedirect(navigate);
  }
  if (loading || !user) return null;
  // An invitation customer is stored with the "client" role (a studio term); show what they bought.
  // Otherwise nothing rather than the platform role while the workspace loads (ISSUE-066).
  const roleLabel =
    user.user_type === "INVITATION"
      ? "Invitation"
      : (activeOrg?.role ?? (orgLoading ? "" : user.role));
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full pl-1 pr-3 py-1 hover:bg-white/5"
      >
        <span className="h-7 w-7 rounded-full bg-gradient-to-br from-[var(--op-brand)] to-[#7F45DA] ring-2 ring-white/10 grid place-items-center text-[11px] font-semibold">
          {user.initials}
        </span>
        <span className="hidden md:flex flex-col items-start leading-tight">
          <span className="text-[12px] text-white/90">{user.full_name}</span>
          <span className="min-h-[12px] text-[10px] uppercase tracking-widest text-[#9BA5F4]">
            {roleLabel}
          </span>
        </span>
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-[var(--op-line-strong)] bg-[var(--op-panel)]/95 p-2 backdrop-blur-2xl shadow-2xl">
          <div className="px-3 py-2">
            <div className="text-[12px] font-medium text-white/90">{user.full_name}</div>
            <div className="text-[11px] text-white/40">{user.email}</div>
            <div className="mt-1.5 inline-flex rounded bg-[var(--op-brand)]/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#9BA5F4]">
              {roleLabel}
            </div>
          </div>
          <div className="my-1 h-px bg-white/5" />
          <button
            onClick={signOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-white/80 hover:bg-white/5"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function DashboardContent() {
  const { user } = useSessionUser();
  const { active: activeOrg } = useOrganizations();
  // Use the SAME source as the Projects page (RLS-scoped listProjects serverFn) so the dashboard
  // can't show a project the Projects page doesn't — the "Test 11 appears on the dashboard but
  // Projects is empty" phantom came from the dashboard reading projects by activeOrg.id, which
  // could diverge from the identity/RLS scope the Projects page uses.
  const listProjectsFn = useServerFn(listProjects);
  // Money comes from the Finance page's own server function, so the dashboard's pending and
  // received can't disagree with Finance (₹99K here vs ₹86.5K there, QA 25 Dec, ISSUE-058).
  const financeOverviewFn = useServerFn(getFinanceOverview);
  // Exact storage usage, allocation and trend from the server; the browser read of every asset
  // row was capped at 1,000 rows (QA 26 Dec, ISSUE-076/080).
  const storageSummaryFn = useServerFn(getStorageSummary);
  // Plan-aware gating: only surface CTAs for modules this plan is entitled to,
  // so a trial dashboard never links to a "Feature Locked" paywall dead-end.
  const { availableModules } = useModuleRegistry();
  const hasModule = (id: string) => availableModules.some((m) => m.id === id);
  const hasCrm = hasModule("crm");

  const [stats, setStats] = useState({
    shootsCount: 0,
    outstandingAmount: 0,
    albumsCount: 0,
    revenueAmount: 0,
    activeProjectsCount: 0,
    storageBytes: 0,
    storageAllocatedBytes: 0,
    conversion: 0,
    // Last six calendar months, oldest first, for the KPI trend lines (ISSUE-032).
    receivedSeries: [] as number[],
    projectsSeries: [] as number[],
    storageSeries: [] as number[],
    pipeline: [
      { name: "New", count: 0, value: "₹0.0L", tone: "from-white/10", rawItems: [] as any[] },
      {
        name: "Qualified",
        count: 0,
        value: "₹0.0L",
        tone: "from-[var(--op-brand)]/25",
        rawItems: [] as any[],
      },
      {
        name: "Proposal",
        count: 0,
        value: "₹0.0L",
        tone: "from-[#7F45DA]/25",
        rawItems: [] as any[],
      },
      { name: "Won", count: 0, value: "₹0.0L", tone: "from-emerald-500/25", rawItems: [] as any[] },
    ],
    activities: [] as any[],
    projects: [] as any[],
  });
  const [loadingStats, setLoadingStats] = useState(true);

  useEffect(() => {
    if (!activeOrg?.id) {
      setLoadingStats(false);
      return;
    }

    let active = true;
    setLoadingStats(true);
    const storageMonthEnds = lastMonthEdges(6).map(([, to]) => to);

    Promise.all([
      // 1. Calendar events today
      supabase.from("calendar_events").select("id, event_type").eq("organization_id", activeOrg.id),

      // 2. Invoices + payments (outstanding + revenue): the Finance page's own ledger
      financeOverviewFn().catch(() => null),

      // 3. Gallery albums count
      supabase
        .from("gallery_albums")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", activeOrg.id),

      // 4. Projects — via the same RLS-scoped serverFn the Projects page uses, so the two always
      //    agree (returns rows directly, not a { data } envelope).
      listProjectsFn(),

      // 5. Storage used, allocation and month-end trend
      storageSummaryFn({ data: { monthEnds: storageMonthEnds } }).catch(() => null),

      // 6. CRM leads & stages (for conversion, pipeline and activities)
      (supabase as any)
        .from("crm_leads")
        .select(
          "id, budget_amount, stage_id, couple_name, created_at, source, city, is_album_submitted",
        )
        .eq("organization_id", activeOrg.id),
      supabase
        .from("crm_stages")
        .select("id, name, is_won, is_lost")
        .eq("organization_id", activeOrg.id)
        .order("position", { ascending: true }),
    ])
      .then(([events, finance, albums, projects, storage, leads, stages]) => {
        if (!active) return;

        const evts = events.data ?? [];
        const invs = finance?.invoices ?? [];
        // listProjectsFn returns the rows directly, not a { data } envelope.
        const projs = projects ?? [];
        const storageSummary = storage;
        const lds: any[] = leads.data ?? [];
        const stgs = stages.data ?? [];

        // Compute shoots count from calendar events + projects with event dates
        const projectShoots = projs.filter((p) => p.event_date).length;
        const shootsCount = evts.filter((e) => e.event_type === "shoot").length || projectShoots;

        // Money figures come from the same ledger as the Finance page: an invoice linked to a
        // project replaces that project's payment plan, so nothing is counted twice.
        // "Revenue" = money actually received, net of GST (GST is a pass-through liability).
        const ledger = {
          invoices: finance?.invoices ?? [],
          payments: finance?.payments ?? [],
          supersededProjectIds: [],
        };
        const money = finance ?? summarizeLedger(ledger);
        const revenueAmount = money.revenueReceivedBase;
        const outstandingAmount = money.outstanding;
        // Compute active projects
        const activeProjectsCount = projs.length;

        // Compute storage bytes
        const storageBytes = storageSummary?.usedBytes ?? 0;
        const storageAllocatedBytes = storageSummary?.allocatedBytes ?? 0;

        // Real monthly history for the KPI lines. They used to be hard-coded rising curves,
        // so a studio with 0% conversion and no storage still saw "growth" (ISSUE-032).
        const monthEdges = lastMonthEdges(6);
        const receivedSeries = monthEdges.map(([from, to]) =>
          receivedBaseBetween(ledger, from, to),
        );
        const countUpTo = (rows: any[], to: number, weight: (r: any) => number) =>
          rows.reduce((sum, r) => {
            const t = new Date(r.created_at ?? 0).getTime();
            return !isNaN(t) && t < to ? sum + weight(r) : sum;
          }, 0);
        const projectsSeries = monthEdges.map(([, to]) => countUpTo(projs, to, () => 1));
        const storageSeries =
          storageSummary?.series?.length === monthEdges.length
            ? storageSummary.series
            : monthEdges.map(() => storageBytes);

        // Compute conversion rate. Booked = a won stage or the advance stage ("Deposit Paid"),
        // the same rule as the pipeline's Won column and Analytics (QA 25 Dec, ISSUE-058).
        const stageById = new Map(stgs.map((s) => [s.id, s]));
        const wonLeads = lds.filter((l) => isBookedStage(stageById.get(l.stage_id)));
        const totalLeads = lds.length;
        // No leads means no conversion to measure, not 100% (QA 24 Dec, ISSUE-030).
        const conversion = totalLeads > 0 ? (wonLeads.length / totalLeads) * 100 : 0;

        // Map leads to New, Qualified, Proposal, Won pipeline segments
        const pipeline = [
          { name: "New", count: 0, value: 0, tone: "from-white/10", rawItems: [] as any[] },
          {
            name: "Qualified",
            count: 0,
            value: 0,
            tone: "from-[var(--op-brand)]/25",
            rawItems: [] as any[],
          },
          {
            name: "Proposal",
            count: 0,
            value: 0,
            tone: "from-[#7F45DA]/25",
            rawItems: [] as any[],
          },
          { name: "Won", count: 0, value: 0, tone: "from-emerald-500/25", rawItems: [] as any[] },
        ];

        lds.forEach((l) => {
          const stage = stgs.find((s) => s.id === l.stage_id);
          // A lost lead is in no column; it used to land in "New".
          if (stage?.is_lost) return;
          const stageName = (stage?.name ?? "").toLowerCase();
          let idx = 0; // default to New

          // The CRM's own stage names (Inquiry, Consultation, Quotation Sent, Deposit Paid,
          // Shoot & Deliverables, Completed) folded into the four dashboard columns.
          if (isBookedStage(stage)) {
            idx = 3; // Won
          } else if (["proposal", "quot", "sent"].some((k) => stageName.includes(k))) {
            idx = 2; // Proposal
          } else if (
            ["qualified", "discuss", "consult", "lead"].some((k) => stageName.includes(k))
          ) {
            idx = 1; // Qualified
          }

          pipeline[idx].count++;
          pipeline[idx].value += l.budget_amount ?? 0;
          pipeline[idx].rawItems.push({
            name: l.couple_name,
            date: l.created_at
              ? new Date(l.created_at).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                })
              : "—",
          });
        });

        // The pipeline shows CRM leads only. It used to fill "Won" with every project when the
        // CRM was empty, so a project still in Planning appeared as a won deal (ISSUE-030).

        const formattedPipeline = pipeline.map((p) => ({
          ...p,
          value: formatInrShort(p.value),
          rawItems: p.rawItems.slice(0, 3),
        }));

        // Dynamic Activity Feed: newest first, each with how long ago it really happened. The
        // labels used to be fixed ("Recent", "1d", "2d"), so a lead added a minute ago read "2d"
        // (QA 25 Dec, ISSUE-058).
        const activities: any[] = [];
        const at = (v: unknown) => {
          const t = new Date(String(v ?? "")).getTime();
          return Number.isNaN(t) ? 0 : t;
        };

        // a. Project & Payment activities
        projs.forEach((p) => {
          let notesData: any = null;
          try {
            notesData = typeof p.notes === "string" ? JSON.parse(p.notes) : p.notes;
          } catch {
            // notes is malformed JSON — leave notesData null and fall through
          }
          const splits = notesData?.payments?.splits || [];
          const recSplits = splits.filter((s: any) => s.status === "Received");
          if (recSplits.length > 0) {
            const paid = recSplits.reduce((sum: number, s: any) => sum + Number(s.amount || 0), 0);
            const lastAt = Math.max(
              ...recSplits.map((s: { received_at?: string | null; due_date?: string | null }) =>
                at(s.received_at || s.due_date),
              ),
              at(p.updated_at),
            );
            activities.push({
              icon: CheckCircle2,
              color: "text-emerald-400",
              text: `${p.name}: payment received`,
              at: lastAt,
              sub: `₹${paid.toLocaleString("en-IN")} received so far`,
            });
          }
          activities.push({
            icon: Users,
            color: "text-indigo-400",
            text: `Project created — ${p.name}`,
            at: at(p.created_at),
            sub: `₹${Number(p.budget_inr || 0).toLocaleString("en-IN")} · ${p.type || "Event"}`,
          });
        });

        // b. Invoices activities
        invs
          .filter((i) => i.status === "paid" && i.source !== "project")
          .forEach((i) => {
            activities.push({
              icon: CheckCircle2,
              color: "text-emerald-400",
              text: `${i.client_name ?? "Client"} paid invoice ${i.number}`,
              at: at(i.paid_at || i.issued_at),
              sub: `₹${Number(i.total_amount ?? 0).toLocaleString("en-IN")} · paid`,
            });
          });

        // c. New leads activities
        lds.forEach((l) => {
          activities.push({
            icon: Users,
            color: "text-purple-400",
            text: `New lead — ${l.couple_name}`,
            at: at(l.created_at),
            sub: [l.source || "Direct", l.city].filter(Boolean).join(" · "),
          });
        });

        activities.sort((a, b) => b.at - a.at);
        for (const a of activities) a.time = a.at ? timeAgo(a.at) : "";

        if (activities.length === 0) {
          activities.push({
            icon: CheckCircle2,
            color: "text-white/40",
            text: "No recent activity logged.",
            time: "—",
            sub: "System is ready",
          });
        }

        setStats({
          shootsCount,
          outstandingAmount,
          albumsCount: albums.count ?? 0,
          revenueAmount,
          activeProjectsCount,
          storageBytes,
          storageAllocatedBytes,
          conversion,
          receivedSeries,
          projectsSeries,
          storageSeries,
          pipeline: formattedPipeline,
          activities: activities.slice(0, 5),
          projects: projs.slice(0, 5),
        });
        setLoadingStats(false);
      })
      .catch((err) => {
        console.error("Error loading dashboard stats:", err);
        if (active) {
          setLoadingStats(false);
        }
      });

    return () => {
      active = false;
    };
  }, [activeOrg?.id]);

  const todayStr = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const fmtStorage = fmtStorageSize;
  const storagePercent = storageUsedPercent(stats.storageBytes, stats.storageAllocatedBytes);

  const fmtCurrency = (val: number) => {
    if (val === 0) return "₹0.0L";
    if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
    return `₹${(val / 1000).toFixed(0)}K`;
  };

  const labels = getBusinessLabels((activeOrg as any)?.business_type);

  return (
    <div className="mx-auto max-w-7xl pt-8 space-y-6">
      {/* Staff attendance punch — self-hides for non-staff */}
      <StaffPunchCard />
      {/* Greeting */}
      <div className="flex items-end justify-between gap-6 flex-wrap">
        <div>
          <p className="text-[11px] uppercase tracking-[0.24em] text-white/40">{todayStr}</p>
          <h1 className="mt-2 text-[38px] leading-[1.05] tracking-tight font-semibold">
            {/* Follows the viewer's clock, not a fixed "Good morning" (ISSUE-031). The server
                renders in UTC, so the text may change on hydration. */}
            <span suppressHydrationWarning>{greetingFor(new Date().getHours())}</span>,{" "}
            {user?.full_name?.split(" ")[0] ?? "User"}.
          </h1>
          <p className="mt-2 text-[14px] text-white/50">
            You have{" "}
            <span className="text-white">
              {stats.shootsCount} {labels.event.toLowerCase()}
              {stats.shootsCount === 1 ? "" : "s"} scheduled
            </span>
            , <span className="text-white">{fmtCurrency(stats.outstandingAmount)} pending</span> in
            invoices, and{" "}
            {/* It counts gallery albums, so say albums: "1 galleries & albums" read oddly. */}
            <span className="text-white">
              {stats.albumsCount} {stats.albumsCount === 1 ? "album" : "albums"}
            </span>{" "}
            in your gallery.
          </p>
        </div>
        <div className="flex gap-2">
          {hasCrm && (
            <QuickButton icon={<Plus className="h-3.5 w-3.5" />} label="Add lead" to="/app/crm" />
          )}
          <QuickButton
            icon={<Briefcase className="h-3.5 w-3.5" />}
            label="New project"
            to="/app/projects"
          />
          {hasModule("finance") && (
            <QuickButton
              icon={<Wallet className="h-3.5 w-3.5" />}
              label="Invoice"
              to="/app/finance"
              primary
            />
          )}
        </div>
      </div>

      {loadingStats ? (
        <div className="py-12 flex justify-center items-center">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--op-brand)] opacity-60" />
        </div>
      ) : (
        <>
          {/* KPI bento */}
          <div className="grid grid-cols-12 gap-4">
            <Kpi
              className="col-span-12 sm:col-span-6 lg:col-span-3"
              // Money received to date, net of GST. Analytics shows the same figure per period
              // next to booked value; both used to be labelled "Revenue" (ISSUE-023).
              label="Received"
              value={fmtCurrency(stats.revenueAmount)}
              delta="Excl. GST"
              spark={stats.receivedSeries}
            />
            <Kpi
              className="col-span-12 sm:col-span-6 lg:col-span-3"
              label="Active projects"
              value={stats.activeProjectsCount.toString()}
              delta="Total"
              spark={stats.projectsSeries}
            />
            <Kpi
              className="col-span-12 sm:col-span-6 lg:col-span-3"
              label="Storage used"
              value={fmtStorage(stats.storageBytes)}
              delta="100% cloud"
              spark={stats.storageSeries}
            />
            <Kpi
              className="col-span-12 sm:col-span-6 lg:col-span-3"
              label="Conversion"
              value={`${stats.conversion.toFixed(1)}%`}
              delta="Leads won"
            />

            {/* Pipeline preview — CRM only; hidden on plans without CRM so it
                never dead-ends at the paywall */}
            {hasCrm && (
              <Card className="col-span-12 lg:col-span-8">
                <CardHeader
                  eyebrow="CRM"
                  title="Pipeline"
                  action={
                    <a
                      href="/app/crm"
                      className="text-[12px] text-white/50 hover:text-white flex items-center gap-1"
                    >
                      Open board <ArrowUpRight className="h-3 w-3" />
                    </a>
                  }
                />
                <div className="grid grid-cols-4 gap-3">
                  {stats.pipeline.map((s) => (
                    <div
                      key={s.name}
                      className={`rounded-xl border border-[var(--op-line-strong)] bg-gradient-to-b ${s.tone} to-transparent p-3.5`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11.5px] text-white/60">{s.name}</span>
                        <span className="text-[11px] text-white/40">{s.count}</span>
                      </div>
                      <div className="mt-2 text-[18px] font-semibold tracking-tight">{s.value}</div>
                      <div className="mt-3 space-y-1.5">
                        {s.rawItems.length === 0 ? (
                          <div className="text-[10px] text-white/30 italic py-2">No leads yet</div>
                        ) : (
                          s.rawItems.map((item, i) => (
                            <div
                              key={i}
                              className="rounded-lg bg-white/[0.04] border border-[var(--op-line)] px-2 py-1.5"
                            >
                              <div className="text-[11px] text-white/80 truncate">{item.name}</div>
                              <div className="text-[10px] text-white/40">{item.date}</div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Activity feed — widens to fill the row when the pipeline card is hidden */}
            <Card className={`col-span-12 ${hasCrm ? "lg:col-span-4" : "lg:col-span-12"}`}>
              <CardHeader eyebrow="Live" title="Activity" />
              <ul className="space-y-3.5">
                {stats.activities.map((a, i) => (
                  <li key={i} className="flex gap-3">
                    <div className="mt-0.5 h-7 w-7 shrink-0 rounded-lg bg-white/[0.05] border border-[var(--op-line)] grid place-items-center">
                      <a.icon className={`h-3.5 w-3.5 ${a.color}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] text-white/90 truncate">{a.text}</div>
                      <div className="text-[11px] text-white/40">{a.sub}</div>
                    </div>
                    <span className="text-[10.5px] text-white/40 shrink-0">{a.time}</span>
                  </li>
                ))}
              </ul>
            </Card>

            {/* Projects table */}
            <Card className="col-span-12 lg:col-span-8">
              <CardHeader
                eyebrow="Projects"
                title="Upcoming shoots"
                action={
                  <div className="flex items-center gap-1.5">
                    <FilterPill active>All</FilterPill>
                  </div>
                }
              />
              <div className="overflow-hidden rounded-xl border border-[var(--op-line)]">
                <table className="w-full text-[12.5px]">
                  <thead className="bg-white/[0.02]">
                    <tr className="text-left text-[11px] uppercase tracking-wider text-white/40">
                      <th className="px-4 py-2.5 font-medium">Project</th>
                      <th className="px-4 py-2.5 font-medium">Date</th>
                      <th className="px-4 py-2.5 font-medium">Team</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium text-right">Value</th>
                      <th className="px-2 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {stats.projects.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-white/40 italic">
                          No upcoming projects scheduled yet.
                        </td>
                      </tr>
                    ) : (
                      stats.projects.map((p, i) => {
                        const statusTone =
                          p.status === "active" || p.status === "Confirmed" ? "emerald" : "amber";
                        return (
                          <tr key={i} className="hover:bg-white/[0.03] transition group">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-[var(--op-brand)]/40 to-[#7F45DA]/40 ring-1 ring-white/10" />
                                <span className="text-white/90">{p.name}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-white/60">
                              {p.event_date
                                ? new Date(p.event_date).toLocaleDateString("en-US", {
                                    weekday: "short",
                                    month: "short",
                                    day: "numeric",
                                  })
                                : "—"}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex -space-x-1.5">
                                {Array.from({ length: Number(p.team_size ?? 0) })
                                  .slice(0, 3)
                                  .map((_, j) => (
                                    <div
                                      key={j}
                                      className="h-5 w-5 rounded-full bg-gradient-to-br from-white/40 to-white/10 ring-2 ring-[#0a0a0b]"
                                    />
                                  ))}
                                {Number(p.team_size ?? 0) > 3 && (
                                  <span className="h-5 w-5 rounded-full bg-white/10 ring-2 ring-[#0a0a0b] text-[9px] grid place-items-center text-white/70">
                                    +{Number(p.team_size) - 3}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <StatusPill tone={statusTone}>{p.status}</StatusPill>
                            </td>
                            <td className="px-4 py-3 text-right text-white/90 tabular-nums">
                              {fmtCurrency(p.budget_inr)}
                            </td>
                            <td className="px-2 py-3 text-right">
                              <button className="h-6 w-6 grid place-items-center rounded hover:bg-white/10 text-white/40 group-hover:text-white/70">
                                <MoreHorizontal className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* AI + storage */}
            <Card className="col-span-12 lg:col-span-4 relative overflow-hidden">
              <div className="absolute -top-16 -right-16 h-48 w-48 rounded-full bg-[radial-gradient(closest-side,rgba(74,91,224,0.35),transparent)]" />
              {hasModule("ai") ? (
                <>
                  {/* AI Copilot is a Growth+ capability (hasModule("ai") is true only
                      when the plan entitles it). Its actions open the real Copilot. */}
                  <CardHeader eyebrow="AI Copilot" title="Today's brief" />
                  <p className="text-[13px] leading-relaxed text-white/70">
                    {stats.shootsCount > 0
                      ? `You have ${stats.shootsCount} ${labels.event.toLowerCase()}${stats.shootsCount === 1 ? "" : "s"} scheduled. System is running cleanly with no alerts.`
                      : `You have no ${labels.event.toLowerCase()}s scheduled for today. Focus on culling galleries or follow up with leads.`}
                  </p>
                  <div className="mt-4 flex gap-2">
                    <Link
                      to="/app/ai"
                      className="flex-1 text-center rounded-lg bg-white text-black text-[12px] font-medium py-2 hover:bg-white/90"
                    >
                      Send reminders
                    </Link>
                    <Link
                      to="/app/ai"
                      className="rounded-lg border border-white/15 text-[12px] px-3 py-2 hover:bg-white/5"
                    >
                      Ask
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  {/* Creator/Studio have no AI entitlement — show a real, data-driven
                      focus card with working links instead of a dead AI widget. */}
                  <CardHeader eyebrow="Today's focus" title="What needs you" />
                  <p className="text-[13px] leading-relaxed text-white/70">
                    {stats.shootsCount > 0
                      ? `You have ${stats.shootsCount} ${labels.event.toLowerCase()}${stats.shootsCount === 1 ? "" : "s"} scheduled${stats.outstandingAmount > 0 ? ` and ${fmtCurrency(stats.outstandingAmount)} pending in invoices` : ""}.`
                      : `No ${labels.event.toLowerCase()}s scheduled today. Catch up on ${labels.deliverable.toLowerCase()}s or follow up with leads.`}
                  </p>
                  <div className="mt-4 flex gap-2">
                    {hasModule("finance") && (
                      <Link
                        to="/app/finance"
                        className="flex-1 text-center rounded-lg bg-white text-black text-[12px] font-medium py-2 hover:bg-white/90"
                      >
                        Review invoices
                      </Link>
                    )}
                    <Link
                      to="/app/projects"
                      className={`rounded-lg border border-white/15 text-[12px] px-3 py-2 hover:bg-white/5 ${hasModule("finance") ? "" : "flex-1 text-center"}`}
                    >
                      View projects
                    </Link>
                  </div>
                  <Link
                    to="/pricing"
                    className="mt-3 inline-flex items-center gap-1 text-[11px] text-[var(--op-brand)] hover:underline"
                  >
                    <Sparkles className="h-3 w-3" /> Unlock AI Copilot on Growth
                  </Link>
                </>
              )}

              <div className="mt-5 pt-5 border-t border-[var(--op-line)]">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-white/60">Storage</span>
                  <span className="text-white/40">
                    {fmtStorage(stats.storageBytes)}
                    {stats.storageAllocatedBytes > 0
                      ? ` of ${fmtStorage(stats.storageAllocatedBytes)}`
                      : ""}{" "}
                    used
                  </span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${storagePercent}%` }}
                    transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full rounded-full bg-gradient-to-r from-[var(--op-brand)] to-[#7F45DA]"
                  />
                </div>
              </div>
            </Card>
          </div>
        </>
      )}

      {/* Empty-state showcase */}
      <Card>
        <CardHeader eyebrow="Overview" title="Deliveries" />
        <div className="py-12 text-center">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-white/[0.04] border border-[var(--op-line)] grid place-items-center">
            <ImageIcon className="h-6 w-6 text-white/40" />
          </div>
          <h3 className="mt-4 text-[16px] font-medium">No deliveries yet</h3>
          <p className="mt-1.5 text-[13px] text-white/50 max-w-sm mx-auto">
            When you export a gallery or film, it appears here with signed download links and
            analytics.
          </p>
          <Link
            to="/app/gallery"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-white text-black text-[12.5px] font-medium px-3.5 py-2 hover:bg-white/90"
          >
            <Plus className="h-3.5 w-3.5" /> Create delivery
          </Link>
        </div>
      </Card>
    </div>
  );
}

/* ---------- Primitives ---------- */
function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className={`relative rounded-2xl border border-white/[0.07] bg-white/[0.02] backdrop-blur-xl p-5 shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset,0_20px_60px_-20px_rgba(0,0,0,0.6)] ${className}`}
    >
      {children}
    </motion.div>
  );
}

function CardHeader({
  eyebrow,
  title,
  action,
}: {
  eyebrow?: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        {eyebrow && (
          <p className="text-[10.5px] uppercase tracking-[0.22em] text-white/40">{eyebrow}</p>
        )}
        <h3 className="mt-1 text-[15.5px] font-semibold tracking-tight">{title}</h3>
      </div>
      {action}
    </div>
  );
}

function greetingFor(hour: number) {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

/** [start, end) of each of the last `n` calendar months, oldest first. */
function lastMonthEdges(n: number, now = new Date()): [number, number][] {
  const edges: [number, number][] = [];
  for (let i = n - 1; i >= 0; i--) {
    const from = new Date(now.getFullYear(), now.getMonth() - i, 1).getTime();
    const to = new Date(now.getFullYear(), now.getMonth() - i + 1, 1).getTime();
    edges.push([from, to]);
  }
  return edges;
}

function Kpi({
  label,
  value,
  delta,
  spark,
  className = "",
}: {
  label: string;
  value: string;
  /** A neutral caption chip ("Total", "Excl. GST"); not a claim of growth. */
  delta: string;
  /** Real history, oldest first. Omitted or fewer than two points: no line is drawn. */
  spark?: number[];
  className?: string;
}) {
  const gid = `g-${label.replace(/[^a-z0-9]/gi, "")}`;
  const series = spark && spark.length >= 2 ? spark : null;
  const points = series
    ? (() => {
        const max = Math.max(...series);
        const min = Math.min(...series);
        return series
          .map((v, i) => {
            const x = (i / (series.length - 1)) * 100;
            // A flat series (no change, or all zero) draws a flat line near the bottom.
            const y = max === min ? 90 : 100 - ((v - min) / (max - min)) * 90;
            return `${x},${y}`;
          })
          .join(" ");
      })()
    : null;

  return (
    <Card className={className}>
      {/* On a narrow tile the chip drops below the label instead of either wrapping
          mid-phrase ("Excl. / GST") or cutting the label short. */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="text-[11.5px] text-white/50 whitespace-nowrap">{label}</span>
        <span className="shrink-0 whitespace-nowrap text-[10.5px] rounded-full px-1.5 py-0.5 text-white/60 bg-white/10">
          {delta}
        </span>
      </div>
      <div className="mt-2 text-[28px] font-semibold tracking-tight tabular-nums">{value}</div>
      {points ? (
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="mt-2 h-10 w-full"
          role="img"
          aria-label={`${label}, last ${series!.length} months`}
        >
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#4A5BE0" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#4A5BE0" stopOpacity="0" />
            </linearGradient>
          </defs>
          <polyline points={points} fill="none" stroke="#4A5BE0" strokeWidth="1.5" />
          <polygon points={`0,100 ${points} 100,100`} fill={`url(#${gid})`} />
        </svg>
      ) : (
        <div className="mt-2 h-10" aria-hidden />
      )}
    </Card>
  );
}

function QuickButton({
  icon,
  label,
  primary,
  to,
}: {
  icon: ReactNode;
  label: string;
  primary?: boolean;
  to: string;
}) {
  return (
    <Link
      to={to}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-medium transition ${
        primary
          ? "bg-white text-black hover:bg-white/90"
          : "border border-[var(--op-line-strong)] bg-white/[0.03] text-white/80 hover:bg-white/[0.06]"
      }`}
    >
      {icon}
      {label}
    </Link>
  );
}

function FilterPill({ children, active }: { children: ReactNode; active?: boolean }) {
  return (
    <button
      className={`text-[11.5px] rounded-full px-2.5 py-1 border transition ${
        active
          ? "bg-white text-black border-white"
          : "border-[var(--op-line-strong)] text-white/60 hover:text-white hover:bg-white/5"
      }`}
    >
      {children}
    </button>
  );
}

function StatusPill({
  tone,
  children,
}: {
  tone: "emerald" | "amber" | "white";
  children: ReactNode;
}) {
  const map = {
    emerald: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/20",
    amber: "bg-amber-500/10 text-amber-300 ring-amber-500/20",
    white: "bg-white/5 text-white/70 ring-white/10",
  } as const;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] ring-1 ${map[tone]}`}
    >
      <Circle className="h-1.5 w-1.5 fill-current" />
      {children}
    </span>
  );
}

/* ---------- Command Palette ---------- */
function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const listProjectsFn = useServerFn(listProjects);
  // Invitation customers get their own pages. They used to be offered studio actions (New lead,
  // New invoice, Go to CRM…) that only led to "Feature locked" screens.
  const { user } = useSessionUser();
  const isInvitation = user?.user_type === "INVITATION";

  // Projects are searched live so typing a project name actually finds it. The palette used to
  // match only the six static commands below, so "search clients, projects, invoices…" never
  // returned a project — the reported bug. Only fetched while the palette is open; shares the
  // ["projects"] cache with the Projects page.
  const { data: projects = [] } = useQuery({
    queryKey: ["projects"],
    queryFn: () => listProjectsFn(),
    enabled: open && !isInvitation,
  });

  // Leads, clients, invoices and photo folders are searched too. The placeholder promises
  // "clients, projects, invoices…", but only projects used to match (ISSUE-050). Each source
  // is searched only when this plan includes its module, so results never open a paywall.
  const { active: activeOrg } = useOrganizations();
  const { availableModules } = useModuleRegistry();
  const hasModule = (id: string) => availableModules.some((m) => m.id === id);
  const canCrm = hasModule("crm");
  const canFinance = hasModule("finance");
  const [term, setTerm] = useState("");

  const commands = useMemo(
    () =>
      isInvitation
        ? [
            { icon: Sparkles, label: "Dashboard", to: "/invitations", keywords: "home overview" },
            {
              icon: Palette,
              label: "Templates",
              to: "/invitations/templates",
              keywords: "design theme look",
            },
            {
              icon: Briefcase,
              label: "Builder",
              to: "/invitations/builder",
              keywords: "edit website page",
            },
            { icon: Users, label: "Guests", to: "/invitations/guests", keywords: "list invite" },
            { icon: Mail, label: "RSVP", to: "/invitations/rsvp", keywords: "replies responses" },
            {
              icon: Rocket,
              label: "Publish",
              to: "/invitations/publish",
              keywords: "live pay address url",
            },
          ]
        : [
            { icon: Plus, label: "New lead", to: "/app/crm", keywords: "crm client contact add" },
            {
              icon: Briefcase,
              label: "New project",
              to: "/app/projects",
              keywords: "shoot event wedding job",
            },
            {
              icon: Wallet,
              label: "New invoice",
              to: "/app/finance",
              keywords: "payment bill finance money",
            },
            { icon: Users, label: "Go to CRM", to: "/app/crm", keywords: "leads pipeline clients" },
            {
              icon: ImageIcon,
              label: "Upload gallery",
              to: "/app/gallery",
              keywords: "photos album delivery media",
            },
            {
              icon: Sparkles,
              label: "Ask AI Copilot",
              to: "/app/ai",
              keywords: "assistant chat help",
            },
          ],
    [isInvitation],
  );

  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setTerm(query.trim()), 200);
    return () => clearTimeout(t);
  }, [query]);
  // Characters that would change the meaning of an ilike / or() filter.
  const safeTerm = term.replace(/[%_,()\\*]/g, " ").trim();
  const { data: found } = useQuery({
    queryKey: ["palette-search", activeOrg?.id, safeTerm.toLowerCase(), canCrm, canFinance],
    enabled: open && !!activeOrg?.id && safeTerm.length >= 2,
    staleTime: 30_000,
    queryFn: async () => {
      const orgId = activeOrg!.id;
      const like = `%${safeTerm}%`;
      const [leads, invoices, folders, proposals] = await Promise.all([
        canCrm
          ? (supabase as any)
              .from("crm_leads")
              .select("id, couple_name, is_converted, client_user_id")
              .eq("organization_id", orgId)
              .ilike("couple_name", like)
              .limit(6)
          : Promise.resolve({ data: [] }),
        canFinance
          ? supabase
              .from("invoices")
              .select("id, number, client_name")
              .eq("organization_id", orgId)
              .or(`number.ilike.${like},client_name.ilike.${like}`)
              .limit(6)
          : Promise.resolve({ data: [] }),
        supabase
          .from("gallery_albums")
          .select("id, name, project_id")
          .eq("organization_id", orgId)
          .ilike("name", like)
          .limit(6),
        // Proposals by title or client, the current version of each (QA 26 Dec, ISSUE-084).
        canCrm
          ? supabase
              .from("crm_proposals")
              .select("id, title, client_name, lead_id, status")
              .eq("organization_id", orgId)
              .eq("is_current", true)
              .or(`title.ilike.${like},client_name.ilike.${like}`)
              .limit(6)
          : Promise.resolve({ data: [] }),
      ]);
      return {
        leads: (leads.data ?? []) as {
          id: string;
          couple_name: string;
          is_converted?: boolean;
          client_user_id?: string | null;
        }[],
        invoices: (invoices.data ?? []) as {
          id: string;
          number: string | null;
          client_name: string | null;
        }[],
        folders: (folders.data ?? []) as {
          id: string;
          name: string;
          project_id: string | null;
        }[],
        proposals: (proposals.data ?? []) as {
          id: string;
          title: string;
          client_name: string | null;
          lead_id: string;
          status: string;
        }[],
      };
    },
  });

  const runCommand = (to: string) => {
    onClose();
    navigate({ to });
  };
  const openProject = (id: string) => {
    onClose();
    navigate({ to: "/app/projects/$projectId", params: { projectId: id } });
  };

  type Result = { key: string; icon: typeof Plus; label: string; hint?: string; go: () => void };

  const results = useMemo<Result[]>(() => {
    const q = query.trim().toLowerCase();
    const cmds: Result[] = (
      q
        ? commands.filter((it) => it.label.toLowerCase().includes(q) || it.keywords.includes(q))
        : commands
    ).map((it) => ({
      key: `cmd:${it.label}`,
      icon: it.icon,
      label: it.label,
      go: () => runCommand(it.to),
    }));
    if (!q) return cmds;
    const projs: Result[] = projects
      .filter((p) => p.name.toLowerCase().includes(q))
      .slice(0, 6)
      .map((p) => ({
        key: `proj:${p.id}`,
        icon: Briefcase,
        label: p.name,
        hint: "Project",
        go: () => openProject(p.id),
      }));
    // A project's own invoice (its payment plan) has a number like INV-2026-0004 that isn't in
    // the invoices table, so searching that number found nothing (ISSUE-084).
    const projectInvoices: Result[] = canFinance
      ? projects
          // Same rule as the Finance list: a project with a contract value is billed.
          .filter((p) => {
            const c = projectContract(p);
            return c.totalAmount > 0 || c.paid > 0;
          })
          .map((p) => ({ p, number: projectInvoiceNumber(p) }))
          .filter(({ number }) => number.toLowerCase().includes(q))
          .slice(0, 6)
          .map(({ p, number }) => ({
            key: `pinv:${p.id}`,
            icon: FileText,
            label: `${number} · ${p.name}`,
            hint: "Invoice",
            go: () => {
              onClose();
              navigate({ to: "/app/finance/invoices/$invoiceId", params: { invoiceId: p.id } });
            },
          }))
      : [];
    const leadRows: Result[] = (found?.leads ?? []).map((l) => {
      const isClient = !!(l.is_converted || l.client_user_id);
      return {
        key: `lead:${l.id}`,
        icon: isClient ? UserCheck : Users,
        label: l.couple_name,
        hint: isClient ? "Client" : "Lead",
        go: () => {
          onClose();
          navigate({ to: "/app/crm", search: { lead: l.id } });
        },
      };
    });
    const invoiceRows: Result[] = (found?.invoices ?? []).map((i) => ({
      key: `inv:${i.id}`,
      icon: FileText,
      label: [i.number, i.client_name].filter(Boolean).join(" · ") || "Invoice",
      hint: "Invoice",
      go: () => {
        onClose();
        navigate({ to: "/app/finance/invoices/$invoiceId", params: { invoiceId: i.id } });
      },
    }));
    const folderRows: Result[] = (found?.folders ?? []).map((f) => ({
      key: `folder:${f.id}`,
      icon: Folder,
      label: f.name,
      hint: "Photo folder",
      go: () => {
        onClose();
        if (f.project_id) {
          navigate({
            to: "/app/projects/$projectId",
            params: { projectId: f.project_id },
            search: { tab: "photos" },
          });
        } else {
          navigate({ to: "/app/gallery" });
        }
      },
    }));
    const proposalRows: Result[] = (found?.proposals ?? []).map((pr) => ({
      key: `prop:${pr.id}`,
      icon: FileText,
      label: [pr.title, pr.client_name].filter(Boolean).join(" · ") || "Proposal",
      hint: pr.status === "accepted" ? "Signed proposal" : "Proposal",
      go: () => {
        onClose();
        navigate({ to: "/app/crm", search: { lead: pr.lead_id } });
      },
    }));
    return [
      ...cmds,
      ...projs,
      ...leadRows,
      ...projectInvoices,
      ...invoiceRows,
      ...proposalRows,
      ...folderRows,
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, commands, projects, found, canFinance]);

  // Reset query + selection whenever the palette opens; keep the highlight in
  // range as typing shrinks the result list.
  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
    }
  }, [open]);
  useEffect(() => {
    setActive((a) => Math.min(a, Math.max(0, results.length - 1)));
  }, [results.length]);

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const sel = results[active];
      if (sel) sel.go();
    }
    // Escape is handled by the global window keydown listener in AppShell.
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex justify-center items-start pt-[15vh] px-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={onKeyDown}
            // Announced as a dialog, like the app's other popups (ISSUE-084).
            role="dialog"
            aria-modal="true"
            aria-label="Search"
            className="w-full max-w-xl rounded-2xl border border-[var(--op-line-strong)] bg-[var(--op-panel)]/95 backdrop-blur-2xl shadow-[0_40px_80px_-20px_rgba(0,0,0,0.6)] overflow-hidden"
          >
            <div className="flex items-center gap-3 border-b border-[var(--op-line)] px-4 py-3.5">
              <Command className="h-4 w-4 text-white/40" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type a command or search…"
                aria-label="Search clients, projects, invoices and proposals"
                className="flex-1 bg-transparent text-[14px] placeholder:text-white/30 outline-none"
              />
              <kbd className="text-[10px] text-white/40 border border-[var(--op-line-strong)] rounded px-1.5 py-0.5">
                ESC
              </kbd>
            </div>
            <div className="p-2">
              <div className="px-3 py-1.5 text-[10.5px] uppercase tracking-widest text-white/30">
                {query.trim() ? "Results" : "Suggestions"}
              </div>
              {results.length === 0 ? (
                <div className="px-3 py-6 text-center text-[12.5px] text-white/40">
                  Nothing matches “{query.trim()}”.
                </div>
              ) : (
                results.map((r, idx) => (
                  <button
                    key={r.key}
                    onClick={() => r.go()}
                    onMouseEnter={() => setActive(idx)}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition ${
                      idx === active
                        ? "bg-white/[0.08] text-white"
                        : "text-white/80 hover:bg-white/[0.06]"
                    }`}
                  >
                    <r.icon className="h-4 w-4 text-white/50" />
                    <span className="truncate">{r.label}</span>
                    <span className="ml-auto flex items-center gap-2">
                      {r.hint && (
                        <span className="text-[10px] uppercase tracking-widest text-white/30">
                          {r.hint}
                        </span>
                      )}
                      {idx === active && (
                        <kbd className="text-[10px] text-white/40 border border-[var(--op-line-strong)] rounded px-1.5 py-0.5">
                          ↵
                        </kbd>
                      )}
                    </span>
                  </button>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
