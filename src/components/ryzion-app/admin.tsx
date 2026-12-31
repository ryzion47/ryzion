/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Layout } from "./shell";
import { useServerFn } from "@tanstack/react-start";
import { resolvePromotion } from "@/lib/promotion";
import {
  adminGetDashboardStats,
  adminListCustomers,
  adminGetCustomerDetails,
  adminCustomerAction,
  adminSubscriptionAction,
  adminGrantPurchase,
  adminStartImpersonation,
  adminExitImpersonation,
  adminUpdateUserModules,
  adminUpdatePlanPricing,
  adminUpdatePricingOffer,
  adminUpdateStoragePack,
  getPublicPricingData,
  adminUpdatePricingCMS,
  adminCreateCustomer,
  adminListInvitationAccounts,
  adminGrantInvitationAccess,
  adminCreateInvitationUser,
  adminListReferrals,
  adminListInfluencerCoupons,
  adminCreateInfluencerCoupon,
  adminUpdateInfluencerCoupon,
  adminDeleteInfluencerCoupon,
  adminPreviewInfluencerCoupon,
  adminGetPlatformStatus,
  type PaymentMethod,
  type PurchaseItem,
  type SubscriptionPlan,
} from "@/lib/platform-admin.functions";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm";
import { AdminTemplatesPanel } from "./admin-templates";
import { A11yDialog } from "@/components/ui/a11y-dialog";
import { APP_ENV_LABEL, PAYMENTS_MODE_LABEL, type PlatformStatus } from "@/lib/platform-status";
import { fmtStorageSize, storageUsedPercent } from "@/lib/storage-summary";
import { auditEventLabel, auditEventSummary, auditEventWhen } from "@/lib/audit-display";
import { coupleLabel, splitCoupleName } from "@/lib/couple-name";
import {
  Shield,
  Users,
  Building2,
  TrendingUp,
  Search,
  Activity,
  LayoutGrid,
  LayoutTemplate,
  CreditCard,
  Ticket,
  Palette,
  Globe,
  HardDrive,
  LifeBuoy,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  RefreshCw,
  Download,
  AlertTriangle,
  CheckCircle2,
  UserPlus,
  Mail,
  KeyRound,
  Ban,
  LogOut,
  RotateCcw,
  MoreHorizontal,
  Sparkles,
  DollarSign,
  Briefcase,
  Layers,
  Lock,
  Eye,
  Calendar,
  FileText,
  Clock,
  Server,
  Database,
  Cpu,
  Smartphone,
  Play,
  Pause,
  ArrowUpRight,
  ChevronRight,
  UserCheck,
  Heart,
  Gift,
  Link2,
  MousePointerClick,
  Copy,
} from "lucide-react";

/* ───────────────────────────────────────────────────────────── Types & Constants */

/** bride_name / groom_name for an account not created yet: a single name stays whole. */
function namesFor(fullName: string | null | undefined) {
  const { bride, groom } = splitCoupleName(fullName, { splitOnSpace: false });
  return { bride_name: bride, groom_name: groom };
}

type PrimaryTab =
  | "dashboard"
  | "customers"
  | "invitations"
  | "templates"
  | "commerce"
  | "platform"
  | "operations"
  | "security"
  | "reports"
  | "settings";

type CustomerSubTab =
  | "profile"
  | "subscriptions"
  | "purchases"
  | "invitations"
  | "billing"
  | "storage"
  | "sessions"
  | "permissions"
  | "modules"
  | "audit"
  | "actions";

const MODULE_OPTIONS = [
  { code: "crm", label: "CRM & Sales Pipeline" },
  { code: "clients", label: "Client Portal" },
  { code: "projects", label: "Projects & Event Ops" },
  { code: "calendar", label: "Calendar & Schedule" },
  { code: "tasks", label: "Tasks & Run Sheets" },
  { code: "gallery", label: "Media & Photo Asset Hub" },
  { code: "builder", label: "Website Builder" },
  { code: "invitation", label: "Invitation Builder" },
  { code: "guests", label: "Guest Portal" },
  { code: "ai", label: "AI Copilot" },
  { code: "finance", label: "Finance & Invoices" },
  { code: "team", label: "Team Management" },
  { code: "analytics", label: "Analytics & Reports" },
  { code: "storage", label: "Storage Console" },
  { code: "marketplace", label: "Vendor Marketplace" },
  { code: "vendors", label: "Vendor Portal Profile" },
];

const PAYMENT_METHODS: PaymentMethod[] = [
  "Razorpay",
  "Stripe",
  "Cash",
  "UPI",
  "PhonePe",
  "Google Pay",
  "Bank Transfer",
  "Cheque",
  "Corporate Invoice",
  "Manual",
];

const PURCHASE_ITEMS: { name: PurchaseItem; price: number }[] = [
  { name: "Publish Invitation", price: 499 },
  { name: "Premium Invitation", price: 899 },
  { name: "Client Portal", price: 1499 },
  { name: "Extra Storage", price: 999 },
  { name: "AI Credits", price: 499 },
  { name: "WhatsApp Credits", price: 299 },
  { name: "SMS Credits", price: 199 },
  { name: "Extra Edit Packs", price: 399 },
];

const SUBSCRIPTION_PLANS: SubscriptionPlan[] = ["CREATOR", "STUDIO", "GROWTH", "ENTERPRISE"];

const inr = (n: number) =>
  "₹" + (n >= 100000 ? (n / 100000).toFixed(2) + "L" : n.toLocaleString("en-IN"));

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-3xl border border-white/10 bg-white/[0.03] backdrop-blur-xl p-6 ${className}`}
    >
      {children}
    </div>
  );
}

function Btn({
  children,
  onClick,
  variant = "ghost",
  className = "",
  title,
  disabled = false,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "ghost" | "primary" | "danger" | "amber";
  className?: string;
  title?: string;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
}) {
  const v =
    variant === "primary"
      ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
      : variant === "danger"
        ? "border-rose-500/50 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
        : variant === "amber"
          ? "border-amber-500/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
          : "border-white/10 bg-white/5 text-white/70 hover:border-white/20 hover:text-white";
  return (
    <button
      type={type}
      onClick={onClick}
      title={title}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed ${v} ${className}`}
    >
      {children}
    </button>
  );
}

/* ───────────────────────────────────────────────────────────── Main Component */

