/**
 * Lead score and suggested next step, worked out from what the studio knows about the lead.
 *
 * Every lead used to be saved with score 60 and shown the same canned "AI insight", whatever
 * it held: a lead with phone "abc" and no date scored the same as one with full details
 * (QA 24 Dec run 2, ISSUE-039). This is a plain, explainable rule set, not AI, and it is
 * labelled that way.
 */
export type ScorableLead = {
  contact_email?: string | null;
  contact_phone?: string | null;
  wedding_date?: string | null;
  budget_amount?: number | null;
  source?: string | null;
  stage_id?: string | null;
  signed_proposal?: { total: number; signed_at: string | null } | null;
};

export type ScoreStage = {
  id: string;
  name?: string;
  position: number;
  is_won?: boolean | null;
  is_lost?: boolean | null;
};

const DAY = 86400000;

export function isValidPhone(phone: string | null | undefined): boolean {
  const t = (phone ?? "").trim();
  if (!t || !/^\+?[\d\s\-()]+$/.test(t)) return false;
  const digits = t.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15;
}

function daysUntil(date: string | null | undefined, now: number): number | null {
  if (!date) return null;
  const t = new Date(`${date.slice(0, 10)}T00:00:00`).getTime();
  return Number.isNaN(t) ? null : Math.ceil((t - now) / DAY);
}

/** 0–100. Contact (20) + date (20) + budget (20) + source (10) + pipeline progress (30). */
export function scoreLead(lead: ScorableLead, stages: ScoreStage[], now = Date.now()): number {
  const stage = stages.find((s) => s.id === lead.stage_id);
  if (stage?.is_lost) return 5;
  if (lead.signed_proposal || stage?.is_won) return Math.max(90, baseScore(lead, now) + 30);

  const open = stages.filter((s) => !s.is_lost).sort((a, b) => a.position - b.position);
  const idx = stage ? open.findIndex((s) => s.id === stage.id) : 0;
  const progress = open.length > 1 ? Math.max(0, idx) / (open.length - 1) : 0;
  return Math.min(100, Math.round(baseScore(lead, now) + progress * 30));
}

function baseScore(lead: ScorableLead, now: number): number {
  let score = 0;
  if ((lead.contact_email ?? "").trim()) score += 10;
  if (isValidPhone(lead.contact_phone)) score += 10;

  const days = daysUntil(lead.wedding_date, now);
  if (days !== null && days >= 0) {
    score += 10;
    // 1–12 months out is the usual booking window; closer than that, time is short.
    score += days >= 30 && days <= 365 ? 10 : 5;
  }

  const budget = Number(lead.budget_amount || 0);
  if (budget > 0) score += 10;
  if (budget >= 300000) score += 10;
  else if (budget >= 100000) score += 5;

  const source = (lead.source ?? "").trim();
  if (/referr|word of mouth|repeat|past client|friend/i.test(source)) score += 10;
  else if (source) score += 5;
  return score;
}

/** One concrete next step for the lead, most important gap first. */
export function nextStepFor(lead: ScorableLead, stages: ScoreStage[], now = Date.now()): string {
  const stage = stages.find((s) => s.id === lead.stage_id);
  if (stage?.is_lost) return "Marked lost. Add a note on why, so the next quote lands better.";
  if (lead.signed_proposal || stage?.is_won) {
    return "Booked. Share the shoot plan and the payment schedule with the client.";
  }

  const days = daysUntil(lead.wedding_date, now);
  if (!(lead.contact_email ?? "").trim() && !isValidPhone(lead.contact_phone)) {
    return "Add an email or a phone number so you can follow up.";
  }
  if (days !== null && days < 0)
    return "The event date has passed. Update it or mark the lead lost.";
  if (days !== null && days <= 30) return `The event is ${days} days away. Follow up today.`;
  if (days === null) return "Ask for the event date: it decides availability and the quote.";
  if (!Number(lead.budget_amount || 0)) return "Ask for a budget range before you quote.";
  if (stage && /quot|proposal|estimate|pitch/i.test(stage.name ?? "")) {
    return "Follow up on the quotation and offer a call to walk through it.";
  }
  return "You have the date and budget. Send a proposal.";
}
