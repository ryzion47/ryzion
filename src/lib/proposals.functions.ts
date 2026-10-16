import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * The stage a lead sits in after a proposal is accepted but before the booking advance is paid —
 * resolved generically so it works for every business vertical, not just the ones that happen to
 * name a stage "Advance Pending". Prefers an explicit "Advance Pending" or "Negotiation" stage;
 * otherwise falls back to the last active stage before the won one (the highest-position stage
 * that is neither won nor lost). Returns null only for a degenerate pipeline with no such stage.
 */
async function resolvePreBookingStage(
  supabaseAdmin: any,
  pipelineId: string,
): Promise<{ id: string } | null> {
  const { data: stages } = await supabaseAdmin
    .from("crm_stages")
    .select("id, name, position, is_won, is_lost")
    .eq("pipeline_id", pipelineId)
    .order("position");
  if (!stages || stages.length === 0) return null;

  const named = stages.find((s: any) => /advance.*pending|negotiation/i.test(s.name));
  if (named) return { id: named.id };

  const active = stages.filter((s: any) => !s.is_won && !s.is_lost);
  const last = active[active.length - 1];
  return last ? { id: last.id } : null;
}

const proposalInput = z.object({
  id: z.string().uuid().optional(),
  lead_id: z.string().uuid(),
  title: z.string().min(1).max(200),
  company_name: z.string().optional().nullable(),
  company_address: z.string().optional().nullable(),
  company_gstin: z.string().optional().nullable(),
  client_name: z.string().min(1),
  client_email: z.string().email(),
  client_phone: z.string().optional().nullable(),
  items: z.array(z.any()),
  milestones: z.array(z.any()),
  gst_enabled: z.boolean(),
  // A percentage (18 means 18%), matching the column's CHECK. Bounded here too so a bad
  // client payload fails as a validation error rather than a constraint violation.
  gst_rate: z.number().min(0).max(100),
  subtotal: z.number(),
  gst_amount: z.number(),
  total_amount: z.number(),
  notes: z.string().optional().nullable(),
  terms_conditions: z.string().optional().nullable(),
  valid_until: z.string().optional().nullable(),
  status: z.string().optional(),
});

const DEFAULT_PACKAGES = [
  {
    name: "Wedding Silver",
    description: "Ideal for intimate weddings and pre-wedding shoots.",
    price: 45000,
    items: [
      {
        description: "Traditional Photography (1 Photographer)",
        quantity: 1,
        unit: "day",
        rate: 25000,
        amount: 25000,
      },
      {
        description: "Traditional Videography (1 Videographer)",
        quantity: 1,
        unit: "day",
        rate: 20000,
        amount: 20000,
      },
    ],
  },
  {
    name: "Wedding Gold",
    description: "Standard premium package for complete wedding coverage.",
    price: 70000,
    items: [
      {
        description: "Candid Photography (1 Photographer)",
        quantity: 2,
        unit: "day",
        rate: 20000,
        amount: 40000,
      },
      {
        description: "Cinematography (1 Cinematographer)",
        quantity: 1,
        unit: "day",
        rate: 30000,
        amount: 30000,
      },
    ],
  },
  {
    name: "Wedding Platinum",
    description: "Luxury premium cinematic experience.",
    price: 120000,
    items: [
      {
        description: "Candid Photography (2 Photographers)",
        quantity: 2,
        unit: "day",
        rate: 20000,
        amount: 40000,
      },
      {
        description: "Cinematography (2 Cinematographers)",
        quantity: 2,
        unit: "day",
        rate: 25000,
        amount: 50000,
      },
      {
        description: "Drone Highlights (Premium Operator)",
        quantity: 1,
        unit: "day",
        rate: 20000,
        amount: 20000,
      },
      {
        description: "Pre-Wedding Cinematic Video",
        quantity: 1,
        unit: "event",
        rate: 10000,
        amount: 10000,
      },
    ],
  },
];

