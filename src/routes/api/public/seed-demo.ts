import { createFileRoute } from "@tanstack/react-router";
import { isDevSeedingEnabled } from "@/lib/env";

type Role = "superadmin" | "admin" | "staff" | "photographer" | "client" | "vendor";

const USERS: Array<{
  email: string;
  password: string;
  full_name: string;
  role: Role;
  studio: string;
  label: string;
}> = [
  {
    email: "admin@eternalinvite.com",
    password: "Admin@12345",
    full_name: "Platform Admin",
    role: "superadmin",
    studio: "Eternal Invite HQ",
    label: "Platform Super Admin",
  },
  {
    email: "studio@demo.com",
    password: "Studio@12345",
    full_name: "Lens & Light Owner",
    role: "admin",
    studio: "Lens & Light Studios",
    label: "Studio Owner",
  },
  {
    email: "priya@demo.com",
    password: "Staff@12345",
    full_name: "Priya Nair",
    role: "admin",
    studio: "Lens & Light Studios",
    label: "Studio Manager",
  },
  {
    email: "vikram@demo.com",
    password: "Staff@12345",
    full_name: "Vikram Rao",
    role: "photographer",
    studio: "Lens & Light Studios",
    label: "Photographer",
  },
  {
    email: "suresh@demo.com",
    password: "Staff@12345",
    full_name: "Suresh Kumar",
    role: "staff",
    studio: "Lens & Light Studios",
    label: "Editor",
  },
  {
    email: "couple@demo.com",
    password: "Couple@12345",
    full_name: "Bride & Groom",
    role: "client",
    studio: "wedding-invitation",
    label: "Client (Couple)",
  },
];

export const Route = createFileRoute("/api/public/seed-demo")({
  server: {
    handlers: {
      GET: async () => handle(),
      POST: async () => handle(),
    },
  },
});

