/**
 * Guard rails for the invitation template catalogue. Adding a template is a data change (see
 * docs/invitation-templates.md); these tests are what stop a typo or an unreadable colour scheme
 * from reaching the marketplace.
 */
import { describe, expect, test } from "vitest";
import {
  BODY_FONTS,
  DISPLAY_FONTS,
  EVENT_ICONS,
  SECTION_TYPES,
  SITE_ORNAMENTS,
  readEventSlots,
  resolveEventIcon,
  THEME_PRESETS,
  WEBSITE_TEMPLATES,
  roleFromLabel,
  DEFAULT_TEMPLATE,
  PREMIUM_ONLY_THEME_PRESETS,
  canUseTemplate,
  canUseThemePreset,
  defaultDocument,
  isInvitationPro,
  canUsePremiumDesigns,
  usesPremiumDesign,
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

describe("ornate designs", () => {
  const ornate = Object.values(THEME_PRESETS).filter((t) => t.ornament && t.ornament !== "none");

  test("ornaments are opt-in, and every value is one the renderer knows", () => {
    expect(ornate.length).toBeGreaterThanOrEqual(2);
    for (const t of Object.values(THEME_PRESETS)) {
      if (t.ornament) expect(SITE_ORNAMENTS).toContain(t.ornament);
    }
    // The designs that existed before ornaments must keep looking exactly as they did.
    for (const preset of ["royal-gold", "floral", "muslim-wedding", "mehendi-garden"]) {
      expect(THEME_PRESETS[preset]!.ornament).toBeUndefined();
    }
  });

  test.each(ornate.map((t) => [t.preset, t] as const))(
    "%s has a gold that reads as a frame on its background",
    (_name, t) => {
      expect(t.colors.metallic).toBeDefined();
      expect(contrast(t.colors.metallic!, t.colors.background)).toBeGreaterThanOrEqual(3);
    },
  );

  test("templates on an ornate theme are Premium and lead with the event timeline", () => {
    const tpls = WEBSITE_TEMPLATES.filter((t) => THEME_PRESETS[t.themePreset]?.ornament);
    expect(tpls.length).toBeGreaterThanOrEqual(2);
    for (const t of tpls) {
      expect(t.isPremium).toBe(true);
      expect(t.sectionTypes).toContain("EVENTS");
    }
  });
});

describe("event time slots and illustrations", () => {
  test("a legacy single time reads as one unlabelled slot", () => {
    expect(readEventSlots({ time: "10:00 AM" })).toEqual([{ label: "", time: "10:00 AM" }]);
    expect(readEventSlots({ time: "" })).toEqual([]);
    expect(readEventSlots(null)).toEqual([]);
  });

  test("slots win over a leftover time, even when empty", () => {
    expect(readEventSlots({ time: "9 AM", slots: [] })).toEqual([]);
    expect(
      readEventSlots({ slots: [{ label: "Julwa", time: "2 PM" }, { time: 5 }, "junk"] }),
    ).toEqual([
      { label: "Julwa", time: "2 PM" },
      { label: "", time: "" },
    ]);
  });

  test.each([
    ["Haldi kutne ki rasam", "haldi-bowl"],
    ["Chor haldi", "haldi-pot"],
    ["Nikaah", "rings"],
    ["Valima", "dome"],
    ["Mehendi", "mehendi"],
    ["Sangeet Night", "music"],
    ["Wedding Ceremony", "mandap"],
    ["Something else", "calendar"],
  ])("guesses an illustration for %j", (name, icon) => {
    expect(resolveEventIcon("auto", name)).toBe(icon);
    expect(resolveEventIcon(undefined, name)).toBe(icon);
  });

  test("a chosen illustration wins; an unknown one falls back to the guess", () => {
    expect(resolveEventIcon("cake", "Nikaah")).toBe("cake");
    expect(resolveEventIcon("not-an-icon", "Nikaah")).toBe("rings");
    for (const ic of EVENT_ICONS)
      if (ic.id !== "auto") expect(resolveEventIcon(ic.id, "")).toBe(ic.id);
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

describe("Premium designs are Invitation Pro only", () => {
  const premium = WEBSITE_TEMPLATES.filter((t) => t.isPremium);
  const standard = WEBSITE_TEMPLATES.filter((t) => !t.isPremium);

  test("Pro is a paid PREMIUM account — nothing else", () => {
    expect(isInvitationPro({ selected_plan: "PREMIUM", payment_status: "paid" })).toBe(true);
    expect(isInvitationPro({ selected_plan: "PREMIUM", payment_status: "pending" })).toBe(false);
    expect(isInvitationPro({ selected_plan: "STANDARD", payment_status: "paid" })).toBe(false);
    expect(isInvitationPro(null)).toBe(false);
  });

  test("Premium templates need Pro; Standard ones don't", () => {
    expect(premium.length).toBeGreaterThan(0);
    for (const t of premium) {
      expect(canUseTemplate(t, false)).toBe(false);
      expect(canUseTemplate(t, true)).toBe(true);
    }
    for (const t of standard) expect(canUseTemplate(t, false)).toBe(true);
  });

  test("a Standard design's theme is never locked", () => {
    for (const t of standard) expect(canUseThemePreset(t.themePreset, false)).toBe(true);
    for (const p of PREMIUM_ONLY_THEME_PRESETS) expect(canUseThemePreset(p, true)).toBe(true);
  });

  test("new sites start on a Standard design", () => {
    expect(DEFAULT_TEMPLATE.isPremium).toBeFalsy();
    expect(defaultDocument().theme.preset).toBe(
      THEME_PRESETS[DEFAULT_TEMPLATE.themePreset]!.preset,
    );
  });
});

describe("pay-at-publish: building with Pro designs vs paying for them", () => {
  test("choosing Pro (paid or not yet) opens Premium designs while building", () => {
    expect(canUsePremiumDesigns({ selected_plan: "PREMIUM" })).toBe(true);
    expect(canUsePremiumDesigns({ selected_plan: "STANDARD" })).toBe(false);
    expect(canUsePremiumDesigns(null)).toBe(false);
  });

  test("a site on a Premium template or Premium-only theme counts as using a Premium design", () => {
    const premium = WEBSITE_TEMPLATES.find((t) => t.isPremium)!;
    const standard = WEBSITE_TEMPLATES.find((t) => !t.isPremium)!;
    expect(usesPremiumDesign({ template_id: premium.id })).toBe(true);
    expect(usesPremiumDesign({ template_id: standard.id })).toBe(false);
    const premiumOnlyPreset = [...PREMIUM_ONLY_THEME_PRESETS][0]!;
    expect(
      usesPremiumDesign({
        template_id: standard.id,
        builder_document: { theme: { preset: premiumOnlyPreset } },
      }),
    ).toBe(true);
    expect(usesPremiumDesign({})).toBe(false);
  });
});
