import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export type ProjectRow = {
  id: string;
  name: string;
  type: string;
  event_date: string | null;
  progress: number;
  team_size: number;
  budget_inr: number;
  status: string;
  accent: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export const listProjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const [projectsRes, allocationsRes] = await Promise.all([
      supabase
        .from("projects")
        .select("*")
        .order("event_date", { ascending: true, nullsFirst: false }),
      supabase
        .from("project_team_members")
        .select("project_id"),
    ]);

    if (projectsRes.error) throw new Error(projectsRes.error.message);
    const projects = projectsRes.data ?? [];
    const allocations = allocationsRes.data ?? [];

    const allocationCounts = new Map<string, number>();
    for (const alloc of allocations) {
      const count = allocationCounts.get(alloc.project_id) ?? 0;
      allocationCounts.set(alloc.project_id, count + 1);
    }

    const mapped = projects.map((p) => ({
      ...p,
      team_size: allocationCounts.get(p.id) ?? 0,
    }));

    return mapped as ProjectRow[];
  });

export const createProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (i: {
      name: string;
      type?: string;
      event_date?: string | null;
      team_size?: number;
      budget_inr?: number;
      status?: string;
      accent?: string;
      notes?: string | null;
    }) => i,
  )
  .handler(async ({ context, data }) => {
    if (!data.name?.trim()) throw new Error("Name required");
    const { data: row, error } = await context.supabase
      .from("projects")
      .insert({
        owner_id: context.userId,
        name: data.name.trim(),
        type: data.type ?? "Wedding",
        event_date: data.event_date ?? null,
        team_size: data.team_size ?? 1,
        budget_inr: data.budget_inr ?? 0,
        status: data.status ?? "Planning",
        accent: data.accent ?? "from-rose-400 to-orange-300",
        notes: data.notes ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row as ProjectRow;
  });

export const updateProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (i: {
      id: string;
      name?: string;
      type?: string;
      event_date?: string | null;
      progress?: number;
      team_size?: number;
      budget_inr?: number;
      status?: string;
      accent?: string;
      notes?: string | null;
    }) => i,
  )
  .handler(async ({ context, data }) => {
    const { id, ...patch } = data;
    const { data: row, error } = await context.supabase
      .from("projects")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row as ProjectRow;
  });

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string }) => i)
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("projects").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getProjectDetails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    const [projRes, albumsRes, teamRes] = await Promise.all([
      supabase.from("projects").select("*").eq("id", data.projectId).maybeSingle(),
      supabase.from("gallery_albums").select("*").eq("project_id", data.projectId),
      supabase.from("project_team_members").select("member_id, team_members(*)").eq("project_id", data.projectId),
    ]);

    if (projRes.error) throw new Error(projRes.error.message);
    if (!projRes.data) throw new Error("Project not found");

    const team = (teamRes.data ?? []).map((t: any) => t.team_members).filter(Boolean);

    return {
      project: projRes.data as ProjectRow,
      albums: albumsRes.data ?? [],
      team,
    };
  });

export const allocateTeamMemberToProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; memberId: string }) =>
    z.object({ projectId: z.string().uuid(), memberId: z.string().uuid() }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    const { error } = await supabase.from("project_team_members").insert({
      project_id: data.projectId,
      member_id: data.memberId,
    });
    if (error) throw new Error(error.message);

    // Also update team_size on projects
    const { data: teamCount } = await supabase
      .from("project_team_members")
      .select("id", { count: "exact" })
      .eq("project_id", data.projectId);
    
    await supabase
      .from("projects")
      .update({ team_size: teamCount?.length ?? 1 })
      .eq("id", data.projectId);

    return { ok: true };
  });

export const deallocateTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; memberId: string }) =>
    z.object({ projectId: z.string().uuid(), memberId: z.string().uuid() }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    const { error } = await supabase
      .from("project_team_members")
      .delete()
      .eq("project_id", data.projectId)
      .eq("member_id", data.memberId);
    if (error) throw new Error(error.message);

    // Also update team_size on projects
    const { data: teamCount } = await supabase
      .from("project_team_members")
      .select("id", { count: "exact" })
      .eq("project_id", data.projectId);
    
    await supabase
      .from("projects")
      .update({ team_size: teamCount?.length ?? 0 })
      .eq("id", data.projectId);

    return { ok: true };
  });

export const getClientProjectDetails = createServerFn({ method: "POST" })
  .inputValidator((i: { projectId: string; pin?: string }) =>
    z.object({ projectId: z.string().uuid(), pin: z.string().optional() }).parse(i),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: proj, error: projErr } = await supabaseAdmin
      .from("projects")
      .select("*")
      .eq("id", data.projectId)
      .maybeSingle();

    if (projErr || !proj) throw new Error("Project not found");

    let expectedPin = "0000";
    try {
      if (proj.notes) {
        const parsed = JSON.parse(proj.notes);
        if (parsed && typeof parsed === "object" && parsed.client_pin) {
          expectedPin = parsed.client_pin;
        }
      }
    } catch {}

    if (data.pin !== expectedPin) {
      throw new Error("INVALID_PIN");
    }

    const [albumsRes, assetsRes] = await Promise.all([
      supabaseAdmin.from("gallery_albums").select("*").eq("project_id", data.projectId),
      supabaseAdmin.from("storage_assets").select("*").eq("owner_id", proj.owner_id),
    ]);

    const albums = albumsRes.data ?? [];
    const allAssets = assetsRes.data ?? [];
    const albumIds = new Set(albums.map((a) => a.id));
    const assets = allAssets.filter((a) => a.album_id && albumIds.has(a.album_id));

    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();

    const signedAssets = await Promise.all(
      assets.map(async (a: any) => {
        try {
          const signed = await provider.signGet(a.path, 900);
          return { ...a, url: signed.url };
        } catch {
          return { ...a, url: null };
        }
      })
    );

    return {
      project: proj,
      albums,
      assets: signedAssets,
    };
  });

export const toggleClientPhotoStar = createServerFn({ method: "POST" })
  .inputValidator((i: { assetId: string; starred: boolean }) =>
    z.object({ assetId: z.string().uuid(), starred: z.boolean() }).parse(i),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("storage_assets")
      .update({ starred: data.starred })
      .eq("id", data.assetId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
