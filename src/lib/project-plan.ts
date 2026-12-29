/**
 * A project's payment plan, written from the proposal the client signed.
 *
 * Money for a booking lived in three places that never talked to each other: the signed
 * proposal (its milestones carry `paid` flags set from the Clients page), the project's payment
 * plan in `projects.notes`, and Finance. Signing created a project with only `budget_inr`, so
 * the Payments tab fell back to 18% GST on a proposal signed with GST off, the splits were empty,
 * the client portal showed the whole amount as due, and an advance recorded on the Clients page
 * never reached the project, Finance or the dashboard (QA 25 Dec, ISSUE-051/052/069).
 *
 * Now signing writes the plan from the proposal (base, GST as signed, one split per milestone),
 * and a payment recorded on either side is mirrored to the other through `milestone_index`.
 * Pure functions only, so the rules are unit-tested.
 */

import type { Loose } from "./db-loose";

export type ProposalMilestone = {
  name?: string | null;
  pct?: number | string | null;
  amount?: number | string | null;
  amount_received?: number | string | null;
  paid?: boolean | null;
  paid_at?: string | null;
  mode?: string | null;
};

export type ProposalForPlan = {
  subtotal?: number | string | null;
  gst_enabled?: boolean | null;
  gst_rate?: number | string | null;
  gst_amount?: number | string | null;
  total_amount?: number | string | null;
  milestones?: ProposalMilestone[] | null;
};

export type PlanSplit = {
  label: string;
  amount: number;
  due_date: string;
  mode: string;
  status: "Pending" | "Received";
  received_at?: string | null;
  /** Which proposal milestone this split mirrors. Splits the studio adds by hand have none. */
  milestone_index?: number;
};

export type ProjectNotes = Record<string, Loose>;

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const toPaise = (n: number) => Math.round(n * 100) / 100;
const isoDay = (d: string | null | undefined) => (d ? String(d).slice(0, 10) : "");

/** Notes as an object. Free-form text is kept under `legacyText` rather than dropped. */
export function parseNotesObject(raw: string | null | undefined): ProjectNotes {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {
    // not JSON
  }
  return { legacyText: raw };
}

/** True when the notes already carry a payment plan built from a proposal. */
export function hasProposalPlan(notes: ProjectNotes): boolean {
  const splits = notes?.payments?.splits;
  return (
    Array.isArray(splits) && splits.some((s: PlanSplit) => typeof s?.milestone_index === "number")
  );
}

/** True when the notes carry any payment plan at all (a studio-made one counts). */
export function hasAnyPlan(notes: ProjectNotes): boolean {
  return !!notes?.payments && typeof notes.payments === "object";
}

/**
 * True when the signed proposal should (re)write the plan: there is no plan, or only the old
 * blank default (18% GST, no splits) that saving a PIN or schedule used to write. A plan with
 * splits, or one already built from the proposal, is the studio's and is left alone.
 */
export function needsPlanFromProposal(notes: ProjectNotes): boolean {
  if (hasProposalPlan(notes)) return false;
  const splits = notes?.payments?.splits;
  return !(Array.isArray(splits) && splits.length > 0);
}

/** A milestone paid on the shoot day ("Shoot Completion", "On the wedding day"). */
const SHOOT_MILESTONE = /\b(shoot|event|wedding|function|ceremony)\b/i;

/**
 * Splits for a signed proposal: one per milestone, amounts as signed (they already include GST
 * when GST is on). The advance is due on signing and a shoot-day milestone on the event date; the
 * rest (final delivery) have no date until the studio sets one. "Shoot Completion" showed "—" on a
 * booking with a known event date (QA 26 Dec, ISSUE-087).
 */
export function splitsFromMilestones(
  milestones: ProposalMilestone[] | null | undefined,
  signedOn: string,
  eventDate?: string | null,
): PlanSplit[] {
  return (milestones ?? []).map((m, i) => ({
    label: (m.name || `Milestone ${i + 1}`).trim(),
    amount: toPaise(num(m.amount)),
    due_date:
      i === 0
        ? isoDay(signedOn)
        : eventDate && SHOOT_MILESTONE.test(m.name || "")
          ? isoDay(eventDate)
          : "",
    mode: m.mode || "Bank Transfer",
    status: m.paid ? "Received" : "Pending",
    received_at: m.paid ? isoDay(m.paid_at) || isoDay(signedOn) : null,
    milestone_index: i,
  }));
}

/**
 * The project's notes with the payment plan taken from the signed proposal. Everything else in
 * the notes (PIN, schedule, deliverables, a link the studio pasted) is kept. Splits the studio
 * added by hand are kept; a split already received stays received even if the new version's
 * milestone isn't marked paid, because money that came in doesn't vanish with a revision.
 */
