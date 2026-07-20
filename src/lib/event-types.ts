/**
 * Ryzion Event OS — Event Type Architecture & Configuration Engine
 * Defines event types as first-class entities governing builder sections,
 * field labels, placeholders, and inspector capabilities.
 */

export const EVENT_TYPES = [
  "WEDDING",
  "BIRTHDAY",
  "ENGAGEMENT",
  "NIKAH",
  "CORPORATE",
  "HOUSEWARMING",
  "BABY_SHOWER",
  "NAMING_CEREMONY",
  "ANNIVERSARY",
  "GRADUATION",
  "FESTIVAL",
  "CUSTOM",
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export interface EventTypeConfig {
  code: EventType;
  label: string;
  nameALabel: string;
  nameBLabel?: string;
  nameAPlaceholder: string;
  nameBPlaceholder?: string;
  showSecondPerson: boolean;
  dateLabel: string;
  venueLabel: string;
  taglinePlaceholder: string;
  supportedSections: string[];
}

export const EVENT_TYPE_CONFIGS: Record<EventType, EventTypeConfig> = {
  WEDDING: {
    code: "WEDDING",
    label: "Wedding",
    nameALabel: "Bride Name",
    nameBLabel: "Groom Name",
    nameAPlaceholder: "Bride",
    nameBPlaceholder: "Groom",
    showSecondPerson: true,
    dateLabel: "Wedding Date",
    venueLabel: "Wedding Venue",
    taglinePlaceholder: "Two families, one celebration",
    supportedSections: [
      "HERO", "COUNTDOWN", "COUPLE", "STORY", "PARENTS", "FAMILY",
      "EVENTS", "SCHEDULE", "VENUE", "MAP", "ACCOMMODATION", "TRAVEL",
      "GALLERY", "VIDEOS", "RSVP", "GIFTS", "UPI_QR", "BLESSINGS",
      "FAQ", "CONTACT", "FOOTER",
    ],
  },
  BIRTHDAY: {
    code: "BIRTHDAY",
    label: "Birthday Party",
    nameALabel: "Birthday Person",
    nameAPlaceholder: "Birthday Person Name",
    showSecondPerson: false,
    dateLabel: "Birthday Date",
    venueLabel: "Party Venue",
    taglinePlaceholder: "Join us to celebrate another great year!",
    supportedSections: [
      "HERO", "COUNTDOWN", "COUPLE", "STORY", "EVENTS", "SCHEDULE",
      "VENUE", "MAP", "GALLERY", "VIDEOS", "RSVP", "GIFTS", "UPI_QR",
      "BLESSINGS", "FAQ", "CONTACT", "FOOTER",
    ],
  },
  ENGAGEMENT: {
    code: "ENGAGEMENT",
    label: "Engagement Ceremony",
    nameALabel: "Bride-to-be Name",
    nameBLabel: "Groom-to-be Name",
    nameAPlaceholder: "Bride-to-be",
    nameBPlaceholder: "Groom-to-be",
    showSecondPerson: true,
    dateLabel: "Engagement Date",
    venueLabel: "Ceremony Venue",
    taglinePlaceholder: "We're tying the knot! Join our ring ceremony.",
    supportedSections: [
      "HERO", "COUNTDOWN", "COUPLE", "STORY", "PARENTS", "FAMILY",
      "EVENTS", "SCHEDULE", "VENUE", "MAP", "GALLERY", "RSVP",
      "GIFTS", "UPI_QR", "BLESSINGS", "CONTACT", "FOOTER",
    ],
  },
  NIKAH: {
    code: "NIKAH",
    label: "Nikah Ceremony",
    nameALabel: "Bride Name",
    nameBLabel: "Groom Name",
    nameAPlaceholder: "Bride Name",
    nameBPlaceholder: "Groom Name",
    showSecondPerson: true,
    dateLabel: "Nikah Date & Time",
    venueLabel: "Nikah Venue",
    taglinePlaceholder: "In the name of Allah, joining two souls in matrimony.",
    supportedSections: [
      "HERO", "COUNTDOWN", "COUPLE", "STORY", "PARENTS", "FAMILY",
      "EVENTS", "SCHEDULE", "VENUE", "MAP", "GALLERY", "RSVP",
      "GIFTS", "UPI_QR", "BLESSINGS", "FAQ", "CONTACT", "FOOTER",
    ],
  },
  CORPORATE: {
    code: "CORPORATE",
    label: "Corporate Event",
    nameALabel: "Event Name / Company",
    nameAPlaceholder: "Company / Event Title",
    showSecondPerson: false,
    dateLabel: "Event Date",
    venueLabel: "Conference Venue",
    taglinePlaceholder: "Empowering innovation and collaboration.",
    supportedSections: [
      "HERO", "COUNTDOWN", "STORY", "EVENTS", "SCHEDULE", "VENUE",
      "MAP", "ACCOMMODATION", "TRAVEL", "GALLERY", "VIDEOS", "RSVP",
      "FAQ", "CONTACT", "FOOTER",
    ],
  },
  HOUSEWARMING: {
    code: "HOUSEWARMING",
    label: "Housewarming / Griha Pravesh",
    nameALabel: "Host / Family Name",
    nameAPlaceholder: "The Family Name",
    showSecondPerson: false,
    dateLabel: "Puja & Party Date",
    venueLabel: "New Home Address",
    taglinePlaceholder: "Bless our new home with your presence.",
    supportedSections: [
      "HERO", "COUNTDOWN", "FAMILY", "EVENTS", "SCHEDULE", "VENUE",
      "MAP", "GALLERY", "RSVP", "GIFTS", "UPI_QR", "BLESSINGS",
      "CONTACT", "FOOTER",
    ],
  },
  BABY_SHOWER: {
    code: "BABY_SHOWER",
    label: "Baby Shower",
    nameALabel: "Mother-to-be Name",
    nameAPlaceholder: "Mother-to-be Name",
    showSecondPerson: false,
    dateLabel: "Shower Date",
    venueLabel: "Party Location",
    taglinePlaceholder: "A little miracle is on the way!",
    supportedSections: [
      "HERO", "COUNTDOWN", "STORY", "FAMILY", "EVENTS", "SCHEDULE",
      "VENUE", "MAP", "GALLERY", "RSVP", "GIFTS", "UPI_QR",
      "BLESSINGS", "CONTACT", "FOOTER",
    ],
  },
  NAMING_CEREMONY: {
    code: "NAMING_CEREMONY",
    label: "Naming Ceremony / Namkaran",
    nameALabel: "Baby Name / Parents",
    nameAPlaceholder: "Baby Name",
    showSecondPerson: false,
    dateLabel: "Ceremony Date",
    venueLabel: "Venue Address",
    taglinePlaceholder: "Blessing our precious little one with a name and love.",
    supportedSections: [
      "HERO", "COUNTDOWN", "PARENTS", "FAMILY", "EVENTS", "SCHEDULE",
      "VENUE", "MAP", "GALLERY", "RSVP", "GIFTS", "UPI_QR",
      "BLESSINGS", "CONTACT", "FOOTER",
    ],
  },
  ANNIVERSARY: {
    code: "ANNIVERSARY",
    label: "Anniversary Celebration",
    nameALabel: "Partner A Name",
    nameBLabel: "Partner B Name",
    nameAPlaceholder: "Partner A",
    nameBPlaceholder: "Partner B",
    showSecondPerson: true,
    dateLabel: "Anniversary Date",
    venueLabel: "Celebration Venue",
    taglinePlaceholder: "Celebrating years of love, laughter, and togetherness.",
    supportedSections: [
      "HERO", "COUNTDOWN", "COUPLE", "STORY", "FAMILY", "EVENTS",
      "SCHEDULE", "VENUE", "MAP", "GALLERY", "VIDEOS", "RSVP",
      "GIFTS", "UPI_QR", "BLESSINGS", "CONTACT", "FOOTER",
    ],
  },
  GRADUATION: {
    code: "GRADUATION",
    label: "Graduation Party",
    nameALabel: "Graduate Name",
    nameAPlaceholder: "Graduate Name",
    showSecondPerson: false,
    dateLabel: "Graduation Date",
    venueLabel: "Party Venue",
    taglinePlaceholder: "The hard work paid off! Let's celebrate.",
    supportedSections: [
      "HERO", "COUNTDOWN", "STORY", "EVENTS", "SCHEDULE", "VENUE",
      "MAP", "GALLERY", "VIDEOS", "RSVP", "GIFTS", "UPI_QR",
      "BLESSINGS", "CONTACT", "FOOTER",
    ],
  },
  FESTIVAL: {
    code: "FESTIVAL",
    label: "Festival / Community Event",
    nameALabel: "Festival / Community Name",
    nameAPlaceholder: "Festival Title",
    showSecondPerson: false,
    dateLabel: "Festival Dates",
    venueLabel: "Event Grounds",
    taglinePlaceholder: "Celebrate culture, community, and joy together.",
    supportedSections: [
      "HERO", "COUNTDOWN", "STORY", "EVENTS", "SCHEDULE", "VENUE",
      "MAP", "GALLERY", "VIDEOS", "RSVP", "FAQ", "CONTACT", "FOOTER",
    ],
  },
  CUSTOM: {
    code: "CUSTOM",
    label: "Custom Event",
    nameALabel: "Host / Main Name",
    nameBLabel: "Co-host Name",
    nameAPlaceholder: "Host Name",
    nameBPlaceholder: "Co-host Name (Optional)",
    showSecondPerson: true,
    dateLabel: "Event Date",
    venueLabel: "Event Venue",
    taglinePlaceholder: "Join us for a special celebration.",
    supportedSections: [
      "HERO", "COUNTDOWN", "COUPLE", "STORY", "PARENTS", "FAMILY",
      "EVENTS", "SCHEDULE", "VENUE", "MAP", "ACCOMMODATION", "TRAVEL",
      "GALLERY", "VIDEOS", "RSVP", "GIFTS", "UPI_QR", "BLESSINGS",
      "FAQ", "CONTACT", "FOOTER",
    ],
  },
};

export function getEventTypeConfig(eventType?: string | null): EventTypeConfig {
  if (!eventType) return EVENT_TYPE_CONFIGS.WEDDING;
  const upper = eventType.toUpperCase() as EventType;
  return EVENT_TYPE_CONFIGS[upper] || EVENT_TYPE_CONFIGS.WEDDING;
}
