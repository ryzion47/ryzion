import { describe, test, expect } from "vitest";
import { EVENT_TYPES, EVENT_TYPE_CONFIGS, getEventTypeConfig } from "../lib/event-types";
import { getEventPlaceholders } from "../lib/placeholders";
import {
  applyTemplateToDocument,
  WEBSITE_TEMPLATES,
  createDocumentForAccount,
} from "../lib/builder-types";

describe("Event Type Architecture Unit Tests", () => {
  test("Supports all 12 first-class event types", () => {
    expect(EVENT_TYPES.length).toBe(12);
    expect(EVENT_TYPES).toContain("WEDDING");
    expect(EVENT_TYPES).toContain("BIRTHDAY");
    expect(EVENT_TYPES).toContain("CORPORATE");
    expect(EVENT_TYPES).toContain("NIKAH");
    expect(EVENT_TYPES).toContain("ENGAGEMENT");
  });

  test("getEventTypeConfig resolves configuration for Birthday", () => {
    const cfg = getEventTypeConfig("BIRTHDAY");
    expect(cfg.code).toBe("BIRTHDAY");
    expect(cfg.nameALabel).toBe("Birthday Person");
    expect(cfg.showSecondPerson).toBe(false);
    expect(cfg.dateLabel).toBe("Birthday Date");
  });

  test("getEventTypeConfig resolves configuration for Corporate", () => {
    const cfg = getEventTypeConfig("CORPORATE");
    expect(cfg.code).toBe("CORPORATE");
    expect(cfg.nameALabel).toBe("Event Name / Company");
    expect(cfg.showSecondPerson).toBe(false);
  });

  test("getEventPlaceholders provides event-aware placeholders", () => {
    const bdayPlaceholders = getEventPlaceholders("BIRTHDAY");
    expect(bdayPlaceholders.BRIDE_NAME).toBe("Birthday Person Name");
    expect(bdayPlaceholders.DATE_LABEL).toBe("Select Birthday Date");

    const corpPlaceholders = getEventPlaceholders("CORPORATE");
    expect(corpPlaceholders.BRIDE_NAME).toBe("Company / Event Title");
    expect(corpPlaceholders.DATE_LABEL).toBe("Select Event Date");
  });

  test("createDocumentForAccount builds event-aware initial draft", () => {
    const doc = createDocumentForAccount({
      event_type: "BIRTHDAY",
      bride_name: "Rahul",
      event_date: "2026-10-15",
      venue_address: "Taj Hotel, Mumbai",
    });

    const hero = doc.sections.find((s) => s.type === "HERO");
    expect(hero?.data.nameA).toBe("Rahul");
    expect(hero?.data.nameB).toBe("");
  });

  test("applyTemplateToDocument preserves user content across template switches", () => {
    const initialDoc = createDocumentForAccount({
      event_type: "WEDDING",
      bride_name: "Priya",
      groom_name: "Rahul",
      event_date: "2026-12-01",
    });

    const targetTemplate = WEBSITE_TEMPLATES[1] || WEBSITE_TEMPLATES[0]!;
    const updatedDoc = applyTemplateToDocument(initialDoc, targetTemplate);

    const hero = updatedDoc.sections.find((s) => s.type === "HERO");
    expect(hero?.data.nameA).toBe("Priya");
    expect(hero?.data.nameB).toBe("Rahul");
    expect(updatedDoc.theme.preset).toBe(targetTemplate.themePreset);
  });
});
