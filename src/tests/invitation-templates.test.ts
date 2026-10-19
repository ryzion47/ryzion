/**
 * Guard rails for the invitation template catalogue. Adding a template is a data change (see
 * docs/invitation-templates.md); these tests are what stop a typo or an unreadable colour scheme
 * from reaching the marketplace.
 */
import { describe, expect, test } from "vitest";
import {
  BODY_FONTS,
  DISPLAY_FONTS,
  SECTION_TYPES,
  THEME_PRESETS,
  WEBSITE_TEMPLATES,
  roleFromLabel,
} from "@/lib/builder-types";
import { getEventTypeConfig } from "@/lib/event-types";

/** WCAG 2.x relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const n = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(n.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("WEBSITE_TEMPLATES", () => {
  test("ids are unique", () => {
    const ids = WEBSITE_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test.each(WEBSITE_TEMPLATES.map((t) => [t.id, t] as const))(
    "%s is complete and consistent",
    (_id, t) => {
      expect(THEME_PRESETS[t.themePreset], `unknown themePreset ${t.themePreset}`).toBeDefined();
      expect(t.sectionTypes.length).toBeGreaterThan(0);
      for (const s of t.sectionTypes) expect(SECTION_TYPES).toContain(s);
      expect(t.sectionTypes[0]).toBe("HERO");
      expect(t.sectionTypes).toContain("RSVP");
      expect(t.sectionTypes[t.sectionTypes.length - 1]).toBe("FOOTER");
      for (const field of ["names", "motif", "tagline", "date", "venue"] as const) {
        expect(t.preview[field].trim(), `${t.id} preview.${field}`).not.toBe("");
      }
    },
  );

  test("every template's event type is one the product knows (or a wedding variant)", () => {
    for (const t of WEBSITE_TEMPLATES) {
      const cfg = getEventTypeConfig(t.eventType);
      const known = cfg.code === t.eventType || t.eventType.endsWith("WEDDING");
      expect(known, `${t.id}: unknown eventType ${t.eventType}`).toBe(true);
    }
  });

  test("the catalogue covers more than weddings", () => {
    const kinds = new Set(WEBSITE_TEMPLATES.map((t) => getEventTypeConfig(t.eventType).code));
    expect(kinds.size).toBeGreaterThanOrEqual(8);
  });
});

describe("THEME_PRESETS", () => {
  test.each(Object.entries(THEME_PRESETS))("%s is readable", (_name, theme) => {
    const { background, surface, text, primary } = theme.colors;
    // Body text: WCAG AA for normal text, on both page and card surfaces.
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
    // Primary drives headings' accents and buttons: AA for large text / UI components.
    expect(contrast(primary, background)).toBeGreaterThanOrEqual(3);
  });

  test.each(Object.entries(THEME_PRESETS))("%s uses fonts the builder offers", (_name, theme) => {
    expect(DISPLAY_FONTS as readonly string[]).toContain(theme.fonts.display);
    expect(BODY_FONTS as readonly string[]).toContain(theme.fonts.body);
  });
});

describe("roleFromLabel", () => {
  test.each([
    ["Bride Name", "Bride"],
    ["Groom-to-be Name", "Groom-to-be"],
    ["Partner A Name", "Partner A"],
    ["Host / Family Name", "Host / Family"],
    ["Birthday Person", "Birthday Person"],
    ["Partner", "Partner"],
  ])("%s → %s", (label, role) => {
    expect(roleFromLabel(label)).toBe(role);
  });
});