async function handle() {
  // This endpoint plants accounts with hardcoded, source-visible passwords — including a
  // superadmin. It must NEVER run in a deployed environment. Two gates: development AND
  // ENABLE_DEV_SEEDING=true, failing closed to production.
  if (!isDevSeedingEnabled()) {
    return new Response(
      JSON.stringify({ error: "Forbidden — demo seeding is disabled outside development" }),
      {
        status: 403,
        headers: { "content-type": "application/json" },
      },
    );
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const results: Array<{ email: string; role: string; status: string }> = [];

  // Every page, not the first 200 — otherwise re-seeding a project that has
  // grown past the boundary stops recognising the demo accounts it created and
  // tries to create them again.
  const { listAllAuthUsers } = await import("@/lib/auth-users.server");
  const list = { users: await listAllAuthUsers(supabaseAdmin) };

  // 1. Create or update the shared studio organization first
  // Find owner user first to set as creator
  let ownerUserId: string | null = null;
  const ownerSpec = USERS.find((u) => u.email === "studio@demo.com");
  if (ownerSpec) {
    const existingOwner = list?.users?.find((x) => x.email?.toLowerCase() === ownerSpec.email);
    if (existingOwner) {
      ownerUserId = existingOwner.id;
    } else {
      const { data: created } = await supabaseAdmin.auth.admin.createUser({
        email: ownerSpec.email,
        password: ownerSpec.password,
        email_confirm: true,
        user_metadata: { full_name: ownerSpec.full_name },
      });
      if (created?.user) ownerUserId = created.user.id;
    }
  }

  if (!ownerUserId) {
    throw new Error("Could not find or create owner user for seed organization");
  }

  // Get or insert organization
  let { data: org } = await supabaseAdmin
    .from("organizations")
    .select("id")
    .eq("slug", "lens-light-studios")
    .maybeSingle();

  if (!org) {
    const { data: created, error: orgErr } = await supabaseAdmin
      .from("organizations")
      .insert({
        name: "Lens & Light Studios",
        slug: "lens-light-studios",
        company_type: "photography",
        plan: "studio",
        created_by: ownerUserId,
      })
      .select("id")
      .single();

    if (orgErr || !created) {
      throw new Error(`Failed to seed default organization: ${orgErr?.message}`);
    }
    org = created;
  } else {
    // Enforce studio plan to guarantee CRM permissions are enabled
    await supabaseAdmin.from("organizations").update({ plan: "studio" }).eq("id", org.id);
  }

  // 2. Setup default CRM pipeline and stages for this organization
  let { data: pipeline } = await supabaseAdmin
    .from("crm_pipelines")
    .select("id")
    .eq("owner_id", ownerUserId)
    .eq("is_default", true)
    .maybeSingle();

  if (!pipeline) {
    const { data: created, error: pipeErr } = await supabaseAdmin
      .from("crm_pipelines")
      .insert({
        owner_id: ownerUserId,
        name: "Studio Sales",
        is_default: true,
        organization_id: org.id,
      })
      .select("id")
      .single();

    if (pipeErr || !created) {
      throw new Error(`Failed to seed default pipeline: ${pipeErr?.message}`);
    }
    pipeline = created;
  }

  // Seed default stages
  const DEFAULT_STAGES = [
    { name: "New Enquiry", color: "#4A5BE0", position: 0, is_won: false, is_lost: false },
    { name: "Qualified", color: "#8B5CF6", position: 1, is_won: false, is_lost: false },
    { name: "Proposal Sent", color: "#EC4899", position: 2, is_won: false, is_lost: false },
    { name: "Negotiation", color: "#F59E0B", position: 3, is_won: false, is_lost: false },
    { name: "Booked", color: "#10B981", position: 4, is_won: true, is_lost: false },
    { name: "Lost", color: "#EF4444", position: 5, is_won: false, is_lost: true },
  ];

  const { error: stageDelErr } = await supabaseAdmin
    .from("crm_stages")
    .delete()
    .eq("pipeline_id", pipeline.id);

  if (stageDelErr) {
    console.error("Warning: failed to clear crm_stages: ", stageDelErr.message);
  }

  const { error: stageInsErr } = await supabaseAdmin.from("crm_stages").insert(
    DEFAULT_STAGES.map((s) => ({
      ...s,
      pipeline_id: pipeline!.id,
      owner_id: ownerUserId!,
      organization_id: org!.id,
    })),
  );

  if (stageInsErr) {
    throw new Error(`Failed to seed default stages: ${stageInsErr.message}`);
  }

  // 3. Register and configure all the seeded users
  for (const u of USERS) {
    // Only the id is used below, and the two sources for it (the listing and a
    // freshly created user) have different shapes — so narrow to the id here.
    let userId = list.users.find((x) => x.email?.toLowerCase() === u.email)?.id;

    if (!userId) {
      const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
        email: u.email,
        password: u.password,
        email_confirm: true,
        user_metadata: { full_name: u.full_name },
      });
      if (error) {
        results.push({ email: u.email, role: u.role, status: `error: ${error.message}` });
        continue;
      }
      userId = created.user!.id;
    } else {
      // Ensure password matches spec
      await supabaseAdmin.auth.admin.updateUserById(userId, { password: u.password });
    }

    const isStudioMember = u.email !== "admin@eternalinvite.com" && u.email !== "couple@demo.com";

    // Set profile info (using upsert on primary key 'id' which always works)
    await supabaseAdmin.from("profiles").upsert({
      id: userId,
      email: u.email,
      full_name: u.full_name,
      studio: isStudioMember ? "Lens & Light Studios" : u.studio,
      current_organization_id: isStudioMember ? org.id : null,
      user_type: isStudioMember ? "STUDIO" : null,
      onboarded_at: isStudioMember ? new Date().toISOString() : null,
    });

    // Assign Role in user_roles
    const { data: hasRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", u.role)
      .maybeSingle();

    if (!hasRole) {
      await supabaseAdmin.from("user_roles").insert({ user_id: userId, role: u.role });
    }

    // Link Studio users as organization members
    if (isStudioMember) {
      let orgRole: "owner" | "admin" | "manager" | "photographer" | "editor" | "employee" =
        "employee";
      if (u.email === "studio@demo.com") orgRole = "owner";
      else if (u.email === "priya@demo.com") orgRole = "admin";
      else if (u.email === "vikram@demo.com") orgRole = "photographer";
      else if (u.email === "suresh@demo.com") orgRole = "manager"; // Staff mapped to Manager role for workspace operations

      const { data: hasMem } = await supabaseAdmin
        .from("organization_members")
        .select("id")
        .eq("organization_id", org.id)
        .eq("user_id", userId)
        .maybeSingle();

      if (!hasMem) {
        await supabaseAdmin.from("organization_members").insert({
          organization_id: org.id,
          user_id: userId,
          role: orgRole,
          accepted_at: new Date().toISOString(),
        });
      } else {
        await supabaseAdmin
          .from("organization_members")
          .update({ role: orgRole })
          .eq("id", hasMem.id);
      }
    }

    results.push({ email: u.email, role: u.role, status: "ready" });
  }

  return new Response(JSON.stringify({ users: results }, null, 2), {
    headers: { "content-type": "application/json" },
  });
}