export const getProposals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    // 1. Fetch caller's profile organization
    const { data: profile } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) throw new Error("User has no active organization link.");

    // 2. Fetch packages (Self-healing backfill/seeding)
    let { data: packages } = await (supabase as any)
      .from("crm_packages")
      .select("*")
      .eq("organization_id", orgId);

    if (!packages || packages.length === 0) {
      const { error: seedErr } = await (supabase as any)
        .from("crm_packages")
        .insert(DEFAULT_PACKAGES.map((p) => ({ ...p, organization_id: orgId })));

      if (!seedErr) {
        const { data: refreshed } = await (supabase as any)
          .from("crm_packages")
          .select("*")
          .eq("organization_id", orgId);
        packages = refreshed || [];
      }
    }

    // 3. Fetch proposals with lead details
    const { data: proposals, error: propErr } = await (supabase as any)
      .from("crm_proposals")
      .select(
        `
        *,
        crm_leads (
          couple_name,
          wedding_date,
          city
        )
      `,
      )
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false });

    if (propErr) throw propErr;

    return {
      packages: (packages || []) as any[],
      proposals: (proposals || []) as any[],
    };
  });

const packageInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(120),
  description: z.string().max(500).optional().nullable(),
  price: z.number().min(0),
  items: z.array(z.any()),
});

/**
 * Create or update a reusable package for the caller's studio. Packages are per-organization
 * templates a studio builds from its own line items — the seeded DEFAULT_PACKAGES are only a
 * starting point, not a fixed catalogue, so owners save their own and reuse them across proposals.
 */
export const savePackage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => packageInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: profile } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) throw new Error("User has no active organization link.");

    const row = {
      name: data.name.trim(),
      description: data.description?.trim() || null,
      price: data.price,
      items: data.items,
    };

    if (data.id) {
      const { data: updated, error } = await (supabase as any)
        .from("crm_packages")
        .update(row)
        .eq("id", data.id)
        .eq("organization_id", orgId)
        .select()
        .single();
      if (error) throw error;
      return updated;
    }

    const { data: inserted, error } = await (supabase as any)
      .from("crm_packages")
      .insert({ ...row, organization_id: orgId })
      .select()
      .single();
    if (error) throw error;
    return inserted;
  });

/** Remove a reusable package. Scoped to the caller's organization. */
export const deletePackage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(userId, "delete this package");

    const { data: profile } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) throw new Error("User has no active organization link.");

    const { error } = await (supabase as any)
      .from("crm_packages")
      .delete()
      .eq("id", data.id)
      .eq("organization_id", orgId);
    if (error) throw error;
    return { ok: true };
  });

export const saveProposal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => proposalInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // 1. Fetch caller's profile organization
    const { data: profile } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) throw new Error("User has no active organization link.");

    // 2. Auto sync lead budget
    await supabase
      .from("crm_leads")
      .update({ budget_amount: data.total_amount })
      .eq("id", data.lead_id);

    const cleanValidUntil =
      data.valid_until && data.valid_until.trim() !== "" ? data.valid_until : null;
    const cleanCompName = data.company_name?.trim() || null;
    const cleanCompAddress = data.company_address?.trim() || null;
    const cleanCompGstin = data.company_gstin?.trim() || null;
    const cleanClientPhone = data.client_phone?.trim() || null;
    const cleanNotes = data.notes?.trim() || null;
    const cleanTerms = data.terms_conditions?.trim() || null;

    // 3. Save or Insert
    if (data.id) {
      const { data: updated, error } = await (supabase as any)
        .from("crm_proposals")
        .update({
          title: data.title,
          company_name: cleanCompName,
          company_address: cleanCompAddress,
          company_gstin: cleanCompGstin,
          client_name: data.client_name,
          client_email: data.client_email,
          client_phone: cleanClientPhone,
          items: data.items,
          milestones: data.milestones,
          gst_enabled: data.gst_enabled,
          gst_rate: data.gst_rate,
          subtotal: data.subtotal,
          gst_amount: data.gst_amount,
          total_amount: data.total_amount,
          notes: cleanNotes,
          terms_conditions: cleanTerms,
          valid_until: cleanValidUntil,
          status: data.status || "draft",
        })
        .eq("id", data.id)
        .eq("organization_id", orgId)
        .select()
        .single();

      if (error) throw error;
      return updated;
    } else {
      const { data: inserted, error } = await (supabase as any)
        .from("crm_proposals")
        .insert({
          organization_id: orgId,
          lead_id: data.lead_id,
          title: data.title,
          company_name: cleanCompName,
          company_address: cleanCompAddress,
          company_gstin: cleanCompGstin,
          client_name: data.client_name,
          client_email: data.client_email,
          client_phone: cleanClientPhone,
          items: data.items,
          milestones: data.milestones,
          gst_enabled: data.gst_enabled,
          gst_rate: data.gst_rate,
          subtotal: data.subtotal,
          gst_amount: data.gst_amount,
          total_amount: data.total_amount,
          notes: cleanNotes,
          terms_conditions: cleanTerms,
          valid_until: cleanValidUntil,
          status: "draft",
          version: 1,
          is_current: true,
        })
        .select()
        .single();

      if (error) throw error;
      return inserted;
    }
  });

