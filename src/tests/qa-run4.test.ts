/**
 * QA run 4 (26 Dec): the pure pieces of the fixes for ISSUE-076 to 089.
 */
import { describe, expect, it } from "vitest";
import { fmtStorageSize, storageSeriesAt, storageUsedPercent } from "@/lib/storage-summary";
import { buildGalleryOverview, type OverviewPhoto } from "@/lib/storage/gallery-overview";
import {
  planFromProposal,
  proposalPaymentState,
  quoteUrlWithSlug,
  splitsFromMilestones,
} from "@/lib/project-plan";

const MB = 1024 * 1024;
const GB = 1024 * MB;

describe("storage figures (ISSUE-076/080)", () => {
  it("formats small studios in MB rather than 0.0 GB", () => {
    expect(fmtStorageSize(0)).toBe("0 GB");
    expect(fmtStorageSize(5.4 * MB)).toBe("5.4 MB");
    expect(fmtStorageSize(16 * GB)).toBe("16.0 GB");
    expect(fmtStorageSize(2048)).toBe("2 KB");
  });

  it("draws the bar from used ÷ allocated, not a fixed 40%", () => {
    expect(storageUsedPercent(16 * GB, 500 * GB)).toBeCloseTo(3.2, 1);
    expect(storageUsedPercent(0, 500 * GB)).toBe(0);
    // Anything stored shows at least a sliver.
    expect(storageUsedPercent(5.4 * MB, 250 * GB)).toBe(1);
    expect(storageUsedPercent(600 * GB, 500 * GB)).toBe(100);
    expect(storageUsedPercent(1 * GB, 0)).toBe(0);
  });

  it("works out month-end totals from today's total and recent uploads", () => {
    const nov30 = Date.UTC(2026, 10, 30, 23, 59, 59);
    const dec31 = Date.UTC(2026, 11, 31, 23, 59, 59);
    const recent = [
      { bytes: 100, created_at: "2026-12-10T10:00:00Z" },
      { bytes: 50, created_at: "2026-12-20T10:00:00Z" },
    ];
    expect(storageSeriesAt(1000, recent, [nov30, dec31])).toEqual([850, 1000]);
  });
});

describe("gallery counts (ISSUE-086)", () => {
  const photo = (id: string, o: Partial<OverviewPhoto> = {}): OverviewPhoto => ({
    id,
    album_id: "a",
    entity_id: null,
    bytes: 10,
    starred: false,
    mime: "image/jpeg",
    original_name: `${id}.jpg`,
    created_at: "2026-12-01T10:00:00Z",
    thumb_status: "ready",
    thumb_width: 480,
    thumb_height: 320,
    ...o,
  });

  it("counts photos and other files apart", () => {
    const o = buildGalleryOverview(
      [{ id: "a", name: "QA", project_id: null, created_at: "2026-12-01" }],
      [],
      [
        photo("p1"),
        photo("p2"),
        photo("p3"),
        photo("p4"),
        photo("p5"),
        photo("notes", { mime: "text/plain", original_name: "notes.txt" }),
      ],
    );
    expect(o.albums[0]).toMatchObject({ count: 5, files: 1, bytes: 60 });
  });
});

describe("payment plan from a signed proposal (ISSUE-087)", () => {
  const milestones = [
    { name: "Booking Advance", amount: 24000 },
    { name: "Shoot Completion", amount: 48000 },
    { name: "Final Delivery", amount: 48000 },
  ];

  it("dates the shoot-day milestone on the event date", () => {
    const splits = splitsFromMilestones(milestones, "2026-12-26T09:00:00Z", "2027-03-12");
    expect(splits.map((s) => s.due_date)).toEqual(["2026-12-26", "2027-03-12", ""]);
  });

  it("leaves the dates blank with no event date", () => {
    const splits = splitsFromMilestones(milestones, "2026-12-26T09:00:00Z");
    expect(splits.map((s) => s.due_date)).toEqual(["2026-12-26", "", ""]);
  });

  it("keeps a delivery date the studio set when the plan is rewritten", () => {
    const first = planFromProposal(
      { subtotal: 120000, total_amount: 120000, milestones },
      {},
      {
        signedOn: "2026-12-26",
        shootDay: { name: "Wedding", date: "2027-03-12" },
      },
    );
    first.payments.splits[2].due_date = "2027-04-15";
    const again = planFromProposal({ subtotal: 120000, total_amount: 120000, milestones }, first, {
      signedOn: "2026-12-26",
      shootDay: { name: "Wedding", date: "2027-03-12" },
    });
    expect(again.payments.splits.map((s: { due_date: string }) => s.due_date)).toEqual([
      "2026-12-26",
      "2027-03-12",
      "2027-04-15",
    ]);
  });

  it("puts the signed-proposal link on the studio's current address", () => {
    const old = "https://studio.ryzionos.com/qa-lens-studio-cfec18ed/proposal/tok123";
    expect(quoteUrlWithSlug(old, "qa-lens-studio-pro")).toBe(
      "https://studio.ryzionos.com/qa-lens-studio-pro/proposal/tok123",
    );
    expect(quoteUrlWithSlug(old, "qa-lens-studio-cfec18ed")).toBe(old);
    // A link the studio pasted by hand is left alone.
    expect(quoteUrlWithSlug("https://drive.google.com/file/d/x", "qa-lens-studio-pro")).toBe(
      "https://drive.google.com/file/d/x",
    );
    expect(quoteUrlWithSlug("", "x")).toBe("");
  });
});

describe("Clients row after recording a payment (ISSUE-089)", () => {
  it("is part paid straight from the milestones being saved", () => {
    expect(
      proposalPaymentState({
        total_amount: 120000,
        milestones: [
          { name: "Booking Advance", amount: 24000, paid: true },
          { name: "Shoot Completion", amount: 48000 },
          { name: "Final Delivery", amount: 48000 },
        ],
      }),
    ).toEqual({ state: "partial", received: 24000, total: 120000 });
  });
});
