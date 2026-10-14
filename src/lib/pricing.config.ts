/**
 * Ryzion Pricing Configuration Source of Truth
 */

export interface PersonalPlanConfig {
  id: "starter" | "premium";
  dbKey: "STANDARD" | "PREMIUM";
  name: string;
  price: number;
  type: "one-time";
  bestFor: string;
  description: string;
  features: string[];
  storageGb: number;
  cta: string;
  highlighted?: boolean;
}

export interface BusinessPlanConfig {
  id: "creator" | "studio" | "growth" | "enterprise";
  dbKey: "CREATOR" | "STUDIO" | "GROWTH" | "ENTERPRISE";
  name: string;
  priceMonthly: number; // -1 for custom/enterprise
  regularPriceMonthly?: number;
  type: "subscription";
  description: string;
  limits: {
    orgs: string;
    team: string;
    clients: string;
    events: string;
    teamLimit: number;
    eventsLimit: number;
  };
  features: string[];
  storageDesc: string;
  storageGb: number;
  cta: string;
  highlighted?: boolean;
}

export interface StorageTierConfig {
  id: string;
  size: string;
  sizeGb: number;
  priceMonthly: number;
}

export interface AddonConfig {
  id: string;
  name: string;
  priceMonthly?: number;
  priceYearly?: number;
  isUsageBased?: boolean;
  type: "monthly" | "yearly" | "usage";
  displayPrice: string;
}

export const PERSONAL_PLANS: PersonalPlanConfig[] = [
  {
    id: "starter",
    dbKey: "STANDARD",
    name: "Invitation",
    price: 499,
    type: "one-time",
    bestFor: "Single Event",
    description: "Perfect for creating a digital invitation website for a single event.",
    storageGb: 0,
    cta: "Create Invitation",
    features: [
      "1 Event Invitation Website",
      "Single Invitation Website (Bride OR Groom)",
      "Basic Theme Preset",
      "Digital RSVP Collection",
    ],
  },
  {
    id: "premium",
    dbKey: "PREMIUM",
    name: "Invitation Pro",
    price: 899,
    type: "one-time",
    bestFor: "Recommended",
    description: "Perfect for premium weddings requiring separate invitation websites.",
    storageGb: 0,
    cta: "Go Premium",
    highlighted: true,
    features: [
      "Everything in Invitation",
      "Access to Premium Templates",
      "Separate Bride Website",
      "Separate Groom Website",
      "Separate URLs (bride.yourdomain, groom.yourdomain)",
      "Unlimited Website Editing",
      "Priority Customer Support",
    ],
  },
];

