import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertModuleAccess } from "./module-access.server";
import { z } from "zod";

const leadInput = z.object({
  couple_name: z.string().min(1).max(200),
  contact_email: z.string().email().max(255).optional().nullable(),
  contact_phone: z.string().max(40).optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  event_type: z.string().max(60).optional().nullable(),
  wedding_date: z.string().optional().nullable(),
  budget_amount: z.number().nonnegative().optional().nullable(),
  currency: z.string().max(6).optional(),
  source: z.string().max(60).optional().nullable(),
  notes: z.string().max(4000).optional().nullable(),
  score: z.number().int().min(0).max(100).optional(),
  stage_id: z.string().uuid().optional(),
});

function cleanWeddingDate(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const cleaned = String(dateStr).trim();
  const match = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (match) {
    const [, day, month, year] = match;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return cleaned;
}

// Generic fallback stages, used only when a studio has no business vertical on file. A studio
// WITH a vertical is seeded from that vertical's own pipeline (getBusinessPipeline), so its board
// matches what onboarding advertised — a photographer gets the photography stages, not these.
const DEFAULT_STAGES = [
  { name: "New Enquiry", color: "#4A5BE0", position: 0 },
  { name: "Qualified", color: "#8B5CF6", position: 1 },
  { name: "Proposal Sent", color: "#EC4899", position: 2 },
  { name: "Negotiation", color: "#F59E0B", position: 3 },
  { name: "Booked", color: "#10B981", position: 4, is_won: true },
  { name: "Lost", color: "#EF4444", position: 5, is_lost: true },
] as const;

/**
 * The stages to seed a brand-new pipeline with. A studio's business vertical (profiles.company_type)
 * decides its board — the same source onboarding seeds from (getBusinessPipeline) — so the two paths
 * can never disagree. Falls back to the generic stages when no vertical is on file.
 */
async function seedStagesForOrg(
  supabaseAdmin: any,
  userId: string,
): Promise<
  Array<{ name: string; color: string; position: number; is_won: boolean; is_lost: boolean }>
> {
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("company_type")
    .eq("id", userId)
    .maybeSingle();

  const companyType = profile?.company_type as string | null | undefined;
  if (companyType) {
    const { getBusinessPipeline } = await import("./business-engine");
    return getBusinessPipeline(companyType).map((s, i) => ({
      name: s.name,
      color: s.color,
      position: i,
      is_won: s.is_won ?? false,
      is_lost: s.is_lost ?? false,
    }));
  }

  return DEFAULT_STAGES.map((s) => ({
    name: s.name,
    color: s.color,
    position: s.position,
    is_won: (s as any).is_won ?? false,
    is_lost: (s as any).is_lost ?? false,
  }));
}

/**
 * Idempotent: guarantees the caller has a default pipeline AND that it has
 * the six seed stages. The previous implementation only seeded stages when
 * the pipeline was newly created — if stage seeding failed (RLS, network,
 * partial rollback) the pipeline became a zombie with 0 stages and
 * `createLead` crashed with "Cannot read properties of null (reading 'id')".
 */
async function ensurePipeline(supabaseAdmin: any, userId: string, orgId: string): Promise<string> {
  const { data: existing, error: selErr } = await supabaseAdmin
    .from("crm_pipelines")
    .select("id")
    .eq("organization_id", orgId)
    .eq("is_default", true)
    .maybeSingle();
  if (selErr) throw new Error(`crm_pipelines lookup: ${selErr.message}`);

  let pipelineId = existing?.id as string | undefined;

  if (!pipelineId) {
    const { data: userExisting } = await supabaseAdmin
      .from("crm_pipelines")
      .select("id")
      .eq("owner_id", userId)
      .eq("is_default", true)
      .maybeSingle();
    pipelineId = userExisting?.id as string | undefined;
  }

  if (!pipelineId) {
    const { data: pipe, error: pErr } = await supabaseAdmin
      .from("crm_pipelines")
      .insert({
        owner_id: userId,
        name: "Studio Sales",
        is_default: true,
        organization_id: orgId,
      })
      .select("id")
      .single();
    if (pErr) throw new Error(`crm_pipelines insert: ${pErr.message}`);
    pipelineId = pipe.id as string;
  }

  const { count, error: cErr } = await supabaseAdmin
    .from("crm_stages")
    .select("id", { count: "exact", head: true })
    .eq("pipeline_id", pipelineId);
  if (cErr) throw new Error(`crm_stages count: ${cErr.message}`);

  if ((count ?? 0) === 0) {
    const stages = await seedStagesForOrg(supabaseAdmin, userId);
    const { error: sErr } = await supabaseAdmin.from("crm_stages").insert(
      stages.map((s) => ({
        ...s,
        pipeline_id: pipelineId,
        owner_id: userId,
        organization_id: orgId,
      })),
    );
    if (sErr) throw new Error(`crm_stages seed: ${sErr.message}`);
  }

  return pipelineId;
}

export const getCrmBoard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertModuleAccess(context.userId, "crm");
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(context.userId);
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) {
      throw new Error("Unauthorized: User has no active organization");
    }

    const pipelineId = await ensurePipeline(supabaseAdmin, userId, orgId);

    const [{ data: stages }, { data: leads }] = await Promise.all([
      supabaseAdmin
        .from("crm_stages")
        .select("id,name,color,position,is_won,is_lost")
        .eq("pipeline_id", pipelineId)
        .order("position"),
      supabaseAdmin
        .from("crm_leads")
        .select(
          "id,couple_name,contact_email,contact_phone,city,event_type,wedding_date,budget_amount,currency,source,notes,score,stage_id,position,status,updated_at,is_converted,client_user_id,is_features_unlocked,is_album_submitted",
        )
        .eq("pipeline_id", pipelineId)
        .order("position"),
    ]);

    // The latest signed proposal per lead, so the board can show "Signed" and count it as
    // booked. A signed lead used to look untouched: Inquiry, "₹0.0L booked" (ISSUE-041).
    const leadIds = (leads ?? []).map((l) => l.id);
    const signedByLead = new Map<string, { total: number; signed_at: string | null }>();
    if (leadIds.length) {
      const { data: signed } = await supabaseAdmin
        .from("crm_proposals")
        .select("lead_id, total_amount, signed_at, status")
        .eq("organization_id", orgId)
        .in("lead_id", leadIds)
        .or("status.eq.accepted,signed_at.not.is.null")
        .order("signed_at", { ascending: true });
      for (const p of signed ?? []) {
        if (!p.lead_id) continue;
        signedByLead.set(p.lead_id, {
          total: Number(p.total_amount || 0),
          signed_at: p.signed_at ?? null,
        });
      }
    }

    return {
      pipelineId,
      stages: stages ?? [],
      leads: (leads ?? []).map((l) => ({
        ...l,
        signed_proposal: signedByLead.get(l.id) ?? null,
      })),
    };
  });

