import { describe, expect, test } from "vitest";
import { isPlaceholderValue, toPublishedDocument } from "@/lib/publish-document";
import {
  createSection,
  instantiateTemplate,
  WEBSITE_TEMPLATES,
  type BuilderDocument,
  type SectionType,
} from "@/lib/builder-types";

function docWith(...sections: ReturnType<typeof createSection>[]): BuilderDocument {
  const base = instantiateTemplate(WEBSITE_TEMPLATES[0]!);
  return { ...base, sections };
}

function section(type: SectionType, data?: Record<string, any>) {
  const s = createSection(type);
  if (data) s.data = { ...s.data, ...data };
  return s;
}

const visible = (doc: BuilderDocument, type: SectionType) =>
  doc.sections.find((s) => s.type === type)?.isVisible;

describe("isPlaceholderValue", () => {
  test.each([
    "Enter Venue",
    "enter venue",
    "Enter Parent Names",
    "Select Date",
    "Select Birthday Date",
    "Tell your story...",
    "Nearest airport details…",
    "Hotel Name",
    "City",
    "#YourWedding",
    "",
    "   ",
  ])("treats %j as a placeholder", (v) => {
    expect(isPlaceholderValue(v)).toBe(true);
  });

  test.each(["The Oberoi, Udaipur", "Mumbai", "10:30 AM", "Asha & Rohan", "Venue TBA"])(
    "keeps real content %j",
    (v) => {
      expect(isPlaceholderValue(v)).toBe(false);
    },
  );
});