export const BUSINESS_PLANS: BusinessPlanConfig[] = [
  {
    id: "creator",
    dbKey: "CREATOR",
    name: "Creator",
    priceMonthly: 1098,
    type: "subscription",
    description: "Perfect for Freelancers and Solo Event Planners.",
    limits: {
      orgs: "1 Organization",
      team: "1 Team Member (Admin)",
      clients: "100 Clients",
      events: "25 Active Events",
      teamLimit: 1,
      eventsLimit: 25,
    },
    storageDesc: "100 GB Included",
    storageGb: 100,
    cta: "Start Creator",
    features: [
      "1 Organization Workspace",
      "1 Team Seat (Admin only)",
      "Up to 100 Clients",
      "Up to 25 Active Events",
      "Universal Calendar",
      "Task Management",
      "Invoice Management",
      "Standard Email Support",
    ],
  },
  {
    id: "studio",
    dbKey: "STUDIO",
    name: "Studio",
    priceMonthly: 1798,
    type: "subscription",
    description: "The suite for active planning and photography studios.",
    limits: {
      orgs: "1 Organization",
      team: "10 Team Members",
      clients: "Unlimited Clients",
      events: "Unlimited Events",
      teamLimit: 10,
      eventsLimit: 99999,
    },
    storageDesc: "250 GB Included",
    storageGb: 250,
    cta: "Start Studio",
    highlighted: true,
    features: [
      "Everything in Creator",
      "Up to 10 Team Seats",
      "Unlimited Clients & Events",
      "Client CRM",
      "Client Gallery Delivery",
      "Interactive Client Portal",
      "Staff Portal, Roles & Permissions",
      "Finance Dashboard & Reports",
      "Priority Email Support",
    ],
  },
  {
    id: "growth",
    dbKey: "GROWTH",
    name: "Growth",
    priceMonthly: 2499,
    type: "subscription",
    description: "Comprehensive payroll and workflow automation tools for scaling agencies.",
    limits: {
      orgs: "1 Organization",
      team: "30 Team Members",
      clients: "Unlimited Clients",
      events: "Unlimited Events",
      teamLimit: 30,
      eventsLimit: 99999,
    },
    storageDesc: "500 GB Included",
    storageGb: 500,
    cta: "Start Growth",
    features: [
      "Everything in Studio",
      "Up to 30 Team Seats",
      "Studio Payroll & Compensation",
      "Staff Attendance & HR Tracker",
      "Leave & Document Management",
      "Advanced Workflow Automation",
      "Developer API & Webhooks Access",
      "WhatsApp & SMS Campaign Integrations",
      "Advanced Analytics & Custom Reports",
      "Priority Customer Support",
    ],
  },
  {
    id: "enterprise",
    dbKey: "ENTERPRISE",
    name: "Enterprise",
    priceMonthly: -1,
    type: "subscription",
    description: "Custom capabilities for high-volume groups and networks.",
    limits: {
      orgs: "Unlimited Organizations",
      team: "Unlimited Team Seats",
      clients: "Unlimited Clients",
      events: "Unlimited Events",
      teamLimit: 99999,
      eventsLimit: 99999,
    },
    storageDesc: "Unlimited Storage (Custom)",
    storageGb: 99999,
    cta: "Contact Sales",
    features: [
      "Everything in Growth",
      "Unlimited Organizations & Users",
      "White Label & Custom Branding",
      "SSO & Directory Integration",
      "Dedicated Infrastructure & SLAs",
      "Dedicated Account Manager",
      "Staff Training & Workshops",
      "Unlimited Custom Storage",
      "Custom Third-party Integrations",
    ],
  },
];

export const STORAGE_TIERS: StorageTierConfig[] = [
  { id: "100gb", size: "100 GB", sizeGb: 100, priceMonthly: 199 },
  { id: "250gb", size: "250 GB", sizeGb: 250, priceMonthly: 399 },
  { id: "500gb", size: "500 GB", sizeGb: 500, priceMonthly: 799 },
  { id: "1tb", size: "1 TB", sizeGb: 1000, priceMonthly: 1500 },
  { id: "2tb", size: "2 TB", sizeGb: 2000, priceMonthly: 2800 },
  { id: "5tb", size: "5 TB", sizeGb: 5000, priceMonthly: -1 },
];

/**
 * Included storage per business plan, in GB. The authoritative source is the DB
 * (`plans.storage_included_gb`, admin-editable); this is the fallback used at provisioning
 * when a plan row is missing, and the static value the pricing-page fallback renders. Keep in
 * sync with the migration that seeds the plans table.
 */
export const INCLUDED_STORAGE_GB: Record<string, number> = {
  creator: 100,
  studio: 250,
  growth: 500,
  enterprise: 99999,
};

/**
 * Standard annual discount on storage add-ons: 20% off twelve months, the same rate plans use
 * and the rate the pricing page displays (so yearly 1 TB reads ₹1,200/mo = ₹14,400/yr). Storage
 * previously hardcoded 25% (0.75) — the founder-only rate — in several places, which under-
 * charged everyone and disagreed with the ₹1,200/mo the pricing page shows. One constant now,
 * so display and charge cannot drift apart again.
 */
export const STORAGE_ANNUAL_MULTIPLIER = 0.8;

/** The per-month price of a storage tier for a billing cycle (yearly applies the annual
 *  discount). This is the number shown on the pricing page and the signup label. */
