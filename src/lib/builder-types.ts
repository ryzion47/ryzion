import { z } from "zod";
import { PLACEHOLDERS } from "./placeholders";
import { EVENT_TYPE_CONFIGS, getEventTypeConfig } from "./event-types";
import { toIsoDate } from "./date-parse";
import { INVITATION_MEDIA_ROUTE } from "./invitation-media";
export * from "./placeholders";
export * from "./event-types";

/**
 * Website Builder contract — the single source of truth for section types,
 * per-section content shapes, style options, theme presets and templates.
 */

export const SECTION_TYPES = [
  "HERO",
  "COUNTDOWN",
  "COUPLE",
  "STORY",
  "PARENTS",
  "FAMILY",
  "EVENTS",
  "SCHEDULE",
  "VENUE",
  "MAP",
  "ACCOMMODATION",
  "TRAVEL",
  "GALLERY",
  "VIDEOS",
  "RSVP",
  "GIFTS",
  "UPI_QR",
  "BLESSINGS",
  "FAQ",
  "CONTACT",
  "FOOTER",
] as const;

export type SectionType = (typeof SECTION_TYPES)[number];

export const SECTION_META: Record<
  SectionType,
  { label: string; description: string; icon: string }
> = {
  HERO: { label: "Hero", description: "Names, date and the opening moment", icon: "sparkles" },
  COUNTDOWN: { label: "Countdown", description: "Live timer to the big day", icon: "timer" },
  COUPLE: { label: "Bride & Groom", description: "Introduce the couple", icon: "heart" },
  STORY: { label: "Story Timeline", description: "How it all happened", icon: "book-heart" },
  PARENTS: { label: "Parents", description: "With the blessings of", icon: "users" },
  FAMILY: { label: "Family Members", description: "Bride side & groom side", icon: "users-round" },
  EVENTS: {
    label: "Wedding Events",
    description: "Ceremony cards with dress codes",
    icon: "calendar-heart",
  },
  SCHEDULE: { label: "Schedule", description: "Day-by-day programme", icon: "list-ordered" },
  VENUE: { label: "Venue", description: "Where it happens", icon: "landmark" },
  MAP: { label: "Google Maps", description: "Embedded directions", icon: "map-pin" },
  ACCOMMODATION: {
    label: "Accommodation",
    description: "Hotels & room blocks",
    icon: "bed-double",
  },
  TRAVEL: { label: "Travel Guide", description: "Getting there & around", icon: "plane" },
  GALLERY: { label: "Gallery", description: "Photo grid", icon: "image" },
  VIDEOS: { label: "Videos", description: "Films, teasers & reels", icon: "clapperboard" },
  RSVP: { label: "RSVP", description: "One-click responses", icon: "mail-check" },
  GIFTS: { label: "Gift Registry", description: "Wishlist & registry links", icon: "gift" },
  UPI_QR: { label: "UPI QR", description: "Digital blessings via UPI", icon: "qr-code" },
  BLESSINGS: { label: "Blessing Wall", description: "Wishes from guests", icon: "message-square" },
  FAQ: { label: "FAQ", description: "Answers before they ask", icon: "help-circle" },
  CONTACT: { label: "Contact", description: "Phones & emergency numbers", icon: "phone" },
  FOOTER: { label: "Footer", description: "Hashtag & closing note", icon: "panel-bottom" },
};

export const SECTION_ANIMATIONS = [
  "none",
  "fade",
  "slide-up",
  "slide-left",
  "slide-right",
  "zoom",
  "rotate",
  "reveal",
  "typing",
] as const;
export type SectionAnimation = (typeof SECTION_ANIMATIONS)[number];

export const SITE_EFFECTS = ["none", "petals", "confetti", "fireworks"] as const;
export type SiteEffect = (typeof SITE_EFFECTS)[number];

/**
 * The illustrated layer a theme can opt into: floral corners, an arched title frame, ornamental
 * dividers, hanging lanterns or garlands and the illustrated event timeline. Drawn entirely in
 * inline SVG from the theme's colours (see builder/ornaments.tsx). "none" — and a theme that
 * doesn't set it at all — renders exactly the plain cards every existing design uses.
 */
export const SITE_ORNAMENTS = ["none", "floral-arch", "marigold-toran"] as const;
export type SiteOrnament = (typeof SITE_ORNAMENTS)[number];

export const ORNAMENT_LABELS: Record<SiteOrnament, string> = {
  none: "None (plain cards)",
  "floral-arch": "Roses, arch & lanterns",
  "marigold-toran": "Marigold toran & bells",
};

/**
 * Illustrations an EVENTS item can show next to its name. "auto" picks one from the event's
 * name (Haldi → haldi bowl, Nikah → rings, Valima → feast dome…), so a couple who never touches
 * the picker still gets a sensible picture.
 */
export const EVENT_ICONS = [
  { id: "auto", label: "Automatic (from the name)" },
  { id: "haldi-bowl", label: "Haldi bowl" },
  { id: "haldi-pot", label: "Haldi pot" },
  { id: "mandap", label: "Mandap / canopy" },
  { id: "rings", label: "Rings" },
  { id: "dome", label: "Feast / serving dome" },
  { id: "mehendi", label: "Mehendi cone" },
  { id: "music", label: "Music / dholak" },
  { id: "diya", label: "Diya" },
  { id: "crescent", label: "Crescent & star" },
  { id: "cake", label: "Cake" },
  { id: "calendar", label: "Calendar" },
] as const;
export type EventIconChoice = (typeof EVENT_ICONS)[number]["id"];
export type EventIconId = Exclude<EventIconChoice, "auto">;

const EVENT_ICON_IDS: ReadonlySet<string> = new Set(EVENT_ICONS.map((i) => i.id));

/** Name keywords → illustration, checked in order (so "Chor Haldi" hits the pot before the bowl). */
const EVENT_ICON_GUESSES: Array<[RegExp, EventIconId]> = [
  [/chor|kalash|pot|ubtan/, "haldi-pot"],
  [/haldi|turmeric|pithi|manjha|mayun/, "haldi-bowl"],
  [/mehe?n?di|henna/, "mehendi"],
  [/nikaa?h|ring|engage|sagai|mangni|roka|misri/, "rings"],
  [/vali?ma|walima|reception|dinner|lunch|feast|bhoj|dawat|brunch/, "dome"],
  [/sangeet|music|dj|dance|qawwali|party|night/, "music"],
  [/birthday|cake|anniversary/, "cake"],
  [/diwali|puja|pooja|griha|aarti|diya|havan|satyanarayan/, "diya"],
  [/eid|chand|milad|aqeeqah|aqiqah|moon/, "crescent"],
  [
    /wedding|shaadi|shadi|vivah|kalyan|phera|mandap|baraat|ceremony|muhurt|rukhsat|ruqsat/,
    "mandap",
  ],
];

/** The illustration to draw for an event: its chosen icon, or a guess from its name. */
export function resolveEventIcon(icon: unknown, name: unknown): EventIconId {
  if (typeof icon === "string" && icon !== "auto" && EVENT_ICON_IDS.has(icon)) {
    return icon as EventIconId;
  }
  const n = typeof name === "string" ? name.toLowerCase() : "";
  return EVENT_ICON_GUESSES.find(([re]) => re.test(n))?.[1] ?? "calendar";
}

/**
 * One named time slot of an event — e.g. { label: "Julwa", time: "02:10 PM to 02:55 PM" }.
 * `time` is free text on purpose: "Baad Maghrib", "After Isha" and "–" are all real answers.
 */
export interface EventTimeSlot {
  label: string;
  time: string;
}

/**
 * An EVENTS item's time slots. Items saved before slots existed carry a single `time` string;
 * that reads as one unlabelled slot, so old sites render unchanged and the editor can upgrade
 * them in place. `slots` always wins once present (even when empty — the couple removed them).
 */
