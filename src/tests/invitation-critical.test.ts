/**
 * Regression tests for the critical invitation bugs from the 22 Oct QA
 * (docs/QA_INVITATIONS_2026-10-22.md):
 *  C1  builder uploads embedded base64 in the document → keys for the storage route
 *  C2  typed dates broke the save → toIsoDate
 *  C3  switching design kept the old layout and only appended sections → applyTemplateToDocument
 */
import { describe, expect, test } from "vitest";
import { toIsoDate } from "@/lib/date-parse";
import {
  INVITATION_MEDIA_ROUTE,
  invitationMediaKind,
  invitationMediaUrl,
  isInvitationMediaKey,
} from "@/lib/invitation-media";
import {
  applyTemplateToDocument,
  createDocumentForAccount,
  createSection,
  WEBSITE_TEMPLATES,
  type BuilderDocument,
  type BuilderSection,
} from "@/lib/builder-types";

const account = {
  bride_name: "Asha",
  groom_name: "Rohan",
  event_date: "2026-12-06",
  venue_address: "The Oberoi, Udaipur",
};

const types = (doc: BuilderDocument) => doc.sections.map((s) => s.type);
const byId = (id: string) => WEBSITE_TEMPLATES.find((t) => t.id === id)!;
const section = (doc: BuilderDocument, type: string) =>
  doc.sections.find((s) => s.type === type) as BuilderSection;

describe("toIsoDate (C2)", () => {
  test.each([
    ["2026-12-20", "2026-12-20"],
    ["2026-12-20T18:30", "2026-12-20"],
    ["20th December 2026", "2026-12-20"],
    ["Sunday, 20th of December 2026", "2026-12-20"],
    ["December 20, 2026", "2026-12-20"],
    ["Thursday, December 24, 2026", "2026-12-24"],
    ["Dec 20-21, 2026", "2026-12-20"],
    ["20 & 21 Dec 2026", "2026-12-20"],
    ["Sept 5 2026", "2026-09-05"],
    ["20/12/2026", "2026-12-20"],
    ["12/20/2026", "2026-12-20"],
    ["29 Feb 2028", "2028-02-29"],
  ])("%s → %s", (input, expected) => {
    expect(toIsoDate(input)).toBe(expected);
  });

  test.each([
    "06/12/2026", // day-first or month-first: don't guess
    "Select Wedding Date",
    "20 December", // no year
    "30 Feb 2026",
    "Save the date",
    "5 and 6 and 7",
    "",
  ])("%s → null", (input) => {
    expect(toIsoDate(input)).toBeNull();
  });

  test("non-strings are null", () => {
    expect(toIsoDate(undefined)).toBeNull();
    expect(toIsoDate(20261220)).toBeNull();
  });
});

describe("invitation media keys (C1)", () => {
  const key = "invitations/0b6c7a52-5f0e-4d36-9c77-1d2f3e4a5b6c/1761100000000-a1b2c3d4e5f60718.jpg";

  test("accepts keys the uploader creates", () => {
    expect(isInvitationMediaKey(key)).toBe(true);
    expect(invitationMediaUrl(key)).toBe(`${INVITATION_MEDIA_ROUTE}${key}`);
  });

  test.each([
    "tenant/0b6c7a52-5f0e-4d36-9c77-1d2f3e4a5b6c/gallery/photo.jpg",
    "invitations/../tenant/x/1761100000000-a1b2c3d4e5f60718.jpg",
    "invitations/0b6c7a52-5f0e-4d36-9c77-1d2f3e4a5b6c/1761100000000-a1b2c3d4e5f60718.svg",
    "invitations/0b6c7a52-5f0e-4d36-9c77-1d2f3e4a5b6c/x/1761100000000-a1b2c3d4e5f60718.jpg",
    "",
  ])("rejects %s", (bad) => {
    expect(isInvitationMediaKey(bad)).toBe(false);
  });

  test("no SVG, no unknown types", () => {
    expect(invitationMediaKind("image/svg+xml")).toBeNull();
    expect(invitationMediaKind("application/pdf")).toBeNull();
    expect(invitationMediaKind("image/jpeg")).toBe("image");
    expect(invitationMediaKind("video/mp4")).toBe("video");
    expect(invitationMediaKind("audio/mpeg")).toBe("audio");
  });
});

