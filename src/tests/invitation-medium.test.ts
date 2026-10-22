/**
 * Regression tests for the medium-severity invitation bugs from the 22 Oct QA
 * (docs/QA_INVITATIONS_2026-10-22.md): M1 venue sync, M2 cleared fields returning, M3 sample notes
 * published, M5 unknown template ids, M6 date format, M8 map for an unset venue.
 */
import { describe, expect, test } from "vitest";
import {
  activeTemplateIdOf,
  applyTemplateToDocument,
  createDocumentForAccount,
  createSection,
  DEFAULT_TEMPLATE,
  formatEventDate,
  isVenuePrompt,
  syncDocumentWithAccount,
  WEBSITE_TEMPLATES,
  type BuilderDocument,
} from "@/lib/builder-types";
import { toPublishedDocument } from "@/lib/publish-document";

const account = {
  bride_name: "Asha",
  groom_name: "Rohan",
  event_date: "2026-12-06",
  venue_address: "The Oberoi, Udaipur",
};
const data = (doc: BuilderDocument, type: string) =>
  doc.sections.find((s) => s.type === type)?.data as Record<string, unknown>;
const withSections = (...types: Parameters<typeof createSection>[0][]): BuilderDocument => {
  const doc = createDocumentForAccount({});
  doc.sections = types.map((t) => createSection(t));
  return doc;
};

describe("M6 — one date format everywhere", () => {
  test.each([
    ["2026-12-06", "Sunday, 6 December 2026"],
    ["2026-12-20T18:30", "Sunday, 20 December 2026"],
    ["2028-02-29", "Tuesday, 29 February 2028"],
  ])("%s → %s", (input, out) => {
    expect(formatEventDate(input)).toBe(out);
  });

  test("new sites and template switches use it", () => {
    expect(data(createDocumentForAccount(account), "HERO").dateLabel).toBe(
      "Sunday, 6 December 2026",
    );
    const start = createDocumentForAccount({ bride_name: "Asha" }); // no date yet
    const doc = applyTemplateToDocument(start, DEFAULT_TEMPLATE, account);
    expect(data(doc, "HERO").dateLabel).toBe("Sunday, 6 December 2026"); // not "2026-12-06"
  });
});

describe("M2 — cleared fields stay cleared", () => {
  test("after switching design", () => {
    const start = createDocumentForAccount(account);
    Object.assign(data(start, "HERO"), { dateLabel: "", venueLine: "" });
    for (const tpl of WEBSITE_TEMPLATES.filter((t) => !t.sections?.length)) {
      const hero = data(applyTemplateToDocument(start, tpl, account), "HERO");
      expect(hero.dateLabel).toBe("");
      expect(hero.venueLine).toBe("");
    }
  });
});

describe("M1 / M8 — the account's venue reaches the Venue and Map sections", () => {
  test("prompts are filled, the stray venueName key goes, cleared stays cleared", () => {
    const doc = withSections("HERO", "VENUE", "MAP");
    Object.assign(data(doc, "VENUE"), { venueName: "old junk" });
    const synced = syncDocumentWithAccount(doc, account);
    expect(data(synced, "VENUE").name).toBe("The Oberoi, Udaipur");
    expect(data(synced, "VENUE")).not.toHaveProperty("venueName");
    expect(data(synced, "MAP").embedQuery).toBe("The Oberoi, Udaipur");

    data(doc, "VENUE").name = "";
    expect(data(syncDocumentWithAccount(doc, account), "VENUE").name).toBe("");
    data(doc, "VENUE").name = "Taj Lake Palace";
    expect(data(syncDocumentWithAccount(doc, account), "VENUE").name).toBe("Taj Lake Palace");
  });

  test("a published Venue section now shows", () => {
    const doc = syncDocumentWithAccount(withSections("HERO", "VENUE"), account);
    const venue = toPublishedDocument(doc).sections.find((s) => s.type === "VENUE")!;
    expect(venue.isVisible).toBe(true);
  });

  test("every event type's venue prompt is recognised", () => {
    for (const p of ["Enter Venue", "Enter Wedding Venue", "Enter Party Venue"]) {
      expect(isVenuePrompt(p)).toBe(true);
    }
    expect(isVenuePrompt("The Oberoi, Udaipur")).toBe(false);
  });
});

describe("M3 — sample notes never reach guests", () => {
  test("venue and hotel samples are dropped, real notes kept", () => {
    const doc = withSections("HERO", "VENUE", "ACCOMMODATION");
    Object.assign(data(doc, "VENUE"), { name: "The Oberoi" });
    (data(doc, "ACCOMMODATION").hotels as Record<string, unknown>[])[0]!.name = "Hotel Lakend";
    let pub = toPublishedDocument(doc);
    expect(data(pub, "VENUE").note).toBe("");
    const hotel = (data(pub, "ACCOMMODATION").hotels as Record<string, unknown>[])[0]!;
    expect(hotel.note).toBe("");
    expect(hotel.distance).toBe("");

    data(doc, "VENUE").note = "Valet parking at the main gate";
    pub = toPublishedDocument(doc);
    expect(data(pub, "VENUE").note).toBe("Valet parking at the main gate");
  });
});

describe("M5 — only real designs count as active", () => {
  test.each([
    ["classic", false, DEFAULT_TEMPLATE.id],
    ["premium-gold", false, DEFAULT_TEMPLATE.id],
    ["classic", true, null],
    [null, false, DEFAULT_TEMPLATE.id],
    ["tpl-minimal-wedding", true, "tpl-minimal-wedding"],
  ])("%s (built: %s) → %s", (stored, built, expected) => {
    expect(activeTemplateIdOf(stored, built)).toBe(expected);
  });

  test("the migration's default matches the code's default design", () => {
    expect(DEFAULT_TEMPLATE.id).toBe("tpl-minimal-wedding");
  });
});