export function readEventSlots(item: unknown): EventTimeSlot[] {
  if (!item || typeof item !== "object") return [];
  const rec = item as Record<string, unknown>;
  if (Array.isArray(rec.slots)) {
    return rec.slots
      .filter((s): s is Record<string, unknown> => typeof s === "object" && s !== null)
      .map((s) => ({
        label: typeof s.label === "string" ? s.label : "",
        time: typeof s.time === "string" ? s.time : "",
      }));
  }
  return typeof rec.time === "string" && rec.time.trim() ? [{ label: "", time: rec.time }] : [];
}

export const DISPLAY_FONTS = [
  "Playfair Display",
  "Cormorant Garamond",
  "DM Serif Display",
  "Great Vibes",
  "Pinyon Script",
  "Marcellus",
  "Cinzel",
  "Lora",
  "Amita",
] as const;

export const BODY_FONTS = ["Inter", "Lora", "Montserrat", "Poppins", "Mukta", "Karla"] as const;

export const sectionStyleSchema = z.object({
  background: z.string().max(120).optional(),
  gradient: z.string().max(300).optional(),
  backgroundImage: z.string().max(1000).optional(),
  backgroundVideo: z.string().max(1000).optional(),
  overlayOpacity: z.number().min(0).max(100).optional(),
  textColor: z.string().max(60).optional(),
  accentColor: z.string().max(60).optional(),
  headingFont: z.string().max(60).optional(),
  bodyFont: z.string().max(60).optional(),
  headingScale: z.number().min(60).max(160).optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  paddingY: z.number().min(0).max(240).optional(),
  paddingX: z.number().min(0).max(120).optional(),
  borderWidth: z.number().min(0).max(12).optional(),
  borderColor: z.string().max(60).optional(),
  borderRadius: z.number().min(0).max(64).optional(),
  shadow: z.enum(["none", "sm", "md", "lg", "glow"]).optional(),
  animation: z.enum(SECTION_ANIMATIONS).optional(),
  animationDuration: z.number().min(0.1).max(4).optional(),
  parallax: z.boolean().optional(),
  hideOnMobile: z.boolean().optional(),
  hideOnDesktop: z.boolean().optional(),
});

export type SectionStyle = z.infer<typeof sectionStyleSchema>;

export const builderSectionSchema = z.object({
  id: z.string(),
  type: z.enum(SECTION_TYPES),
  title: z.string().max(200).optional(),
  isVisible: z.boolean(),
  data: z.record(z.string(), z.unknown()),
  style: sectionStyleSchema,
});

export type BuilderSection = z.infer<typeof builderSectionSchema>;

export const websiteThemeSchema = z.object({
  preset: z.string().max(60),
  colors: z.object({
    background: z.string(),
    surface: z.string(),
    text: z.string(),
    muted: z.string(),
    primary: z.string(),
    accent: z.string(),
    /** Gold/brass for ornate frames, lanterns and the "&" (falls back to `accent`). */
    metallic: z.string().optional(),
  }),
  fonts: z.object({ display: z.string(), body: z.string() }),
  buttonStyle: z.enum(["pill", "rounded", "sharp"]),
  effect: z.enum(SITE_EFFECTS),
  /** Optional illustrated layer; absent means "none" so existing sites are untouched. */
  ornament: z.enum(SITE_ORNAMENTS).optional(),
  customCss: z.string().max(20000).optional(),
  favicon: z.string().max(1000).optional(),
});

export type WebsiteTheme = z.infer<typeof websiteThemeSchema>;

export const THEME_PRESETS: Record<string, WebsiteTheme> = {
  "royal-gold": {
    preset: "royal-gold",
    colors: {
      background: "#16121f",
      surface: "#221b30",
      text: "#f5efe2",
      muted: "#a99d8a",
      primary: "#d4a53f",
      accent: "#a1445f",
    },
    fonts: { display: "Playfair Display", body: "Inter" },
    buttonStyle: "pill",
    effect: "petals",
  },
  "minimal-white": {
    preset: "minimal-white",
    colors: {
      background: "#fdfdfb",
      surface: "#f4f2ec",
      text: "#1c1b18",
      muted: "#79766d",
      primary: "#8b6f47",
      accent: "#43403a",
    },
    fonts: { display: "Cormorant Garamond", body: "Karla" },
    buttonStyle: "sharp",
    effect: "none",
  },
  floral: {
    preset: "floral",
    colors: {
      background: "#fff7f4",
      surface: "#ffe9e4",
      text: "#43272b",
      muted: "#96706f",
      primary: "#c96f7b",
      accent: "#7d9d72",
    },
    fonts: { display: "Great Vibes", body: "Lora" },
    buttonStyle: "pill",
    effect: "petals",
  },
  "luxury-black": {
    preset: "luxury-black",
    colors: {
      background: "#0a0a0c",
      surface: "#151519",
      text: "#ece9e2",
      muted: "#8b887f",
      primary: "#c9a962",
      accent: "#8f8f9c",
    },
    fonts: { display: "Cinzel", body: "Montserrat" },
    buttonStyle: "sharp",
    effect: "none",
  },
  "south-indian": {
    preset: "south-indian",
    colors: {
      background: "#fff9ec",
      surface: "#fdeecb",
      text: "#4a2410",
      muted: "#8c6a4f",
      primary: "#b5451b",
      accent: "#0f6b4f",
    },
    fonts: { display: "Marcellus", body: "Mukta" },
    buttonStyle: "rounded",
    effect: "petals",
  },
  "muslim-wedding": {
    preset: "muslim-wedding",
    colors: {
      background: "#0d1f1a",
      surface: "#15302a",
      text: "#eef4ee",
      muted: "#93a89b",
      primary: "#c8a951",
      accent: "#3f8f6e",
    },
    fonts: { display: "Amita", body: "Mukta" },
    buttonStyle: "rounded",
    effect: "none",
  },
  "christian-wedding": {
    preset: "christian-wedding",
    colors: {
      background: "#fbfbfd",
      surface: "#eef0f6",
      text: "#232634",
      muted: "#6f7385",
      primary: "#7688b5",
      accent: "#b7a463",
    },
    fonts: { display: "DM Serif Display", body: "Inter" },
    buttonStyle: "rounded",
    effect: "confetti",
  },
  modern: {
    preset: "modern",
    colors: {
      background: "#101014",
      surface: "#1a1a21",
      text: "#f2f2f4",
      muted: "#8e8e99",
      primary: "#e0635f",
      accent: "#5f8fe0",
    },
    fonts: { display: "DM Serif Display", body: "Poppins" },
    buttonStyle: "pill",
    effect: "confetti",
  },
  classic: {
    preset: "classic",
    colors: {
      background: "#f8f5ef",
      surface: "#efe9dd",
      text: "#2a2620",
      muted: "#7a7264",
      primary: "#7d1f2e",
      accent: "#9c7c3c",
    },
    fonts: { display: "Playfair Display", body: "Lora" },
    buttonStyle: "rounded",
    effect: "none",
  },
  pastel: {
    preset: "pastel",
    colors: {
      background: "#fdf6fb",
      surface: "#f4e6f2",
      text: "#3d3244",
      muted: "#8f7f96",
      // Was #b287c6 (2.75:1 on the background) — too faint for buttons and accents.
      primary: "#9a6fb3",
      accent: "#7fb0a8",
    },
    fonts: { display: "Cormorant Garamond", body: "Poppins" },
    buttonStyle: "pill",
    effect: "petals",
  },

  // ── Added with the event-template expansion. Every preset keeps body text ≥ 4.5:1 and the
  //    primary colour ≥ 3:1 against its background (asserted in src/tests/invitation-templates.test.ts).
  marigold: {
    preset: "marigold",
    colors: {
      background: "#fff8ec",
      surface: "#fdebd0",
      text: "#3b2412",
      muted: "#7a5a3e",
      primary: "#b93e0b",
      accent: "#8a5a06",
    },
    fonts: { display: "Marcellus", body: "Mukta" },
    buttonStyle: "rounded",
    effect: "petals",
  },
  "baby-blush": {
    preset: "baby-blush",
    colors: {
      background: "#fdf7f9",
      surface: "#f6e7ee",
      text: "#3a2c38",
      muted: "#7d6a79",
      primary: "#b1507a",
      accent: "#3f7c74",
    },
    fonts: { display: "Cormorant Garamond", body: "Poppins" },
    buttonStyle: "pill",
    effect: "confetti",
  },
  "sage-cream": {
    preset: "sage-cream",
    colors: {
      background: "#f6f5ee",
      surface: "#e9ecdf",
      text: "#26301f",
      muted: "#5f6957",
      primary: "#4f6b2f",
      accent: "#9a6a1f",
    },
    fonts: { display: "Lora", body: "Karla" },
    buttonStyle: "rounded",
    effect: "petals",
  },
  "midnight-navy": {
    preset: "midnight-navy",
    colors: {
      background: "#0b1224",
      surface: "#131d36",
      text: "#eef2fb",
      muted: "#93a0bd",
      primary: "#e3b341",
      accent: "#6d9cf0",
    },
    fonts: { display: "DM Serif Display", body: "Inter" },
    buttonStyle: "sharp",
    effect: "confetti",
  },
  "festive-diya": {
    preset: "festive-diya",
    colors: {
      background: "#1d0b0d",
      surface: "#2c1216",
      text: "#fbeee0",
      muted: "#c29b8a",
      primary: "#f2a93b",
      accent: "#e06060",
    },
    fonts: { display: "Cinzel", body: "Montserrat" },
    buttonStyle: "rounded",
    effect: "fireworks",
  },
  "anniversary-rose": {
    preset: "anniversary-rose",
    colors: {
      background: "#1a1416",
      surface: "#271d21",
      text: "#f6ece6",
      muted: "#b39d97",
      primary: "#e0a96d",
      accent: "#d27a8f",
    },
    fonts: { display: "Playfair Display", body: "Lora" },
    buttonStyle: "pill",
    effect: "petals",
  },
  "mehendi-garden": {
    preset: "mehendi-garden",
    colors: {
      background: "#f3f6ea",
      surface: "#e3ead2",
      text: "#22301c",
      muted: "#5c6a51",
      primary: "#46702a",
      accent: "#a8650f",
    },
    fonts: { display: "Amita", body: "Mukta" },
    buttonStyle: "rounded",
    effect: "petals",
  },
  "sangeet-night": {
    preset: "sangeet-night",
    colors: {
      background: "#120a1c",
      surface: "#1e1230",
      text: "#f6eefc",
      muted: "#a796b8",
      primary: "#ff6fae",
      accent: "#ffd166",
    },
    fonts: { display: "DM Serif Display", body: "Poppins" },
    buttonStyle: "pill",
    effect: "confetti",
  },

  // ── Ornate, illustrated designs. `ornament` switches on the SVG layer (floral corners, arched
  //    title frame, lanterns/garlands, illustrated event timeline); `metallic` is its gold.
  "nikah-blush": {
    preset: "nikah-blush",
    colors: {
      background: "#fdf4f1",
      surface: "#f9e4e4",
      text: "#4a1d2a",
      muted: "#7a5059",
      primary: "#b23a60", // rose: flowers, date badges, hearts, the first name
      accent: "#3d6b4a", // leaf green: foliage and the second name
      metallic: "#a8812f",
    },
    fonts: { display: "Pinyon Script", body: "Lora" },
    buttonStyle: "pill",
    effect: "petals",
    ornament: "floral-arch",
  },
  "haldi-marigold": {
    preset: "haldi-marigold",
    colors: {
      background: "#fff8e4",
      surface: "#fcecbf",
      text: "#3a2308",
      muted: "#74511f",
      primary: "#c2410c", // marigold orange
      accent: "#3f6f1c", // mango-leaf green
      metallic: "#a8740f",
    },
    fonts: { display: "Great Vibes", body: "Lora" },
    buttonStyle: "rounded",
    effect: "petals",
    ornament: "marigold-toran",
  },
};