export function AdminPanel() {
  const confirm = useConfirm();
  const [tab, setTab] = useState<PrimaryTab>("dashboard");
  const [stats, setStats] = useState<any>(null);
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Customer Detail Drawer Modal
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [customerDetails, setCustomerDetails] = useState<any>(null);
  const [customerSubTab, setCustomerSubTab] = useState<CustomerSubTab>("profile");
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Dialog Modals
  const [impersonateModal, setImpersonateModal] = useState<{ open: boolean; user: any }>({
    open: false,
    user: null,
  });
  const [impersonateReason, setImpersonateReason] = useState("");

  const [purchaseModal, setPurchaseModal] = useState<{ open: boolean; user: any }>({
    open: false,
    user: null,
  });
  const [grantItem, setGrantItem] = useState<PurchaseItem>("Publish Invitation");
  const [grantMethod, setGrantMethod] = useState<PaymentMethod>("UPI");
  const [grantRef, setGrantRef] = useState("");
  const [grantReason, setGrantReason] = useState("");
  const [grantAmount, setGrantAmount] = useState(499);

  const [subModal, setSubModal] = useState<{ open: boolean; user: any }>({
    open: false,
    user: null,
  });
  const [subAction, setSubAction] = useState<any>("upgrade");
  const [subTargetPlan, setSubTargetPlan] = useState<SubscriptionPlan>("STUDIO");
  const [subExtendDays, setSubExtendDays] = useState(30);
  const [subReason, setSubReason] = useState("");
  const [selectedDefPlan, setSelectedDefPlan] = useState<string>("CREATOR");

  // Create Customer Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createEmail, setCreateEmail] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createFullName, setCreateFullName] = useState("");
  const [createStudioName, setCreateStudioName] = useState("");
  const [createPlan, setCreatePlan] = useState<"creator" | "studio">("studio");
  const [createIsPaid, setCreateIsPaid] = useState(true);
  const [creatingCustomer, setCreatingCustomer] = useState(false);

  // Invitation Accounts State
  const [invitationAccounts, setInvitationAccounts] = useState<any[]>([]);
  const [loadingInvitations, setLoadingInvitations] = useState(false);
  const [showCreateInviteUserModal, setShowCreateInviteUserModal] = useState(false);
  const [grantInviteModal, setGrantInviteModal] = useState<{ open: boolean; acc: any }>({
    open: false,
    acc: null,
  });
  const [inviteGrantPlan, setInviteGrantPlan] = useState<"STANDARD" | "PREMIUM">("STANDARD");
  const [inviteGrantPayStatus, setInviteGrantPayStatus] = useState<"paid" | "pending">("paid");
  const [inviteGrantStatus, setInviteGrantStatus] = useState<"draft" | "published">("published");
  const [inviteGrantMethod, setInviteGrantMethod] = useState<PaymentMethod>("UPI");
  const [inviteGrantNotes, setInviteGrantNotes] = useState("");

  // Create Invitation User Form State
  const [cInvEmail, setCInvEmail] = useState("");
  const [cInvPassword, setCInvPassword] = useState("");
  const [cInvBride, setCInvBride] = useState("");
  const [cInvGroom, setCInvGroom] = useState("");
  const [cInvDate, setCInvDate] = useState("");
  const [cInvPlan, setCInvPlan] = useState<"STANDARD" | "PREMIUM">("STANDARD");
  const [cInvPayStatus, setCInvPayStatus] = useState<"paid" | "pending">("paid");
  const [cInvStatus, setCInvStatus] = useState<"draft" | "published">("published");
  const [creatingInviteUser, setCreatingInviteUser] = useState(false);

  // Server Fn Hooks
  const fetchStatsFn = useServerFn(adminGetDashboardStats);
  const fetchPlatformStatusFn = useServerFn(adminGetPlatformStatus);
  const [platformStatus, setPlatformStatus] = useState<PlatformStatus | null>(null);
  const fetchCustomersFn = useServerFn(adminListCustomers);
  const fetchDetailsFn = useServerFn(adminGetCustomerDetails);
  const customerActionFn = useServerFn(adminCustomerAction);
  const subActionFn = useServerFn(adminSubscriptionAction);
  const grantPurchaseFn = useServerFn(adminGrantPurchase);
  const startImpersonateFn = useServerFn(adminStartImpersonation);
  const updateModulesFn = useServerFn(adminUpdateUserModules);
  const createCustomerFn = useServerFn(adminCreateCustomer);

  const fetchInvAccountsFn = useServerFn(adminListInvitationAccounts);
  const grantInvAccessFn = useServerFn(adminGrantInvitationAccess);
  const createInvUserFn = useServerFn(adminCreateInvitationUser);

  const fetchPricingDataFn = useServerFn(getPublicPricingData);
  const updatePlanPricingFn = useServerFn(adminUpdatePlanPricing);
  const updatePricingOfferFn = useServerFn(adminUpdatePricingOffer);
  const updateStoragePackFn = useServerFn(adminUpdateStoragePack);
  const updatePricingCMSFn = useServerFn(adminUpdatePricingCMS);

  const fetchReferralsFn = useServerFn(adminListReferrals);
  const fetchCouponsFn = useServerFn(adminListInfluencerCoupons);
  const createCouponFn = useServerFn(adminCreateInfluencerCoupon);
  const updateCouponFn = useServerFn(adminUpdateInfluencerCoupon);
  const deleteCouponFn = useServerFn(adminDeleteInfluencerCoupon);
  const previewCouponFn = useServerFn(adminPreviewInfluencerCoupon);

  const loadInvitationAccounts = async () => {
    setLoadingInvitations(true);
    try {
      const list = await fetchInvAccountsFn();
      setInvitationAccounts(list || []);
    } catch (err: any) {
      console.error("Failed to load invitation accounts:", err);
    } finally {
      setLoadingInvitations(false);
    }
  };

  const handleGrantInvitationAccess = async () => {
    if (!grantInviteModal.acc?.id && !grantInviteModal.acc?.user_id) {
      toast.error("Invalid invitation account or user");
      return;
    }
    try {
      await grantInvAccessFn({
        data: {
          invitationAccountId: grantInviteModal.acc.id || undefined,
          userId: grantInviteModal.acc.user_id,
          plan: inviteGrantPlan,
          paymentStatus: inviteGrantPayStatus,
          status: inviteGrantStatus,
          paymentMethod: inviteGrantMethod,
          notes: inviteGrantNotes,
        },
      });
      toast.success("Invitation access granted and updated successfully!");
      setGrantInviteModal({ open: false, acc: null });
      loadData();
    } catch (err: any) {
      toast.error(err.message || "Failed to grant invitation access");
    }
  };

  const handleCreateInvitationUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cInvEmail || !cInvPassword || !cInvBride) {
      toast.error("Email, password, and Bride Name are required");
      return;
    }
    setCreatingInviteUser(true);
    try {
      await createInvUserFn({
        data: {
          email: cInvEmail,
          password: cInvPassword,
          brideName: cInvBride,
          groomName: cInvGroom,
          eventDate: cInvDate,
          plan: cInvPlan,
          paymentStatus: cInvPayStatus,
          status: cInvStatus,
        },
      });
      toast.success("Invitation user account created successfully!");
      setShowCreateInviteUserModal(false);
      setCInvEmail("");
      setCInvPassword("");
      setCInvBride("");
      setCInvGroom("");
      setCInvDate("");
      loadInvitationAccounts();
    } catch (err: any) {
      toast.error(err.message || "Failed to create invitation user");
    } finally {
      setCreatingInviteUser(false);
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createEmail || !createPassword || !createFullName || !createStudioName) {
      toast.error("Please fill in all fields");
      return;
    }
    if (createPassword.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    setCreatingCustomer(true);
    try {
      await createCustomerFn({
        data: {
          email: createEmail,
          password: createPassword,
          fullName: createFullName,
          studioName: createStudioName,
          plan: createPlan,
          isPaid: createIsPaid,
        },
      });
      toast.success("Workspace and customer account created successfully!");
      setShowCreateModal(false);
      setCreateEmail("");
      setCreatePassword("");
      setCreateFullName("");
      setCreateStudioName("");
      const updatedList = await fetchCustomersFn();
      setCustomers(updatedList || []);
    } catch (err: any) {
      toast.error(err.message || "Failed to create customer workspace");
    } finally {
      setCreatingCustomer(false);
    }
  };

  const [pricingData, setPricingData] = useState<{
    plans: any[];
    storagePacks: any[];
    offer: any;
    cms?: any;
  }>({
    plans: [],
    storagePacks: [],
    offer: null,
    cms: {},
  });
  const [commerceSubTab, setCommerceSubTab] = useState<
    | "hero"
    | "offer"
    | "couples"
    | "subscriptions"
    | "storage"
    | "addons"
    | "faqs"
    | "referrals"
    | "coupons"
  >("offer");
  const [loadingPricing, setLoadingPricing] = useState(false);

  // Growth: the referral dashboard and the influencer coupons. Loaded separately from the
  // pricing CMS because both are read-heavy joins that the pricing panels never need.
  const [referralData, setReferralData] = useState<any>(null);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [loadingGrowth, setLoadingGrowth] = useState(false);
  const [expandedCoupon, setExpandedCoupon] = useState<string | null>(null);
  // Dry-run state, keyed by coupon id: what a buyer on the chosen plan would get. Writes
  // nothing — see adminPreviewInfluencerCoupon.
  const [couponTest, setCouponTest] = useState<
    Record<string, { plan: "creator" | "studio"; billing: "monthly" | "yearly"; result?: any }>
  >({});
  const [newCoupon, setNewCoupon] = useState({
    code: "",
    label: "",
    influencerHandle: "",
    rewardType: "percent_off_yearly" as "months_free" | "percent_off_yearly" | "fixed_price",
    rewardMonths: 2,
    discountPercent: 20,
    fixedPriceInr: 111,
    maxRedemptions: 100,
    capped: true,
  });

  const loadPricing = async () => {
    setLoadingPricing(true);
    try {
      const res = await fetchPricingDataFn();
      setPricingData(res);
    } catch (err: any) {
      console.error("Failed to load pricing data:", err);
    } finally {
      setLoadingPricing(false);
    }
  };

  const loadGrowth = async () => {
    setLoadingGrowth(true);
    try {
      const [refs, cps] = await Promise.all([fetchReferralsFn(), fetchCouponsFn()]);
      setReferralData(refs);
      setCoupons(cps);
    } catch (err: any) {
      toast.error(err.message || "Failed to load referral data");
    } finally {
      setLoadingGrowth(false);
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [sRes, cRes] = await Promise.all([fetchStatsFn(), fetchCustomersFn()]);
      setStats(sRes);
      setCustomers(cRes);
      // Separate and non-blocking: a failed status check must not blank the console.
      fetchPlatformStatusFn()
        .then(setPlatformStatus)
        .catch(() => setPlatformStatus(null));
      loadPricing();
      loadInvitationAccounts();
    } catch (err: any) {
      toast.error(err.message || "Failed to load admin data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // The growth panels join across referrals, codes, coupons, redemptions and profiles, so
  // they load the first time one is actually opened rather than on every admin page load.
  useEffect(() => {
    if (tab !== "commerce") return;
    if (commerceSubTab !== "referrals" && commerceSubTab !== "coupons") return;
    if (referralData || loadingGrowth) return;
    loadGrowth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, commerceSubTab]);

  const [savingModules, setSavingModules] = useState(false);

  const handleToggleUserModule = async (moduleCode: string, currentlyDisabled: boolean) => {
    if (!selectedUser?.id) return;
    const currentDisabled: string[] = customerDetails?.modules || [];
    let updatedDisabled: string[];
    if (currentlyDisabled) {
      // Re-enable module (remove from disabled list)
      updatedDisabled = currentDisabled.filter((m: string) => m !== moduleCode);
    } else {
      // Disable module (add to disabled list)
      updatedDisabled = [...currentDisabled, moduleCode];
    }

    setSavingModules(true);
    try {
      await updateModulesFn({
        data: { userId: selectedUser.id, disabledModules: updatedDisabled },
      });
      setCustomerDetails((prev: any) => ({ ...prev, modules: updatedDisabled }));
      toast.success(`Updated module visibility for ${selectedUser.full_name || "user"}`);
      window.dispatchEvent(new CustomEvent("ryzion:modules_updated"));
    } catch (err: any) {
      toast.error(err.message || "Failed to update module access");
    } finally {
      setSavingModules(false);
    }
  };

  const openCustomerDetails = async (cust: any) => {
    setSelectedUser(cust);
    setCustomerSubTab("profile");
    setLoadingDetails(true);
    try {
      const res = await fetchDetailsFn({ data: { userId: cust.id } });
      setCustomerDetails(res);
    } catch (err: any) {
      toast.error(err.message || "Failed to fetch customer details");
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleStartImpersonate = async () => {
    if (!impersonateReason.trim()) {
      toast.error("Impersonation reason is required for audit logs");
      return;
    }
    try {
      const res = await startImpersonateFn({
        data: { targetUserId: impersonateModal.user.id, reason: impersonateReason },
      });
      if (res.ok) {
        toast.success(`Impersonating ${res.impersonatedUser.email}`);
        window.localStorage.setItem("ryzion.impersonating_user", res.impersonatedUser.email);
        window.dispatchEvent(new Event("ryzion:impersonation_changed"));

        const targetUserType = impersonateModal.user?.user_type;
        const targetRole = impersonateModal.user?.role;

        let targetContext: "app" | "studio" | "client" | "invitation" = "app";
        let targetPath = "/app";

        if (targetUserType === "STUDIO") {
          targetContext = "studio";
          targetPath = "/app";
        } else if (targetUserType === "INVITATION") {
          if (targetRole === "client") {
            targetContext = "client";
            targetPath = "/invitations";
          } else {
            targetContext = "invitation";
            targetPath = "/invitations";
          }
        }

        const { getDomainUrl } = await import("../../lib/domain");
        const host = typeof window !== "undefined" ? window.location.hostname : "ryzionos.com";
        const targetUrl = getDomainUrl(targetContext, host) + targetPath;

        setImpersonateModal({ open: false, user: null });
        setImpersonateReason("");
        window.location.href = targetUrl;
      }
    } catch (err: any) {
      toast.error(err.message || "Impersonation failed");
    }
  };

  const handleGrantPurchase = async () => {
    if (!grantReason.trim()) {
      toast.error("Reason is mandatory for audit history");
      return;
    }
    const finalRef =
      grantRef.trim() || `MANUAL-${grantMethod.toUpperCase()}-${Date.now().toString().slice(-6)}`;
    try {
      const res = await grantPurchaseFn({
        data: {
          userId: purchaseModal.user.id,
          itemType: grantItem,
          amount: grantAmount,
          paymentMethod: grantMethod,
          referenceNumber: finalRef,
          reason: grantReason,
        },
      });
      if (res.ok) {
        toast.success(`Purchase Granted! Invoice: ${res.invoiceId} (Account Paid & Upgraded)`);
        setPurchaseModal({ open: false, user: null });
        setGrantRef("");
        setGrantReason("");
        window.dispatchEvent(new CustomEvent("ryzion:subscription_updated"));
        window.dispatchEvent(new CustomEvent("ryzion:modules_updated"));
        loadData();
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to grant purchase");
    }
  };

  const handleSubscriptionAction = async () => {
    if (!subReason.trim()) {
      toast.error("Action reason is required for audit history");
      return;
    }
    try {
      const res = await subActionFn({
        data: {
          userId: subModal.user.id,
          action: subAction,
          targetPlan: subTargetPlan,
          extendDays: subAction === "extend" ? subExtendDays : undefined,
          reason: subReason,
        },
      });
      if (res.ok) {
        toast.success(`Subscription ${res.action} applied successfully`);
        setSubModal({ open: false, user: null });
        setSubReason("");
        window.dispatchEvent(new CustomEvent("ryzion:subscription_updated"));
        window.dispatchEvent(new CustomEvent("ryzion:modules_updated"));
        loadData();
      }
    } catch (err: any) {
      toast.error(err.message || "Subscription update failed");
    }
  };

  const handleCustomerQuickAction = async (userId: string, action: any) => {
    try {
      await customerActionFn({ data: { userId, action, reason: "Admin quick action" } });
      toast.success(`Action '${action}' performed successfully`);
      loadData();
    } catch (err: any) {
      toast.error(err.message || "Action failed");
    }
  };

  const filteredCustomers = useMemo(() => {
    if (!search.trim()) return customers;
    const q = search.toLowerCase();
    return customers.filter(
      (c) =>
        c.full_name?.toLowerCase().includes(q) ||
        c.email?.toLowerCase().includes(q) ||
        c.studio?.toLowerCase().includes(q),
    );
  }, [customers, search]);

  return (
    <Layout activePath="/app/admin" breadcrumb={["Platform Administration", tab.toUpperCase()]}>
      <div className="space-y-8 py-4">
        {/* Header Title */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shadow-lg shadow-emerald-500/10">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">
                  Platform Administration Console
                </h1>
                <p className="text-xs text-white/50">
                  Customers, plans, invitations and platform settings for Ryzion OS
                </p>
              </div>
            </div>
          </div>

          {/* Refresh & Quick Status */}
          <div className="flex items-center gap-3">
            <Btn onClick={loadData} title="Refresh System State">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Btn>
            {/* Read from the server, not a fixed claim: this said "Production Services Active" on
                every environment (QA 31 Dec, ISSUE-093). */}
            {platformStatus && (
              <div
                className={`hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-mono ${
                  platformStatus.database.ok
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${platformStatus.database.ok ? "bg-emerald-400" : "bg-rose-400"}`}
                />
                {APP_ENV_LABEL[platformStatus.env]} ·{" "}
                {platformStatus.database.ok ? "database reachable" : "database not responding"}
              </div>
            )}
          </div>
        </div>

        {/* Primary Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1 border-b border-white/10 pb-2">
          {[
            { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
            { id: "customers", label: "Customers", icon: Users },
            { id: "invitations", label: "Invitations", icon: Heart },
            { id: "templates", label: "Templates", icon: LayoutTemplate },
            { id: "commerce", label: "Commerce", icon: CreditCard },
            { id: "platform", label: "Platform", icon: Layers },
            { id: "operations", label: "Operations", icon: Server },
            { id: "security", label: "Security", icon: Lock },
            { id: "reports", label: "Reports", icon: TrendingUp },
            { id: "settings", label: "Settings", icon: Palette },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as PrimaryTab)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 ${
                  active
                    ? "bg-white/10 text-white border border-white/20 shadow-md"
                    : "text-white/50 hover:text-white hover:bg-white/5"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-emerald-400" : ""}`} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* ── TAB 1: DASHBOARD ── */}
        {tab === "dashboard" && (
          <div className="space-y-6">
            {/* Top Metrics Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Card>
                <div className="flex items-center justify-between text-white/50 text-xs font-semibold">
                  <span>Active Users</span>
                  <Users className="h-4 w-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-black text-white mt-2">
                  {stats?.activeUsers ?? "—"}
                </div>
                {/* Growth rate is not computed anywhere — this said a fixed
                    "+14.2% this month" regardless of the real number. */}
                <div className="text-[10px] text-white/40 mt-1">Registered accounts</div>
              </Card>

              <Card>
                <div className="flex items-center justify-between text-white/50 text-xs font-semibold">
                  <span>Studios Onboarded</span>
                  <Building2 className="h-4 w-4 text-sky-400" />
                </div>
                <div className="text-2xl font-black text-white mt-2">
                  {stats?.studiosCount ?? "—"}
                </div>
                <div className="text-[10px] text-white/40 mt-1">
                  {stats
                    ? `${stats.paidStudiosCount} paid · ${stats.studiosCount - stats.paidStudiosCount} free/trial`
                    : "Multi-tenant instances"}
                </div>
              </Card>

              <Card>
                <div className="flex items-center justify-between text-white/50 text-xs font-semibold">
                  <span>MRR (Monthly Recurring)</span>
                  <DollarSign className="h-4 w-4 text-amber-400" />
                </div>
                <div className="text-2xl font-black text-white mt-2">
                  {stats ? inr(stats.mrrTotal) : "—"}
                </div>
                <div className="text-[10px] text-amber-400 mt-1">
                  {stats
                    ? stats.mrrTotal > 0
                      ? `Total ARR: ${inr(stats.mrrTotal * 12)}`
                      : "No paid subscriptions yet"
                    : "—"}
                </div>
              </Card>

              <Card>
                <div className="flex items-center justify-between text-white/50 text-xs font-semibold">
                  <span>Payments Today</span>
                  <CreditCard className="h-4 w-4 text-purple-400" />
                </div>
                <div className="text-2xl font-black text-white mt-2">
                  {stats ? inr(stats.paymentsToday) : "—"}
                </div>
                <div className="text-[10px] text-purple-400 mt-1">Live collection stream</div>
              </Card>
            </div>

            {/* Sub Metrics Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <Card>
                <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Globe className="h-4 w-4 text-rose-400" /> Published Invitations
                  </h3>
                  <span className="text-xs font-bold text-rose-400">
                    {stats?.publishedInvitations ?? 0} Live
                  </span>
                </div>
                <div className="space-y-3 text-xs text-white/70">
                  <div className="flex justify-between">
                    <span>Active Websites</span>
                    <span className="font-mono text-white">
                      {(stats as any)?.publishedInvitations ?? 0}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Draft Invitations</span>
                    <span className="font-mono text-white">
                      {(stats as any)?.draftInvitations ?? 0}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total RSVPs Collected</span>
                    <span className="font-mono text-white">{(stats as any)?.totalRsvps ?? 0}</span>
                  </div>
                </div>
              </Card>

              <Card>
                <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <HardDrive className="h-4 w-4 text-sky-400" /> Storage Utilization
                  </h3>
                  <span className="text-xs font-bold text-sky-400">
                    {stats
                      ? stats.storageUsedGb > 0
                        ? `${stats.storageUsedGb} GB`
                        : `${(stats as any).storageUsedMb ?? 0} MB`
                      : "0 MB"}
                  </span>
                </div>
                <div className="space-y-3 text-xs text-white/70">
                  <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-sky-400 h-full transition-all duration-500"
                      style={{
                        width: `${Math.min(100, Math.max(2, ((stats?.storageUsedGb ?? 0) / 10) * 100))}%`,
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>Ryzion OS Cloud Storage</span>
                    <span>
                      {stats
                        ? stats.storageUsedGb > 0
                          ? `${stats.storageUsedGb} GB`
                          : `${(stats as any).storageUsedMb ?? 0} MB`
                        : "0 MB"}
                    </span>
                  </div>
                </div>
              </Card>

              <Card>
                <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Activity className="h-4 w-4 text-emerald-400" /> Server & Worker Health
                  </h3>
                  {/* Uptime is not instrumented. This read a fixed "99.98% Uptime",
                      which is a claim the platform cannot substantiate. */}
                  <span className="text-xs font-semibold text-white/40">
                    {stats?.serverHealth != null ? `${stats.serverHealth}% Uptime` : "Uptime n/a"}
                  </span>
                </div>
                <div className="space-y-3 text-xs text-white/70">
                  <div className="flex justify-between">
                    <span>Jobs Processing</span>
                    <span className="font-mono text-emerald-400">{stats?.queues.active ?? 0}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Jobs Queued</span>
                    <span className="font-mono text-sky-400">{stats?.queues.queued ?? 0}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Failed Jobs</span>
                    <span
                      className={`font-mono ${(stats?.failedJobsCount ?? 0) > 0 ? "text-rose-400" : "text-white/50"}`}
                    >
                      {stats?.failedJobsCount ?? 0}
                    </span>
                  </div>
                </div>
              </Card>
            </div>

            {/* Recent Activity Stream */}
            <Card>
              <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-400" /> System Activity Stream
              </h3>
              <div className="space-y-3 text-xs">
                {(stats?.recentActivity || []).length === 0 ? (
                  <p className="text-white/40 italic">No recent system events logged yet.</p>
                ) : (
                  (stats?.recentActivity || []).map((act: any) => (
                    <div
                      key={act.id}
                      className="flex items-center justify-between py-2 border-b border-white/5 last:border-0"
                    >
                      <div className="flex items-center gap-3">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        <div>
                          <p className="font-bold text-white">{auditEventLabel(act.event_type)}</p>
                          {auditEventSummary(act.details) && (
                            <p className="text-[10px] text-white/40">
                              {auditEventSummary(act.details)}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="text-[10px] text-white/40 font-mono shrink-0 pl-3">
                        {auditEventWhen(act.created_at)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        )}

        {/* ── TAB 2: CUSTOMERS ── */}
        {tab === "customers" && (
          <div className="space-y-6">
            {/* Search & Actions Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-white/40" />
                <input
                  type="text"
                  placeholder="Search user, email, studio..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 pl-9 pr-4 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-white/30"
                />
              </div>

              <div className="flex items-center gap-4">
                <div className="text-xs text-white/50">
                  Showing <strong className="text-white">{filteredCustomers.length}</strong>{" "}
                  {filteredCustomers.length === 1 ? "account" : "accounts"}
                </div>
                <Btn
                  variant="primary"
                  onClick={() => setShowCreateModal(true)}
                  className="rounded-xl px-4 py-2 flex items-center gap-1.5"
                >
                  <UserPlus className="h-4 w-4" /> Create User & Workspace
                </Btn>
              </div>
            </div>

            {/* Customers Table */}
            <Card className="p-0 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-white/80">
                  <thead className="border-b border-white/10 bg-white/5 text-white/40 text-[10px] uppercase font-mono">
                    <tr>
                      <th className="px-6 py-4">Customer</th>
                      <th className="px-6 py-4">Role</th>
                      <th className="px-6 py-4">Studio / Account</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4">Verification</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredCustomers.map((cust) => (
                      <tr key={cust.id} className="hover:bg-white/[0.02] transition-colors">
                        <td className="px-6 py-4">
                          <div>
                            <div className="font-bold text-white">{cust.full_name}</div>
                            <div className="text-[11px] text-white/40">{cust.email}</div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`px-2 py-0.5 rounded-lg border border-white/10 bg-white/5 text-[11px] font-mono ${cust.role ? "text-emerald-300" : "text-white/30"}`}
                          >
                            {cust.role ?? "no role"}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div
                            className={cust.studio ? "text-white/90 font-medium" : "text-white/30"}
                          >
                            {cust.studio ?? "—"}
                          </div>
                          <div className="text-[10px] text-white/40 uppercase">
                            {cust.user_type ?? "not onboarded"}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                              cust.status === "suspended"
                                ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                                : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                            }`}
                          >
                            {cust.status}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-1.5">
                            <span
                              title="Email Status"
                              className={`h-2 w-2 rounded-full ${cust.email_verified ? "bg-emerald-400" : "bg-amber-400"}`}
                            />
                            <span className="text-[11px] text-white/60">
                              {cust.email_verified ? "Email Verified" : "Pending Email"}
                            </span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {/* Granting an invitation or impersonating means nothing on a
                                platform admin's own account (QA 31 Dec, ISSUE-101). */}
                            {cust.role !== "superadmin" && (
                              <Btn
                                variant="primary"
                                onClick={() => {
                                  const acc = invitationAccounts.find(
                                    (a) => a.user_id === cust.id,
                                  ) || {
                                    id: "",
                                    user_id: cust.id,
                                    ...namesFor(cust.full_name),
                                    profiles: { email: cust.email },
                                  };
                                  setGrantInviteModal({ open: true, acc });
                                }}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Grant Access
                              </Btn>
                            )}
                            <Btn onClick={() => openCustomerDetails(cust)}>Open Details</Btn>
                            {cust.role !== "superadmin" && (
                              <Btn
                                variant="amber"
                                onClick={() => setImpersonateModal({ open: true, user: cust })}
                              >
                                Impersonate
                              </Btn>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* ── TAB: INVITATIONS ── */}
        {tab === "invitations" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <Heart className="h-5 w-5 text-rose-400" /> Digital Invitation Accounts &
                  Permissions
                </h2>
                <p className="text-xs text-white/50 mt-1">
                  Grant access, verify direct offline payments, publish websites, and register
                  offline invitation users.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <Btn onClick={loadInvitationAccounts} variant="ghost">
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingInvitations ? "animate-spin" : ""}`}
                  />{" "}
                  Refresh
                </Btn>
                <Btn
                  variant="primary"
                  onClick={() => setShowCreateInviteUserModal(true)}
                  className="flex items-center gap-1.5"
                >
                  <UserPlus className="h-4 w-4" /> Create Invitation User
                </Btn>
              </div>
            </div>

            {loadingInvitations ? (
              <div className="p-12 text-center text-xs text-white/40">
                <RefreshCw className="h-5 w-5 animate-spin mx-auto text-rose-400 mb-2" />
                Loading invitation accounts…
              </div>
            ) : invitationAccounts.length === 0 ? (
              <Card className="p-12 text-center text-xs text-white/40">
                No invitation accounts found. Click "+ Create Invitation User" to register an
                offline client.
              </Card>
            ) : (
              <Card className="p-0 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-white/80">
                    <thead className="border-b border-white/10 bg-white/5 text-white/40 text-[10px] uppercase font-mono">
                      <tr>
                        <th className="px-6 py-4">Couple / Client</th>
                        <th className="px-6 py-4">Event Date</th>
                        <th className="px-6 py-4">URL Slug</th>
                        <th className="px-6 py-4">Plan / Tier</th>
                        <th className="px-6 py-4">Payment Status</th>
                        <th className="px-6 py-4">Website Status</th>
                        <th className="px-6 py-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {invitationAccounts.map((acc: any) => {
                        const isPaid = acc.payment_status === "paid";
                        const isPub = acc.status === "published";
                        // selected_plan is the plan; older admin grants stored it in template_id.
                        const isPrem =
                          acc.selected_plan === "PREMIUM" || acc.template_id?.includes("premium");
                        // A studio's portal client didn't buy an invitation plan from us: their
                        // "paid" is the studio unlocking their features (ISSUE-108).
                        const studioOf: string | null = acc.studio_client_of ?? null;
                        return (
                          <tr key={acc.id} className="hover:bg-white/[0.02] transition-colors">
                            <td className="px-6 py-4">
                              <div className="font-bold text-white">
                                {coupleLabel(acc.bride_name, acc.groom_name)}
                              </div>
                              <div className="text-[11px] text-white/40">
                                {acc.profiles?.email || acc.user_id}
                              </div>
                            </td>
                            <td className="px-6 py-4 font-mono text-white/60">
                              {acc.event_date || "N/A"}
                            </td>
                            <td className="px-6 py-4">
                              <a
                                href={`/${acc.public_slug || acc.slug}`}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono text-xs text-rose-300 hover:underline flex items-center gap-1"
                              >
                                /{acc.public_slug || acc.slug}
                              </a>
                            </td>
                            <td className="px-6 py-4">
                              {studioOf ? (
                                <>
                                  <span className="px-2 py-0.5 rounded-lg border border-white/10 bg-white/5 text-[11px] font-mono text-sky-300">
                                    STUDIO CLIENT
                                  </span>
                                  <div className="mt-1 text-[11px] text-white/40">{studioOf}</div>
                                </>
                              ) : (
                                <span className="px-2 py-0.5 rounded-lg border border-white/10 bg-white/5 text-[11px] font-mono text-purple-300">
                                  {isPrem ? "PREMIUM (₹899)" : "STARTER (₹499)"}
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-4">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase border ${
                                  isPaid
                                    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                                    : "bg-yellow-500/10 text-yellow-300 border-yellow-500/20"
                                }`}
                              >
                                {studioOf
                                  ? isPaid
                                    ? "Unlocked by studio"
                                    : "Not unlocked"
                                  : acc.payment_status || "pending"}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase border ${
                                  isPub
                                    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                                    : "bg-white/5 text-white/40 border-white/10"
                                }`}
                              >
                                {acc.status || "draft"}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-right space-x-2">
                              <Btn
                                variant="primary"
                                onClick={() => {
                                  setGrantInviteModal({ open: true, acc });
                                  setInviteGrantPlan(isPrem ? "PREMIUM" : "STANDARD");
                                  setInviteGrantPayStatus(
                                    acc.payment_status === "paid" ? "paid" : "paid",
                                  );
                                  setInviteGrantStatus(
                                    acc.status === "published" ? "published" : "published",
                                  );
                                }}
                                title="Grant / Manage Access"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Grant Access
                              </Btn>
                              <Btn
                                onClick={() => {
                                  setImpersonateModal({
                                    open: true,
                                    user: {
                                      id: acc.user_id,
                                      email: acc.profiles?.email,
                                      user_type: "INVITATION",
                                      role: "client",
                                    },
                                  });
                                }}
                                title="Impersonate User"
                              >
                                <Eye className="h-3.5 w-3.5" /> Impersonate
                              </Btn>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        )}

        {tab === "templates" && <AdminTemplatesPanel />}

        {/* ── TAB 3: COMMERCE & PRICING MANAGEMENT ── */}
        {tab === "commerce" && (
          <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-emerald-400" /> Founder Pricing Control Center
                </h2>
                <p className="text-xs text-white/50 mt-1">
                  Manage the public pricing page structure, subscription plan overrides, active
                  discounts, and FAQs.
                </p>
              </div>
              <Btn onClick={loadPricing} variant="ghost">
                Refresh Prices
              </Btn>
            </div>

            {/* Split Screen Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Sub-Navigation Sidebar */}
              <div className="lg:col-span-3 space-y-2 bg-white/[0.02] border border-white/10 rounded-2xl p-4">
                <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest block mb-3 px-2">
                  Pricing Sections
                </span>
                {[
                  {
                    id: "offer",
                    label: "Promo Offer Banner",
                    desc: "Countdown banner & discount %",
                  },
                  { id: "hero", label: "Hero Header Content", desc: "Pricing page title & tags" },
                  {
                    id: "couples",
                    label: "One-Time Event Plans",
                    desc: "Starter & Premium packages",
                  },
                  {
                    id: "subscriptions",
                    label: "Subscription Plans",
                    desc: "Creator, Studio & Growth tiers",
                  },
                  {
                    id: "storage",
                    label: "Storage Add-on Packs",
                    desc: "Extra storage pack prices",
                  },
                  {
                    id: "addons",
                    label: "Add-on Services",
                    desc: "Seats, custom domains & branding",
                  },
                  { id: "faqs", label: "Pricing FAQs", desc: "Friction-busting Q&A items" },
                  {
                    id: "referrals",
                    label: "Referral Program",
                    desc: "Who earned, who's pending",
                  },
                  {
                    id: "coupons",
                    label: "Influencer Coupons",
                    desc: "Shareable codes, caps & clicks",
                  },
                ].map((item) => {
                  const active = commerceSubTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setCommerceSubTab(item.id as any)}
                      className={`w-full text-left p-3 rounded-xl transition-all flex flex-col gap-0.5 border ${
                        active
                          ? "bg-purple-500/10 border-purple-500/30 text-white shadow-md"
                          : "border-transparent text-white/60 hover:text-white hover:bg-white/5"
                      }`}
                    >
                      <span className="text-xs font-bold">{item.label}</span>
                      <span className="text-[10px] opacity-60 leading-normal">{item.desc}</span>
                    </button>
                  );
                })}
              </div>

              {/* Right Panel Workspace */}
              <div className="lg:col-span-9 space-y-6">
                {/* 1. Promo Offer Banner */}
                {commerceSubTab === "offer" &&
                  (() => {
                    // Mirrors the seeded pricing_offers row. The code matters: it used
                    // to read LAUNCH25, and the save filtered on it, so every save
                    // missed the real FOUNDER_OFFER row and silently changed nothing.
                    const offer = pricingData.offer || {
                      code: "FOUNDER_OFFER",
                      banner_text:
                        "Founder pricing — save up to 20% on subscriptions, 25% on yearly billing",
                      discount_percent: 20,
                      badge_label: "FOUNDER LAUNCH",
                      active: true,
                    };
                    const isOfferActive = offer.active !== false;

                    return (
                      <Card className="border-purple-500/30 bg-purple-500/[0.03] space-y-6">
                        <div className="flex items-center justify-between border-b border-white/10 pb-4">
                          <div>
                            <h3 className="text-sm font-bold text-white flex items-center gap-2">
                              <Sparkles className="h-4 w-4 text-purple-400" /> Active Promotional
                              Offer & Banner Controls
                            </h3>
                            <p className="text-[11px] text-white/50">
                              Configure global price locked discount, countdown badge, or remove
                              offer banner entirely.
                            </p>
                          </div>
                          <span
                            className={`rounded-full border px-3 py-1 text-[10px] font-bold ${
                              isOfferActive
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                                : "border-rose-500/40 bg-rose-500/10 text-rose-300"
                            }`}
                          >
                            {isOfferActive ? "LIVE ON WEBSITE" : "DISABLED / HIDDEN"}
                          </span>
                        </div>

                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const formData = new FormData(e.currentTarget);
                            const bannerText = formData.get("bannerText") as string;
                            const discountPercent =
                              parseInt(formData.get("discountPercent") as string) || 25;
                            const badgeLabel = formData.get("badgeLabel") as string;
                            const active = formData.get("active") === "true";
                            const countdownLocal = formData.get("countdownEndAt") as string;

                            // A datetime-local field yields naive wall time ("2026-08-13T20:04").
                            // Sending it as-is let Postgres read it as UTC, landing an IST 8:04pm
                            // deadline at 1:34am the next day. new Date() parses it in the admin's
                            // own timezone, so toISOString() carries the right instant. Empty
                            // becomes null, which clears the countdown.
                            const countdownEndAt = countdownLocal
                              ? new Date(countdownLocal).toISOString()
                              : null;

                            try {
                              await updatePricingOfferFn({
                                data: {
                                  code: offer.code || "FOUNDER_OFFER",
                                  bannerText,
                                  discountPercent,
                                  badgeLabel,
                                  active,
                                  countdownEndAt,
                                },
                              });
                              setPricingData((prev: any) => ({
                                ...prev,
                                offer: {
                                  ...offer,
                                  banner_text: bannerText,
                                  discount_percent: discountPercent,
                                  badge_label: badgeLabel,
                                  active,
                                  countdown_end_at: countdownEndAt,
                                },
                              }));
                              toast.success(
                                `Saved promo offer! Status: ${active ? "ENABLED" : "REMOVED/HIDDEN"}`,
                              );
                            } catch (err: any) {
                              toast.error(err.message || "Failed to save offer");
                            }
                          }}
                          className="space-y-4 text-xs"
                        >
                          {/* Visibility Control Toggle */}
                          <div className="p-4 rounded-2xl border border-white/10 bg-white/5 flex items-center justify-between">
                            <div>
                              <div className="text-xs font-bold text-white">
                                Promo Offer Banner Visibility
                              </div>
                              <div className="text-[11px] text-white/50">
                                Show or completely remove/hide the promotional offer banner across
                                public pages.
                              </div>
                            </div>
                            <select
                              name="active"
                              defaultValue={isOfferActive ? "true" : "false"}
                              className="rounded-xl border border-white/20 bg-black p-2 text-white text-xs font-bold focus:outline-none focus:border-purple-500"
                            >
                              <option value="true">🟢 ENABLED — Show Banner on Website</option>
                              <option value="false">🔴 DISABLED — Hide & Remove Banner</option>
                            </select>
                          </div>

                          <div>
                            <label className="text-[11px] text-white/50 block mb-1">
                              Banner Announcement Text
                            </label>
                            <input
                              type="text"
                              name="bannerText"
                              defaultValue={offer.banner_text}
                              className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white focus:outline-none focus:border-purple-500"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className="text-[11px] text-white/50 block mb-1">
                                Discount Lock Percentage (%)
                              </label>
                              <input
                                type="number"
                                name="discountPercent"
                                defaultValue={offer.discount_percent}
                                className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                              />
                            </div>

                            <div>
                              <label className="text-[11px] text-white/50 block mb-1">
                                Badge Tag Label
                              </label>
                              <input
                                type="text"
                                name="badgeLabel"
                                defaultValue={offer.badge_label || "FOUNDER LAUNCH"}
                                className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                              />
                            </div>
                          </div>

                          {/* Countdown End Date */}
                          <div className="p-4 rounded-2xl border border-amber-500/20 bg-amber-500/[0.03] space-y-2">
                            <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                              ⏱ Countdown Timer End Date
                            </div>
                            <p className="text-[11px] text-white/50">
                              Set a real end date/time for the countdown timer on the pricing page.
                              When the countdown reaches zero, the offer banner, badges, and
                              discounted prices will automatically be removed and regular pricing
                              will show.
                            </p>
                            <input
                              type="datetime-local"
                              name="countdownEndAt"
                              // Rendered in the admin's local timezone, not UTC.
                              // toISOString().slice(0,16) showed an IST admin a time
                              // 5.5 hours earlier than the one they had saved.
                              defaultValue={(() => {
                                if (!offer.countdown_end_at) return "";
                                const d = new Date(offer.countdown_end_at);
                                if (Number.isNaN(d.getTime())) return "";
                                const p = (n: number) => String(n).padStart(2, "0");
                                return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
                              })()}
                              className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white focus:outline-none focus:border-amber-500"
                            />
                            <p className="text-[10px] text-white/30">
                              Leave empty for no auto-expiry. The timer will only display if an end
                              date is set.
                            </p>
                          </div>

                          <div className="pt-2 flex justify-end">
                            <Btn type="submit" variant="primary" className="px-6 py-2">
                              <Check className="mr-1.5 h-3.5 w-3.5" /> Save Offer Controls &
                              Visibility
                            </Btn>
                          </div>
                        </form>
                      </Card>
                    );
                  })()}

                {/* 2. Hero Header Content */}
                {commerceSubTab === "hero" && (
                  <Card className="space-y-6">
                    <div className="flex items-center justify-between border-b border-white/10 pb-4">
                      <div>
                        <h3 className="text-sm font-bold text-white mb-1">
                          Hero Header Content CMS
                        </h3>
                        <p className="text-[11px] text-white/50">
                          Edit title and descriptions dynamically on public page.
                        </p>
                      </div>
                    </div>

                    {(() => {
                      const hero = pricingData.cms?.hero || {
                        badge: "PRICING PLANS",
                        headline: "Simple pricing that grows with your business.",
                        subtitle:
                          "Run leads, proposals, projects, galleries and payments on one platform, or launch a single event's invitation and RSVP site. Built for photography studios, wedding planners and creative agencies.",
                        primaryCta: "Start Free",
                        secondaryCta: "Interactive Calculator",
                      };

                      return (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const formData = new FormData(e.currentTarget);
                            const updated = {
                              badge: formData.get("badge") as string,
                              headline: formData.get("headline") as string,
                              subtitle: formData.get("subtitle") as string,
                              primaryCta: formData.get("primaryCta") as string,
                              secondaryCta: formData.get("secondaryCta") as string,
                            };
                            try {
                              await updatePricingCMSFn({ data: { key: "hero", payload: updated } });
                              setPricingData((prev: any) => ({
                                ...prev,
                                cms: { ...prev.cms, hero: updated },
                              }));
                              toast.success("Saved hero CMS changes!");
                            } catch (err: any) {
                              toast.error(err.message || "Failed to save hero CMS");
                            }
                          }}
                          className="space-y-4 text-xs"
                        >
                          <div>
                            <label className="text-[11px] text-white/50 block mb-1">
                              Hero Top Badge Tag
                            </label>
                            <input
                              type="text"
                              name="badge"
                              defaultValue={hero.badge}
                              className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                            />
                          </div>

                          <div>
                            <label className="text-[11px] text-white/50 block mb-1">
                              Headline Text
                            </label>
                            <input
                              type="text"
                              name="headline"
                              defaultValue={hero.headline}
                              className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                            />
                          </div>

                          <div>
                            <label className="text-[11px] text-white/50 block mb-1">
                              Subtitle Description
                            </label>
                            <textarea
                              name="subtitle"
                              defaultValue={hero.subtitle}
                              rows={3}
                              className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className="text-[11px] text-white/50 block mb-1">
                                Primary CTA Button
                              </label>
                              <input
                                type="text"
                                name="primaryCta"
                                defaultValue={hero.primaryCta}
                                className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-white/50 block mb-1">
                                Secondary CTA Button
                              </label>
                              <input
                                type="text"
                                name="secondaryCta"
                                defaultValue={hero.secondaryCta}
                                className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white"
                              />
                            </div>
                          </div>

                          <div className="pt-2 flex justify-end">
                            <Btn type="submit" variant="primary" className="px-6 py-2">
                              <Check className="mr-1.5 h-3.5 w-3.5" /> Save Hero CMS Content
                            </Btn>
                          </div>
                        </form>
                      );
                    })()}
                  </Card>
                )}

                {/* 3. One-Time Event Plans */}
                {commerceSubTab === "couples" && (
                  <div className="space-y-6">
                    {(() => {
                      const list = pricingData.cms?.personal_plans || [
                        {
                          id: "starter",
                          dbKey: "STANDARD",
                          name: "Invitation",
                          bestFor: "SINGLE EVENT",
                          price: 399,
                          originalPrice: 499,
                          description:
                            "A digital invitation website for one event — weddings, birthdays and more.",
                          cta: "Create Invitation",
                          badge: "FOUNDER",
                          features: [
                            "1 invitation website",
                            "Your own web address",
                            "All Standard designs",
                            "Digital RSVP collection",
                          ],
                        },
                        {
                          id: "premium",
                          dbKey: "PREMIUM",
                          name: "Invitation Pro",
                          bestFor: "RECOMMENDED",
                          price: 699,
                          originalPrice: 899,
                          description:
                            "Two separate invitation websites, each with its own address and design.",
                          cta: "Go Premium",
                          badge: "RECOMMENDED",
                          features: [
                            "Everything in Invitation",
                            "2 separate websites",
                            "Own web address & design for each",
                            "Premium designs",
                            "Unlimited website editing",
                            "Priority customer support",
                          ],
                        },
                      ];

                      const savePlan = async (idx: number, field: string, val: any) => {
                        const updated = [...list];
                        updated[idx] = { ...updated[idx], [field]: val };
                        try {
                          await updatePricingCMSFn({
                            data: { key: "personal_plans", payload: updated },
                          });
                          setPricingData((prev: any) => ({
                            ...prev,
                            cms: { ...prev.cms, personal_plans: updated },
                          }));
                          toast.success("Updated event license configuration");
                        } catch (err: any) {
                          toast.error(err.message);
                        }
                      };

                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {list.map((plan: any, idx: number) => (
                            <Card key={plan.id} className="space-y-4">
                              <span className="text-[10px] font-bold text-purple-400 uppercase tracking-widest block">
                                {plan.name} License
                              </span>

                              <div className="space-y-3 text-xs">
                                <div>
                                  <label className="text-[10px] text-white/50 block mb-0.5">
                                    Plan Name
                                  </label>
                                  <input
                                    type="text"
                                    defaultValue={plan.name}
                                    onBlur={(e) => savePlan(idx, "name", e.target.value)}
                                    className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                                  />
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="text-[10px] text-white/50 block mb-0.5">
                                      Discount Price (₹)
                                    </label>
                                    <input
                                      type="number"
                                      defaultValue={plan.price}
                                      onBlur={(e) =>
                                        savePlan(idx, "price", parseFloat(e.target.value) || 0)
                                      }
                                      className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white font-mono"
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[10px] text-white/50 block mb-0.5">
                                      Regular Price (₹)
                                    </label>
                                    <input
                                      type="number"
                                      defaultValue={plan.originalPrice}
                                      onBlur={(e) =>
                                        savePlan(
                                          idx,
                                          "originalPrice",
                                          parseFloat(e.target.value) || 0,
                                        )
                                      }
                                      className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white font-mono"
                                    />
                                  </div>
                                </div>

                                <div>
                                  <label className="text-[10px] text-white/50 block mb-0.5">
                                    Description Blurb
                                  </label>
                                  <input
                                    type="text"
                                    defaultValue={plan.description}
                                    onBlur={(e) => savePlan(idx, "description", e.target.value)}
                                    className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                                  />
                                </div>

                                <div>
                                  <label className="text-[10px] text-white/50 block mb-0.5">
                                    CTA Button Label
                                  </label>
                                  <input
                                    type="text"
                                    defaultValue={plan.cta}
                                    onBlur={(e) => savePlan(idx, "cta", e.target.value)}
                                    className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                                  />
                                </div>
                              </div>
                            </Card>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* 4. Subscription Plans */}
                {commerceSubTab === "subscriptions" && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {(pricingData.plans.length > 0
                        ? pricingData.plans
                        : [
                            {
                              code: "CREATOR",
                              name: "Creator",
                              price_monthly: 599,
                              offer_price_monthly: 374,
                              price_yearly: 5990,
                              offer_price_yearly: 3740,
                              offer_badge: "FOUNDER LAUNCH",
                              max_team_members: 3,
                              storage_included_gb: 10,
                            },
                            {
                              code: "STUDIO",
                              name: "Studio",
                              price_monthly: 1299,
                              offer_price_monthly: 749,
                              price_yearly: 12990,
                              offer_price_yearly: 7490,
                              offer_badge: "MOST POPULAR",
                              max_team_members: 10,
                              storage_included_gb: 50,
                            },
                            {
                              code: "GROWTH",
                              name: "Growth",
                              price_monthly: 2499,
                              offer_price_monthly: 1499,
                              price_yearly: 24990,
                              offer_price_yearly: 14990,
                              offer_badge: "ADVANCED SCALE",
                              max_team_members: 30,
                              storage_included_gb: 100,
                            },
                            {
                              code: "ENTERPRISE",
                              name: "Enterprise",
                              price_monthly: -1,
                              offer_price_monthly: -1,
                              price_yearly: -1,
                              offer_price_yearly: -1,
                              offer_badge: "ENTERPRISE GRADE",
                              max_team_members: 99999,
                              storage_included_gb: 1000,
                            },
                          ]
                      ).map((plan) => (
                        <Card key={plan.code} className="space-y-4">
                          <div className="flex items-center justify-between border-b border-white/10 pb-3">
                            <span className="text-xs font-bold text-emerald-400 uppercase tracking-widest">
                              {plan.code}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full text-[9px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                              {plan.offer_badge || "ACTIVE"}
                            </span>
                          </div>

                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const formData = new FormData(e.currentTarget);
                              const priceMonthly = parseFloat(
                                formData.get("priceMonthly") as string,
                              );
                              const offerPriceMonthly = parseFloat(
                                formData.get("offerPriceMonthly") as string,
                              );
                              const maxTeamMembers =
                                parseInt(formData.get("maxTeamMembers") as string) || 1;
                              const storageIncludedGb =
                                parseInt(formData.get("storageIncludedGb") as string) || 10;
                              const offerBadge = formData.get("offerBadge") as string;

                              try {
                                await updatePlanPricingFn({
                                  data: {
                                    planCode: plan.code,
                                    priceMonthly,
                                    offerPriceMonthly,
                                    maxTeamMembers,
                                    storageIncludedGb,
                                    offerBadge,
                                  },
                                });
                                toast.success(`Saved ${plan.name} plan pricing!`);
                              } catch (err: any) {
                                toast.error(err.message || "Failed to save plan");
                              }
                            }}
                            className="space-y-3 text-xs"
                          >
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="text-[10px] text-white/50 block mb-0.5">
                                  Regular Monthly (₹)
                                </label>
                                <input
                                  type="number"
                                  name="priceMonthly"
                                  defaultValue={plan.price_monthly}
                                  className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white font-mono"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-emerald-400 block mb-0.5 font-bold">
                                  Offer Monthly (₹)
                                </label>
                                <input
                                  type="number"
                                  name="offerPriceMonthly"
                                  defaultValue={plan.offer_price_monthly || plan.price_monthly}
                                  className="w-full rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-emerald-300 font-mono font-bold"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="text-[10px] text-white/50 block mb-0.5">
                                  Team Seats Limit
                                </label>
                                <input
                                  type="number"
                                  name="maxTeamMembers"
                                  defaultValue={plan.max_team_members}
                                  className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white font-mono"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-white/50 block mb-0.5">
                                  Included Storage (GB)
                                </label>
                                <input
                                  type="number"
                                  name="storageIncludedGb"
                                  defaultValue={plan.storage_included_gb || 10}
                                  className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white font-mono"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="text-[10px] text-white/50 block mb-0.5 font-semibold">
                                Offer Badge Blurb
                              </label>
                              <input
                                type="text"
                                name="offerBadge"
                                defaultValue={plan.offer_badge || ""}
                                className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                              />
                            </div>

                            <div className="pt-2 flex justify-end">
                              <Btn
                                type="submit"
                                variant="primary"
                                className="w-full justify-center text-xs py-2"
                              >
                                <Check className="mr-1.5 h-3.5 w-3.5" /> Save {plan.name} Tier
                              </Btn>
                            </div>
                          </form>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}

                {/* 5. Storage Add-on Packs */}
                {commerceSubTab === "storage" && (
                  <Card className="space-y-6">
                    <div>
                      <h3 className="text-sm font-bold text-white mb-1">
                        Storage Add-on Packs Pricing
                      </h3>
                      <p className="text-[11px] text-white/50">
                        Manage extra media storage allocation limits and prices.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                      {(pricingData.storagePacks.length > 0
                        ? pricingData.storagePacks
                        : [
                            {
                              code: "STORAGE_50",
                              name: "50 GB Extra Pack",
                              size_gb: 50,
                              price_monthly: 299,
                              price_yearly: 2990,
                            },
                            {
                              code: "STORAGE_200",
                              name: "200 GB Extra Pack",
                              size_gb: 200,
                              price_monthly: 799,
                              price_yearly: 7990,
                            },
                            {
                              code: "STORAGE_500",
                              name: "500 GB Extra Pack",
                              size_gb: 500,
                              price_monthly: 1499,
                              price_yearly: 14990,
                            },
                            {
                              code: "STORAGE_1TB",
                              name: "1 TB Ultra Pack",
                              size_gb: 1024,
                              price_monthly: 2499,
                              price_yearly: 24990,
                            },
                            {
                              code: "STORAGE_2TB",
                              name: "2 TB Studio Pack",
                              size_gb: 2048,
                              price_monthly: 4499,
                              price_yearly: 44990,
                            },
                          ]
                      ).map((pack) => (
                        <div
                          key={pack.code}
                          className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3 text-xs"
                        >
                          <span className="font-bold text-sky-400 block">{pack.name}</span>
                          <div>
                            <label className="text-[10px] text-white/40 block mb-0.5">
                              Monthly Price (₹)
                            </label>
                            <input
                              type="number"
                              defaultValue={pack.price_monthly}
                              onBlur={async (e) => {
                                try {
                                  await updateStoragePackFn({
                                    data: {
                                      code: pack.code,
                                      priceMonthly: parseFloat(e.target.value) || 0,
                                    },
                                  });
                                  toast.success(`Updated storage pack ${pack.name}`);
                                } catch (err: any) {
                                  toast.error(err.message);
                                }
                              }}
                              className="w-full rounded-lg border border-white/10 bg-black/60 p-1.5 text-white font-mono"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                {/* 6. Add-on Services */}
                {commerceSubTab === "addons" && (
                  <Card className="space-y-6">
                    <div>
                      <h3 className="text-sm font-bold text-white mb-1">Add-on Services Pricing</h3>
                      <p className="text-[11px] text-white/50">
                        Configure individual service add-ons and seat top-up charges.
                      </p>
                    </div>

                    {(() => {
                      const addons = pricingData.cms?.addons || [
                        {
                          id: "team_member",
                          name: "Extra Team Seats",
                          priceMonthly: 199,
                          displayPrice: "₹199 / seat / mo",
                        },
                        {
                          id: "domain",
                          name: "Custom Domain Mapping",
                          priceYearly: 499,
                          displayPrice: "₹499 / yr",
                        },
                        {
                          id: "whitelabel",
                          name: "White-Label Branding",
                          priceMonthly: 999,
                          displayPrice: "₹999 / mo",
                        },
                        {
                          id: "whatsapp",
                          name: "WhatsApp Broadcasts",
                          priceMonthly: 0,
                          isUsageBased: true,
                          displayPrice: "₹0.15 / message",
                        },
                      ];

                      const saveAddon = async (idx: number, field: string, val: any) => {
                        const updated = [...addons];
                        updated[idx] = { ...updated[idx], [field]: val };
                        try {
                          await updatePricingCMSFn({ data: { key: "addons", payload: updated } });
                          setPricingData((prev: any) => ({
                            ...prev,
                            cms: { ...prev.cms, addons: updated },
                          }));
                          toast.success("Updated add-on pricing");
                        } catch (err: any) {
                          toast.error(err.message);
                        }
                      };

                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {addons.map((add: any, idx: number) => (
                            <div
                              key={add.id}
                              className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3 text-xs"
                            >
                              <span className="font-bold text-purple-300 block">{add.name}</span>
                              <div className="grid grid-cols-2 gap-2">
                                {add.priceMonthly !== undefined && (
                                  <div>
                                    <label className="text-[10px] text-white/40 block mb-0.5">
                                      Monthly Price (₹)
                                    </label>
                                    <input
                                      type="number"
                                      defaultValue={add.priceMonthly}
                                      onBlur={(e) =>
                                        saveAddon(
                                          idx,
                                          "priceMonthly",
                                          parseFloat(e.target.value) || 0,
                                        )
                                      }
                                      className="w-full rounded-lg border border-white/10 bg-black/60 p-1.5 text-white font-mono"
                                    />
                                  </div>
                                )}
                                {add.priceYearly !== undefined && (
                                  <div>
                                    <label className="text-[10px] text-white/40 block mb-0.5">
                                      Yearly Price (₹)
                                    </label>
                                    <input
                                      type="number"
                                      defaultValue={add.priceYearly}
                                      onBlur={(e) =>
                                        saveAddon(
                                          idx,
                                          "priceYearly",
                                          parseFloat(e.target.value) || 0,
                                        )
                                      }
                                      className="w-full rounded-lg border border-white/10 bg-black/60 p-1.5 text-white font-mono"
                                    />
                                  </div>
                                )}
                                <div>
                                  <label className="text-[10px] text-white/40 block mb-0.5">
                                    Display Text
                                  </label>
                                  <input
                                    type="text"
                                    defaultValue={add.displayPrice}
                                    onBlur={(e) => saveAddon(idx, "displayPrice", e.target.value)}
                                    className="w-full rounded-lg border border-white/10 bg-black/60 p-1.5 text-white"
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </Card>
                )}

                {/* 7. FAQs Section */}
                {commerceSubTab === "faqs" && (
                  <Card className="space-y-6">
                    <div>
                      <h3 className="text-sm font-bold text-white mb-1">Pricing FAQs Editor</h3>
                      <p className="text-[11px] text-white/50">
                        Edit frequently asked questions on the public pricing page.
                      </p>
                    </div>

                    {(() => {
                      const faqs = pricingData.cms?.faqs || [
                        {
                          question: "Can I upgrade or downgrade?",
                          answer: "Yes! Instantly change plans.",
                        },
                      ];

                      const saveFaq = async (idx: number, field: string, val: string) => {
                        const updated = [...faqs];
                        updated[idx] = { ...updated[idx], [field]: val };
                        try {
                          await updatePricingCMSFn({ data: { key: "faqs", payload: updated } });
                          setPricingData((prev: any) => ({
                            ...prev,
                            cms: { ...prev.cms, faqs: updated },
                          }));
                          toast.success("Updated pricing FAQ");
                        } catch (err: any) {
                          toast.error(err.message);
                        }
                      };

                      return (
                        <div className="space-y-4 text-xs">
                          {faqs.map((faq: any, idx: number) => (
                            <div
                              key={idx}
                              className="p-4 rounded-xl bg-white/[0.02] border border-white/5 space-y-3"
                            >
                              <div>
                                <label className="text-[10px] text-white/50 block mb-0.5">
                                  Question
                                </label>
                                <input
                                  type="text"
                                  defaultValue={faq.question}
                                  onBlur={(e) => saveFaq(idx, "question", e.target.value)}
                                  className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                                />
                              </div>

                              <div>
                                <label className="text-[10px] text-white/50 block mb-0.5">
                                  Answer
                                </label>
                                <textarea
                                  defaultValue={faq.answer}
                                  rows={2}
                                  onBlur={(e) => saveFaq(idx, "answer", e.target.value)}
                                  className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </Card>
                )}

                {/* 8. Referral Program — read-only dashboard over every referral */}
                {commerceSubTab === "referrals" && (
                  <Card className="space-y-6">
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div>
                        <h3 className="text-sm font-bold text-white mb-1 flex items-center gap-2">
                          <Gift className="h-4 w-4 text-purple-400" /> Referral Program
                        </h3>
                        <p className="text-[11px] text-white/50">
                          Every referral in the system. Rewards are granted by the daily worker
                          after a 7-day hold, and only to referrers who are active paying customers.
                        </p>
                      </div>
                      <Btn onClick={loadGrowth} variant="ghost" disabled={loadingGrowth}>
                        <RefreshCw className={`h-3 w-3 ${loadingGrowth ? "animate-spin" : ""}`} />
                        Refresh
                      </Btn>
                    </div>

                    {!referralData ? (
                      <p className="text-xs text-white/40 py-8 text-center">
                        {loadingGrowth ? "Loading referrals…" : "No referral data."}
                      </p>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                          {[
                            {
                              label: "Total referrals",
                              value: referralData.summary.total,
                              tone: "text-white",
                            },
                            {
                              label: "Rewarded",
                              value: referralData.summary.rewarded,
                              tone: "text-emerald-300",
                            },
                            {
                              label: "Pending",
                              value:
                                referralData.summary.pendingTrial + referralData.summary.converted,
                              tone: "text-amber-300",
                            },
                            {
                              label: "Months granted",
                              value: referralData.summary.monthsGranted,
                              tone: "text-purple-300",
                            },
                            {
                              label: "Months pending",
                              value: referralData.summary.monthsPending,
                              tone: "text-white/70",
                            },
                          ].map((s) => (
                            <div
                              key={s.label}
                              className="p-3 rounded-2xl bg-white/5 border border-white/10"
                            >
                              <span className="text-[10px] text-white/40 block uppercase tracking-wider">
                                {s.label}
                              </span>
                              <span className={`text-xl font-bold ${s.tone}`}>{s.value}</span>
                            </div>
                          ))}
                        </div>

                        <div>
                          <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest block mb-2">
                            Referrals
                          </span>
                          <div className="overflow-x-auto rounded-2xl border border-white/10">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-white/5 text-white/40 text-[10px] uppercase tracking-wider">
                                <tr>
                                  <th className="p-3 font-semibold">Referrer</th>
                                  <th className="p-3 font-semibold">Referee</th>
                                  <th className="p-3 font-semibold">Plan</th>
                                  <th className="p-3 font-semibold">Paid</th>
                                  <th className="p-3 font-semibold">Months</th>
                                  <th className="p-3 font-semibold">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/5">
                                {referralData.rows.length === 0 && (
                                  <tr>
                                    <td colSpan={6} className="p-6 text-center text-white/40">
                                      No referrals yet.
                                    </td>
                                  </tr>
                                )}
                                {referralData.rows.map((r: any) => (
                                  <tr key={r.id} className="hover:bg-white/[0.02]">
                                    <td className="p-3 text-white/80">
                                      {r.referrerEmail ?? "—"}
                                      {r.referrerCode && (
                                        <span className="block text-[10px] text-white/30 font-mono">
                                          {r.referrerCode}
                                        </span>
                                      )}
                                    </td>
                                    <td className="p-3 text-white/60">{r.refereeEmail ?? "—"}</td>
                                    <td className="p-3 text-white/60 uppercase">
                                      {r.refereePlan ?? "—"}
                                      <span className="text-white/30 lowercase">
                                        {r.refereeBilling ? ` · ${r.refereeBilling}` : ""}
                                      </span>
                                    </td>
                                    <td className="p-3 text-white/60">
                                      {r.refereePaidAmount > 0 ? inr(r.refereePaidAmount) : "—"}
                                    </td>
                                    <td className="p-3 font-semibold text-white/80">
                                      {r.months || "—"}
                                    </td>
                                    <td className="p-3">
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                          r.status === "rewarded"
                                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                            : r.status === "converted"
                                              ? "bg-sky-500/20 text-sky-300 border-sky-500/30"
                                              : r.status === "void"
                                                ? "bg-rose-500/20 text-rose-300 border-rose-500/30"
                                                : "bg-white/10 text-white/50 border-white/10"
                                        }`}
                                      >
                                        {r.status}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div>
                          <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest block mb-2">
                            Code funnel
                          </span>
                          <div className="overflow-x-auto rounded-2xl border border-white/10">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-white/5 text-white/40 text-[10px] uppercase tracking-wider">
                                <tr>
                                  <th className="p-3 font-semibold">Code</th>
                                  <th className="p-3 font-semibold">Owner</th>
                                  <th className="p-3 font-semibold">Clicks</th>
                                  <th className="p-3 font-semibold">Signups</th>
                                  <th className="p-3 font-semibold">Conversions</th>
                                  <th className="p-3 font-semibold">Months earned</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/5">
                                {referralData.codes.length === 0 && (
                                  <tr>
                                    <td colSpan={6} className="p-6 text-center text-white/40">
                                      No codes issued yet.
                                    </td>
                                  </tr>
                                )}
                                {referralData.codes.map((c: any) => (
                                  <tr key={c.code} className="hover:bg-white/[0.02]">
                                    <td className="p-3 font-mono text-purple-300">{c.code}</td>
                                    <td className="p-3 text-white/60">{c.ownerEmail ?? "—"}</td>
                                    <td className="p-3 text-white/60">{c.clicks}</td>
                                    <td className="p-3 text-white/60">{c.signups}</td>
                                    <td className="p-3 text-white/80 font-semibold">
                                      {c.conversions}
                                    </td>
                                    <td className="p-3 text-emerald-300 font-semibold">
                                      {c.monthsEarned}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </>
                    )}
                  </Card>
                )}

                {/* 9. Influencer Coupons — mint, cap, pause, and watch the clicks */}
                {commerceSubTab === "coupons" && (
                  <div className="space-y-6">
                    <Card className="space-y-4">
                      <div>
                        <h3 className="text-sm font-bold text-white mb-1 flex items-center gap-2">
                          <Ticket className="h-4 w-4 text-amber-400" /> Create an influencer coupon
                        </h3>
                        <p className="text-[11px] text-white/50">
                          The code becomes a shareable link. Both rewards apply to the PLAN only —
                          extra storage is always charged at full price.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div>
                          <label className="text-[10px] text-white/40 block mb-1">
                            Campaign label
                          </label>
                          <input
                            value={newCoupon.label}
                            onChange={(e) => setNewCoupon({ ...newCoupon, label: e.target.value })}
                            placeholder="Anjali Photography — Jan reel"
                            className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-white/40 block mb-1">
                            Instagram handle (optional — brands the code)
                          </label>
                          <input
                            value={newCoupon.influencerHandle}
                            onChange={(e) =>
                              setNewCoupon({ ...newCoupon, influencerHandle: e.target.value })
                            }
                            placeholder="anjaliphoto"
                            className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-white/40 block mb-1">
                            Custom code (optional — generated if blank)
                          </label>
                          <input
                            value={newCoupon.code}
                            onChange={(e) =>
                              setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })
                            }
                            placeholder="ANJALI-4KQ7M2"
                            className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-white/40 block mb-1">Reward</label>
                          <select
                            value={newCoupon.rewardType}
                            onChange={(e) =>
                              setNewCoupon({
                                ...newCoupon,
                                rewardType: e.target.value as typeof newCoupon.rewardType,
                              })
                            }
                            className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                          >
                            <option value="percent_off_yearly">
                              % off the yearly plan (checkout discount)
                            </option>
                            <option value="fixed_price">Set final price (₹, yearly plan)</option>
                            <option value="months_free">
                              Free months (extends the subscription)
                            </option>
                          </select>
                        </div>
                        {newCoupon.rewardType === "months_free" ? (
                          <div>
                            <label className="text-[10px] text-white/40 block mb-1">
                              Free months (1–12)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={12}
                              value={newCoupon.rewardMonths}
                              onChange={(e) =>
                                setNewCoupon({
                                  ...newCoupon,
                                  rewardMonths: parseInt(e.target.value, 10) || 1,
                                })
                              }
                              className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                            />
                          </div>
                        ) : newCoupon.rewardType === "fixed_price" ? (
                          <div>
                            <label className="text-[10px] text-white/40 block mb-1">
                              Final price ₹ (yearly only)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={newCoupon.fixedPriceInr}
                              onChange={(e) =>
                                setNewCoupon({
                                  ...newCoupon,
                                  fixedPriceInr: Math.max(0, parseInt(e.target.value, 10) || 0),
                                })
                              }
                              className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                            />
                            <span className="text-[10px] text-white/30 block mt-1">
                              The buyer pays exactly this for the yearly plan. Storage/add-ons are
                              charged on top.
                            </span>
                          </div>
                        ) : (
                          <div>
                            <label className="text-[10px] text-white/40 block mb-1">
                              Discount % (yearly only)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={newCoupon.discountPercent}
                              onChange={(e) =>
                                setNewCoupon({
                                  ...newCoupon,
                                  discountPercent: parseInt(e.target.value, 10) || 1,
                                })
                              }
                              className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white"
                            />
                          </div>
                        )}
                        <div>
                          <label className="text-[10px] text-white/40 block mb-1">
                            Redemption cap
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              disabled={!newCoupon.capped}
                              value={newCoupon.maxRedemptions}
                              onChange={(e) =>
                                setNewCoupon({
                                  ...newCoupon,
                                  maxRedemptions: parseInt(e.target.value, 10) || 1,
                                })
                              }
                              className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-white disabled:opacity-40"
                            />
                            <label className="flex items-center gap-1.5 text-[10px] text-white/50 whitespace-nowrap">
                              <input
                                type="checkbox"
                                checked={!newCoupon.capped}
                                onChange={(e) =>
                                  setNewCoupon({ ...newCoupon, capped: !e.target.checked })
                                }
                              />
                              Unlimited
                            </label>
                          </div>
                        </div>
                      </div>

                      <Btn
                        variant="primary"
                        disabled={!newCoupon.label.trim() || loadingGrowth}
                        onClick={async () => {
                          try {
                            const res = await createCouponFn({
                              data: {
                                code: newCoupon.code.trim() || undefined,
                                label: newCoupon.label.trim(),
                                influencerHandle: newCoupon.influencerHandle.trim() || undefined,
                                rewardType: newCoupon.rewardType,
                                rewardMonths:
                                  newCoupon.rewardType === "months_free"
                                    ? newCoupon.rewardMonths
                                    : undefined,
                                discountPercent:
                                  newCoupon.rewardType === "percent_off_yearly"
                                    ? newCoupon.discountPercent
                                    : undefined,
                                fixedPriceInr:
                                  newCoupon.rewardType === "fixed_price"
                                    ? newCoupon.fixedPriceInr
                                    : undefined,
                                maxRedemptions: newCoupon.capped ? newCoupon.maxRedemptions : null,
                              },
                            });
                            toast.success(`Coupon ${res.code} created`);
                            setNewCoupon({
                              ...newCoupon,
                              code: "",
                              label: "",
                              influencerHandle: "",
                            });
                            loadGrowth();
                          } catch (err: any) {
                            toast.error(err.message || "Could not create the coupon");
                          }
                        }}
                      >
                        <Plus className="h-3 w-3" /> Create coupon
                      </Btn>
                    </Card>

                    <Card className="space-y-4">
                      <div className="flex items-start justify-between gap-4 flex-wrap">
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <Link2 className="h-4 w-4 text-sky-400" /> Live coupons
                        </h3>
                        <Btn onClick={loadGrowth} variant="ghost" disabled={loadingGrowth}>
                          <RefreshCw className={`h-3 w-3 ${loadingGrowth ? "animate-spin" : ""}`} />
                          Refresh
                        </Btn>
                      </div>

                      {coupons.length === 0 ? (
                        <p className="text-xs text-white/40 py-8 text-center">
                          {loadingGrowth ? "Loading coupons…" : "No influencer coupons yet."}
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {coupons.map((c: any) => {
                            const shareUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/r/${c.code}`;
                            const open = expandedCoupon === c.id;
                            return (
                              <div
                                key={c.id}
                                className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3"
                              >
                                <div className="flex items-start justify-between gap-4 flex-wrap">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-mono text-sm font-bold text-amber-300">
                                        {c.code}
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                          c.isActive
                                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                            : "bg-white/10 text-white/40 border-white/10"
                                        }`}
                                      >
                                        {c.isActive ? "active" : "paused"}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                                        {c.rewardSummary}
                                      </span>
                                      {c.remaining === 0 && (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                                          cap reached
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[11px] text-white/50 block mt-1">
                                      {c.label}
                                      {c.influencerHandle ? ` · @${c.influencerHandle}` : ""}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Btn
                                      variant="ghost"
                                      title="Copy the shareable link"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(shareUrl);
                                        toast.success("Link copied");
                                      }}
                                    >
                                      <Copy className="h-3 w-3" /> Copy link
                                    </Btn>
                                    <Btn
                                      variant={c.isActive ? "amber" : "primary"}
                                      onClick={async () => {
                                        try {
                                          await updateCouponFn({
                                            data: { id: c.id, isActive: !c.isActive },
                                          });
                                          toast.success(
                                            c.isActive ? "Coupon paused" : "Coupon resumed",
                                          );
                                          loadGrowth();
                                        } catch (err: any) {
                                          toast.error(err.message);
                                        }
                                      }}
                                    >
                                      {c.isActive ? (
                                        <>
                                          <Pause className="h-3 w-3" /> Pause
                                        </>
                                      ) : (
                                        <>
                                          <Play className="h-3 w-3" /> Resume
                                        </>
                                      )}
                                    </Btn>
                                    <Btn
                                      variant="danger"
                                      title="Delete this coupon"
                                      onClick={async () => {
                                        if (
                                          !(await confirm({
                                            title: `Delete ${c.code}?`,
                                            description:
                                              "This permanently removes the coupon. Only coupons with no redemptions can be deleted.",
                                            confirmLabel: "Delete",
                                            destructive: true,
                                          }))
                                        )
                                          return;
                                        try {
                                          await deleteCouponFn({ data: { id: c.id } });
                                          toast.success("Coupon deleted");
                                          loadGrowth();
                                        } catch (err: any) {
                                          toast.error(err.message);
                                        }
                                      }}
                                    >
                                      <Trash2 className="h-3 w-3" /> Delete
                                    </Btn>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 text-[10px] text-white/40 font-mono break-all">
                                  <Link2 className="h-3 w-3 shrink-0" /> {shareUrl}
                                </div>

                                <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
                                  {[
                                    {
                                      label: "Clicks",
                                      value: c.clicks,
                                      icon: <MousePointerClick className="h-3 w-3" />,
                                    },
                                    {
                                      label: "Redeemed",
                                      value:
                                        c.maxRedemptions == null
                                          ? `${c.currentRedemptions}`
                                          : `${c.currentRedemptions} / ${c.maxRedemptions}`,
                                      icon: <Ticket className="h-3 w-3" />,
                                    },
                                    {
                                      label: "Remaining",
                                      value: c.remaining == null ? "∞" : c.remaining,
                                      icon: null,
                                    },
                                    {
                                      label: "Revenue",
                                      value: inr(c.revenue),
                                      icon: <DollarSign className="h-3 w-3" />,
                                    },
                                    {
                                      label:
                                        c.rewardType === "months_free"
                                          ? "Months granted"
                                          : "Conversion",
                                      value:
                                        c.rewardType === "months_free"
                                          ? c.monthsGranted
                                          : c.conversionRate == null
                                            ? "—"
                                            : `${Math.round(c.conversionRate * 100)}%`,
                                      icon: null,
                                    },
                                  ].map((s) => (
                                    <div
                                      key={s.label}
                                      className="p-2 rounded-xl bg-white/5 border border-white/10"
                                    >
                                      <span className="text-[10px] text-white/40 flex items-center gap-1">
                                        {s.icon}
                                        {s.label}
                                      </span>
                                      <span className="font-bold text-white">{s.value}</span>
                                    </div>
                                  ))}
                                </div>

                                {/* Dry run. Consumes no slot and writes nothing, so it is
                                    safe against a live campaign. */}
                                {(() => {
                                  const t = couponTest[c.id] ?? {
                                    plan: "studio" as const,
                                    billing: "yearly" as const,
                                  };
                                  const set = (patch: any) =>
                                    setCouponTest((s) => ({
                                      ...s,
                                      [c.id]: { ...t, ...patch },
                                    }));
                                  return (
                                    <div className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-2">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-[10px] font-bold text-white/40 uppercase tracking-wider">
                                          Test as a buyer
                                        </span>
                                        <select
                                          value={t.plan}
                                          onChange={(e) =>
                                            set({ plan: e.target.value, result: undefined })
                                          }
                                          className="rounded-lg border border-white/10 bg-black/60 px-2 py-1 text-[11px] text-white"
                                        >
                                          <option value="creator">Creator</option>
                                          <option value="studio">Studio</option>
                                        </select>
                                        <select
                                          value={t.billing}
                                          onChange={(e) =>
                                            set({ billing: e.target.value, result: undefined })
                                          }
                                          className="rounded-lg border border-white/10 bg-black/60 px-2 py-1 text-[11px] text-white"
                                        >
                                          <option value="yearly">Yearly</option>
                                          <option value="monthly">Monthly</option>
                                        </select>
                                        <Btn
                                          variant="ghost"
                                          onClick={async () => {
                                            try {
                                              const res = await previewCouponFn({
                                                data: {
                                                  couponId: c.id,
                                                  plan: t.plan,
                                                  billing: t.billing,
                                                },
                                              });
                                              set({ result: res });
                                            } catch (err: any) {
                                              toast.error(err.message || "Preview failed");
                                            }
                                          }}
                                        >
                                          Run test
                                        </Btn>
                                        <span className="text-[10px] text-white/30">
                                          consumes no redemption
                                        </span>
                                      </div>

                                      {t.result &&
                                        (t.result.eligible ? (
                                          <div className="text-[11px] text-white/70 space-y-0.5">
                                            <div>
                                              Plan:{" "}
                                              {t.result.discount > 0 ? (
                                                <>
                                                  <span className="line-through text-white/30">
                                                    {inr(t.result.planPriceBefore)}
                                                  </span>{" "}
                                                  <span className="text-emerald-300 font-semibold">
                                                    {inr(t.result.planPriceAfter)}
                                                  </span>{" "}
                                                  <span className="text-white/40">
                                                    ({inr(t.result.discount)} off)
                                                  </span>
                                                </>
                                              ) : (
                                                <span className="text-white/70">
                                                  {inr(t.result.planPriceAfter)}{" "}
                                                  <span className="text-white/40">
                                                    (no discount)
                                                  </span>
                                                </span>
                                              )}
                                            </div>
                                            {t.result.months > 0 && (
                                              <div className="text-purple-300">
                                                +{t.result.months} months free
                                              </div>
                                            )}
                                            <div className="text-white/40">
                                              Renews{" "}
                                              {new Date(t.result.renewsAt).toLocaleDateString(
                                                "en-IN",
                                                { day: "numeric", month: "short", year: "numeric" },
                                              )}
                                              {" · storage always full price"}
                                            </div>
                                          </div>
                                        ) : (
                                          <p className="text-[11px] text-amber-300">
                                            Would be refused — {t.result.reason.replace(/_/g, " ")}
                                          </p>
                                        ))}
                                    </div>
                                  );
                                })()}

                                {c.redemptions.length > 0 && (
                                  <div>
                                    <button
                                      onClick={() => setExpandedCoupon(open ? null : c.id)}
                                      className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1"
                                    >
                                      <ChevronRight
                                        className={`h-3 w-3 transition-transform ${open ? "rotate-90" : ""}`}
                                      />
                                      {open ? "Hide" : "Show"} {c.redemptions.length} redemption
                                      {c.redemptions.length === 1 ? "" : "s"}
                                    </button>
                                    {open && (
                                      <div className="mt-2 overflow-x-auto rounded-xl border border-white/10">
                                        <table className="w-full text-[11px] text-left">
                                          <thead className="bg-white/5 text-white/40 text-[10px] uppercase tracking-wider">
                                            <tr>
                                              <th className="p-2 font-semibold">Customer</th>
                                              <th className="p-2 font-semibold">Plan</th>
                                              <th className="p-2 font-semibold">Paid</th>
                                              <th className="p-2 font-semibold">Saved</th>
                                              <th className="p-2 font-semibold">Months</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-white/5">
                                            {c.redemptions.map((r: any) => (
                                              <tr key={r.id}>
                                                <td className="p-2 text-white/70">
                                                  {r.email ?? "—"}
                                                </td>
                                                <td className="p-2 text-white/50 uppercase">
                                                  {r.plan ?? "—"}
                                                </td>
                                                <td className="p-2 text-white/70">
                                                  {inr(r.amount)}
                                                </td>
                                                <td className="p-2 text-emerald-300">
                                                  {r.discount > 0 ? inr(r.discount) : "—"}
                                                </td>
                                                <td className="p-2 text-purple-300">
                                                  {r.months || "—"}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </Card>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 4: PLATFORM ── */}
        {tab === "platform" && (
          <div className="space-y-8">
            {/* Resolution Hierarchy Diagram */}
            <Card className="border-emerald-500/30 bg-emerald-500/[0.02]">
              <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Layers className="h-4 w-4 text-emerald-400" /> Permission Resolution Hierarchy
                    (6 Levels)
                  </h3>
                  <p className="text-xs text-white/50 mt-1">
                    Permissions resolve dynamically in this exact order. Each level overrides the
                    previous level. Manual Overrides take highest priority and always win.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Granular Enterprise Control Active
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-6 gap-2 text-center text-xs font-semibold mb-6">
                {[
                  {
                    level: "1. Platform Default",
                    desc: "System defaults for all accounts",
                    color: "border-white/10 bg-white/5 text-white/70",
                  },
                  {
                    level: "2. Subscription Plan",
                    desc: "Features per CREATOR/STUDIO/GROWTH tier",
                    color: "border-sky-500/30 bg-sky-500/10 text-sky-300",
                  },
                  {
                    level: "3. Studio Override",
                    desc: "Custom add-on modules for a studio",
                    color: "border-purple-500/30 bg-purple-500/10 text-purple-300",
                  },
                  {
                    level: "4. Role Override",
                    desc: "Studio Owner vs Admin vs Staff role permissions",
                    color: "border-blue-500/30 bg-blue-500/10 text-blue-300",
                  },
                  {
                    level: "5. User Override",
                    desc: "Specific user account permissions",
                    color: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
                  },
                  {
                    level: "6. Manual Override (Highest)",
                    desc: "SuperAdmin emergency override",
                    color: "border-amber-500/50 bg-amber-500/20 text-amber-200 shadow-md font-bold",
                  },
                ].map((item, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-2xl border ${item.color} flex flex-col justify-between items-center text-center gap-1.5 min-h-[90px]`}
                  >
                    <span className="text-[11px] font-bold leading-tight">{item.level}</span>
                    <span className="text-[9.5px] opacity-75 font-normal leading-tight">
                      {item.desc}
                    </span>
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-2xl border border-white/10 bg-black/40 text-xs text-white/70 space-y-2">
                <div className="font-bold text-emerald-400 flex items-center gap-2">
                  <Shield className="h-4 w-4" /> Why is this 6-Level Hierarchy helpful for
                  SuperAdmins?
                </div>
                <p className="text-[11px] leading-relaxed text-white/60">
                  This multi-layer permission system ensures you can sell customized enterprise
                  packages or temporarily block specific features without writing custom code or
                  deploying backend changes. For example: If a Studio upgrades their plan (Level 2),
                  they instantly gain access to CRM & Finance. If a specific user needs emergency
                  access to Storage, you can apply a User Override (Level 5) or Manual Override
                  (Level 6) without affecting other team members.
                </p>
              </div>
            </Card>

            {/* Registered Modules & States */}
            <Card>
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <h3 className="text-sm font-bold text-white">
                  Module Registry & Supported Defaults
                </h3>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-white/50">Plan:</span>
                  <select
                    value={selectedDefPlan}
                    onChange={(e) => setSelectedDefPlan(e.target.value)}
                    className="rounded-lg border border-white/10 bg-black text-white text-[11px] p-1.5 focus:outline-none focus:border-emerald-500/50"
                  >
                    {SUBSCRIPTION_PLANS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {MODULE_OPTIONS.map((m) => (
                  <div
                    key={m.code}
                    className="p-3.5 rounded-2xl border border-white/10 bg-white/5 flex items-center justify-between"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">{m.label}</div>
                      <div className="text-[10px] text-white/40 font-mono">Code: {m.code}</div>
                    </div>
                    <select
                      defaultValue="Visible"
                      onChange={async (e) => {
                        const { setPlanModuleDefault } = await import("@/lib/module-access.server");
                        await setPlanModuleDefault({
                          data: {
                            plan: selectedDefPlan,
                            moduleCode: m.code,
                            state: e.target.value as any,
                          },
                        });
                        toast.success(
                          `Default state for ${m.label} (${selectedDefPlan}) set to ${e.target.value}`,
                        );
                      }}
                      className="rounded-lg border border-white/10 bg-black text-white text-[11px] p-1 focus:outline-none"
                    >
                      <option value="Visible">Visible</option>
                      <option value="Hidden">Hidden</option>
                      <option value="Disabled">Disabled</option>
                      <option value="Read Only">Read Only</option>
                      <option value="Upgrade Required">Upgrade Required</option>
                      <option value="Coming Soon">Coming Soon</option>
                      <option value="Beta">Beta</option>
                      <option value="Internal">Internal</option>
                    </select>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* ── TAB 5: OPERATIONS ── */}
        {/* Every figure here is measured. The tab used to print fixed numbers — 12 workers, 4% CPU,
            PostgreSQL v15.2, 18 connections, 2.4 ms, "Last Backup Success (3.2 GB)" — and its
            "Pending Jobs 0" contradicted the dashboard's real queue (QA 31 Dec, ISSUE-091). */}
        {tab === "operations" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <Card>
                <h3 className="text-sm font-bold text-white mb-2 flex items-center gap-2">
                  <Server className="h-4 w-4 text-emerald-400" /> Upload processing queue
                </h3>
                <div className="text-xs space-y-2 text-white/70">
                  <div className="flex justify-between">
                    <span>Processing now</span>
                    <span className="font-mono text-emerald-400">
                      {stats?.queues.active ?? "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Waiting</span>
                    <span className="font-mono text-white">{stats?.queues.queued ?? "—"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Failed</span>
                    <span
                      className={`font-mono ${(stats?.failedJobsCount ?? 0) > 0 ? "text-rose-400" : "text-white"}`}
                    >
                      {stats?.failedJobsCount ?? "—"}
                    </span>
                  </div>
                </div>
              </Card>

              <Card>
                <h3 className="text-sm font-bold text-white mb-2 flex items-center gap-2">
                  <Database className="h-4 w-4 text-sky-400" /> Database
                </h3>
                <div className="text-xs space-y-2 text-white/70">
                  <div className="flex justify-between">
                    <span>Status</span>
                    <span
                      className={`font-mono ${
                        !platformStatus
                          ? "text-white/40"
                          : platformStatus.database.ok
                            ? "text-emerald-400"
                            : "text-rose-400"
                      }`}
                    >
                      {!platformStatus
                        ? "Checking…"
                        : platformStatus.database.ok
                          ? "Responding"
                          : "Not responding"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Round trip from this server</span>
                    <span className="font-mono text-white">
                      {platformStatus ? `${platformStatus.database.ms} ms` : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Environment</span>
                    <span className="font-mono text-white">
                      {platformStatus ? APP_ENV_LABEL[platformStatus.env] : "—"}
                    </span>
                  </div>
                </div>
              </Card>

              <Card>
                <h3 className="text-sm font-bold text-white mb-2 flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-purple-400" /> Backups
                </h3>
                <p className="text-xs text-white/60 leading-relaxed">
                  The production database is backed up daily at 01:00 UTC by the "DB Backup
                  (Supabase prod)" GitHub Actions workflow, outside the app, so this console can't
                  confirm a run. Check its latest run in the repository's Actions tab.
                </p>
              </Card>
            </div>
          </div>
        )}

        {/* ── TAB 6: SECURITY ── */}
        {tab === "security" && (
          <div className="space-y-6">
            <Card>
              <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
                <Lock className="h-4 w-4 text-rose-400" /> Audit log
              </h3>
              <p className="text-xs text-white/50 mb-4">
                The 10 most recent recorded events: sign-ups, plan changes, purchases granted and
                impersonation.
              </p>
              <div className="space-y-2 text-xs">
                {(stats?.recentActivity || []).length === 0 && (
                  <p className="text-white/40 italic">No events recorded yet.</p>
                )}
                {(stats?.recentActivity || []).map((log: any) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl border border-white/5 bg-white/[0.02] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-white">
                        {auditEventLabel(log.event_type)}
                      </span>
                      {auditEventSummary(log.details) && (
                        <span className="text-white/40 text-[11px] ml-3">
                          {auditEventSummary(log.details)}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-white/40 font-mono shrink-0">
                      {auditEventWhen(log.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* ── TAB 7: REPORTS ── */}
        {/* Real figures from the dashboard query. This tab was two grey placeholder boxes
            ("Revenue Growth Chart", "Module Usage Metrics") with no data (QA 31 Dec, ISSUE-099). */}
        {tab === "reports" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card>
                <h3 className="text-sm font-bold text-white mb-4">Revenue</h3>
                <div className="space-y-3 text-xs text-white/70">
                  {[
                    [
                      "Monthly recurring (MRR)",
                      stats ? `₹${stats.mrrTotal.toLocaleString("en-IN")}` : "—",
                    ],
                    [
                      "Annual run rate (MRR × 12)",
                      stats ? `₹${(stats.mrrTotal * 12).toLocaleString("en-IN")}` : "—",
                    ],
                    [
                      "One-off purchases, all time",
                      stats ? `₹${stats.revenueTotal.toLocaleString("en-IN")}` : "—",
                    ],
                    [
                      "One-off purchases today",
                      stats ? `₹${stats.paymentsToday.toLocaleString("en-IN")}` : "—",
                    ],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="flex justify-between border-b border-white/5 pb-2 last:border-0"
                    >
                      <span>{label}</span>
                      <span className="font-mono text-white">{value}</span>
                    </div>
                  ))}
                </div>
              </Card>

              <Card>
                <h3 className="text-sm font-bold text-white mb-4">Customers</h3>
                <div className="space-y-3 text-xs text-white/70">
                  {[
                    ["Registered accounts", stats?.activeUsers ?? "—"],
                    ["Studios", stats?.studiosCount ?? "—"],
                    ["Paying studios", stats?.paidStudiosCount ?? "—"],
                    [
                      "Invitation websites (published / draft)",
                      stats ? `${stats.publishedInvitations} / ${stats.draftInvitations}` : "—",
                    ],
                    ["RSVPs answered", stats?.totalRsvps ?? "—"],
                  ].map(([label, value]) => (
                    <div
                      key={String(label)}
                      className="flex justify-between border-b border-white/5 pb-2 last:border-0"
                    >
                      <span>{label}</span>
                      <span className="font-mono text-white">{value}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
            <p className="text-[11px] text-white/40">
              Figures are as of the last refresh. Trends over time aren&apos;t tracked yet.
            </p>
          </div>
        )}

        {/* ── TAB 8: SETTINGS ── */}
        {tab === "settings" && (
          <div className="space-y-6">
            <Card>
              <h3 className="text-sm font-bold text-white mb-4">
                Platform Configuration & Environment
              </h3>
              <div className="space-y-4 text-xs">
                <div className="flex justify-between py-2 border-b border-white/5">
                  <span className="text-white/70">Application Name</span>
                  <span className="font-bold text-white">Ryzion OS</span>
                </div>
                {/* Read from this server's configuration; these used to say "Connected
                    (Production)" and "Connected (Active)" everywhere (QA 31 Dec, ISSUE-093). */}
                <div className="flex justify-between py-2 border-b border-white/5">
                  <span className="text-white/70">Environment</span>
                  <span className="font-bold text-white">
                    {platformStatus ? APP_ENV_LABEL[platformStatus.env] : "—"}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-white/5">
                  <span className="text-white/70">Razorpay payment gateway</span>
                  <span
                    className={`font-bold ${
                      !platformStatus
                        ? "text-white/40"
                        : platformStatus.payments === "not_configured"
                          ? "text-rose-400"
                          : platformStatus.payments === "test"
                            ? "text-amber-300"
                            : "text-emerald-400"
                    }`}
                  >
                    {platformStatus ? PAYMENTS_MODE_LABEL[platformStatus.payments] : "—"}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-white/5">
                  <span className="text-white/70">Media storage</span>
                  <span
                    className={`font-bold ${
                      !platformStatus
                        ? "text-white/40"
                        : platformStatus.storage.configured
                          ? "text-emerald-400"
                          : "text-rose-400"
                    }`}
                  >
                    {!platformStatus
                      ? "—"
                      : `${platformStatus.storage.provider === "b2" ? "Backblaze B2" : "Supabase Storage"} · ${
                          platformStatus.storage.configured ? "configured" : "keys missing"
                        }`}
                  </span>
                </div>
              </div>
            </Card>
          </div>
        )}

        {/* ───────────────────────────────────────────────────────────── CUSTOMER DETAILS MODAL (11 SUB-TABS) */}
        <AnimatePresence>
          {selectedUser && (
            <A11yDialog
              onClose={() => setSelectedUser(null)}
              label={`Customer details: ${selectedUser.full_name}`}
              focusFirstField={false}
              className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="w-full max-w-4xl max-h-[90vh] bg-[#0f0f11] border border-white/20 rounded-3xl p-6 text-white overflow-y-auto space-y-6 shadow-2xl"
              >
                {/* Header */}
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-bold text-white">{selectedUser.full_name}</h2>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        {selectedUser.role}
                      </span>
                    </div>
                    <p className="text-xs text-white/50">
                      {selectedUser.email} • Studio: {selectedUser.studio}
                    </p>
                  </div>
                  <Btn onClick={() => setSelectedUser(null)}>
                    <X className="h-4 w-4" /> Close
                  </Btn>
                </div>

                {/* 11 Sub-Tabs Navigation */}
                <div className="flex flex-wrap items-center gap-1 border-b border-white/10 pb-2 text-xs font-semibold">
                  {[
                    "profile",
                    "subscriptions",
                    "purchases",
                    "invitations",
                    "billing",
                    "storage",
                    "sessions",
                    "permissions",
                    "modules",
                    "audit",
                    "actions",
                  ].map((st) => (
                    <button
                      key={st}
                      onClick={() => setCustomerSubTab(st as CustomerSubTab)}
                      className={`px-3 py-1.5 rounded-lg capitalize transition-all shrink-0 ${
                        customerSubTab === st
                          ? "bg-white/20 text-white font-bold"
                          : "text-white/40 hover:text-white"
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                {/* Sub-Tab Contents */}
                {loadingDetails ? (
                  <div className="py-12 text-center text-xs text-white/40">
                    Loading customer details...
                  </div>
                ) : (
                  <div>
                    {customerSubTab === "profile" && (
                      <div className="space-y-4 text-xs">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
                            <span className="text-white/40">Full Name</span>
                            <p className="font-bold text-white mt-1">
                              {customerDetails?.profile?.full_name}
                            </p>
                          </div>
                          <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
                            <span className="text-white/40">Email Address</span>
                            <p className="font-bold text-white mt-1">
                              {customerDetails?.profile?.email}
                            </p>
                          </div>
                          <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
                            <span className="text-white/40">Account Status</span>
                            <p className="font-bold text-emerald-400 mt-1 capitalize">
                              {customerDetails?.profile?.status || "Active"}
                            </p>
                          </div>
                          <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
                            <span className="text-white/40">User Type</span>
                            <p className="font-bold text-white mt-1 uppercase">
                              {customerDetails?.profile?.user_type ?? "—"}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {customerSubTab === "actions" && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <Btn
                          variant="amber"
                          onClick={() => {
                            setSelectedUser(null);
                            setImpersonateModal({ open: true, user: selectedUser });
                          }}
                        >
                          Impersonate User
                        </Btn>
                        <Btn
                          variant="primary"
                          onClick={() => {
                            setSelectedUser(null);
                            setSubModal({ open: true, user: selectedUser });
                          }}
                        >
                          Change Subscription
                        </Btn>
                        <Btn
                          variant="primary"
                          onClick={() => {
                            setSelectedUser(null);
                            setPurchaseModal({ open: true, user: selectedUser });
                          }}
                        >
                          Grant Purchase
                        </Btn>
                        <Btn
                          onClick={() => handleCustomerQuickAction(selectedUser.id, "verify_email")}
                        >
                          Verify Email
                        </Btn>
                        <Btn
                          onClick={() => handleCustomerQuickAction(selectedUser.id, "verify_phone")}
                        >
                          Verify Phone
                        </Btn>
                        <Btn
                          onClick={() => handleCustomerQuickAction(selectedUser.id, "force_logout")}
                        >
                          Force Logout
                        </Btn>
                        <Btn
                          variant="danger"
                          onClick={() => handleCustomerQuickAction(selectedUser.id, "suspend")}
                        >
                          Suspend Account
                        </Btn>
                        <Btn
                          onClick={() =>
                            handleCustomerQuickAction(selectedUser.id, "unlock_account")
                          }
                        >
                          Reactivate / Unlock
                        </Btn>
                      </div>
                    )}

                    {customerSubTab === "subscriptions" && (
                      <div className="space-y-4 text-xs">
                        <h4 className="text-sm font-bold text-white mb-2">
                          Active Subscriptions & Tier History
                        </h4>
                        {(customerDetails?.subscriptions || []).length === 0 ? (
                          <div className="p-6 rounded-2xl bg-white/5 text-center text-white/40">
                            No active subscriptions found for this user.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {(customerDetails?.subscriptions || []).map((s: any) => (
                              <div
                                key={s.id || s.created_at}
                                className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between"
                              >
                                <div>
                                  <div className="font-bold text-emerald-400 text-sm">
                                    {s.plan} Plan
                                  </div>
                                  <div className="text-white/40 text-[11px] mt-0.5">
                                    Renews:{" "}
                                    {s.renews_at
                                      ? new Date(s.renews_at).toLocaleDateString()
                                      : "Lifetime"}{" "}
                                    • Status: {s.status || "Active"}
                                  </div>
                                </div>
                                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                  {s.status || "Active"}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {customerSubTab === "purchases" && (
                      <div className="space-y-4 text-xs">
                        <h4 className="text-sm font-bold text-white mb-2">
                          Item Purchases & One-Off Grants
                        </h4>
                        {(customerDetails?.purchases || []).length === 0 ? (
                          <div className="p-6 rounded-2xl bg-white/5 text-center text-white/40">
                            No purchases found for this user.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {(customerDetails?.purchases || []).map((p: any) => (
                              <div
                                key={p.id || p.created_at}
                                className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between"
                              >
                                <div>
                                  <div className="font-bold text-purple-300 text-sm">
                                    {p.item_type}
                                  </div>
                                  <div className="text-white/40 text-[11px] mt-0.5">
                                    Invoice: {p.invoice_id || "N/A"} • Method: {p.payment_method} •
                                    Ref: {p.reference_number || "Direct"}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="font-bold text-white text-sm">₹{p.amount}</div>
                                  <div className="text-[10px] text-emerald-400 font-mono capitalize">
                                    {p.status || "completed"}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {customerSubTab === "invitations" && (
                      <div className="space-y-4 text-xs">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-bold text-white">
                            Digital Invitation Portals
                          </h4>
                          <Btn
                            variant="primary"
                            onClick={() => {
                              const inv = (customerDetails?.invitations || [])[0] || {
                                id: "",
                                user_id: selectedUser.id,
                                ...namesFor(selectedUser.full_name),
                                profiles: { email: selectedUser.email },
                              };
                              setSelectedUser(null);
                              setGrantInviteModal({ open: true, acc: inv });
                            }}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Grant Access & Mark Paid
                          </Btn>
                        </div>
                        {(customerDetails?.invitations || []).length === 0 ? (
                          <div className="p-6 rounded-2xl bg-white/5 text-center text-white/40 space-y-3">
                            <p>No invitation account record found for this user yet.</p>
                            <Btn
                              variant="primary"
                              onClick={() => {
                                const acc = {
                                  id: "",
                                  user_id: selectedUser.id,
                                  ...namesFor(selectedUser.full_name),
                                  profiles: { email: selectedUser.email },
                                };
                                setSelectedUser(null);
                                setGrantInviteModal({ open: true, acc });
                              }}
                            >
                              Create & Grant Invitation Access
                            </Btn>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {(customerDetails?.invitations || []).map((inv: any) => (
                              <div
                                key={inv.id}
                                className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between"
                              >
                                <div>
                                  <div className="font-bold text-white text-sm">
                                    {coupleLabel(inv.bride_name, inv.groom_name)}
                                  </div>
                                  {customerDetails?.studioClientOf && (
                                    <div className="text-sky-300/80 text-[11px] mt-0.5">
                                      Client of {customerDetails.studioClientOf}
                                    </div>
                                  )}
                                  <div className="text-white/40 text-[11px] mt-0.5">
                                    URL: ryzionos.com/{inv.slug || "invite"} • Event Date:{" "}
                                    {inv.event_date || "Not set"}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${inv.status === "published" ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30" : "bg-amber-500/20 text-amber-300 border border-amber-500/30"}`}
                                  >
                                    {inv.status || "Draft"}
                                  </span>
                                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-white/10 text-white/80 border border-white/20">
                                    {customerDetails?.studioClientOf
                                      ? inv.payment_status === "paid"
                                        ? "Unlocked by studio"
                                        : "Not unlocked"
                                      : inv.payment_status === "paid"
                                        ? "Paid Account"
                                        : "Draft"}
                                  </span>
                                  <Btn
                                    variant="primary"
                                    onClick={() => {
                                      setSelectedUser(null);
                                      setGrantInviteModal({
                                        open: true,
                                        acc: { ...inv, profiles: { email: selectedUser.email } },
                                      });
                                    }}
                                  >
                                    Grant / Edit
                                  </Btn>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {customerSubTab === "billing" && (
                      <div className="space-y-4 text-xs">
                        <h4 className="text-sm font-bold text-white mb-2">
                          Billing Ledgers & Transaction Invoices
                        </h4>
                        {(customerDetails?.billing || []).length === 0 ? (
                          <div className="p-6 rounded-2xl bg-white/5 text-center text-white/40">
                            No billing ledger entries recorded for this user.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {(customerDetails?.billing || []).map((b: any) => (
                              <div
                                key={b.id || b.created_at}
                                className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between"
                              >
                                <div>
                                  <div className="font-bold text-white">
                                    {b.description || "Transaction"}
                                  </div>
                                  <div className="text-white/40 text-[10px] font-mono mt-0.5">
                                    {new Date(b.created_at).toLocaleString()}
                                  </div>
                                </div>
                                <div className="font-bold text-emerald-400 text-sm">
                                  ₹{b.amount}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {customerSubTab === "storage" && (
                      <div className="space-y-4 text-xs">
                        <h4 className="text-sm font-bold text-white mb-2">
                          Storage Quota & Asset Usage
                        </h4>
                        <div className="p-5 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                          <div className="flex justify-between items-center text-sm font-bold">
                            <span className="text-white">Used of allowance</span>
                            <span className="text-emerald-400">
                              {fmtStorageSize(customerDetails?.storage?.usedBytes ?? 0)} of{" "}
                              {customerDetails?.storage?.allocatedBytes > 0
                                ? fmtStorageSize(customerDetails.storage.allocatedBytes)
                                : "no allowance"}
                            </span>
                          </div>
                          <div className="w-full bg-white/10 rounded-full h-3 overflow-hidden">
                            <div
                              className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${storageUsedPercent(
                                  customerDetails?.storage?.usedBytes ?? 0,
                                  customerDetails?.storage?.allocatedBytes ?? 0,
                                )}%`,
                              }}
                            />
                          </div>
                          <p className="text-[11px] text-white/40">
                            Includes uploaded photos, wedding videos, gallery assets, and custom
                            media files.
                          </p>
                        </div>
                      </div>
                    )}

                    {customerSubTab === "sessions" && (
                      <div className="space-y-4 text-xs">
                        <h4 className="text-sm font-bold text-white mb-2">
                          Active Sessions & Device Audit
                        </h4>
                        {(customerDetails?.sessions || []).length === 0 ? (
                          <div className="p-6 rounded-2xl bg-white/5 text-center text-white/40">
                            No active login sessions recorded.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {(customerDetails?.sessions || []).map((sess: any) => (
                              <div
                                key={sess.session_id || sess.id}
                                className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between"
                              >
                                <div>
                                  <div className="font-bold text-white">
                                    {sess.device_name || "Browser Session"} ({sess.browser || "Web"}
                                    )
                                  </div>
                                  <div className="text-white/40 text-[10px] font-mono mt-0.5">
                                    IP: {sess.ip_address || "Internal"} • OS: {sess.os || "Unknown"}{" "}
                                    • Last active: {new Date(sess.last_activity).toLocaleString()}
                                  </div>
                                </div>
                                <span
                                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${sess.revoked ? "bg-rose-500/20 text-rose-300 border border-rose-500/30" : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"}`}
                                >
                                  {sess.revoked ? "Revoked" : "Active"}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {customerSubTab === "permissions" && (
                      <div className="space-y-4 text-xs">
                        <h4 className="text-sm font-bold text-white mb-2">
                          Role & Access Control Matrix
                        </h4>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
                            <span className="text-white/40 font-semibold block mb-2">
                              Assigned Roles
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {(customerDetails?.roles || []).map((r: any) => (
                                <span
                                  key={r.role || r}
                                  className="px-2.5 py-1 rounded-full font-mono text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                >
                                  {r.role || r}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
                            <span className="text-white/40 font-semibold block mb-2">
                              Effective Privileges
                            </span>
                            <p className="text-white/80 font-mono text-[11px]">
                              {selectedUser.role === "superadmin"
                                ? "FULL PLATFORM ADMIN ACCESS (*)"
                                : selectedUser.role === "client"
                                  ? "CLIENT PORTAL & WEDDING WEBSITE BUILDER"
                                  : "STUDIO WORKSPACE MEMBER ACCESS"}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {customerSubTab === "modules" && (
                      <div className="space-y-4 text-xs">
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="text-sm font-bold text-white">
                              Module Visibility & Access Control
                            </h4>
                            <p className="text-white/50 text-[11px] mt-0.5">
                              Super Admin override: Uncheck any module to hide it from this user's
                              sidebar and restrict route access.
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
                          {[
                            {
                              id: "crm",
                              label: "CRM & Pipeline",
                              blurb: "Leads, pipeline stages & deals",
                            },
                            {
                              id: "clients",
                              label: "Client Portal",
                              blurb: "Client portal & invoicing",
                            },
                            {
                              id: "projects",
                              label: "Projects & Shoots",
                              blurb: "Event & shoot management",
                            },
                            {
                              id: "calendar",
                              label: "Calendar & Schedule",
                              blurb: "Event timelines & dates",
                            },
                            {
                              id: "tasks",
                              label: "Tasks & Run Sheets",
                              blurb: "Task lists & event execution",
                            },
                            {
                              id: "gallery",
                              label: "Media & Photo Asset Hub",
                              blurb: "Galleries & proofing downloads",
                            },
                            {
                              id: "builder",
                              label: "Website Builder",
                              blurb: "Public site & lead capture",
                            },
                            {
                              id: "invitation",
                              label: "Invitation Builder",
                              blurb: "Digital invites & RSVP",
                            },
                            { id: "guests", label: "Guest Portal", blurb: "Guest RSVPs & access" },
                            {
                              id: "ai",
                              label: "AI Copilot",
                              blurb: "AI proposal generator & copy",
                            },
                            {
                              id: "finance",
                              label: "Finance & Invoices",
                              blurb: "Revenue metrics & billing",
                            },
                            { id: "team", label: "Team Management", blurb: "Team seat management" },
                            {
                              id: "analytics",
                              label: "Analytics & Reports",
                              blurb: "Workspace metrics & funnels",
                            },
                            {
                              id: "storage",
                              label: "Storage Console",
                              blurb: "Media storage quota",
                            },
                            {
                              id: "marketplace",
                              label: "Vendor Marketplace",
                              blurb: "Cross-tenant vendor quotes",
                            },
                            {
                              id: "vendors",
                              label: "Vendor Portal Profile",
                              blurb: "Marketplace vendor listings",
                            },
                          ].map((mod) => {
                            const disabledList: string[] = customerDetails?.modules || [];
                            const isDisabled = disabledList.includes(mod.id);
                            const isEnabled = !isDisabled;

                            return (
                              <div
                                key={mod.id}
                                className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                                  isEnabled
                                    ? "bg-white/[0.04] border-white/10"
                                    : "bg-rose-500/[0.04] border-rose-500/20"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-white text-[12px] truncate">
                                      {mod.label}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                                        isEnabled
                                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                          : "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                                      }`}
                                    >
                                      {isEnabled ? "Visible" : "Hidden"}
                                    </span>
                                  </div>
                                  <p className="text-white/40 text-[10.5px] mt-0.5 truncate">
                                    {mod.blurb}
                                  </p>
                                </div>

                                <button
                                  disabled={savingModules}
                                  onClick={() => handleToggleUserModule(mod.id, isDisabled)}
                                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                    isEnabled ? "bg-emerald-500" : "bg-white/20"
                                  }`}
                                >
                                  <span
                                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                      isEnabled ? "translate-x-5" : "translate-x-0"
                                    }`}
                                  />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {customerSubTab === "audit" && (
                      <div className="space-y-4 text-xs">
                        <h4 className="text-sm font-bold text-white mb-2">
                          Customer Audit Log Trajectory
                        </h4>
                        {(customerDetails?.audit || []).length === 0 ? (
                          <div className="p-6 rounded-2xl bg-white/5 text-center text-white/40">
                            No audit events recorded for this user.
                          </div>
                        ) : (
                          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                            {(customerDetails?.audit || []).map((a: any) => (
                              <div
                                key={a.id || a.created_at}
                                className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between text-[11px]"
                              >
                                <div>
                                  <span className="font-bold text-emerald-400 font-mono">
                                    {a.event_type}
                                  </span>
                                  <span className="text-white/50 ml-3">
                                    {JSON.stringify(a.details)}
                                  </span>
                                </div>
                                <span className="text-[10px] text-white/40 font-mono">
                                  {new Date(a.created_at).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            </A11yDialog>
          )}
        </AnimatePresence>

        {/* ───────────────────────────────────────────────────────────── CREATE CUSTOMER MODAL */}
        <AnimatePresence>
          {showCreateModal && (
            <A11yDialog
              onClose={() => setShowCreateModal(false)}
              label="Create customer workspace"
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
            >
              <motion.form
                onSubmit={handleCreateCustomer}
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="relative w-full max-w-lg rounded-3xl border border-white/10 bg-[#0f0f11] p-8 shadow-2xl space-y-6 text-white text-left"
              >
                <div>
                  <h3 className="text-xl font-bold font-display text-white">
                    Create Customer Workspace
                  </h3>
                  <p className="text-xs text-white/50 mt-1">
                    Manually register a user account, organization workspace, and set up their
                    active plan subscription.
                  </p>
                </div>

                <div className="space-y-4">
                  {/* Full Name */}
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-white/60 uppercase tracking-wider">
                      Owner Full Name
                    </span>
                    <input
                      type="text"
                      required
                      value={createFullName}
                      onChange={(e) => setCreateFullName(e.target.value)}
                      placeholder="e.g. Riyaz K"
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#4A5BE0]/50"
                    />
                  </label>

                  {/* Email & Password */}
                  <div className="grid grid-cols-2 gap-4">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold text-white/60 uppercase tracking-wider">
                        Email Address
                      </span>
                      <input
                        type="email"
                        required
                        value={createEmail}
                        onChange={(e) => setCreateEmail(e.target.value)}
                        placeholder="e.g. riyaz@gg.co"
                        className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#4A5BE0]/50"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold text-white/60 uppercase tracking-wider">
                        Temporary Password
                      </span>
                      <input
                        type="text"
                        required
                        value={createPassword}
                        onChange={(e) => setCreatePassword(e.target.value)}
                        placeholder="Min 8 chars"
                        className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#4A5BE0]/50"
                      />
                    </label>
                  </div>

                  {/* Studio Name */}
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-white/60 uppercase tracking-wider">
                      Business Name
                    </span>
                    <input
                      type="text"
                      required
                      value={createStudioName}
                      onChange={(e) => setCreateStudioName(e.target.value)}
                      placeholder="e.g. Riyaz Studios"
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#4A5BE0]/50"
                    />
                  </label>

                  {/* Select Plan & Status */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <span className="text-[11px] font-bold text-white/60 uppercase tracking-wider block mb-1.5">
                        Workspace Plan
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setCreatePlan("creator")}
                          className={`flex-1 rounded-xl py-2.5 text-xs font-bold border transition ${
                            createPlan === "creator"
                              ? "border-[#4A5BE0] bg-[#4A5BE0]/10 text-white"
                              : "border-white/10 bg-white/5 text-white/50 hover:bg-white/10"
                          }`}
                        >
                          Creator
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreatePlan("studio")}
                          className={`flex-1 rounded-xl py-2.5 text-xs font-bold border transition ${
                            createPlan === "studio"
                              ? "border-[#7F45DA] bg-[#7F45DA]/10 text-white"
                              : "border-white/10 bg-white/5 text-white/50 hover:bg-white/10"
                          }`}
                        >
                          Studio
                        </button>
                      </div>
                    </div>

                    <div>
                      <span className="text-[11px] font-bold text-white/60 uppercase tracking-wider block mb-1.5">
                        Billing Status
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setCreateIsPaid(true)}
                          className={`flex-1 rounded-xl py-2.5 text-xs font-bold border transition ${
                            createIsPaid
                              ? "border-emerald-500 bg-emerald-500/10 text-white"
                              : "border-white/10 bg-white/5 text-white/50 hover:bg-white/10"
                          }`}
                        >
                          Paid Active
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreateIsPaid(false)}
                          className={`flex-1 rounded-xl py-2.5 text-xs font-bold border transition ${
                            !createIsPaid
                              ? "border-amber-500 bg-amber-500/10 text-white"
                              : "border-white/10 bg-white/5 text-white/50 hover:bg-white/10"
                          }`}
                        >
                          Free Trial
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex gap-3 pt-4 border-t border-white/5">
                  <Btn onClick={() => setShowCreateModal(false)} className="flex-1 py-3 text-xs">
                    Cancel
                  </Btn>
                  <button
                    type="submit"
                    disabled={creatingCustomer}
                    className="flex-1 rounded-xl bg-white hover:bg-white/90 text-black py-3 text-xs font-bold disabled:opacity-60 transition flex items-center justify-center gap-1.5"
                  >
                    {creatingCustomer ? "Creating..." : "Create Account"}
                  </button>
                </div>
              </motion.form>
            </A11yDialog>
          )}
        </AnimatePresence>

        {/* ───────────────────────────────────────────────────────────── IMPERSONATION MODAL */}
        <AnimatePresence>
          {impersonateModal.open && (
            <A11yDialog
              onClose={() => setImpersonateModal({ open: false, user: null })}
              label="Impersonate user"
              className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="w-full max-w-md bg-[#0f0f11] border border-amber-500/40 rounded-3xl p-6 text-white space-y-4 shadow-2xl"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-2xl bg-amber-500/20 flex items-center justify-center text-amber-400">
                    <UserCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">Impersonate User</h3>
                    <p className="text-xs text-amber-300">{impersonateModal.user?.email}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs text-white/60 font-semibold">
                    Reason Required (Mandatory for Audit Logs)
                  </label>
                  <textarea
                    rows={3}
                    aria-label="Reason for impersonating (saved to the audit log)"
                    placeholder="Enter reason for impersonating this user..."
                    value={impersonateReason}
                    onChange={(e) => setImpersonateReason(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <Btn onClick={() => setImpersonateModal({ open: false, user: null })}>Cancel</Btn>
                  <Btn variant="amber" onClick={handleStartImpersonate}>
                    Confirm & Impersonate
                  </Btn>
                </div>
              </motion.div>
            </A11yDialog>
          )}
        </AnimatePresence>

        {/* ───────────────────────────────────────────────────────────── GRANT PURCHASE MODAL */}
        <AnimatePresence>
          {purchaseModal.open && (
            <A11yDialog
              onClose={() => setPurchaseModal({ open: false, user: null })}
              label="Grant purchase"
              className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="w-full max-w-lg bg-[#0f0f11] border border-purple-500/40 rounded-3xl p-6 text-white space-y-4 shadow-2xl"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-2xl bg-purple-500/20 flex items-center justify-center text-purple-400">
                    <CreditCard className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">Grant Manual Purchase</h3>
                    <p className="text-xs text-purple-300">Customer: {purchaseModal.user?.email}</p>
                  </div>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="text-white/60 font-semibold block mb-1">Item to Grant</label>
                    <select
                      value={grantItem}
                      onChange={(e) => {
                        const item = e.target.value as PurchaseItem;
                        setGrantItem(item);
                        const match = PURCHASE_ITEMS.find((p) => p.name === item);
                        if (match) setGrantAmount(match.price);
                      }}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                    >
                      {PURCHASE_ITEMS.map((p) => (
                        <option key={p.name} value={p.name} className="bg-black text-white">
                          {p.name} — ₹{p.price}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-white/60 font-semibold block mb-1">Payment Method</label>
                    <select
                      value={grantMethod}
                      onChange={(e) => setGrantMethod(e.target.value as PaymentMethod)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m} className="bg-black text-white">
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-white/60 font-semibold block mb-1">
                      Reference Number / Txn ID
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. UPI/8492049102 or CHEQUE-0012"
                      value={grantRef}
                      onChange={(e) => setGrantRef(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-white/60 font-semibold block mb-1">
                      Reason (Mandatory)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Reason for granting purchase..."
                      value={grantReason}
                      onChange={(e) => setGrantReason(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <Btn onClick={() => setPurchaseModal({ open: false, user: null })}>Cancel</Btn>
                  <Btn variant="primary" onClick={handleGrantPurchase}>
                    Execute Purchase Grant
                  </Btn>
                </div>
              </motion.div>
            </A11yDialog>
          )}
        </AnimatePresence>

        {/* ───────────────────────────────────────────────────────────── SUBSCRIPTION ACTION MODAL */}
        <AnimatePresence>
          {subModal.open && (
            <A11yDialog
              onClose={() => setSubModal({ open: false, user: null })}
              label="Change subscription"
              className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="w-full max-w-md bg-[#0f0f11] border border-emerald-500/40 rounded-3xl p-6 text-white space-y-4 shadow-2xl"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-2xl bg-emerald-500/20 flex items-center justify-center text-emerald-400">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">Subscription Management</h3>
                    <p className="text-xs text-emerald-300">Customer: {subModal.user?.email}</p>
                  </div>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="text-white/60 font-semibold block mb-1">Action</label>
                    <select
                      value={subAction}
                      onChange={(e) => setSubAction(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                    >
                      <option value="upgrade" className="bg-black">
                        Upgrade Plan
                      </option>
                      <option value="downgrade" className="bg-black">
                        Downgrade Plan
                      </option>
                      <option value="pause" className="bg-black">
                        Pause Subscription
                      </option>
                      <option value="resume" className="bg-black">
                        Resume Subscription
                      </option>
                      <option value="extend" className="bg-black">
                        Extend Plan Validity
                      </option>
                      <option value="grant_trial" className="bg-black">
                        Grant Free Trial
                      </option>
                    </select>
                  </div>

                  {subAction !== "extend" && (
                    <div>
                      <label className="text-white/60 font-semibold block mb-1">Target Plan</label>
                      <select
                        value={subTargetPlan}
                        onChange={(e) => setSubTargetPlan(e.target.value as SubscriptionPlan)}
                        className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                      >
                        {SUBSCRIPTION_PLANS.map((p) => (
                          <option key={p} value={p} className="bg-black">
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {subAction === "extend" && (
                    <div>
                      <label className="text-white/60 font-semibold block mb-1">
                        Extend By (Days)
                      </label>
                      <select
                        value={subExtendDays}
                        onChange={(e) => setSubExtendDays(Number(e.target.value))}
                        className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                      >
                        <option value={7} className="bg-black">
                          7 Days
                        </option>
                        <option value={15} className="bg-black">
                          15 Days
                        </option>
                        <option value={30} className="bg-black">
                          30 Days
                        </option>
                        <option value={90} className="bg-black">
                          90 Days
                        </option>
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="text-white/60 font-semibold block mb-1">
                      Reason (Mandatory)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Enter audit reason..."
                      value={subReason}
                      onChange={(e) => setSubReason(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <Btn onClick={() => setSubModal({ open: false, user: null })}>Cancel</Btn>
                  <Btn variant="primary" onClick={handleSubscriptionAction}>
                    Confirm Subscription Change
                  </Btn>
                </div>
              </motion.div>
            </A11yDialog>
          )}
        </AnimatePresence>

        {/* ── GRANT INVITATION ACCESS MODAL ── */}
        <AnimatePresence>
          {grantInviteModal.open && grantInviteModal.acc && (
            <A11yDialog
              onClose={() => setGrantInviteModal({ open: false, acc: null })}
              label="Grant invitation access"
              className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="w-full max-w-md bg-[#0f0f11] border border-rose-500/40 rounded-3xl p-6 text-white space-y-4 shadow-2xl"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-2xl bg-rose-500/20 flex items-center justify-center text-rose-400">
                    <Heart className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">Grant Invitation Access</h3>
                    <p className="text-xs text-rose-300">
                      Client:{" "}
                      {coupleLabel(
                        grantInviteModal.acc.bride_name,
                        grantInviteModal.acc.groom_name,
                      )}{" "}
                      ({grantInviteModal.acc.profiles?.email})
                    </p>
                  </div>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="text-white/60 font-semibold block mb-1">
                      Invitation Plan
                    </label>
                    <select
                      value={inviteGrantPlan}
                      onChange={(e) => setInviteGrantPlan(e.target.value as any)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                    >
                      <option value="STANDARD" className="bg-black">
                        Starter (₹499)
                      </option>
                      <option value="PREMIUM" className="bg-black">
                        Premium (₹899)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="text-white/60 font-semibold block mb-1">Payment Status</label>
                    <select
                      value={inviteGrantPayStatus}
                      onChange={(e) => setInviteGrantPayStatus(e.target.value as any)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                    >
                      <option value="paid" className="bg-black">
                        Paid (Unlock Features & Website)
                      </option>
                      <option value="pending" className="bg-black">
                        Pending (Unpaid)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="text-white/60 font-semibold block mb-1">Website Status</label>
                    <select
                      value={inviteGrantStatus}
                      onChange={(e) => setInviteGrantStatus(e.target.value as any)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                    >
                      <option value="published" className="bg-black">
                        Published (Live to public)
                      </option>
                      <option value="draft" className="bg-black">
                        Draft
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="text-white/60 font-semibold block mb-1">Payment Method</label>
                    <select
                      value={inviteGrantMethod}
                      onChange={(e) => setInviteGrantMethod(e.target.value as any)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m} className="bg-black">
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-white/60 font-semibold block mb-1">
                      Audit Notes / Ref
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Received via UPI ryzion@upi"
                      value={inviteGrantNotes}
                      onChange={(e) => setInviteGrantNotes(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <Btn onClick={() => setGrantInviteModal({ open: false, acc: null })}>Cancel</Btn>
                  <Btn variant="primary" onClick={handleGrantInvitationAccess}>
                    Confirm Grant & Save
                  </Btn>
                </div>
              </motion.div>
            </A11yDialog>
          )}
        </AnimatePresence>

        {/* ── CREATE INVITATION USER MODAL ── */}
        <AnimatePresence>
          {showCreateInviteUserModal && (
            <A11yDialog
              onClose={() => setShowCreateInviteUserModal(false)}
              label="Create invitation user"
              className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="w-full max-w-lg bg-[#0f0f11] border border-rose-500/40 rounded-3xl p-6 text-white space-y-4 shadow-2xl overflow-y-auto max-h-[90vh]"
              >
                <div className="flex items-center gap-3 border-b border-white/10 pb-3">
                  <div className="h-10 w-10 rounded-2xl bg-rose-500/20 flex items-center justify-center text-rose-400">
                    <UserPlus className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">Create Offline Invitation User</h3>
                    <p className="text-xs text-white/50">
                      Register a client manually without requiring online signup or Google auth.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleCreateInvitationUser} className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-white/60 font-semibold block mb-1">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="client@gmail.com"
                        value={cInvEmail}
                        onChange={(e) => setCInvEmail(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-white/60 font-semibold block mb-1">Password *</label>
                      <input
                        type="password"
                        required
                        placeholder="Min 8 characters"
                        value={cInvPassword}
                        onChange={(e) => setCInvPassword(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-white/60 font-semibold block mb-1">Bride Name *</label>
                      <input
                        type="text"
                        required
                        placeholder="Charani"
                        value={cInvBride}
                        onChange={(e) => setCInvBride(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-white/60 font-semibold block mb-1">Groom Name</label>
                      <input
                        type="text"
                        placeholder="Saran"
                        value={cInvGroom}
                        onChange={(e) => setCInvGroom(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-white/60 font-semibold block mb-1">Event Date</label>
                      <input
                        type="date"
                        value={cInvDate}
                        onChange={(e) => setCInvDate(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-white/60 font-semibold block mb-1">Plan Tier</label>
                      <select
                        value={cInvPlan}
                        onChange={(e) => setCInvPlan(e.target.value as any)}
                        className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                      >
                        <option value="STANDARD" className="bg-black">
                          Starter (₹499)
                        </option>
                        <option value="PREMIUM" className="bg-black">
                          Premium (₹899)
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-white/60 font-semibold block mb-1">
                        Payment Status
                      </label>
                      <select
                        value={cInvPayStatus}
                        onChange={(e) => setCInvPayStatus(e.target.value as any)}
                        className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                      >
                        <option value="paid" className="bg-black">
                          Paid (Active & Unlocked)
                        </option>
                        <option value="pending" className="bg-black">
                          Pending
                        </option>
                      </select>
                    </div>
                    <div>
                      <label className="text-white/60 font-semibold block mb-1">
                        Website Status
                      </label>
                      <select
                        value={cInvStatus}
                        onChange={(e) => setCInvStatus(e.target.value as any)}
                        className="w-full rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-white focus:outline-none"
                      >
                        <option value="published" className="bg-black">
                          Published
                        </option>
                        <option value="draft" className="bg-black">
                          Draft
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/10">
                    <Btn onClick={() => setShowCreateInviteUserModal(false)}>Cancel</Btn>
                    <Btn type="submit" variant="primary" disabled={creatingInviteUser}>
                      {creatingInviteUser ? (
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        "Create & Save User"
                      )}
                    </Btn>
                  </div>
                </form>
              </motion.div>
            </A11yDialog>
          )}
        </AnimatePresence>
      </div>
    </Layout>
  );
}
