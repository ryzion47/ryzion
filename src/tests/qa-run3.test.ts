import { describe, it, expect, beforeAll } from "vitest";
import {
  planFromProposal,
  splitsFromMilestones,
  syncSplitsFromMilestones,
  syncMilestonesFromSplits,
  proposalPaymentState,
  hasProposalPlan,
  needsPlanFromProposal,
  parseNotesObject,
  type PlanSplit,
} from "../lib/project-plan";
import {
  milestonePctError,
  validUntilError,
  isProposalExpired,
  indiaToday,
} from "../lib/proposal-rules";
import { formatInrShort, formatInr } from "../lib/format-money";
import { daysUntil, timeAgo } from "../lib/format-date";
import { isBookedStage } from "../lib/crm-stage-roles";
import {
  projectInvoiceNumber,
  stampedInvoiceNumbers,
  projectContract,
} from "../lib/finance-ledger";
import {
  phoneProblem,
  websiteProblem,
  normalizeWebsite,
  emailProblem,
} from "../lib/contact-validation";
import { isPhotoFile, fileExtLabel } from "../lib/storage/photo-kind";
import {
  signPortalPass,
  verifyPortalPass,
  isPortalPass,
  PORTAL_PASS_TTL_MS,
} from "../lib/portal-access.server";

// The signed booking from QA run 3: ₹70,000 with GST off, 20/50/30 milestones.
const signed = {
  subtotal: 70000,
  gst_enabled: false,
  gst_rate: 18,
  gst_amount: 0,
  total_amount: 70000,
  milestones: [
    { name: "Booking advance", pct: 20, amount: 14000, paid: false },
    { name: "Shoot day", pct: 50, amount: 35000, paid: false },
    { name: "Final delivery", pct: 30, amount: 21000, paid: false },
  ],
};

describe("project plan from a signed proposal (ISSUE-051/069)", () => {
  it("uses the signed base, no GST when the quote had it off, and one split per milestone", () => {
    const notes = planFromProposal(signed, { client_pin: "482913" }, { signedOn: "2026-12-24" });
    expect(notes.payments.total_amount).toBe(70000);
    expect(notes.payments.tax_pct).toBe(0);
    expect(notes.payments.gst_type).toBe("none");
    expect(notes.payments.splits.map((s: PlanSplit) => s.amount)).toEqual([14000, 35000, 21000]);
    expect(notes.payments.splits[0].due_date).toBe("2026-12-24");
    expect(notes.payments.splits[1].due_date).toBe("");
    // The rest of the notes survive.
    expect(notes.client_pin).toBe("482913");
    expect(hasProposalPlan(notes)).toBe(true);
  });

  it("keeps GST when the quote was signed with it", () => {
    const notes = planFromProposal(
      { ...signed, gst_enabled: true, gst_amount: 12600, total_amount: 82600 },
      {},
      { signedOn: "2026-12-24" },
    );
    expect(notes.payments.tax_pct).toBe(18);
    expect(notes.payments.gst_type).toBe("exclusive");
    expect(notes.payments.gst_amount).toBe(12600);
  });

  it("keeps hand-made splits and money already received across a revision", () => {
    const first = planFromProposal(
      { ...signed, milestones: signed.milestones.map((m, i) => ({ ...m, paid: i === 0 })) },
      {},
      { signedOn: "2026-12-24" },
    );
    first.payments.splits.push({
      label: "Album upgrade",
      amount: 5000,
      due_date: "",
      mode: "UPI",
      status: "Pending",
    });
    const revised = planFromProposal(signed, first, { signedOn: "2026-12-26" });
    expect(revised.payments.splits[0].status).toBe("Received");
    expect(revised.payments.splits.at(-1).label).toBe("Album upgrade");
  });

  it("adds the shoot day to an empty schedule and the signed quote link, and keeps a stamped invoice number", () => {
    const notes = planFromProposal(
      signed,
      { payments: { invoice_number: "INV-2026-0003" } },
      {
        signedOn: "2026-12-24",
        quoteUrl: "https://studio.example/s/proposal/abc",
        invoiceNumber: "INV-2026-0009",
        shootDay: { name: "Wedding", date: "2027-02-20T10:00:00Z" },
      },
    );
    expect(notes.schedule).toHaveLength(1);
    expect(notes.schedule[0].date).toBe("2027-02-20");
    expect(notes.quote_url).toBe("https://studio.example/s/proposal/abc");
    expect(notes.payments.invoice_number).toBe("INV-2026-0003");
  });

  it("marks paid milestones as received splits", () => {
    const splits = splitsFromMilestones(
      [{ name: "Advance", amount: 14000, paid: true, paid_at: "2026-12-24T09:00:00Z" }],
      "2026-12-20",
    );
    expect(splits[0]).toMatchObject({
      status: "Received",
      received_at: "2026-12-24",
      milestone_index: 0,
    });
  });

  it("rewrites a blank default plan from the proposal, but never a studio's own splits", () => {
    expect(needsPlanFromProposal({})).toBe(true);
    // What saving a PIN used to write: 18% GST, no splits (the Sana × Imran case).
    expect(
      needsPlanFromProposal({
        client_pin: "1",
        payments: { total_amount: 70000, tax_pct: 18, splits: [] },
      }),
    ).toBe(true);
    expect(
      needsPlanFromProposal({
        payments: {
          splits: [
            { label: "Advance", amount: 10000, due_date: "", mode: "UPI", status: "Pending" },
          ],
        },
      }),
    ).toBe(false);
    expect(needsPlanFromProposal(planFromProposal(signed, {}, { signedOn: "2026-12-24" }))).toBe(
      false,
    );
  });

  it("reads free-form notes without losing them", () => {
    expect(parseNotesObject("call before 6pm")).toEqual({ legacyText: "call before 6pm" });
    expect(parseNotesObject(null)).toEqual({});
  });
});