let seed = 0;
export function sectionId(): string {
  seed += 1;
  return `sec_${Date.now().toString(36)}_${seed}_${Math.random().toString(36).slice(2, 6)}`;
}

export const DEFAULT_CONTENT: Record<SectionType, Record<string, any>> = {
  HERO: {
    eyebrow: "Together with their families",
    nameA: "Bride",
    nameB: "Groom",
    joiner: "&",
    tagline: "Two families, one celebration",
    dateLabel: "Select Wedding Date",
    venueLine: "Enter Venue",
    ctaLabel: "RSVP now",
    ctaHref: "#rsvp",
    image: "",
  },
  COUNTDOWN: { heading: "The countdown begins", target: "" },
  COUPLE: {
    heading: "Meet the couple",
    people: [
      { name: "Bride", role: "The Bride", bio: "Tell your story...", image: "" },
      { name: "Groom", role: "The Groom", bio: "Tell your story...", image: "" },
    ],
  },
  STORY: {
    heading: "Our story",
    chapters: [
      { year: "2024", title: "First met", text: "Tell your story..." },
      { year: "2025", title: "The proposal", text: "Tell your story..." },
      { year: "2026", title: "Forever begins", text: "Tell your story..." },
    ],
  },
  PARENTS: {
    heading: "With the blessings of",
    sides: [
      { label: "Bride's parents", names: "Enter Parent Names" },
      { label: "Groom's parents", names: "Enter Parent Names" },
    ],
  },
  FAMILY: {
    heading: "The families",
    groups: [
      { label: "Bride side", members: [{ name: "Family Member", relation: "Relation" }] },
      { label: "Groom side", members: [{ name: "Family Member", relation: "Relation" }] },
    ],
  },
  EVENTS: {
    heading: "Celebrations",
    items: [
      {
        name: "Wedding Ceremony",
        date: "Select Date",
        time: "10:00 AM",
        venue: "Enter Venue",
        dressCode: "Traditional",
      },
    ],
  },
  SCHEDULE: {
    heading: "Programme",
    days: [
      {
        label: "Wedding Day",
        items: [
          { time: "10:00 AM", title: "Welcome Guests" },
          { time: "11:00 AM", title: "Ceremony" },
        ],
      },
    ],
  },
  VENUE: {
    heading: "The venue",
    name: "Enter Venue",
    city: "City",
    address: "Enter Address",
    note: "Parking available",
    mapsUrl: "",
    image: "",
  },
  MAP: { heading: "Find your way", embedQuery: "Enter Venue", zoom: 15 },
  ACCOMMODATION: {
    heading: "Stay with us",
    hotels: [
      {
        name: "Hotel Name",
        note: "Room block available",
        distance: "Near venue",
        phone: "Enter Phone",
      },
    ],
  },
  TRAVEL: {
    heading: "Getting here",
    tips: [
      { title: "By air", text: "Nearest airport details..." },
      { title: "By train", text: "Nearest railway station details..." },
    ],
  },
  GALLERY: { heading: "Moments", layout: "grid", images: [] },
  VIDEOS: { heading: "Films", items: [{ title: "Save the date", url: "", provider: "youtube" }] },
  RSVP: {
    heading: "Will you join us?",
    note: "Please respond so we can plan our special day.",
    deadline: "Select Deadline",
    collectFood: true,
    collectTravel: true,
  },
  GIFTS: {
    heading: "Your presence is our present",
    note: "If you wish to bless us, registry links are below.",
    links: [{ label: "Registry wishlist", url: "" }],
  },
  UPI_QR: {
    heading: "A digital blessing",
    upiId: "yourname@upi",
    note: "Scan with any UPI app",
    qrImage: "",
  },
  BLESSINGS: { heading: "Blessing wall", note: "Leave a photo, a video or a few kind words." },
  FAQ: {
    heading: "Good to know",
    items: [{ q: "Is there parking available?", a: "Complimentary parking at the venue." }],
  },
  CONTACT: {
    heading: "Reach us",
    people: [{ name: "Contact Person", phone: "Enter Contact Details" }],
  },
  FOOTER: { hashtag: "#YourWedding", note: "We can't wait to celebrate with you.", credit: true },
};