export const createLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => leadInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertModuleAccess(context.userId, "crm");
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(context.userId);
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Enforce rate limit (Task H-5)
    const { enforce } = await import("./rate-limit.server");
    const hit = await enforce("lead_create", `user:${userId}`);
    if (!hit.allowed) {
      throw new Error(
        `Rate limit exceeded. Please wait ${hit.retryAfter} seconds before creating another lead.`,
      );
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) {
      throw new Error("Unauthorized: User has no active organization");
    }

    const { resolveUserPermissions } = await import("./permissions");
    const permissions = await resolveUserPermissions(userId);
    if (!permissions.canUseCRM) {
      throw new Error("Forbidden — Client CRM is not available on your plan. Please upgrade.");
    }
    const limit = permissions.maxClients;

    if (limit !== Infinity) {
      const { count, error: countErr } = await supabaseAdmin
        .from("crm_leads")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId);

      if (countErr) throw countErr;

      if ((count || 0) >= limit) {
        throw new Error(
          `Client CRM limit reached. ` +
            `Your plan allows up to ${limit} contacts/leads. Please upgrade your subscription.`,
        );
      }
    }

    const pipelineId = await ensurePipeline(supabaseAdmin, userId, orgId);

    let stageId = data.stage_id;
    if (!stageId) {
      const { data: firstStage } = await supabaseAdmin
        .from("crm_stages")
        .select("id")
        .eq("pipeline_id", pipelineId)
        .order("position")
        .limit(1)
        .single();
      stageId = firstStage!.id;
    }

    const { data: posRow } = await supabaseAdmin
      .from("crm_leads")
      .select("position")
      .eq("stage_id", stageId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextPos = (posRow?.position ?? -1) + 1;

    const { data: lead, error } = await supabaseAdmin
      .from("crm_leads")
      .insert({
        ...data,
        wedding_date: cleanWeddingDate(data.wedding_date),
        stage_id: stageId,
        pipeline_id: pipelineId,
        owner_id: userId,
        organization_id: orgId,
        position: nextPos,
        last_activity_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (error) throw error;
    return lead;
  });

export const moveLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        lead_id: z.string().uuid(),
        stage_id: z.string().uuid(),
        position: z.number().int().min(0),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertModuleAccess(context.userId, "crm");
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(context.userId);
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) throw new Error("Unauthorized: No organization");

    const { data: lead } = await supabaseAdmin
      .from("crm_leads")
      .select("is_converted, organization_id")
      .eq("id", data.lead_id)
      .single();

    if (!lead || lead.organization_id !== orgId) {
      throw new Error("CRM lead not found or not owned by your organization.");
    }

    if (lead?.is_converted) {
      throw new Error("Converted clients cannot be moved back to other stages.");
    }

    const { error } = await supabaseAdmin
      .from("crm_leads")
      .update({
        stage_id: data.stage_id,
        position: data.position,
        last_activity_at: new Date().toISOString(),
      })
      .eq("id", data.lead_id);
    if (error) throw error;
    return { ok: true };
  });