describe("payments flow both ways between Clients and the project (ISSUE-052)", () => {
  const plan = planFromProposal(signed, {}, { signedOn: "2026-12-24" });

  it("an advance marked on the Clients page becomes a received split", () => {
    const milestones = signed.milestones.map((m, i) => ({
      ...m,
      paid: i === 0,
      paid_at: "2026-12-25T06:00:00Z",
    }));
    const next = syncSplitsFromMilestones(plan, milestones, "2026-12-25");
    expect(next.payments.splits[0].status).toBe("Received");
    expect(next.payments.splits[0].received_at).toBe("2026-12-25");
    expect(next.payments.splits[1].status).toBe("Pending");
  });

  it("returns the same object when nothing changed", () => {
    expect(syncSplitsFromMilestones(plan, signed.milestones, "2026-12-25")).toBe(plan);
  });

  it("a split marked received on the project marks the milestone paid, and undoing it unmarks", () => {
    const splits = plan.payments.splits.map((s: PlanSplit, i: number) =>
      i === 0 ? { ...s, status: "Received" as const, received_at: "2026-12-25", mode: "UPI" } : s,
    );
    const paid = syncMilestonesFromSplits(signed.milestones, splits);
    expect(paid.changed).toBe(true);
    expect(paid.milestones[0]).toMatchObject({ paid: true, amount_received: 14000, mode: "UPI" });
    const undone = syncMilestonesFromSplits(paid.milestones, plan.payments.splits);
    expect(undone.milestones[0].paid).toBe(false);
  });

  it("the Clients badge says part paid, not Paid, after only the advance", () => {
    const state = proposalPaymentState({
      ...signed,
      milestones: signed.milestones.map((m, i) => ({ ...m, paid: i === 0 })),
    });
    expect(state).toEqual({ state: "partial", received: 14000, total: 70000 });
    expect(proposalPaymentState(signed).state).toBe("unpaid");
    expect(
      proposalPaymentState({
        ...signed,
        milestones: signed.milestones.map((m) => ({ ...m, paid: true })),
      }).state,
    ).toBe("paid");
    expect(proposalPaymentState(null).state).toBe("none");
  });

  it("Finance reads the plan with no GST when the project has none", () => {
    const c = projectContract({
      id: "p1",
      name: "Sana × Imran",
      budget_inr: 70000,
      notes: JSON.stringify(
        syncSplitsFromMilestones(
          plan,
          signed.milestones.map((m, i) => ({ ...m, paid: i === 0 })),
          "2026-12-25",
        ),
      ),
    } as Parameters<typeof projectContract>[0]);
    // ₹70,000, no 18% added, the ₹14,000 advance counted as paid (INV showed Paid ₹0).
    expect(c).toMatchObject({ taxAmount: 0, totalAmount: 70000, paid: 14000, gstType: "none" });
  });
});