export function createSection(type: SectionType): BuilderSection {
  return {
    id: sectionId(),
    type,
    title: SECTION_META[type].label,
    isVisible: true,
    data: JSON.parse(JSON.stringify(DEFAULT_CONTENT[type])),
    style: { animation: "fade", align: "center", paddingY: 96 },
  };
}

export const builderDocumentSchema = z.object({
  theme: websiteThemeSchema,
  sections: z.array(builderSectionSchema).max(60),
  settings: z.object({
    musicUrl: z.string().max(1000).optional(),
    bgVideoUrl: z.string().max(1000).optional(),
    passcode: z.string().max(50).optional(),
    seoTitle: z.string().max(120).optional(),
    seoDescription: z.string().max(300).optional(),
    ogImageUrl: z.string().max(1000).optional(),
    locale: z.string().max(8).optional(),
    whiteLabelEnabled: z.boolean().optional(),
    /** The design last applied. The builder syncs it to the account's template_id. */
    templateId: z.string().max(120).optional(),
    /** The Assets tab's uploads. Kept in the document so they follow the account to any device. */
    assets: z
      .array(z.object({ url: z.string().max(1000), name: z.string().max(200), at: z.string() }))
      .max(40)
      .optional(),
  }),
});

export type BuilderDocument = z.infer<typeof builderDocumentSchema>;

/**
 * Sample content for a template's card in the marketplace — what the design looks like with
 * real-looking names in it. Purely presentational: it is never written into anyone's website.
 */
export interface TemplatePreview {
  /** The headline names, e.g. "Asha & Rohan" or "Aarav turns 5". */
  names: string;
  /** A short decorative line of symbols shown above the names. */
  motif: string;
  tagline: string;
  date: string;
  venue: string;
}

/**
 * One design in the invitation template marketplace. Adding a template means adding one entry
 * here (and, if it needs a new look, one entry in THEME_PRESETS) — see
 * docs/invitation-templates.md for the full checklist.
 */
export interface WebsiteTemplateDef {
  id: string;
  name: string;
  /** An EventType code from event-types.ts; drives the marketplace filter. */
  eventType: string;
  themePreset: keyof typeof THEME_PRESETS;
  sectionTypes: SectionType[];
  /** Premium designs are an Invitation Pro feature. */
  isPremium?: boolean;
  preview: TemplatePreview;
  /**
   * Templates imported through the Control Center (stored in `invitation_templates`) carry their
   * own theme and full sample sections instead of pointing at a preset and listing section types.
   * Built-in templates leave these unset. Read the theme through `templateTheme()`.
   */
  theme?: WebsiteTheme;
  sections?: BuilderSection[];
  /** True for templates that came from the database rather than this file. */
  custom?: boolean;
}

/** A template's theme: its own (imported templates) or its preset's (built-in ones). */
export function templateTheme(
  tpl: Pick<WebsiteTemplateDef, "themePreset" | "theme">,
): WebsiteTheme {
  return tpl.theme ?? THEME_PRESETS[tpl.themePreset] ?? THEME_PRESETS["royal-gold"]!;
}

