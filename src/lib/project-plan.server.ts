/**
 * Server side of the project payment plan (see project-plan.ts): writes the plan from a signed
 * proposal and keeps proposal milestones and project splits in step. Service-key client only;
 * callers have already scoped the proposal / project to the studio.
 */
import { nextInvoiceNumber, stampedInvoiceNumbers } from "./finance-ledger";
import {
  hasProposalPlan,
  needsPlanFromProposal,
  parseNotesObject,
  planFromProposal,
  quoteUrlWithSlug,
  syncMilestonesFromSplits,
  syncSplitsFromMilestones,
  type PlanSplit,
  type ProposalMilestone,
} from "./project-plan";
import type { Loose } from "./db-loose";

/** The site the request came in on, for links written into the plan. */
export async function requestOrigin(): Promise<string | null> {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const req = getRequest();
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    if (host) {
      const proto =
        req.headers.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
      return `${proto}://${host}`;
    }
    return new URL(req.url).origin;
  } catch {
    return null;
  }
}

/** Next INV-YYYY-NNNN for the studio, counting real invoices and numbers already on projects. */
export async function allocateProjectInvoiceNumber(admin: Loose, orgId: string): Promise<string> {
  const year = new Date().getFullYear();
  const [{ data: inv }, { data: projs }] = await Promise.all([
    admin
      .from("invoices")
      .select("number")
      .eq("organization_id", orgId)
      .like("number", `INV-${year}-%`),
    admin.from("projects").select("notes").eq("organization_id", orgId),
  ]);
  return nextInvoiceNumber(
    [
      ...(inv ?? []).map((r: { number: string }) => r.number),
      ...stampedInvoiceNumbers(projs ?? []),
    ],
    year,
  );
}

/**
 * Write the project's payment plan from a signed proposal: base as the budget, GST as signed,
 * one split per milestone, the signed proposal as the Quote link, a portal PIN, and an invoice
 * number. Never throws: a booking must not fail because the plan couldn't be written.
 */
