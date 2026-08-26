import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { getPermissionsForPlan, type UserPermissions } from "@/lib/permissions";
import {
  LayoutDashboard,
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
  Mail,
  Store,
  UserCog,
  HardDrive,
  Shield,
  FileText,
  Receipt,
  Heart,
  Building2,
  Camera,
  Palette,
  Rocket,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

/* ============================================================
   RYZION OS MODULE REGISTRY — Phase 2 (Wedding OS runtime gate)
   ------------------------------------------------------------
   Single source of truth for workspace navigation. Every module
   declares:
     - which roles can see it
     - which business types it applies to
     - whether it is core (always on) or toggleable
   Toggles persist per-user in localStorage under `ryzion.modules.v1`.
   ============================================================ */

export type Role =
  | "superadmin"
  | "admin"
  | "owner"
  | "manager"
  | "staff"
  | "photographer"
  | "editor"
  | "client"
  | "vendor";

export type BusinessType =
  | "photography"
  | "planner"
  | "event_company"
  | "videography"
  | "decor"
  | "makeup"
  | "rental"
  | "venue"
  | "corporate"
  | "custom"
  | "invitation"
  | "catering";

export const BUSINESS_TYPES: {
  id: BusinessType;
  label: string;
  icon: ComponentType<{ className?: string }>;
}[] = [
  { id: "photography", label: "Photography Studio", icon: Camera },
  { id: "planner", label: "Wedding Planner", icon: Heart },
  { id: "event_company", label: "Event Management Company", icon: Briefcase },
  { id: "videography", label: "Videography Studio", icon: ImageIcon },
  { id: "decor", label: "Decorator & Designer", icon: Palette },
  { id: "makeup", label: "Makeup Studio", icon: Sparkles },
  { id: "rental", label: "Equipment Rental", icon: Store },
  { id: "venue", label: "Venue & Resort", icon: Building2 },
  { id: "corporate", label: "Corporate Events", icon: Globe },
  { id: "custom", label: "Custom Business", icon: Rocket },
];

export type ModuleSection =
  | "Overview"
  | "Sales & Clients"
  | "Operations"
  | "Creative"
  | "Finance"
  | "Team"
  | "Growth"
  | "Platform";

export type ModuleDef = {
  id: string;
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  section: ModuleSection;
  roles: Role[];
  businessTypes?: BusinessType[]; // omit → all types
  core?: boolean; // core cannot be disabled
  badge?: string;
};

export const MODULES: ModuleDef[] = [
  // Overview
  {
    id: "dashboard",
    label: "Dashboard",
    href: "/app",
    icon: LayoutDashboard,
    section: "Overview",
    roles: ["admin", "owner", "manager", "staff", "photographer", "editor"],
    core: true,
  },

  // Sales & Clients
  {
    id: "crm",
    label: "CRM",
    href: "/app/crm",
    icon: Users,
    section: "Sales & Clients",
    roles: ["admin", "owner", "manager", "staff"],
  },
  {
    id: "proposals",
    label: "Proposals",
    href: "/app/proposals",
    icon: FileText,
    section: "Sales & Clients",
    roles: ["admin", "owner", "manager", "staff"],
  },
  {
    id: "clients",
    label: "Clients",
    href: "/app/client-portal",
    icon: Heart,
    section: "Sales & Clients",
    roles: ["client", "admin", "owner", "manager"],
  },
  {
    id: "marketplace",
    label: "Vendor Marketplace",
    href: "/app/marketplace",
    icon: Store,
    section: "Sales & Clients",
    roles: ["admin", "owner", "manager"],
    businessTypes: ["planner", "event_company", "corporate", "venue", "decor"],
  },
  {
    id: "vendors",
    label: "Vendor Portal",
    href: "/app/vendor",
    icon: Building2,
    section: "Sales & Clients",
    roles: ["vendor"],
    businessTypes: ["rental", "decor", "makeup", "venue"],
  },

  // Operations
  {
    id: "projects",
    label: "Projects",
    href: "/app/projects",
    icon: Briefcase,
    section: "Operations",
    roles: ["admin", "owner", "manager", "staff", "photographer", "editor"],
  },
  {
    id: "calendar",
    label: "Calendar",
    href: "/app/calendar",
    icon: Calendar,
    section: "Operations",
    roles: ["admin", "owner", "manager", "staff", "photographer"],
  },
  {
    id: "tasks",
    label: "Tasks",
    href: "/app/tasks",
    icon: CheckSquare,
    section: "Operations",
    roles: ["admin", "owner", "manager", "staff", "photographer", "editor"],
  },
  {
    id: "guests",
    label: "Guest Portal",
    href: "/app/guest",
    icon: Mail,
    section: "Operations",
    roles: ["client", "admin", "owner", "manager"],
    businessTypes: ["planner", "invitation", "venue"],
  },

  // Creative
  {
    id: "gallery",
    label: "Gallery",
    href: "/app/gallery",
    icon: ImageIcon,
    section: "Creative",
    roles: ["admin", "owner", "manager", "photographer", "editor", "client"],
    businessTypes: ["photography", "videography", "planner"],
  },
  // "Website Builder" module removed (2026-08-24) — dropped from the product.
  //
  // "Portfolio Site" is ON HOLD until after the production launch. The code is intact — the
  // /app/portfolio editor, the public /p/:slug + subdomain render, portfolio.functions.ts and the
  // portfolio_sites table — it's only unlinked from the nav so it isn't live yet. To bring it back
  // (as a cross-vertical add-on, not studio-only), restore this entry and widen businessTypes:
  // {
  //   id: "portfolio",
  //   label: "Portfolio Site",
  //   href: "/app/portfolio",
  //   icon: LayoutTemplate,
  //   section: "Creative",
  //   roles: ["admin", "owner", "manager"],
  //   businessTypes: ["photography", "videography", "planner", "decor", "makeup"],
  // },
  {
    id: "invitation",
    label: "Invitation Builder",
    href: "/app/invites",
    icon: Palette,
    section: "Creative",
    roles: ["admin", "owner", "manager", "client"],
    businessTypes: ["invitation", "planner"],
  },
  {
    id: "ai",
    label: "AI Copilot",
    href: "/app/ai",
    icon: Sparkles,
    section: "Creative",
    roles: ["admin", "owner", "manager", "staff", "photographer", "editor"],
    badge: "New",
  },

  // Finance
  {
    id: "finance",
    label: "Finance & Invoices",
    href: "/app/finance",
    icon: Wallet,
    section: "Finance",
    roles: ["admin", "owner", "manager"],
  },

  // Team
  {
    id: "team",
    label: "Team",
    href: "/app/team",
    icon: UserCog,
    section: "Team",
    roles: ["admin", "owner", "manager"],
  },

  // Growth
  {
    id: "analytics",
    label: "Analytics",
    href: "/app/analytics",
    icon: BarChart3,
    section: "Growth",
    roles: ["admin", "owner", "manager", "superadmin"],
  },
  {
    id: "storage",
    label: "Storage",
    href: "/app/storage",
    icon: HardDrive,
    section: "Growth",
    roles: ["admin", "owner", "superadmin"],
  },

  // Platform
  {
    id: "admin",
    label: "Platform Administration",
    href: "/app/admin",
    icon: Shield,
    section: "Platform",
    roles: ["superadmin"],
    core: true,
  },
  {
    id: "settings",
    label: "Settings",
    href: "/app/settings",
    icon: Settings,
    section: "Platform",
    roles: [
      "superadmin",
      "admin",
      "owner",
      "manager",
      "staff",
      "photographer",
      "editor",
      "client",
      "vendor",
    ],
    core: true,
  },
];

export const SECTION_ORDER: ModuleSection[] = [
  "Overview",
  "Sales & Clients",
  "Operations",
  "Creative",
  "Finance",
  "Team",
  "Growth",
  "Platform",
];

/* ---------- Context ---------- */

type RegistryCtx = {
  role: Role | null;
  businessType: BusinessType;
  setBusinessType: (b: BusinessType) => void;
  disabled: Set<string>;
  toggleModule: (id: string) => void;
  isEnabled: (id: string) => boolean;
  /** Everything this workspace is entitled to — role, business type and plan — whether
   *  or not the user has since switched it off. This is the set the "Manage modules"
   *  drawer must offer: `visibleModules` has already had the switched-off ones removed,
   *  and MODULES is the whole catalogue including tiers they have not bought. */
  availableModules: ModuleDef[];
  visibleModules: ModuleDef[];
  grouped: { section: ModuleSection; items: ModuleDef[] }[];
};

/**
 * Which capability in the plan matrix each module needs.
 *
 * Lives at module scope, not inside the resolver, because two places have to agree on it:
 * the sidebar, and the route gate in shell.tsx that shows "Feature Locked". A module
 * missing from this map is on every plan.
 */
export const MODULE_CAPABILITIES: Record<string, keyof UserPermissions> = {
  crm: "canUseCRM",
  proposals: "canUseCRM",
  builder: "canUseWebsiteBuilder",
  "website-builder": "canUseWebsiteBuilder",
  invites: "canUseInvitations",
  invitation: "canUseInvitations",
  rsvp: "canUseInvitations",
  guests: "canUseInvitations",
  gallery: "canUseGallery",
  clients: "canUseClientPortal",
  "client-portal": "canUseClientPortal",
  "staff-portal": "canUseStaffPortal",
  team: "canUseStaffPortal",
  finance: "canUseFinance",
  payroll: "canUsePayroll",
  hr: "canUsePayroll",
  attendance: "canUseAttendance",
  automation: "canUseAutomation",
  ai: "canUseAI",
};

/**
 * Everything a workspace is entitled to: role, business type and plan.
 *
 * Entitlement, deliberately separate from preference. These are two different questions —
 * "may this workspace have the module at all" and "has the user switched it off" — and
 * answering them in one pass is what left the Manage-modules drawer offering CRM,
 * Proposals, Vendor Marketplace and Guest Portal to a Creator workspace that cannot open
 * any of them: the drawer had to start from a list with the switched-off ones still in it,
 * so it went back to the raw MODULES catalogue and lost the plan filter on the way.
 *
 * Pure, so the plan boundaries are unit-testable without rendering the shell.
 */
export function resolveAvailableModules(
  role: Role | null | undefined,
  businessType: BusinessType,
  plan: string | null | undefined,
): ModuleDef[] {
  if (!role) return [];
  const permissions = getPermissionsForPlan(plan || "FREE");

  return MODULES.filter((m) => {
    if (!m.roles.includes(role)) return false;
    if (m.businessTypes && !m.businessTypes.includes(businessType)) return false;

    const cap = MODULE_CAPABILITIES[m.id];
    if (cap && !permissions[cap]) return false;

    return true;
  });
}

const Ctx = createContext<RegistryCtx | null>(null);
const STORAGE = "ryzion.modules.v1";

type Persist = { businessType: BusinessType; disabled: string[] };

function loadPersist(): Persist {
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE) : null;
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return { businessType: "photography", disabled: [] };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ModuleRegistryProvider({ children, user }: { children: ReactNode; user: any }) {
  const [businessType, setBTState] = useState<BusinessType>("photography");
  const [disabled, setDisabled] = useState<Set<string>>(new Set());

  // Hydrate persisted prefs.
  useEffect(() => {
    const p = loadPersist();
    setBTState(p.businessType);
    setDisabled(new Set(p.disabled));
  }, []);

  // Synchronize state with user details loaded from the session
  useEffect(() => {
    if (user) {
      const ct = user.company_type as BusinessType | undefined;
      if (ct) setBTState(ct);
      if (Array.isArray(user.disabled_modules)) {
        setDisabled(new Set(user.disabled_modules));
      }
    }
  }, [user]);

  // Event-driven live refresh without page reload
  useEffect(() => {
    const handleModulesUpdated = (e: any) => {
      if (e?.detail?.disabledModules && Array.isArray(e.detail.disabledModules)) {
        setDisabled(new Set(e.detail.disabledModules));
      }
    };
    window.addEventListener("ryzion:modules_updated", handleModulesUpdated);
    return () => window.removeEventListener("ryzion:modules_updated", handleModulesUpdated);
  }, []);

  const role = user?.role ?? null;

  const persist = useCallback((bt: BusinessType, dis: Set<string>) => {
    try {
      window.localStorage.setItem(
        STORAGE,
        JSON.stringify({ businessType: bt, disabled: [...dis] }),
      );
    } catch {
      /* ignore */
    }
  }, []);

  const setBusinessType = useCallback(
    (b: BusinessType) => {
      setBTState(b);
      persist(b, disabled);
    },
    [disabled, persist],
  );

  const toggleModule = useCallback(
    (id: string) => {
      setDisabled((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        persist(businessType, next);
        return next;
      });
    },
    [businessType, persist],
  );

  const isEnabled = useCallback((id: string) => !disabled.has(id), [disabled]);

  const availableModules = useMemo(
    () => resolveAvailableModules(role, businessType, user?.plan),
    [role, businessType, user?.plan],
  );

  const visibleModules = useMemo(
    () => availableModules.filter((m) => m.core || !disabled.has(m.id)),
    [availableModules, disabled],
  );

  const grouped = useMemo(() => {
    const bySection = new Map<ModuleSection, ModuleDef[]>();
    visibleModules.forEach((m) => {
      const list = bySection.get(m.section) ?? [];
      list.push(m);
      bySection.set(m.section, list);
    });
    return SECTION_ORDER.filter((s) => bySection.has(s)).map((section) => ({
      section,
      items: bySection.get(section)!,
    }));
  }, [visibleModules]);

  return (
    <Ctx.Provider
      value={{
        role,
        businessType,
        setBusinessType,
        disabled,
        toggleModule,
        isEnabled,
        availableModules,
        visibleModules,
        grouped,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useModuleRegistry() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useModuleRegistry must be used inside <ModuleRegistryProvider>");
  return ctx;
}
