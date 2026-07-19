/**
 * Server-only helpers for seeding & admin operations.
 * Do NOT import from client-reachable code.
 */

function isProd() {
  return (process.env.VITE_APP_ENV ?? process.env.APP_ENV ?? "development") === "production";
}

export async function seedSuperAdminFromEnv() {
  if (isProd()) return { ok: false as const, reason: "Refusing to seed in production" };

  const email = process.env.DEV_SUPER_ADMIN_EMAIL;
  const password = process.env.DEV_SUPER_ADMIN_PASSWORD;
  if (!email || !password) {
    return { ok: false as const, reason: "DEV_SUPER_ADMIN_EMAIL/PASSWORD not set" };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = supabaseAdmin as any;

  const { data: existing } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const found = existing?.users?.find(
    (u: any) => (u.email ?? "").toLowerCase() === email.toLowerCase(),
  );

  let userId: string;
  let created = false;
  if (found) {
    userId = found.id;
    await admin.auth.admin.updateUserById(userId, { password, email_confirm: true });
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Platform Super Admin" },
    });
    if (error || !data?.user)
      return { ok: false as const, reason: error?.message ?? "createUser failed" };
    userId = data.user.id;
    created = true;
  }

  await admin
    .from("profiles")
    .upsert(
      { id: userId, email, full_name: "Platform Super Admin", status: "active" },
      { onConflict: "id" },
    );

  await admin
    .from("user_roles")
    .upsert({ user_id: userId, role: "superadmin" }, { onConflict: "user_id,role" });

  return { ok: true as const, created, email, userId };
}
