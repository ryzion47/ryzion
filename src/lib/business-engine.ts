/**
 * Ryzion Platform Business Type Engine & Centralized Label Registry
 *
 * Transforms Ryzion from a single-niche app into a universal Event Business Operating System.
 */

export type BusinessTypeCode =
  | "photography"
  | "planner"
  | "event_company"
  | "videography"
  | "decor"
  | "makeup"
  | "rental"
  | "venue"
  | "corporate"
  | "custom";

export interface BusinessTypeMeta {
  code: BusinessTypeCode;
  name: string;
  category: string;
  description: string;
  labels: {
    organization: string;
    client: string;
    event: string;
    deliverable: string;
    team: string;
    workspace: string;
  };
  defaultPipeline: Array<{ name: string; color: string; is_won?: boolean; is_lost?: boolean }>;
  defaultModules: string[];
}

export const BUSINESS_TYPES: Record<BusinessTypeCode, BusinessTypeMeta> = {
  photography: {
    code: "photography",
    name: "Photography Studio",
    category: "Media & Creative",
    description: "Photography studios, portrait artists, and commercial photographers",
    labels: {
      organization: "Photography Studio",
      client: "Client / Couple",
      event: "Shoot / Event",
      deliverable: "Galleries & Albums",
      team: "Photographers & Editors",
      workspace: "Studio Workspace",
    },
    defaultPipeline: [
      { name: "New Enquiry", color: "#4A5BE0" },
      { name: "Shoot Discussed", color: "#8B5CF6" },
      { name: "Quote Sent", color: "#EC4899" },
      { name: "Advance Pending", color: "#F59E0B" },
      { name: "Booked", color: "#10B981", is_won: true },
      { name: "Lost", color: "#EF4444", is_lost: true },
    ],
    defaultModules: [
      "crm",
      "events",
      "clients",
      "deliverables",
      "invitations",
      "finance",
      "storage",
    ],
  },
  planner: {
    code: "planner",
    name: "Wedding Planner",
    category: "Planning & Management",
    description: "Full-service wedding planners, day-of coordinators, and luxury planners",
    labels: {
      organization: "Planning Firm",
      client: "Couple / Family",
      event: "Wedding",
      deliverable: "Timelines & Vendor Contracts",
      team: "Planners & Coordinators",
      workspace: "Planning Workspace",
    },
    defaultPipeline: [
      { name: "Inquiry", color: "#4A5BE0" },
      { name: "Discovery Meeting", color: "#8B5CF6" },
      { name: "Proposal Sent", color: "#EC4899" },
      { name: "Vendor Allocation", color: "#F59E0B" },
      { name: "Execution", color: "#10B981", is_won: true },
      { name: "Completed", color: "#6B7280", is_won: true },
    ],
    defaultModules: [
      "crm",
      "events",
      "clients",
      "deliverables",
      "invitations",
      "finance",
      "calendar",
      "tasks",
    ],
  },
  event_company: {
    code: "event_company",
    name: "Event Management Company",
    category: "Planning & Management",
    description: "Full-service event producers, concert organizers, and activation agencies",
    labels: {
      organization: "Event Agency",
      client: "Client / Host",
      event: "Event Production",
      deliverable: "Run Sheets & Approvals",
      team: "Event Producers & Logistics Crew",
      workspace: "Agency Workspace",
    },
    defaultPipeline: [
      { name: "Inquiry", color: "#4A5BE0" },
      { name: "Requirements Brief", color: "#8B5CF6" },
      { name: "Master Proposal", color: "#EC4899" },
      { name: "Contract Signed", color: "#F59E0B" },
      { name: "Event Execution", color: "#10B981", is_won: true },
      { name: "Settled & Closed", color: "#6B7280", is_won: true },
    ],
    defaultModules: [
      "crm",
      "events",
      "clients",
      "deliverables",
      "finance",
      "calendar",
      "tasks",
      "team",
      "payroll",
    ],
  },
  videography: {
    code: "videography",
    name: "Videography & Cinema Studio",
    category: "Media & Creative",
    description: "Wedding cinematographers, film crews, and commercial video producers",
    labels: {
      organization: "Cinema Studio",
      client: "Client / Couple",
      event: "Film Project",
      deliverable: "Video Master Delivery",
      team: "Cinematographers & Editors",
      workspace: "Studio Workspace",
    },
    defaultPipeline: [
      { name: "Inquiry", color: "#4A5BE0" },
      { name: "Concept Meeting", color: "#8B5CF6" },
      { name: "Quote Sent", color: "#EC4899" },
      { name: "Advance Cleared", color: "#F59E0B" },
      { name: "Post-Production", color: "#10B981", is_won: true },
      { name: "Master Delivered", color: "#6B7280", is_won: true },
    ],
    defaultModules: ["crm", "events", "clients", "deliverables", "finance", "storage"],
  },
  decor: {
    code: "decor",
    name: "Decorator & Designer",
    category: "Design & Production",
    description: "Stage designers, floral artists, lighting producers, and decor firms",
    labels: {
      organization: "Design Firm",
      client: "Client / Venue",
      event: "Decor Project",
      deliverable: "Moodboards & Blueprints",
      team: "Designers & Site Crew",
      workspace: "Studio Workspace",
    },
    defaultPipeline: [
      { name: "Inquiry", color: "#4A5BE0" },
      { name: "Moodboard Sent", color: "#8B5CF6" },
      { name: "Quote & 3D Render", color: "#EC4899" },
      { name: "Material Sampling", color: "#F59E0B" },
      { name: "On-Site Installation", color: "#10B981", is_won: true },
      { name: "Teardown & Closed", color: "#6B7280", is_won: true },
    ],
    defaultModules: ["crm", "events", "clients", "deliverables", "finance", "projects"],
  },
  makeup: {
    code: "makeup",
    name: "Makeup & Styling Studio",
    category: "Beauty & Styling",
    description: "Bridal makeup artists, hair stylists, and beauty studios",
    labels: {
      organization: "Beauty Studio",
      client: "Bride / Client",
      event: "Styling Session",
      deliverable: "Lookbooks & Schedules",
      team: "Stylists & Assistants",
      workspace: "Studio Workspace",
    },
    defaultPipeline: [
      { name: "Inquiry", color: "#4A5BE0" },
      { name: "Trial Booked", color: "#8B5CF6" },
      { name: "Quote Sent", color: "#EC4899" },
      { name: "Booking Confirmed", color: "#F59E0B" },
      { name: "Session Completed", color: "#10B981", is_won: true },
      { name: "Closed", color: "#6B7280", is_won: true },
    ],
    defaultModules: ["crm", "events", "clients", "deliverables", "finance", "calendar"],
  },
  rental: {
    code: "rental",
    name: "Equipment & Rental Company",
    category: "Operations & Rental",
    description: "AV rental, furniture providers, sound & lighting hire companies",
    labels: {
      organization: "Rental Company",
      client: "Client / Planner",
      event: "Rental Dispatch",
      deliverable: "Inventory Manifest",
      team: "Logistics & Dispatch Crew",
      workspace: "Company Workspace",
    },
    defaultPipeline: [
      { name: "Inquiry", color: "#4A5BE0" },
      { name: "Inventory Checked", color: "#8B5CF6" },
      { name: "Estimate Sent", color: "#EC4899" },
      { name: "Security Deposit Paid", color: "#F59E0B" },
      { name: "Dispatched & Returned", color: "#10B981", is_won: true },
      { name: "Settled", color: "#6B7280", is_won: true },
    ],
    defaultModules: ["crm", "events", "clients", "deliverables", "finance", "tasks"],
  },
  venue: {
    code: "venue",
    name: "Venue & Property Manager",
    category: "Venue & Property",
    description: "Wedding resorts, banquet halls, heritage venues, and convention centers",
    labels: {
      organization: "Property / Venue",
      client: "Host / Planner",
      event: "Venue Booking",
      deliverable: "Layouts & Rules",
      team: "Venue Ops & Banquet Staff",
      workspace: "Venue Workspace",
    },
    defaultPipeline: [
      { name: "Inquiry", color: "#4A5BE0" },
      { name: "Site Tour Booked", color: "#8B5CF6" },
      { name: "Date Hold Applied", color: "#EC4899" },
      { name: "Contract Signed", color: "#F59E0B" },
      { name: "Host Event", color: "#10B981", is_won: true },
      { name: "Closed", color: "#6B7280", is_won: true },
    ],
    defaultModules: ["crm", "events", "clients", "deliverables", "finance", "calendar"],
  },
  corporate: {
    code: "corporate",
    name: "Corporate Event Producer",
    category: "Corporate Events",
    description: "Corporate event managers, trade show producers, and summit organizers",
    labels: {
      organization: "Corporate Entity",
      client: "Corporate Account",
      event: "Corporate Event / Summit",
      deliverable: "Reports & PO Documents",
      team: "Project Managers & Staff",
      workspace: "Enterprise Workspace",
    },
    defaultPipeline: [
      { name: "RFP Received", color: "#4A5BE0" },
      { name: "Pitch Submitted", color: "#8B5CF6" },
      { name: "SLA / PO Approved", color: "#EC4899" },
      { name: "Pre-Event Planning", color: "#F59E0B" },
      { name: "Event Execution", color: "#10B981", is_won: true },
      { name: "Audit & Closed", color: "#6B7280", is_won: true },
    ],
    defaultModules: [
      "crm",
      "events",
      "clients",
      "deliverables",
      "finance",
      "calendar",
      "tasks",
      "team",
      "automation",
      "reports",
    ],
  },
  custom: {
    code: "custom",
    name: "Custom Event Business",
    category: "General Event Business",
    description: "Flexible event service business tailored to custom operational needs",
    labels: {
      organization: "Organization",
      client: "Client",
      event: "Event",
      deliverable: "Deliverables",
      team: "Team",
      workspace: "Workspace",
    },
    defaultPipeline: [
      { name: "Inquiry", color: "#4A5BE0" },
      { name: "Qualified", color: "#8B5CF6" },
      { name: "Proposal Sent", color: "#EC4899" },
      { name: "Confirmed", color: "#10B981", is_won: true },
      { name: "Completed", color: "#6B7280", is_won: true },
    ],
    defaultModules: ["crm", "events", "clients", "deliverables", "finance"],
  },
};

/**
 * Returns dynamic domain labels for any business type code.
 */
export function getBusinessLabels(typeCode?: string | null) {
  const code = (typeCode?.toLowerCase() ?? "custom") as BusinessTypeCode;
  const meta = BUSINESS_TYPES[code] ?? BUSINESS_TYPES.custom;
  return meta.labels;
}

/**
 * The default CRM pipeline stages for a business type code — the single source of truth every
 * seeding path shares (onboarding, the runtime fallback in crm.functions.ts, and the demo seed)
 * so a studio's board can never disagree with what its vertical advertises. Falls back to the
 * generic `custom` pipeline for an unknown or missing code.
 */
export function getBusinessPipeline(typeCode?: string | null) {
  const code = (typeCode?.toLowerCase() ?? "custom") as BusinessTypeCode;
  const meta = BUSINESS_TYPES[code] ?? BUSINESS_TYPES.custom;
  return meta.defaultPipeline;
}