export const updateLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => leadInput.partial().extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertModuleAccess(context.userId, "crm");
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(context.userId);
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { id, ...patch } = data;

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) throw new Error("Unauthorized: No organization");

    const { data: lead } = await supabaseAdmin
      .from("crm_leads")
      .select("is_converted, stage_id, organization_id")
      .eq("id", id)
      .single();

    if (!lead || lead.organization_id !== orgId) {
      throw new Error("CRM lead not found or not owned by your organization.");
    }

    if (patch.stage_id) {
      if (lead?.is_converted && patch.stage_id !== lead.stage_id) {
        throw new Error("Converted clients cannot be moved to other stages.");
      }
    }

    if (patch.wedding_date !== undefined) {
      patch.wedding_date = cleanWeddingDate(patch.wedding_date);
    }

    const { error } = await supabaseAdmin.from("crm_leads").update(patch).eq("id", id);
    if (error) throw error;
    return { ok: true };
  });

export const deleteLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertModuleAccess(context.userId, "crm");
    const { assertNotClientRole, assertStaffCanMutate } = await import("./staff-guard.server");
    await assertNotClientRole(context.userId);
    await assertStaffCanMutate(context.userId, "delete this lead");
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) throw new Error("Unauthorized: No organization");

    const { data: lead } = await supabaseAdmin
      .from("crm_leads")
      .select("is_converted, organization_id")
      .eq("id", data.id)
      .single();

    if (!lead || lead.organization_id !== orgId) {
      throw new Error("CRM lead not found or not owned by your organization.");
    }

    if (lead?.is_converted) {
      throw new Error("Converted clients cannot be deleted.");
    }

    const { error } = await supabaseAdmin.from("crm_leads").delete().eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });

export const getUpcomingWeddings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertModuleAccess(context.userId, "crm");
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(context.userId);
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    const orgId = profile?.current_organization_id;
    if (!orgId) return [];

    const today = new Date().toISOString().slice(0, 10);
    const { data } = await supabaseAdmin
      .from("crm_leads")
      .select("id,couple_name,wedding_date,city,budget_amount,currency")
      .eq("organization_id", orgId)
      .not("wedding_date", "is", null)
      .gte("wedding_date", today)
      .order("wedding_date", { ascending: true })
      .limit(8);
    return data ?? [];
  });