export const WEBSITE_TEMPLATES: WebsiteTemplateDef[] = [
  {
    id: "tpl-royal-wedding",
    name: "Royal Gold Wedding",
    eventType: "WEDDING",
    themePreset: "royal-gold",
    preview: {
      names: "Asha & Rohan",
      motif: "✦ ✦ ✦",
      tagline: "Together with their families",
      date: "December 18, 2026",
      venue: "The Leela Palace · Bengaluru",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "COUPLE",
      "PARENTS",
      "STORY",
      "EVENTS",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "ACCOMMODATION",
      "TRAVEL",
      "GALLERY",
      "RSVP",
      "UPI_QR",
      "BLESSINGS",
      "FAQ",
      "CONTACT",
      "FOOTER",
    ],
    isPremium: true,
  },
  {
    id: "tpl-minimal-wedding",
    name: "Minimal Editorial",
    eventType: "WEDDING",
    themePreset: "minimal-white",
    preview: {
      names: "Asha & Rohan",
      motif: "—",
      tagline: "Join us to celebrate our wedding",
      date: "October 24, 2026",
      venue: "Taj West End · Bengaluru",
    },
    sectionTypes: ["HERO", "COUPLE", "STORY", "EVENTS", "VENUE", "GALLERY", "RSVP", "FOOTER"],
  },
  {
    id: "tpl-south-indian",
    name: "Kalyanam Classic",
    eventType: "WEDDING",
    themePreset: "south-indian",
    preview: {
      names: "Vidya & Praveen",
      motif: "❋ ❋ ❋",
      tagline: "Kalyana Mahotsavam",
      date: "November 12, 2026",
      venue: "Grand Chola Palace · Chennai",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "PARENTS",
      "FAMILY",
      "EVENTS",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "ACCOMMODATION",
      "GALLERY",
      "RSVP",
      "BLESSINGS",
      "CONTACT",
      "FOOTER",
    ],
  },
  {
    id: "tpl-nikah",
    name: "Nikah Emerald",
    eventType: "NIKAH",
    themePreset: "muslim-wedding",
    preview: {
      names: "Amina & Tariq",
      motif: "☾ ✦ ☾",
      tagline: "Bismillah hir Rahman nir Rahim",
      date: "January 15, 2027",
      venue: "Royal Convention Center · Hyderabad",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "PARENTS",
      "EVENTS",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "ACCOMMODATION",
      "RSVP",
      "BLESSINGS",
      "CONTACT",
      "FOOTER",
    ],
  },
  {
    id: "tpl-church",
    name: "Cathedral Ivory",
    eventType: "CHURCH_WEDDING",
    themePreset: "christian-wedding",
    preview: {
      names: "Clara & Ethan",
      motif: "✝",
      tagline: "Love is patient, love is kind",
      date: "February 14, 2027",
      venue: "St. Patrick Cathedral · Goa",
    },
    sectionTypes: [
      "HERO",
      "COUPLE",
      "STORY",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "GALLERY",
      "RSVP",
      "GIFTS",
      "FAQ",
      "FOOTER",
    ],
  },
  {
    id: "tpl-engagement",
    name: "Modern Engagement",
    eventType: "ENGAGEMENT",
    themePreset: "modern",
    preview: {
      names: "Meera & Vikram",
      motif: "◇ ◇",
      tagline: "We decided on forever",
      date: "November 28, 2026",
      venue: "JW Marriott Resort · Mumbai",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "COUPLE",
      "STORY",
      "VENUE",
      "MAP",
      "GALLERY",
      "RSVP",
      "FOOTER",
    ],
  },
  {
    id: "tpl-birthday",
    name: "Pastel Birthday",
    eventType: "BIRTHDAY",
    themePreset: "pastel",
    preview: {
      names: "Aarav turns 5",
      motif: "✦ ✦ ✦",
      tagline: "You're invited to a birthday party",
      date: "March 8, 2027",
      venue: "The Play Lounge · Pune",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "GALLERY",
      "RSVP",
      "GIFTS",
      "FOOTER",
    ],
  },
  {
    id: "tpl-corporate",
    name: "Summit Slate",
    eventType: "CORPORATE",
    themePreset: "luxury-black",
    preview: {
      names: "Summit 2027",
      motif: "◆",
      tagline: "Annual leadership summit",
      date: "April 22, 2027",
      venue: "Jio World Centre · Mumbai",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "TRAVEL",
      "RSVP",
      "FAQ",
      "CONTACT",
      "FOOTER",
    ],
  },

  // ── Event-template expansion. One entry per design; see docs/invitation-templates.md.
  {
    id: "tpl-housewarming",
    name: "Griha Pravesh",
    eventType: "HOUSEWARMING",
    themePreset: "marigold",
    preview: {
      names: "The Sharma Family",
      motif: "❋ ❋ ❋",
      tagline: "Bless our new home",
      date: "January 26, 2027",
      venue: "Prestige Lakeside · Bengaluru",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "EVENTS",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "RSVP",
      "CONTACT",
      "FOOTER",
    ],
  },
  {
    id: "tpl-baby-shower",
    name: "Little Blessings",
    eventType: "BABY_SHOWER",
    themePreset: "baby-blush",
    preview: {
      names: "Ananya's Baby Shower",
      motif: "✦ ✦ ✦",
      tagline: "A little one is on the way",
      date: "February 6, 2027",
      venue: "The Garden Café · Pune",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "GALLERY",
      "RSVP",
      "GIFTS",
      "FOOTER",
    ],
  },
  {
    id: "tpl-naming",
    name: "Namkaran",
    eventType: "NAMING_CEREMONY",
    themePreset: "sage-cream",
    preview: {
      names: "Welcoming Baby Ira",
      motif: "❋",
      tagline: "Join us for her naming ceremony",
      date: "March 14, 2027",
      venue: "Family Home · Jaipur",
    },
    sectionTypes: [
      "HERO",
      "PARENTS",
      "EVENTS",
      "VENUE",
      "MAP",
      "GALLERY",
      "RSVP",
      "BLESSINGS",
      "FOOTER",
    ],
  },
  {
    id: "tpl-graduation",
    name: "Cap & Gown",
    eventType: "GRADUATION",
    themePreset: "midnight-navy",
    preview: {
      names: "Riya — Class of 2027",
      motif: "◆ ◆ ◆",
      tagline: "Celebrate the graduate",
      date: "May 29, 2027",
      venue: "The Clubhouse · Delhi",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "STORY",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "GALLERY",
      "RSVP",
      "FOOTER",
    ],
  },
  {
    id: "tpl-festival",
    name: "Festive Lights",
    eventType: "FESTIVAL",
    themePreset: "festive-diya",
    preview: {
      names: "Diwali at Green Acres",
      motif: "✦ ✦ ✦",
      tagline: "An evening of lights, food and music",
      date: "November 8, 2026",
      venue: "Community Lawn · Hyderabad",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "EVENTS",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "GALLERY",
      "RSVP",
      "FAQ",
      "CONTACT",
      "FOOTER",
    ],
  },
  {
    id: "tpl-anniversary",
    name: "Forever & Always",
    eventType: "ANNIVERSARY",
    themePreset: "anniversary-rose",
    preview: {
      names: "Sunita & Raj · 25 Years",
      motif: "◇ ◇",
      tagline: "Celebrating twenty-five years together",
      date: "December 5, 2026",
      venue: "ITC Grand Central · Mumbai",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "STORY",
      "GALLERY",
      "EVENTS",
      "VENUE",
      "MAP",
      "RSVP",
      "BLESSINGS",
      "FOOTER",
    ],
  },
  {
    id: "tpl-mehendi",
    name: "Mehendi Garden",
    eventType: "WEDDING",
    themePreset: "mehendi-garden",
    isPremium: true,
    preview: {
      names: "Nisha & Kabir",
      motif: "❋ ❋ ❋",
      tagline: "Mehendi, music and marigolds",
      date: "January 9, 2027",
      venue: "Samode Bagh · Jaipur",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "COUPLE",
      "EVENTS",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "GALLERY",
      "RSVP",
      "BLESSINGS",
      "FOOTER",
    ],
  },
  {
    id: "tpl-sangeet",
    name: "Sangeet Night",
    eventType: "WEDDING",
    themePreset: "sangeet-night",
    isPremium: true,
    preview: {
      names: "Tara & Arjun",
      motif: "✦ ✦ ✦",
      tagline: "A night of music and dance",
      date: "January 10, 2027",
      venue: "The Oberoi · Udaipur",
    },
    sectionTypes: [
      "HERO",
      "COUNTDOWN",
      "COUPLE",
      "EVENTS",
      "SCHEDULE",
      "VENUE",
      "MAP",
      "VIDEOS",
      "RSVP",
      "GIFTS",
      "FOOTER",
    ],
  },

  // ── Ornate designs: the illustrated timeline (EVENTS with icons + named time slots) is the
  //    centrepiece, so it sits straight after the hero.
  {
    id: "tpl-nikah-blush",
    name: "Nikah Rose Timings",
    eventType: "NIKAH",
    themePreset: "nikah-blush",
    isPremium: true,
    preview: {
      names: "Nadhira & Alamdar",
      motif: "❀ ♡ ❀",
      tagline: "Wedding timings",
      date: "December 27, 2026",
      venue: "Taj Krishna · Hyderabad",
    },
    sectionTypes: [
      "HERO",
      "EVENTS",
      "COUNTDOWN",
      "PARENTS",
      "VENUE",
      "MAP",
      "GALLERY",
      "RSVP",
      "BLESSINGS",
      "FOOTER",
    ],
  },
  {
    id: "tpl-haldi-marigold",
    name: "Haldi Marigold",
    eventType: "WEDDING",
    themePreset: "haldi-marigold",
    isPremium: true,
    preview: {
      names: "Kavya & Ishaan",
      motif: "✿ ✦ ✿",
      tagline: "Haldi, Mehendi & Pheras",
      date: "February 12, 2027",
      venue: "Rambagh Palace · Jaipur",
    },
    sectionTypes: [
      "HERO",
      "EVENTS",
      "COUNTDOWN",
      "COUPLE",
      "FAMILY",
      "VENUE",
      "MAP",
      "GALLERY",
      "RSVP",
      "BLESSINGS",
      "FOOTER",
    ],
  },
];

export function instantiateTemplate(tpl: WebsiteTemplateDef): BuilderDocument {
  return {
    theme: JSON.parse(JSON.stringify(templateTheme(tpl))),
    // Imported templates bring their sample sections (fresh ids, so two sites never share one).
    sections: tpl.sections?.length
      ? tpl.sections.map((sec) => ({ ...JSON.parse(JSON.stringify(sec)), id: sectionId() }))
      : tpl.sectionTypes.map((t) => createSection(t)),
    settings: { locale: "en" },
  };
}

/* ---------- Premium designs (Invitation Pro only) ---------- */

/**
 * Whether an invitation account may use Premium designs: a paid Invitation Pro account. Shared by
 * the marketplace, the builder and the server so all three draw the line in the same place.
 */
/**
 * Whether guests can see website 1. Paying is publishing (customers pay at publish, and the
 * Razorpay webhook marks the site published), so a paid site is live even if the separate publish
 * step never ran. Every screen must use this one rule: the dashboard used to read `status` alone
 * and said "Not published" about a site guests could already open.
 */
export function isInvitationLive(
  acc: { status?: string | null; payment_status?: string | null } | null | undefined,
): boolean {
  return acc?.status === "published" || acc?.payment_status === "paid";
}

export function isInvitationPro(
  acc: { selected_plan?: string | null; payment_status?: string | null } | null | undefined,
): boolean {
  return acc?.selected_plan === "PREMIUM" && acc?.payment_status === "paid";
}

/**
 * Themes that belong to Premium designs only. A theme shared with any Standard template stays
 * open to everyone, so gating the Themes tab can't take away a look a Standard design ships with.
 */
export function premiumOnlyPresetsOf(catalog: readonly WebsiteTemplateDef[]): ReadonlySet<string> {
  const presetOf = (t: WebsiteTemplateDef) => templateTheme(t).preset;
  return new Set(
    catalog
      .filter((t) => t.isPremium)
      .map(presetOf)
      .filter((preset) => !catalog.some((t) => !t.isPremium && presetOf(t) === preset)),
  );
}

export const PREMIUM_ONLY_THEME_PRESETS: ReadonlySet<string> =
  premiumOnlyPresetsOf(WEBSITE_TEMPLATES);

