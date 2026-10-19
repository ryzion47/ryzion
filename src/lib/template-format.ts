/**
 * The portable file format for invitation templates, and the checks a template must pass before
 * it can reach the marketplace.
 *
 * A template file is plain JSON:
 *
 *   {
 *     "format": "ryzion-invitation-template",
 *     "version": 1,
 *     "template": { name, eventType, isPremium, preview, theme, sections }
 *   }
 *
 * `theme` and `sections` are exactly what the builder saves for a website, so the way to make one
 * is to design a real site in the builder and export it from the Control Center (Templates tab).
 * Importing runs the same checks the built-in catalogue is held to in
 * src/tests/invitation-templates.test.ts, so a hand-edited file can't ship an unreadable design.
 *
 * Pure module — shared by the server functions, the Control Center and the tests.
 */
import { z } from "zod";
import {
  BODY_FONTS,
  DISPLAY_FONTS,
  builderSectionSchema,
  websiteThemeSchema,
  type BuilderSection,
  type TemplatePreview,
  type WebsiteTemplateDef,
  type WebsiteTheme,
} from "./builder-types";
import { EVENT_TYPES } from "./event-types";

export const TEMPLATE_FILE_FORMAT = "ryzion-invitation-template";
export const TEMPLATE_FILE_VERSION = 1;

const previewSchema = z.object({
  names: z.string().trim().min(1).max(80),
  motif: z.string().trim().min(1).max(40),
  tagline: z.string().trim().min(1).max(120),
  date: z.string().trim().min(1).max(60),
  venue: z.string().trim().min(1).max(80),
});

export const templateContentSchema = z.object({
  name: z.string().trim().min(2).max(60),
  eventType: z.string().trim().min(2).max(40),
  isPremium: z.boolean().default(false),
  preview: previewSchema,
  theme: websiteThemeSchema,
  sections: z.array(builderSectionSchema).min(2).max(40),
});

export type TemplateContent = z.infer<typeof templateContentSchema>;

export const templateFileSchema = z.object({
  format: z.literal(TEMPLATE_FILE_FORMAT),
  version: z.literal(TEMPLATE_FILE_VERSION),
  template: templateContentSchema,
});

export type TemplateFile = z.infer<typeof templateFileSchema>;

/** A row of the `invitation_templates` table. */
export interface InvitationTemplateRow {
  id: string;
  name: string;
  event_type: string;
  is_premium: boolean;
  status: "draft" | "published";
  preview: TemplatePreview;
  theme: WebsiteTheme;
  sections: BuilderSection[];
  created_at?: string;
  updated_at?: string;
}

/** Turn a stored template into a catalogue entry the builder and marketplace understand. */
export function rowToTemplateDef(row: InvitationTemplateRow): WebsiteTemplateDef {
  return {
    id: row.id,
    name: row.name,
    eventType: row.event_type,
    themePreset: row.theme.preset,
    sectionTypes: row.sections.map((s) => s.type),
    isPremium: row.is_premium,
    preview: row.preview,
    theme: row.theme,
    sections: row.sections,
    custom: true,
  };
}

export function toTemplateFile(row: InvitationTemplateRow): TemplateFile {
  return {
    format: TEMPLATE_FILE_FORMAT,
    version: TEMPLATE_FILE_VERSION,
    template: {
      name: row.name,
      eventType: row.event_type,
      isPremium: row.is_premium,
      preview: row.preview,
      theme: row.theme,
      sections: row.sections,
    },
  };
}