export const createProposalVersion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ proposalId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Fetch existing proposal
    const { data: proposal } = await (supabase as any)
      .from("crm_proposals")
      .select("*")
      .eq("id", data.proposalId)
      .single();

    if (!proposal) throw new Error("Proposal not found");

    // One cast for the whole copy instead of repeating `(proposal as any)` on every field.
    const src = proposal as any;

    // De-activate current version
    await (supabase as any)
      .from("crm_proposals")
      .update({ is_current: false })
      .eq("id", data.proposalId);

    // Create new version
    const { data: newVersion, error } = await (supabase as any)
      .from("crm_proposals")
      .insert({
        organization_id: src.organization_id,
        lead_id: src.lead_id,
        parent_id: src.parent_id || src.id,
        version: (src.version || 1) + 1,
        is_current: true,
        title: src.title,
        company_name: src.company_name,
        company_address: src.company_address,
        company_gstin: src.company_gstin,
        client_name: src.client_name,
        client_email: src.client_email,
        client_phone: src.client_phone,
        items: src.items,
        milestones: src.milestones,
        gst_enabled: src.gst_enabled,
        // Carry the rate onto the new version. Omitting it would let the column default
        // silently relabel a 5% proposal as 18% the moment someone revised it.
        gst_rate: src.gst_rate,
        subtotal: src.subtotal,
        gst_amount: src.gst_amount,
        total_amount: src.total_amount,
        notes: src.notes,
        terms_conditions: src.terms_conditions,
        valid_until: src.valid_until,
        status: "draft",
      })
      .select()
      .single();

    if (error) throw error;
    return newVersion;
  });

export const deleteProposal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(userId, "delete this proposal");
    const { error } = await (supabase as any).from("crm_proposals").delete().eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });

export const getPublicProposal = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ token: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { token } = data;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Fetch proposal, lead, and organization slug
    const { data: proposal, error } = await (supabaseAdmin as any)
      .from("crm_proposals")
      .select(
        `
        *,
        crm_leads (
          id,
          couple_name,
          wedding_date,
          city,
          event_type,
          pipeline_id,
          owner_id
        ),
        organizations (
          name,
          slug
        )
      `,
      )
      .eq("public_token", token)
      .maybeSingle();

    if (error || !proposal) throw new Error("Proposal not found");

    // Increment status to 'viewed' if sent
    if (proposal.status === "sent") {
      await (supabaseAdmin as any)
        .from("crm_proposals")
        .update({ status: "viewed" })
        .eq("id", proposal.id);
      proposal.status = "viewed";
    }

    // Fetch comments
    const { data: comments } = await (supabaseAdmin as any)
      .from("crm_proposal_comments")
      .select("*")
      .eq("proposal_id", proposal.id)
      .order("created_at", { ascending: true });

    return {
      proposal,
      comments: comments || [],
    };
  });

export const addProposalComment = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        token: z.string(),
        content: z.string().min(1),
        authorRole: z.enum(["studio", "client"]),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Find proposal
    const { data: proposal } = await (supabaseAdmin as any)
      .from("crm_proposals")
      .select("id")
      .eq("public_token", data.token)
      .single();

    if (!proposal) throw new Error("Proposal not found");

    // Add comment
    const { data: comment, error } = await (supabaseAdmin as any)
      .from("crm_proposal_comments")
      .insert({
        proposal_id: proposal.id,
        author_role: data.authorRole,
        content: data.content,
      })
      .select()
      .single();

    if (error) throw error;

    // Update status to 'customer_commented'
    if (data.authorRole === "client") {
      await (supabaseAdmin as any)
        .from("crm_proposals")
        .update({ status: "customer_commented" })
        .eq("id", proposal.id);
    }

    return comment;
  });

