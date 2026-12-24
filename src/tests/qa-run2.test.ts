import { describe, expect, it } from "vitest";
import { findStageForRole, isForwardMove } from "@/lib/crm-stage-roles";
import { nextStepFor, scoreLead } from "@/lib/lead-score";
import {
  GST_STATE_OPTIONS,
  defaultSacFor,
  isValidGstin,
  placeOfSupplyLabel,
  readInvoiceTaxMeta,
  splitGst,
  stateCodeFromGstin,
} from "@/lib/gst";

// The photography pipeline studios already have in prod (seeded before the October rename).
const photo = [
  { id: "s0", name: "Inquiry", position: 0 },
  { id: "s1", name: "Consultation", position: 1 },
  { id: "s2", name: "Quotation Sent", position: 2 },
  { id: "s3", name: "Deposit Paid", position: 3 },
  { id: "s4", name: "Shoot & Deliverables", position: 4, is_won: true },
  { id: "s5", name: "Completed", position: 5, is_won: true },
];
const events = [
  { id: "e0", name: "Inquiry", position: 0 },
  { id: "e1", name: "Requirements Brief", position: 1 },
  { id: "e2", name: "Master Proposal", position: 2 },
  { id: "e3", name: "Contract Signed", position: 3 },
  { id: "e4", name: "Event Execution", position: 4, is_won: true },
];
const legacy = [
  { id: "l0", name: "New Enquiry", position: 0 },
  { id: "l1", name: "Qualified", position: 1 },
  { id: "l2", name: "Proposal Sent", position: 2 },
  { id: "l3", name: "Negotiation", position: 3 },
  { id: "l4", name: "Booked", position: 4, is_won: true },
  { id: "l5", name: "Lost", position: 5, is_lost: true },
];

describe("CRM stage roles (ISSUE-041)", () => {
  it("finds the quote stage, including 'Quotation Sent', which /quote/ missed", () => {
    expect(findStageForRole(photo, "quote")?.id).toBe("s2");
    expect(findStageForRole(events, "quote")?.id).toBe("e2");
    expect(findStageForRole(legacy, "quote")?.id).toBe("l2");
  });

  it("moves a signed lead to a 'signed' stage, else the quote stage, never a won stage", () => {
    expect(findStageForRole(events, "signed")?.id).toBe("e3");
    expect(findStageForRole(legacy, "signed")?.id).toBe("l3");
    // Photography has no signed stage: the lead waits at Quotation Sent for the advance.
    expect(findStageForRole(photo, "signed")?.id).toBe("s2");
  });

  it("finds the booked stage once the advance is paid", () => {
    expect(findStageForRole(photo, "booked")?.id).toBe("s3");
    expect(findStageForRole(legacy, "booked")?.id).toBe("l4");
    expect(findStageForRole(events, "booked")?.id).toBe("e4");
  });

  it("handles the newer pipelines, where early stages are named 'Trial Booked' / 'Site Tour Booked'", () => {
    const st = (id: string, name: string, position: number, extra = {}) => ({
      id,
      name,
      position,
      ...extra,
    });
    const makeup = [
      st("m0", "New Enquiry", 0),
      st("m1", "Trial Booked", 1),
      st("m2", "Quote Sent", 2),
      st("m3", "Advance Pending", 3),
      st("m4", "Confirmed", 4, { is_won: true }),
      st("m5", "Lost", 5, { is_lost: true }),
    ];
    expect(findStageForRole(makeup, "quote")?.id).toBe("m2");
    expect(findStageForRole(makeup, "signed")?.id).toBe("m3");
    expect(findStageForRole(makeup, "booked")?.id).toBe("m4");
    expect(isForwardMove(makeup, "m3", findStageForRole(makeup, "booked")!)).toBe(true);

    const venue = [
      st("v0", "Inquiry", 0),
      st("v1", "Site Tour Booked", 1),
      st("v2", "Hold Applied", 2),
      st("v3", "Contract Sent", 3),
      st("v4", "Booked", 4, { is_won: true }),
      st("v5", "Lost", 5, { is_lost: true }),
    ];
    expect(findStageForRole(venue, "signed")?.id).toBe("v3");
    expect(findStageForRole(venue, "booked")?.id).toBe("v4");

    const corporate = [
      st("c0", "RFP Received", 0),
      st("c1", "Pitch Submitted", 1),
      st("c2", "PO Approved", 2),
      st("c3", "Pre-Event", 3),
      st("c4", "Execution", 4, { is_won: true }),
      st("c5", "Lost", 5, { is_lost: true }),
    ];
    expect(findStageForRole(corporate, "quote")?.id).toBe("c1");
    expect(findStageForRole(corporate, "signed")?.id).toBe("c2");
    expect(findStageForRole(corporate, "booked")?.id).toBe("c4");

    const rental = [
      st("r0", "Inquiry", 0),
      st("r1", "Inventory Checked", 1),
      st("r2", "Estimate Sent", 2),
      st("r3", "Deposit Paid", 3),
      st("r4", "Dispatched", 4, { is_won: true }),
    ];
    expect(findStageForRole(rental, "quote")?.id).toBe("r2");
    expect(findStageForRole(rental, "booked")?.id).toBe("r3");
  });

  it("only moves leads forward", () => {
    const quote = findStageForRole(photo, "quote")!;
    expect(isForwardMove(photo, "s0", quote)).toBe(true);
    expect(isForwardMove(photo, "s2", quote)).toBe(false);
    expect(isForwardMove(photo, "s4", quote)).toBe(false);
    expect(isForwardMove(photo, null, quote)).toBe(true);
    expect(isForwardMove(legacy, "l5", findStageForRole(legacy, "quote")!)).toBe(true);
  });
});