describe("applyTemplateToDocument, built-in designs (C3)", () => {
  const builtIn = WEBSITE_TEMPLATES.filter((t) => !t.sections?.length);

  test.each(builtIn.map((t) => [t.id, t] as const))(
    "%s gets exactly its own sections, in order",
    (_id, tpl) => {
      const doc = applyTemplateToDocument(createDocumentForAccount(account), tpl, account);
      expect(types(doc)).toEqual(tpl.sectionTypes);
    },
  );

  test("switching to a smaller design shrinks the site", () => {
    const big = builtIn.reduce((a, b) => (b.sectionTypes.length > a.sectionTypes.length ? b : a));
    const small = builtIn.reduce((a, b) =>
      b.sectionTypes.length < a.sectionTypes.length ? b : a,
    );
    const first = applyTemplateToDocument(createDocumentForAccount(account), big, account);
    const second = applyTemplateToDocument(first, small, account);
    expect(types(second)).toEqual(small.sectionTypes);
    // And back again.
    expect(types(applyTemplateToDocument(second, big, account))).toEqual(big.sectionTypes);
  });

  test("names, venue and date carry into the new design", () => {
    const doc = applyTemplateToDocument(
      createDocumentForAccount(account),
      builtIn[builtIn.length - 1]!,
      account,
    );
    const hero = section(doc, "HERO").data;
    expect(hero.nameA).toBe("Asha");
    expect(hero.nameB).toBe("Rohan");
    expect(hero.venueLine).toBe("The Oberoi, Udaipur");
    const countdown = doc.sections.find((s) => s.type === "COUNTDOWN");
    if (countdown) expect(countdown.data.target).toBe("2026-12-06");
    expect(doc.sections[doc.sections.length - 1]!.type).toBe("FOOTER");
  });

  test("countdown gets an ISO date, never the hero's display text", () => {
    const withCountdown = builtIn.find((t) => t.sectionTypes.includes("COUNTDOWN"))!;
    const start = createDocumentForAccount({ ...account, event_date: undefined });
    const hero = section(start, "HERO");
    hero.data = { ...hero.data, dateLabel: "Sunday, 20 December 2026" };
    for (const s of start.sections) if (s.type === "COUNTDOWN") s.data = { ...s.data, target: "" };
    const doc = applyTemplateToDocument(start, withCountdown, {
      bride_name: "Asha",
      groom_name: "Rohan",
    });
    expect(section(doc, "COUNTDOWN").data.target).toBe("2026-12-20");
  });

  test("a countdown time the customer set is kept", () => {
    const withCountdown = builtIn.find((t) => t.sectionTypes.includes("COUNTDOWN"))!;
    const start = applyTemplateToDocument(
      createDocumentForAccount(account),
      withCountdown,
      account,
    );
    section(start, "COUNTDOWN").data.target = "2026-12-06T18:30";
    const other = builtIn.find(
      (t) => t.id !== withCountdown.id && t.sectionTypes.includes("COUNTDOWN"),
    )!;
    const doc = applyTemplateToDocument(start, other, account);
    expect(section(doc, "COUNTDOWN").data.target).toBe("2026-12-06T18:30");
  });

  test("a section the customer wrote in survives a design without it, before the footer", () => {
    const withStory = builtIn.find((t) => t.sectionTypes.includes("STORY"))!;
    const withoutStory = builtIn.find((t) => !t.sectionTypes.includes("STORY"))!;
    const start = applyTemplateToDocument(createDocumentForAccount(account), withStory, account);
    const story = section(start, "STORY");
    // Ends in an ellipsis and starts with "Enter": both used to read as an empty prompt.
    story.data = {
      ...story.data,
      heading: "Enter our little love story, a chapter at a time…",
    };
    const doc = applyTemplateToDocument(start, withoutStory, account);
    expect(types(doc)).toContain("STORY");
    expect(types(doc).length).toBe(withoutStory.sectionTypes.length + 1);
    expect(doc.sections[doc.sections.length - 1]!.type).toBe("FOOTER");
    expect(section(doc, "STORY").data.heading).toBe(
      "Enter our little love story, a chapter at a time…",
    );
  });

  test("an uploaded background counts as the customer's work", () => {
    const withStory = builtIn.find((t) => t.sectionTypes.includes("STORY"))!;
    const withoutStory = builtIn.find((t) => !t.sectionTypes.includes("STORY"))!;
    const start = applyTemplateToDocument(createDocumentForAccount(account), withStory, account);
    section(start, "STORY").style.backgroundImage = invitationMediaUrl(
      "invitations/0b6c7a52-5f0e-4d36-9c77-1d2f3e4a5b6c/1761100000000-a1b2c3d4e5f60718.jpg",
    );
    expect(types(applyTemplateToDocument(start, withoutStory, account))).toContain("STORY");
  });

  test("the input document is not mutated", () => {
    const start = createDocumentForAccount(account);
    const before = JSON.stringify(start);
    applyTemplateToDocument(start, builtIn[builtIn.length - 1]!, account);
    expect(JSON.stringify(start)).toBe(before);
  });

  test("an untouched extra section is dropped", () => {
    const start = createDocumentForAccount(account);
    start.sections.splice(1, 0, createSection("FAQ"));
    const tpl = builtIn.find((t) => !t.sectionTypes.includes("FAQ"))!;
    expect(types(applyTemplateToDocument(start, tpl, account))).toEqual(tpl.sectionTypes);
  });
});