export const confirmProposalBooking = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        token: z.string(),
        signatureName: z.string().min(1),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. Fetch proposal and lead
    const { data: proposal } = await (supabaseAdmin as any)
      .from("crm_proposals")
      .select(
        `
        *,
        crm_leads (*)
      `,
      )
      .eq("public_token", data.token)
      .single();

    if (!proposal || !(proposal as any).crm_leads)
      throw new Error("Proposal or linked lead not found");

    const lead: any = (proposal as any).crm_leads;
    const orgId = (proposal as any).organization_id;
    const ownerId = lead?.owner_id;

    // 2. Set proposal to Accepted / Signed
    const { error: signErr } = await (supabaseAdmin as any)
      .from("crm_proposals")
      .update({
        status: "accepted",
        signature_name: data.signatureName,
        signed_at: new Date().toISOString(),
      })
      .eq("id", (proposal as any).id);
    if (signErr) throw signErr;

    // 3. Register user account in auth (using lead email)
    const emailLower = ((proposal as any).client_email || "").trim().toLowerCase();

    // Check if profile exists already
    const { data: existingUser } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("email", emailLower)
      .maybeSingle();

    let newUid = existingUser?.id;
    let tempPassword = undefined;

    if (!newUid) {
      // Math.random() is not a CSPRNG — these are real credentials on an account
      // that holds contracts and payment schedules.
      const { randomBytes } = await import("node:crypto");
      tempPassword = "Client@" + randomBytes(12).toString("base64url").slice(0, 16);
      const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
        email: emailLower,
        password: tempPassword,
        email_confirm: true,
        user_metadata: { full_name: (proposal as any).client_name },
      });

      if (authErr || !authUser?.user) {
        throw new Error(authErr?.message ?? "Failed to create client user account.");
      }
      newUid = authUser.user.id;

      // Create profile
      await supabaseAdmin.from("profiles").upsert({
        id: newUid,
        email: emailLower,
        full_name: (proposal as any).client_name,
        current_organization_id: orgId,
        user_type: "INVITATION",
      });

      // Assign role
      await supabaseAdmin.from("user_roles").insert({
        user_id: newUid,
        role: "client" as any,
      });

      // Join Org
      await supabaseAdmin.from("organization_members").insert({
        organization_id: orgId,
        user_id: newUid,
        role: "client",
        accepted_at: new Date().toISOString(),
      });
    }

    // 4. Update lead in CRM — link client, move to the pre-booking stage
    //    (lead moves to the won stage only when the booking advance milestone is paid).
    //    Each vertical names this stage differently, so resolve it generically: prefer an explicit
    //    "Advance Pending"/"Negotiation" stage, else fall back to the last active stage before the
    //    won one (the highest-position stage that is neither won nor lost). See resolvePreBookingStage.
    const advPendingStage = await resolvePreBookingStage(supabaseAdmin, lead.pipeline_id);

    await supabaseAdmin
      .from("crm_leads")
      .update({
        client_user_id: newUid,
        is_converted: false,
        status: "active",
        ...(advPendingStage ? { stage_id: advPendingStage.id } : {}),
      })
      .eq("id", lead.id);

    // 5. Create Calendar Event
    const eventDate = lead.wedding_date || new Date().toISOString().slice(0, 10);
    const { data: newEvent } = await supabaseAdmin
      .from("calendar_events")
      .insert({
        owner_id: ownerId,
        title: `${(proposal as any).client_name} - Wedding Event`,
        description: `Wedding shoot and schedule for ${(proposal as any).client_name}. Automated by Proposal Engine.`,
        event_type: "wedding",
        starts_at: `${eventDate}T09:00:00Z`,
        all_day: true,
      })
      .select("id")
      .single();

    // 6. Create Project
    const { data: newProject } = await supabaseAdmin
      .from("projects")
      .insert({
        owner_id: ownerId,
        name: `${(proposal as any).client_name} Wedding`,
        type: "Wedding",
        event_date: eventDate,
        budget_inr: (proposal as any).total_amount,
        status: "Planning",
      })
      .select("id")
      .single();

    if (newProject && newEvent) {
      await supabaseAdmin
        .from("calendar_events")
        .update({ project_id: newProject.id })
        .eq("id", newEvent.id);
    }

    // 7. Initialize invitation account
    const { data: existingInvite } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("user_id", newUid)
      .maybeSingle();

    if (!existingInvite) {
      // split names
      let bride = "Bride";
      let groom = "Groom";
      const clean = ((proposal as any).client_name || "Client").trim();
      const firstSpace = clean.indexOf(" ");
      if (firstSpace !== -1) {
        bride = clean.slice(0, firstSpace).trim() || "Bride";
        groom = clean.slice(firstSpace + 1).trim() || "Groom";
      } else {
        bride = clean || "Bride";
        groom = "Groom";
      }

      // slug
      const baseSlug =
        ((proposal as any).client_name || "client")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/(^-|-$)/g, "") || "wedding";
      let slug = baseSlug;
      let slugExists = true;
      let counter = 1;
      while (slugExists) {
        const { data: ext } = await supabaseAdmin
          .from("invitation_accounts")
          .select("id")
          .eq("slug", slug)
          .maybeSingle();
        if (!ext) {
          slugExists = false;
        } else {
          slug = `${baseSlug}-${counter}`;
          counter++;
        }
      }

      await supabaseAdmin.from("invitation_accounts").insert({
        user_id: newUid,
        bride_name: bride,
        groom_name: groom,
        event_date: eventDate,
        slug: slug,
        status: "draft",
        payment_status: "paid",
      });
    }

    // Sync proposal status in pipeline
    const { data: stages } = await supabaseAdmin
      .from("crm_stages")
      .select("id, name")
      .eq("pipeline_id", lead.pipeline_id);

    const quoteSentStage = stages?.find(
      (s: any) => /quote|proposal|estimate/i.test(s.name) && /sent|delivered/i.test(s.name),
    );

    if (quoteSentStage && (lead as any)?.id) {
      // Move lead to proposal sent / quote sent if it wasn't already
      await supabaseAdmin
        .from("crm_leads")
        .update({ stage_id: quoteSentStage.id })
        .eq("id", (lead as any).id);
    }

    // Growth-plan automation: store the final signed quotation and the booking invoice as PDFs
    // in Backblaze. Internally gated on plan + the owner's auto_invoicing toggle, and it never
    // throws — an accepted booking must not fail because storage hiccupped.
    const { autoGenerateBookingDocuments } = await import("./documents.functions");
    await autoGenerateBookingDocuments(supabaseAdmin, {
      proposalId: (proposal as any).id,
      projectId: newProject?.id ?? null,
    });

    return { email: emailLower, tempPassword };
  });

