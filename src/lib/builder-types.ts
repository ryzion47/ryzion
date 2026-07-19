import { z } from "zod";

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
  EVENTS: { label: "Wedding Events", description: "Ceremony cards with dress codes", icon: "calendar-heart" },
  SCHEDULE: { label: "Schedule", description: "Day-by-day programme", icon: "list-ordered" },
  VENUE: { label: "Venue", description: "Where it happens", icon: "landmark" },
  MAP: { label: "Google Maps", description: "Embedded directions", icon: "map-pin" },
  ACCOMMODATION: { label: "Accommodation", description: "Hotels & room blocks", icon: "bed-double" },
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

export const DISPLAY_FONTS = [
  "Playfair Display",
  "Cormorant Garamond",
  "DM Serif Display",
  "Great Vibes",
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
  }),
  fonts: z.object({ display: z.string(), body: z.string() }),
  buttonStyle: z.enum(["pill", "rounded", "sharp"]),
  effect: z.enum(SITE_EFFECTS),
  customCss: z.string().max(20000).optional(),
  favicon: z.string().max(1000).optional(),
});

export type WebsiteTheme = z.infer<typeof websiteThemeSchema>;

export const THEME_PRESETS: Record<string, WebsiteTheme> = {
  "royal-gold": {
    preset: "royal-gold",
    colors: { background: "#16121f", surface: "#221b30", text: "#f5efe2", muted: "#a99d8a", primary: "#d4a53f", accent: "#a1445f" },
    fonts: { display: "Playfair Display", body: "Inter" },
    buttonStyle: "pill",
    effect: "petals",
  },
  "minimal-white": {
    preset: "minimal-white",
    colors: { background: "#fdfdfb", surface: "#f4f2ec", text: "#1c1b18", muted: "#79766d", primary: "#8b6f47", accent: "#43403a" },
    fonts: { display: "Cormorant Garamond", body: "Karla" },
    buttonStyle: "sharp",
    effect: "none",
  },
  floral: {
    preset: "floral",
    colors: { background: "#fff7f4", surface: "#ffe9e4", text: "#43272b", muted: "#96706f", primary: "#c96f7b", accent: "#7d9d72" },
    fonts: { display: "Great Vibes", body: "Lora" },
    buttonStyle: "pill",
    effect: "petals",
  },
  "luxury-black": {
    preset: "luxury-black",
    colors: { background: "#0a0a0c", surface: "#151519", text: "#ece9e2", muted: "#8b887f", primary: "#c9a962", accent: "#8f8f9c" },
    fonts: { display: "Cinzel", body: "Montserrat" },
    buttonStyle: "sharp",
    effect: "none",
  },
  "south-indian": {
    preset: "south-indian",
    colors: { background: "#fff9ec", surface: "#fdeecb", text: "#4a2410", muted: "#8c6a4f", primary: "#b5451b", accent: "#0f6b4f" },
    fonts: { display: "Marcellus", body: "Mukta" },
    buttonStyle: "rounded",
    effect: "petals",
  },
  "muslim-wedding": {
    preset: "muslim-wedding",
    colors: { background: "#0d1f1a", surface: "#15302a", text: "#eef4ee", muted: "#93a89b", primary: "#c8a951", accent: "#3f8f6e" },
    fonts: { display: "Amita", body: "Mukta" },
    buttonStyle: "rounded",
    effect: "none",
  },
  "christian-wedding": {
    preset: "christian-wedding",
    colors: { background: "#fbfbfd", surface: "#eef0f6", text: "#232634", muted: "#6f7385", primary: "#7688b5", accent: "#b7a463" },
    fonts: { display: "DM Serif Display", body: "Inter" },
    buttonStyle: "rounded",
    effect: "confetti",
  },
  modern: {
    preset: "modern",
    colors: { background: "#101014", surface: "#1a1a21", text: "#f2f2f4", muted: "#8e8e99", primary: "#e0635f", accent: "#5f8fe0" },
    fonts: { display: "DM Serif Display", body: "Poppins" },
    buttonStyle: "pill",
    effect: "confetti",
  },
  classic: {
    preset: "classic",
    colors: { background: "#f8f5ef", surface: "#efe9dd", text: "#2a2620", muted: "#7a7264", primary: "#7d1f2e", accent: "#9c7c3c" },
    fonts: { display: "Playfair Display", body: "Lora" },
    buttonStyle: "rounded",
    effect: "none",
  },
  pastel: {
    preset: "pastel",
    colors: { background: "#fdf6fb", surface: "#f4e6f2", text: "#3d3244", muted: "#8f7f96", primary: "#b287c6", accent: "#7fb0a8" },
    fonts: { display: "Cormorant Garamond", body: "Poppins" },
    buttonStyle: "pill",
    effect: "petals",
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
    nameA: "Asha",
    nameB: "Rohan",
    joiner: "&",
    tagline: "Two families, one celebration",
    dateLabel: "Thursday, 20 August 2026",
    venueLine: "The Leela Palace, Bengaluru",
    ctaLabel: "RSVP now",
    ctaHref: "#rsvp",
    image: "",
  },
  COUNTDOWN: { heading: "The countdown begins", target: "" },
  COUPLE: {
    heading: "Meet the couple",
    people: [
      { name: "Asha Sharma", role: "The Bride", bio: "Architect, chai enthusiast, keeper of the family playlist.", image: "" },
      { name: "Rohan Mehta", role: "The Groom", bio: "Engineer, amateur chef, loses every argument to Asha happily.", image: "" },
    ],
  },
  STORY: {
    heading: "Our story",
    chapters: [
      { year: "2019", title: "First met", text: "A rainy evening, a shared cab, and a conversation that refused to end." },
      { year: "2021", title: "The yes", text: "On a trek at sunrise, the question was asked — and answered instantly." },
      { year: "2026", title: "Forever begins", text: "And now we begin our forever, with you beside us." },
    ],
  },
  PARENTS: {
    heading: "With the blessings of",
    sides: [
      { label: "Bride's parents", names: "Mrs. Sunita & Mr. Rajesh Sharma" },
      { label: "Groom's parents", names: "Mrs. Kavita & Mr. Anil Mehta" },
    ],
  },
  FAMILY: {
    heading: "The families",
    groups: [
      { label: "Bride side", members: [{ name: "Priya Sharma", relation: "Sister" }, { name: "Aarav Sharma", relation: "Brother" }] },
      { label: "Groom side", members: [{ name: "Neha Mehta", relation: "Sister" }, { name: "Dadi Mehta", relation: "Grandmother" }] },
    ],
  },
  EVENTS: {
    heading: "Celebrations",
    items: [
      { name: "Haldi", date: "18 Aug", time: "10:00 AM", venue: "Sharma Residence", dressCode: "Shades of yellow" },
      { name: "Sangeet", date: "19 Aug", time: "7:00 PM", venue: "The Leela Palace — Lawns", dressCode: "Sparkle & shine" },
      { name: "Wedding", date: "20 Aug", time: "11:15 AM Muhurtham", venue: "Grand Ballroom", dressCode: "Traditional" },
    ],
  },
  SCHEDULE: {
    heading: "Programme",
    days: [
      {
        label: "Day 1 — 19 August",
        items: [
          { time: "7:00 PM", title: "Welcome drinks" },
          { time: "8:00 PM", title: "Sangeet performances" },
          { time: "10:00 PM", title: "Dinner & dancing" },
        ],
      },
    ],
  },
  VENUE: {
    heading: "The venue",
    name: "The Leela Palace",
    city: "Bengaluru",
    address: "23 HAL Old Airport Rd, Kodihalli, Bengaluru 560008",
    note: "Valet parking · Rooms blocked for guests",
    mapsUrl: "https://maps.google.com/?q=The+Leela+Palace+Bengaluru",
    image: "",
  },
  MAP: { heading: "Find your way", embedQuery: "The Leela Palace Bengaluru", zoom: 15 },
  ACCOMMODATION: {
    heading: "Stay with us",
    hotels: [
      { name: "The Leela Palace", note: "Room block — quote SHARMA-MEHTA", distance: "At the venue", phone: "+91 80 2521 1234" },
      { name: "Taj MG Road", note: "10 rooms reserved", distance: "4.5 km", phone: "+91 80 6660 4444" },
    ],
  },
  TRAVEL: {
    heading: "Getting here",
    tips: [
      { title: "By air", text: "Kempegowda International (BLR) is 40 km away — allow 90 minutes by cab." },
      { title: "By train", text: "Bengaluru City Junction (SBC) is 9 km from the venue." },
      { title: "Around town", text: "Uber/Ola work everywhere; the venue has a taxi desk." },
    ],
  },
  GALLERY: { heading: "Moments", layout: "grid", images: [] },
  VIDEOS: { heading: "Films", items: [{ title: "Save the date", url: "", provider: "youtube" }] },
  RSVP: {
    heading: "Will you join us?",
    note: "Please respond by 1 August so we can plan the feast, the rooms and the dance floor.",
    deadline: "1 August 2026",
    collectFood: true,
    collectTravel: true,
  },
  GIFTS: {
    heading: "Your presence is our present",
    note: "If you wish to bless us, our registry links are below.",
    links: [{ label: "Amazon wishlist", url: "" }],
  },
  UPI_QR: { heading: "A digital blessing", upiId: "asha@upi", note: "Scan with any UPI app", qrImage: "" },
  BLESSINGS: { heading: "Blessing wall", note: "Leave a photo, a video or a few kind words — we'll treasure them all." },
  FAQ: {
    heading: "Good to know",
    items: [
      { q: "Can I bring my children?", a: "Absolutely — there's a kids' corner with a nanny at the reception." },
      { q: "Is there parking?", a: "Yes, complimentary valet at the main porch." },
    ],
  },
  CONTACT: {
    heading: "Reach us",
    people: [
      { name: "Priya (Bride's sister)", phone: "+91 98765 43210" },
      { name: "Karan (Groom's cousin)", phone: "+91 91234 56789" },
    ],
  },
  FOOTER: { hashtag: "#AshaWedsRohan", note: "We can't wait to celebrate with you.", credit: true },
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
  }),
});

