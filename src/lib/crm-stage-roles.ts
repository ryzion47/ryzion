/**
 * Finds the CRM stage that plays a given role in a pipeline.
 *
 * Every business type seeds its own stage names ("Quotation Sent", "Quote Sent",
 * "Master Proposal", "Contract Signed", "Advance Pending", "Deposit Paid"…), the names changed
 * between releases, and older studios still have the first pipeline ("Proposal Sent",
 * "Negotiation", "Booked"). The proposal engine used to look stages up by fixed names, and
 * `/quote/` does not match "Quotation", so a sent or signed proposal left the lead in Inquiry
 * (QA 24 Dec run 2, ISSUE-041).
 */
export type StageLike = {
  id: string;
  name: string;
  position?: number | null;
  is_won?: boolean | null;
  is_lost?: boolean | null;
};

export type StageRole = "quote" | "signed" | "booked";

const byPosition = (a: StageLike, b: StageLike) => (a.position ?? 0) - (b.position ?? 0);

export function findStageForRole(stages: StageLike[], role: StageRole): StageLike | null {
  const open = [...stages].filter((s) => !s.is_lost).sort(byPosition);
  const quote = open.find((s) => /quot|proposal|estimate|pitch/i.test(s.name)) ?? null;
  if (role === "quote") return quote;

  if (role === "signed") {
    // A stage that means "signed, waiting for the advance", else the quote stage itself.
    // Never a won stage: the lead is booked once the advance is paid.
    const signed = open.find(
      (s) =>
        !s.is_won && /advance.*pending|contract|signed|accepted|approved|negotiation/i.test(s.name),
    );
    return signed ?? quote;
  }

  // "booked": the advance is in. A stage named for the payment ("Deposit Paid", "Advance
  // Cleared"), else the first won stage ("Booked", "Confirmed", "Execution"…). Not a /booked/
  // name match: "Trial Booked" and "Site Tour Booked" are early stages, not bookings.
  return (
    open.find((s) => !s.is_won && /deposit|advance.*(paid|received|cleared)/i.test(s.name)) ??
    open.find((s) => s.is_won) ??
    null
  );
}

/**
 * True when moving from `currentId` to `target` goes forward in the pipeline. Automations
 * never move a lead backwards, e.g. from "Shoot & Deliverables" back to "Quotation Sent".
 */
export function isForwardMove(
  stages: StageLike[],
  currentId: string | null | undefined,
  target: StageLike,
): boolean {
  if (!currentId) return true;
  if (currentId === target.id) return false;
  const current = stages.find((s) => s.id === currentId);
  if (!current) return true;
  if (current.is_lost) return true;
  return (target.position ?? 0) > (current.position ?? 0);
}

/**
 * True when a lead in this stage is booked: a won stage, or the stage that records the advance
 * ("Deposit Paid", "Advance Cleared"). The dashboard counted "Deposit Paid" as Won while its
 * conversion rate and Analytics only counted is_won stages, so one screen said "Won 1" next to
 * "0% won" (QA 25 Dec, ISSUE-058). Lost stages are never booked.
 */
export function isBookedStage(stage: StageLike | null | undefined): boolean {
  if (!stage || stage.is_lost) return false;
  return !!stage.is_won || /deposit|advance.*(paid|received|cleared)/i.test(stage.name);
}