export const convertLeadToClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        leadId: z.string().uuid(),
        email: z.string().email(),
        fullName: z.string().min(1),
        password: z.string().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertModuleAccess(context.userId, "crm");
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(context.userId);
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. Fetch caller's profile organization
    const { data: profile, error: profLookupErr } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    const callerOrgId = profile?.current_organization_id;
    if (profLookupErr || !callerOrgId) {
      throw new Error("Caller has no active organization link.");
    }

    // 2. Verify lead exists and belongs to caller's org
    const { data: lead, error: leadErr } = await supabaseAdmin
      .from("crm_leads")
      .select("id, owner_id, pipeline_id, couple_name, wedding_date, event_type, budget_amount")
      .eq("id", data.leadId)
      .eq("organization_id", callerOrgId)
      .single();
    if (leadErr || !lead) {
      throw new Error("CRM lead not found or not owned by your organization.");
    }

    // 3. Register user in auth
    const emailLower = data.email.trim().toLowerCase();
    const { data: existingUser } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("email", emailLower)
      .maybeSingle();
    if (existingUser) {
      throw new Error("User email is already registered.");
    }

    // Math.random() is not a CSPRNG and this is a real account credential.
    const { randomBytes } = await import("node:crypto");
    const pwd = data.password || "Client@" + randomBytes(12).toString("base64url").slice(0, 16);

    const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email: emailLower,
      password: pwd,
      email_confirm: true,
      user_metadata: { full_name: data.fullName },
    });
    if (authErr || !authUser?.user) {
      throw new Error(authErr?.message ?? "Failed to create client auth user.");
    }
    const newUid = authUser.user.id;

    // 4. Create or update user profile (handling auto-create trigger)
    const { error: profErr } = await (supabaseAdmin as any).from("profiles").upsert({
      id: newUid,
      email: emailLower,
      full_name: data.fullName,
      current_organization_id: callerOrgId,
      user_type: "INVITATION",
    });
    if (profErr) {
      await supabaseAdmin.auth.admin.deleteUser(newUid);
      throw new Error(`Profile creation failed: ${profErr.message}`);
    }

    // 5. Setup user role and org membership
    await supabaseAdmin.from("user_roles").insert({
      user_id: newUid,
      role: "client" as any,
    });

    await supabaseAdmin.from("organization_members").insert({
      organization_id: callerOrgId,
      user_id: newUid,
      role: "client",
      accepted_at: new Date().toISOString(),
    });

    // 5.5. Create invitation account if not exists
    const { data: existingInvite } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("user_id", newUid)
      .maybeSingle();

    if (!existingInvite) {
      const coupleNameStr = lead.couple_name || data.fullName;

      // Parse names
      let bride = "Bride";
      let groom = "Groom";
      const clean = coupleNameStr.trim();
      const splitters = [/\s+&\s+/, /\s+and\s+/i, /\s+\/\s+/, /\s+\+\s+/];
      let splitDone = false;
      for (const splitter of splitters) {
        if (splitter.test(clean)) {
          const parts = clean.split(splitter);
          if (parts.length >= 2) {
            bride = parts[0].trim() || "Bride";
            groom = parts[1].trim() || "Groom";
            splitDone = true;
            break;
          }
        }
      }
      if (!splitDone) {
        const firstSpace = clean.indexOf(" ");
        if (firstSpace !== -1) {
          bride = clean.slice(0, firstSpace).trim() || "Bride";
          groom = clean.slice(firstSpace + 1).trim() || "Groom";
        } else {
          bride = clean || "Bride";
          groom = "Groom";
        }
      }

      // Generate slug
      const baseSlug =
        coupleNameStr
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

      const eventDate =
        lead.wedding_date ||
        new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

      const { error: inviteErr } = await supabaseAdmin.from("invitation_accounts").insert({
        user_id: newUid,
        bride_name: bride,
        groom_name: groom,
        event_date: eventDate,
        slug: slug,
        status: "draft",
        payment_status: "pending",
      });

      if (inviteErr) {
        throw new Error(`Failed to create invitation account: ${inviteErr.message}`);
      }
    }

    // 6. Find the won stage by its is_won flag, not by the name "Booked". Each business vertical
    //    names its won stage differently (Confirmed, Execution, Completed, Master Delivered …), and
    //    some pipelines carry two "booked"-ish names (venue has "Site Tour Booked" and "Booked"),
    //    which made the old ilike("%booked%").maybeSingle() either miss the stage or throw on two
    //    matches. The flag is unambiguous and set for every vertical. Lowest position wins if a
    //    pipeline somehow has more than one.
    const { data: wonStages } = await supabaseAdmin
      .from("crm_stages")
      .select("id")
      .eq("pipeline_id", lead.pipeline_id)
      .eq("is_won", true)
      .order("position")
      .limit(1);
    const bookedStage = wonStages?.[0] ?? null;

    // 7. Update CRM Lead linkage
    const { error: updateErr } = await (supabaseAdmin as any)
      .from("crm_leads")
      .update({
        client_user_id: newUid,
        is_converted: true,
        ...(bookedStage ? { stage_id: bookedStage.id } : {}),
      })
      .eq("id", data.leadId);

    if (updateErr) {
      throw new Error(`Failed to update lead: ${updateErr.message}`);
    }

    // 8. Auto-create project, linked to the lead so the client portal can scope
    //    this client's photos to their own project (see 20260827000000_projects_lead_link).
    //    organization_id is set explicitly: this insert runs as service_role, which carries
    //    no auth.uid(), so the owner-context defaults the normal create path relies on do not
    //    apply — without it the project lands with a null org and never shows in the
    //    org-scoped Projects list (and would fail outright if the column is NOT NULL).
    const { error: projectErr } = await supabaseAdmin.from("projects").insert({
      owner_id: userId,
      organization_id: callerOrgId,
      lead_id: data.leadId,
      name: lead.couple_name || data.fullName,
      type: lead.event_type || "Wedding",
      event_date: lead.wedding_date || null,
      budget_inr: lead.budget_amount || 0,
      status: "Planning",
      progress: 0,
      team_size: 1,
      accent: "from-rose-400 to-orange-300",
    });

    // Best-effort (the client account already exists and an email cannot be re-converted),
    // but surfaced in the result so a caller is not told the conversion fully succeeded when
    // the client has no project — the old code only logged this server-side.
    if (projectErr) {
      console.error("Auto-create project failed during conversion:", projectErr.message);
    }

    return {
      email: emailLower,
      tempPassword: data.password ? undefined : pwd,
      projectCreated: !projectErr,
      projectError: projectErr?.message,
    };
  });