describe("proposal rules (ISSUE-053/055)", () => {
  it("milestones must each be 0–100 and add up to 100", () => {
    expect(milestonePctError(signed.milestones)).toBeNull();
    expect(
      milestonePctError([
        { name: "A", pct: 60 },
        { name: "B", pct: 60 },
      ]),
    ).toMatch(/120%/);
    expect(milestonePctError([{ name: "A", pct: 150 }])).toMatch(/between 0 and 100/);
    expect(milestonePctError([{ name: "A", pct: "" }])).toMatch(/between 0 and 100/);
    expect(milestonePctError([])).toBeNull();
  });

  it("a past Valid Until can't be saved, and the proposal is expired the day after", () => {
    const noonIst25Dec = Date.UTC(2026, 11, 25, 6, 30);
    expect(indiaToday(noonIst25Dec)).toBe("2026-12-25");
    expect(validUntilError("2026-12-24", noonIst25Dec)).toMatch(/past/);
    expect(validUntilError("2026-12-25", noonIst25Dec)).toBeNull();
    expect(validUntilError("", noonIst25Dec)).toBeNull();
    expect(isProposalExpired("2026-12-24", noonIst25Dec)).toBe(true);
    expect(isProposalExpired("2026-12-25", noonIst25Dec)).toBe(false);
    expect(isProposalExpired(null, noonIst25Dec)).toBe(false);
  });

  it("India's date is used, not UTC's, late at night", () => {
    // 11:30 pm IST on 25 Dec is still 25 Dec in India although UTC is 18:00 the same day;
    // 00:30 IST on 26 Dec is 19:00 UTC on 25 Dec.
    expect(indiaToday(Date.UTC(2026, 11, 25, 19, 0))).toBe("2026-12-26");
  });
});

describe("one way of counting and writing (ISSUE-058/062/063)", () => {
  it("a booked lead is won, or past an advance-paid stage, never lost", () => {
    expect(isBookedStage({ id: "s1", name: "Won", is_won: true })).toBe(true);
    expect(isBookedStage({ id: "s2", name: "Advance Paid" })).toBe(true);
    expect(isBookedStage({ id: "s3", name: "Deposit received" })).toBe(true);
    expect(isBookedStage({ id: "s4", name: "Proposal sent" })).toBe(false);
    expect(isBookedStage({ id: "s5", name: "Advance Paid", is_lost: true })).toBe(false);
    expect(isBookedStage(null)).toBe(false);
  });

  it("short rupees read the same everywhere", () => {
    expect(formatInrShort(950)).toBe("₹950");
    expect(formatInrShort(8500)).toBe("₹8.5K");
    expect(formatInrShort(70000)).toBe("₹70K");
    expect(formatInrShort(120000)).toBe("₹1.2L");
    expect(formatInrShort(25000000)).toBe("₹2.5Cr");
    expect(formatInrShort(null)).toBe("₹0");
    expect(formatInr(82600)).toBe("₹82,600");
  });

  it("days until counts calendar days, so the evening doesn't lose one", () => {
    const evening = new Date(2026, 11, 25, 21, 0);
    expect(daysUntil(new Date(2026, 11, 28, 9, 0), evening)).toBe(3);
    expect(daysUntil(new Date(2026, 11, 25, 6, 0), evening)).toBe(0);
    expect(daysUntil(new Date(2026, 11, 24, 23, 0), evening)).toBe(-1);
    expect(daysUntil(null, evening)).toBeNull();
  });

  it("activity times are relative", () => {
    const now = Date.UTC(2026, 11, 25, 12, 0);
    expect(timeAgo(now - 20_000, now)).toBe("just now");
    expect(timeAgo(now - 5 * 60_000, now)).toBe("5m");
    expect(timeAgo(now - 3 * 3600_000, now)).toBe("3h");
    expect(timeAgo(now - 2 * 86400_000, now)).toBe("2d");
    expect(timeAgo("", now)).toBe("");
  });
});