export function planFromProposal(
  proposal: ProposalForPlan,
  existing: ProjectNotes,
  opts: {
    signedOn: string;
    quoteUrl?: string | null;
    invoiceNumber?: string | null;
    /** The shoot day signing put on the calendar; added to an empty schedule. */
    shootDay?: { name: string; date: string; calendarEventId?: string | null } | null;
  },
): ProjectNotes {
  const gstOn = !!proposal.gst_enabled && num(proposal.gst_rate) > 0;
  const taxPct = gstOn ? num(proposal.gst_rate) : 0;
  const base = toPaise(num(proposal.subtotal));
  const gstAmount = gstOn ? toPaise(num(proposal.gst_amount)) : 0;

  const oldSplits: PlanSplit[] = Array.isArray(existing?.payments?.splits)
    ? existing.payments.splits
    : [];
  const manual = oldSplits.filter((s) => typeof s?.milestone_index !== "number");
  const fromProposal = splitsFromMilestones(
    proposal.milestones,
    opts.signedOn,
    opts.shootDay?.date ?? null,
  ).map((fresh) => {
    const old = oldSplits.find((o) => o?.milestone_index === fresh.milestone_index);
    // A date the studio set by hand survives a re-write from a newer proposal version.
    const s = old?.due_date && !fresh.due_date ? { ...fresh, due_date: old.due_date } : fresh;
    if (old?.status === "Received" && s.status !== "Received") {
      return {
        ...s,
        status: "Received" as const,
        received_at: old.received_at ?? null,
        mode: old.mode || s.mode,
      };
    }
    return s;
  });

  const schedule: ProjectNotes[] = Array.isArray(existing?.schedule) ? existing.schedule : [];
  const withShootDay =
    schedule.length === 0 && opts.shootDay?.date
      ? [
          {
            name: opts.shootDay.name,
            time: "TBD",
            date: isoDay(opts.shootDay.date),
            start_time: null,
            end_time: null,
            details: "Added when the proposal was signed.",
            calendar_event_id: opts.shootDay.calendarEventId ?? null,
          },
        ]
      : schedule;

  return {
    legacyText: "",
    client_pin: "",
    deliverables: [],
    ...existing,
    schedule: withShootDay,
    quote_url: opts.quoteUrl || existing?.quote_url || "",
    gst_type: gstOn ? "exclusive" : "none",
    gst_rate: taxPct,
    gst_amount: gstAmount,
    payments: {
      ...(existing?.payments ?? {}),
      total_amount: base,
      tax_pct: taxPct,
      gst_type: gstOn ? "exclusive" : "none",
      gst_amount: gstAmount,
      splits: [...fromProposal, ...manual],
      ...(opts.invoiceNumber || existing?.payments?.invoice_number
        ? { invoice_number: existing?.payments?.invoice_number || opts.invoiceNumber }
        : {}),
    },
  };
}

/**
 * The signed-proposal link with the studio's current address. The link is saved at signing, so
 * after the studio changed its address the portal still showed the old one (ISSUE-087). The page
 * is found by its token either way; only the address the client sees changes. Other links (one
 * the studio pasted) are left as they are.
 */
export function quoteUrlWithSlug(
  url: string | null | undefined,
  slug: string | null | undefined,
): string {
  if (!url) return "";
  if (!slug) return url;
  const m = /^(https?:\/\/[^/]+)\/([^/?#]+)\/proposal\/([^/?#]+)(.*)$/.exec(url);
  if (!m || m[2] === slug) return url;
  return `${m[1]}/${slug}/proposal/${m[3]}${m[4]}`;
}

/** Mirror the proposal's milestone payments onto the project's splits (Clients page → project). */
export function syncSplitsFromMilestones(
  notes: ProjectNotes,
  milestones: ProposalMilestone[] | null | undefined,
  today: string,
): ProjectNotes {
  const splits: PlanSplit[] = Array.isArray(notes?.payments?.splits) ? notes.payments.splits : [];
  const list = milestones ?? [];
  let changed = false;
  const next = splits.map((s) => {
    if (typeof s?.milestone_index !== "number") return s;
    const m = list[s.milestone_index];
    if (!m) return s;
    const paid = !!m.paid;
    if (paid && s.status !== "Received") {
      changed = true;
      return {
        ...s,
        status: "Received" as const,
        received_at: isoDay(m.paid_at) || isoDay(today),
        mode: m.mode || s.mode,
      };
    }
    if (!paid && s.status === "Received") {
      changed = true;
      return { ...s, status: "Pending" as const, received_at: null };
    }
    return s;
  });
  if (!changed) return notes;
  return { ...notes, payments: { ...notes.payments, splits: next } };
}

/** Mirror the project's split payments back onto the proposal's milestones (project → Clients). */
export function syncMilestonesFromSplits(
  milestones: ProposalMilestone[] | null | undefined,
  splits: PlanSplit[] | null | undefined,
): { milestones: ProposalMilestone[]; changed: boolean } {
  const list = (milestones ?? []).map((m) => ({ ...m }));
  let changed = false;
  for (const s of splits ?? []) {
    if (typeof s?.milestone_index !== "number") continue;
    const m = list[s.milestone_index];
    if (!m) continue;
    const received = s.status === "Received";
    if (received && !m.paid) {
      m.paid = true;
      m.paid_at = s.received_at
        ? new Date(`${isoDay(s.received_at)}T00:00:00Z`).toISOString()
        : new Date().toISOString();
      m.amount_received = num(m.amount);
      if (s.mode) m.mode = s.mode;
      changed = true;
    } else if (!received && m.paid) {
      m.paid = false;
      m.paid_at = null;
      m.amount_received = 0;
      changed = true;
    }
  }
  return { milestones: list, changed };
}

/** How much of a signed proposal has been paid, for the Clients list badge (ISSUE-052). */
export function proposalPaymentState(proposal: ProposalForPlan | null | undefined): {
  state: "paid" | "partial" | "unpaid" | "none";
  received: number;
  total: number;
} {
  if (!proposal) return { state: "none", received: 0, total: 0 };
  const total = toPaise(num(proposal.total_amount));
  const received = toPaise(
    (proposal.milestones ?? []).reduce(
      (s, m) => s + (m.paid ? num(m.amount) : Math.min(num(m.amount_received), num(m.amount))),
      0,
    ),
  );
  if (total <= 0) return { state: "none", received, total };
  if (received >= total - 0.5) return { state: "paid", received, total };
  if (received > 0) return { state: "partial", received, total };
  return { state: "unpaid", received, total };
}