export const sendProposal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ proposalId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Fetch proposal
    const { data: proposal } = await (supabase as any)
      .from("crm_proposals")
      .select(
        `
        *,
        crm_leads (
          id,
          pipeline_id
        )
      `,
      )
      .eq("id", data.proposalId)
      .single();

    if (!proposal) throw new Error("Proposal not found");

    // Update status to 'sent'
    await (supabase as any)
      .from("crm_proposals")
      .update({ status: "sent" })
      .eq("id", data.proposalId);

    // Sync CRM stage
    if (proposal.crm_leads) {
      const lead = proposal.crm_leads;
      const { data: stages } = await supabase
        .from("crm_stages")
        .select("id, name")
        .eq("pipeline_id", lead.pipeline_id);

      const quoteSentStage = stages?.find(
        (s: any) => /quote|proposal|estimate/i.test(s.name) && /sent/i.test(s.name),
      );

      if (quoteSentStage) {
        await supabase.from("crm_leads").update({ stage_id: quoteSentStage.id }).eq("id", lead.id);
      }
    }

    return { ok: true };
  });

export const getClientPaymentDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        leadId: z.string().uuid().optional().nullable(),
        clientId: z.string().uuid().optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Was unauthenticated: any caller could read a lead's contact email, budget and
    // full proposal financials by UUID. Callers are the studio's client-portal views,
    // which are already signed in, so scope every lookup to the caller's org.
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", context.userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) throw new Error("User has no active organization link.");

    const LEAD_COLS =
      "id, couple_name, contact_email, is_features_unlocked, budget_amount, client_user_id, wedding_date";

    let leadId = data.leadId;
    let lead = null;

    if (data.clientId) {
      const { data: ld } = await supabaseAdmin
        .from("crm_leads")
        .select(LEAD_COLS)
        .eq("client_user_id", data.clientId)
        .eq("organization_id", orgId)
        .maybeSingle();
      lead = ld;
      if (ld) leadId = ld.id;
    } else if (leadId) {
      const { data: ld } = await supabaseAdmin
        .from("crm_leads")
        .select(LEAD_COLS)
        .eq("id", leadId)
        .eq("organization_id", orgId)
        .maybeSingle();
      lead = ld;
    }

    // A lead id that is not in the caller's org resolves to nothing.
    if (!lead) return { proposal: null, lead: null };

    if (!leadId) {
      return { proposal: null, lead: null };
    }

    const { data: proposal } = await (supabaseAdmin as any)
      .from("crm_proposals")
      .select("id, title, subtotal, gst_enabled, gst_amount, total_amount, milestones, status")
      .eq("lead_id", leadId)
      .eq("is_current", true)
      .maybeSingle();

    // Fetch client portal login email if linked
    let clientEmail: string | null = null;
    const clientUserId = (lead as any)?.client_user_id;
    if (clientUserId) {
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("email")
        .eq("id", clientUserId)
        .maybeSingle();
      clientEmail = profile?.email || null;
    }

    return { proposal, lead, clientEmail };
  });

