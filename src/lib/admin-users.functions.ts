import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getAppEnv } from "@/lib/env";

type AppRole = "superadmin" | "admin" | "staff" | "photographer" | "vendor" | "client";
const ALLOWED_ROLES: AppRole[] = [
  "superadmin",
  "admin",
  "staff",
  "photographer",
  "vendor",
  "client",
];

/* eslint-disable @typescript-eslint/no-explicit-any */

async function assertSuperAdmin(context: { supabase: any; userId: string; realUserId?: string }) {
  const checkUserId = context.realUserId || context.userId;
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: checkUserId,
    _role: "superadmin",
  });
  if (error) throw new Error("Role check failed");
  if (!data) throw new Error("Forbidden — superadmin only");
}

/* ─────────── seed dev super admin (idempotent, env-driven) ─────────── */

export const seedDevSuperAdmin = createServerFn({ method: "POST" }).handler(async () => {
  if (getAppEnv() !== "development") {
    throw new Error("Forbidden — seed is disabled outside development");
  }
  const { seedSuperAdminFromEnv } = await import("./admin-seed.server");
  return seedSuperAdminFromEnv();
});

/* ─────────── list users (superadmin only) ─────────── */

export const adminListUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const [{ data: profiles }, { data: roles }, { data: authList }] = await Promise.all([
      admin.from("profiles").select("*").order("created_at", { ascending: false }),
      admin.from("user_roles").select("user_id,role"),
      admin.auth.admin.listUsers({ page: 1, perPage: 200 }),
    ]);

    const roleMap = new Map<string, string>();
    (roles ?? []).forEach((r: any) => roleMap.set(r.user_id, r.role));

    const authMap = new Map<
      string,
      { banned_until: string | null; last_sign_in_at: string | null }
    >();
    (authList?.users ?? []).forEach((u: any) =>
      authMap.set(u.id, {
        banned_until: u.banned_until ?? null,
        last_sign_in_at: u.last_sign_in_at ?? null,
      }),
    );

    return (profiles ?? []).map((p: any) => ({
      ...p,
      role: roleMap.get(p.id) ?? null,
      banned_until: authMap.get(p.id)?.banned_until ?? null,
      last_sign_in_at: authMap.get(p.id)?.last_sign_in_at ?? null,
    }));
  });

/* ─────────── create user ─────────── */

type CreateUserInput = {
  email: string;
  password: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  role?: AppRole;
  studio?: string;
  avatar_url?: string;
  notes?: string;
  language?: string;
  timezone?: string;
};

export const adminCreateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: CreateUserInput) => {
    if (!data.email || !data.password) throw new Error("Email and password required");
    if (data.password.length < 8) throw new Error("Password must be at least 8 chars");
    if (data.role && !ALLOWED_ROLES.includes(data.role)) throw new Error("Invalid role");
    return data;
  })
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { enforce, logSecurityEvent } = await import("./rate-limit.server");
    const hit = await enforce("user_create", `admin:${context.userId}`);
    if (!hit.allowed) {
      await logSecurityEvent({
        eventType: "rate_limit_exceeded",
        severity: "warn",
        userId: context.userId,
        bucket: "user_create",
        route: "admin/createUser",
        detail: { retry_after: hit.retryAfter },
      });
      throw new Error(`Rate limit: try again in ${hit.retryAfter}s.`);
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const full_name =
      [data.first_name, data.last_name].filter(Boolean).join(" ").trim() || data.email;

    const { data: created, error } = await admin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      phone: data.phone || undefined,
      user_metadata: {
        full_name,
        first_name: data.first_name,
        last_name: data.last_name,
        language: data.language,
        timezone: data.timezone,
        notes: data.notes,
      },
    });
    if (error || !created?.user) throw new Error(error?.message ?? "createUser failed");
    const userId = created.user.id;

    await admin.from("profiles").upsert(
      {
        id: userId,
        email: data.email,
        full_name,
        studio: data.studio ?? null,
        avatar_url: data.avatar_url ?? null,
        phone: data.phone ?? null,
        status: "active",
      },
      { onConflict: "id" },
    );

    await admin
      .from("user_roles")
      .upsert(
        { user_id: userId, role: (data.role ?? "staff") as AppRole },
        { onConflict: "user_id,role" },
      );

    return { ok: true, userId };
  });

/* ─────────── invite user (magic link) ─────────── */

export const adminInviteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { email: string; role?: AppRole }) => {
    if (!data.email) throw new Error("Email required");
    if (data.role && !ALLOWED_ROLES.includes(data.role)) throw new Error("Invalid role");
    return data;
  })
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { enforce, logSecurityEvent } = await import("./rate-limit.server");
    const hit = await enforce("invite", `admin:${context.userId}`);
    if (!hit.allowed) {
      await logSecurityEvent({
        eventType: "rate_limit_exceeded",
        severity: "warn",
        userId: context.userId,
        bucket: "invite",
        route: "admin/inviteUser",
        detail: { retry_after: hit.retryAfter, email: data.email },
      });
      throw new Error(`Invite rate limit: try again in ${hit.retryAfter}s.`);
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: inv, error } = await admin.auth.admin.inviteUserByEmail(data.email);
    if (error) throw new Error(error.message);
    if (data.role && inv?.user) {
      await admin
        .from("user_roles")
        .upsert({ user_id: inv.user.id, role: data.role }, { onConflict: "user_id,role" });
    }
    return { ok: true };
  });

/* ─────────── suspend / unsuspend ─────────── */

export const adminSuspendUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { userId: string }) => data)
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    await admin.auth.admin.updateUserById(data.userId, { ban_duration: "876000h" });
    await admin.from("profiles").update({ status: "suspended" }).eq("id", data.userId);
    return { ok: true };
  });

export const adminUnsuspendUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { userId: string }) => data)
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    await admin.auth.admin.updateUserById(data.userId, { ban_duration: "none" });
    await admin
      .from("profiles")
      .update({ status: "active", deleted_at: null })
      .eq("id", data.userId);
    return { ok: true };
  });

/* ─────────── reset password (send recovery email) ─────────── */

export const adminResetPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { email: string }) => data)
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { error } = await admin.auth.admin.generateLink({ type: "recovery", email: data.email });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/* ─────────── change role ─────────── */

export const adminSetRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { userId: string; role: AppRole }) => {
    if (!ALLOWED_ROLES.includes(data.role)) throw new Error("Invalid role");
    return data;
  })
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    await admin.from("user_roles").delete().eq("user_id", data.userId);
    await admin.from("user_roles").insert({ user_id: data.userId, role: data.role });
    return { ok: true };
  });

/* ─────────── soft delete / restore ─────────── */

export const adminSoftDeleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { userId: string }) => data)
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    if (data.userId === context.userId) throw new Error("Cannot delete yourself");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    await admin.auth.admin.updateUserById(data.userId, { ban_duration: "876000h" });
    await admin
      .from("profiles")
      .update({ status: "deleted", deleted_at: new Date().toISOString() })
      .eq("id", data.userId);
    return { ok: true };
  });

export const adminRestoreUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { userId: string }) => data)
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    await admin.auth.admin.updateUserById(data.userId, { ban_duration: "none" });
    await admin
      .from("profiles")
      .update({ status: "active", deleted_at: null })
      .eq("id", data.userId);
    return { ok: true };
  });

/* ─────────── force logout ─────────── */

export const adminForceLogout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { userId: string }) => data)
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    await admin.auth.admin.signOut(data.userId);
    return { ok: true };
  });