export type BuilderDocument = z.infer<typeof builderDocumentSchema>;

export interface WebsiteTemplateDef {
  id: string;
  name: string;
  eventType: string;
  themePreset: keyof typeof THEME_PRESETS;
  sectionTypes: SectionType[];
  isPremium?: boolean;
}

export const WEBSITE_TEMPLATES: WebsiteTemplateDef[] = [
  {
    id: "tpl-royal-wedding",
    name: "Royal Gold Wedding",
    eventType: "WEDDING",
    themePreset: "royal-gold",
    sectionTypes: ["HERO", "COUNTDOWN", "COUPLE", "PARENTS", "STORY", "EVENTS", "SCHEDULE", "VENUE", "MAP", "ACCOMMODATION", "TRAVEL", "GALLERY", "RSVP", "UPI_QR", "BLESSINGS", "FAQ", "CONTACT", "FOOTER"],
    isPremium: true,
  },
  {
    id: "tpl-minimal-wedding",
    name: "Minimal Editorial",
    eventType: "WEDDING",
    themePreset: "minimal-white",
    sectionTypes: ["HERO", "COUPLE", "STORY", "EVENTS", "VENUE", "GALLERY", "RSVP", "FOOTER"],
  },
  {
    id: "tpl-south-indian",
    name: "Kalyanam Classic",
    eventType: "WEDDING",
    themePreset: "south-indian",
    sectionTypes: ["HERO", "COUNTDOWN", "PARENTS", "FAMILY", "EVENTS", "SCHEDULE", "VENUE", "MAP", "ACCOMMODATION", "GALLERY", "RSVP", "BLESSINGS", "CONTACT", "FOOTER"],
  },
  {
    id: "tpl-nikah",
    name: "Nikah Emerald",
    eventType: "NIKAH",
    themePreset: "muslim-wedding",
    sectionTypes: ["HERO", "COUNTDOWN", "PARENTS", "EVENTS", "SCHEDULE", "VENUE", "MAP", "ACCOMMODATION", "RSVP", "BLESSINGS", "CONTACT", "FOOTER"],
  },
  {
    id: "tpl-church",
    name: "Cathedral Ivory",
    eventType: "CHURCH_WEDDING",
    themePreset: "christian-wedding",
    sectionTypes: ["HERO", "COUPLE", "STORY", "SCHEDULE", "VENUE", "MAP", "GALLERY", "RSVP", "GIFTS", "FAQ", "FOOTER"],
  },
  {
    id: "tpl-engagement",
    name: "Modern Engagement",
    eventType: "ENGAGEMENT",
    themePreset: "modern",
    sectionTypes: ["HERO", "COUNTDOWN", "COUPLE", "STORY", "VENUE", "MAP", "GALLERY", "RSVP", "FOOTER"],
  },
  {
    id: "tpl-birthday",
    name: "Pastel Birthday",
    eventType: "BIRTHDAY",
    themePreset: "pastel",
    sectionTypes: ["HERO", "COUNTDOWN", "SCHEDULE", "VENUE", "MAP", "GALLERY", "RSVP", "GIFTS", "FOOTER"],
  },
  {
    id: "tpl-corporate",
    name: "Summit Slate",
    eventType: "CORPORATE",
    themePreset: "luxury-black",
    sectionTypes: ["HERO", "COUNTDOWN", "SCHEDULE", "VENUE", "MAP", "TRAVEL", "FAQ", "CONTACT", "FOOTER"],
  },
];

export function instantiateTemplate(tpl: WebsiteTemplateDef): BuilderDocument {
  return {
    theme: JSON.parse(JSON.stringify(THEME_PRESETS[tpl.themePreset])),
    sections: tpl.sectionTypes.map((t) => createSection(t)),
    settings: { locale: "en" },
  };
}

export function defaultDocument(): BuilderDocument {
  return instantiateTemplate(WEBSITE_TEMPLATES[0]!);
}