export const updateProposalMilestones = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        proposalId: z.string().uuid().optional().nullable(),
        leadId: z.string().uuid(),
        milestones: z.array(z.any()),
        isFeaturesUnlocked: z.boolean(),
        clientId: z.string().uuid().optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Was unauthenticated: any caller could rewrite payment milestones and flip
    // is_features_unlocked on any lead by UUID. Scope every write to the caller's org.
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", context.userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) throw new Error("User has no active organization link.");

    const { data: ownLead } = await supabaseAdmin
      .from("crm_leads")
      .select("id")
      .eq("id", data.leadId)
      .eq("organization_id", orgId)
      .maybeSingle();
    if (!ownLead) throw new Error("Lead not found");

    // 1. Update proposal milestones if proposal exists
    if (data.proposalId) {
      const { error } = await (supabaseAdmin as any)
        .from("crm_proposals")
        .update({ milestones: data.milestones })
        .eq("id", data.proposalId)
        .eq("organization_id", orgId);
      if (error) throw error;
    }

    // 2. Update lead is_features_unlocked
    const { error: leadErr } = await supabaseAdmin
      .from("crm_leads")
      .update({ is_features_unlocked: data.isFeaturesUnlocked })
      .eq("id", data.leadId)
      .eq("organization_id", orgId);
    if (leadErr) throw leadErr;

    // 3. Update invitation_accounts payment status if client user id exists
    if (data.clientId) {
      await supabaseAdmin
        .from("invitation_accounts")
        .update({ payment_status: data.isFeaturesUnlocked ? "paid" : "pending" })
        .eq("user_id", data.clientId);
    }

    // 4. Auto-track CRM pipeline stage based on booking advance payment
    const bookingAdvance = data.milestones?.[0];
    if (bookingAdvance) {
      // Fetch lead's pipeline_id
      const { data: lead } = await supabaseAdmin
        .from("crm_leads")
        .select("pipeline_id, is_converted")
        .eq("id", data.leadId)
        .maybeSingle();

      if (lead) {
        const { data: stages } = await supabaseAdmin
          .from("crm_stages")
          .select("id, name, is_won")
          .eq("pipeline_id", lead.pipeline_id)
          .order("position");

        if (stages && stages.length > 0) {
          if (bookingAdvance.paid) {
            // Advance paid → move to the won stage. Matched by the is_won flag, not the name
            // "Booked", so this works for every vertical (whose won stage may be Confirmed,
            // Execution, Completed, Master Delivered …), not just photography.
            const bookedStage = stages.find((s: any) => s.is_won);
            if (bookedStage) {
              await supabaseAdmin
                .from("crm_leads")
                .update({
                  stage_id: bookedStage.id,
                  is_converted: true,
                  status: "won",
                })
                .eq("id", data.leadId);
            }
          } else {
            // Advance not paid → ensure in the pre-booking stage (vertical-agnostic — see
            // resolvePreBookingStage; not every vertical names it "Advance Pending").
            const advPendingStage = await resolvePreBookingStage(supabaseAdmin, lead.pipeline_id);
            if (advPendingStage) {
              await supabaseAdmin
                .from("crm_leads")
                .update({
                  stage_id: advPendingStage.id,
                  is_converted: false,
                  status: "active",
                })
                .eq("id", data.leadId);
            }
          }
        }
      }
    }

    return { ok: true };
  });