/** Stable id for an imported template; custom- keeps it from ever colliding with a built-in id. */
export function customTemplateId(name: string, taken: ReadonlySet<string> = new Set()): string {
  const base =
    "custom-" +
    (name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "template");
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

/* ---------- Design checks ---------- */

/** WCAG 2.x relative luminance of a #rgb / #rrggbb colour, or null if it isn't one. */
function luminance(hex: string): number | null {
  let n = hex.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(n)) n = n.replace(/./g, (c) => c + c);
  if (!/^[0-9a-f]{6}$/i.test(n)) return null;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(n.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrastRatio(a: string, b: string): number | null {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Hosts a published invitation may load images from (mirrors img-src in csp.server.ts). */
const IMAGE_HOSTS = [
  /^https:\/\/[a-z0-9-]+\.supabase\.co\//i,
  /^https:\/\/([a-z0-9-]+\.)*backblazeb2\.com\//i,
  /^https:\/\/cdn(-dev)?\.ryzionos\.com\//i,
  /^https:\/\/([a-z0-9-]+\.)*unsplash\.com\//i,
];

export function isAllowedImageUrl(url: string): boolean {
  return url.startsWith("/") || IMAGE_HOSTS.some((re) => re.test(url));
}

const IMAGE_KEYS = /^(image|images|backgroundImage|qrImage|photo|src|url|cover|poster)$/i;

/** Every string under an image-ish key, with where it was found. */
function imageUrls(value: unknown, path: string, out: { path: string; url: string }[]) {
  if (Array.isArray(value)) {
    value.forEach((v, i) => imageUrls(v, `${path}[${i}]`, out));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      const p = path ? `${path}.${k}` : k;
      if (IMAGE_KEYS.test(k) && typeof v === "string" && /^https?:\/\//i.test(v)) {
        out.push({ path: p, url: v });
      } else if (k === "images" && Array.isArray(v)) {
        v.forEach((u, i) => {
          if (typeof u === "string" && /^https?:\/\//i.test(u))
            out.push({ path: `${p}[${i}]`, url: u });
          else imageUrls(u, `${p}[${i}]`, out);
        });
      } else {
        imageUrls(v, p, out);
      }
    }
  }
}

/**
 * Everything wrong with a template's design, as human-readable problems (empty = good to go).
 * Same rules the built-in catalogue is tested against.
 */
export function validateTemplateContent(t: TemplateContent): string[] {
  const problems: string[] = [];
  const types = t.sections.map((s) => s.type);

  if (types[0] !== "HERO") problems.push("The first section must be the Hero (names and date).");
  if (types[types.length - 1] !== "FOOTER") problems.push("The last section must be the Footer.");
  if (!types.includes("RSVP")) problems.push("Add an RSVP section — guests need a way to reply.");
  if (types.filter((x) => x === "HERO").length > 1)
    problems.push("Only one Hero section is allowed.");

  if (!(DISPLAY_FONTS as readonly string[]).includes(t.theme.fonts.display)) {
    problems.push(`Heading font "${t.theme.fonts.display}" isn't one the builder offers.`);
  }
  if (!(BODY_FONTS as readonly string[]).includes(t.theme.fonts.body)) {
    problems.push(`Body font "${t.theme.fonts.body}" isn't one the builder offers.`);
  }

  const { background, surface, text, primary } = t.theme.colors;
  const check = (fg: string, bg: string, min: number, what: string) => {
    const ratio = contrastRatio(fg, bg);
    if (ratio === null) problems.push(`${what}: colours must be hex codes like #1f2937.`);
    else if (ratio < min) {
      problems.push(`${what} is too hard to read (${ratio.toFixed(2)}:1, needs ${min}:1).`);
    }
  };
  check(text, background, 4.5, "Text on the page background");
  check(text, surface, 4.5, "Text on cards");
  check(primary, background, 3, "The primary colour on the background");

  if (
    !(EVENT_TYPES as readonly string[]).includes(t.eventType) &&
    !t.eventType.endsWith("WEDDING")
  ) {
    problems.push(`Unknown event type "${t.eventType}".`);
  }

  const found: { path: string; url: string }[] = [];
  t.sections.forEach((s, i) => {
    imageUrls(s.data, `section ${i + 1} (${s.type})`, found);
    imageUrls(s.style, `section ${i + 1} (${s.type}) style`, found);
  });
  for (const { path, url } of found) {
    if (!isAllowedImageUrl(url)) {
      problems.push(
        `${path}: images must be uploaded to Ryzion (not linked from ${safeHost(url)}).`,
      );
    }
  }
  return problems;
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "another site";
  }
}

/**
 * Parse a template file someone picked. Returns the template, or the reasons it can't be used.
 */
export function parseTemplateFile(
  raw: unknown,
): { ok: true; template: TemplateContent } | { ok: false; problems: string[] } {
  let json = raw;
  if (typeof raw === "string") {
    try {
      json = JSON.parse(raw);
    } catch {
      return { ok: false, problems: ["This isn't a valid JSON file."] };
    }
  }
  const parsed = templateFileSchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues.slice(0, 5).map((i) => {
      const where = i.path.join(".");
      return where ? `${where}: ${i.message}` : i.message;
    });
    return { ok: false, problems: ["This isn't a Ryzion invitation template file.", ...first] };
  }
  const problems = validateTemplateContent(parsed.data.template);
  return problems.length ? { ok: false, problems } : { ok: true, template: parsed.data.template };
}
