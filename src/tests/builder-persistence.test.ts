/**
 * Regression tests for "I removed things in the builder, saved, reopened — and they came back".
 * Two causes, both covered here:
 *  1. syncDocumentWithAccount refilled cleared (empty) fields from the account on every load.
 *  2. An edit made while a save was in flight was marked saved without ever being sent.
 */
import { describe, expect, test } from "vitest";
import {
  createSection,
  instantiateTemplate,
  syncDocumentWithAccount,
  WEBSITE_TEMPLATES,
  type BuilderDocument,
} from "@/lib/builder-types";
import { reducer, type BuilderState } from "@/components/ryzion-app/builder/use-builder";

const account = {
  bride_name: "Asha",
  groom_name: "Rohan",
  event_date: "2026-12-14",
  venue_address: "The Oberoi, Udaipur",
};

function docWithHero(data: Record<string, unknown>): BuilderDocument {
  const base = instantiateTemplate(WEBSITE_TEMPLATES[0]!);
  const hero = createSection("HERO");
  hero.data = { ...hero.data, ...data };
  return { ...base, sections: [hero] };
}

const hero = (doc: BuilderDocument) => doc.sections.find((s) => s.type === "HERO")!.data as any;

describe("syncDocumentWithAccount", () => {
  test("a field the customer cleared stays cleared", () => {
    const out = syncDocumentWithAccount(
      docWithHero({ nameB: "", venueLine: "", dateLabel: "" }),
      account,
    );
    expect(hero(out).nameB).toBe("");
    expect(hero(out).venueLine).toBe("");
    expect(hero(out).dateLabel).toBe("");
  });

  test("prompts are replaced with the account's real values", () => {
    const out = syncDocumentWithAccount(
      docWithHero({ nameA: "Bride", nameB: "Groom", venueLine: "Enter Venue" }),
      account,
    );
    expect(hero(out)).toMatchObject({
      nameA: "Asha",
      nameB: "Rohan",
      venueLine: "The Oberoi, Udaipur",
    });
  });

  test("real values the customer typed always win", () => {
    const out = syncDocumentWithAccount(
      docWithHero({ nameA: "Nadhira", venueLine: "Taj Falaknuma" }),
      account,
    );
    expect(hero(out)).toMatchObject({ nameA: "Nadhira", venueLine: "Taj Falaknuma" });
  });

  test("never invents a literal 'Groom' when there is no second name", () => {
    const out = syncDocumentWithAccount(docWithHero({ nameB: "" }), { ...account, groom_name: "" });
    expect(hero(out).nameB).toBe("");
  });

  test("the countdown keeps its own date and never gets a made-up one", () => {
    const doc = docWithHero({});
    const cd = createSection("COUNTDOWN");
    cd.data = { ...cd.data, target: "2027-01-09" };
    doc.sections.push(cd);
    const out = syncDocumentWithAccount(doc, account);
    expect((out.sections.find((s) => s.type === "COUNTDOWN")!.data as any).target).toBe(
      "2027-01-09",
    );

    const empty = docWithHero({});
    empty.sections.push(createSection("COUNTDOWN"));
    const out2 = syncDocumentWithAccount(empty, { ...account, event_date: "" });
    expect((out2.sections.find((s) => s.type === "COUNTDOWN")!.data as any).target).toBe("");
  });
});

describe("builder autosave", () => {
  function readyState(doc: BuilderDocument): BuilderState {
    return reducer(
      {
        status: "loading",
        websiteId: "w",
        doc,
        selectedId: null,
        device: "desktop",
        previewing: false,
        dirty: false,
        saving: false,
        savedAt: null,
        past: [],
        future: [],
      },
      { type: "loaded", payload: { websiteId: "w", doc } },
    );
  }

  test("an edit made while a save is in flight stays unsaved", () => {
    let s = readyState(docWithHero({ nameA: "Asha" }));
    const heroId = s.doc.sections[0]!.id;

    s = reducer(s, { type: "patch-data", id: heroId, data: { nameA: "Asha K" } });
    const sentDoc = s.doc;
    s = reducer(s, { type: "save-start" });
    // The customer deletes something while that save is still running…
    s = reducer(s, { type: "remove-section", id: heroId });
    s = reducer(s, { type: "save-done", savedAt: "now", savedDoc: sentDoc });

    expect(s.dirty).toBe(true); // …so autosave must still send it.
  });

  test("a save with nothing changed since marks the builder clean", () => {
    let s = readyState(docWithHero({ nameA: "Asha" }));
    s = reducer(s, { type: "patch-data", id: s.doc.sections[0]!.id, data: { nameA: "Asha K" } });
    const sentDoc = s.doc;
    s = reducer(s, { type: "save-start" });
    s = reducer(s, { type: "save-done", savedAt: "now", savedDoc: sentDoc });
    expect(s.dirty).toBe(false);
  });

  test("a failed save stays dirty so it is retried", () => {
    let s = readyState(docWithHero({ nameA: "Asha" }));
    s = reducer(s, { type: "patch-data", id: s.doc.sections[0]!.id, data: { nameA: "Asha K" } });
    s = reducer(s, { type: "save-start" });
    s = reducer(s, { type: "save-done", savedAt: "Save failed" });
    expect(s.dirty).toBe(true);
  });
});