describe("lead score and next step (ISSUE-039)", () => {
  const now = new Date("2026-12-24T12:00:00").getTime();
  const sparse = {
    contact_phone: "abc",
    budget_amount: 150000,
    source: "Instagram",
    stage_id: "s0",
  };
  const full = {
    contact_email: "ananya@example.com",
    contact_phone: "+91 98765 43210",
    wedding_date: "2027-03-20",
    budget_amount: 80000,
    source: "Referral",
    stage_id: "s0",
  };

  it("scores leads differently from their details", () => {
    const a = scoreLead(sparse, photo, now);
    const b = scoreLead(full, photo, now);
    expect(a).not.toBe(b);
    expect(b).toBeGreaterThan(a);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(b).toBeLessThanOrEqual(100);
  });

  it("rises as the lead moves through the pipeline, and is high once signed", () => {
    expect(scoreLead({ ...full, stage_id: "s2" }, photo, now)).toBeGreaterThan(
      scoreLead(full, photo, now),
    );
    expect(
      scoreLead({ ...full, signed_proposal: { total: 70000, signed_at: null } }, photo, now),
    ).toBeGreaterThanOrEqual(90);
    expect(scoreLead({ ...full, stage_id: "l5" }, legacy, now)).toBe(5);
  });

  it("suggests the most important missing step", () => {
    expect(nextStepFor({ stage_id: "s0" }, photo, now)).toMatch(/email or a phone/);
    expect(nextStepFor(sparse, photo, now)).toMatch(/email or a phone/);
    expect(nextStepFor({ ...full, wedding_date: null }, photo, now)).toMatch(/event date/);
    expect(nextStepFor({ ...full, budget_amount: null }, photo, now)).toMatch(/budget/);
    expect(nextStepFor(full, photo, now)).toMatch(/Send a proposal/);
    expect(nextStepFor({ ...full, stage_id: "s2" }, photo, now)).toMatch(/quotation/);
    expect(nextStepFor({ ...full, wedding_date: "2027-01-05" }, photo, now)).toMatch(/12 days/);
  });
});

describe("tax invoice GST split (ISSUE-044)", () => {
  const telangana = "36ABCDE1234F1Z5";

  it("validates GSTINs and reads their state", () => {
    expect(isValidGstin(telangana)).toBe(true);
    expect(isValidGstin("36ABCDE1234F1Z")).toBe(false);
    expect(isValidGstin("99ABCDE1234F1Z5")).toBe(false);
    expect(stateCodeFromGstin(telangana)).toBe("36");
    expect(placeOfSupplyLabel("36")).toBe("Telangana (36)");
    expect(placeOfSupplyLabel(null)).toBeNull();
  });

  it("splits into CGST + SGST inside the studio's state", () => {
    const r = splitGst({
      taxAmount: 2520,
      ratePct: 18,
      studioGstin: telangana,
      placeOfSupply: "36",
    });
    expect(r.interState).toBe(false);
    expect(r.lines).toEqual([
      { label: "CGST (9%)", amount: 1260 },
      { label: "SGST (9%)", amount: 1260 },
    ]);
  });

  it("uses IGST for another state", () => {
    const r = splitGst({
      taxAmount: 2520,
      ratePct: 18,
      studioGstin: telangana,
      placeOfSupply: "29",
    });
    expect(r.interState).toBe(true);
    expect(r.lines).toEqual([{ label: "IGST (18%)", amount: 2520 }]);
  });

  it("keeps odd paise whole across the two halves", () => {
    const r = splitGst({ taxAmount: 100.01, ratePct: 18, studioGstin: telangana });
    expect(r.lines[0].amount + r.lines[1].amount).toBeCloseTo(100.01, 2);
  });

  it("treats a studio without GSTIN as intra-state, and no tax as no lines", () => {
    expect(splitGst({ taxAmount: 900, ratePct: 18 }).lines).toHaveLength(2);
    expect(splitGst({ taxAmount: 0, ratePct: 18, studioGstin: telangana }).lines).toEqual([]);
  });

  it("defaults the SAC only where the code is certain, and reads stored metadata safely", () => {
    expect(defaultSacFor("photography")).toBe("998383");
    expect(defaultSacFor("event_company")).toBe("998596");
    expect(defaultSacFor("makeup")).toBe("");
    expect(readInvoiceTaxMeta(null)).toEqual({
      client_gstin: null,
      place_of_supply: null,
      sac: null,
    });
    expect(
      readInvoiceTaxMeta({ client_gstin: telangana, place_of_supply: "36", sac: 998383 }),
    ).toEqual({ client_gstin: telangana, place_of_supply: "36", sac: null });
  });

  it("lists every state in the dropdown by name, 01–09 included", () => {
    const names = GST_STATE_OPTIONS.map((o) => o.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(GST_STATE_OPTIONS.find((o) => o.code === "07")?.name).toBe("Delhi");
    expect(names.indexOf("Andhra Pradesh")).toBeLessThan(names.indexOf("Delhi"));
  });
});