export function storageMonthlyShown(priceMonthly: number, billing: "monthly" | "yearly"): number {
  return billing === "yearly" ? Math.round(priceMonthly * STORAGE_ANNUAL_MULTIPLIER) : priceMonthly;
}

/**
 * The amount actually charged for a storage add-on on a billing cycle. Defined as exactly twelve
 * times the per-month rate shown (storageMonthlyShown), so the displayed /mo and the yearly
 * charge can never disagree by rounding — and it matches how the pricing page totals the year.
 */
export function storageChargePrice(priceMonthly: number, billing: "monthly" | "yearly"): number {
  return billing === "yearly" ? storageMonthlyShown(priceMonthly, "yearly") * 12 : priceMonthly;
}

/**
 * Resolve a self-serve extra-storage selection into the GB to grant and the
 * price to charge. Quote-only tiers (priceMonthly <= 0, e.g. the 5 TB tier at
 * -1) have no checkout price and are NOT self-serve: they grant no GB and cost
 * nothing here, so they can never be provisioned for free through signup —
 * they must be arranged through sales. An unknown or empty id is a no-op too.
 * Yearly applies the standard storage annual discount (STORAGE_ANNUAL_MULTIPLIER).
 */
export function resolveSelfServeStorage(
  tierId: string | null | undefined,
  billing: "monthly" | "yearly",
): { addedGb: number; price: number } {
  if (!tierId) return { addedGb: 0, price: 0 };
  const tier = STORAGE_TIERS.find((s) => s.id === tierId.toLowerCase());
  if (!tier || tier.priceMonthly <= 0) return { addedGb: 0, price: 0 };
  return { addedGb: tier.sizeGb, price: storageChargePrice(tier.priceMonthly, billing) };
}

export const ADDONS: AddonConfig[] = [
  {
    id: "team_member",
    name: "Extra Team Member",
    priceMonthly: 99,
    type: "monthly",
    displayPrice: "₹99/mo",
  },
  {
    id: "team_5",
    name: "5 Users Pack",
    priceMonthly: 399,
    type: "monthly",
    displayPrice: "₹399/mo",
  },
  {
    id: "team_10",
    name: "10 Users Pack",
    priceMonthly: 699,
    type: "monthly",
    displayPrice: "₹699/mo",
  },
  {
    id: "domain",
    name: "Custom Domain Setup",
    priceYearly: 499,
    type: "yearly",
    displayPrice: "₹499/yr",
  },
  {
    id: "whitelabel",
    name: "White Labeling",
    priceMonthly: 2999,
    type: "monthly",
    displayPrice: "₹2,999/mo",
  },
  {
    id: "whatsapp",
    name: "WhatsApp API",
    isUsageBased: true,
    type: "usage",
    displayPrice: "Usage Based",
  },
  {
    id: "sms",
    name: "SMS Campaigns",
    isUsageBased: true,
    type: "usage",
    displayPrice: "Usage Based",
  },
  { id: "ai", name: "AI credits", isUsageBased: true, type: "usage", displayPrice: "Usage Based" },
];

/**
 * Plan ordering, for "this needs at least X" checks.
 *
 * The ladder is FREE → CREATOR → STUDIO → GROWTH → ENTERPRISE. `STARTER` and `PREMIUM` are
 * the one-time personal invitation plans, not rungs on the business ladder — they are
 * deliberately absent, and an unknown key ranks as 0 so a plan this table has never heard of
 * is treated as the least privileged rather than the most.
 */
export const BUSINESS_PLAN_RANK: Record<string, number> = {
  FREE: 0,
  CREATOR: 1,
  STUDIO: 2,
  GROWTH: 3,
  ENTERPRISE: 4,
};

export function planRank(plan: string | null | undefined): number {
  if (!plan) return 0;
  return BUSINESS_PLAN_RANK[plan.toUpperCase()] ?? 0;
}

/** True when `current` is at or above `required` on the business ladder. */
export function planMeetsMinimum(
  current: string | null | undefined,
  required: string | null | undefined,
): boolean {
  if (!required) return true;
  return planRank(current) >= planRank(required);
}
