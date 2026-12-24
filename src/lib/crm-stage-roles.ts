/**
 * Finds the CRM stage that plays a given role in a pipeline.
 *
 * Every business type seeds its own stage names ("Quotation Sent", "Proposal Sent",
 * "Master Proposal", "Contract Signed", "Deposit Paid"…) and older studios still have the
 * first pipeline ("Proposal Sent", "Negotiation", "Booked"). The proposal engine used to
 * look stages up by fixed names, and `/quote/` does not match "Quotation", so a sent or
 * signed proposal left the lead in Inquiry (QA 24 Dec run 2, ISSUE-041).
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
  const quote = open.find((s) => /quot|proposal|estimate/i.test(s.name)) ?? null;
  if (role === "quote") return quote;

  if (role === "signed") {
    // A stage that means "signed, waiting for the advance", else the quote stage itself.
    // Never a won stage: the lead is booked once the advance is paid.
    const signed = open.find(
      (s) => !s.is_won && /advance.*pending|contract|signed|accepted|negotiation/i.test(s.name),
    );
    return signed ?? quote;
  }

  // "booked": the advance is in.
  return (
    open.find((s) => /booked|deposit|advance.*(paid|received)/i.test(s.name)) ??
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
