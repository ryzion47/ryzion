/**
 * Centralized Placeholder System for Ryzion Event OS Website Builder
 * Provides generic fallbacks when user data is missing in the draft document or database.
 * Templates and default renderers MUST NEVER output hardcoded demo data (e.g. Asha/Rohan).
 */
export const PLACEHOLDERS = {
  BRIDE_NAME: "Bride",
  GROOM_NAME: "Groom",
  COUPLE_NAMES: "Bride & Groom",
  COUPLE_JOINER: "&",
  TAGLINE: "Two families, one celebration",
  EYEBROW: "Together with their families",
  DATE_LABEL: "Select Wedding Date",
  VENUE_LINE: "Enter Venue",
  ADDRESS: "Enter Address",
  CITY: "City",
  HASHTAG: "#YourWedding",
  STORY_TITLE: "Tell your story...",
  PARENTS_NAME: "Enter Parent Names",
  CONTACT_DETAILS: "Enter Contact Details",
  RSVP_NOTE: "Please respond so we can plan our special day.",
  RSVP_DEADLINE: "Select Deadline",
  REGISTRY_NOTE: "If you wish to bless us, registry links are below.",
  UPI_ID: "yourname@upi",
  BLESSINGS_NOTE: "Leave a photo, a video or a few kind words.",
  SEO_TITLE: "Wedding Invitation",
  SEO_DESCRIPTION: "Join us in celebrating our wedding day.",
} as const;

import { getEventTypeConfig } from "./event-types";

export function getEventPlaceholders(eventType?: string) {
  const cfg = getEventTypeConfig(eventType);
  return {
    ...PLACEHOLDERS,
    BRIDE_NAME: cfg.nameAPlaceholder,
    GROOM_NAME: cfg.nameBPlaceholder || "",
    COUPLE_NAMES:
      cfg.showSecondPerson && cfg.nameBPlaceholder
        ? `${cfg.nameAPlaceholder} & ${cfg.nameBPlaceholder}`
        : cfg.nameAPlaceholder,
    DATE_LABEL: `Select ${cfg.dateLabel}`,
    VENUE_LINE: `Enter ${cfg.venueLabel}`,
    TAGLINE: cfg.taglinePlaceholder,
    SEO_TITLE: `${cfg.label} Invitation`,
    SEO_DESCRIPTION: `Join us in celebrating our ${cfg.label.toLowerCase()}.`,
  };
}

export function resolvePlaceholder(value: string | null | undefined, fallback: string): string {
  if (value && value.trim().length > 0) return value.trim();
  return fallback;
}
