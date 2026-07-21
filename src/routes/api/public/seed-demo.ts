import { createFileRoute } from "@tanstack/react-router";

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
  const env = (process.env.VITE_APP_ENV ?? process.env.APP_ENV ?? "development").toLowerCase();
  if (env === "production" || env === "prod" || env === "live") {
    return new Response(
      JSON.stringify({ error: "Forbidden — demo seeding is disabled in production" }),
      {
        status: 403,
        headers: { "content-type": "application/json" },
      },
    );
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const results: Array<{ email: string; role: string; status: string }> = [];

  const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });

  for (const u of USERS) {
    let existing = list?.users?.find((x) => x.email?.toLowerCase() === u.email);

    if (!existing) {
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
      existing = created.user!;
    } else {
      // Ensure password matches spec
      await supabaseAdmin.auth.admin.updateUserById(existing.id, { password: u.password });
    }

    await supabaseAdmin.from("profiles").upsert({
      id: existing.id,
      email: u.email,
      full_name: u.full_name,
      studio: u.studio,
    });

    await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: existing.id, role: u.role }, { onConflict: "user_id,role" });

    results.push({ email: u.email, role: u.role, status: "ready" });
  }

  return new Response(JSON.stringify({ users: results }, null, 2), {
    headers: { "content-type": "application/json" },
  });
}
