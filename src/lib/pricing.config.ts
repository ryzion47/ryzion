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
  id: "creator" | "studio" | "enterprise";
  dbKey: "CREATOR" | "STUDIO" | "ENTERPRISE";
  name: string;
  priceMonthly: number; // -1 for custom/enterprise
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
    name: "Starter",
    price: 499,
    type: "one-time",
    bestFor: "Single Event",
    description: "Launch your personal website quickly for a single event.",
    storageGb: 1,
    cta: "Create Event",
    features: [
      "1 Event Website",
      "Digital RSVP Collection",
      "Guest List Management",
      "QR Code Check-in",
      "Photo Sharing Gallery",
      "Basic Theme Preset",
      "30 Days Post-Event Editing",
      "1 GB Media Storage",
    ],
  },
  {
    id: "premium",
    dbKey: "PREMIUM",
    name: "Premium",
    price: 899,
    type: "one-time",
    bestFor: "Advanced Customization",
    description: "Elevate your event with custom branding and AI features.",
    storageGb: 5,
    cta: "Go Premium",
    highlighted: true,
    features: [
      "Everything in Starter",
      "Access to Premium Themes",
      "Custom Domain Setup",
      "Unlimited Editing Timeline",
      "AI Invitation Assistant",
      "Advanced Traffic Analytics",
      "Priority Customer Support",
      "5 GB Media Storage",
    ],
  },
];

export const BUSINESS_PLANS: BusinessPlanConfig[] = [
  {
    id: "creator",
    dbKey: "CREATOR",
    name: "Creator",
    priceMonthly: 1499,
    type: "subscription",
    description: "Perfect for freelancers and solo event operators.",
    limits: {
      orgs: "1 Organization",
      team: "3 Team Members",
      clients: "50 Clients",
      events: "20 Active Events",
      teamLimit: 3,
      eventsLimit: 20,
    },
    storageDesc: "Bring your own or buy Add-on",
    storageGb: 0,
    cta: "Start Creator",
    features: [
      "Client CRM",
      "Universal Calendar",
      "Task Planner",
      "Website Builder",
      "Digital Invitations",
      "Invoice Generator",
      "AI Copy Assistant",
      "Email Support",
    ],
  },
  {
    id: "studio",
    dbKey: "STUDIO",
    name: "Studio",
    priceMonthly: 3499,
    type: "subscription",
    description: "The most popular suite for active photography and planning studios.",
    limits: {
      orgs: "1 Organization",
      team: "15 Team Members",
      clients: "Unlimited Clients",
      events: "Unlimited Events",
      teamLimit: 15,
      eventsLimit: 99999,
    },
    storageDesc: "100 GB Included",
    storageGb: 100,
    cta: "Start Studio",
    highlighted: true,
    features: [
      "Everything in Creator",
      "Client Gallery Delivery",
      "Studio Payroll & Compensation",
      "Staff Attendance tracker",
      "Interactive Client Portal",
      "Advanced Finance & Reports",
      "Dedicated AI Assistant",
      "100 GB High-Speed Storage Included",
    ],
  },
  {
    id: "enterprise",
    dbKey: "ENTERPRISE",
    name: "Enterprise",
    priceMonthly: -1,
    type: "subscription",
    description: "Custom capabilities for high-volume groups and agencies.",
    limits: {
      orgs: "Unlimited Organizations",
      team: "Unlimited Team Seats",
      clients: "Unlimited Clients",
      events: "Unlimited Events",
      teamLimit: 99999,
      eventsLimit: 99999,
    },
    storageDesc: "Unlimited (Custom)",
    storageGb: 99999,
    cta: "Book Demo",
    features: [
      "Everything in Studio",
      "Full White-Labeling",
      "Multiple Custom Domains",
      "Developer API Access",
      "SSO & Directory Sync",
      "Uptime SLA Guarantees",
      "Dedicated Server Infrastructure",
      "24/7 Priority Support",
      "Custom Third-party Integrations",
    ],
  },
];

export const STORAGE_TIERS: StorageTierConfig[] = [
  { id: "100gb", size: "100 GB", sizeGb: 100, priceMonthly: 300 },
  { id: "500gb", size: "500 GB", sizeGb: 500, priceMonthly: 1200 },
  { id: "1tb", size: "1 TB", sizeGb: 1000, priceMonthly: 2000 },
];

export const ADDONS: AddonConfig[] = [
  {
    id: "team_member",
    name: "Extra Team Member",
    priceMonthly: 199,
    type: "monthly",
    displayPrice: "₹199/mo",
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