describe("toPublishedDocument", () => {
  test("hides sections that are still untouched defaults", () => {
    const out = toPublishedDocument(
      docWith(section("HERO"), section("ACCOMMODATION"), section("FAQ"), section("SCHEDULE")),
    );
    expect(visible(out, "ACCOMMODATION")).toBe(false);
    // The default FAQ claims "complimentary parking" — never something to publish unedited.
    expect(visible(out, "FAQ")).toBe(false);
    expect(visible(out, "SCHEDULE")).toBe(false);
  });

  test("always keeps the hero, but strips its placeholder date and venue", () => {
    const out = toPublishedDocument(docWith(section("HERO", { nameA: "Asha", nameB: "Rohan" })));
    const hero = out.sections.find((s) => s.type === "HERO")!;
    expect(hero.isVisible).toBe(true);
    expect(hero.data.nameA).toBe("Asha");
    expect(hero.data.venueLine).toBe("");
    expect(hero.data.dateLabel).toBe("");
  });

  test("keeps a venue the couple filled in, minus the parts they didn't", () => {
    const out = toPublishedDocument(docWith(section("VENUE", { name: "The Oberoi" })));
    const venue = out.sections.find((s) => s.type === "VENUE")!;
    expect(venue.isVisible).toBe(true);
    expect(venue.data.name).toBe("The Oberoi");
    expect(venue.data.city).toBe("");
    expect(venue.data.address).toBe("");
  });

  test("drops placeholder list items and hides the section when none are left", () => {
    const out = toPublishedDocument(
      docWith(
        section("PARENTS", {
          sides: [
            { label: "Bride's parents", names: "Mr & Mrs Rao" },
            { label: "Groom's parents", names: "Enter Parent Names" },
          ],
        }),
        section("CONTACT", {
          people: [{ name: "Contact Person", phone: "Enter Contact Details" }],
        }),
      ),
    );
    const parents = out.sections.find((s) => s.type === "PARENTS")!;
    expect(parents.isVisible).toBe(true);
    expect(parents.data.sides).toEqual([{ label: "Bride's parents", names: "Mr & Mrs Rao" }]);
    expect(visible(out, "CONTACT")).toBe(false);
  });

  test("keeps a real event and blanks only its placeholder fields", () => {
    const out = toPublishedDocument(
      docWith(
        section("EVENTS", {
          items: [
            {
              name: "Haldi",
              date: "Select Date",
              time: "9:00 AM",
              venue: "Enter Venue",
              dressCode: "Yellow",
            },
          ],
        }),
      ),
    );
    const ev = (out.sections.find((s) => s.type === "EVENTS")!.data as any).items[0];
    expect(ev).toMatchObject({ name: "Haldi", date: "", time: "9:00 AM", venue: "" });
  });

  test("hides galleries, maps and gift lists with nothing in them", () => {
    const out = toPublishedDocument(docWith(section("GALLERY"), section("MAP"), section("GIFTS")));
    expect(visible(out, "GALLERY")).toBe(false);
    expect(visible(out, "MAP")).toBe(false);
    expect(visible(out, "GIFTS")).toBe(false);
  });

  // Template-built sections carry extra keys, so they never deep-equal DEFAULT_CONTENT. This is
  // what let the sample schedule and parking FAQ through on a real published site.
  test("hides seeded sample items even when the section has extra keys", () => {
    const out = toPublishedDocument(
      docWith(section("SCHEDULE", { subtitle: "" }), section("FAQ", { subtitle: "" })),
    );
    expect(visible(out, "SCHEDULE")).toBe(false);
    expect(visible(out, "FAQ")).toBe(false);
  });

  test("keeps the couple's own schedule items alongside dropped samples", () => {
    const out = toPublishedDocument(
      docWith(
        section("SCHEDULE", {
          days: [
            {
              label: "Day 1",
              items: [
                { time: "10:00 AM", title: "Welcome Guests" },
                { time: "6:00 PM", title: "Sangeet" },
              ],
            },
          ],
        }),
      ),
    );
    const items = (out.sections.find((s) => s.type === "SCHEDULE")!.data as any).days[0].items;
    expect(items).toEqual([{ time: "6:00 PM", title: "Sangeet" }]);
  });

  test("keeps a seeded event's real date but drops its invented time and dress code", () => {
    const out = toPublishedDocument(
      docWith(
        section("EVENTS", {
          items: [
            {
              name: "Wedding Ceremony",
              date: "27-Dec",
              time: "10:00 AM",
              venue: "Enter Venue",
              dressCode: "Traditional",
            },
          ],
        }),
      ),
    );
    const ev = (out.sections.find((s) => s.type === "EVENTS")!.data as any).items[0];
    expect(ev).toMatchObject({ name: "Wedding Ceremony", date: "27-Dec", time: "", dressCode: "" });
  });

  test("hides the seeded event when it never got a date or venue", () => {
    const out = toPublishedDocument(
      docWith(
        section("EVENTS", {
          items: [
            {
              name: "Wedding Ceremony",
              date: "Select Date",
              time: "10:00 AM",
              venue: "Enter Venue",
              dressCode: "Traditional",
            },
          ],
        }),
      ),
    );
    expect(visible(out, "EVENTS")).toBe(false);
  });

  test("keeps filled time slots and drops unfilled ones", () => {
    const out = toPublishedDocument(
      docWith(
        section("EVENTS", {
          items: [
            {
              name: "Nikaah",
              date: "27.12.26",
              icon: "rings",
              slots: [
                { label: "", time: "10:12 AM to 10:56 AM" },
                { label: "Julwa", time: "02:10 PM to 02:55 PM" },
                // A row the couple added but never filled in.
                { label: "Ruqsati", time: "" },
                { label: "Select Label", time: "Baad Maghrib" },
                { label: "", time: "   " },
              ],
              venue: "Enter Venue",
              dressCode: "",
            },
            { name: "Haldi Rasama", date: "26.12.26", slots: [{ label: "", time: "–" }] },
          ],
        }),
      ),
    );
    const items = (out.sections.find((s) => s.type === "EVENTS")!.data as any).items;
    expect(items[0].slots).toEqual([
      { label: "", time: "10:12 AM to 10:56 AM" },
      { label: "Julwa", time: "02:10 PM to 02:55 PM" },
      { label: "", time: "Baad Maghrib" },
    ]);
    expect(items[0]).toMatchObject({ icon: "rings", venue: "" });
    // "–" is a real answer ("not decided yet"), not a placeholder.
    expect(items[1].slots).toEqual([{ label: "", time: "–" }]);
  });

  test("keeps an event whose slots were all left blank, with no timings", () => {
    const out = toPublishedDocument(
      docWith(
        section("EVENTS", {
          items: [{ name: "Valima", date: "28.12.26", slots: [{ label: "Timings", time: "" }] }],
        }),
      ),
    );
    const ev = (out.sections.find((s) => s.type === "EVENTS")!.data as any).items[0];
    expect(ev).toMatchObject({ name: "Valima", date: "28.12.26", slots: [] });
  });

  test("drops the seeded 10 AM time even after the editor moved it into a slot", () => {
    const out = toPublishedDocument(
      docWith(
        section("EVENTS", {
          items: [
            {
              name: "Wedding Ceremony",
              date: "27-Dec",
              slots: [{ label: "", time: "10:00 AM" }],
              venue: "Enter Venue",
              dressCode: "Traditional",
            },
          ],
        }),
      ),
    );
    const ev = (out.sections.find((s) => s.type === "EVENTS")!.data as any).items[0];
    expect(ev).toMatchObject({
      name: "Wedding Ceremony",
      date: "27-Dec",
      slots: [],
      dressCode: "",
    });
  });

  test("leaves legacy single-time events without a slots field", () => {
    const out = toPublishedDocument(
      docWith(section("EVENTS", { items: [{ name: "Mehendi", date: "Jan 9", time: "4 PM" }] })),
    );
    const ev = (out.sections.find((s) => s.type === "EVENTS")!.data as any).items[0];
    expect(ev.time).toBe("4 PM");
    expect(ev.slots).toBeUndefined();
  });

  test("turns form-label roles like 'Bride Name' into display roles", () => {
    const out = toPublishedDocument(
      docWith(
        section("COUPLE", {
          people: [
            { name: "Asha", role: "Bride Name", bio: "", image: "" },
            { name: "Rohan", role: "The Groom", bio: "", image: "" },
          ],
        }),
      ),
    );
    const people = (out.sections.find((s) => s.type === "COUPLE")!.data as any).people;
    expect(people.map((p: any) => p.role)).toEqual(["Bride", "The Groom"]);
  });

  test("never mutates the editor document", () => {
    const doc = docWith(section("HERO"), section("VENUE"));
    const snapshot = JSON.stringify(doc);
    toPublishedDocument(doc);
    expect(JSON.stringify(doc)).toBe(snapshot);
  });

  test("leaves sections the couple already hid alone", () => {
    const hidden = section("STORY", {
      chapters: [{ year: "2020", title: "Met", text: "At college" }],
    });
    hidden.isVisible = false;
    const out = toPublishedDocument(docWith(hidden));
    expect(visible(out, "STORY")).toBe(false);
  });
});