describe("one invoice series (ISSUE-068)", () => {
  it("a stamped number wins; old plans keep their code number", () => {
    const stamped = {
      id: "p1",
      name: "Sana × Imran",
      notes: JSON.stringify({ payments: { invoice_number: "INV-2026-0003" } }),
    };
    const legacy = { id: "p2", name: "Priya × Rahul", notes: JSON.stringify({ payments: {} }) };
    expect(projectInvoiceNumber(stamped)).toBe("INV-2026-0003");
    expect(projectInvoiceNumber(legacy)).toMatch(/^INV-[A-Z0-9]+-01$/);
    expect(stampedInvoiceNumbers([stamped, legacy, { notes: null }])).toEqual(["INV-2026-0003"]);
  });
});

describe("contact details are checked (ISSUE-073)", () => {
  it("phone numbers", () => {
    expect(phoneProblem("+91 98765 43210")).toBeNull();
    expect(phoneProblem("(040) 2345-6789")).toBeNull();
    expect(phoneProblem("")).toBeNull();
    expect(phoneProblem("abc-not-a-phone")).not.toBeNull();
    expect(phoneProblem("12345")).not.toBeNull();
    expect(phoneProblem("98+765")).not.toBeNull();
  });

  it("websites, tidied to https", () => {
    expect(websiteProblem("studio.com")).toBeNull();
    expect(websiteProblem("https://www.qa-lens.in/work")).toBeNull();
    expect(websiteProblem("not a url")).not.toBeNull();
    expect(websiteProblem("localhost")).not.toBeNull();
    expect(normalizeWebsite("studio.com")).toBe("https://studio.com");
    expect(normalizeWebsite("http://studio.com")).toBe("http://studio.com");
  });

  it("emails", () => {
    expect(emailProblem("name@studio.in")).toBeNull();
    expect(emailProblem("")).toBeNull();
    expect(emailProblem("not-an-email")).not.toBeNull();
    expect(emailProblem("a@b")).not.toBeNull();
  });
});

describe("stray files in a photo folder (ISSUE-071)", () => {
  it("photos, including RAW with an empty mime, are photos; notes.txt isn't", () => {
    expect(isPhotoFile("image/jpeg", "a.jpg")).toBe(true);
    expect(isPhotoFile("", "IMG_0001.CR3")).toBe(true);
    expect(isPhotoFile("application/octet-stream", "DSC_1.NEF")).toBe(true);
    expect(isPhotoFile("text/plain", "notes.txt")).toBe(false);
    expect(fileExtLabel("notes.txt")).toBe("TXT");
    expect(fileExtLabel(null)).toBe("FILE");
  });
});

describe("client portal pass (ISSUE-070)", () => {
  beforeAll(() => {
    process.env.PORTAL_PASS_SECRET = "test-secret-not-real";
  });
  const project = "6f1c2c1e-1111-4a4a-8b8b-123456789abc";

  it("a pass works for its project and PIN until it expires", () => {
    const now = Date.UTC(2026, 11, 25);
    const pass = signPortalPass(project, "482913", now);
    expect(isPortalPass(pass)).toBe(true);
    expect(pass).not.toContain("482913");
    expect(verifyPortalPass(pass, project, "482913", now + 1000)).toBe(true);
    expect(verifyPortalPass(pass, project, "482913", now + PORTAL_PASS_TTL_MS + 1)).toBe(false);
  });

  it("a changed PIN, another project or a tampered pass is refused", () => {
    const now = Date.UTC(2026, 11, 25);
    const pass = signPortalPass(project, "482913", now);
    expect(verifyPortalPass(pass, project, "771204", now)).toBe(false);
    expect(verifyPortalPass(pass, "6f1c2c1e-2222-4a4a-8b8b-123456789abc", "482913", now)).toBe(
      false,
    );
    const [, exp, sig] = pass.split(".");
    const extended = `pt1.${Number(exp) + 86400000}.${sig}`;
    expect(verifyPortalPass(extended, project, "482913", now)).toBe(false);
    expect(verifyPortalPass("482913", project, "482913", now)).toBe(false);
  });
});