export async function writeProjectPlanFromProposal(
  admin: Loose,
  args: { projectId: string; proposal: Loose; orgId: string },
): Promise<void> {
  try {
    const { data: proj } = await admin
      .from("projects")
      .select("id, notes, type, event_date")
      .eq("id", args.projectId)
      .maybeSingle();
    if (!proj) return;
    const existing = parseNotesObject(proj.notes);

    const [{ data: org }, origin, { data: calEvent }] = await Promise.all([
      admin.from("organizations").select("slug").eq("id", args.orgId).maybeSingle(),
      requestOrigin(),
      admin
        .from("calendar_events")
        .select("id, starts_at")
        .eq("project_id", args.projectId)
        .order("starts_at", { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);
    const shootDate = proj.event_date || calEvent?.starts_at || null;
    const token = args.proposal?.public_token;
    const quoteUrl =
      origin && token ? `${origin}/${org?.slug || "studio"}/proposal/${token}` : null;
    const invoiceNumber = existing?.payments?.invoice_number
      ? null
      : await allocateProjectInvoiceNumber(admin, args.orgId);

    const notes = planFromProposal(args.proposal, existing, {
      signedOn: args.proposal?.signed_at || new Date().toISOString(),
      quoteUrl,
      invoiceNumber,
      // The calendar has the shoot day; the client's Schedule tab showed nothing (ISSUE-069).
      shootDay: shootDate
        ? { name: proj.type || "Event day", date: shootDate, calendarEventId: calEvent?.id ?? null }
        : null,
    });
    const { withServerPin } = await import("./projects.functions");
    await admin
      .from("projects")
      .update({
        notes: withServerPin(JSON.stringify(notes), "ensure"),
        budget_inr: Number(notes.payments.total_amount) || 0,
      })
      .eq("id", args.projectId);
  } catch (err) {
    console.warn("[project-plan] could not write the plan:", (err as Error)?.message);
  }
}

/**
 * A project signed before 25 Dec has no plan. When it is opened (studio or portal), build it once
 * from the signed proposal so the Payments tab, portal and Finance stop guessing.
 */
export async function ensureProjectPlan(admin: Loose, project: Loose): Promise<Loose> {
  return withCurrentQuoteLink(admin, await ensurePlanOnce(admin, project));
}

/**
 * The project with its signed-proposal link on the studio's current address (ISSUE-087). Saved
 * back when it changed, so the studio's Quote tab shows the same link. Never throws.
 */
async function withCurrentQuoteLink(admin: Loose, project: Loose): Promise<Loose> {
  try {
    if (!project?.organization_id || !project?.notes) return project;
    const notes = parseNotesObject(project.notes);
    if (!notes?.quote_url || !/\/proposal\//.test(String(notes.quote_url))) return project;
    const { data: org } = await admin
      .from("organizations")
      .select("slug")
      .eq("id", project.organization_id)
      .maybeSingle();
    const next = quoteUrlWithSlug(notes.quote_url, org?.slug);
    if (next === notes.quote_url) return project;
    const updated = JSON.stringify({ ...notes, quote_url: next });
    await admin.from("projects").update({ notes: updated }).eq("id", project.id);
    return { ...project, notes: updated };
  } catch (err) {
    console.warn("[project-plan] quote link:", (err as Error)?.message);
    return project;
  }
}

async function ensurePlanOnce(admin: Loose, project: Loose): Promise<Loose> {
  if (!project?.lead_id || !project?.organization_id) return project;
  // Also when only the old blank default is there: the Sana × Imran booking had one (written
  // when its PIN was set), so the portal kept showing 18% GST and no splits (ISSUE-069).
  if (!needsPlanFromProposal(parseNotesObject(project.notes))) return project;
  const { data: proposal } = await admin
    .from("crm_proposals")
    .select("*")
    .eq("lead_id", project.lead_id)
    .eq("organization_id", project.organization_id)
    .eq("status", "accepted")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!proposal) return project;
  await writeProjectPlanFromProposal(admin, {
    projectId: project.id,
    proposal,
    orgId: project.organization_id,
  });
  const { data: fresh } = await admin
    .from("projects")
    .select("*")
    .eq("id", project.id)
    .maybeSingle();
  return fresh ?? project;
}

/** Clients page → project: mirror the milestones' paid flags onto the lead's project splits. */
export async function syncProjectFromMilestones(
  admin: Loose,
  args: {
    leadId: string;
    orgId: string;
    proposalId: string | null;
    milestones: ProposalMilestone[];
  },
): Promise<void> {
  const { data: proj } = await admin
    .from("projects")
    .select("*")
    .eq("organization_id", args.orgId)
    .eq("lead_id", args.leadId)
    .maybeSingle();
  if (!proj) return;

  let notes = parseNotesObject(proj.notes);
  if (!hasProposalPlan(notes) && args.proposalId) {
    // No plan from the proposal yet (signed before 25 Dec): write it first.
    const { data: proposal } = await admin
      .from("crm_proposals")
      .select("*")
      .eq("id", args.proposalId)
      .maybeSingle();
    if (proposal?.status !== "accepted") return;
    await writeProjectPlanFromProposal(admin, {
      projectId: proj.id,
      proposal: { ...proposal, milestones: args.milestones },
      orgId: args.orgId,
    });
    return;
  }
  const next = syncSplitsFromMilestones(notes, args.milestones, new Date().toISOString());
  if (next === notes) return;
  notes = next;
  await admin
    .from("projects")
    .update({ notes: JSON.stringify(notes) })
    .eq("id", proj.id);
}

/** Project → Clients page: mirror the project's received splits onto the signed proposal. */
export async function syncMilestonesFromProject(
  admin: Loose,
  project: { lead_id?: string | null; organization_id?: string | null; notes?: string | null },
): Promise<void> {
  if (!project?.lead_id || !project?.organization_id) return;
  const notes = parseNotesObject(project.notes ?? null);
  if (!hasProposalPlan(notes)) return;
  const { data: proposal } = await admin
    .from("crm_proposals")
    .select("id, milestones")
    .eq("lead_id", project.lead_id)
    .eq("organization_id", project.organization_id)
    .eq("status", "accepted")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!proposal) return;
  const { milestones, changed } = syncMilestonesFromSplits(
    proposal.milestones,
    notes.payments.splits as PlanSplit[],
  );
  if (!changed) return;
  await admin.from("crm_proposals").update({ milestones }).eq("id", proposal.id);
  // The advance unlocks the client's features and books the lead, as recording it on the
  // Clients page does. Unmarking it only moves the stage back; features stay as the studio set.
  const advancePaid = !!milestones[0]?.paid;
  if (advancePaid) {
    await admin
      .from("crm_leads")
      .update({ is_features_unlocked: true })
      .eq("id", project.lead_id)
      .eq("organization_id", project.organization_id);
  }
  await moveLeadForAdvance(admin, project.lead_id, advancePaid);
}

/**
 * Advance paid → forward to the booked stage ("Deposit Paid", "Booked"…, else the first won
 * stage). Unpaid → back to the "signed" stage, but only from the booked stage; a lead already
 * past booking stays put (QA 24 Dec run 2, ISSUE-041).
 */
export async function moveLeadForAdvance(
  admin: Loose,
  leadId: string,
  advancePaid: boolean,
): Promise<void> {
  const { findStageForRole, isForwardMove } = await import("./crm-stage-roles");
  const { data: lead } = await admin
    .from("crm_leads")
    .select("pipeline_id, stage_id, is_converted")
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) return;
  const { data: stages } = await admin
    .from("crm_stages")
    .select("id, name, is_won, is_lost, position")
    .eq("pipeline_id", lead.pipeline_id)
    .order("position");
  if (!stages || stages.length === 0) return;

  if (advancePaid) {
    const bookedStage = findStageForRole(stages, "booked");
    if (bookedStage && isForwardMove(stages, lead.stage_id, bookedStage)) {
      await admin
        .from("crm_leads")
        .update({ stage_id: bookedStage.id, is_converted: true, status: "won" })
        .eq("id", leadId);
    }
    return;
  }
  const signedStage = findStageForRole(stages, "signed");
  const bookedStage = findStageForRole(stages, "booked");
  const target =
    signedStage &&
    (isForwardMove(stages, lead.stage_id, signedStage) ||
      (bookedStage && lead.stage_id === bookedStage.id))
      ? signedStage
      : null;
  if (target) {
    await admin
      .from("crm_leads")
      .update({ stage_id: target.id, is_converted: false, status: "active" })
      .eq("id", leadId);
  }
}