export const unlockClientFeatures = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        leadId: z.string().uuid().optional(),
      })
      .parse(d),
  )
  .handler(async ({ context }) => {
    await assertModuleAccess(context.userId, "crm");
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Always the caller's own lead, resolved from the session — never a
    // client-supplied leadId. This runs as service_role (no RLS), so trusting
    // an input id would let any signed-in client flip is_features_unlocked on
    // another couple's lead (IDOR). The only caller, the client portal's
    // "Pay & Unlock", sends no id anyway.
    const { data: lead, error } = await (supabaseAdmin as any)
      .from("crm_leads")
      .select("id")
      .eq("client_user_id", userId)
      .maybeSingle();
    if (error || !lead) throw new Error("No linked CRM lead found for this client.");
    const targetLeadId = lead.id;

    const { error: updateErr } = await (supabaseAdmin as any)
      .from("crm_leads")
      .update({ is_features_unlocked: true })
      .eq("id", targetLeadId);

    if (updateErr) throw new Error(`Unlock failed: ${updateErr.message}`);
    return { ok: true };
  });

export const getClientLead = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertModuleAccess(context.userId, "crm");
    const { supabase, userId } = context;
    const { data, error } = await (supabase as any)
      .from("crm_leads")
      .select(
        "id, couple_name, wedding_date, city, budget_amount, currency, is_features_unlocked, is_converted, client_user_id, is_album_submitted",
      )
      .eq("client_user_id", userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  });