/**
 * Whether an account may *build* with Premium designs: it chose Invitation Pro (paid or not yet).
 * Customers pay when they publish, so someone building their Pro site hasn't paid yet. The price
 * is protected at checkout instead: createInvitationOrder refuses the cheaper Invitation plan
 * while a Premium design is in use (usesPremiumDesign).
 */
export function canUsePremiumDesigns(
  acc: { selected_plan?: string | null } | null | undefined,
): boolean {
  return acc?.selected_plan === "PREMIUM";
}

/**
 * Whether an account's website is currently on a Premium design (template or Premium-only theme).
 * Pass the full catalog (built-in + imported templates) wherever it's available, so an imported
 * Premium template is recognised too.
 */
export function usesPremiumDesign(
  acc: { template_id?: string | null; builder_document?: any } | null | undefined,
  catalog: readonly WebsiteTemplateDef[] = WEBSITE_TEMPLATES,
): boolean {
  const tpl = catalog.find((t) => t.id === acc?.template_id);
  if (tpl?.isPremium) return true;
  const preset = acc?.builder_document?.theme?.preset;
  return typeof preset === "string" && premiumOnlyPresetsOf(catalog).has(preset);
}

export function canUseTemplate(
  tpl: Pick<WebsiteTemplateDef, "isPremium">,
  isPro: boolean,
): boolean {
  return !tpl.isPremium || isPro;
}

export function canUseThemePreset(preset: string, isPro: boolean): boolean {
  return isPro || !PREMIUM_ONLY_THEME_PRESETS.has(preset);
}

/**
 * The design a brand-new site starts with. Always a Standard template, so an Invitation customer
 * never begins on a Premium design they haven't bought (the list's first entry, Royal Gold, is
 * Premium).
 */
export const DEFAULT_TEMPLATE: WebsiteTemplateDef =
  WEBSITE_TEMPLATES.find((t) => !t.isPremium) ?? WEBSITE_TEMPLATES[0]!;

/**
 * The design an account's website is on, for "Active" badges and the Publish page. The stored id
 * when it names a real template. Accounts were created with the column default 'classic', which
 * doesn't exist, so for a site not built yet this is the design it will start from.
 */
export function activeTemplateIdOf(
  storedId: string | null | undefined,
  hasDocument: boolean,
  catalog: readonly Pick<WebsiteTemplateDef, "id">[] = WEBSITE_TEMPLATES,
): string | null {
  if (storedId && catalog.some((t) => t.id === storedId)) return storedId;
  return hasDocument ? null : DEFAULT_TEMPLATE.id;
}

export function defaultDocument(): BuilderDocument {
  return instantiateTemplate(DEFAULT_TEMPLATE);
}

/**
 * A person's displayed role from an event type's form label: "Bride Name" → "Bride",
 * "Mother-to-be Name" → "Mother-to-be", "Partner A Name" → "Partner A". The labels name input
 * fields; shown under a person on the site they read as "BRIDE NAME".
 */
export function roleFromLabel(label: string): string {
  return (
    label
      .replace(/\s*\bName\b/gi, "")
      .replace(/\s+/g, " ")
      .trim() || label
  );
}

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * An event date as guests read it: "Sunday, 6 December 2026". Built by hand, not with
 * toLocaleDateString(undefined, …), so it is identical on every device and on the server — Website 2
 * (made on the server) used to say "December 20, 2026" while Website 1 said "20 December 2026".
 * Returns null when the value isn't one clear date.
 */
export function formatEventDate(value: unknown): string | null {
  const iso = toIsoDate(value);
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAY_NAMES[weekday]}, ${d} ${MONTH_NAMES[m - 1]} ${y}`;
}

const lowerSet = (values: string[]) => new Set(values.map((v) => v.trim().toLowerCase()));
const DATE_PROMPTS = lowerSet([
  "Select Wedding Date",
  "Friday, November 20, 2026", // demo date an older editor injected
  ...Object.values(EVENT_TYPE_CONFIGS).map((c) => `Select ${c.dateLabel}`),
]);
const VENUE_PROMPTS = lowerSet([
  "Enter Venue",
  "The Leela Palace, Bengaluru", // demo venue an older editor injected
  ...Object.values(EVENT_TYPE_CONFIGS).map((c) => `Enter ${c.venueLabel}`),
]);
/** The builder's date prompt for any event type ("Select Birthday Date"…). */
export const isDatePrompt = (v: unknown) =>
  typeof v === "string" && DATE_PROMPTS.has(v.trim().toLowerCase());
/** The builder's venue prompt for any event type ("Enter Party Venue"…). */
export const isVenuePrompt = (v: unknown) =>
  typeof v === "string" && VENUE_PROMPTS.has(v.trim().toLowerCase());

/**
 * Every name prompt the builder can seed: "Bride", "Groom", "Groom-to-be", "Birthday Person Name"…
 * from every event type. Never a real name, so it must never reach guests (it used to: a couple who
 * left the optional partner blank got "Asha & Groom" and #AshaAndGroom on their live site).
 */
const NAME_PROMPTS: ReadonlySet<string> = new Set(
  [
    "Bride",
    "Groom",
    "Bride Name",
    "Groom Name",
    "Partner",
    "Partner B Name",
    ...Object.values(EVENT_TYPE_CONFIGS).flatMap((c) => [
      c.nameAPlaceholder,
      c.nameBPlaceholder ?? "",
      c.nameALabel,
      c.nameBLabel ?? "",
    ]),
  ]
    .filter(Boolean)
    .map((n) => n.trim().toLowerCase()),
);

/** True for an empty name or one of the builder's name prompts. */
export function isNamePrompt(value: unknown): boolean {
  if (typeof value !== "string") return true;
  const t = value.trim();
  return !t || NAME_PROMPTS.has(t.toLowerCase());
}

/** The footer hashtag for these names, ignoring prompts: "#AshaAndRohan", or "#Asha" alone. */
export function hashtagFor(nameA: unknown, nameB: unknown): string {
  const clean = (v: unknown) => (isNamePrompt(v) ? "" : String(v).replace(/\s+/g, ""));
  const a = clean(nameA);
  const b = clean(nameB);
  if (!a && !b) return "";
  return `#${a}${a && b ? "And" : ""}${b}`;
}

export function createDocumentForAccount(acc: any): BuilderDocument {
  const doc = defaultDocument();
  if (!acc) return doc;

  const evtCfg = getEventTypeConfig(acc.event_type);
  const bride = acc.bride_name?.trim() || evtCfg.nameAPlaceholder;
  const groom =
    acc.groom_name?.trim() || (evtCfg.showSecondPerson ? evtCfg.nameBPlaceholder || "" : "");
  const dateStr = formatEventDate(acc.event_date) ?? `Select ${evtCfg.dateLabel}`;
  const venue = acc.venue_address?.trim() || `Enter ${evtCfg.venueLabel}`;
  // Built from real names only: a blank partner used to give "#AshaAndGroom".
  const hashtag = hashtagFor(acc.bride_name, acc.groom_name) || PLACEHOLDERS.HASHTAG;

  doc.sections = doc.sections.map((sec) => {
    if (sec.type === "HERO") {
      return {
        ...sec,
        data: {
          ...sec.data,
          nameA: bride,
          nameB: groom,
          dateLabel: dateStr,
          venueLine: venue,
          tagline: sec.data?.tagline || evtCfg.taglinePlaceholder,
        },
      };
    }
    if (sec.type === "COUPLE") {
      return {
        ...sec,
        data: {
          ...sec.data,
          people: evtCfg.showSecondPerson
            ? [
                {
                  name: bride,
                  role: roleFromLabel(evtCfg.nameALabel),
                  bio: "Tell your story...",
                  image: "",
                },
                {
                  name: groom,
                  role: roleFromLabel(evtCfg.nameBLabel || "Partner"),
                  bio: "Tell your story...",
                  image: "",
                },
              ]
            : [
                {
                  name: bride,
                  role: roleFromLabel(evtCfg.nameALabel),
                  bio: "Tell your story...",
                  image: "",
                },
              ],
        },
      };
    }
    if (sec.type === "COUNTDOWN") {
      return {
        ...sec,
        data: {
          ...sec.data,
          target: acc.event_date || "",
        },
      };
    }
    if (sec.type === "FOOTER") {
      return {
        ...sec,
        data: {
          ...sec.data,
          hashtag: hashtag,
        },
      };
    }
    return sec;
  });

  return doc;
}

