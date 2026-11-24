/**
 * Regression tests for the high-severity invitation bugs from the 22 Oct QA
 * (docs/QA_INVITATIONS_2026-10-22.md):
 *  H1  "& Groom" / #AshaAndGroom shown to guests when the optional partner is blank
 *  H3  publishing deleted real text that started with "Enter"/"Select" or ended in "…"
 *  H6  switching design never recorded the template, so ₹499 stayed locked
 *  H7  the dashboard and guests disagreed on whether a paid site is live
 */
import { describe, expect, test } from "vitest";
import {
  applyTemplateToDocument,
  createDocumentForAccount,
  hashtagFor,
  isInvitationLive,
  isNamePrompt,
  WEBSITE_TEMPLATES,
  type BuilderDocument,
  type BuilderSection,
} from "@/lib/builder-types";
import { isPlaceholderValue, toPublishedDocument } from "@/lib/publish-document";

const builtIn = WEBSITE_TEMPLATES.filter((t) => !t.sections?.length);
const find = (doc: BuilderDocument, type: string) =>
  doc.sections.find((s) => s.type === type) as BuilderSection;
const data = (doc: BuilderDocument, type: string) =>
  find(doc, type)?.data as Record<string, unknown>;
const names = (section: BuilderSection | undefined) =>
  ((section?.data as { people?: { name?: string }[] } | undefined)?.people ?? []).map(
    (p) => p.name ?? "",
  );

describe("H1 — no invented partner", () => {
  const soloWedding = { bride_name: "Asha", groom_name: "", event_type: "WEDDING" };

  test("name prompts from every event type are recognised", () => {
    for (const p of ["Groom", "Groom Name", "Groom-to-be", "Birthday Person Name", ""]) {
      expect(isNamePrompt(p)).toBe(true);
    }
    for (const n of ["Asha", "Rohan", "Aarav"]) expect(isNamePrompt(n)).toBe(false);
  });

  test("hashtags use real names only", () => {
    expect(hashtagFor("Asha", "Rohan")).toBe("#AshaAndRohan");
    expect(hashtagFor("Asha", "Groom")).toBe("#Asha");
    expect(hashtagFor("Asha Rao", "")).toBe("#AshaRao");
  });

  test("a wedding with no partner publishes without 'Groom'", () => {
    const pub = toPublishedDocument(createDocumentForAccount(soloWedding));
    expect(data(pub, "HERO").nameA).toBe("Asha");
    expect(data(pub, "HERO").nameB).toBe("");
    const couple = find(pub, "COUPLE");
    if (couple.isVisible) {
      expect(names(couple)).toEqual(["Asha"]);
    }
    expect(data(pub, "FOOTER").hashtag).toBe("#Asha");
  });

  test("…and still none after switching design", () => {
    for (const tpl of builtIn) {
      const doc = applyTemplateToDocument(createDocumentForAccount(soloWedding), tpl, soloWedding);
      const pub = toPublishedDocument(doc);
      expect(data(pub, "HERO").nameB).toBe("");
      const footer = data(pub, "FOOTER");
      if (footer) expect(footer.hashtag).toBe("#Asha");
      const couple = find(pub, "COUPLE");
      if (couple?.isVisible) {
        expect(names(couple).some((n) => /groom/i.test(n))).toBe(false);
      }
    }
  });

  test("a birthday never gets a second person", () => {
    const acc = { bride_name: "Aarav", groom_name: null, event_type: "BIRTHDAY" };
    for (const tpl of builtIn) {
      const doc = applyTemplateToDocument(createDocumentForAccount(acc), tpl, acc);
      expect(data(doc, "HERO").nameB).toBe("");
      const couple = data(doc, "COUPLE");
      if (couple) expect(couple.people as unknown[]).toHaveLength(1);
    }
  });

  test("an old #AshaAndGroom hashtag is cleaned on publish; a couple's own one isn't", () => {
    const doc = createDocumentForAccount(soloWedding);
    data(doc, "FOOTER").hashtag = "#AshaAndGroom";
    expect(data(toPublishedDocument(doc), "FOOTER").hashtag).toBe("#Asha");
    data(doc, "HERO").nameB = ""; // partner field cleared later
    expect(data(toPublishedDocument(doc), "FOOTER").hashtag).toBe("#Asha");
    data(doc, "FOOTER").hashtag = "#AshaWedsRohan2026";
    expect(data(toPublishedDocument(doc), "FOOTER").hashtag).toBe("#AshaWedsRohan2026");
  });
});

describe("H3 — publishing keeps real text", () => {
  test.each([
    "Enter from Gate 2 on Banjara Road.",
    "Select Citywalk, Saket",
    "Select Citywalk",
    "And then he asked…",
    "Enter the celebrations with us",
  ])("keeps %j", (v) => {
    expect(isPlaceholderValue(v)).toBe(false);
  });

  test.each([
    "Enter Venue",
    "Select Wedding Date",
    "Select Birthday Date",
    "Enter Party Venue",
    "Tell your story…",
  ])("still strips the prompt %j", (v) => {
    expect(isPlaceholderValue(v)).toBe(true);
  });

  test("an FAQ answer starting with 'Enter' survives publish", () => {
    const doc = createDocumentForAccount({ bride_name: "Asha", groom_name: "Rohan" });
    doc.sections.push({
      ...find(
        applyTemplateToDocument(
          doc,
          builtIn.find((t) => t.sectionTypes.includes("FAQ"))!,
        ),
        "FAQ",
      ),
      data: {
        heading: "Good to know",
        items: [{ q: "Which gate do we use?", a: "Enter from Gate 2 on Banjara Road." }],
      },
    });
    const faq = toPublishedDocument(doc).sections.find((s) => s.type === "FAQ")!;
    expect(faq.isVisible).toBe(true);
    expect((faq.data as { items: unknown[] }).items).toHaveLength(1);
  });
});

describe("H6 — the document remembers its design", () => {
  test.each(WEBSITE_TEMPLATES.map((t) => [t.id, t] as const))("%s", (_id, tpl) => {
    const doc = applyTemplateToDocument(createDocumentForAccount({ bride_name: "Asha" }), tpl);
    expect(doc.settings.templateId).toBe(tpl.id);
  });
});

describe("H7 — one rule for 'live'", () => {
  test.each([
    [{ status: "published", payment_status: "paid" }, true],
    [{ status: "draft", payment_status: "paid" }, true],
    [{ status: "published", payment_status: "pending" }, true],
    [{ status: "draft", payment_status: "pending" }, false],
    [null, false],
  ])("%j → %s", (acc, live) => {
    expect(isInvitationLive(acc)).toBe(live);
  });
});

describe("publish keeps the footer last", () => {
  test("a footer left mid-page by the old template switch is moved to the end", () => {
    const doc = createDocumentForAccount({ bride_name: "Asha", groom_name: "Rohan" });
    const footer = doc.sections.find((s) => s.type === "FOOTER")!;
    const rest = doc.sections.filter((s) => s.type !== "FOOTER");
    doc.sections = [rest[0]!, footer, ...rest.slice(1)];
    const pub = toPublishedDocument(doc);
    expect(pub.sections.at(-1)!.type).toBe("FOOTER");
    expect(pub.sections.map((s) => s.type).filter((t) => t !== "FOOTER")).toEqual(
      rest.map((s) => s.type),
    );
  });
});
