/**
 * Invitation templates made in the Control Center: the export file format, the design checks an
 * import must pass, and how applying one keeps what the customer already wrote.
 */
import { describe, expect, test } from "vitest";
import {
  THEME_PRESETS,
  WEBSITE_TEMPLATES,
  applyTemplateToDocument,
  createDocumentForAccount,
  createSection,
  instantiateTemplate,
  usesPremiumDesign,
  type BuilderSection,
} from "@/lib/builder-types";
import {
  TEMPLATE_FILE_FORMAT,
  contrastRatio,
  customTemplateId,
  parseTemplateFile,
  rowToTemplateDef,
  toTemplateFile,
  validateTemplateContent,
  type InvitationTemplateRow,
  type TemplateContent,
} from "@/lib/template-format";

function sample(): TemplateContent {
  const hero = createSection("HERO");
  hero.data = { ...hero.data, nameA: "Meera", nameB: "Kabir", eyebrow: "Save the date" };
  const story = createSection("STORY");
  story.data = { chapters: [{ year: "2019", title: "First chai", text: "A rainy day in Pune." }] };
  return {
    name: "Lotus Dawn",
    eventType: "WEDDING",
    isPremium: false,
    preview: {
      names: "Meera & Kabir",
      motif: "✦",
      tagline: "Together",
      date: "1 · 1 · 2027",
      venue: "Pune",
    },
    theme: JSON.parse(JSON.stringify(THEME_PRESETS["floral"])),
    sections: [hero, story, createSection("RSVP"), createSection("FOOTER")],
  };
}

function row(t: TemplateContent, id = "custom-lotus-dawn"): InvitationTemplateRow {
  return {
    id,
    name: t.name,
    event_type: t.eventType,
    is_premium: t.isPremium,
    status: "published",
    preview: t.preview,
    theme: t.theme,
    sections: t.sections,
  };
}

describe("template file round trip", () => {
  test("an exported file imports back to the same template", () => {
    const file = toTemplateFile(row(sample()));
    expect(file.format).toBe(TEMPLATE_FILE_FORMAT);
    const parsed = parseTemplateFile(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.template).toEqual(file.template);
  });

  test("rejects files that aren't templates", () => {
    expect(parseTemplateFile("not json").ok).toBe(false);
    expect(parseTemplateFile({ hello: 1 }).ok).toBe(false);
    const wrongVersion = { ...toTemplateFile(row(sample())), version: 2 };
    expect(parseTemplateFile(wrongVersion).ok).toBe(false);
  });
});

describe("design checks", () => {
  test("a good template has no problems", () => {
    expect(validateTemplateContent(sample())).toEqual([]);
  });

  test("structure: hero first, RSVP present, footer last", () => {
    const t = sample();
    t.sections = [t.sections[1]!, t.sections[0]!, t.sections[3]!];
    const problems = validateTemplateContent(t).join(" ");
    expect(problems).toMatch(/first section must be the Hero/);
    expect(problems).toMatch(/RSVP/);
  });

  test("unreadable colours and unknown fonts are refused", () => {
    const t = sample();
    t.theme.colors.text = t.theme.colors.background;
    t.theme.fonts.display = "Comic Sans MS";
    const problems = validateTemplateContent(t).join(" ");
    expect(problems).toMatch(/too hard to read/);
    expect(problems).toMatch(/Comic Sans MS/);
  });

  test("images must come from Ryzion's own storage", () => {
    const t = sample();
    t.sections[0]!.style = { backgroundImage: "https://evil.example.com/a.jpg" };
    t.sections[1]!.data = { ...t.sections[1]!.data, image: "https://cdn.ryzionos.com/x.jpg" };
    const problems = validateTemplateContent(t);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/evil\.example\.com/);
  });

  test("contrast ratio matches WCAG for black on white", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#fff", "#ffffff")).toBeCloseTo(1, 5);
    expect(contrastRatio("red", "#fff")).toBeNull();
  });

  test("ids never collide with built-ins or each other", () => {
    const taken = new Set(["custom-lotus-dawn"]);
    expect(customTemplateId("Lotus Dawn", taken)).toBe("custom-lotus-dawn-2");
    expect(customTemplateId("!!!")).toBe("custom-template");
    for (const t of WEBSITE_TEMPLATES) expect(t.id.startsWith("custom-")).toBe(false);
  });
});

describe("applying an imported template", () => {
  const acc = { bride_name: "Asha", groom_name: "Rohan", event_date: "2026-12-12" };
  const tpl = rowToTemplateDef(row(sample()));
  const byType = (sections: BuilderSection[], type: string) =>
    sections.filter((s) => s.type === type);

  test("a new site gets the template's sample content with the customer's names", () => {
    const doc = applyTemplateToDocument(createDocumentForAccount(acc), tpl, acc);
    expect(doc.sections.map((s) => s.type)).toEqual(["HERO", "STORY", "RSVP", "FOOTER"]);
    const hero = doc.sections[0]!.data as any;
    expect([hero.nameA, hero.nameB]).toEqual(["Asha", "Rohan"]);
    expect(hero.eyebrow).toBe("Save the date");
    expect((doc.sections[1]!.data as any).chapters[0].title).toBe("First chai");
    expect(doc.theme.colors).toEqual(THEME_PRESETS["floral"]!.colors);
    expect((doc.sections.at(-1)!.data as any).hashtag).toBe("#AshaAndRohan");
  });

  test("content the customer wrote survives switching to the template", () => {
    const base = createDocumentForAccount(acc);
    const story = createSection("STORY");
    story.data = { chapters: [{ year: "2021", title: "Met at work", text: "Desk neighbours." }] };
    const venue = createSection("VENUE");
    venue.data = { ...venue.data, name: "The Oberoi" };
    base.sections = [...base.sections, story, venue];

    const doc = applyTemplateToDocument(base, tpl, acc);
    // Their story replaces the sample one; their venue (not in the template) is kept.
    expect((byType(doc.sections, "STORY")[0]!.data as any).chapters[0].title).toBe("Met at work");
    expect((byType(doc.sections, "VENUE")[0]!.data as any).name).toBe("The Oberoi");
    expect(doc.sections.at(-1)!.type).toBe("FOOTER");
    // Untouched seeded sections from the old design don't pile up.
    expect(byType(doc.sections, "HERO")).toHaveLength(1);
    expect(byType(doc.sections, "FAQ")).toHaveLength(0);
  });

  test("section ids are fresh, so two sites never share one", () => {
    const a = instantiateTemplate(tpl);
    const b = instantiateTemplate(tpl);
    expect(a.sections[0]!.id).not.toBe(tpl.sections![0]!.id);
    expect(a.sections[0]!.id).not.toBe(b.sections[0]!.id);
  });

  test("an imported Premium template counts as a Premium design", () => {
    const premium = rowToTemplateDef({ ...row(sample(), "custom-gold"), is_premium: true });
    const site = { template_id: "custom-gold" };
    expect(usesPremiumDesign(site, [...WEBSITE_TEMPLATES, premium])).toBe(true);
    expect(usesPremiumDesign(site)).toBe(false);
  });
});