/**
 * A person entry inside a COUPLE or CONTACT section's `people` array.
 * Every field is optional — sections are user-edited and may be partially filled.
 */
export type SectionPerson = {
  name?: string;
  role?: string;
  bio?: string;
  image?: string;
  phone?: string;
};

/**
 * `BuilderSection.data` is an open `Record<string, unknown>`, so every read has to
 * narrow. These two readers are the only sanctioned way to pull typed values out of
 * it — they return the declared type or a safe empty value, never a cast.
 */
function readString(data: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = data?.[key];
  return typeof value === "string" ? value : undefined;
}

function readPeople(data: Record<string, unknown> | undefined): SectionPerson[] {
  const value = data?.people;
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is SectionPerson => typeof entry === "object" && entry !== null,
  );
}

/**
 * A real (non-placeholder) hero value always wins. Otherwise fall back to the account
 * column, then to whatever the hero held, then to the seed default.
 *
 * `isPlaceholder` returns true for empty input, so the first branch can only be taken
 * when `heroValue` is a genuine string — the `heroValue &&` guard is what lets the
 * compiler see that, and never changes the outcome.
 */
function resolveHeroValue(
  heroValue: string | undefined,
  accValue: string | null | undefined,
  isPlaceholder: (value: string | undefined) => boolean,
  fallback: string,
): string {
  // Empty means the customer cleared it, and it stays cleared. Switching design used to refill a
  // cleared date or venue from the account (the date as raw "2026-12-06").
  if (typeof heroValue === "string" && heroValue.trim() === "") return "";
  if (heroValue && !isPlaceholder(heroValue)) return heroValue;
  return accValue || heroValue || fallback;
}

/* ---------- Applying a template that carries sample content ---------- */

function collectStrings(value: unknown, out: Set<string>) {
  if (typeof value === "string") {
    const t = value.trim();
    if (t) out.add(t);
  } else if (Array.isArray(value)) {
    for (const v of value) collectStrings(v, out);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) collectStrings(v, out);
  }
}

/**
 * Every text value the builder itself seeds into a new site for this account: the default prompts
 * plus the account's own names, date and venue as createDocumentForAccount writes them. A section
 * holding nothing but these hasn't been written by the customer yet.
 */
function seededStrings(accContext: Parameters<typeof applyTemplateToDocument>[2]): Set<string> {
  const out = new Set<string>();
  for (const data of Object.values(DEFAULT_CONTENT)) collectStrings(data, out);
  for (const sec of createDocumentForAccount(accContext ?? {}).sections)
    collectStrings(sec.data, out);
  for (const v of Object.values(accContext ?? {})) collectStrings(v, out);
  return out;
}

/**
 * An editor prompt the builder seeds, like "Enter Venue", "Select Wedding Date" or "Tell your
 * story...". Kept narrow on purpose: this used to skip ANY text starting with "Enter"/"Select" or
 * ending in "…", so a customer's own "Enter the celebrations with us" or a story ending in an
 * ellipsis counted as empty, and the section was dropped when they switched design.
 */
function isPromptText(t: string): boolean {
  if (/^(enter|select)(\s+[a-z&'-]+){1,3}$/i.test(t)) return true;
  return t.length <= 40 && /(\.\.\.|…)$/.test(t);
}

/** Whether the customer has actually written anything in this section (or added a photo). */
function hasOwnContent(sec: BuilderSection, seeded: Set<string>): boolean {
  // A background they uploaded themselves is their work too.
  for (const bg of [sec.style?.backgroundImage, sec.style?.backgroundVideo]) {
    if (typeof bg === "string" && (bg.startsWith(INVITATION_MEDIA_ROUTE) || bg.startsWith("data:")))
      return true;
  }
  const strings = new Set<string>();
  collectStrings(sec.data, strings);
  for (const t of strings) {
    if (seeded.has(t) || isPromptText(t)) continue;
    return true;
  }
  return false;
}

/** Customer sections go in before the footer, so the footer stays the last thing on the page. */
function insertBeforeFooter(sections: BuilderSection[], extra: BuilderSection[]): void {
  if (!extra.length) return;
  const footerAt = sections.findIndex((s) => s.type === "FOOTER");
  sections.splice(footerAt === -1 ? sections.length : footerAt, 0, ...extra);
}

/**
 * Lay out an imported template's sample sections, keeping the customer's own work:
 *  - each template section takes the customer's content when they've written some in a section of
 *    that type, otherwise the template's sample content (which is the point of these templates);
 *  - the hero, couple, countdown and footer always use the customer's names / date;
 *  - customer sections the template doesn't have are kept if they hold real content, so switching
 *    design never deletes anything they wrote. Untouched seeded sections are dropped.
 */
function mergeContentTemplate(
  current: BuilderSection[],
  templateSections: BuilderSection[],
  theme: WebsiteTheme,
  ctx: {
    bride: string;
    groom: string;
    dateVal: string;
    venue: string;
    accContext: Parameters<typeof applyTemplateToDocument>[2];
  },
): BuilderSection[] {
  const seeded = seededStrings(ctx.accContext);
  const used = new Set<string>();
  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  const fonts = { headingFont: theme.fonts.display, bodyFont: theme.fonts.body };

  const out: BuilderSection[] = templateSections.map((tsec) => {
    const mine = current.find(
      (s) => s.type === tsec.type && !used.has(s.id) && hasOwnContent(s, seeded),
    );
    if (mine) used.add(mine.id);
    const section: BuilderSection = {
      ...clone(tsec),
      id: sectionId(),
      data: clone(mine ? mine.data : tsec.data),
      isVisible: mine ? mine.isVisible : tsec.isVisible,
    };
    const data = section.data as Record<string, any>;

    if (section.type === "HERO") {
      Object.assign(data, {
        nameA: ctx.bride,
        nameB: ctx.groom,
        dateLabel: ctx.dateVal,
        venueLine: ctx.venue,
      });
    }
    if (section.type === "COUPLE" && Array.isArray(data.people)) {
      if (data.people[0]) data.people[0].name = ctx.bride;
      if (data.people[1]) data.people[1].name = ctx.groom;
    }
    if (section.type === "COUNTDOWN") {
      data.target = ctx.accContext?.event_date || (mine ? data.target : "") || "";
    }
    if (section.type === "FOOTER") {
      data.hashtag = hashtagFor(ctx.bride, ctx.groom) || data.hashtag;
    }
    return section;
  });

  insertBeforeFooter(
    out,
    current
      .filter((s) => !used.has(s.id) && s.type !== "HERO" && hasOwnContent(s, seeded))
      .map((s) => ({ ...s, style: { ...s.style, ...fonts } })),
  );
  return out;
}

export function applyTemplateToDocument(
  currentDoc: BuilderDocument,
  tpl: WebsiteTemplateDef,
  accContext?: {
    bride_name?: string | null;
    groom_name?: string | null;
    event_date?: string | null;
    venue_address?: string | null;
    event_type?: string | null;
  },
): BuilderDocument {
  const newTheme: WebsiteTheme = JSON.parse(JSON.stringify(templateTheme(tpl)));

  // 1. Resolve names, date, and venue from existing HERO section in currentDoc OR accContext
  const heroSec = currentDoc.sections?.find((s) => s.type === "HERO");
  const heroNameA = readString(heroSec?.data, "nameA");
  const heroNameB = readString(heroSec?.data, "nameB");
  const heroDate = readString(heroSec?.data, "dateLabel");
  const heroVenue = readString(heroSec?.data, "venueLine");

  const isPlaceholderName = (n?: string) => isNamePrompt(n);
  const isPlaceholderDate = (d?: string) => !d || isDatePrompt(d);
  const isPlaceholderVenue = (v?: string) => !v || isVenuePrompt(v);
  const evtCfg = getEventTypeConfig(accContext?.event_type);

  const bride = resolveHeroValue(heroNameA, accContext?.bride_name, isPlaceholderName, "Bride");
  // No "Groom" fallback: the partner is optional, and single-person events (birthdays…) have none.
  // A wedding hero still holding the "Groom" prompt keeps it for the editor; publish removes it.
  const groom = resolveHeroValue(heroNameB, accContext?.groom_name, isPlaceholderName, "");
  const dateVal = resolveHeroValue(
    heroDate,
    formatEventDate(accContext?.event_date),
    isPlaceholderDate,
    `Select ${evtCfg.dateLabel}`,
  );
  const venue = resolveHeroValue(
    heroVenue,
    accContext?.venue_address,
    isPlaceholderVenue,
    `Enter ${evtCfg.venueLabel}`,
  );

  // Imported templates come with designed sample content — lay that out instead.
  if (tpl.sections?.length) {
    return {
      ...currentDoc,
      theme: newTheme,
      sections: mergeContentTemplate(currentDoc.sections || [], tpl.sections, newTheme, {
        bride,
        groom,
        dateVal,
        venue,
        accContext,
      }),
      settings: { ...(currentDoc.settings ?? {}), templateId: tpl.id },
    };
  }

  // Built-in templates: the site takes exactly the template's sections, in the template's order.
  // This used to keep every current section where it was and only append the types the template
  // was missing, so 17 of 18 designs came out with the wrong sections (the footer mid-page), and
  // switching to a smaller design never removed anything.
  //
  // Content carries over: a section of the same type keeps the customer's text, photos and style
  // (with the new design's fonts). Sections the new design doesn't have are kept, before the
  // footer, only if the customer actually wrote something in them; untouched seeded ones go.
  const seeded = seededStrings(accContext);
  const current = currentDoc.sections || [];
  const used = new Set<string>();
  const fonts = { headingFont: newTheme.fonts.display, bodyFont: newTheme.fonts.body };
  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  const hashtag = hashtagFor(bride, groom) || PLACEHOLDERS.HASHTAG;
  // The countdown needs a real date, not the hero's display text ("Sunday, 20 December 2026").
  const countdownDate = toIsoDate(accContext?.event_date ?? undefined) ?? toIsoDate(dateVal) ?? "";

  const sections: BuilderSection[] = tpl.sectionTypes.map((type) => {
    const mine = current.find((s) => s.type === type && !used.has(s.id));
    if (mine) used.add(mine.id);
    const sec: BuilderSection = mine ? clone(mine) : createSection(type);
    sec.style = { ...sec.style, ...fonts };
    const data = sec.data as Record<string, unknown>;

    if (type === "HERO") {
      Object.assign(data, { nameA: bride, nameB: groom, dateLabel: dateVal, venueLine: venue });
    }
    if (type === "COUPLE") {
      // A new section takes this event's people (one card for a birthday, roles like "Bride"),
      // not the generic Bride/Groom pair.
      const people = mine
        ? readPeople(data)
        : readPeople(
            createDocumentForAccount(accContext ?? {}).sections.find((x) => x.type === "COUPLE")
              ?.data,
          );
      if (people[0]) people[0].name = bride;
      if (people[1]) people[1].name = groom;
      data.people = mine || groom ? people : people.slice(0, 1);
    }
    if (type === "COUNTDOWN") {
      // A target the customer set (possibly with a time) stands; otherwise use the event date.
      data.target = readString(data, "target")?.trim() || countdownDate;
    }
    if (type === "FOOTER") {
      const own = readString(data, "hashtag")?.trim();
      if (!mine || !own || seeded.has(own)) data.hashtag = hashtag;
    }
    return sec;
  });

  insertBeforeFooter(
    sections,
    current
      .filter((s) => !used.has(s.id) && s.type !== "HERO" && hasOwnContent(s, seeded))
      .map((s) => ({ ...clone(s), style: { ...s.style, ...fonts } })),
  );

  return {
    ...currentDoc,
    theme: newTheme,
    sections,
    // Guarantee settings exists. This spread only carries it through when the incoming
    // document already had one, and a document arriving without it crashed template
    // selection outright: the builder topbar, left sidebar and right sidebar all read
    // `settings.seoTitle` unguarded, so preview and builder both died with
    // "Cannot read properties of undefined (reading 'seoTitle')".
    // templateId records the design so the builder can keep the account's template_id in step.
    settings: { ...(currentDoc.settings ?? {}), templateId: tpl.id },
  };
}

/**
 * Fill a document's names, date and venue from the account — but only where the document still
 * holds a *prompt* ("Bride", "Enter Venue", "Select Wedding Date") or never had the field at all.
 *
 * An empty string means the customer cleared the field, and it stays cleared. This used to treat
 * empty like a prompt and refill it from the account (or with a literal "Bride"/"Groom"), so
 * anything removed came back every time the builder reopened. It also never injects invented
 * values (it used to set a fallback countdown of 25 Dec 2026).
 */
export function syncDocumentWithAccount(doc: BuilderDocument, acc?: any): BuilderDocument {
  if (!doc) return doc;
  if (!acc) return doc;

  const text = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
  /**
   * Replace `cur` with the account value only if `cur` is missing or is a known prompt. An empty
   * string is a field the customer cleared and is never refilled.
   */
  const fill = (cur: unknown, accVal: string | null, isPrompt: (v: string) => boolean) => {
    const missing = cur === undefined || cur === null;
    const prompt = typeof cur === "string" && cur.trim() !== "" && isPrompt(cur);
    if ((missing || prompt) && accVal) return accVal;
    return missing ? "" : cur;
  };

  const updatedDoc = JSON.parse(JSON.stringify(doc));

  const bride = text(acc.bride_name);
  const groom = text(acc.groom_name);
  const venue = text(acc.venue_address);
  const eventDate = text(acc.event_date);
  const dateLabel = formatEventDate(eventDate);

  updatedDoc.sections = (updatedDoc.sections || []).map((sec: any) => {
    const data = sec.data ?? {};

    if (sec.type === "HERO") {
      return {
        ...sec,
        data: {
          ...data,
          nameA: fill(data.nameA, bride, isNamePrompt),
          nameB: fill(data.nameB, groom, isNamePrompt),
          dateLabel: fill(data.dateLabel, dateLabel, isDatePrompt),
          venueLine: fill(data.venueLine, venue, isVenuePrompt),
        },
      };
    }

    if (sec.type === "COUNTDOWN") {
      // The countdown's own date wins; the account date only fills one that was never set.
      return { ...sec, data: { ...data, target: text(data.target) ?? eventDate ?? "" } };
    }

    if (sec.type === "VENUE") {
      // The Venue section's field is `name`. This used to write a `venueName` key nothing reads,
      // so the account's venue never appeared and the section stayed on prompts (hidden when
      // published). The stray key is removed so it stops showing up as an extra editor field.
      const { venueName: _stray, ...rest } = data;
      void _stray;
      return { ...sec, data: { ...rest, name: fill(rest.name, venue, isVenuePrompt) } };
    }

    if (sec.type === "MAP") {
      // Without this the map searched for the literal "Enter Venue" and showed a random place.
      return {
        ...sec,
        data: { ...data, embedQuery: fill(data.embedQuery, venue, isVenuePrompt) },
      };
    }

    if (sec.type === "COUPLE" && Array.isArray(data.people)) {
      const people = data.people.map((p: any, idx: number) =>
        idx === 0
          ? { ...p, name: fill(p?.name, bride, isNamePrompt) }
          : idx === 1
            ? { ...p, name: fill(p?.name, groom, isNamePrompt) }
            : p,
      );
      return { ...sec, data: { ...data, people } };
    }

    return sec;
  });

  return updatedDoc;
}
